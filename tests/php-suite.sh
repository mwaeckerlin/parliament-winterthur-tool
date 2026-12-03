#!/usr/bin/env bash
# Führt eine PHPUnit-Suite im Image aus, also mit dem PHP der Anwendung.
#
#   tests/php-suite.sh <name> [<junit-ziel>] -- <phpunit-argumente…>
#
# <name> benennt den Lauf (nur für Meldungen und den Containernamen),
# <junit-ziel> ist die Datei auf dem Rechner, in die der JUnit-Bericht kommt
# (leer: kein Bericht). Fehler beim Kopieren oder Aufräumen machen einen
# erfolgreichen PHPUnit-Lauf rot; ein vorhandener Fehlercode bleibt erhalten.
#
# Warum im Container: Der GitHub-Runner bringt PHP 8.3 mit, PHPUnit 13 braucht
# mindestens 8.4.1, und die Anwendung läuft auf dem PHP ihres Images. Ein PHP
# des Wirts prüft die falsche Laufzeit und fehlt auf dem Runner ganz.
#
# Kein Bind-Mount: Das Image bringt das Projekt über COPY mit
# (Dockerfile.php-test), und der Bericht kommt mit `docker cp` heraus.
set -uo pipefail
export COMPOSE_DISABLE_ENV_FILE=1

NAME="${1:?Name der Suite fehlt}"
shift
JUNIT_ZIEL=""
if [[ "${1:-}" != "--" ]]; then
  JUNIT_ZIEL="${1:-}"
  shift
fi
[[ "${1:-}" == "--" ]] && shift

if [[ "${PARLWIN_REGRESSION_INTERN:-0}" != 1 ]]; then
  case "$NAME" in
    unit|php-unit) GRUPPE=php-unit ;;
    pdf|php-pdf) GRUPPE=php-pdf ;;
    live|php-live) GRUPPE=php-live ;;
    *) GRUPPE="" ;;
  esac
  if [[ -n "$GRUPPE" ]]; then
    export PARLWIN_DIREKT_JUNIT="$JUNIT_ZIEL"
    exec node "$(dirname "$0")/regression/direkt.mjs" "$GRUPPE" -- "$@"
  fi
fi

cd "$(dirname "$0")/.."
# Das Compose-Projekt und das Image gehören dem Checkout (tests/stack.sh, tests/docker-compose.php-test.yml).
source tests/stack.sh
PHP_BILD_GEBAUT=0

IMAGE="${PARLWIN_TEST_IMAGE:-parlwin-php-test:${E2E_OWNER}}"
RESSOURCEN=(--memory "${PARLWIN_PHP_TEST_MEMORY_LIMIT:-3g}" --memory-swap "${PARLWIN_PHP_TEST_MEMORY_LIMIT:-3g}" --cpus "${PARLWIN_PHP_TEST_CPUS:-1}")
node tests/regression/php-container.mjs --limits-check "${RESSOURCEN[1]}" "${RESSOURCEN[3]}" "${RESSOURCEN[5]}" || exit 1
if [[ -n "${PARLWIN_TEST_IMAGE:-}" ]]; then
  if [[ -n "${PARLWIN_TEST_SERVICE_SPEC:-}" ]]; then
    PARLWIN_TEST_USER=$(node tests/regression/php-container.mjs --service-user) || exit 1
  elif [[ "${PARLWIN_TEST_PRESERVE_IMAGE_USER:-0}" == 1 || -z "${PARLWIN_TEST_USER:-}" ]]; then
    PARLWIN_TEST_USER=$(node tests/regression/php-container.mjs --image-user "$IMAGE") || exit 1
  else
    node tests/regression/php-container.mjs --user-check "$PARLWIN_TEST_USER" || exit 1
  fi
  export PARLWIN_TEST_USER
fi
CONTAINER="${PARLWIN_TEST_CONTAINER_PREFIX:-parlwin-php-test-}${NAME}-$$"

# Der Container wird in jedem Fall entfernt, auch wenn dieses Skript von aussen
# beendet wird. Gemessen am 29.10.2026: vier Container
# parlwin-php-test-php-pdf-* standen mit Exit 143 bis zu zwei Tage auf dem
# Rechner, weil die Warteschlange den Lauf beendet hatte und das Skript seine
# letzte Zeile nie erreichte. `docker run --rm` löst das nicht, weil `docker cp`
# den beendeten Container für den JUnit-Bericht noch braucht.
AUFGERAEUMT=0
AUFRAEUMEN_RC=0
COMPOSE=()
COMPOSE_DATEI=""
CONTAINER_ERZEUGT=0
CID_DATEI=""
CONTAINER_ID=""
aufraeumen() {
  if [[ "$AUFGERAEUMT" == 1 ]]; then
    return "$AUFRAEUMEN_RC"
  fi
  AUFGERAEUMT=1
  if [[ -n "$CID_DATEI" && -z "$CONTAINER_ID" && -f "$CID_DATEI" ]]; then
    if CONTAINER_ID=$(node tests/regression/php-container.mjs --cid-value "$CID_DATEI"); then CONTAINER_ERZEUGT=1; else AUFRAEUMEN_RC=1; fi
  fi
  if [[ "$CONTAINER_ERZEUGT" == 1 ]] && ! docker rm -f "${CONTAINER_ID:-$CONTAINER}" >/dev/null; then
    printf 'Container konnte nicht entfernt werden: %s\n' "$CONTAINER" >&2
    AUFRAEUMEN_RC=1
  fi
  if [[ -n "$CID_DATEI" && "$AUFRAEUMEN_RC" -eq 0 ]]; then
    node tests/regression/php-container.mjs --cid-cleanup "$CID_DATEI" || AUFRAEUMEN_RC=1
  fi
  if [[ "${#COMPOSE[@]}" -gt 0 && "$CONTAINER_ERZEUGT" == 1 ]]; then
    if ! "${COMPOSE[@]}" down --remove-orphans; then
      printf 'Eigenes PHP-Testprojekt konnte nicht entfernt werden: %s\n' "$PHP_PROJEKT" >&2
      AUFRAEUMEN_RC=1
    fi
    if [[ "$AUFRAEUMEN_RC" -eq 0 ]]; then
      node tests/regression/php-container.mjs --cleanup "$COMPOSE_DATEI" || AUFRAEUMEN_RC=1
    fi
  fi
  # Ein Image, das dieses Skript in einer Kopie oder einem Worktree gebaut hat, bleibt nicht zurück;
  # im Haupt-Checkout bleibt es als Cache.
  if [[ "$PHP_BILD_GEBAUT" == 1 ]] && stack_ist_kopie && ! stack_image_rm "parlwin-php-test:${STACK_EIGENTUEMER}"; then
    AUFRAEUMEN_RC=1
  fi
  return "$AUFRAEUMEN_RC"
}
# Bei einem Signal endet das Skript mit dem üblichen Code (130 für INT, 143 für
# TERM) statt weiterzulaufen: ein Handler, der nur zurückkehrt, führt bash in
# die nächste Zeile, und dann meldete ein beendeter Lauf den Code von PHPUnit
# und sähe grün aus.
trap 'ENDE_RC=$?; if ! aufraeumen && [[ "$ENDE_RC" -eq 0 ]]; then ENDE_RC=1; fi; exit "$ENDE_RC"' EXIT
trap 'aufraeumen; exit 130' INT
trap 'aufraeumen; exit 143' TERM HUP

# Das Image heisst in tests/docker-compose.php-test.yml genau "$IMAGE".
# Der Lauf über alle Gruppen (npm test) baut es einmal für alle drei
# PHP-Gruppen und setzt PARLWIN_PHP_TEST_GEBAUT=1.
if [[ "${PARLWIN_PHP_TEST_GEBAUT:-0}" != "1" ]]; then
docker compose --file tests/docker-compose.php-test.yml build php-test || exit 1
PHP_BILD_GEBAUT=1
fi

JUNIT_IM_CONTAINER="/test/parlwin/junit.xml"
ARGS=("$@")
if [[ -n "$JUNIT_ZIEL" ]]; then
  ARGS+=(--log-junit "$JUNIT_IM_CONTAINER")
fi

# `--init`: Ohne ihn wäre PHPUnit selbst Prozess 1, und `getmypid()` gäbe 1
# zurück. Die Sperre der Synchronisation schreibt nur eine PID über 1
# (SyncLockService::pidSetzen), also hielte sie den laufenden Prozess für keinen
# und drei Tests des Abbruchs im Startfenster schlügen fehl.
ETIKETTEN=()
if [[ -n "${PACTA_LOCK_HOLDER_MACHINE:-}" ]]; then
  PHP_PROJEKT=$(node -e 'process.stdout.write(process.argv[3] + require("node:crypto").createHash("sha256").update(process.argv[1] + ":" + process.argv[2]).digest("hex").slice(0, 24))' "$PACTA_LOCK_HOLDER_MACHINE" "$CONTAINER" "${PARLWIN_TEST_PROJECT_PREFIX:-parlwin-php-test-}") || exit 1
  ETIKETTEN=(--label "claude.machine-run=${PACTA_LOCK_HOLDER_MACHINE}" --label "com.docker.compose.project=${PHP_PROJEKT}" --label "com.docker.compose.project.working_dir=${PWD}")
fi
STARTOPTIONEN=()
if [[ -n "${PARLWIN_TEST_IMAGE:-}" ]]; then STARTOPTIONEN+=(--pull never); fi
if [[ -n "${PARLWIN_TEST_ENTRYPOINT:-}" ]]; then STARTOPTIONEN+=(--entrypoint "$PARLWIN_TEST_ENTRYPOINT"); fi
if [[ -n "${PARLWIN_TEST_WORKDIR:-}" ]]; then STARTOPTIONEN+=(--workdir "$PARLWIN_TEST_WORKDIR"); fi
if [[ -n "${PARLWIN_TEST_USER:-}" ]]; then STARTOPTIONEN+=(--user "$PARLWIN_TEST_USER"); fi
if [[ -n "${PARLWIN_TEST_NETWORK_MODE:-}" ]]; then
  node tests/regression/php-container.mjs --network-check "$PARLWIN_TEST_NETWORK_MODE" || exit 1
  STARTOPTIONEN+=(--network "$PARLWIN_TEST_NETWORK_MODE")
fi
if [[ -n "${PACTA_LOCK_HOLDER_MACHINE:-}" ]]; then
  COMPOSE_DATEI=$(node tests/regression/php-container.mjs "$PHP_PROJEKT" "$CONTAINER" "$IMAGE" "${RESSOURCEN[@]}" -- "${ARGS[@]}") || exit 1
  COMPOSE=(docker compose --project-directory "$PWD" --file "$COMPOSE_DATEI" -p "$PHP_PROJEKT")
  "${COMPOSE[@]}" create --no-recreate --no-build --pull never php-test || exit 1
  node tests/regression/php-container.mjs --verify "$PHP_PROJEKT" "$CONTAINER" || exit 1
  CONTAINER_ERZEUGT=1
  node tests/regression/php-container.mjs --wait "$PHP_PROJEKT" || exit 1
fi
if [[ "${#COMPOSE[@]}" -eq 0 ]]; then
  CID_DATEI=$(node tests/regression/php-container.mjs --cid-path) || exit 1
  STARTOPTIONEN+=(--cidfile "$CID_DATEI")
fi
if [[ -n "${PARLWIN_PHP_AUSWAHL_DATEI:-}" ]]; then
  node tests/regression/phpunit.mjs "$PARLWIN_PHP_AUSWAHL_DATEI" || exit 1
  if [[ "${#COMPOSE[@]}" -eq 0 ]]; then
    docker create --init --name "$CONTAINER" "${ETIKETTEN[@]}" "${RESSOURCEN[@]}" "${STARTOPTIONEN[@]}" "$IMAGE" "${ARGS[@]}" || exit 1
    CONTAINER_ID=$(node tests/regression/php-container.mjs --cid-value "$CID_DATEI") || exit 1
    CONTAINER_ERZEUGT=1
  fi
  docker cp "$PARLWIN_PHP_AUSWAHL_DATEI" "${CONTAINER_ID:-$CONTAINER}:/test/phpunit-auswahl.txt" || exit 1
  docker start --attach "${CONTAINER_ID:-$CONTAINER}"
  START_RC=$?
  RC=$(docker inspect --format '{{.State.ExitCode}}' "${CONTAINER_ID:-$CONTAINER}") || exit 1
  [[ "$RC" =~ ^[0-9]+$ ]] || exit 1
  if [[ "$START_RC" -ne 0 && "$RC" -eq 0 ]]; then
    RC="$START_RC"
  fi
else
  if [[ "${#COMPOSE[@]}" -gt 0 ]]; then
    docker start --attach "$CONTAINER"
    START_RC=$?
    RC=$(docker inspect --format '{{.State.ExitCode}}' "$CONTAINER") || exit 1
    [[ "$RC" =~ ^[0-9]+$ ]] || exit 1
    if [[ "$START_RC" -ne 0 && "$RC" -eq 0 ]]; then RC="$START_RC"; fi
  else
    docker run --init --name "$CONTAINER" "${ETIKETTEN[@]}" "${RESSOURCEN[@]}" "${STARTOPTIONEN[@]}" "$IMAGE" "${ARGS[@]}"
    RC=$?
    if CONTAINER_ID=$(node tests/regression/php-container.mjs --cid-value "$CID_DATEI"); then
      CONTAINER_ERZEUGT=1
    else
      if [[ "$RC" -eq 0 ]]; then RC=1; fi
    fi
  fi
fi

if [[ -n "${PARLWIN_TEST_IMAGE:-}" && "$CONTAINER_ERZEUGT" == 1 ]]; then
  if ! node tests/regression/php-container.mjs --state "${CONTAINER_ID:-$CONTAINER}"; then
    printf 'Der tatsächliche Endstand des Testcontainers konnte nicht gelesen werden: %s\n' "$CONTAINER" >&2
    if [[ "$RC" -eq 0 ]]; then RC=1; fi
  fi
fi

if [[ -n "$JUNIT_ZIEL" && "$CONTAINER_ERZEUGT" == 1 ]]; then
  mkdir -p "$(dirname "$JUNIT_ZIEL")"
  if ! docker cp "${CONTAINER_ID:-$CONTAINER}:${JUNIT_IM_CONTAINER}" "$JUNIT_ZIEL" >/dev/null; then
    printf 'JUnit-Bericht konnte nicht kopiert werden: %s\n' "$JUNIT_ZIEL" >&2
    if [[ "$RC" -eq 0 ]]; then RC=1; fi
  fi
fi

exit "$RC"
