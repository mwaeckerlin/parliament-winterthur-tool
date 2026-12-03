#!/usr/bin/env bash
# Vertrag der lokalen Gegenstelle des Abgleichs (Dockerfile.quelle).
#
# Sie liefert die gespeicherten Seiten und PDF des Parlaments aus, damit der
# E2E-Lauf die echte Webseite der Stadt nicht befragt. Geprüft wird jeder Weg,
# den der Abgleich geht: die fünf Listen, die Detailseite eines Geschäfts mit
# und ohne eigene Aufnahme, die Detailseiten der Behörden und Sitzungen, und
# die Dokumente — auch das, was ein unbekannter Weg antwortet.
#
# Ohne Angabe startet der Lauf die Gegenstelle als einzelnen Container und
# daneben einen einzigen Container mit curl, der jede Anfrage stellt.
#
# Mit PARLWIN_QUELLE_PROJEKT=<compose-projekt> prüft er die Gegenstelle eines
# laufenden E2E-Stacks und startet keinen Container: Die Anfragen stellt PHP im
# Container nextcloud-php-fpm desselben Stacks, so wie der Abgleich selbst.
set -uo pipefail
export COMPOSE_DISABLE_ENV_FILE=1

cd "$(dirname "$0")/.."

ABBILD="mwaeckerlin/parliament-winterthur-tool:quelle"
CONTAINER="parlwin-quelle-vertrag-$$"
HOLER="parlwin-quelle-holer-$$"
FEHLER=0
PROJEKT="${PARLWIN_QUELLE_PROJEKT:-}"


QUELLE_COMPOSE=""
QUELLE_PROJEKT=""
HOLER_COMPOSE=""
HOLER_PROJEKT=""
QUELLE_CID=""
HOLER_CID=""
QUELLE_ID=""
HOLER_ID=""
QUELLE_LIMIT="${PARLWIN_QUELLE_MEMORY_LIMIT:-64m}"
HOLER_LIMIT="${PARLWIN_CURL_MEMORY_LIMIT:-64m}"
TEST_CPUS="${PARLWIN_QUELLE_TEST_CPUS:-1}"
export PARLWIN_TEST_CONTAINER_PREFIX=parlwin-quelle-
export PARLWIN_TEST_PROJECT_PREFIX=parlwin-quelle-test-
HILFE=tests/regression/php-container.mjs
QUELLE_HILFE=tests/regression/quelle-container.mjs

aufraeumen() {
  local fehler=0 holer_fehler=0
  if [[ -z "$PROJEKT" ]]; then
    if [[ -n "$HOLER_ID" ]]; then node "$QUELLE_HILFE" --state-if-present "$HOLER_ID" || fehler=1; fi
    if [[ -n "$QUELLE_ID" ]]; then node "$QUELLE_HILFE" --state-if-present "$QUELLE_ID" || fehler=1; fi
    # Curl gibt den gemeinsamen Namespace zuerst frei.
    if [[ -n "$HOLER_COMPOSE" ]]; then node "$QUELLE_HILFE" --project-end "$HOLER_COMPOSE" "$HOLER_PROJEKT" || holer_fehler=1; fi
    if [[ -n "$HOLER_CID" ]]; then node "$QUELLE_HILFE" --human-end "$HOLER_CID" "$HOLER" || holer_fehler=1; fi
    if [[ "$holer_fehler" -ne 0 ]]; then
      echo "[quelle] Curl bleibt vorhanden; das Quellenprojekt mit seinem Container-Netz bleibt für gezieltes Cleanup erhalten." >&2
      return 1
    fi
    if [[ -n "$QUELLE_COMPOSE" ]]; then node "$QUELLE_HILFE" --project-end "$QUELLE_COMPOSE" "$QUELLE_PROJEKT" || fehler=1; fi
    if [[ -n "$QUELLE_CID" ]]; then node "$QUELLE_HILFE" --human-end "$QUELLE_CID" "$CONTAINER" || fehler=1; fi
  fi
  return "$fehler"
}
trap 'RC=$?; if ! aufraeumen && [[ "$RC" -eq 0 ]]; then RC=1; fi; exit "$RC"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

erzeugen() {
  local rolle="$1" name="$2" image="$3" memory="$4" netz="$5" erben="$6"
  shift 6
  local benutzer projekt datei cid rc
  ERZEUGTE_ID=""
  unset PARLWIN_TEST_USER
  benutzer="$(node "$HILFE" --image-user "$image")" || return 1
  if [[ -n "${PACTA_LOCK_HOLDER_MACHINE:-}" ]]; then
    export PARLWIN_TEST_USER="$benutzer"
    unset PARLWIN_TEST_ENTRYPOINT PARLWIN_TEST_NETWORK_MODE PARLWIN_TEST_INHERIT_COMMAND
    if [[ "$rolle" == holer ]]; then export PARLWIN_TEST_ENTRYPOINT=sleep; fi
    if [[ -n "$netz" ]]; then export PARLWIN_TEST_NETWORK_MODE="$netz"; fi
    if [[ "$erben" == 1 ]]; then export PARLWIN_TEST_INHERIT_COMMAND=1; fi
    projekt="$(node -e 'process.stdout.write("parlwin-quelle-test-"+require("node:crypto").createHash("sha256").update(process.argv[1]+":"+process.argv[2]).digest("hex").slice(0,24))' "$PACTA_LOCK_HOLDER_MACHINE" "$name")" || return 1
    datei="$(node "$HILFE" "$projekt" "$name" "$image" --memory "$memory" --memory-swap "$memory" --cpus "$TEST_CPUS" -- "$@")" || return 1
    if [[ "$rolle" == quelle ]]; then QUELLE_COMPOSE="$datei"; QUELLE_PROJEKT="$projekt"; else HOLER_COMPOSE="$datei"; HOLER_PROJEKT="$projekt"; fi
    local compose=(docker compose --project-directory "$PWD" --file "$datei" -p "$projekt")
    "${compose[@]}" create --no-recreate --no-build --pull never php-test || return 1
    node "$HILFE" --verify "$projekt" "$name" || return 1
    node "$HILFE" --wait "$projekt" || return 1
    ERZEUGTE_ID="$("${compose[@]}" ps --all --quiet php-test)" || return 1
    [[ "$ERZEUGTE_ID" =~ ^[a-f0-9]{64}$ ]] || return 1
  else
    cid="$(node "$HILFE" --cid-path)" || return 1
    if [[ "$rolle" == quelle ]]; then QUELLE_CID="$cid"; else HOLER_CID="$cid"; fi
    local flags=(run -d --cidfile "$cid" --name "$name" --user "$benutzer" --memory "$memory" --memory-swap "$memory" --cpus "$TEST_CPUS")
    if [[ -n "$netz" ]]; then flags+=(--network "$netz"); fi
    if [[ "$rolle" == holer ]]; then flags+=(--entrypoint sleep); fi
    docker "${flags[@]}" "$image" "$@" >/dev/null
    rc=$?
    if [[ -f "$cid" ]]; then ERZEUGTE_ID="$(node "$HILFE" --cid-value "$cid")" || return 1; fi
    if [[ "$rc" -ne 0 ]]; then
      if [[ "$rolle" == quelle ]]; then QUELLE_ID="$ERZEUGTE_ID"; else HOLER_ID="$ERZEUGTE_ID"; fi
      return "$rc"
    fi
  fi
  if [[ "$rolle" == quelle ]]; then QUELLE_ID="$ERZEUGTE_ID"; else HOLER_ID="$ERZEUGTE_ID"; fi
}

starten() {
  local name="$1" id="$2" rc
  if [[ -n "${PACTA_LOCK_HOLDER_MACHINE:-}" ]]; then
    docker start "$name" >/dev/null
    rc=$?
    if [[ "$rc" -ne 0 ]]; then return "$rc"; fi
  fi
  node "$QUELLE_HILFE" --running "$id"
}

if [[ -n "$PROJEKT" ]]; then
  echo "[quelle] Prüfe die Gegenstelle des Stacks ${PROJEKT}"
  BASIS="http://parlwin-quelle:8080"
  # holen <pfad> <ziel-datei> [<methode>]: schreibt den Rumpf in die Datei und
  # gibt den Status aus. Ohne Methode ist es GET.
  holen() {
    docker compose -p "$PROJEKT" exec -T -e Q_URL="${BASIS}$1" -e Q_METHODE="${3:-GET}" nextcloud-php-fpm php -r '
      $methode = getenv("Q_METHODE");
      $ctx = stream_context_create(["http" => ["ignore_errors" => true, "follow_location" => 0, "timeout" => 30, "method" => $methode, "content" => $methode === "PUT" ? "500" : ""]]);
      $rumpf = @file_get_contents(getenv("Q_URL"), false, $ctx);
      $code = "000";
      if (isset($http_response_header[0]) && preg_match("#\s(\d{3})\s#", $http_response_header[0], $m)) { $code = $m[1]; }
      fwrite(STDERR, $code);
      echo $rumpf === false ? "" : $rumpf;
    ' 2>"$2.status" >"$2"
    cat "$2.status"
  }
  protokoll() { docker compose -p "$PROJEKT" logs --no-color parlwin-quelle 2>&1; }
else
  node "$QUELLE_HILFE" --gate runtime || exit 1
  if [[ "${PARLWIN_QUELLE_TEST_GEBAUT:-0}" != 1 ]]; then
    echo "[quelle] Baue die Gegenstelle"
    node "$QUELLE_HILFE" --gate build || exit 1
    docker build --file Dockerfile.quelle --tag "$ABBILD" . || exit 1
  fi
  # Menschen behalten den bisherigen einmaligen Bezug des Curl-Images.
  # Verwaltete Läufe verwenden das zuvor bereitgestellte lokale Image.
  if ! docker image inspect curlimages/curl:latest >/dev/null 2>&1; then
    if [[ -n "${PACTA_LOCK_HOLDER_MACHINE:-}" ]]; then
      echo "[quelle] Das lokale Curl-Testimage fehlt: curlimages/curl:latest" >&2
      exit 1
    fi
    node "$QUELLE_HILFE" --gate build || exit 1
    docker pull curlimages/curl:latest || exit 1
  fi
  echo "[quelle] Starte sie"
  erzeugen quelle "$CONTAINER" "$ABBILD" "$QUELLE_LIMIT" "" 1 || exit 1
  QUELLE_ID="$ERZEUGTE_ID"
  starten "$CONTAINER" "$QUELLE_ID" || exit 1
  node "$QUELLE_HILFE" --gate runtime || exit 1
  erzeugen holer "$HOLER" curlimages/curl:latest "$HOLER_LIMIT" "container:$QUELLE_ID" 0 3600 || exit 1
  starten "$HOLER" "$ERZEUGTE_ID" || exit 1
  BASIS="http://127.0.0.1:8080"
  holen() {
    local methode="${3:-GET}"
    if [[ "$methode" == "PUT" ]]; then
      docker exec "$HOLER" curl -sS -X PUT --data 500 -o /tmp/rumpf -w '%{http_code}' "${BASIS}$1" 2>/dev/null
    else
      docker exec "$HOLER" curl -sS -X "$methode" -o /tmp/rumpf -w '%{http_code}' "${BASIS}$1" 2>/dev/null
    fi
    docker exec "$HOLER" cat /tmp/rumpf >"$2" 2>/dev/null
  }
  protokoll() { docker logs "$CONTAINER" 2>&1; }

  # Warten, bis sie antwortet: Der Container bringt kein curl mit, darum fragt
  # der Container mit curl im Netz des ersten.
  for _ in $(seq 1 30); do
    if docker exec "$HOLER" curl -fsS -o /dev/null "${BASIS}/politbusiness" 2>/dev/null; then
      break
    fi
    sleep 1
  done
fi

# status <erwartet> <pfad> [<muster im Rumpf>] [<methode>]
status() {
  local erwartet="$1" pfad="$2" muster="${3:-}" methode="${4:-GET}" datei="${5:-}"
  local antwort rumpf
  rumpf="$(mktemp)"
  antwort="$(holen "$pfad" "$rumpf" "$methode")"
  if [[ "$antwort" != "$erwartet" ]]; then
    echo "[quelle] FEHLER ${pfad}: Status ${antwort}, erwartet ${erwartet}"
    FEHLER=$((FEHLER + 1))
    rm -f "$rumpf" "$rumpf.status"
    return
  fi
  if [[ -n "$muster" ]]; then
    # Der Rumpf liegt in einer Datei und wird dort gesucht: In einer Pipe
    # beendet `grep -q` den Lauf beim ersten Treffer, der Absender stirbt am
    # geschlossenen Rohr, und `pipefail` macht aus dem Treffer einen
    # Fehlschlag — bei grossen Seiten und PDF reproduzierbar.
    if ! grep -qa "$muster" "$rumpf"; then
      echo "[quelle] FEHLER ${pfad}: «${muster}» steht nicht in der Antwort"
      rm -f "$rumpf" "$rumpf.status"
      FEHLER=$((FEHLER + 1))
      return
    fi
  fi
  if [[ -n "$datei" ]] && ! cmp -s "$rumpf" "$datei"; then
    echo "[quelle] FEHLER ${pfad}: Die Antwort entspricht nicht ${datei}"
    rm -f "$rumpf" "$rumpf.status"
    FEHLER=$((FEHLER + 1))
    return
  fi
  rm -f "$rumpf" "$rumpf.status"
  echo "[quelle] ok ${pfad} (${antwort})"
}

echo "[quelle] Die fünf Listen"
status 200 /politbusiness 'data-entities'
status 200 /sitzung 'data-entities'
status 200 /kommissionen 'data-entities'
status 200 /fraktionen 'data-entities'
status 200 /stadtparlament/27428 'data-entities'

echo "[quelle] Detailseiten"
# Mit eigener Aufnahme: die Weisung zum Budget 2027.
status 200 /_rte/information/2990959 'Budget 2027'
# Ohne eigene Aufnahme: die Ersatzseite, damit der Abgleich seinen Weg geht.
status 200 /_rte/information/999999 'Kategorie:'
# Die Weisung eines älteren Budgetjahres: Aus der Vorlage von 2027 erzeugt, mit
# den Dokumenten des Jahres. Ohne sie fand der Import kein Teil A und endete
# mit 500 — 36 Tests der Budget-Familie.
status 200 /_rte/information/2572570 'Budget 2026'
status 200 /_rte/information/1408642 'Budget 2017'
for eintrag in 2020:1407418 2021:1414153 2022:1405189 2023:1674833 2024:1969147 2025:2262292; do
  IFS=: read -r jahr kennung <<<"$eintrag"
  status 200 "/_rte/information/${kennung}" "/_doc/${jahr}610"
done
status 200 /_rte/information/1405189 '/_doc/2022620'
status 200 /_rte/anlass/6866848 'Drehbuch'
status 200 /_rte/anlass/999999 'Keine Aufnahme'
status 200 /_rte/behoerde/27446 'data-entities'
# Eine Fraktion aus der Liste ohne eigene Aufnahme: Sie bekommt die Kopie der
# Fraktions-Aufnahme, damit ihre Mitglieder eine Funktion tragen. Ohne das
# zeigt die Mitgliederansicht keine einzige Fraktionsrolle.
status 200 /_rte/behoerde/43405 'data-entities'
status 200 /_rte/behoerde/999999 'Keine Aufnahme'

echo "[quelle] Dokumente"
status 200 /_doc/7242604 '%PDF'
status 200 /_doc/7242610 '%PDF'
status 200 /_doc/6378680 '%PDF'
status 200 /_doc/2026604 '%PDF'
status 200 /_doc/2017610 '%PDF'
status 200 /_doc/2022610 '%PDF' GET parlwin/tests/Fixtures/budget/2022/teil-b.pdf
status 200 /_doc/2022620 '%PDF' GET parlwin/tests/Fixtures/novemberbrief/2022/novemberbrief.pdf
status 200 /_doc/999999 '%PDF'

echo "[quelle] Ein unbekannter Weg endet mit 404"
status 404 /gibt-es-nicht

echo "[quelle] Die Stadtratsbeschlüsse und ihr Steuerweg"
STEUERUNG=/_steuerung/stadtratsbeschluesse-fehler
status 200 /stadtratsbeschluesse '/stadtratsbeschluesse/2026-10-21/20261279'
status 404 "$STEUERUNG"
# PUT legt den Fehler an: Die Liste antwortet mit 500, ihre Detailseiten nicht.
status 201 "$STEUERUNG" '' PUT
status 200 "$STEUERUNG"
status 500 /stadtratsbeschluesse
status 500 '/stadtratsbeschluesse?page=2'
status 200 /stadtratsbeschluesse/2026-10-21/20261279 'resolution-document'
# Ein anderes Verfahren als GET, PUT und DELETE ist gesperrt.
status 403 "$STEUERUNG" '' POST
# DELETE nimmt den Fehler zurück, und die Liste antwortet wieder.
status 204 "$STEUERUNG" '' DELETE
status 404 "$STEUERUNG"
status 200 /stadtratsbeschluesse '/stadtratsbeschluesse/2026-10-21/20261279'

echo "[quelle] Weiterleitungen und ihre tatsächlichen Ziele"
status 302 /_weiterleitung/eigen/vertrag/stadtratsbeschluesse
status 200 /_weiterleitung/eigen/vertrag/liste '20261279' GET parlwin/tests/Fixtures/html/stadtratsbeschluesse-list.html
status 200 /_weiterleitung/eigen/vertrag/stadtratsbeschluesse/2026-10-21/20261279 'resolution-document' GET parlwin/tests/Fixtures/html/stadtratsbeschluss-detail-20261279.html
status 302 /_weiterleitung/fremd/vertrag/stadtratsbeschluesse
status 200 /_weiterleitung/ziel-fremd/vertrag '20261279' GET parlwin/tests/Fixtures/html/stadtratsbeschluesse-list.html

if [[ "${QUELLE_DIAGNOSE:-0}" == "1" ]]; then
  echo "[quelle] Diagnose: Anfang der Antwort"
  for pfad in /sitzung /stadtparlament/27428 /_rte/anlass/6866848 /_doc/7242604; do
    echo "--- ${pfad}"
    rumpf="$(mktemp)"
    echo "Status $(holen "$pfad" "$rumpf")"
    head -c 200 "$rumpf" | tr -d '\0' || true
    rm -f "$rumpf" "$rumpf.status"
    echo
  done
fi

echo "[quelle] Das Zugriffsprotokoll nennt jeden Weg"
PROTOKOLL="$(protokoll)"
for weg in /politbusiness /_rte/information/ /_doc/; do
  if ! grep -q "$weg" <<<"$PROTOKOLL"; then
    echo "[quelle] FEHLER: ${weg} steht nicht im Zugriffsprotokoll"
    FEHLER=$((FEHLER + 1))
  fi
done
echo "[quelle] Erste Zeile des Protokolls, damit die Form bekannt ist:"
grep -m 1 "politbusiness" <<<"$PROTOKOLL" || echo "[quelle] (keine Zeile mit politbusiness)"

if [[ "$FEHLER" -gt 0 ]]; then
  echo "==> quelle-contract: ${FEHLER} Fehler"
  exit 1
fi
echo "==> quelle-contract: alle Wege in Ordnung"
