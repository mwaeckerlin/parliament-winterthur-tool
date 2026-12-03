#!/usr/bin/env bash
set -euo pipefail
export COMPOSE_DISABLE_ENV_FILE=1

# Die Variablen, die das Skript erbt, mit ihren Werten. merken() schreibt
# keine davon in den Stand, solange das Skript ihren Wert nicht ändert.
declare -A GEERBT=()
for geerbter_name in $(compgen -v); do GEERBT[$geerbter_name]="${!geerbter_name-}"; done
unset geerbter_name

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ "${PARLWIN_REGRESSION_INTERN:-0}" != "1" && "${1:-}" != "--liste" && "${1:-}" != "--umgebung" && "${1:-}" != "--abbau" ]]; then
  exec node "${ROOT_DIR}/tests/regression/direkt.mjs" e2e -- "$@"
fi

# Aufruf:
#   run-compose-e2e.sh                 der volle Lauf: frischer Stack, alle Abschnitte, Abbau
#   run-compose-e2e.sh --nur <a,b,…>   nur diese Abschnitte, gegen einen laufenden Stack
#   run-compose-e2e.sh --liste         die Abschnitte mit Art, Abhängigkeiten und ob im vollen Lauf
#   run-compose-e2e.sh --umgebung      die Umgebung, mit der dieses Skript den Stack beschreibt
#   run-compose-e2e.sh --abbau         entfernt den Stack dieses Checkouts, wenn er ihm gehört (npm run stop:e2e)
# Ein roter Abschnitt hält die übrigen nicht auf; gesperrt sind nur die, die
# ihn voraussetzen. Jeder Abschnitt meldet Beginn und Ende als Zeile «##INT {json}».
MODUS="voll"
NUR=""
case "${1:-}" in
  --liste) MODUS="liste" ;;
  --umgebung) MODUS="umgebung" ;;
  --abbau) MODUS="abbau" ;;
  --nur) MODUS="nur"; NUR="${2:?--nur braucht eine Liste von Abschnitten}" ;;
  "") ;;
  *) echo "Aufruf: $0 [--nur <abschnitte> | --liste | --umgebung | --abbau]" >&2; exit 2 ;;
esac

# Der Stack gehört dem Checkout (tests/stack.sh): Projekt, Labels, Sperre und
# der geprüfte Abbau. --liste und --umgebung ändern nichts am Stack und nehmen
# keine Sperre.
source "${ROOT_DIR}/tests/stack.sh"
if [[ "$MODUS" == "voll" || "$MODUS" == "nur" || "$MODUS" == "abbau" ]]; then
  stack_use parlwin_e2e
else
  export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-parlwin_e2e-${E2E_OWNER}}"
fi
COMPOSE=(docker compose)
export COMPOSE_FILE="${ROOT_DIR}/docker-compose.yml:${ROOT_DIR}/tests/e2e/docker-compose.e2e.yml${PARLWIN_COMPOSE_ZUSATZ:+:${PARLWIN_COMPOSE_ZUSATZ}}"
export NEXTCLOUD_DB_PASSWORD="${NEXTCLOUD_DB_PASSWORD:-parlwin_db_local_ChangeMe_2026}"
export NEXTCLOUD_ADMIN_PASSWORD="${NEXTCLOUD_ADMIN_PASSWORD:-parlwin_admin_local_ChangeMe_2026}"
export NEXTCLOUD_HTTP_PORT="${NEXTCLOUD_HTTP_PORT:-29824}"

# Der Testlauf darf nie an einem belegten Host-Port scheitern und nie eine
# laufende Entwicklungs- oder Testinstanz verdrängen: ist der gewünschte Port
# belegt, wird der nächste freie genommen. Der Stack spricht intern ohnehin über
# Container-Namen, der Host-Port dient nur dem Blick von aussen.
port_belegt() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null || return 1
  exec 3<&-
  return 0
}
if port_belegt "$NEXTCLOUD_HTTP_PORT"; then
  urspruenglicher_port="$NEXTCLOUD_HTTP_PORT"
  freier_port=""
  kandidat=$((urspruenglicher_port + 1))
  grenze=$((urspruenglicher_port + 50))
  while [ "$kandidat" -le "$grenze" ]; do
    if ! port_belegt "$kandidat"; then
      freier_port="$kandidat"
      break
    fi
    kandidat=$((kandidat + 1))
  done
  [ -n "$freier_port" ] || {
    echo "[E2E] Kein freier Host-Port zwischen ${urspruenglicher_port} und ${grenze} gefunden" >&2
    exit 1
  }
  export NEXTCLOUD_HTTP_PORT="$freier_port"
  echo "[E2E] Host-Port ${urspruenglicher_port} ist belegt — der Testlauf nutzt ${NEXTCLOUD_HTTP_PORT}"
fi
export HOST="${HOST:-nextcloud-nginx:8080}"
export PROTOCOL="${PROTOCOL:-http}"
# Frontend-WS-URL: muss vom BROWSER erreichbar sein, nicht der interne Broker-Host.
# Der Browser spricht nextcloud-nginx:8080 an; nginx proxyt /ws/parlwin/ zum Broker.
export PARLWIN_REALTIME_WS_URL="${PARLWIN_REALTIME_WS_URL:-ws://nextcloud-nginx:8080/ws/parlwin/}"
export PARLWIN_REALTIME_PUBLISH_URL="${PARLWIN_REALTIME_PUBLISH_URL:-http://parlwin-realtime:3001/publish}"
export PARLWIN_REALTIME_SECRET="${PARLWIN_REALTIME_SECRET:-parlwin_realtime_local_ChangeMe_2026}"
export PARLWIN_REALTIME_AUTH_REQUIRED="${PARLWIN_REALTIME_AUTH_REQUIRED:-1}"
export PARLWIN_NEXTCLOUD_BASE_URL="${PARLWIN_NEXTCLOUD_BASE_URL:-http://nextcloud-nginx:8080}"
# Geschäfte OHNE Limit: die Quelle liefert ihre Liste unsortiert (gemessen am
# 2026-08-28: 1236 Einträge, beginnend mit 2021.82, 2021.27, 2018.8 …), und das
# Budget-Geschäft — die Weisung, aus der jeder Budget-Import sein Budgetbuch
# holt — stand darin an Position 1137. Jedes Limit schneidet es damit weg, der
# Import antwortet mit 500 und die ganze Budget-Familie (F74–F104) fällt aus.
# Ein höherer Wert verschiebt das Problem nur; die Reihenfolge ist nicht stabil.
export PARLWIN_SYNC_LIMIT_GESCHAEFTE="${PARLWIN_SYNC_LIMIT_GESCHAEFTE:-}"
# Sitzungen OHNE Limit, aus demselben Grund: Die Liste der Quelle ist ebenfalls
# unsortiert (gemessen am 2026-09-05: die ersten 60 von 255 Einträgen sind die
# beiden angesetzten Sitzungen und Sitzungen aus 2018 bis 2022). Das Traktandum
# «Abnahme Parlaments-Protokolle» trägt den Entwurf des Protokolls erst seit
# Mitte 2023 als Dokument, also schneidet jedes Limit den Fall weg, den F115
# prüft. Der volle Abgleich der Sitzungen dauert rund eine Minute.
export PARLWIN_SYNC_LIMIT_SITZUNGEN="${PARLWIN_SYNC_LIMIT_SITZUNGEN:-}"
# Mitglieder, Kommissionen und Fraktionen OHNE Limit: Die Limits hielten den
# Abgleich gegen die echte Webseite kurz. Die Quelle ist jetzt die lokale
# Gegenstelle, die aus Dateien antwortet — und ein Limit schnitt genau die
# Mitglieder weg, die eine Funktion tragen: Gemessen am 2026-10-15 blieben von
# der Mitgliederliste 19 aktive übrig, und der Präsident mit der Kennung 281201
# war nicht darunter, weshalb die Mitgliederansicht keine Fraktionsrolle zeigte.
export PARLWIN_SYNC_LIMIT_MITGLIEDER="${PARLWIN_SYNC_LIMIT_MITGLIEDER:-}"
export PARLWIN_SYNC_LIMIT_KOMMISSIONEN="${PARLWIN_SYNC_LIMIT_KOMMISSIONEN:-}"
export PARLWIN_SYNC_LIMIT_FRAKTIONEN="${PARLWIN_SYNC_LIMIT_FRAKTIONEN:-}"

export NEXTCLOUD_SIGNALING_SECRET="${NEXTCLOUD_SIGNALING_SECRET:-parlwin_e2e_signaling_ChangeMe_2026}"
export NEXTCLOUD_TURN_SECRET="${NEXTCLOUD_TURN_SECRET:-parlwin_e2e_turn_ChangeMe_2026}"
export TURN_HOST="coturn"

BASE_URL="http://nextcloud-nginx:8080/index.php/apps/parlwin"
STATUS_URL="http://nextcloud-nginx:8080/status.php"
TEMP_DIR="$(mktemp -d)"
LAST_STATUS=""
LAST_BODY=""
TABLE_PREFIX=""

cleanup() {
  local status=0
  # Der Stack fällt nur im vollen Lauf dieses Skripts und nur ohne
  # PARLWIN_STACK_BEHALTEN=1; --nur, --liste und --umgebung lassen ihn stehen.
  # Er fällt nur, wenn er diesem Checkout gehört; ein Abbau, der fehlschlägt,
  # färbt den Lauf rot (stack_finish).
  if [[ "$MODUS" == "voll" && "${PARLWIN_STACK_BEHALTEN:-0}" != "1" ]]; then
    stack_down || status=1
  fi
  rm -rf "$TEMP_DIR"
  return "$status"
}
STACK_CLEANUP=cleanup
trap stack_finish EXIT
# Ein Signal der Warteschlange beendet das Skript mit dem üblichen Code und lässt
# die EXIT-Falle laufen; ohne diese Zeilen bliebe der Stack stehen.
trap 'exit 130' INT
trap 'exit 143' TERM HUP

fail() {
  echo "E2E FEHLER: $1" >&2
  # Die Antwort selbst nennt bei den Endpunkten von parlwin den Grund: sie
  # trägt das Feld «fehler» mit der Meldung der Ausnahme. Ohne diese Zeile
  # stand im Protokoll nur der Status 500, und die Ursache war nicht zu sehen
  # (gemessen am 24.10.2026 bei PUT /geschaefte/1/stammdaten).
  if [[ -n "${LAST_BODY:-}" ]]; then
    echo "[E2E] Diagnose: Antwort des Servers:" >&2
    printf '%s\n' "${LAST_BODY:0:2000}" >&2
  fi
  echo "[E2E] Diagnose: parlwin-Zeilen aus nextcloud.log (letzte 40)" >&2
  docker compose exec -T nextcloud-php-fpm php -r '
    foreach (["/app/data/nextcloud.log", "/var/www/html/data/nextcloud.log", "/data/nextcloud.log"] as $pfad) {
      if (!is_readable($pfad)) { continue; }
      $zeilen = array_filter(explode("\n", (string) file_get_contents($pfad)), static fn ($z) => stripos($z, "parlwin") !== false);
      echo implode("\n", array_slice($zeilen, -40)), "\n";
      break;
    }
  ' >&2 || true
  # Server-Log zur Ursache mitliefern (z.B. die Exception hinter einem 500).
  echo "[E2E] Diagnose: php-fpm-Log (letzte 60 Zeilen)" >&2
  docker compose logs --tail 60 nextcloud-php-fpm >&2 || true
  exit 1
}

assert_eq() {
  local actual="$1"
  local expected="$2"
  local msg="$3"
  if [[ "$actual" != "$expected" ]]; then
    fail "$msg (ist=$actual erwartet=$expected)"
  fi
}

assert_non_empty() {
  local value="$1"
  local msg="$2"
  if [[ -z "$value" ]]; then
    fail "$msg"
  fi
}

assert_int_ge() {
  local value="$1"
  local minimum="$2"
  local msg="$3"
  if (( value < minimum )); then
    fail "$msg (ist=$value minimum=$minimum)"
  fi
}

assert_json() {
  local jq_expr="$1"
  local msg="$2"
  if ! jq -e "$jq_expr" <<<"$LAST_BODY" >/dev/null 2>&1; then
    fail "$msg; Antwort: $LAST_BODY"
  fi
}

# Für Antworten, die kein JSON sind (z.B. die Druckansicht des Votums).
assert_body_contains() {
  local needle="$1"
  local msg="$2"
  if [[ "$LAST_BODY" != *"$needle"* ]]; then
    fail "$msg (erwartet: «$needle»)"
  fi
}

assert_body_not_contains() {
  local needle="$1"
  local msg="$2"
  if [[ "$LAST_BODY" == *"$needle"* ]]; then
    fail "$msg (gefunden: «$needle»)"
  fi
}

occ() {
  docker compose exec -T nextcloud-php-fpm php occ "$@"
}

sql() {
  local query="$1"
  shift
  docker compose exec -T nextcloud-db mariadb -N -B \
    -unextcloud "-p${NEXTCLOUD_DB_PASSWORD}" nextcloud "$@" -e "$query"
}

api_request() {
  local method="$1"
  local user="$2"
  local token="$3"
  local path="$4"
  shift 4

  local body_file="${TEMP_DIR}/body.$RANDOM.$RANDOM.json"
  local marker="__PARLWIN_HTTP_STATUS__:"
  local data_json='[]'
  local data_pairs=()
  local response

  while (($#)); do
    case "$1" in
      --data-urlencode)
        [[ $# -ge 2 ]] || fail "Fehlender Wert für --data-urlencode"
        data_pairs+=("$2")
        shift 2
        ;;
      *)
        fail "Nicht unterstütztes API-Argument im E2E-Skript: $1"
        ;;
    esac
  done

  if ((${#data_pairs[@]} > 0)); then
    data_json="$(printf '%s\n' "${data_pairs[@]}" | jq -R . | jq -sc .)"
  fi

  response="$(
    docker compose exec -T nextcloud-php-fpm php -r '
$method = $argv[1] ?? "GET";
$url = $argv[2] ?? "";
$user = $argv[3] ?? "";
$token = $argv[4] ?? "";
$pairs = json_decode($argv[5] ?? "[]", true);
if (!is_array($pairs)) {
    $pairs = [];
}
$payload = [];
foreach ($pairs as $entry) {
    $parts = explode("=", (string)$entry, 2);
    $key = $parts[0] ?? "";
    $value = $parts[1] ?? "";
    if ($key === "") {
        continue;
    }
    $payload[$key] = $value;
}
$headers = [
    "OCS-APIRequest: true",
    "Accept: application/json",
];
if ($user !== "" || $token !== "") {
    $headers[] = "Authorization: Basic " . base64_encode($user . ":" . $token);
}
$options = [
    "http" => [
        "method" => $method,
        "header" => implode("\r\n", $headers) . "\r\n",
        "ignore_errors" => true,
        "timeout" => 120,
    ],
];
if (!in_array($method, ["GET", "HEAD", "DELETE"], true) && count($payload) > 0) {
    $options["http"]["header"] .= "Content-Type: application/x-www-form-urlencoded\r\n";
    $options["http"]["content"] = http_build_query($payload, "", "&", PHP_QUERY_RFC3986);
}
$context = stream_context_create($options);
$body = @file_get_contents($url, false, $context);
if ($body === false) {
    $body = "";
}
$status = 0;
if (isset($http_response_header[0]) && preg_match("/\s(\d{3})\s/", $http_response_header[0], $m)) {
    $status = (int)$m[1];
}
echo "__PARLWIN_HTTP_STATUS__:" . $status . "\n";
echo $body;
' -- "$method" "$BASE_URL$path" "$user" "$token" "$data_json"
  )"
  LAST_STATUS="$(sed -n '1s/^'"${marker}"'//p' <<<"$response" | tr -d '\r')"
  LAST_BODY="$(tail -n +2 <<<"$response")"
  printf '%s' "$LAST_BODY" >"$body_file"
}

api_expect_status() {
  local method="$1"
  local user="$2"
  local token="$3"
  local path="$4"
  local status="$5"
  shift 5
  api_request "$method" "$user" "$token" "$path" "$@"
  assert_eq "$LAST_STATUS" "$status" "HTTP-Status falsch für ${method} ${path}"
}

create_user_if_missing() {
  local uid="$1"
  local pass="$2"
  if ! occ user:info "$uid" >/dev/null 2>&1; then
    docker compose exec -T -e "OC_PASS=${pass}" nextcloud-php-fpm \
      php occ user:add "$uid" --display-name="$uid" --password-from-env >/dev/null
  else
    docker compose exec -T -e "OC_PASS=${pass}" nextcloud-php-fpm \
      php occ user:resetpassword "$uid" --password-from-env >/dev/null
  fi
}

create_app_password() {
  local uid="$1"
  local name="$2"
  local raw
  raw="$(occ user:auth-tokens:add "$uid" --name="$name" --no-interaction)"
  awk '/^app password:/{getline; gsub(/^[ \t]+|[ \t]+$/, ""); print; exit}' <<<"$raw"
}

# WebDAV/OCS-Request als Nutzer (Basic-Auth via App-Passwort), liefert den
# HTTP-Statuscode auf stdout. Läuft im PHP-FPM-Container gegen den internen Host
# (im E2E-Stack ist kein Host-Port veröffentlicht).
# Aufruf: http_status_as METHODE UID TOKEN PFAD [BODY] [CONTENT_TYPE] [EXTRA_HEADER]
http_status_as() {
  docker compose exec -T \
    -e HX_M="$1" -e HX_U="$2" -e HX_TOK="$3" -e HX_PATH="$4" \
    -e HX_BODY="${5:-}" -e HX_CT="${6:-application/octet-stream}" -e HX_EXTRA="${7:-}" \
    nextcloud-php-fpm php -r '
    $h  = "Authorization: Basic ".base64_encode(getenv("HX_U").":".getenv("HX_TOK"))."\r\n";
    $h .= "OCS-APIRequest: true\r\n";
    $h .= "Content-Type: ".getenv("HX_CT")."\r\n";
    $extra = getenv("HX_EXTRA"); if ($extra !== false && $extra !== "") { $h .= $extra."\r\n"; }
    $opts = ["method"=>getenv("HX_M"), "header"=>$h, "ignore_errors"=>true, "timeout"=>20];
    $body = getenv("HX_BODY"); if ($body !== false && $body !== "") { $opts["content"]=$body; }
    $ctx = stream_context_create(["http"=>$opts]);
    @file_get_contents("http://nextcloud-nginx:8080".getenv("HX_PATH"), false, $ctx);
    $code = "000";
    if (isset($http_response_header[0]) && preg_match("#\s(\d{3})\s#", $http_response_header[0], $m)) { $code = $m[1]; }
    echo $code;
  '
}

websocket_expect_denied() {
  local auth_b64="${1:-}"
  docker compose exec -T -e "WS_AUTH_B64=${auth_b64}" parlwin-realtime /usr/bin/node -e '
    const WebSocket = require("ws");
    const auth = process.env.WS_AUTH_B64 || "";
    const ws = new WebSocket("ws://127.0.0.1:3001/ws", {
      handshakeTimeout: 3000,
      headers: auth ? { Authorization: `Basic ${auth}` } : {},
    });
    ws.on("open", () => { ws.terminate(); process.exit(1); });
    ws.on("unexpected-response", (_req, res) => {
      res.resume();
      process.exit([401, 403].includes(res.statusCode) ? 0 : 1);
    });
    ws.on("error", () => process.exit(1));
    setTimeout(() => { ws.terminate(); process.exit(1); }, 5000);
  '
}

websocket_expect_authorized() {
  local auth_b64="$1"
  docker compose exec -T -e "WS_AUTH_B64=${auth_b64}" parlwin-realtime /usr/bin/node -e '
    const WebSocket = require("ws");
    const auth = process.env.WS_AUTH_B64 || "";
    if (!auth) process.exit(2);
    const ws = new WebSocket("ws://127.0.0.1:3001/ws", {
      handshakeTimeout: 3000,
      headers: { Authorization: `Basic ${auth}` },
    });
    let connected = false;
    ws.on("message", (raw) => {
      try {
        const parsed = JSON.parse(raw.toString());
        if (parsed.type === "realtime.connected") {
          connected = true;
          ws.close();
        }
      } catch (_err) {}
    });
    ws.on("error", () => process.exit(1));
    ws.on("close", () => process.exit(connected ? 0 : 1));
    setTimeout(() => {
      ws.terminate();
      process.exit(connected ? 0 : 1);
    }, 5000);
  '
}

realtime_runtime_expect_non_root_and_immutable() {
  local ws_version
  ws_version="$(node -p "require('./realtime-server/package-lock.json').packages['node_modules/ws'].version")"
  docker compose exec -T -e "WS_LOCK_VERSION=${ws_version}" parlwin-realtime /usr/bin/node -e '
    const fs = require("fs");
    if (require("ws/package.json").version !== process.env.WS_LOCK_VERSION) {
      console.error("Das ausgelieferte ws stimmt nicht mit der geprüften Lockdatei überein");
      process.exit(1);
    }
    const uid = typeof process.getuid === "function" ? process.getuid() : -1;
    if (uid === 0) {
      console.error("parlwin-realtime läuft als root");
      process.exit(1);
    }
    try {
      fs.appendFileSync("/app/server.js", "\n// write test\n");
      console.error("server.js ist im Runtime-Container schreibbar");
      process.exit(1);
    } catch (err) {
      if (err && (err.code === "EACCES" || err.code === "EROFS")) {
        process.exit(0);
      }
      console.error("unerwarteter Fehler beim Schreibtest", err && err.code);
      process.exit(1);
    }
  '
}

realtime_health_ok_internal() {
  docker compose exec -T parlwin-realtime /usr/bin/node -e '
    const http = require("http");
    const req = http.get("http://127.0.0.1:3001/health", (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        if (res.statusCode !== 200) {
          process.exit(1);
          return;
        }
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const ok = parsed && parsed.ok === true && parsed.authRequired === true && parsed.authUrlConfigured === true;
          process.exit(ok ? 0 : 1);
        } catch (_err) {
          process.exit(1);
        }
      });
    });
    req.on("error", () => process.exit(1));
    req.setTimeout(1500, () => {
      req.destroy();
      process.exit(1);
    });
  '
}

assert_compose_project_isolation() {
  local dev_project="${PARLWIN_DEV_COMPOSE_PROJECT:-parlwin_dev}"
  if [[ "${COMPOSE_PROJECT_NAME}" == "${dev_project}" ]]; then
    fail "E2E darf nicht im Dev-Compose-Projekt laufen (COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME})"
  fi
}

assert_package_scripts_use_direct_compose() {
  # Die Skriptnamen sind die der übrigen Projekte der Familie: «start» im
  # Vordergrund mit den Protokollen, «start:daemon» im Hintergrund. Beide
  # starten direkt compose, mit Neubau und ohne übrig gebliebene Container.
  grep -q '"start": "docker compose up --build --force-recreate --remove-orphans"' package.json \
    || fail "npm start muss direkt docker compose up mit --force-recreate --remove-orphans ausführen"
  grep -q '"start:daemon": "docker compose up -d --build --force-recreate --remove-orphans"' package.json \
    || fail "npm run start:daemon muss dasselbe im Hintergrund ausführen"
  grep -q '"stop": "docker compose down --remove-orphans"' package.json \
    || fail "npm stop muss direkt docker compose down --remove-orphans ausführen"
}

assert_admin_sync_error_messages_are_meaningful() {
  grep -q 'Sicherheitsprüfung ist fehlgeschlagen (HTTP 412)' parlwin/templates/admin.php \
    || fail "Admin-UI muss 412 mit aussagekräftiger Meldung statt nur Statuscode anzeigen"
}

assert_admin_sync_uses_tokened_headers() {
  grep -q "headers\\['OCS-APIRequest'\\] = 'true'" parlwin/templates/admin.php \
    || fail "Admin-UI muss OCS-APIRequest Header für Settings-API setzen"
  grep -q "headers\\['X-Requesttoken'\\] = token" parlwin/templates/admin.php \
    || fail "Admin-UI muss X-Requesttoken Header setzen"
  grep -q 'headers.Requesttoken = token' parlwin/templates/admin.php \
    || fail "Admin-UI muss Requesttoken Header setzen"
  grep -q "OC\\.Util\\.getRequestToken" parlwin/templates/admin.php \
    || fail "Admin-UI muss Request-Token über OC.Util.getRequestToken auflösen"
  grep -q "input\\[name=\"requesttoken\"\\]" parlwin/templates/admin.php \
    || fail "Admin-UI muss Hidden-Input requesttoken als Fallback auslesen"
  if grep -q 'authHeaders({}, false)' parlwin/templates/admin.php; then
    fail "Admin-UI darf bei Admin-Settings-API keinen tokenlosen Header-Pfad verwenden"
  fi
}

# --- Abschnitte -------------------------------------------------------------

# Im Lauf über alle Gruppen baut tests/regression/stack.mjs die Images nach
# ihren Marken; dann startet der Stack ohne Bau.
BAU_ARG=(--build)
if [[ "${PARLWIN_OHNE_BAU:-0}" == "1" ]]; then
  BAU_ARG=()
fi

# Die Nutzer des Browser-Tests; tests/regression/stack.mjs liest sie über --umgebung.
export PW_U1="parlwin_praesidium" PW_P1="PwtP4ss!Praesidium"
export PW_U2="parlwin_protokoll"  PW_P2="PwtP4ss!Protokoll"
export PW_U3="parlwin_mitglied"   PW_P3="PwtP4ss!Mitglied"
export PW_ADMIN_PASS="${NEXTCLOUD_ADMIN_PASSWORD}"

# Der Stand zwischen den Abschnitten. Jeder Abschnitt läuft in einer eigenen
# Subshell, damit ein Fehler (fail, set -e) nur ihn beendet. Was er an
# Variablen setzt, schreibt merken() nach seinem Ende in ZUSTAND; der nächste
# liest es ein. Im Lauf über alle Gruppen liegt ZUSTAND_DIR je Stack
# ausserhalb von TEMP_DIR und gilt über mehrere Aufrufe.
# Der Stand hält die App-Passwörter der Testnutzer, die spätere Abschnitte
# für ihre Anfragen brauchen; nur das eigene Konto kann ihn lesen.
umask 077
ZUSTAND_DIR="${PARLWIN_ZUSTAND_DIR:-${TEMP_DIR}/zustand}"
mkdir -p "${ZUSTAND_DIR}/ergebnis"
chmod 700 "$ZUSTAND_DIR" "${ZUSTAND_DIR}/ergebnis"
ZUSTAND="${ZUSTAND_DIR}/variablen.sh"
touch "$ZUSTAND"
chmod 600 "$ZUSTAND"
# ADMIN_AUTH_B64 entsteht aus ADMIN_TOKEN, dort wo er gebraucht wird, und steht nicht im Stand.
NICHT_MERKEN='^(GEERBT|BASH.*|EUID|PPID|UID|SHELLOPTS|BASHOPTS|PIPESTATUS|GROUPS|FUNCNAME|RANDOM|SRANDOM|SECONDS|LINENO|HISTCMD|EPOCHSECONDS|EPOCHREALTIME|OPTIND|OPTERR|OPTARG|IFS|PS[0-9]|PWD|OLDPWD|HOME|PATH|SHLVL|TEMP_DIR|ZUSTAND.*|NICHT_MERKEN|MODUS|NUR|GEWAEHLT|ABSCHNITTE|FEHLER|BAU_ARG|ROOT_DIR|COMPOSE_.*|PARLWIN_.*|PW_.*|NEXTCLOUD_.*|HOST|PROTOCOL|BASE_URL|STATUS_URL|LAST_BODY|LAST_STATUS|STATUS_BODY|QUELLE_LOG|QUELLE_LOG_AB|DOKUMENTE|VERTRAG_DOKUMENTE|FRONTEND_HTML|FRONTEND_CSS|DISCOVERY_XML|CAPS_JSON|EDITOR_HTML|SETUP_JSON|SETUP_OFFEN|SITZUNGEN_JSON|AKTIVE_MITGLIEDER_JSON|DOK_TEXT|CUSTOM_APP_IDS|CRON_PROG|ADMIN_AUTH_B64)$'

merken() {
  local name zeile flags rest
  : >"${ZUSTAND}.neu"
  for name in $(compgen -v); do
    [[ "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] || continue
    [[ "$name" =~ $NICHT_MERKEN ]] && continue
    [[ -v "GEERBT[$name]" && "${GEERBT[$name]}" == "${!name-}" ]] && continue
    zeile="$(declare -p "$name" 2>/dev/null)" || continue
    flags="${zeile#declare -}"
    flags="${flags%% *}"
    rest="${zeile#declare -${flags} }"
    [[ "$flags" == *r* ]] && continue
    [[ "$flags" == "-" ]] && flags=""
    # -g: Das Einlesen geschieht in einer Funktion; ohne -g wären die
    # Variablen dort lokal.
    printf 'declare -g%s %s\n' "$flags" "$rest" >>"${ZUSTAND}.neu"
  done
  mv "${ZUSTAND}.neu" "$ZUSTAND"
}

ergebnis_von() { cat "${ZUSTAND_DIR}/ergebnis/${1//:/_}" 2>/dev/null || true; }
setze_ergebnis() { printf '%s' "$2" >"${ZUSTAND_DIR}/ergebnis/${1//:/_}"; }
melde() { printf '##INT %s\n' "$1"; }

FEHLER=0
# lauf_abschnitt <kennung> <funktion> [<voraussetzung> …]
lauf_abschnitt() {
  local id="$1" fn="$2" dep stand_dep beginn rc ergebnis
  shift 2
  for dep in "$@"; do
    stand_dep="$(ergebnis_von "$dep")"
    if [[ "$stand_dep" != "bestanden" ]]; then
      setze_ergebnis "$id" gesperrt
      echo "[E2E] GESPERRT ${id}: ${dep} ist ${stand_dep:-nicht gelaufen}" >&2
      melde "$(jq -cn --arg id "$id" --arg dep "$dep" '{ereignis:"ende",id:$id,ergebnis:"gesperrt",wegen:$dep,sekunden:0}')"
      FEHLER=$((FEHLER + 1))
      return 0
    fi
  done
  echo "[E2E] ▶ ${id}"
  melde "$(jq -cn --arg id "$id" '{ereignis:"beginn",id:$id}')"
  beginn=$SECONDS
  set +e
  ( set -euo pipefail; source "$ZUSTAND"; "$fn"; merken )
  rc=$?
  set -e
  if [[ "$rc" -eq 0 ]]; then ergebnis="bestanden"; else ergebnis="rot"; FEHLER=$((FEHLER + 1)); fi
  setze_ergebnis "$id" "$ergebnis"
  echo "[E2E] ${ergebnis^^} ${id} ($((SECONDS - beginn))s)"
  melde "$(jq -cn --arg id "$id" --arg e "$ergebnis" --argjson s "$((SECONDS - beginn))" --argjson rc "$rc" '{ereignis:"ende",id:$id,ergebnis:$e,sekunden:$s,exit:$rc}')"
}

# int:projekt-statisch
pr_projekt_statisch() {
assert_compose_project_isolation
assert_package_scripts_use_direct_compose
assert_admin_sync_error_messages_are_meaningful
assert_admin_sync_uses_tokened_headers
}

# aufbau:start
ab_start() {
  echo "[E2E] Starte frischen Stack"
  if [[ "${PARLWIN_STACK_VORHANDEN:-0}" == "1" ]]; then
    echo "[E2E] Der Stack ${COMPOSE_PROJECT_NAME} läuft schon und wird weiter benutzt"
    return 0
  fi
  assert_compose_project_isolation
  # Ein Stack, der nicht aufgelistet werden kann oder fremde Ressourcen hält,
  # bleibt stehen, und der Lauf beginnt nicht.
  stack_down || fail "Der Stack ${COMPOSE_PROJECT_NAME} konnte vor dem Start nicht entfernt werden"
  docker compose up -d "${BAU_ARG[@]}" --remove-orphans --force-recreate
}

# int:janus
pr_janus() {
  node "${PARLWIN_STACK_WURZEL:-$ROOT_DIR}/tests/regression/janus.mjs"
}

# aufbau:nextcloud
ab_nextcloud() {
echo "[E2E] Warte auf Nextcloud-Initialisierung"
for _ in $(seq 1 180); do
  STATUS_BODY="$(docker compose exec -T nextcloud-php-fpm php -r 'echo @file_get_contents("http://nextcloud-nginx:8080/status.php");')"
  if jq -e '.installed == true' <<<"$STATUS_BODY" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
STATUS_BODY="$(docker compose exec -T nextcloud-php-fpm php -r 'echo @file_get_contents("http://nextcloud-nginx:8080/status.php");')"
jq -e '.installed == true' <<<"$STATUS_BODY" >/dev/null || fail "Nextcloud wurde nicht rechtzeitig initialisiert"
}

# int:talk-janus / int:talk-audio
talk_projekt_pruefen() {
  local ids id facts stack_wurzel="$ROOT_DIR" owner="${PARLWIN_STACK_OWNER:-${PACTA_LOCK_HOLDER_MACHINE:-}}"
  if [[ -v PARLWIN_STACK_WURZEL ]]; then
    stack_wurzel="$PARLWIN_STACK_WURZEL"
  fi
  [[ -n "$stack_wurzel" && -d "$stack_wurzel" ]] || {
    echo '[E2E] Die gebundene Stackwurzel fehlt oder ist kein vorhandenes Verzeichnis' >&2
    return 1
  }
  [[ -n "$owner" && ( -z "${PACTA_LOCK_HOLDER_MACHINE:-}" || "$owner" == "$PACTA_LOCK_HOLDER_MACHINE" ) ]] || {
    echo '[E2E] Die Talk-Prüfung benötigt den tatsächlichen gespeicherten oder Queue-Ersteller' >&2
    return 1
  }
  ids="$(docker ps --all --quiet --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}")" || return 1
  for id in $ids; do
    [[ "$id" =~ ^[a-f0-9]{12,64}$ ]] || return 1
    facts="$(docker inspect --format '{{json .Config.Labels}}' "$id")" || return 1
    jq -e --arg project "$COMPOSE_PROJECT_NAME" --arg root "$stack_wurzel" --arg owner "$owner" '
      .["com.docker.compose.project"] == $project
      and .["com.docker.compose.project.working_dir"] == $root
      and (.["claude.machine-run"] // "") == $owner
    ' <<<"$facts" >/dev/null || {
      echo '[E2E] Talk-Prüfung verweigert einen Container eines anderen Aufrufers oder Verzeichnisses' >&2
      return 1
    }
  done
}

talk_runtime_starten() {
  local image facts
  TALK_RUNTIME_METADATA="${ROOT_DIR}/tests/e2e/talk-runtime.json"
  TALK_RUNTIME_IMAGE_ID="$(jq -er '.imageId' "$TALK_RUNTIME_METADATA")" || return 1
  image="$(jq -er '.image' "$TALK_RUNTIME_METADATA")" || return 1
  [[ "$(docker image inspect --format '{{.Id}}' "$image")" == "$TALK_RUNTIME_IMAGE_ID" ]] || {
    echo '[E2E] Das tatsächliche Talk-Testimage entspricht nicht dem vorbereiteten Stand' >&2
    return 1
  }
  assert_compose_project_isolation || return 1
  talk_projekt_pruefen || return 1
  docker compose up -d --no-build --no-deps talk-media || return 1
  talk_projekt_pruefen || return 1
  TALK_RUNTIME_CONTAINER="$(docker compose ps --quiet talk-media)" || return 1
  [[ "$TALK_RUNTIME_CONTAINER" =~ ^[a-f0-9]{12,64}$ ]] || return 1
  facts="$(docker inspect --format '{"image":{{json .Image}},"user":{{json .Config.User}},"network":{{json .HostConfig.NetworkMode}},"privileged":{{json .HostConfig.Privileged}},"running":{{json .State.Running}}}' "$TALK_RUNTIME_CONTAINER")" || return 1
  jq -e --arg image "$TALK_RUNTIME_IMAGE_ID" '.image == $image and .user == "pwuser" and .network != "host" and .privileged == false and .running == true' <<<"$facts" >/dev/null || {
    echo '[E2E] Die tatsächliche Talk-Runtime verletzt Image-, Nutzer- oder Netzwerkvorgaben' >&2
    return 1
  }
}

talk_medien_pruefen() {
  local selected="$1" metadata expected worker janus rc
  local -x PARLWIN_TALK_CASE PARLWIN_TALK_OWNER PARLWIN_TALK_IMAGE_ID
  local -x PARLWIN_TALK_SOURCE_HASHES PARLWIN_TALK_JANUS_IPS PARLWIN_TALK_ADMIN_PASSWORD
  talk_runtime_starten || return 1
  metadata="$TALK_RUNTIME_METADATA"
  expected="$TALK_RUNTIME_IMAGE_ID"
  worker="$TALK_RUNTIME_CONTAINER"
  janus="$(docker compose ps --quiet janus)" || return 1
  [[ "$janus" =~ ^[a-f0-9]{12,64}$ ]] || return 1
  export PARLWIN_TALK_CASE="$selected"
  export PARLWIN_TALK_OWNER="${PARLWIN_STACK_OWNER:-${PACTA_LOCK_HOLDER_MACHINE:-}}"
  export PARLWIN_TALK_IMAGE_ID="$expected"
  PARLWIN_TALK_SOURCE_HASHES="$(jq -c '.sources' "$metadata")"
  PARLWIN_TALK_JANUS_IPS="$(docker inspect --format '{{json .NetworkSettings.Networks}}' "$janus" | jq -c '[.[] | .IPAddress, .GlobalIPv6Address | select(. != "")] | unique')"
  export PARLWIN_TALK_SOURCE_HASHES PARLWIN_TALK_JANUS_IPS
  export PARLWIN_TALK_ADMIN_PASSWORD="$NEXTCLOUD_ADMIN_PASSWORD"
  export COMPOSE_PROJECT_NAME
  rc=0
  docker compose exec -T \
    -e PARLWIN_TALK_CASE -e PARLWIN_TALK_OWNER -e PARLWIN_TALK_IMAGE_ID \
    -e PARLWIN_TALK_SOURCE_HASHES -e PARLWIN_TALK_JANUS_IPS \
    -e PARLWIN_TALK_ADMIN_PASSWORD -e COMPOSE_PROJECT_NAME \
    talk-media python3 - <"${ROOT_DIR}/tests/e2e/talk-runtime.py" || rc=$?
  return "$rc"
}

pr_talk_janus() { talk_medien_pruefen janus; }
pr_talk_audio() { talk_medien_pruefen talk; }
pr_talk_relay() { talk_medien_pruefen talk-relay; }

turn_transport_pruefen() {
  local selected="$1" rc=0
  local -x PARLWIN_TALK_CASE PARLWIN_TALK_IMAGE_ID PARLWIN_TALK_SOURCE_HASHES
  local -x TURN_TEST_HOST TURN_TEST_PORT TURN_TEST_SHARED_SECRET
  talk_runtime_starten || return 1
  export PARLWIN_TALK_CASE="turn-${selected}"
  export PARLWIN_TALK_IMAGE_ID="$TALK_RUNTIME_IMAGE_ID"
  PARLWIN_TALK_SOURCE_HASHES="$(jq -c '.sources' "$TALK_RUNTIME_METADATA")" || return 1
  export PARLWIN_TALK_SOURCE_HASHES
  export TURN_TEST_HOST=coturn
  export TURN_TEST_PORT="${TURN_PORT:-3478}"
  export TURN_TEST_SHARED_SECRET="$NEXTCLOUD_TURN_SECRET"
  docker compose exec -T -e PARLWIN_TALK_CASE -e PARLWIN_TALK_IMAGE_ID -e PARLWIN_TALK_SOURCE_HASHES \
    -e TURN_TEST_HOST -e TURN_TEST_PORT -e TURN_TEST_SHARED_SECRET \
    talk-media python3 - <"${ROOT_DIR}/tests/e2e/talk-runtime.py" || rc=$?
  return "$rc"
}

pr_talk_turn_udp() { turn_transport_pruefen udp; }
pr_talk_turn_tcp() { turn_transport_pruefen tcp; }
pr_talk_turn_authentication() { turn_transport_pruefen authentication; }

pr_talk_turn_config() {
  local expected source_file php_file signal_url rc=0 cleanup_rc=0 observed
  local -x TALK_SIGNALING_URL
  talk_runtime_starten || return 1
  expected="$(jq -er '.sources["talk-turn-config.php"]' "$TALK_RUNTIME_METADATA")" || return 1
  source_file="${TEMP_DIR}/talk-turn-config.php"
  talk_projekt_pruefen || return 1
  docker compose exec -T talk-media python3 -c '
import hashlib, pathlib, sys
p = pathlib.Path("/work/talk-media/talk-turn-config.php")
if p.is_symlink() or not p.is_file(): raise RuntimeError("The canonical TURN consumer is not a regular image file")
data = p.read_bytes()
if hashlib.sha256(data).hexdigest() != sys.argv[1]: raise RuntimeError("The canonical TURN consumer differs from its image binding")
sys.stdout.buffer.write(data)
' "$expected" >"$source_file" || return 1
  php_file="/tmp/parlwin-turn-contract-${BASHPID}.php"
  talk_projekt_pruefen || return 1
  observed="$(docker compose exec -T nextcloud-php-fpm php -r '
$path = $argv[1];
$handle = fopen($path, "x");
if ($handle === false) { throw new RuntimeException("The private TURN source path already exists"); }
fwrite(STDOUT, "PARLWIN_TURN_SOURCE_CREATED\n");
fflush(STDOUT);
try {
    $source = stream_get_contents(STDIN);
    if (fwrite($handle, $source) !== strlen($source)) { throw new RuntimeException("The private TURN source could not be completely written"); }
    fclose($handle);
    chmod($path, 0600);
    echo hash_file("sha256", $path);
} catch (Throwable $error) {
    if (is_resource($handle)) { fclose($handle); }
    unlink($path);
    throw $error;
}
' "$php_file" <"$source_file")" || rc=$?
  if [[ "$observed" != $'PARLWIN_TURN_SOURCE_CREATED\n'* ]]; then
    echo '[E2E] Die eigene TURN-Prüfdatei konnte nicht angelegt werden' >&2
    return 1
  fi
  observed="${observed#*$'\n'}"
  if [[ "$observed" != "$expected" ]]; then
    echo '[E2E] Die kopierte TURN-Prüfquelle entspricht nicht der gebundenen Imagequelle' >&2
    rc=1
  else
    signal_url="$(occ config:app:get spreed signaling_servers | jq -er '.servers[0].server')" || rc=$?
    if [[ "$rc" == 0 ]]; then
      export TALK_SIGNALING_URL="$signal_url"
      talk_projekt_pruefen || rc=$?
      if [[ "$rc" == 0 ]]; then
        docker compose exec -T -e NEXTCLOUD_TURN_CONTRACT=isolated -e TALK_SIGNALING_URL \
          nextcloud-php-fpm php "$php_file" || rc=$?
      fi
    fi
  fi
  talk_projekt_pruefen || cleanup_rc=$?
  if [[ "$cleanup_rc" == 0 ]]; then
    docker compose exec -T nextcloud-php-fpm php -r '
if (file_exists($argv[1]) && !unlink($argv[1])) { throw new RuntimeException("The private TURN source could not be removed"); }
' "$php_file" || cleanup_rc=$?
  fi
  [[ "$rc" == 0 ]] || return "$rc"
  return "$cleanup_rc"
}


# int:realtime
pr_realtime() {
echo "[E2E] Prüfe den Dienst parlwin-realtime"
REALTIME_OK=0
for _ in $(seq 1 60); do
  if realtime_health_ok_internal >/dev/null 2>&1; then
    REALTIME_OK=1
    break
  fi
  sleep 1
done
[[ "$REALTIME_OK" -eq 1 ]] || fail "Realtime-Broker ist nicht erreichbar"
realtime_runtime_expect_non_root_and_immutable || fail "parlwin-realtime läuft nicht mit sicherem Runtime-User oder Build-Artefakte sind schreibbar"
}

# int:redis
pr_redis() {
  local PARLWIN_E2E_REDIS_IPC_FEHLER="${1:-0}"
  export PARLWIN_E2E_REDIS_IPC_FEHLER
  if [[ "$PARLWIN_E2E_REDIS_IPC_FEHLER" == 1 ]]; then
    echo "[E2E] Prüfe die tatsächliche Redis-IPC-Frist und das Ende nach EOF"
  else
    echo "[E2E] Prüfe Redis-Cache und Dateisperren zwischen zwei echten PHP-Prozessen"
  fi
  docker compose exec -T -e PARLWIN_E2E_REDIS_IPC_FEHLER nextcloud-php-fpm php <<'PHP'
<?php
declare(strict_types=1);

function redisPruefen(bool $erfuellt, string $meldung): void {
    if (!$erfuellt) {
        throw new RuntimeException($meldung);
    }
}

function redisZeile($rohr, int $frist): string {
    redisPruefen(stream_set_blocking($rohr, false), 'Die IPC-Pipe konnte nicht auf nonblocking gesetzt werden');
    $zeile = '';
    while (true) {
        $rest = $frist - hrtime(true);
        if ($rest <= 0) {
            throw new RuntimeException('Die Redis-IPC-Frist ist abgelaufen');
        }
        $lesen = [$rohr];
        $schreiben = null;
        $ausnahmen = null;
        $bereit = stream_select($lesen, $schreiben, $ausnahmen, intdiv($rest, 1000000000), intdiv($rest % 1000000000, 1000));
        redisPruefen($bereit !== false, 'Der Zustand der IPC-Pipe konnte nicht gelesen werden');
        if ($bereit === 0) {
            continue;
        }
        $teil = fgets($rohr);
        if ($teil === false) {
            redisPruefen(!feof($rohr), 'Der zweite PHP-Prozess endete vor seiner IPC-Antwort');
            continue;
        }
        $zeile .= $teil;
        if (str_ends_with($zeile, "\n")) {
            return $zeile;
        }
    }
}

function redisRest(array $rohre, int $frist): array {
    $ausgabe = array_fill_keys(array_keys($rohre), '');
    foreach ($rohre as $rohr) {
        redisPruefen(stream_set_blocking($rohr, false), 'Die Ausgabe-Pipe konnte nicht auf nonblocking gesetzt werden');
    }
    while ($rohre !== []) {
        foreach ($rohre as $nummer => $rohr) {
            $teil = stream_get_contents($rohr);
            redisPruefen($teil !== false, 'Die Ausgabe des zweiten PHP-Prozesses konnte nicht gelesen werden');
            $ausgabe[$nummer] .= $teil;
            if (feof($rohr)) {
                unset($rohre[$nummer]);
            }
        }
        if ($rohre === []) {
            break;
        }
        $rest = $frist - hrtime(true);
        redisPruefen($rest > 0, 'Die Redis-IPC-Frist beim Lesen bis EOF ist abgelaufen');
        $lesen = array_values($rohre);
        $schreiben = null;
        $ausnahmen = null;
        redisPruefen(stream_select($lesen, $schreiben, $ausnahmen, intdiv($rest, 1000000000), intdiv($rest % 1000000000, 1000)) !== false,
            'Der Ausgabezustand des zweiten PHP-Prozesses konnte nicht gelesen werden');
    }
    return $ausgabe;
}

if (getenv('PARLWIN_E2E_REDIS_IPC_FEHLER') === '1') {
    // Das eigene Kind antwortet erst nach EOF mit seinem tatsächlichen Ende.
    $prozess = proc_open([PHP_BINARY, '-r', 'while (fgets(STDIN) !== false) {}'],
        [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $rohre);
    redisPruefen(is_resource($prozess), 'Die eigene IPC-Fehlerfixture konnte nicht gestartet werden');
    $gemeldet = false;
    $ursache = null;
    $aufraeumFehler = [];
    $ausgabe = [1 => '', 2 => ''];
    $code = null;
    $aufraeumen = static function (callable $aktion) use (&$aufraeumFehler): void {
        try {
            $aktion();
        } catch (Throwable $exception) {
            $aufraeumFehler[] = $exception->getMessage();
        }
    };
    try {
        redisZeile($rohre[1], hrtime(true) + 1000000000);
    } catch (RuntimeException $exception) {
        $gemeldet = $exception->getMessage() === 'Die Redis-IPC-Frist ist abgelaufen';
        $ursache = $exception;
    } finally {
        $aufraeumen(static fn () => fclose($rohre[0]));
        $aufraeumen(static function () use ($rohre, &$ausgabe): void {
            $ausgabe = redisRest([1 => $rohre[1], 2 => $rohre[2]], hrtime(true) + 60000000000);
        });
        $aufraeumen(static fn () => fclose($rohre[1]));
        $aufraeumen(static fn () => fclose($rohre[2]));
        // Native Wartephase: Dieses eigene Fixture-Kind beendet seine Schleife auf EOF.
        $aufraeumen(static function () use ($prozess, &$code): void {
            $code = proc_close($prozess);
        });
    }
    redisPruefen($gemeldet, 'Die tatsächlich ausbleibende IPC-Antwort löste ihre Frist nicht aus: ' . ($ursache?->getMessage() ?? 'keine Ausnahme'));
    redisPruefen($code === 0 && $ausgabe[1] === '' && $ausgabe[2] === '' && $aufraeumFehler === [],
        'Die IPC-Fehlerfixture endete nach EOF nicht erfolgreich: ' . $ausgabe[2] . implode(' / ', $aufraeumFehler));
    echo json_encode(['ipc_frist_beobachtet' => true, 'kind_nach_eof_beendet' => true]), "\n";
    exit(0);
}

define('OC_CONSOLE', true);
require '/app/lib/base.php';
$konfiguration = \OCP\Server::get(\OCP\IConfig::class);
foreach (['memcache.distributed', 'memcache.locking'] as $einstellung) {
    redisPruefen(ltrim($konfiguration->getSystemValue($einstellung, ''), '\\') === \OC\Memcache\Redis::class,
        'Nextcloud verwendet Redis nicht für ' . $einstellung);
}
$redisKonfiguration = $konfiguration->getSystemValue('redis', []);
redisPruefen(($redisKonfiguration['host'] ?? '') === getenv('REDIS_HOST'), 'Der wirksame Redis-Host entspricht nicht der Compose-Konfiguration');
redisPruefen((int)($redisKonfiguration['port'] ?? 0) === (int)(getenv('REDIS_PORT') ?: 6379), 'Der wirksame Redis-Port entspricht nicht der Compose-Konfiguration');
$fabrik = \OCP\Server::get(\OCP\ICacheFactory::class);
$praefix = 'parlwin-e2e-redis/' . bin2hex(random_bytes(16));
$cache = $fabrik->createDistributed($praefix);
$sperrCache = $fabrik->createLocking($praefix);
$sperren = \OCP\Server::get(\OCP\Lock\ILockingProvider::class);
redisPruefen($cache instanceof \OC\Memcache\Redis, 'Der verteilte Cache ist keine tatsächliche Redis-Instanz');
redisPruefen($sperrCache instanceof \OC\Memcache\Redis, 'Der Sperrcache ist keine tatsächliche Redis-Instanz');
redisPruefen($sperren instanceof \OC\Lock\MemcacheLockingProvider, 'Nextcloud verwendet keinen MemcacheLockingProvider');
$pfad = $praefix . '/datei';
$wert = bin2hex(random_bytes(16));
$gehalten = false;
$prozess = null;
$rohre = [];
$kindProgramm = <<<'KIND'
define('OC_CONSOLE', true);
require '/app/lib/base.php';
$praefix = $argv[1];
$wert = $argv[2];
$cache = \OCP\Server::get(\OCP\ICacheFactory::class)->createDistributed($praefix);
$sperren = \OCP\Server::get(\OCP\Lock\ILockingProvider::class);
$pfad = $praefix . '/datei';
$gehalten = false;
$fehler = null;
try {
    if (!$cache instanceof \OC\Memcache\Redis || $cache->get('wert') !== $wert) {
        throw new RuntimeException('Der zweite PHP-Prozess liest den Wert des ersten Prozesses nicht aus Redis');
    }
    if (!$sperren->isLocked($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE)) {
        throw new RuntimeException('Der zweite PHP-Prozess sieht die exklusive Sperre des ersten Prozesses nicht');
    }
    $verweigert = false;
    try {
        $sperren->acquireLock($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE);
        $gehalten = true;
    } catch (\OCP\Lock\LockedException $exception) {
        $verweigert = $exception->getPath() === $pfad;
    }
    if (!$verweigert) {
        throw new RuntimeException('Der zweite PHP-Prozess konnte die bereits exklusive Sperre erwerben');
    }
    echo json_encode(['phase' => 'verweigert', 'pid' => getmypid()]), "\n";
    flush();
    if (!stream_set_blocking(STDIN, false)) {
        throw new RuntimeException('Der zweite PHP-Prozess konnte seine IPC-Pipe nicht auf nonblocking setzen');
    }
    $frist = (int)$argv[3];
    $freigabe = '';
    while (!str_ends_with($freigabe, "\n")) {
        $rest = $frist - hrtime(true);
        if ($rest <= 0) {
            throw new RuntimeException('Die Redis-IPC-Frist des zweiten PHP-Prozesses ist abgelaufen');
        }
        $lesen = [STDIN];
        $schreiben = null;
        $ausnahmen = null;
        $bereit = stream_select($lesen, $schreiben, $ausnahmen, intdiv($rest, 1000000000), intdiv($rest % 1000000000, 1000));
        if ($bereit === false) {
            throw new RuntimeException('Der zweite PHP-Prozess konnte seinen IPC-Zustand nicht lesen');
        }
        if ($bereit === 0) {
            continue;
        }
        $teil = fgets(STDIN);
        if ($teil === false && feof(STDIN)) {
            throw new RuntimeException('Die IPC-Pipe des ersten PHP-Prozesses wurde geschlossen');
        }
        $freigabe .= $teil === false ? '' : $teil;
    }
    if ($freigabe !== "freigegeben\n") {
        throw new RuntimeException('Die Freigabe des ersten PHP-Prozesses fehlt');
    }
    $sperren->acquireLock($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE);
    $gehalten = true;
    if (!$cache->set('antwort', $wert)) {
        throw new RuntimeException('Der zweite PHP-Prozess konnte seine Antwort nicht in Redis speichern');
    }
    echo json_encode(['phase' => 'erworben', 'pid' => getmypid()]), "\n";
} catch (Throwable $exception) {
    $fehler = $exception;
} finally {
    if ($gehalten) {
        try {
            $sperren->releaseLock($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE);
        } catch (Throwable $exception) {
            $fehler = new RuntimeException(($fehler?->getMessage() ?? 'Die Testsperre konnte nicht freigegeben werden') .
                ' Cleanup: ' . $exception->getMessage(), 0, $fehler ?? $exception);
        }
    }
}
if ($fehler !== null) {
    fwrite(STDERR, $fehler->getMessage() . "\n");
    exit(1);
}
KIND;

$fehler = null;
$aufraeumFehler = [];
try {
    redisPruefen($cache->set('wert', $wert), 'Der erste PHP-Prozess konnte seinen Wert nicht in Redis speichern');
    $sperren->acquireLock($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE);
    $gehalten = true;
    $frist = hrtime(true) + 60000000000;
    $prozess = proc_open([PHP_BINARY, '-r', $kindProgramm, $praefix, $wert, (string)$frist],
        [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $rohre);
    redisPruefen(is_resource($prozess), 'Der zweite native PHP-Prozess konnte nicht gestartet werden');
    $bereit = json_decode(redisZeile($rohre[1], $frist), true, 512, JSON_THROW_ON_ERROR);
    redisPruefen(($bereit['phase'] ?? '') === 'verweigert' && ($bereit['pid'] ?? getmypid()) !== getmypid(),
        'Die tatsächliche Sperrverweigerung im zweiten PHP-Prozess wurde nicht bestätigt');
    $sperren->releaseLock($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE);
    $gehalten = false;
    redisPruefen(fwrite($rohre[0], "freigegeben\n") === strlen("freigegeben\n"), 'Die Freigabe konnte nicht an den zweiten PHP-Prozess gesendet werden');
    fflush($rohre[0]);
    $erworben = json_decode(redisZeile($rohre[1], $frist), true, 512, JSON_THROW_ON_ERROR);
    redisPruefen(($erworben['phase'] ?? '') === 'erworben' && ($erworben['pid'] ?? 0) === $bereit['pid'],
        'Der zweite PHP-Prozess konnte die freigegebene Sperre nicht erwerben');
    fclose($rohre[0]);
    unset($rohre[0]);
    $ausgabe = redisRest($rohre, $frist);
    $rest = $ausgabe[1];
    $diagnose = $ausgabe[2];
    foreach ($rohre as $rohr) {
        fclose($rohr);
    }
    $rohre = [];
    // proc_close wartet nativ auf das tatsächliche Ende. Die Queue begrenzt den eigenen Stack.
    $code = proc_close($prozess);
    $prozess = null;
    redisPruefen($code === 0 && $rest === '' && $diagnose === '', 'Der zweite PHP-Prozess schlug fehl: ' . $diagnose);
    redisPruefen($cache->get('antwort') === $wert, 'Der erste PHP-Prozess liest die Antwort des zweiten Prozesses nicht aus Redis');
    redisPruefen(!$sperren->isLocked($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE), 'Die exklusive Testsperre blieb nach dem zweiten Prozess bestehen');
    echo json_encode(['redis_host' => $redisKonfiguration['host'], 'redis_port' => $redisKonfiguration['port'],
        'cache' => get_class($cache), 'sperrcache' => get_class($sperrCache), 'sperren' => get_class($sperren),
        'erster_pid' => getmypid(), 'zweiter_pid' => $bereit['pid'], 'gemeinsamer_cache' => true,
        'exklusive_sperre_verweigert' => true, 'nach_freigabe_erworben' => true], JSON_THROW_ON_ERROR), "\n";
} catch (Throwable $exception) {
    $fehler = $exception;
} finally {
    // Nur eigene Sperren und genau die beiden eindeutig benannten Testschlüssel entfernen.
    $aufraeumen = static function (callable $aktion) use (&$aufraeumFehler): void {
        try {
            $aktion();
        } catch (Throwable $exception) {
            $aufraeumFehler[] = $exception->getMessage();
        }
    };
    if ($gehalten) {
        $aufraeumen(static fn () => $sperren->releaseLock($pfad, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE));
    }
    // Diese Schritte bleiben auch bei einer fehlerhaften nativen Wartephase unabhängig möglich.
    foreach (['wert', 'antwort'] as $schluessel) {
        $aufraeumen(static fn () => $cache->remove($schluessel));
    }
    foreach ($rohre as $nummer => $rohr) {
        $aufraeumen(static function () use ($nummer, $rohr): void {
            if ($nummer !== 0) {
                stream_set_blocking($rohr, false);
                $reste = stream_get_contents($rohr);
                if ($reste !== '' && $reste !== false) {
                    file_put_contents('php://stderr', '[E2E] Zweiter PHP-Prozess: ' . $reste);
                }
            }
            fclose($rohr);
        });
    }
    if (is_resource($prozess)) {
        // Ein Kind, das auch auf EOF nicht endet, beendet ausschliesslich die Queue mit dem eigenen Stack.
        $aufraeumen(static function () use ($prozess): void {
            $code = proc_close($prozess);
            if ($code !== 0) {
                throw new RuntimeException('Der zweite PHP-Prozess endete beim Cleanup mit ' . $code);
            }
        });
        foreach (['wert', 'antwort'] as $schluessel) {
            $aufraeumen(static fn () => $cache->remove($schluessel));
        }
    }
}
if ($fehler !== null || $aufraeumFehler !== []) {
    throw new RuntimeException(($fehler?->getMessage() ?? 'Der Redis-Cleanup schlug fehl') .
        ($aufraeumFehler === [] ? '' : ' Cleanup: ' . implode(' / ', $aufraeumFehler)), 0, $fehler);
}
PHP
}

# int:redis-ipc
pr_redis_ipc() {
  pr_redis 1
}

# int:php-speicher
pr_php_speicher() {
# Die Speichergrenze von PHP: Das Basis-Image liefert 512 MB, ein Budgetbuch
# braucht beim Einlesen mehr (gemessen am Buch 2027: 574,7 MB), und in der
# laufenden Instanz brach der automatische Import genau daran ab. Der Bootstrap
# schreibt den Wert aus PARLWIN_PHP_MEMORY_LIMIT in ein eigenes ini-Verzeichnis;
# gemessen wird im Container, weil nur er zeigt, was die Einstellung wirklich tut.
echo "[E2E] Prüfe die Speichergrenze von PHP"
PHP_MEM="$(docker compose exec -T nextcloud-php-fpm php -r 'echo ini_get("memory_limit");')"
assert_eq "$PHP_MEM" "1024M" "Die Speichergrenze von PHP steht nicht auf dem konfigurierten Wert"
}

# aufbau:app
ab_app() {
echo "[E2E] Prüfe automatische App-Aktivierung und lege Testbenutzer an"
APP_ENABLED=0
for _ in $(seq 1 90); do
  if occ app:list --enabled | grep -q 'parlwin:'; then
    APP_ENABLED=1
    break
  fi
  sleep 2
done
[[ "$APP_ENABLED" -eq 1 ]] || fail "parlwin wurde nach docker compose up nicht automatisch aktiviert"
if occ app:list --enabled | grep -q 'parliamentwinterthur:'; then
  fail "Legacy-App parliamentwinterthur darf nicht mehr aktiviert sein"
fi

CUSTOM_APP_IDS="$(docker compose exec -T nextcloud-php-fpm php -r 'foreach (glob("/app/custom_apps/*", GLOB_ONLYDIR) as $dir) { echo basename($dir), PHP_EOL; }')"
grep -q '^parlwin$' <<<"$CUSTOM_APP_IDS" || fail "custom_apps/parlwin fehlt im Container"
if grep -q '^parliamentwinterthur$' <<<"$CUSTOM_APP_IDS"; then
  fail "Legacy-App-Verzeichnis custom_apps/parliamentwinterthur darf nicht mehr vorhanden sein"
fi
}

# int:tabellen
pr_tabellen() {
# Alle App-Tabellen müssen nach den Migrationen existieren — eine still
# übersprungene Migration führt sonst erst viel später zu irreführenden 500ern.
echo "[E2E] Prüfe parlwin-Datenbanktabellen"
for T in pw_geschaefte pw_sitzungen pw_sitzungstypen pw_vorstoesse pw_vorstoss_entwuerfe pw_fraktionsrollen pw_notiz_revisionen pw_sitzung_geschaeft pw_traktanden pw_mitglieder pw_kommissionen pw_fraktionen pw_datei_texte; do
  CNT="$(docker compose exec -T nextcloud-db mariadb -N -B -unextcloud "-p${NEXTCLOUD_DB_PASSWORD}" nextcloud -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE '%${T}';")"
  if [[ "${CNT}" == "0" ]]; then
    echo "[E2E] Diagnose: parlwin-Migrationsmeldungen" >&2
    docker compose logs nextcloud-php-fpm 2>&1 | grep -i "parlwin\|migrat" >&2 || true
    fail "Tabelle ${T} fehlt nach den Migrationen"
  fi
done
}

# aufbau:benutzer
ab_benutzer() {
create_user_if_missing "parlwin_praesidium" "PwtP4ss!Praesidium"
create_user_if_missing "parlwin_protokoll" "PwtP4ss!Protokoll"
create_user_if_missing "parlwin_mitglied" "PwtP4ss!Mitglied"

ADMIN_TOKEN="$(create_app_password "admin" "e2e-admin")"
PRAESIDIUM_TOKEN="$(create_app_password "parlwin_praesidium" "e2e-praesidium")"
PROTOKOLL_TOKEN="$(create_app_password "parlwin_protokoll" "e2e-protokoll")"
MITGLIED_TOKEN="$(create_app_password "parlwin_mitglied" "e2e-mitglied")"

assert_non_empty "$ADMIN_TOKEN" "Admin-App-Passwort konnte nicht erzeugt werden"
assert_non_empty "$PRAESIDIUM_TOKEN" "Praesidium-App-Passwort konnte nicht erzeugt werden"
assert_non_empty "$PROTOKOLL_TOKEN" "Protokoll-App-Passwort konnte nicht erzeugt werden"
assert_non_empty "$MITGLIED_TOKEN" "Mitglied-App-Passwort konnte nicht erzeugt werden"

# Automatischen Cron-Sync während der Tests verhindern: Der parlwin-Watcher tickt
# den Nextcloud-Cron; fällt ein Tick auf einen Sync-Zeitpunkt (Standard 10/18 Uhr),
# würde ein echter Sync die reproduzierten Testdaten überschreiben. Daher einen
# sync_zeitplan mit EINER Uhrzeit setzen, die garantiert NICHT die aktuelle ist
# (alle Wochentage). Der dedizierte Cron-Job-Test am Ende setzt einen Zeitplan-
# Punkt auf JETZT und macht den Job so gezielt fällig.
SAFE_SYNC_HOUR=$(printf '%02d' "$(( ($(TZ=Europe/Zurich date +%-H) + 6) % 24 ))")
occ config:app:set parlwin sync_zeitplan --value="[{\"tage\":[1,2,3,4,5,6,7],\"zeit\":\"${SAFE_SYNC_HOUR}:00\"}]" >/dev/null 2>&1 || true

# Die lokale Gegenstelle liegt im Compose-Netz, also auf einer privaten
# Adresse. Der HTTP-Client von Nextcloud lehnt solche Adressen ab
# (LocalServerException), und davon betroffen ist genau der Download der
# amtlichen Dokumente: Die Listen und Detailseiten holt der Abgleich über
# curl_multi, die Dokumente über den Client von Nextcloud. Gemessen am
# 2026-10-15: Liste und 1236 Detailseiten kamen von der Gegenstelle, kein
# einziges Dokument. Im Betrieb bleibt die Regel, wie sie ist — dort steht die
# Quelle im Internet.
# Gesetzt und NACHGELESEN: «|| true» verschluckt ein gescheitertes Setzen, und
# dann wirft der Hintergrundauftrag für die Dokumente je Dokument eine
# LocalServerException, hält die Warteschlange des Cron besetzt, und der
# SyncJob kommt nie an die Reihe. Das Nachlesen meldet den Grund an dieser
# Stelle.
occ config:system:set allow_local_remote_servers --value=true --type=boolean >/dev/null 2>&1 || true
LOKAL_ERLAUBT="$(occ config:system:get allow_local_remote_servers 2>/dev/null | tr -d '\r\n')"
[[ "$LOKAL_ERLAUBT" == "true" ]] \
  || fail "allow_local_remote_servers steht auf «${LOKAL_ERLAUBT:-leer}»; ohne ihn lehnt Nextcloud jeden Zugriff auf die lokale Gegenstelle ab"

# Admin-Sprache auf Deutsch: Nextcloud lädt die App-Übersetzung l10n/de.js
# (OC.L10N.register) nur bei deutscher Sprache. Genau diese Datei löst
# «OC is not defined» aus, wenn sie vor dem Core lädt. Ohne deutsche Sprache
# würde der Browser-Test (0b) den Fehler nie sehen.
occ user:setting admin core lang de >/dev/null 2>&1 || true
}

sync_protokoll_aufraeumen() {
    local pr_exit_code=$? pr_index_count
    sql "DELETE FROM oc_pw_ereignis WHERE lauf_id=\"${schluessel}\" OR titel=\"${titel}\";" >/dev/null || pr_exit_code=1
    if pr_index_count="$(sql "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oc_pw_ereignis' AND INDEX_NAME='pw_ereignis_lauf';")"; then
      if [[ "$pr_index_count" == 0 ]]; then
        sql 'ALTER TABLE oc_pw_ereignis ADD UNIQUE INDEX pw_ereignis_lauf (lauf_id);' >/dev/null || pr_exit_code=1
      elif [[ "$pr_index_count" != 1 ]]; then
        pr_exit_code=1
      fi
    else
      pr_exit_code=1
    fi
    exit "$pr_exit_code"
}

# int:sync-protokoll
pr_sync_protokoll() (
  local schluessel titel anzahl
  schluessel="e2e-sync-${RANDOM}-${RANDOM}"
  titel="E2E Sync-Protokoll ${schluessel}"
  trap sync_protokoll_aufraeumen EXIT
  sql "INSERT INTO oc_pw_ereignis (zeitpunkt,art,bereich,erfolg,titel) VALUES (UNIX_TIMESTAMP(),'budget_import','budget',1,'${titel}'),(UNIX_TIMESTAMP(),'budget_import','budget',1,'${titel}');" >/dev/null
  if [[ "$(sql "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oc_pw_ereignis' AND INDEX_NAME='pw_ereignis_lauf';")" != 0 ]]; then
    sql 'ALTER TABLE oc_pw_ereignis DROP INDEX pw_ereignis_lauf;' >/dev/null
  fi
  docker compose exec -T nextcloud-php-fpm php -r '
    define("OC_CONSOLE", true);
    require "/app/lib/base.php";
    $appPfad = \OCP\Server::get(\OCP\App\IAppManager::class)->getAppPath("parlwin");
    require_once $appPfad . "/lib/Migration/Version000061Date20261105120000.php";
    $db = \OCP\Server::get(\OC\DB\Connection::class);
    $migration = new \OC\DB\MigrationService("parlwin", $db);
    $migration->executeStep("000061Date20261105120000");
    $migration->executeStep("000061Date20261105120000");
  ' || fail 'Die echte Migration konnte nicht wiederholt angewendet werden'
  anzahl="$(sql "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oc_pw_ereignis' AND COLUMN_NAME IN ('lauf_id','lauf_phase') AND IS_NULLABLE='YES';")"
  assert_eq "$anzahl" 2 'Die nullable Laufspalten fehlen nach der Migration'
  assert_eq "$(sql "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oc_pw_ereignis' AND INDEX_NAME='pw_ereignis_lauf' AND COLUMN_NAME='lauf_id' AND NON_UNIQUE=0;")" 1 'Der eindeutige Index für die Laufkennung fehlt'
  sql "INSERT INTO oc_pw_ereignis (zeitpunkt,art,bereich,erfolg,titel,lauf_id,lauf_phase) VALUES (UNIX_TIMESTAMP(),'sync','',0,'${titel}','${schluessel}','abgebrochen');" >/dev/null
  if sql "INSERT INTO oc_pw_ereignis (zeitpunkt,art,bereich,erfolg,titel,lauf_id,lauf_phase) VALUES (UNIX_TIMESTAMP(),'sync','',0,'${titel}','${schluessel}','abgebrochen');" >/dev/null 2>&1; then
    fail 'Die Datenbank hat denselben Synchronisationslauf zweimal protokolliert'
  fi
  assert_eq "$(sql "SELECT COUNT(*) FROM oc_pw_ereignis WHERE lauf_id='${schluessel}';")" 1 'Der eindeutige Lauf fehlt nach der abgewiesenen Doppelanlage'
  assert_eq "$(sql "SELECT COUNT(*) FROM oc_pw_ereignis WHERE titel='${titel}' AND lauf_id IS NULL AND lauf_phase IS NULL;")" 2 'Vorhandene gewöhnliche Ereignisse bleiben nach der Migration eigenständig'
)

# int:sync-protokoll-race
pr_sync_protokoll_race() (
  local schluessel titel
  schluessel="e2e-sync-${RANDOM}-${RANDOM}"
  titel="E2E Sync-Protokoll ${schluessel}"
  trap sync_protokoll_aufraeumen EXIT
  if [[ "$(sql "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='oc_pw_ereignis' AND INDEX_NAME='pw_ereignis_lauf';")" == 0 ]]; then
    sql 'ALTER TABLE oc_pw_ereignis ADD UNIQUE INDEX pw_ereignis_lauf (lauf_id);' >/dev/null
  fi
  docker compose exec -T -e "PW_SYNC_LAUF_ID=${schluessel}" -e "PW_SYNC_TITEL=${titel}" nextcloud-php-fpm php -r '
    define("OC_CONSOLE", true);
    require "/app/lib/base.php";
    $appPfad = \OCP\Server::get(\OCP\App\IAppManager::class)->getAppPath("parlwin");
    foreach (["AppInfo/Application.php", "Db/Ereignis.php", "Db/EreignisMapper.php", "Service/EinstellungsQuelle.php", "Service/EreignisService.php"] as $datei) require_once $appPfad . "/lib/" . $datei;
    $db = \OCP\Server::get(\OCP\IDBConnection::class);
    $id = getenv("PW_SYNC_LAUF_ID");
    $titel = getenv("PW_SYNC_TITEL");
    $zeit = \OCP\Server::get(\OCP\AppFramework\Utility\ITimeFactory::class);
    $sitzung = \OCP\Server::get(\OCP\IUserSession::class);
    $konfiguration = \OCP\Server::get(\OCP\IConfig::class);
    $service = new \OCA\ParliamentWinterthur\Service\EreignisService(new \OCA\ParliamentWinterthur\Db\EreignisMapper($db), $zeit, $sitzung, $konfiguration);
    $normalEins = $service->protokolliere("budget_import", "budget", true, $titel);
    $normalZwei = $service->protokolliere("budget_import", "budget", true, $titel);
    if ($normalEins->getId() === $normalZwei->getId() || array_key_exists("laufId", $normalEins->jsonSerialize())) {
        throw new \RuntimeException("Gewöhnliche Ereignisse wurden zusammengefasst oder ihre sichtbaren Felder verändert");
    }
    $erster = $service->protokolliere("sync", "", false, $titel, "Erster Abschluss", "startnutzer", $id, "abgebrochen");
    $mapper = new class($db) extends \OCA\ParliamentWinterthur\Db\EreignisMapper {
        public int $lesevorgaenge = 0;
        public function findByLaufId(string $id): ?\OCA\ParliamentWinterthur\Db\Ereignis {
            if (++$this->lesevorgaenge === 1) return null;
            return parent::findByLaufId($id);
        }
    };
    $zweiterService = new \OCA\ParliamentWinterthur\Service\EreignisService($mapper, $zeit, $sitzung, $konfiguration);
    $zweiter = $zweiterService->protokolliere("sync", "", false, $titel, "Verspäteter Abschluss", "abbruchnutzer", $id, "abgebrochen");
    if ($mapper->lesevorgaenge !== 2 || $erster->getId() !== $zweiter->getId() || $zweiter->getAusgeloestVon() !== "startnutzer" || $zweiter->getMeldung() !== "Erster Abschluss") {
        throw new \RuntimeException("Der echte Unique-Konflikt wurde nicht auf den bestehenden Abschluss aufgelöst");
    }
  ' || fail 'Der tatsächliche EreignisService hat den konkurrierenden Abschluss nicht aufgelöst'
  assert_eq "$(sql "SELECT COUNT(*) FROM oc_pw_ereignis WHERE lauf_id='${schluessel}';")" 1 'Der Service hat denselben Synchronisationslauf mehrfach gespeichert'
  assert_eq "$(sql "SELECT COUNT(*) FROM oc_pw_ereignis WHERE titel='${titel}' AND lauf_id IS NULL AND lauf_phase IS NULL;")" 2 'Neue gewöhnliche Ereignisse ohne Laufkennung bleiben eigenständig'
)

# int:quellbasis
pr_quellbasis() {
  local basis ausgabe vorher nachher anzahl
  anzahl="$(sql 'SELECT COUNT(*) FROM oc_pw_geschaefte;')"
  assert_int_ge "$anzahl" 1 'Die Quellprüfung braucht bereits synchronisierte Geschäfte'
  vorher="$(sql 'SELECT * FROM oc_pw_geschaefte ORDER BY id;' | sha256sum)"
  for basis in 'file:///etc' 'gopher://parlwin-quelle:8080' 'http:///parlament' 'http://jemand:parlwin-pruefwert@parlwin-quelle:9' 'http://parlwin-quelle:8080/?abfrage=1' 'http://parlwin-quelle:8080/#anker'; do
    if ausgabe="$(docker compose exec -T -e "PARLWIN_QUELLE_BASE_URL=${basis}" nextcloud-php-fpm php occ parlwin:sync --nur-geschaefte --source=test-quellbasis 2>&1)"; then
      fail 'Eine ungültige Parlamentsquelle wurde vom echten Sync angenommen'
    fi
    [[ "$ausgabe" == *PARLWIN_QUELLE_BASE_URL* ]] || fail 'Der Sync nennt die fehlerhafte Einstellung nicht'
    [[ "$ausgabe" != *parlwin-pruefwert* ]] || fail 'Der Sync gibt das Passwort aus der Quelladresse aus'
  done
  nachher="$(sql 'SELECT * FROM oc_pw_geschaefte ORDER BY id;' | sha256sum)"
  assert_eq "$nachher" "$vorher" 'Ungültige Quellen haben gespeicherte Geschäfte verändert'
}

# int:scraper-weiterleitung-erlaubt
pr_scraper_weiterleitung_erlaubt() {
  local kennung hash protokoll
  kennung="e2e-redirect-$(date +%s)-${RANDOM}-${RANDOM}"
  hash="$(sha256sum parlwin/tests/Fixtures/html/stadtratsbeschluesse-list.html)"
  hash="${hash%% *}"
  docker compose exec -T -e "PARLWIN_STADT_BASE_URL=http://parlwin-quelle:8080/_weiterleitung/eigen/${kennung}" \
    -e PARLWIN_SRB_SEITEN=1 -e PARLWIN_SYNC_LIMIT_STADTRATSBESCHLUESSE=1 -e "PW_REDIRECT_HASH=${hash}" nextcloud-php-fpm php -r '
    define("OC_CONSOLE", true);
    require "/app/lib/base.php";
    $appPfad = \OCP\Server::get(\OCP\App\IAppManager::class)->getAppPath("parlwin");
    require_once $appPfad . "/lib/Service/ScraperService.php";
    $clients = \OCP\Server::get(\OCP\Http\Client\IClientService::class);
    $client = $clients->newClient();
    if (!$client instanceof \OC\Http\Client\Client) throw new \RuntimeException("Der Test verwendet nicht den echten HTTP-Client von Nextcloud");
    $basis = \OCA\ParliamentWinterthur\Service\ScraperService::stadtBasisUrl();
    $antwort = $client->get($basis . "/stadtratsbeschluesse");
    if ($antwort->getStatusCode() !== 200 || hash("sha256", $antwort->getBody()) !== getenv("PW_REDIRECT_HASH")) {
        throw new \RuntimeException("Der echte HTTP-Client erhielt nach der erlaubten Weiterleitung nicht die gespeicherte Listenseite");
    }
    $scraper = new \OCA\ParliamentWinterthur\Service\ScraperService($clients, \OCP\Server::get(\Psr\Log\LoggerInterface::class));
    $beschluesse = $scraper->ladeStadtratsbeschluesse();
    $erster = $beschluesse[0] ?? [];
    if (count($beschluesse) !== 1 || ($erster["nummer"] ?? "") !== "2026/1279"
        || ($erster["titel"] ?? "") !== "Festlegung Legislaturschwerpunkte 2026-2030 (2. Lesung)"
        || ($erster["publiziertAm"] ?? "") !== "2026-10-28" || count($erster["dokumente"] ?? []) !== 2) {
        throw new \RuntimeException("Der öffentliche Scraperpfad liefert nach der erlaubten Weiterleitung nicht den vollständigen Beschluss der Quelle: " . json_encode($beschluesse));
    }
    echo json_encode(["client" => get_class($client), "nummer" => $erster["nummer"], "publiziertAm" => $erster["publiziertAm"], "dokumente" => count($erster["dokumente"])]), PHP_EOL;
  ' || fail 'Die erlaubte Weiterleitung scheiterte im echten Nextcloud-Client oder im öffentlichen Scraperpfad'
  protokoll="$(docker compose logs --no-color parlwin-quelle)"
  grep -Fq "GET /_weiterleitung/eigen/${kennung}/liste " <<<"$protokoll" || fail 'Das erlaubte Weiterleitungsziel wurde laut echtem Zugriffsprotokoll nicht gelesen'
  grep -Fq "GET /_weiterleitung/eigen/${kennung}/stadtratsbeschluesse/2026-10-21/20261279 " <<<"$protokoll" || fail 'Der öffentliche Scraper hat die echte Detailseite nicht gelesen'
}

# int:scraper-weiterleitung-fremd
pr_scraper_weiterleitung_fremd() {
  local kennung ziel hash protokoll
  kennung="e2e-redirect-$(date +%s)-${RANDOM}-${RANDOM}"
  ziel="/_weiterleitung/ziel-fremd/${kennung}"
  hash="$(sha256sum parlwin/tests/Fixtures/html/stadtratsbeschluesse-list.html)"
  hash="${hash%% *}"
  protokoll="$(docker compose logs --no-color parlwin-quelle)"
  if grep -Fq "GET ${ziel} " <<<"$protokoll"; then fail 'Die isolierte Kennung des fremden Weiterleitungsziels wurde bereits verwendet'; fi
  docker compose exec -T -e "PARLWIN_STADT_BASE_URL=http://parlwin-quelle:8080/_weiterleitung/fremd/${kennung}" nextcloud-php-fpm php -r '
    define("OC_CONSOLE", true);
    require "/app/lib/base.php";
    $appPfad = \OCP\Server::get(\OCP\App\IAppManager::class)->getAppPath("parlwin");
    require_once $appPfad . "/lib/Service/ScraperService.php";
    $clients = \OCP\Server::get(\OCP\Http\Client\IClientService::class);
    if (!$clients->newClient() instanceof \OC\Http\Client\Client) throw new \RuntimeException("Der Test verwendet nicht den echten HTTP-Client von Nextcloud");
    $scraper = new \OCA\ParliamentWinterthur\Service\ScraperService($clients, \OCP\Server::get(\Psr\Log\LoggerInterface::class));
    try {
        $scraper->ladeStadtratsbeschluesse();
    } catch (\RuntimeException $e) {
        for ($ursache = $e; $ursache !== null; $ursache = $ursache->getPrevious()) {
            if (str_contains($ursache->getMessage(), "verlässt die Quelle.")) {
                echo "Der echte Nextcloud-Client hat die fremde Weiterleitung abgewiesen", PHP_EOL;
                exit(0);
            }
        }
        throw $e;
    }
    throw new \RuntimeException("Der öffentliche Scraper hat eine fremde Weiterleitung angenommen");
  ' || fail 'Der öffentliche Scraper hat die fremde Weiterleitung nicht vor dem Zielaufruf abgewiesen'
  protokoll="$(docker compose logs --no-color parlwin-quelle)"
  grep -Fq "GET /_weiterleitung/fremd/${kennung}/stadtratsbeschluesse " <<<"$protokoll" || fail 'Die echte Quelle hat die fremde Weiterleitung nicht geliefert'
  if grep -Fq "GET ${ziel} " <<<"$protokoll"; then fail 'Der HTTP-Client hat das fremde Weiterleitungsziel vor der Ablehnung bereits gelesen'; fi
  # Die Kontrolle liest dasselbe tatsächlich gelieferte Ziel direkt. Sein
  # Rechner muss die IP genau dieses eigenen Quelle-Dienstes sein.
  docker compose exec -T -e "PW_REDIRECT_KENNUNG=${kennung}" -e "PW_REDIRECT_HASH=${hash}" nextcloud-php-fpm php -r '
    define("OC_CONSOLE", true);
    require "/app/lib/base.php";
    $client = \OCP\Server::get(\OCP\Http\Client\IClientService::class)->newClient();
    $kennung = getenv("PW_REDIRECT_KENNUNG");
    $antwort = $client->get("http://parlwin-quelle:8080/_weiterleitung/fremd/" . $kennung . "/stadtratsbeschluesse", ["allow_redirects" => false]);
    $ziel = $antwort->getHeader("Location");
    $teile = parse_url($ziel);
    if ($antwort->getStatusCode() !== 302 || !is_array($teile) || ($teile["scheme"] ?? "") !== "http"
        || ($teile["host"] ?? "") !== gethostbyname("parlwin-quelle") || ($teile["port"] ?? 0) !== 8080
        || ($teile["path"] ?? "") !== "/_weiterleitung/ziel-fremd/" . $kennung
        || isset($teile["user"]) || isset($teile["pass"]) || isset($teile["query"]) || isset($teile["fragment"])) {
        throw new \RuntimeException("Das Kontrollziel ist nicht die tatsächlich gelieferte eigene Quelle-IP");
    }
    $kontrolle = $client->get($ziel, ["allow_redirects" => false]);
    if ($kontrolle->getStatusCode() !== 200 || hash("sha256", $kontrolle->getBody()) !== getenv("PW_REDIRECT_HASH")) {
        throw new \RuntimeException("Das fremde Kontrollziel ist nicht erreichbar oder liefert nicht die gespeicherte Listenseite");
    }
  ' || fail 'Die Kontrolle des tatsächlichen fremden Ziels ist fehlgeschlagen'
  protokoll="$(docker compose logs --no-color parlwin-quelle)"
  assert_eq "$(grep -Fc "GET ${ziel} " <<<"$protokoll")" 1 'Das fremde Ziel muss genau die anschliessende Kontrollanfrage protokollieren'
}

# int:websocket
pr_websocket() {
echo "[E2E] Prüfe WebSocket-Authentisierung"
websocket_expect_denied || fail "WebSocket ohne Login wurde nicht blockiert"
ADMIN_AUTH_B64="$(printf '%s' "admin:${ADMIN_TOKEN}" | base64 | tr -d '\n')"
websocket_expect_authorized "$ADMIN_AUTH_B64" || fail "WebSocket mit gültigem Login wurde nicht akzeptiert"
}

# int:websocket-appfreigabe
pr_websocket_appfreigabe() (
  echo "[E2E] Prüfe WebSocket gegen die App-Freigabe von Nextcloud"
  local vorher gruppe erlaubt ausgeschlossen vorher_mitglied vorher_protokoll
  vorher="$(occ config:app:get parlwin enabled)"
  assert_non_empty "$vorher" "Die bisherige App-Freigabe konnte nicht gelesen werden"
  gruppe="parlwin_e2e_ws_freigabe"

  ws_app_http_status() {
    ws_app_http_warten "$1" "$2" ''
  }
  ws_app_http_warten() {
    WS_APP_USER="$1" WS_APP_TOKEN="$2" WS_APP_EXPECTED="$3" \
      WS_APP_TIMEOUT="${PARLWIN_E2E_APPFREIGABE_TIMEOUT-15}" node --input-type=commonjs <<'NODE'
const { spawnSync } = require('node:child_process')
const { performance } = require('node:perf_hooks')
const seconds = Number(process.env.WS_APP_TIMEOUT)
const milliseconds = seconds * 1000
if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(milliseconds)) {
  console.error('[E2E] PARLWIN_E2E_APPFREIGABE_TIMEOUT muss eine positive endliche Zahl in Sekunden sein')
  process.exit(2)
}
const deadline = performance.now() + milliseconds
const epochDeadline = Date.now() / 1000 + seconds
if (!Number.isFinite(deadline) || !Number.isFinite(epochDeadline)) {
  console.error('[E2E] Die HTTP-Gesamtfrist kann nicht dargestellt werden')
  process.exit(2)
}
const php = String.raw`
$remaining = (float)getenv("WS_APP_DEADLINE") - microtime(true);
if (!is_finite($remaining) || $remaining <= 0) {
    fwrite(STDERR, "[E2E] HTTP-Gesamtfrist vor dem Containerabruf abgelaufen\n");
    exit(1);
}
$deadline = hrtime(true) + $remaining * 1000000000;
$expected = getenv("WS_APP_EXPECTED");
$attempt = 0;
while (true) {
    $remaining = ($deadline - hrtime(true)) / 1000000000;
    $timeoutMs = (int)floor(min($remaining * 1000, 2147483647));
    if ($timeoutMs < 1) {
        fwrite(STDERR, "[E2E] HTTP-Gesamtfrist vor dem nächsten Abruf abgelaufen\n");
        exit(1);
    }
    $handle = curl_init("http://nextcloud-nginx:8080/index.php/apps/parlwin/realtime/auth");
    if ($handle === false) {
        fwrite(STDERR, "[E2E] cURL für App-Freigabe konnte nicht angelegt werden\n");
        exit(1);
    }
    curl_setopt_array($handle, [
        CURLOPT_HTTPHEADER => [
            "Authorization: Basic " . base64_encode(getenv("WS_APP_USER") . ":" . getenv("WS_APP_TOKEN")),
            "OCS-APIRequest: true", "Accept: application/json", "Content-Type: application/json",
            "User-Agent: parlwin-realtime-auth/1.0",
        ],
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT_MS => $timeoutMs,
        CURLOPT_TIMEOUT_MS => $timeoutMs,
        CURLOPT_NOSIGNAL => true,
        CURLOPT_WRITEFUNCTION => static fn ($curl, $body) => strlen($body),
    ]);
    $result = curl_exec($handle);
    $status = (string)curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    $number = curl_errno($handle);
    $error = curl_error($handle);
    unset($handle);
    ++$attempt;
    fwrite(STDERR, "[E2E] App-Freigabe HTTP Benutzer=" . getenv("WS_APP_USER") .
        " Versuch=" . $attempt . " Status=" . $status . " Erwartet=" . $expected .
        " cURL=" . $number . "\n");
    if (hrtime(true) >= $deadline) {
        fwrite(STDERR, "[E2E] HTTP-Gesamtfrist nach dem Abruf abgelaufen\n");
        exit(1);
    }
    if ($result === false) {
        fwrite(STDERR, "[E2E] App-Freigabe konnte nicht abgerufen werden: " . $error . "\n");
        exit(1);
    }
    if ($expected === "") {
        echo $status;
        exit(0);
    }
    if ($status === $expected) {
        echo $status;
        exit(0);
    }
    if (!in_array($status, ["200", "403", "412"], true)) {
        fwrite(STDERR, "[E2E] Unerwarteter HTTP-Status der App-Freigabe: " . $status . "\n");
        exit(1);
    }
    $remaining = ($deadline - hrtime(true)) / 1000000000;
    if ($remaining <= 0) {
        fwrite(STDERR, "[E2E] HTTP-Gesamtfrist nach der Statusprüfung abgelaufen\n");
        exit(1);
    }
    usleep((int)floor(min(1, $remaining) * 1000000));
}
`
const result = spawnSync('docker', ['compose', 'exec', '-T',
  '-e', 'WS_APP_USER', '-e', 'WS_APP_TOKEN', '-e', 'WS_APP_EXPECTED', '-e', 'WS_APP_DEADLINE',
  'nextcloud-php-fpm', 'php', '-r', php], {
  encoding: 'utf8',
  env: { ...process.env, WS_APP_DEADLINE: String(epochDeadline) },
})
if (result.stdout) process.stdout.write(result.stdout)
if (result.stderr) process.stderr.write(result.stderr)
if (performance.now() >= deadline) {
  console.error('[E2E] HTTP-Gesamtfrist nach dem beendeten Docker-Aufruf abgelaufen')
  process.exit(1)
}
if (result.error) {
  console.error('[E2E] Docker-Aufruf für App-Freigabe fehlgeschlagen: ' + result.error.message)
  process.exit(1)
}
if (result.status === 0 && process.env.WS_APP_EXPECTED && result.stdout.trim() !== process.env.WS_APP_EXPECTED) {
  console.error('[E2E] Unerwarteter HTTP-Status der App-Freigabe: ' + result.stdout.trim())
  process.exit(1)
}
process.exit(result.status ?? 1)
NODE
  }

  ws_freigabe_zuruecksetzen() {
    trap - EXIT
    occ config:app:set parlwin enabled --value="$vorher" || exit 1
    assert_eq "$(occ config:app:get parlwin enabled)" "$vorher" "Die gespeicherte App-Freigabe wurde nicht wiederhergestellt"
    ws_app_http_warten parlwin_mitglied "$MITGLIED_TOKEN" "$vorher_mitglied" || exit 1
    ws_app_http_warten parlwin_protokoll "$PROTOKOLL_TOKEN" "$vorher_protokoll" || exit 1
    websocket_expect_authorized "$ausgeschlossen" || exit 1
  }

  vorher_mitglied="$(ws_app_http_status parlwin_mitglied "$MITGLIED_TOKEN")" || fail "HTTP-Baseline des Mitglieds konnte nicht gemessen werden"
  vorher_protokoll="$(ws_app_http_status parlwin_protokoll "$PROTOKOLL_TOKEN")" || fail "HTTP-Baseline des Protokollführers konnte nicht gemessen werden"
  assert_eq "$vorher_mitglied" 200 "Die allgemeine App-Freigabe ist für das Mitglied über HTTP nicht wirksam"
  assert_eq "$vorher_protokoll" 200 "Die allgemeine App-Freigabe ist für den Protokollführer über HTTP nicht wirksam"
  erlaubt="$(printf '%s' "parlwin_protokoll:${PROTOKOLL_TOKEN}" | base64 | tr -d '\n')"
  ausgeschlossen="$(printf '%s' "parlwin_mitglied:${MITGLIED_TOKEN}" | base64 | tr -d '\n')"
  trap ws_freigabe_zuruecksetzen EXIT
  if ! occ group:list --output=json | jq -e --arg gruppe "$gruppe" 'has($gruppe)' >/dev/null; then
    occ group:add "$gruppe" || fail "Testgruppe konnte nicht angelegt werden"
  fi
  occ group:adduser "$gruppe" parlwin_protokoll || fail "Testbenutzer konnte nicht der App-Gruppe zugeteilt werden"

  # Bei allgemeiner App-Freigabe braucht ein Benutzer keine besondere Gruppe.
  websocket_expect_authorized "$ausgeschlossen" || fail "Allgemeine App-Freigabe erlaubt dem angemeldeten Benutzer keine Verbindung"
  occ app:enable --groups "$gruppe" parlwin || fail "App konnte nicht auf die Testgruppe beschränkt werden"
  assert_eq "$(occ config:app:get parlwin enabled)" "[\"${gruppe}\"]" "Die App-Freigabe nennt nicht ausschliesslich die Testgruppe"
  ws_app_http_warten parlwin_mitglied "$MITGLIED_TOKEN" 412 || fail "Die App-Gruppenfreigabe ist für das ausgeschlossene Mitglied über HTTP nicht wirksam"
  ws_app_http_warten parlwin_protokoll "$PROTOKOLL_TOKEN" 200 || fail "Die App-Gruppenfreigabe sperrt ihr Mitglied über HTTP"
  websocket_expect_authorized "$erlaubt" || fail "App-Gruppe erlaubt ihrem Mitglied keine WebSocket-Verbindung"
  websocket_expect_denied "$ausgeschlossen" || fail "WebSocket umgeht die App-Gruppenfreigabe von Nextcloud"
  ws_freigabe_zuruecksetzen
)

# aufbau:abgleich
ab_abgleich() {
# Feature «eigene Geschäfte bleiben von der Synchronisation unberührt»: ein VOR
# dem Sync angelegtes eigenes Geschäft (extern_id "eigen:…") muss den Sync
# überleben. Ohne den Ausschluss im Sync-Cleanup markierte jeder Sync alle
# eigenen Geschäfte als gelöscht, weil ihre extern_id nie in der Quellliste steht.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/geschaefte" "201" \
  --data-urlencode "titel=E2E Eigenes vor Sync $(date +%s)"
EIGEN_VOR_SYNC_GID="$(jq -r '.id' <<<"$LAST_BODY")"

echo "[E2E] Führe die Synchronisation über dieselbe Schnittstelle aus wie die Oberfläche"
# Beginn und Ende des Abgleichs begrenzen, was int:gegenstelle im
# Zugriffsprotokoll der Gegenstelle liest.
ABGLEICH_BEGINN="$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)"
api_expect_status POST "admin" "$ADMIN_TOKEN" "/sync" "202"
assert_json '.erfolg == true' "Sync-Start meldet keinen Erfolg"
assert_json '.asynchron == true' "Sync-Start läuft nicht asynchron"
assert_json '.zeitpunkt | type == "string"' "Sync-Start liefert keinen Zeitstempel"

api_expect_status POST "admin" "$ADMIN_TOKEN" "/sync" "202"
assert_json '.erfolg == true' "Zweiter Sync-Start meldet keinen Erfolg"
assert_json '.bereits_laufend == true' "Zweiter Sync-Start wurde nicht an laufenden Sync angehängt"

SAW_RUNNING=0
SAW_FINISHED=0
for _ in $(seq 1 1800); do
  api_expect_status GET "admin" "$ADMIN_TOKEN" "/sync/status" "200"
  if jq -e '.running == true and (.current.processed|type=="number") and (.current.total|type=="number")' <<<"$LAST_BODY" >/dev/null 2>&1; then
    SAW_RUNNING=1
  fi
  if jq -e '.running == false' <<<"$LAST_BODY" >/dev/null 2>&1; then
    SAW_FINISHED=1
    break
  fi
  sleep 1
done
ABGLEICH_ENDE="$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)"
[[ "$SAW_RUNNING" -eq 1 ]] || fail "Während des Syncs wurde kein laufender Fortschritt beobachtet"
[[ "$SAW_FINISHED" -eq 1 ]] || fail "Sync wurde nicht rechtzeitig abgeschlossen"
assert_json '.running == false' "Sync-Status ist nach Abschluss noch running=true"
assert_json '.phase == "abgeschlossen"' "Sync-Status endet nicht im Erfolgs-Status"
assert_json '.error == null' "Sync-Status enthält einen Fehler"
assert_json '.sections.mitglieder.total >= 0' "Sync-Status enthält keine Mitglieder-Totals"
assert_json '.sections.geschaefte.total >= 0' "Sync-Status enthält keine Geschäfts-Totals"
assert_json '.sections.sitzungen.total >= 0' "Sync-Status enthält keine Sitzungs-Totals"
assert_json '.statistik.mitglieder.mitglieder.neu >= 0' "Mitglieder-Statistik fehlt im finalen Status"
assert_json '.statistik.geschaefte.neu >= 0' "Geschäfte-Statistik fehlt im finalen Status"
assert_json '.statistik.sitzungen.neu >= 0' "Sitzungs-Statistik fehlt im finalen Status"
TABLE_PREFIX="$(sql "SELECT configvalue FROM oc_appconfig WHERE appid='core' AND configkey='dbtableprefix' LIMIT 1;")"
TABLE_PREFIX="${TABLE_PREFIX:-oc_}"
}

# aufbau:budget
ab_budget() {
  # Einmal je Stack, über dieselbe Schnittstelle wie die Oberfläche: Die
  # Tests von Budget und Telefon lesen das Jahr dann nur und laufen nicht
  # gleichzeitig in denselben Import (sorgeFuerBudgetjahr in
  # budget-datenfluss.spec.js und handy-bedienung.spec.js).
  echo "[E2E] Budgetjahr 2026 einlesen"
  api_expect_status POST "admin" "$ADMIN_TOKEN" "/budget/2026/import" "201"
  # F91: Ein älteres Budget mit echter Novemberbrief-Beilage, für den manuellen Datenfluss.
  api_expect_status POST "admin" "$ADMIN_TOKEN" "/budget/2022/import" "201"
  api_expect_status GET "admin" "$ADMIN_TOKEN" "/budget/jahre" "200"
  assert_json 'any(.[]; (.jahr|tostring) == "2026")' "Das Budgetjahr 2026 fehlt nach dem Einlesen"
  assert_json 'any(.[]; (.jahr|tostring) == "2022")' "Das Budgetjahr 2022 für den Novemberbrief fehlt nach dem Einlesen"
}

# int:gegenstelle
pr_gegenstelle() {
# Der Abgleich holt seine Seiten bei der lokalen Gegenstelle, nicht bei der
# Stadt. Gemessen am Zugriffsprotokoll der Gegenstelle: Die Liste der Geschäfte
# und ihre Detailseiten müssen dort angefragt worden sein. Ohne diese Prüfung
# bliebe unbemerkt, dass der Lauf wieder parlament.winterthur.ch befragt —
# 1236 Detailseiten je Lauf, auf dem Runner nach 34 Minuten nicht fertig.
echo "[E2E] Prüfe, dass der Abgleich die lokale Gegenstelle befragt hat"
# Gelesen wird das Protokoll aus der Zeit des Abgleichs: Dieselbe Gegenstelle
# beantwortet auch die Anfragen von tests/quelle-contract.sh (Gruppe quelle),
# unter anderem nach /politbusiness.
[[ -n "${ABGLEICH_BEGINN:-}" && -n "${ABGLEICH_ENDE:-}" ]] \
  || fail "Beginn und Ende des Abgleichs fehlen im Stand; aufbau:abgleich hält sie fest"
QUELLE_LOG="$(docker compose logs --no-color --since "$ABGLEICH_BEGINN" --until "$ABGLEICH_ENDE" parlwin-quelle 2>/dev/null)"
# Die Antworten der Gegenstelle nach Status und Weg: Eine Anfrage, die mit 404
# endet, liefert dem Abgleich nichts, und ohne diese Zahlen sieht das genauso
# aus wie eine Anfrage, die nie kam.
echo "[E2E] Antworten der Gegenstelle (Status × Weg, die zehn häufigsten):"
grep -oE '"(GET|HEAD) [^ ]+ [^"]*" [0-9]{3}' <<<"$QUELLE_LOG" \
  | sed -E 's#/[0-9]+$#/<id>#' \
  | sort | uniq -c | sort -rn | head -10 || true
grep -q "GET /politbusiness" <<<"$QUELLE_LOG" \
  || fail "Die Gegenstelle hat keine Anfrage nach /politbusiness gesehen: Der Abgleich ging woanders hin"
QUELLE_DETAILS="$(grep -c "GET /_rte/information/" <<<"$QUELLE_LOG" || true)"
[[ "$QUELLE_DETAILS" -ge 100 ]] \
  || fail "Die Gegenstelle hat nur ${QUELLE_DETAILS} Detailseiten ausgeliefert, erwartet sind mindestens 100"
# Die Dokumente holt der Hintergrundauftrag DokumentInhaltJob nach dem Abgleich.
# Gezählt wird darum jede Anfrage ab dem Beginn des Abgleichs, ohne die
# Dokumente, die tests/quelle-contract.sh selbst anfragt.
QUELLE_LOG_AB="$(docker compose logs --no-color --since "$ABGLEICH_BEGINN" parlwin-quelle 2>/dev/null)"
VERTRAG_DOKUMENTE="$(grep -oE '^status [0-9]{3} /_doc/[0-9]+' tests/quelle-contract.sh | awk '{print $3}' | paste -sd '|' -)"
DOKUMENTE="$(grep -oE '"GET /_doc/[0-9]+ ' <<<"$QUELLE_LOG_AB" | grep -vE "GET (${VERTRAG_DOKUMENTE:-/_doc/keines}) " || true)"
if [[ -z "$DOKUMENTE" ]]; then
  echo "[E2E] Diagnose: was parlwin über die Dokumente sagt"
  docker compose exec -T nextcloud-php-fpm php -r '
    $log = "/app/data/nextcloud.log";
    if (!is_readable($log)) { echo "kein Protokoll unter $log\n"; exit; }
    foreach (array_slice(file($log), -400) as $zeile) {
      if (stripos($zeile, "dokument") !== false || stripos($zeile, "local") !== false) { echo $zeile; }
    }' 2>/dev/null | tail -20 || true
  fail "Die Gegenstelle hat kein Dokument ausgeliefert: Die amtlichen Dokumente kamen woanders her"
fi

# Dasselbe für die Stadtratsbeschlüsse: Sie kommen von der Webseite der Stadt,
# im Lauf also von derselben Gegenstelle. Ohne diese Prüfung bliebe unbemerkt,
# wenn der Abgleich wieder stadt.winterthur.ch befragt — zwölf bis 3160 Seiten
# je Lauf an die Stadt.
grep -q "GET /stadtratsbeschluesse" <<<"$QUELLE_LOG" \
  || fail "Die Gegenstelle hat keine Anfrage nach /stadtratsbeschluesse gesehen: Der Abgleich ging woanders hin"
QUELLE_BESCHLUESSE="$(grep -cE '"GET /stadtratsbeschluesse/[0-9]{4}-' <<<"$QUELLE_LOG" || true)"
[[ "$QUELLE_BESCHLUESSE" -ge 12 ]] \
  || fail "Die Gegenstelle hat nur ${QUELLE_BESCHLUESSE} Beschluss-Detailseiten ausgeliefert, erwartet sind mindestens 12"
# PARLWIN_SRB_SEITEN=1 heisst: genau eine Listenseite, keine zweite.
QUELLE_SEITEN="$(grep -cE '"GET /stadtratsbeschluesse\?page=' <<<"$QUELLE_LOG" || true)"
[[ "$QUELLE_SEITEN" -eq 0 ]] \
  || fail "Der Abgleich hat ${QUELLE_SEITEN} weitere Listenseiten geholt, obwohl PARLWIN_SRB_SEITEN=1 gilt"
}

# int:eigenes-ueberlebt
pr_eigenes_ueberlebt() {
# Das vor dem Sync angelegte eigene Geschäft muss den Sync überlebt haben. Gefragt
# wird es einzeln: über die Liste hing die Prüfung an deren Länge und meldete das
# Geschäft als gelöscht, sobald der Sync mehr Geschäfte holte als das Listenlimit.
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}" "200"
assert_json '.geloescht == false' "Eigenes Geschäft wurde vom Sync gelöscht (Feature «eigene Geschäfte bleiben unberührt» verletzt)"
}

# int:geschaeft-verschwindet
pr_geschaeft_verschwindet() {
  docker compose exec -T nextcloud-php-fpm php <<'PHP'
<?php
declare(strict_types=1);
define('OC_CONSOLE', true);
require '/app/lib/base.php';
$app = \OCP\Server::get(\OCP\App\IAppManager::class)->getAppPath('parlwin');
foreach (['Db/Geschaeft', 'Db/VorstossEntwurf', 'Db/GeschaeftEreignis', 'Db/GeschaeftMapper', 'Db/VorstossEntwurfMapper', 'Db/GeschaeftEreignisMapper', 'Service/ScraperService', 'Service/GeschaeftService', 'Service/SyncLockService'] as $datei) {
    require_once $app . '/lib/' . $datei . '.php';
}
$db = \OCP\Server::get(\OCP\IDBConnection::class);
$logger = \OCP\Server::get(\Psr\Log\LoggerInterface::class);
$clients = \OCP\Server::get(\OCP\Http\Client\IClientService::class);
$basis = \OCA\ParliamentWinterthur\Service\ScraperService::basisUrl();
if ($basis !== 'http://parlwin-quelle:8080') {
    throw new \RuntimeException('Der Nachweis verlangt die eigene kontrollierte Parlamentsquelle.');
}
$bereichsLimit = getenv('PARLWIN_SYNC_LIMIT_GESCHAEFTE');
$limit = $bereichsLimit !== false && $bereichsLimit !== '' ? $bereichsLimit : getenv('PARLWIN_SYNC_LIMIT_ALL');
if ($limit !== false && ctype_digit((string) $limit) && (int) $limit > 0) {
    throw new \RuntimeException('Der Nachweis braucht die vollständige Geschäftsliste ohne Sync-Limit.');
}
$http = static function (string $methode, string $pfad, string $inhalt = '') use ($basis): array {
    $handle = curl_init($basis . $pfad);
    // Dieselbe HTTP-Frist wie api_request; die eigene Quelle liefert gespeicherte Dateien.
    curl_setopt_array($handle, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $methode, CURLOPT_TIMEOUT => 120]);
    if ($methode === 'PUT') curl_setopt($handle, CURLOPT_POSTFIELDS, $inhalt);
    $body = curl_exec($handle);
    $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    $fehler = curl_error($handle);
    unset($handle);
    if ($body === false) throw new \RuntimeException($methode . ' ' . $pfad . ': ' . $fehler);
    return [$status, $body];
};
$verlangen = static function (bool $richtig, string $meldung): void {
    if (!$richtig) throw new \RuntimeException($meldung);
};
$lesen = static function (string $externId) use ($db): array {
    $qb = $db->getQueryBuilder();
    $qb->select('*')->from('pw_geschaefte')->where($qb->expr()->eq('extern_id', $qb->createNamedParameter($externId)));
    $result = $qb->executeQuery();
    try { return $result->fetchAllAssociative(); } finally { $result->closeCursor(); }
};
$service = new \OCA\ParliamentWinterthur\Service\GeschaeftService(
    new \OCA\ParliamentWinterthur\Db\GeschaeftMapper($db),
    new \OCA\ParliamentWinterthur\Db\VorstossEntwurfMapper($db),
    new \OCA\ParliamentWinterthur\Db\GeschaeftEreignisMapper($db),
    new \OCA\ParliamentWinterthur\Service\ScraperService($clients, $logger),
    $logger,
);
// Derselbe Geschäftsabgleich wie im SyncCommand, unter dessen wirklicher Sperre.
// Der getrennte Dokumentimport gehört nicht zur Markierung einer fehlenden ID.
$lock = new \OCA\ParliamentWinterthur\Service\SyncLockService();
$verlangen($lock->acquire(), 'Ein anderer Sync hält die Sperre; die Quelle bleibt unverändert.');
$steuerung = '/_steuerung/politbusiness.html';
$geaendert = false;
$fehler = null;
$vorher = null;
$externId = '';
try {
    [$status] = $http('GET', $steuerung);
    $verlangen($status === 404, 'Eine vorhandene Steuerdatei für die Geschäftsliste gehört nicht diesem Nachweis.');
    [$status, $original] = $http('GET', '/politbusiness');
    $verlangen($status === 200, 'Die ursprüngliche Geschäftsliste antwortet mit HTTP ' . $status);
    $verlangen(preg_match('/data-entities="([^"]*)"/', $original, $match) === 1, 'Die gespeicherte Geschäftsliste trägt kein data-entities-Attribut.');
    $daten = json_decode(html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'), true, 512, JSON_THROW_ON_ERROR);
    $verlangen(is_array($daten['data'] ?? null) && count($daten['data']) > 1, 'Die tatsächliche Quelle enthält keine vollständige Geschäftsliste.');
    foreach ($daten['data'] as $index => $eintrag) {
        if (trim((string) ($eintrag['_nummer'] ?? '')) === '' || preg_match('~/_rte/information/(\d+)~', (string) ($eintrag['title'] ?? ''), $kennung) !== 1) continue;
        $zeilen = $lesen($kennung[1]);
        if (count($zeilen) === 1 && (int) $zeilen[0]['geloescht'] === 0) {
            $externId = $kennung[1];
            $vorher = $zeilen[0];
            array_splice($daten['data'], $index, 1);
            break;
        }
    }
    $verlangen($vorher !== null, 'Kein aktives, bereits aus der echten Quelle importiertes Geschäft gefunden.');
    $attribut = htmlspecialchars(json_encode($daten, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $gefiltert = preg_replace_callback('/data-entities="([^"]*)"/', static fn () => 'data-entities="' . $attribut . '"', $original, 1);
    $geaendert = true;
    [$status] = $http('PUT', $steuerung, $gefiltert);
    $verlangen($status === 201, 'Die eigene Quelle nimmt die veränderte Liste nicht an: HTTP ' . $status);
    [$status, $geliefert] = $http('GET', '/politbusiness');
    $verlangen($status === 200 && $geliefert === $gefiltert, 'Die Quelle liefert die gezielt geänderte Liste nicht bytegleich aus.');
    $statistik = $service->synchronisieren();
    $nachher = $lesen($externId);
    $verlangen(count($nachher) === 1, 'Das verschwundene Geschäft wurde aus der Datenbank entfernt oder dupliziert.');
    $verlangen((int) $nachher[0]['geloescht'] === 1, 'Das erstmals aus der Quelle verschwundene Geschäft wurde nicht als gelöscht markiert.');
    $erwartet = $vorher;
    $ist = $nachher[0];
    unset($erwartet['geloescht'], $erwartet['aktualisiert_am'], $ist['geloescht'], $ist['aktualisiert_am']);
    $verlangen($ist === $erwartet, 'Die Löschmarkierung hat gespeicherte Geschäftsangaben verändert.');
    $verlangen(($statistik['geloescht'] ?? null) === 1, 'Die Statistik weist die eine erstmalige Löschmarkierung nicht aus.');
    echo json_encode(['externId' => $externId, 'id' => $nachher[0]['id'], 'geloescht' => true, 'datensatz_erhalten' => true], JSON_THROW_ON_ERROR), PHP_EOL;
} catch (\Throwable $ursache) {
    $fehler = $ursache;
} finally {
    try {
        if ($geaendert) {
            [$status] = $http('DELETE', $steuerung);
            $verlangen(in_array($status, [204, 404], true), 'Die eigene Steuerdatei liess sich nicht entfernen: HTTP ' . $status);
            [$status, $wieder] = $http('GET', '/politbusiness');
            $verlangen($status === 200 && $wieder === $original, 'Die ursprüngliche Geschäftsliste wurde nicht bytegleich wiederhergestellt.');
            $service->synchronisieren();
            $zeilen = $lesen($externId);
            $verlangen(count($zeilen) === 1 && (int) $zeilen[0]['geloescht'] === 0 && $zeilen[0]['id'] === $vorher['id'], 'Der echte Wiederabgleich hat das ursprüngliche Geschäft nicht unter derselben ID wiederhergestellt.');
        }
    } catch (\Throwable $cleanup) {
        $fehler = new \RuntimeException(($fehler ? $fehler->getMessage() . PHP_EOL : '') . 'Wiederherstellung: ' . $cleanup->getMessage(), 0, $fehler ?? $cleanup);
    } finally {
        $lock->release();
    }
}
if ($fehler !== null) throw $fehler;
PHP
}

# int:stammdaten
pr_stammdaten() {
echo "[E2E] Prüfe Stammdaten und Löschen eigener Geschäfte"

# Ein eigenes Geschäft darf in allen Stammdaten bearbeitet werden — bei
# Geschäften von der Parlamentswebseite stammen sie aus der Quelle und würden
# beim nächsten Abgleich überschrieben.
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}/stammdaten" "200" \
  --data-urlencode "titel=E2E Stammdaten geändert" \
  --data-urlencode "typ=E2E-Typ" \
  --data-urlencode "status=E2E-Status" \
  --data-urlencode "datum=2026-03-04"
assert_json '.titel == "E2E Stammdaten geändert"' "Titel des eigenen Geschäfts wurde nicht gespeichert"
assert_json '.typ == "E2E-Typ"' "Typ des eigenen Geschäfts wurde nicht gespeichert"
assert_json '.status == "E2E-Status"' "Status des eigenen Geschäfts wurde nicht gespeichert"

# Beschreibungstext und Kommission gehören zum eigenen Geschäft und sind
# nachträglich änderbar; keine Kommission ist ein gültiger Zustand.
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}/stammdaten" "200" \
  --data-urlencode "inhalt=<p>E2E Beschreibung</p>" \
  --data-urlencode "kommission=E2E-Kommission"
assert_json '.inhalt == "<p>E2E Beschreibung</p>"' "Beschreibungstext des eigenen Geschäfts wurde nicht gespeichert"
assert_json '.kommission == "E2E-Kommission"' "Kommission des eigenen Geschäfts wurde nicht gespeichert"
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}/stammdaten" "200" \
  --data-urlencode "kommission="
assert_json '.kommission == ""' "Kommission liess sich nicht wieder entfernen"

# Die Status-Auswahl speist sich aus den tatsächlich vorkommenden Werten — der
# eben gesetzte «E2E-Status» muss darunter sein.
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte/statuswerte" "200"
assert_json 'any(.[]; . == "E2E-Status")' "Status-Auswahl enthält den vorkommenden Wert nicht"

# Die Typen für eigene Geschäfte pflegt der Administrator (leere/doppelte raus).
# Indizierte Keys, weil die Test-Hilfsfunktion je Key nur EINEN Wert überträgt —
# gleichnamige «eigene_typen[]» würden sich gegenseitig überschreiben.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/settings/eigene-typen" "200" \
  --data-urlencode "eigene_typen[0]=Motion" \
  --data-urlencode "eigene_typen[1]=" \
  --data-urlencode "eigene_typen[2]=Motion" \
  --data-urlencode "eigene_typen[3]=Postulat"
assert_json '. == ["Motion","Postulat"]' "Typenliste wurde nicht bereinigt gespeichert"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/settings/eigene-typen" "200"
assert_json '. == ["Motion","Postulat"]' "Gepflegte Typenliste wird nicht zurückgeliefert"

# Ein neues eigenes Geschäft übernimmt Beschreibungstext, Kommission und Datum.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/geschaefte" "201" \
  --data-urlencode "titel=E2E Eigenes mit Inhalt $(date +%s)" \
  --data-urlencode "typ=Motion" \
  --data-urlencode "inhalt=<p>Worum es geht</p>" \
  --data-urlencode "kommission=E2E-Kommission" \
  --data-urlencode "datum=2026-05-06"
EIGEN_INHALT_GID="$(jq -r '.id' <<<"$LAST_BODY")"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_INHALT_GID}" "200"
assert_json '.inhalt == "<p>Worum es geht</p>"' "Neu angelegtes Geschäft trägt den Beschreibungstext nicht"
assert_json '.kommission == "E2E-Kommission"' "Neu angelegtes Geschäft trägt die Kommission nicht"
assert_json '.typ == "Motion"' "Neu angelegtes Geschäft trägt den Typ nicht"
assert_json '.datum == "2026-05-06"' "Neu angelegtes Geschäft trägt das Datum nicht"
sql "UPDATE ${TABLE_PREFIX}pw_geschaefte SET geloescht=1 WHERE id=${EIGEN_INHALT_GID};"

# Ein unsinniges Datum wird abgewiesen statt still übernommen.
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}/stammdaten" "400" \
  --data-urlencode "datum=04.03.2026"
assert_json '.fehler | test("JJJJ-MM-TT")' "Ungültiges Datum wird nicht mit klarer Meldung abgewiesen"

# Ein Geschäft von der Parlamentswebseite darf weder bearbeitet noch gelöscht
# werden. Die Liste MUSS erledigte Geschäfte einschliessen: der Standardfilter
# blendet sie aus, und je nach Quelldaten sind alle synchronisierten Geschäfte
# erledigt — sonst bliebe diese Schutzprüfung stillschweigend ungeprüft.
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?show_erledigt=1&limit=5000" "200"
FREMD_GID="$(jq -r '[.[] | select((.externId|tostring) | startswith("eigen:") | not)][0].id // empty' <<<"$LAST_BODY")"
[ -n "$FREMD_GID" ] || fail "Kein Parlamentsgeschäft gefunden — der Schreib-/Löschschutz konnte nicht geprüft werden"
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${FREMD_GID}/stammdaten" "403" \
  --data-urlencode "titel=Darf nicht gehen"
assert_json '.fehler | test("selbst angelegte")' "Schreibschutz meldet keinen verständlichen Grund"
api_expect_status DELETE "admin" "$ADMIN_TOKEN" "/geschaefte/${FREMD_GID}" "403"
assert_json '.fehler | test("selbst angelegte")' "Löschschutz meldet keinen verständlichen Grund"

# Ein nicht vorhandenes Geschäft meldet «nicht gefunden».
api_expect_status DELETE "admin" "$ADMIN_TOKEN" "/geschaefte/99999999" "404"

# Das F2-Test-Geschäft wird über den echten Lösch-Weg entfernt: damit ist der
# Lösch-Endpunkt geprüft und die Aufräumarbeit zugleich erledigt.
api_expect_status DELETE "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}" "200"
# Auch hier einzeln nachfragen: die Listenprüfung wäre bei genügend Geschäften
# selbst dann grün, wenn das Geschäft noch existierte — es stünde nur hinter dem
# Listenlimit. «Gelöscht» heisst: der Einzelabruf findet es nicht mehr.
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte/${EIGEN_VOR_SYNC_GID}" "404"
}

# int:anlegen-ohne-titel
pr_anlegen_ohne_titel() {
echo "[E2E] Prüfe Anlegen ohne Titel"
# «+ Neuer Vorstoss» legt NICHTS mehr sofort an: die Maske sammelt nur die
# Eingaben, angelegt wird erst beim Speichern. Ohne Titel weist der Server das
# Anlegen deshalb mit einer klaren Meldung ab.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/vorstoesse" "400" \
  --data-urlencode "titel="
assert_json '.fehler == "Titel fehlt"' "Vorstoss ohne Titel wird nicht mit klarer Meldung abgewiesen"
# Dasselbe beim eigenen Geschäft.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/geschaefte" "400" \
  --data-urlencode "titel="
assert_json '.fehler == "Titel erforderlich"' "Geschäft ohne Titel wird nicht mit klarer Meldung abgewiesen"
}

# int:startseite
pr_startseite() {
echo "[E2E] Prüfe die Startseite der Oberfläche"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/" "200"
FRONTEND_HTML="$LAST_BODY"
grep -q 'parlwin-root' <<<"$FRONTEND_HTML" || fail "Frontend-Root nicht gefunden"
grep -q 'realtimeWsUrl' <<<"$FRONTEND_HTML" || fail "Frontend-Realtime-Konfiguration fehlt"
grep -q 'parlwin-main.js' <<<"$FRONTEND_HTML" || fail "Frontend-Bundle wurde nicht eingebunden"
}

# int:css
pr_css() {
echo "[E2E] Prüfe das CSS für breite und schmale Fenster"
FRONTEND_CSS="$(docker compose exec -T nextcloud-php-fpm php -r 'echo file_get_contents("/app/custom_apps/parlwin/css/parlwin-style.css");')"
grep -Eq '@media[[:space:]]*\([[:space:]]*max-width:[[:space:]]*80rem[[:space:]]*\)' <<<"$FRONTEND_CSS" || fail "Responsive-Breakpoint 80rem (Desktop) fehlt"
grep -Eq '@media[[:space:]]*\([[:space:]]*max-width:[[:space:]]*54rem[[:space:]]*\)' <<<"$FRONTEND_CSS" || fail "Responsive-Breakpoint 54rem (Mobile) fehlt"
grep -q '.pw-members-table td::before' <<<"$FRONTEND_CSS" || fail "Mobile Tabellen-Kartenansicht fehlt"
grep -q '.pw-admin-card' <<<"$FRONTEND_CSS" || fail "Admin-Card-Layout fehlt"
}

# int:collabora
pr_collabora() {
echo "[E2E] Prüfe Collabora-Integration (richdocuments + WOPI)"
# `|| true`: occ liefert Exit != 0, wenn der Config-Key fehlt (App nicht
# installiert). Ohne Guard stirbt das Skript unter `set -euo pipefail`
# LAUTLOS — die Diagnose unten und fail() würden nie erreicht.
RICH_ENABLED="$(docker compose exec -T nextcloud-php-fpm php occ --no-ansi --no-warnings config:app:get richdocuments enabled 2>/dev/null | tr -d '\r' | tail -n1 || true)"
if [[ "$RICH_ENABLED" != "yes" ]]; then
  echo "[E2E] Diagnose: installierte Apps (occ app:list)" >&2
  docker compose exec -T nextcloud-php-fpm php occ --no-ansi app:list >&2 || true
  # Die Zeilen des Office-Bootstraps stehen im Protokoll des Containers zwischen
  # tausenden Zugriffszeilen; nach 200 Zeilen sind sie längst hinausgeschoben.
  # Darum gezielt seine eigenen Meldungen, die den Grund nennen («app:install
  # returned 1 output: …»).
  echo "[E2E] Diagnose: Meldungen des Office-Bootstraps" >&2
  docker compose logs --no-color nextcloud-php-fpm 2>/dev/null \
    | grep -E 'office-bootstrap|app:install|app:enable|appstore' >&2 || true
  echo "[E2E] Diagnose: php-fpm-Log (letzte 200 Zeilen)" >&2
  docker compose logs --tail 200 nextcloud-php-fpm >&2 || true
  fail "richdocuments-App ist nicht aktiviert (Status='${RICH_ENABLED}')"
fi

WOPI_INTERNAL="$(docker compose exec -T nextcloud-php-fpm php occ --no-ansi --no-warnings config:app:get richdocuments wopi_url 2>/dev/null | tr -d '\r' | tail -n1 || true)"
WOPI_PUBLIC="$(docker compose exec -T nextcloud-php-fpm php occ --no-ansi --no-warnings config:app:get richdocuments public_wopi_url 2>/dev/null | tr -d '\r' | tail -n1 || true)"
WOPI_CALLBACK="$(docker compose exec -T nextcloud-php-fpm php occ --no-ansi --no-warnings config:app:get richdocuments wopi_callback_url 2>/dev/null | tr -d '\r' | tail -n1 || true)"
[[ "$WOPI_INTERNAL" == http://collabora:9980* ]] || fail "wopi_url falsch konfiguriert: '${WOPI_INTERNAL}'"
[[ "$WOPI_PUBLIC" == ${PROTOCOL}://${HOST}* ]] || fail "public_wopi_url falsch konfiguriert: '${WOPI_PUBLIC}' (erwartet Prefix ${PROTOCOL}://${HOST})"
[[ "$WOPI_CALLBACK" == http://nextcloud-nginx:8080* ]] || fail "wopi_callback_url falsch konfiguriert: '${WOPI_CALLBACK}'"

WOPI_WEBROOT="${WOPI_CALLBACK#http://nextcloud-nginx:8080}"
WOPI_WEBROOT="${WOPI_WEBROOT%/}"

DISCOVERY_XML="$(docker compose exec -T nextcloud-php-fpm php -r 'echo @file_get_contents("http://collabora:9980/hosting/discovery");')"
grep -q '<wopi-discovery>' <<<"$DISCOVERY_XML" || fail "Collabora /hosting/discovery liefert kein wopi-discovery"
grep -Eq '(name="edit"[^>]*ext="odt")|(ext="odt"[^>]*name="edit")' <<<"$DISCOVERY_XML" || fail "Collabora bietet keine edit-Action für odt an"
grep -Eq '(name="edit"[^>]*ext="docx")|(ext="docx"[^>]*name="edit")' <<<"$DISCOVERY_XML" || fail "Collabora bietet keine edit-Action für docx an"

CAPS_JSON="$(docker compose exec -T nextcloud-php-fpm php -r 'echo @file_get_contents("http://collabora:9980/hosting/capabilities");')"
jq -e '.hasMobileSupport == true' <<<"$CAPS_JSON" >/dev/null || fail "Collabora capabilities ohne hasMobileSupport"
jq -e '."convert-to".available == true' <<<"$CAPS_JSON" >/dev/null || fail "Collabora capabilities ohne convert-to"

WOPI_TEST_DOC="parlwin-e2e-collabora.odt"
WOPI_DAV_URL="${PROTOCOL}://${HOST}${WOPI_WEBROOT}/remote.php/dav/files/admin/${WOPI_TEST_DOC}"
WOPI_UPLOAD_STATUS="$(docker compose exec -T -e WOPI_URL="${WOPI_DAV_URL}" -e WOPI_USER="admin" -e WOPI_PASS="${NEXTCLOUD_ADMIN_PASSWORD}" nextcloud-php-fpm php -r '
$ctx = stream_context_create(["http" => [
  "method" => "PUT",
  "header" => "Authorization: Basic ".base64_encode(getenv("WOPI_USER").":".getenv("WOPI_PASS"))."\r\nContent-Type: application/octet-stream\r\n",
  "content" => "",
  "ignore_errors" => true,
  "timeout" => 30,
]]);
@file_get_contents(getenv("WOPI_URL"), false, $ctx);
if (isset($http_response_header[0]) && preg_match("/\s(\d{3})\s/", $http_response_header[0], $m)) {
  echo $m[1];
}')"
[[ "$WOPI_UPLOAD_STATUS" =~ ^(201|204)$ ]] || fail "WebDAV-Upload des Testdokuments fehlgeschlagen (Status='${WOPI_UPLOAD_STATUS}')"

WOPI_FILE_ID="$(docker compose exec -T -e WOPI_URL="${WOPI_DAV_URL}" -e WOPI_USER="admin" -e WOPI_PASS="${NEXTCLOUD_ADMIN_PASSWORD}" nextcloud-php-fpm php -r '
$ctx = stream_context_create(["http" => [
  "method" => "PROPFIND",
  "header" => "Authorization: Basic ".base64_encode(getenv("WOPI_USER").":".getenv("WOPI_PASS"))."\r\nDepth: 0\r\nContent-Type: application/xml\r\n",
  "content" => "<d:propfind xmlns:d=\"DAV:\" xmlns:oc=\"http://owncloud.org/ns\"><d:prop><oc:fileid/></d:prop></d:propfind>",
  "ignore_errors" => true,
  "timeout" => 30,
]]);
$body = @file_get_contents(getenv("WOPI_URL"), false, $ctx) ?: "";
if (preg_match("#<oc:fileid>(\d+)</oc:fileid>#", $body, $m)) { echo $m[1]; }')"
assert_non_empty "$WOPI_FILE_ID" "Konnte fileid des WOPI-Testdokuments nicht ermitteln"

WOPI_EDITOR_URL="${PROTOCOL}://${HOST}${WOPI_WEBROOT}/index.php/apps/richdocuments/index?fileId=${WOPI_FILE_ID}"
EDITOR_HTML="$(docker compose exec -T -e WOPI_URL="${WOPI_EDITOR_URL}" -e WOPI_USER="admin" -e WOPI_PASS="${NEXTCLOUD_ADMIN_PASSWORD}" nextcloud-php-fpm php -r '
$ctx = stream_context_create(["http" => [
  "method" => "GET",
  "header" => "Authorization: Basic ".base64_encode(getenv("WOPI_USER").":".getenv("WOPI_PASS"))."\r\nOCS-APIRequest: true\r\n",
  "follow_location" => 1,
  "ignore_errors" => true,
  "timeout" => 30,
]]);
echo @file_get_contents(getenv("WOPI_URL"), false, $ctx);')"
grep -Eq 'richdocuments-document\.js|initial-state-richdocuments|collabora[^"]*:?9980|/cool/|wopi(Src|_src|_token|_url)' <<<"$EDITOR_HTML" \
  || fail "richdocuments-Editor-Seite enthält keine Collabora-/WOPI-Hinweise"
grep -Eq "fileId=${WOPI_FILE_ID}|initial-state-richdocuments" <<<"$EDITOR_HTML" \
  || fail "richdocuments-Editor-Seite referenziert FileID ${WOPI_FILE_ID} nicht"
}

# int:plausibilitaet
pr_plausibilitaet() {
echo "[E2E] Plausibilitätsprüfungen nach der Synchronisation"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?limit=200" "200"
GESCHAEFTE_COUNT_DEFAULT="$(jq 'length' <<<"$LAST_BODY")"

api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?limit=200&show_erledigt=1" "200"
GESCHAEFTE_COUNT="$(jq 'length' <<<"$LAST_BODY")"
assert_int_ge "$GESCHAEFTE_COUNT" 20 "Zu wenige Geschäfte nach Sync"
if (( GESCHAEFTE_COUNT_DEFAULT > GESCHAEFTE_COUNT )); then
  fail "Default-Filter zeigt mehr Geschäfte als inkl. erledigte (default=${GESCHAEFTE_COUNT_DEFAULT}, inkl=${GESCHAEFTE_COUNT})"
fi
# Nur synchronisierte Parlamentsgeschäfte prüfen; eigene Geschäfte (externId
# "eigen:…") haben bewusst keine Parlaments-ID/-URL und sind ausgenommen.
jq -e 'all(.[] | select((.externId|tostring) | startswith("eigen:") | not); (.id|type=="number") and .id>0 and ((.externId|tostring) == (.id|tostring)) and ((.url|tostring|contains("/_rte/information/"))))' <<<"$LAST_BODY" >/dev/null \
  || fail "Geschäftsliste hat unplausible IDs/URLs"
FIRST_G_ID="$(jq -r '.[0].id' <<<"$LAST_BODY")"
SECOND_G_ID="$(jq -r '.[1].id' <<<"$LAST_BODY")"
assert_non_empty "$FIRST_G_ID" "Kein erstes Geschäft gefunden"
assert_non_empty "$SECOND_G_ID" "Kein zweites Geschäft gefunden"

api_expect_status GET "admin" "$ADMIN_TOKEN" "/sitzungen?limit=60" "200"
SITZUNGEN_JSON="$LAST_BODY"
SITZUNGEN_COUNT="$(jq 'length' <<<"$LAST_BODY")"
assert_int_ge "$SITZUNGEN_COUNT" 10 "Zu wenige Sitzungen nach Sync"
FIRST_S_ID="$(jq -r '.[0].id' <<<"$LAST_BODY")"

api_expect_status GET "admin" "$ADMIN_TOKEN" "/mitglieder?aktiv=1" "200"
MITGLIEDER_COUNT="$(jq 'length' <<<"$LAST_BODY")"
assert_int_ge "$MITGLIEDER_COUNT" 10 "Zu wenige aktive Mitglieder nach Sync"
AKTIVE_MITGLIEDER_JSON="$LAST_BODY"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/mitglieder" "200"
MITGLIEDER_TOTAL_COUNT="$(jq 'length' <<<"$LAST_BODY")"
assert_int_ge "$MITGLIEDER_TOTAL_COUNT" "$MITGLIEDER_COUNT" "Aktive Mitglieder dürfen nicht mehr als Total sein"
MITGLIED_EXTERN_1="$(jq -r '.[0].externId' <<<"$AKTIVE_MITGLIEDER_JSON")"
MITGLIED_NAME_1="$(jq -r '.[0].vorname + " " + .[0].name' <<<"$AKTIVE_MITGLIEDER_JSON")"
MITGLIED_EXTERN_2="$(jq -r '.[1].externId' <<<"$AKTIVE_MITGLIEDER_JSON")"
MITGLIED_NAME_2="$(jq -r '.[1].vorname + " " + .[1].name' <<<"$AKTIVE_MITGLIEDER_JSON")"

api_expect_status GET "admin" "$ADMIN_TOKEN" "/kommissionen" "200"
assert_int_ge "$(jq 'length' <<<"$LAST_BODY")" 5 "Zu wenige Kommissionen nach Sync"

api_expect_status GET "admin" "$ADMIN_TOKEN" "/fraktionen" "200"
assert_int_ge "$(jq 'length' <<<"$LAST_BODY")" 3 "Zu wenige Fraktionen nach Sync"
}

# int:geschaeft-aktionen
pr_geschaeft_aktionen() {
echo "[E2E] Geschäft-Detail + Aktionen"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte/${FIRST_G_ID}" "200"
assert_json ".id == ${FIRST_G_ID}" "Geschäft-Detail passt nicht zur ID"
ERSTER_BESCHLUSS_CODE="$(jq -r '.erlaubteBeschluesse[0].code' <<<"$LAST_BODY")"
assert_non_empty "$ERSTER_BESCHLUSS_CODE" "Kein erlaubter Beschlusscode gefunden"

api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen" "200" \
  --data-urlencode "text=E2E Notiz via API $(date +%s)"
assert_json '.aktionTyp == "notiz"' "Notiz-Aktion wurde nicht gespeichert"
GESCHAEFT_NOTIZ_ID="$(jq -r '.id' <<<"$LAST_BODY")"
# Soft-Delete + Undo einer Geschäfts-Notiz (nagelt die geloescht-Spalte fest —
# fehlte sie in frischen Installationen, warf das Löschen HTTP 500).
api_expect_status DELETE "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen/${GESCHAEFT_NOTIZ_ID}" "200"
api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen/${GESCHAEFT_NOTIZ_ID}/wiederherstellen" "200"
assert_json '.geloescht == false' "Geschäfts-Notiz-Wiederherstellen (Undo) funktioniert nicht"

# Sitzungsnotizen: derselbe geteilte Notiz-Code, nur Kategorie sitzungsnotiz.
# Sie werden getrennt von den normalen Notizen geführt (nagelt die Kategorie-
# Trennung über den echten HTTP-Pfad fest).
api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen" "200" \
  --data-urlencode "kategorie=sitzungsnotiz" \
  --data-urlencode "text=E2E Sitzungsnotiz via API $(date +%s)"
assert_json '.aktionTyp == "sitzungsnotiz"' "Sitzungsnotiz wurde nicht mit eigener Kategorie gespeichert"
SITZUNGSNOTIZ_ID="$(jq -r '.id' <<<"$LAST_BODY")"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen" "200"
assert_json "all(.[]; .aktionTyp == \"notiz\")" "Sitzungsnotiz taucht faelschlich in der normalen Notizliste auf"
assert_json "any(.[]; .id == ${SITZUNGSNOTIZ_ID}) | not" "Sitzungsnotiz darf nicht unter den normalen Notizen erscheinen"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen?kategorie=sitzungsnotiz" "200"
assert_json "any(.[]; .id == ${SITZUNGSNOTIZ_ID} and .aktionTyp == \"sitzungsnotiz\")" "Sitzungsnotiz fehlt in der Sitzungsnotiz-Liste"
# Soft-Delete + Undo einer Sitzungsnotiz über den Kategorie-Pfad (bisher nur für
# die normale Notiz-Kategorie geprüft — nagelt den geteilten geloescht/undo-Pfad
# auch für kategorie=sitzungsnotiz fest).
api_expect_status DELETE "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen/${SITZUNGSNOTIZ_ID}?kategorie=sitzungsnotiz" "200"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen?kategorie=sitzungsnotiz" "200"
assert_json "any(.[]; .id == ${SITZUNGSNOTIZ_ID} and .geloescht == true)" "Sitzungsnotiz-Löschen ist kein Soft-Delete"
api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/notizen/${SITZUNGSNOTIZ_ID}/wiederherstellen?kategorie=sitzungsnotiz" "200"
assert_json '.geloescht == false' "Sitzungsnotiz-Wiederherstellen (Undo) funktioniert nicht"

api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/voten" "200" \
  --data-urlencode "text=E2E Votum via API $(date +%s)"
assert_json '.aktionTyp == "votum"' "Votum-Aktion wurde nicht gespeichert"

# Votum bearbeiten ist nur der zuständigen Person erlaubt (Guard). Ein
# nicht-zuständiger Nutzer erhält 403. Der positive Bearbeiten-/PDF-/Archivieren-
# Pfad wird weiter unten mit einer eigens zuständig gemachten Person geprüft.
# (Das Votum-Feature ist im GeschaeftDetail-Template NICHT verdrahtet — kein UI —,
# daher ist die API der e2e-Layer für dieses Backend-Feature.)
api_expect_status PUT "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/votum" "403" \
  --data-urlencode "text=<p>Darf nicht</p>"
assert_json '.fehler | contains("zuständige")' "Votum-Bearbeiten ohne Zuständigkeit liefert nicht die erwartete 403-Meldung"

api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/beschluesse" "200" \
  --data-urlencode "code=${ERSTER_BESCHLUSS_CODE}" \
  --data-urlencode "text=E2E Beschluss im Normalmodus"
assert_json '.aktionTyp == "beschluss"' "Beschluss im Normalmodus wurde nicht gespeichert"
assert_json ".aktionCode == \"${ERSTER_BESCHLUSS_CODE}\"" "Beschlusscode wurde nicht korrekt gespeichert"
}

# int:zustaendigkeiten
pr_zustaendigkeiten() {
echo "[E2E] Zuständigkeiten setzen und prüfen"
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${SECOND_G_ID}" "200" \
  --data-urlencode "zustaendigkeiten[0][mitgliedExternId]=${MITGLIED_EXTERN_1}" \
  --data-urlencode "zustaendigkeiten[0][personName]=${MITGLIED_NAME_1}" \
  --data-urlencode "zustaendigkeiten[1][mitgliedExternId]=${MITGLIED_EXTERN_2}" \
  --data-urlencode "zustaendigkeiten[1][personName]=${MITGLIED_NAME_2}" \
  --data-urlencode "haupt_person_key=mitglied:${MITGLIED_EXTERN_2}"
assert_json '.zustaendigkeiten | length == 2' "Zuständigkeiten wurden nicht gespeichert"
assert_json '.zustaendigkeiten[] | select(.mitgliedExternId == "'"${MITGLIED_EXTERN_2}"'") | .istHaupt == true' "Hauptzuständigkeit fehlt"
}

# int:vorstoss-api
pr_vorstoss_api() {
echo "[E2E] Vorstoss-API: anlegen, laden, Notiz, verknüpfen"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse" "201" \
  --data-urlencode "titel=E2E API Vorstoss $(date +%s)"
assert_json '.id > 0' "Vorstoss-Anlage liefert keine ID"
assert_json '.titel | startswith("E2E API Vorstoss")' "Vorstoss-Anlage liefert den Titel nicht zurück"
VORSTOSS_ID="$(jq -r '.id' <<<"$LAST_BODY")"
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse" "200"
assert_json "any(.[]; .id == ${VORSTOSS_ID})" "Neuer Vorstoss fehlt in der Liste"
# Notizen laufen über den GETEILTEN Code (wie beim Geschäft): POST liefert die
# Notiz-Aktion zurück (nicht mehr den Vorstoss mit .notizen-Array).
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen" "200" \
  --data-urlencode "text=E2E API Notiz"
assert_json '.aktionTyp == "notiz"' "Vorstoss-Notiz wurde nicht als Aktion gespeichert"
assert_json '.text == "E2E API Notiz"' "Vorstoss-Notiz hat den falschen Text"
VORSTOSS_NOTIZ_ID="$(jq -r '.id' <<<"$LAST_BODY")"
# GET der Notizliste enthält die neue Notiz (gemeinsamer Speicher, aktionen).
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen" "200"
assert_json "any(.[]; .id == ${VORSTOSS_NOTIZ_ID} and .aktionTyp == \"notiz\")" "Vorstoss-Notiz fehlt in der Notizliste"
# Bearbeiten archiviert eine Version (revisionen); Löschen ist Soft-Delete mit Undo.
api_expect_status PUT "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen/${VORSTOSS_NOTIZ_ID}" "200" \
  --data-urlencode "text=E2E API Notiz bearbeitet"
assert_json '.text == "E2E API Notiz bearbeitet"' "Vorstoss-Notiz-Bearbeitung nicht gespeichert"
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen/${VORSTOSS_NOTIZ_ID}/revisionen" "200"
assert_json 'length >= 1' "Vorstoss-Notiz-Bearbeitung hat keine Version archiviert"
api_expect_status DELETE "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen/${VORSTOSS_NOTIZ_ID}" "200"
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen" "200"
assert_json "any(.[]; .id == ${VORSTOSS_NOTIZ_ID} and .geloescht == true)" "Vorstoss-Notiz-Löschen ist kein Soft-Delete"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/notizen/${VORSTOSS_NOTIZ_ID}/wiederherstellen" "200"
assert_json '.geloescht == false' "Vorstoss-Notiz-Wiederherstellen (Undo) funktioniert nicht"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/vorstoesse/${VORSTOSS_ID}/verknuepfen" "200" \
  --data-urlencode "geschaeftId=${SECOND_G_ID}"
assert_json '.status == "erledigt"' "Verknüpfen setzt den Vorstoss nicht auf erledigt"
assert_json ".geschaeftId == ${SECOND_G_ID}" "Verknüpfen speichert das Geschäft nicht"
}

# int:rechte-sitzungsmodus
pr_rechte_sitzungsmodus() {
echo "[E2E] Rechte- und Fraktionssitzungsmodus testen"
api_expect_status POST "admin" "$ADMIN_TOKEN" "/settings/fraktionspraesident" "200" \
  --data-urlencode "uid=parlwin_praesidium" \
  --data-urlencode "name=Praesidium E2E"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/fraktionssitzung" "200" \
  --data-urlencode "aktiv=1"
assert_json '.modusAktiv == true' "Fraktionssitzungsmodus wurde nicht aktiviert"

api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/beschluesse" "403" \
  --data-urlencode "code=${ERSTER_BESCHLUSS_CODE}" \
  --data-urlencode "text=Soll im Modus blockiert werden"
assert_json '.fehler | contains("Protokollführer")' "Falsche Fehlermeldung bei gesperrtem Beschluss"

api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/protokollfuehrer" "200" \
  --data-urlencode "uid=parlwin_protokoll" \
  --data-urlencode "name=Protokoll E2E"

# Gültigkeit mit Puffer (gestern–morgen): eine reine "heute"-Gültigkeit wäre um
# Mitternacht nicht zuverlässig, weil das Host-Datum (date) und die Container-Zeit
# (UTC, mit der hasAktiveRolle vergleicht) im Zeitzonenversatz auseinanderliegen.
STV_VON="$(date -u -d 'yesterday' +%F 2>/dev/null || date -u +%F)"
STV_BIS="$(date -u -d 'tomorrow' +%F 2>/dev/null || date -u +%F)"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/protokollfuehrer-stellvertretung" "200" \
  --data-urlencode "uid=parlwin_mitglied" \
  --data-urlencode "name=Mitglied E2E" \
  --data-urlencode "gueltig_von=${STV_VON}" \
  --data-urlencode "gueltig_bis=${STV_BIS}"

api_expect_status POST "parlwin_protokoll" "$PROTOKOLL_TOKEN" "/geschaefte/${FIRST_G_ID}/beschluesse" "200" \
  --data-urlencode "code=${ERSTER_BESCHLUSS_CODE}" \
  --data-urlencode "text=Beschluss durch Protokollfuehrung"
assert_json '.autorUid == "parlwin_protokoll"' "Beschluss-Autor Protokollführer fehlt"

api_expect_status POST "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${FIRST_G_ID}/beschluesse" "200" \
  --data-urlencode "code=${ERSTER_BESCHLUSS_CODE}" \
  --data-urlencode "text=Beschluss durch Protokoll-Stellvertretung"
assert_json '.autorUid == "parlwin_mitglied"' "Beschluss-Autor Stellvertretung fehlt"

api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/kommissionsmitglied" "200" \
  --data-urlencode "uid=parlwin_mitglied" \
  --data-urlencode "name=Mitglied E2E" \
  --data-urlencode "gueltig_von=${STV_VON}" \
  --data-urlencode "gueltig_bis=${STV_BIS}"

# Rollen-Negativfälle (Backend hat KEIN UI dafür — die API ist hier der e2e-Layer).
# Fehlende uid → 400.
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/protokollfuehrer" "400" \
  --data-urlencode "uid="
assert_json '.fehler | contains("uid")' "Fehlende uid liefert nicht die erwartete 400-Meldung"
# Ungültige Gültigkeit (gueltig_bis vor gueltig_von) → 400.
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/protokollfuehrer-stellvertretung" "400" \
  --data-urlencode "uid=parlwin_protokoll" \
  --data-urlencode "name=Protokoll E2E" \
  --data-urlencode "gueltig_von=${STV_BIS}" \
  --data-urlencode "gueltig_bis=${STV_VON}"
assert_json '.fehler | contains("gueltig_bis")' "Ungültige Gültigkeit liefert nicht die erwartete 400-Meldung"
# Fehlende Gruppen-Admin-Berechtigung: Protokollführer darf keinen Fraktionspräsidenten setzen → 403.
api_expect_status POST "parlwin_protokoll" "$PROTOKOLL_TOKEN" "/settings/fraktionspraesident" "403" \
  --data-urlencode "uid=parlwin_protokoll" \
  --data-urlencode "name=Protokoll E2E"
assert_json '.fehler | contains("Gruppen-Admin")' "Fehlende Gruppen-Admin-Berechtigung liefert nicht die erwartete 403-Meldung"
}

# aufbau:rollen
ab_rollen() {
  # Dieselben Aufrufe wie in int:rechte-sitzungsmodus, ohne die Prüfungen:
  # Sie stellen die Rollen für den Stand s1 her, auf dem Playwright läuft.
  echo "[E2E] Rollen der Fraktion setzen"
api_expect_status POST "admin" "$ADMIN_TOKEN" "/settings/fraktionspraesident" "200" \
  --data-urlencode "uid=parlwin_praesidium" \
  --data-urlencode "name=Praesidium E2E"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/protokollfuehrer" "200" \
  --data-urlencode "uid=parlwin_protokoll" \
  --data-urlencode "name=Protokoll E2E"
# Gültigkeit mit Puffer (gestern–morgen): eine reine "heute"-Gültigkeit wäre um
# Mitternacht nicht zuverlässig, weil das Host-Datum (date) und die Container-Zeit
# (UTC, mit der hasAktiveRolle vergleicht) im Zeitzonenversatz auseinanderliegen.
STV_VON="$(date -u -d 'yesterday' +%F 2>/dev/null || date -u +%F)"
STV_BIS="$(date -u -d 'tomorrow' +%F 2>/dev/null || date -u +%F)"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/protokollfuehrer-stellvertretung" "200" \
  --data-urlencode "uid=parlwin_mitglied" \
  --data-urlencode "name=Mitglied E2E" \
  --data-urlencode "gueltig_von=${STV_VON}" \
  --data-urlencode "gueltig_bis=${STV_BIS}"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/kommissionsmitglied" "200" \
  --data-urlencode "uid=parlwin_mitglied" \
  --data-urlencode "name=Mitglied E2E" \
  --data-urlencode "gueltig_von=${STV_VON}" \
  --data-urlencode "gueltig_bis=${STV_BIS}"
}

# int:sitzung-traktandum
pr_sitzung_traktandum() {
echo "[E2E] Änderungen an Sitzung und Traktandum testen"
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/sitzungen/${FIRST_S_ID}" "200" \
  --data-urlencode "bemerkungen=E2E Sitzungskommentar $(date +%s)"
assert_json '.bemerkungen | startswith("E2E Sitzungskommentar")' "Sitzungs-Bemerkung nicht gespeichert"

TRAKT_S_ID="$(sql "SELECT sitzung_id FROM ${TABLE_PREFIX}pw_traktanden ORDER BY sitzung_id DESC LIMIT 1;")"
assert_non_empty "$TRAKT_S_ID" "Keine Traktanden in der DB gefunden"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/sitzungen/${TRAKT_S_ID}/traktanden" "200"
TRAKTANDEN_COUNT="$(jq 'length' <<<"$LAST_BODY")"
if (( TRAKTANDEN_COUNT <= 0 )); then
  fail "Sitzung ${TRAKT_S_ID} hat trotz DB-Eintrag keine Traktanden via API"
fi
FIRST_T_ID="$(jq -r '.[0].id' <<<"$LAST_BODY")"

api_expect_status PUT "admin" "$ADMIN_TOKEN" "/sitzungen/${TRAKT_S_ID}/traktanden/${FIRST_T_ID}" "200" \
  --data-urlencode "bemerkungen=E2E Traktandumskommentar $(date +%s)" \
  --data-urlencode "notizen=[{\"text\":\"E2E-Notiz\"}]"
assert_json '.bemerkungen | startswith("E2E Traktandumskommentar")' "Traktandums-Bemerkung nicht gespeichert"
assert_json '.notizen | contains("E2E-Notiz")' "Traktandums-Notiz nicht gespeichert"
}

# int:filter-beschluss
pr_filter_beschluss() {
echo "[E2E] Filter der Schnittstelle prüfen"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?letzter_beschluss=${ERSTER_BESCHLUSS_CODE}&show_erledigt=1&limit=5000" "200"
jq -e 'map(.id) | index('"${FIRST_G_ID}"') != null' <<<"$LAST_BODY" >/dev/null \
  || fail "Filter nach letztem Beschluss liefert Testgeschäft nicht"
}

# int:db-tabellen
pr_db_tabellen() {
echo "[E2E] DB-Tabellen prüfen"
GESCHAEFTE_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaefte WHERE geloescht=0;")"
SITZUNGEN_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_sitzungen WHERE geloescht=0;")"
MITGLIEDER_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_mitglieder WHERE geloescht=0;")"
AKTIONEN_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaeft_aktionen WHERE geschaeft_id=${FIRST_G_ID};")"
ZUST_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaeft_zustaendigkeiten WHERE geschaeft_id=${SECOND_G_ID};")"
EREIGNIS_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaeft_ereignisse;")"
ROLLEN_DB_COUNT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_fraktionsrollen;")"
GESCHAEFT_TITEL_TYP="$(sql "SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'nextcloud' AND TABLE_NAME = '${TABLE_PREFIX}pw_geschaefte' AND COLUMN_NAME = 'titel' LIMIT 1;")"
SITZUNG_TITEL_TYP="$(sql "SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'nextcloud' AND TABLE_NAME = '${TABLE_PREFIX}pw_sitzungen' AND COLUMN_NAME = 'titel' LIMIT 1;")"
TRAKT_TITEL_TYP="$(sql "SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'nextcloud' AND TABLE_NAME = '${TABLE_PREFIX}pw_traktanden' AND COLUMN_NAME = 'titel' LIMIT 1;")"
ENTWURF_TITEL_TYP="$(sql "SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'nextcloud' AND TABLE_NAME = '${TABLE_PREFIX}pw_vorstoss_entwuerfe' AND COLUMN_NAME = 'titel' LIMIT 1;")"
AKTION_TITEL_TYP="$(sql "SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'nextcloud' AND TABLE_NAME = '${TABLE_PREFIX}pw_geschaeft_aktionen' AND COLUMN_NAME = 'titel' LIMIT 1;")"

assert_int_ge "$GESCHAEFTE_DB_COUNT" 20 "DB: zu wenige Geschäfte"
assert_int_ge "$SITZUNGEN_DB_COUNT" 10 "DB: zu wenige Sitzungen"
assert_int_ge "$MITGLIEDER_DB_COUNT" 20 "DB: zu wenige Mitglieder"
assert_int_ge "$AKTIONEN_DB_COUNT" 4 "DB: zu wenige Aktionen im Testgeschäft"
assert_eq "$ZUST_DB_COUNT" "2" "DB: Zuständigkeiten-Anzahl falsch"
assert_int_ge "$EREIGNIS_DB_COUNT" 1 "DB: keine importierten Geschäftsereignisse"
assert_int_ge "$ROLLEN_DB_COUNT" 3 "DB: Fraktionsrollen wurden nicht gespeichert"
[[ "$GESCHAEFT_TITEL_TYP" =~ text$ ]] || fail "DB: pw_geschaefte.titel ist nicht als TEXT-Typ angelegt (${GESCHAEFT_TITEL_TYP})"
[[ "$SITZUNG_TITEL_TYP" =~ text$ ]] || fail "DB: pw_sitzungen.titel ist nicht als TEXT-Typ angelegt (${SITZUNG_TITEL_TYP})"
[[ "$TRAKT_TITEL_TYP" =~ text$ ]] || fail "DB: pw_traktanden.titel ist nicht als TEXT-Typ angelegt (${TRAKT_TITEL_TYP})"
[[ "$ENTWURF_TITEL_TYP" =~ text$ ]] || fail "DB: pw_vorstoss_entwuerfe.titel ist nicht als TEXT-Typ angelegt (${ENTWURF_TITEL_TYP})"
[[ "$AKTION_TITEL_TYP" =~ text$ ]] || fail "DB: pw_geschaeft_aktionen.titel ist nicht als TEXT-Typ angelegt (${AKTION_TITEL_TYP})"

TRAKT_BEM_DB="$(sql "SELECT bemerkungen FROM ${TABLE_PREFIX}pw_traktanden WHERE id=${FIRST_T_ID} LIMIT 1;")"
[[ "$TRAKT_BEM_DB" == E2E\ Traktandumskommentar* ]] || fail "DB: Traktandums-Bemerkung nicht persistiert"
}

# int:liste-gegen-db
pr_liste_gegen_db() {
echo "[E2E] Status-Verteilung der synchronisierten Geschäfte (Diagnose):"
sql "SELECT COALESCE(NULLIF(status,''),'(leer)') AS status, COUNT(*) AS anzahl FROM ${TABLE_PREFIX}pw_geschaefte WHERE geloescht=0 GROUP BY status;" || true
ALLE_DB="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaefte WHERE geloescht=0;")"
PENDENT_DB="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaefte WHERE geloescht=0 AND (status IS NULL OR (LOWER(status) NOT LIKE '%erledigt%' AND LOWER(status) NOT LIKE '%abgeschlossen%' AND LOWER(status) NOT LIKE '%aufgehoben%'));")"
echo "[E2E] DB: gesamt=${ALLE_DB} pendent=${PENDENT_DB}"

echo "[E2E] Prüfung 1/4: Geschäftsliste (inkl. erledigte) stimmt mit Datenbank überein"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?limit=5000&show_erledigt=1" "200"
ALLE_API="$(jq 'length' <<<"$LAST_BODY")"
assert_int_ge "$ALLE_API" 1 "API liefert keine Geschäfte trotz erfolgtem Sync"
assert_eq "$ALLE_API" "$ALLE_DB" "API-Gesamtliste weicht von der DB ab"

echo "[E2E] Prüfung 2/4: Standardfilter zeigt genau die pendenten Geschäfte"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?limit=5000" "200"
DEFAULT_API="$(jq 'length' <<<"$LAST_BODY")"
assert_eq "$DEFAULT_API" "$PENDENT_DB" "Standardansicht zeigt nicht exakt die pendenten Geschäfte (API=$DEFAULT_API DB-pendent=$PENDENT_DB)"
jq -e 'all(.[]; (.status==null) or ((.status|ascii_downcase|contains("erledigt")|not) and (.status|ascii_downcase|contains("abgeschlossen")|not) and (.status|ascii_downcase|contains("aufgehoben")|not)))' <<<"$LAST_BODY" >/dev/null \
  || fail "Standardansicht enthält erledigte/abgeschlossene/aufgehobene Geschäfte"

echo "[E2E] Prüfung 3/4: Pflichtfelder vorhanden und Detailabruf möglich"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?limit=5000&show_erledigt=1" "200"
jq -e 'all(.[]; .id and .titel and .status)' <<<"$LAST_BODY" >/dev/null || fail "Geschäfte fehlen erforderliche Felder"
FIRST_ID="$(jq -r '.[0].id' <<<"$LAST_BODY")"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte/${FIRST_ID}" "200"
jq -e '.id and .titel' <<<"$LAST_BODY" >/dev/null || fail "Geschäft-Detail fehlen Felder"
}

# int:notify-push
pr_notify_push() {
echo "[E2E] Client Push: Redis-Nachricht, Datenbank und Rückverbindung"
local ergebnis
if ! ergebnis="$(occ notify_push:self-test --no-ansi 2>&1)"; then
  printf '%s\n' "$ergebnis" >&2
  fail "Der tatsächliche Client-Push-Selbsttest ist fehlgeschlagen"
fi
printf '%s\n' "$ergebnis"
}

# int:einrichtungsuebersicht
pr_einrichtungsuebersicht() {
echo "[E2E] Einrichtungsübersicht von Nextcloud ohne Warnungen (F122)"
# Zuerst warten, bis der Container seinen Cron einmal getickt hat: Die
# Übersicht prüft, wann der Hintergrundauftrag zuletzt lief, und ohne einen
# einzigen Lauf meldet sie «Last background job execution ran 56 years ago»
# (Zeitpunkt 0). Der Watcher tickt alle PARLWIN_CRON_INTERVAL Sekunden (im Test
# 5). Vorher fiel das nicht auf, weil der Abgleich gegen die echte Webseite
# Minuten dauerte und der erste Tick längst vorbei war; mit der lokalen
# Gegenstelle ist der Abgleich in Sekunden fertig.
# `occ config:app:get` endet mit einem Fehler, solange der Schlüssel fehlt —
# und genau das ist der Zustand vor dem ersten Lauf. Ohne `|| true` beendet
# `set -e` den ganzen Lauf an dieser Stelle, ohne eine Zeile zu schreiben.
# Gewartet wird auf eine ZAHL: Fehlt der Schlüssel, endet `occ config:app:get`
# mit einem Fehler UND schreibt einen Satz nach stdout («not set or is
# empty»). Eine Prüfung auf «nicht leer» hält diesen Satz für den Zeitpunkt und
# wartet gar nicht; ohne `|| true` bricht `set -e` den Lauf stumm ab.
# Gelesen wird die Zahl am Ende der Ausgabe: `occ` stellt ihr einen Hinweis zu
# den PCNTL-Erweiterungen voran, und ein Zeitpunkt in Unix-Sekunden hat zehn
# Stellen. Ein `grep` auf die letzte lange Zahlenfolge nimmt genau sie.
# Gewartet wird fünf Minuten, nicht eine: Der Watcher tickt zwar alle fünf
# Sekunden (PARLWIN_CRON_INTERVAL im E2E-Compose), er erreicht seine Schleife
# aber erst nach Installation, Migrationsprüfung und Erstlauf. Unter Last
# dauert das länger als eine Minute — am 16.10.2026 scheiterte der Lauf hier
# mit «lastcron: leer», während derselbe Code zwei Stunden vorher grün war.
LETZTER_CRON=""
for _ in $(seq 1 300); do
  LETZTER_CRON="$(occ config:app:get core lastcron 2>/dev/null | grep -oE '[0-9]{10,}' | tail -n 1 || true)"
  if [[ "$LETZTER_CRON" =~ ^[0-9]+$ ]] && [[ "$LETZTER_CRON" -gt 0 ]]; then
    break
  fi
  sleep 1
done
{ [[ "$LETZTER_CRON" =~ ^[0-9]+$ ]] && [[ "$LETZTER_CRON" -gt 0 ]]; } \
  || fail "Der Hintergrundauftrag des Containers lief nicht ein einziges Mal (core lastcron: «${LETZTER_CRON:-leer}»)"
# Gemessen wird, was in «Administration → Übersicht» steht. Offen bleiben nur
# die Prüfungen, die ohne HTTPS und ohne echten Client nicht grün werden
# können: HSTS und die erzeugten URLs brauchen TLS, «Ihre entfernte Adresse
# konnte nicht bestimmt werden» entsteht auf der Kommandozeile mangels Client,
# die Datenbankversion folgt dem Image von MariaDB, und der Deploy-Daemon sowie
# der zweite Faktor sind bewusst nicht eingerichtet. Das Protokoll geht nach
# stderr, wo Docker es einsammelt; die Protokoll-App von Nextcloud liest nur
# aus einer Datei und meldet darum einen Hinweis.
# «DatabaseChecks» kommt von der App «serverinfo» und trägt Ratschläge zur
# Einstellung des Datenbankservers, übernommen aus phpMyAdmin. Gemessen am
# 25.09.2026 sind es vier: das ausgeschaltete Protokoll langsamer Abfragen, die
# hohe Schwelle dafür, die Grösse der InnoDB-Logdatei und eine gemeldete
# Replikation, die es auf einem einzelnen Server nicht gibt. Alle vier gehören
# dem Image von MariaDB, wie schon dessen Version.
SETUP_ERLAUBT='HttpsUrlGeneration|SecurityHeaders|BruteForceThrottler|ForwardedForHeaders|SupportedDatabase|DaemonCheck|TwoFactorConfiguration|LogErrors|DatabaseChecks|InternetConnectivity|RecordingBackend|SIPConfiguration'  # RecordingBackend und SIPConfiguration von Talk melden als Hinweis, dass kein Aufzeichnungs- und kein SIP-Dienst eingerichtet ist; der Stack betreibt beide bewusst nicht (gemessen im Lauf vom 2026-12-01, Schweregrad «info»). Die Prüfung der Internetverbindung ruft vier Webseiten ausserhalb auf und warnt, sobald keine antwortet: Ihr Ergebnis hängt am Netz des Rechners, der Stack liest seine Daten aus parlwin-quelle.
docker compose exec -T nextcloud-php-fpm php -r '
  $proc = proc_open(["/usr/bin/php", "/app/occ", "setupchecks", "--output=json", "--no-ansi"],
    [1 => ["pipe", "w"], 2 => ["file", "/dev/null", "w"]], $pipes);
  $roh = stream_get_contents($pipes[1]);
  fclose($pipes[1]);
  proc_close($proc);
  file_put_contents("/tmp/setupchecks.json", substr($roh, strpos($roh, "{")));
' >/dev/null
SETUP_JSON="$(docker compose exec -T nextcloud-php-fpm php -r 'echo file_get_contents("/tmp/setupchecks.json");')"
SETUP_OFFEN="$(jq -r --arg erlaubt "$SETUP_ERLAUBT" '
  to_entries[] | .key as $bereich | .value | to_entries[]
  | select(.value.severity != "success")
  | select((.key | test($erlaubt)) | not)
  | "\($bereich) · \(.value.name): \(.value.description // "")"' <<<"$SETUP_JSON")"
if [[ -n "${SETUP_OFFEN}" ]]; then
  echo "${SETUP_OFFEN}" >&2
  # Die Datenbankprüfung fasst mehrere Einzelprüfungen zu einem Satz zusammen
  # («4 database checks are failing»). Welche es sind, sagt erst der Nachlauf
  # der drei Ergänzungsbefehle; ohne ihn steht im Protokoll nur die Zahl.
  echo "[E2E] Diagnose: was die Datenbank noch braucht" >&2
  occ db:add-missing-indices --dry-run --no-ansi >&2 || true
  occ db:add-missing-primary-keys --dry-run --no-ansi >&2 || true
  occ db:add-missing-columns --dry-run --no-ansi >&2 || true
  occ db:convert-filecache-bigint --dry-run --no-ansi >&2 || true
  echo "[E2E] Diagnose: die Prüfungen im Wortlaut" >&2
  jq -r 'to_entries[] | .key as $bereich | .value | to_entries[]
    | select(.value.severity != "success")
    | "\($bereich) · \(.key) · \(.value.severity) · \(.value.name): \(.value.description // "")"' <<<"$SETUP_JSON" >&2
  fail "Die Einrichtungsübersicht meldet Punkte, die der Container beheben müsste"
fi

# Woher die Mitgliederansicht eine Fraktionsrolle nimmt: aus den Mitgliedern
# einer AKTIVEN Fraktion, die selbst als aktiv geführt sind und eine Funktion
# tragen (Mitgliederliste.vue, `fraktionsrolleNachExternId`). Fehlt die Rolle
# in der Ansicht, sagt diese Zeile, ob sie in den Daten fehlt. Die Abfrage
# steht NACH den Prüfungen des Sync-Status, weil sie `LAST_BODY` überschreibt.
echo "[E2E] Diagnose: Fraktionsrollen in den Daten"
api_request GET "admin" "$ADMIN_TOKEN" "/fraktionen" >/dev/null 2>&1 || true
jq -r '[.[] | select(.aktiv != false)] as $aktive
  | [$aktive[] | (.mitglieder // "[]") | fromjson? // [] | .[] | select(.aktiv != false)] as $mitglieder
  | "aktive Fraktionen: \($aktive | length)",
    "aktive Mitglieder darin: \($mitglieder | length)",
    "mit Präsidium: \([$mitglieder[] | select((.funktion // "") | test("räsiden"))] | length)",
    "Funktionen der aktiven: \([$mitglieder[] | .funktion // ""] | unique | join(" | "))",
    "Kennungen mit Präsidium: \([$mitglieder[] | select((.funktion // "") | test("räsiden")) | .externId] | unique | join(", "))"' \
  <<<"$LAST_BODY" 2>/dev/null || echo "(Fraktionen nicht lesbar)"
# Die Ansicht findet eine Rolle nur, wenn die Kennung des Mitglieds in BEIDEN
# Listen steht: in der Fraktion und in der Mitgliederliste.
FRAKTION_IDS="$(jq -r '[.[] | select(.aktiv != false) | (.mitglieder // "[]") | fromjson? // [] | .[] | select(.aktiv != false) | .externId] | unique | join(",")' <<<"$LAST_BODY" 2>/dev/null || true)"
api_request GET "admin" "$ADMIN_TOKEN" "/mitglieder" >/dev/null 2>&1 || true
jq -r --arg ids "$FRAKTION_IDS" '
  ($ids | split(",")) as $fraktion
  | [.[] | select(.aktiv != false) | .externId] as $liste
  | "aktive Mitglieder in der Mitgliederliste: \($liste | length)",
    "davon auch in einer Fraktion: \([$liste[] | select(. as $i | $fraktion | index($i))] | length)",
    "erste Kennungen der Liste: \($liste[0:5] | join(", "))"' \
  <<<"$LAST_BODY" 2>/dev/null || echo "(Mitglieder nicht lesbar)"
}

# int:amtliche-dokumente
pr_amtliche_dokumente() {
echo "[E2E] Amtliche Dokumente: verzeichnet, gelesen und durchsuchbar (F121)"
DOK_GESAMT="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaeft_dokumente;")"
[[ "${DOK_GESAMT:-0}" -gt 0 ]] || fail "Der Abgleich hat kein einziges amtliches Dokument verzeichnet"
# Der Abgleich liest je Lauf nur ein Kontingent; wie weit er dabei kam, hängt an
# der Grösse der Dokumente und darf den Test nicht bestimmen. Darum liest der
# Befehl hier gezielt nach, den auch ein Betreiber aufruft.
occ parlwin:dokumente-lesen --anzahl=5 --no-ansi
DOK_GELESEN="$(sql "SELECT COUNT(*) FROM ${TABLE_PREFIX}pw_geschaeft_dokumente WHERE markdown IS NOT NULL AND markdown <> '';")"
[[ "${DOK_GELESEN:-0}" -gt 0 ]] || fail "Kein einziges Dokument wurde gelesen (Markdown leer)"
local auswahl="FROM ${TABLE_PREFIX}pw_geschaeft_dokumente WHERE markdown IS NOT NULL AND markdown <> '' AND CHAR_LENGTH(volltext) > 200 ORDER BY id LIMIT 1"
DOK_GID="$(sql "SELECT geschaeft_id ${auswahl};")"
[[ "$DOK_GID" =~ ^[1-9][0-9]*$ ]] || fail "Kein gelesenes Dokument mit ausreichend langem Volltext vorhanden"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${DOK_GID}/amtliche-dokumente" "200"
jq -e 'length > 0 and (.[0].titel | length > 0)' <<<"$LAST_BODY" >/dev/null \
  || fail "Die amtlichen Dokumente des Geschäfts ${DOK_GID} fehlen oder tragen keinen Titel"
# Ein langer Buchstabenbegriff aus dem gespeicherten Text muss dessen Geschäft
# finden. Nur diese Abfrage verwendet --raw: Die Batchausgabe des Clients
# stellt echte Zeilenumbrüche und Tabulatoren sonst als Backslashfolgen dar.
DOK_TEXT="$(sql "SELECT LEFT(volltext, 2000) ${auswahl};" --raw)"
DOK_WORT="$(printf '%s' "${DOK_TEXT}" | grep -oE '(^|[[:space:]])[A-Za-zÄÖÜäöü]{8,}([[:space:]]|$)' | head -n 1 | tr -d '[:space:]' || true)"
[[ -n "${DOK_WORT}" ]] || fail "Kein geeigneter langer Suchbegriff im gespeicherten Dokumenttext vorhanden"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/dokumentsuche?begriff=$(printf '%s' "${DOK_WORT}" | jq -sRr @uri)" "200"
jq -e --argjson gid "$DOK_GID" 'index($gid) != null' <<<"$LAST_BODY" >/dev/null \
  || fail "Die Dokumentsuche findet das Ursprungsgeschäft ${DOK_GID} zu «${DOK_WORT}» nicht"
}

# int:dateien-suche
pr_dateien_suche() {
echo "[E2E] Dateien im Fraktionsordner: Text lesen und durchsuchen (F36)"
# Je eine Datei jeder lesbaren Art liegt im Ordner einer bestehenden Sitzung;
# jede trägt ein Wort, das nur in ihr steht. Das PDF ist ein amtliches
# Dokument der Testquelle.
DATEI_SITZUNG_ID="$(sql "SELECT id FROM ${TABLE_PREFIX}pw_sitzungen WHERE geloescht = 0 AND datum <> '' ORDER BY datum DESC, id DESC LIMIT 1;")"
[[ "$DATEI_SITZUNG_ID" =~ ^[1-9][0-9]*$ ]] || fail "Keine Sitzung für die Dateien vorhanden"
local datum pdf_url
datum="$(sql "SELECT datum FROM ${TABLE_PREFIX}pw_sitzungen WHERE id=${DATEI_SITZUNG_ID};")"
pdf_url="$(sql "SELECT url FROM ${TABLE_PREFIX}pw_geschaeft_dokumente WHERE volltext IS NOT NULL AND CHAR_LENGTH(volltext) > 200 ORDER BY id LIMIT 1;")"
[[ -n "$pdf_url" ]] || fail "Kein gelesenes amtliches Dokument als PDF-Vorlage vorhanden"
docker compose exec -T nextcloud-php-fpm php -r '
  define("OC_CONSOLE", true);
  require "/app/lib/base.php";
  [, $datum, $pdfUrl] = $argv;
  $ordner = \OCP\Server::get(\OCP\Files\IRootFolder::class)->getUserFolder("admin");
  $pfad = "Fraktion/10_Sitzungen/" . substr($datum, 0, 4);
  if (!$ordner->nodeExists($pfad)) { $ordner->newFolder($pfad); }
  $ziel = $ordner->get($pfad);
  $zip = function (array $eintraege): string {
    $datei = tempnam(sys_get_temp_dir(), "pwz");
    $z = new ZipArchive(); $z->open($datei, ZipArchive::OVERWRITE);
    foreach ($eintraege as $n => $i) { $z->addFromString($n, $i); }
    $z->close(); $inhalt = file_get_contents($datei); unlink($datei); return $inhalt;
  };
  $dateien = [
    "e2e-docx.docx" => $zip(["word/document.xml" => "<w:document xmlns:w=\"w\"><w:body><w:p><w:r><w:t>Dateiwortdocx im Antrag</w:t></w:r></w:p></w:body></w:document>"]),
    "e2e-odt.odt" => $zip(["mimetype" => "application/vnd.oasis.opendocument.text", "content.xml" => "<office:document-content><office:body><office:text><text:p>Dateiwortodt im Bericht</text:p></office:text></office:body></office:document-content>"]),
    "e2e-txt.txt" => "Dateiworttxt in der Notiz",
    "e2e-md.md" => "# Dateiwortmd\n\nVorbereitung",
    "e2e-pdf.pdf" => (string) file_get_contents($pdfUrl),
  ];
  foreach ($dateien as $name => $inhalt) {
    $voll = $datum . "-" . $name;
    if ($ziel->nodeExists($voll)) { $ziel->get($voll)->putContent($inhalt); } else { $ziel->newFile($voll, $inhalt); }
  }
  echo "Dateien abgelegt\n";
' -- "$datum" "$pdf_url" || fail "Die Dateien liessen sich nicht im Fraktionsordner ablegen"
# Messung: erster Lauf liest alle Dateien, der zweite keine, weil sich nichts geändert hat.
echo "[E2E] Messung erster Lauf: $(occ parlwin:dateien-lesen --anzahl=1000 --no-ansi)"
local zweiter
zweiter="$(occ parlwin:dateien-lesen --anzahl=1000 --no-ansi)"
echo "[E2E] Messung zweiter Lauf: ${zweiter}"
[[ "$zweiter" == *", 0 gelesen,"* ]] || fail "Der zweite Lauf hat unveränderte Dateien noch einmal gelesen: ${zweiter}"
local wort pdf_wort
for wort in Dateiwortdocx Dateiwortodt Dateiworttxt Dateiwortmd; do
  api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/sitzungen/suche?begriff=${wort}" "200"
  jq -e --argjson sid "$DATEI_SITZUNG_ID" '.sitzungIds | index($sid) != null' <<<"$LAST_BODY" >/dev/null \
    || fail "Die Suche findet die Sitzung ${DATEI_SITZUNG_ID} über «${wort}» im Text ihrer Datei nicht"
done
pdf_wort="$(sql "SELECT text FROM ${TABLE_PREFIX}pw_datei_texte WHERE pfad LIKE '%e2e-pdf.pdf';" --raw | grep -oE '[A-Za-zÄÖÜäöü]{10,}' | head -n 1 || true)"
[[ -n "$pdf_wort" ]] || fail "Der Text des PDF im Fraktionsordner fehlt"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/sitzungen/suche?begriff=${pdf_wort}" "200"
jq -e --argjson sid "$DATEI_SITZUNG_ID" '.sitzungIds | index($sid) != null' <<<"$LAST_BODY" >/dev/null \
  || fail "Die Suche findet die Sitzung ${DATEI_SITZUNG_ID} über «${pdf_wort}» im PDF des Fraktionsordners nicht"
# Eingegrenzt auf andere Sitzungen findet der Server dieselbe Datei nicht.
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/sitzungen/suche?begriff=Dateiwortdocx&sitzungen=999999999" "200"
jq -e '.sitzungIds == []' <<<"$LAST_BODY" >/dev/null || fail "Die Suche greift über die angegebenen Sitzungen hinaus"
}

# int:amtliche-dokumente-original
pr_amtliche_dokumente_original() {
echo "[E2E] Amtliche Dokumente: Original-PDF wird nachgeholt, ohne neu zu lesen (F121)"
# Ein gelesenes Dokument ohne Original, wie es vor 1.10.3 gespeichert wurde
# (NULL), bekommt seine Datei mit `parlwin:dokumente-lesen`. Die Datei ist
# dieselbe wie beim letzten Lesen, also wird sie nicht zerlegt.
local tabelle="${TABLE_PREFIX}pw_geschaeft_dokumente"
DOK_ORIGINAL_ID="$(sql "SELECT id FROM ${tabelle} WHERE markdown IS NOT NULL AND markdown <> '' AND original_hash IS NOT NULL AND original_hash NOT IN ('', 'fehlt') ORDER BY datum DESC, id DESC LIMIT 1;")"
[[ "$DOK_ORIGINAL_ID" =~ ^[1-9][0-9]*$ ]] || fail "Kein gelesenes Dokument trägt ein Original-PDF"
local hash_vorher gelesen_vorher gid_original durchgang
hash_vorher="$(sql "SELECT original_hash FROM ${tabelle} WHERE id=${DOK_ORIGINAL_ID};")"
gelesen_vorher="$(sql "SELECT gelesen_am FROM ${tabelle} WHERE id=${DOK_ORIGINAL_ID};")"
gid_original="$(sql "SELECT geschaeft_id FROM ${tabelle} WHERE id=${DOK_ORIGINAL_ID};")"
sql "UPDATE ${tabelle} SET original_hash = NULL WHERE id=${DOK_ORIGINAL_ID};"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${gid_original}/amtliche-dokumente/${DOK_ORIGINAL_ID}/original" "404"
# Vor ihm stehen höchstens die ungelesenen, neueren Dokumente; jeder Durchgang
# liest fünf. Die Grenze von 40 Durchgängen deckt 200 davon.
for durchgang in $(seq 1 40); do
  occ parlwin:dokumente-lesen --anzahl=5 --no-ansi >/dev/null
  [[ "$(sql "SELECT COALESCE(original_hash, '') FROM ${tabelle} WHERE id=${DOK_ORIGINAL_ID};")" == "" ]] || break
done
assert_eq "$(sql "SELECT COALESCE(original_hash, '') FROM ${tabelle} WHERE id=${DOK_ORIGINAL_ID};")" "$hash_vorher" "Das Dokument ohne Original hat seine Datei mit parlwin:dokumente-lesen nicht bekommen"
assert_eq "$(sql "SELECT gelesen_am FROM ${tabelle} WHERE id=${DOK_ORIGINAL_ID};")" "$gelesen_vorher" "Das Dokument ohne Original wurde noch einmal zerlegt"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte/${gid_original}/amtliche-dokumente/${DOK_ORIGINAL_ID}/original" "200"
}

# int:gleiche-liste
pr_gleiche_liste() {
echo "[E2E] Prüfung 4/4: Alle Mitglieder sehen dieselbe Geschäftsliste"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/geschaefte?limit=200" "200"
ADMIN_COUNT="$(jq 'length' <<<"$LAST_BODY")"
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/geschaefte?limit=200" "200"
PRAESIDENT_COUNT="$(jq 'length' <<<"$LAST_BODY")"
api_expect_status GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte?limit=200" "200"
MITGLIED_COUNT="$(jq 'length' <<<"$LAST_BODY")"

if [[ "$ADMIN_COUNT" != "$PRAESIDENT_COUNT" ]] || [[ "$ADMIN_COUNT" != "$MITGLIED_COUNT" ]]; then
  fail "Mitglieder sehen unterschiedliche Anzahl Geschäfte (admin=$ADMIN_COUNT praesident=$PRAESIDENT_COUNT mitglied=$MITGLIED_COUNT)"
fi
}

# int:fraktionsraum
pr_fraktionsraum() {
echo "[E2E] Fraktionsraum einrichten (Gruppe + geteilter Ordner + Kalender)"
FRAKTION_GRUPPE="parlwin-fraktion"
occ group:add "$FRAKTION_GRUPPE" >/dev/null 2>&1 || true
occ group:adduser "$FRAKTION_GRUPPE" parlwin_praesidium >/dev/null 2>&1 || true
occ group:adduser "$FRAKTION_GRUPPE" parlwin_protokoll >/dev/null 2>&1 || true
occ group:adduser "$FRAKTION_GRUPPE" parlwin_mitglied >/dev/null 2>&1 || true
# --- Migrations-Ausgangslage: ein MITGLIED hat bereits einen eigenen "Fraktion"-
# Ordner mit der Gruppe geteilt (mit Daten), BEVOR der offizielle Admin-Ordner
# existiert. Beim Einrichten muss der Service diesen sauber übernehmen:
#   a (praesidium) ist Besitzer und teilt; b (protokoll) und c (mitglied) arbeiten mit.
DAV="/remote.php/dav/files"
MIG_A="parlwin_praesidium"; MIG_B="parlwin_protokoll"; MIG_C="parlwin_mitglied"
MIG_GESCH="20_Gesch%C3%A4fte" # 20_Geschäfte URL-kodiert

echo "[E2E] Vorbereitung der Migration: a legt einen eigenen Fraktion-Ordner an und teilt ihn mit der Gruppe"
http_status_as MKCOL "$MIG_A" "$PRAESIDIUM_TOKEN" "$DAV/$MIG_A/Fraktion" >/dev/null
http_status_as MKCOL "$MIG_A" "$PRAESIDIUM_TOKEN" "$DAV/$MIG_A/Fraktion/$MIG_GESCH" >/dev/null
S=$(http_status_as PUT "$MIG_A" "$PRAESIDIUM_TOKEN" "$DAV/$MIG_A/Fraktion/$MIG_GESCH/a.txt" "Datei von a")
[[ "$S" =~ ^2 ]] || fail "a konnte erste Datei nicht anlegen (HTTP $S)"
S=$(http_status_as POST "$MIG_A" "$PRAESIDIUM_TOKEN" "/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json" \
  "path=/Fraktion&shareType=1&shareWith=$FRAKTION_GRUPPE&permissions=31" "application/x-www-form-urlencoded")
[[ "$S" == "200" ]] || fail "a konnte Fraktion nicht mit der Gruppe teilen (HTTP $S)"

echo "[E2E] Vorbereitung der Migration: b ergänzt eine zweite Datei und einen Ordner Test ausserhalb der Struktur"
S=$(http_status_as PUT "$MIG_B" "$PROTOKOLL_TOKEN" "$DAV/$MIG_B/Fraktion/$MIG_GESCH/b.txt" "Datei von b")
[[ "$S" =~ ^2 ]] || fail "b konnte zweite Datei nicht anlegen (HTTP $S)"
http_status_as MKCOL "$MIG_B" "$PROTOKOLL_TOKEN" "$DAV/$MIG_B/Fraktion/Test" >/dev/null
S=$(http_status_as PUT "$MIG_B" "$PROTOKOLL_TOKEN" "$DAV/$MIG_B/Fraktion/Test/test.txt" "Testdatei von b")
[[ "$S" =~ ^2 ]] || fail "b konnte Test-Datei nicht anlegen (HTTP $S)"

echo "[E2E] Vorbereitung der Migration: c liest die Datei in Fraktion/Test (geteilter Zugriff)"
S=$(http_status_as GET "$MIG_C" "$MITGLIED_TOKEN" "$DAV/$MIG_C/Fraktion/Test/test.txt")
[[ "$S" == "200" ]] || fail "c kann Datei in Fraktion/Test nicht lesen (HTTP $S)"

# Reproduktion des Bugs «Fraktionsordner fehlt beim Mitglied»: Dieses Mitglied
# akzeptiert eingehende Freigaben NICHT automatisch (default_accept=no) – erst JETZT
# setzen, nachdem c den geteilten Ordner gelesen hat. Der Auto-Accept-Listener von
# Nextcloud lässt den offiziellen Gruppen-Share damit auf STATUS_PENDING; in diesem
# Zustand mountet Nextcloud den Ordner nicht. Der Fraktionsraum-Service muss den
# Share bei jedem Lauf für ALLE Mitglieder explizit akzeptieren.
occ user:setting parlwin_mitglied files_sharing default_accept no >/dev/null 2>&1 || true

# Gruppe über die Settings-API setzen (läuft in PHP-FPM, gleicher APCu-Cache wie
# der Fraktionsraum-Endpoint). occ config:app:set würde nur den CLI-Cache treffen,
# FPM sähe den Wert nicht. Das Speichern triggert sicherstellen() bereits selbst.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/settings" "200" \
  --data-urlencode "nextcloud_gruppe=$FRAKTION_GRUPPE"
api_expect_status POST "admin" "$ADMIN_TOKEN" "/sitzungstypen/fraktionsraum-sicherstellen" "200"
echo "[E2E] Fraktionsraum-Bericht: ${LAST_BODY}"
assert_json '.erfolg == true' "Fraktionsraum konnte nicht eingerichtet werden"
}

# int:sitzungstyp-anlegen
pr_sitzungstyp_anlegen() {
# Sitzungstyp anlegen mit nur dem Namen (nagelt den 500-Fix fest — die Spalte
# kommissionen fehlte in frischen Installationen und die Entity warf beim Laden
# «Cannot assign null to property Sitzungstyp::$kommissionen»). Der Endpoint muss
# 201 liefern und kommissionen als leere Liste zurückgeben.
api_expect_status POST "admin" "$ADMIN_TOKEN" "/sitzungstypen" "201" \
  --data-urlencode "name=E2E-Sitzungstyp $(date +%s)"
assert_json '.id > 0' "Sitzungstyp-Anlage liefert keine ID"
assert_json '.name | startswith("E2E-Sitzungstyp")' "Sitzungstyp-Anlage liefert den Namen nicht zurück"
assert_json '.kommissionen | type == "array"' "Sitzungstyp liefert kommissionen nicht als Liste"
SITZUNGSTYP_ID="$(jq -r '.id' <<<"$LAST_BODY")"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/sitzungstypen/${SITZUNGSTYP_ID}" "200"
assert_json '.kommissionen | type == "array"' "Sitzungstyp-Detail liefert kommissionen nicht als Liste"
}

# int:fraktionsraum-migration
pr_fraktionsraum_migration() {
echo "[E2E] Migrations-Erwartungen prüfen (Übernahme des Mitglied-Ordners in den offiziellen)"
# 1. a hat den offiziellen Fraktion-Ordner UND die Sicherung Fraktion.bak.
S=$(http_status_as PROPFIND "$MIG_A" "$PRAESIDIUM_TOKEN" "$DAV/$MIG_A/Fraktion" "" "application/xml" "Depth: 0")
[[ "$S" == "207" ]] || fail "a sieht den offiziellen Fraktion-Ordner nicht (HTTP $S)"
S=$(http_status_as PROPFIND "$MIG_A" "$PRAESIDIUM_TOKEN" "$DAV/$MIG_A/Fraktion.bak" "" "application/xml" "Depth: 0")
[[ "$S" == "207" ]] || fail "a hat keine Sicherung Fraktion.bak (HTTP $S)"
# 2. b und c haben NUR den neuen Fraktion-Ordner, kein Fraktion.bak.
for ut in "$MIG_B:$PROTOKOLL_TOKEN" "$MIG_C:$MITGLIED_TOKEN"; do
  u="${ut%%:*}"; t="${ut##*:}"
  S=$(http_status_as PROPFIND "$u" "$t" "$DAV/$u/Fraktion" "" "application/xml" "Depth: 0")
  [[ "$S" == "207" ]] || fail "$u sieht den offiziellen Fraktion-Ordner nicht (HTTP $S)"
  S=$(http_status_as PROPFIND "$u" "$t" "$DAV/$u/Fraktion.bak" "" "application/xml" "Depth: 0")
  [[ "$S" == "404" ]] || fail "$u sieht fälschlich Fraktion.bak (HTTP $S, erwartet 404)"
done
# 3. Ordner Test und alle drei zuvor erzeugten Dateien sind im offiziellen Ordner
#    für a, b und c lesbar.
for ut in "$MIG_A:$PRAESIDIUM_TOKEN" "$MIG_B:$PROTOKOLL_TOKEN" "$MIG_C:$MITGLIED_TOKEN"; do
  u="${ut%%:*}"; t="${ut##*:}"
  for f in "$MIG_GESCH/a.txt" "$MIG_GESCH/b.txt" "Test/test.txt"; do
    S=$(http_status_as GET "$u" "$t" "$DAV/$u/Fraktion/$f")
    [[ "$S" == "200" ]] || fail "$u kann Fraktion/$f nicht lesen (HTTP $S)"
  done
done
# 4. Die Sicherung Fraktion.bak bei a enthält weiterhin die drei alten Dateien.
for f in "$MIG_GESCH/a.txt" "$MIG_GESCH/b.txt" "Test/test.txt"; do
  S=$(http_status_as GET "$MIG_A" "$PRAESIDIUM_TOKEN" "$DAV/$MIG_A/Fraktion.bak/$f")
  [[ "$S" == "200" ]] || fail "Fraktion.bak/$f fehlt bei a (HTTP $S)"
done
echo "[E2E] Migrations-Erwartungen erfüllt"

echo "[E2E] Diagnose: Ordner-Share + Kalender + Kalender-Shares"
sql "SELECT id,share_type,share_with,item_type,file_target FROM ${TABLE_PREFIX}share WHERE share_type=1;" || true
sql "SELECT id,principaluri,uri,displayname FROM ${TABLE_PREFIX}calendars WHERE uri LIKE '%parlwin%';" || true
sql "SELECT id,principaluri,type,access,resourceid FROM ${TABLE_PREFIX}dav_shares;" || true
echo "[E2E] Diagnose: parlwin-Logzeilen (Sharing-Fehler):"
docker compose exec -T nextcloud-php-fpm php -r '
$cands=["/app/data/nextcloud.log","/var/www/html/data/nextcloud.log","/data/nextcloud.log"];
foreach($cands as $c){ if(is_file($c)){ echo "Log: $c\n"; foreach(array_slice(file($c),-300) as $l){ if(stripos($l,"parlwin")!==false){ echo mb_substr(trim($l),0,700),"\n"; } } } }
' || true
echo "[E2E] Diagnose: parlwin-Meldungen aus Container-Logs:"
docker compose logs --tail=800 nextcloud-php-fpm 2>&1 | grep -iE 'parlwin|sharing fehlgeschlagen|not allowed to share|share' | tail -40 || true
}

# aufbau:firstrun
ab_firstrun() {
echo "[E2E] Assistent beim ersten Start abschalten (sein Dialog würde die Klicks im Browser blockieren)"
occ app:disable firstrunwizard >/dev/null 2>&1 || true
}

# aufbau:modus-aus
ab_modus_aus() {
echo "[E2E] Fraktionssitzungsmodus zurücksetzen (sonst Beschluss für Nicht-Protokollführer gesperrt)"
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/settings/fraktionssitzung" "200" \
  --data-urlencode "aktiv=0"
}

# int:testdaten
pr_testdaten() {
# Reproduktion des Bugs «Keine Geschäfte gefunden»: ein pendentes Geschäft mit
# NULL in quelle_aktualisiert_am. Beim Mapping einer NULL-Spalte auf die als
# string typisierte Entity-Property bricht sonst die GESAMTE Liste mit HTTP 500 ab.
# Die synchronisierten E2E-Daten sind sonst alle erledigt, daher zusätzlich auf
# Pendent setzen, damit das Geschäft in der Standardansicht erscheinen muss.
echo "[E2E] Reproduktion: pendentes Geschäft mit NULL-Quelldatum erzeugen"
sql "UPDATE ${TABLE_PREFIX}pw_geschaefte SET status='Pendent', quelle_aktualisiert_am=NULL WHERE id=(SELECT id FROM (SELECT id FROM ${TABLE_PREFIX}pw_geschaefte WHERE geloescht=0 ORDER BY datum DESC LIMIT 1) AS x);"

# Deterministische Testdaten für die Browser-e2e-Randfälle, damit jede Assertion
# IMMER läuft (keine datenbedingten Skips): ein inaktives (mit Nextcloud
# verknüpftes) Mitglied, ein aktives Mitglied ohne Fraktion/Partei, eine inaktive
# Kommission, eine aktive Kommission mit gemischt aktiv/inaktiven Mitgliedern, und
# ein bestehendes Geschäft zusätzlich als Traktandum einer zweiten Sitzung.
echo "[E2E] Feste Testdaten für die Randfälle im Browser anlegen"
sql "INSERT INTO ${TABLE_PREFIX}pw_mitglieder (extern_id,name,vorname,partei,fraktion,email,nextcloud_uid,aktiv,geloescht,erstellt_am,aktualisiert_am) VALUES ('e2e-ex-1','Ehemalig','Erika','E2E-Partei','E2E-Fraktion','erika.ehemalig@example.org','e2e-exuser',0,0,'2026-07-20 00:00:00','2026-07-20 00:00:00');"
sql "INSERT INTO ${TABLE_PREFIX}pw_mitglieder (extern_id,name,vorname,partei,fraktion,email,aktiv,geloescht,erstellt_am,aktualisiert_am) VALUES ('e2e-nofrak','Ohnefraktion','Nora','','','nora.ohnefraktion@example.org',1,0,'2026-07-20 00:00:00','2026-07-20 00:00:00');"
# Präsidium als synchronisiertes Mitglied → beim Anlegen eines Vorstosses ist der
# angemeldete Nutzer als Zuständigkeit vorbelegt (Standard-Zuständigkeit).
sql "INSERT INTO ${TABLE_PREFIX}pw_mitglieder (extern_id,name,vorname,partei,fraktion,email,nextcloud_uid,aktiv,geloescht,erstellt_am,aktualisiert_am) VALUES ('e2e-praesidium-mit','Präsidium','Paula','E2E-Partei','E2E-Fraktion','paula.praesidium@example.org','parlwin_praesidium',1,0,'2026-07-20 00:00:00','2026-07-20 00:00:00');"
sql "INSERT INTO ${TABLE_PREFIX}pw_kommissionen (extern_id,name,beschreibung,mitglieder,aktiv,geloescht,erstellt_am,aktualisiert_am) VALUES ('e2e-inaktiv-komm','E2E Inaktive Kommission','Von E2E angelegt','[]',0,0,'2026-07-20 00:00:00','2026-07-20 00:00:00');"
sql "INSERT INTO ${TABLE_PREFIX}pw_kommissionen (extern_id,name,beschreibung,mitglieder,aktiv,geloescht,erstellt_am,aktualisiert_am) VALUES ('e2e-gemischt-komm','E2E Gemischte Kommission','Von E2E angelegt','[{\"externId\":\"e2e-ex-1\",\"funktion\":\"Mitglied\"},{\"externId\":\"e2e-nofrak\",\"funktion\":\"Mitglied\"}]',1,0,'2026-07-20 00:00:00','2026-07-20 00:00:00');"
# Ein pendentes Geschäft, das der «E2E Gemischte Kommission» zugeordnet ist
# (der Status enthält die Kommissions-Tokens «E2E Gemischte») → die Kommission
# zeigt ein pendentes Geschäft, der Browser-Test läuft ohne Skip. Der Status wird
# per SQL erzwungen, da das Anlegen eigener Geschäfte einen festen Status setzt.
# Ein EIGENES Geschäft (extern_id leer) auf den Kommissions-Pendent-Status setzen,
# damit die «E2E Gemischte Kommission» ein pendentes Geschäft zeigt. Bewusst KEIN
# synchronisiertes Geschäft: die Synchronisation (u.a. der Admin-Sync-Browsertest)
# überschreibt deren Status wieder mit dem echten Parlamentsstatus; ein eigenes
# Geschäft wird von der Synchronisation nicht angefasst. Datum weit in der
# Vergangenheit, damit es keine «erstes Geschäft»-Auswahl anderer Tests verschiebt.
# Als Fraktionsmitglied (parlwin_praesidium) anlegen — genau der Nutzer, der den
# Kommissionen-Browser-Test ausführt; ein von admin angelegtes eigenes Geschäft
# könnte für Fraktionsmitglieder anders sichtbar sein.
api_expect_status POST "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/geschaefte" "201" \
  --data-urlencode "titel=E2E Kommissionsgeschäft $(date +%s)"
E2E_KOMM_GID="$(jq -r '.id' <<<"$LAST_BODY")"
if [ -n "$E2E_KOMM_GID" ] && [ "$E2E_KOMM_GID" != "null" ]; then
  sql "UPDATE ${TABLE_PREFIX}pw_geschaefte SET status='Bei Kommission E2E Gemischte pendent' WHERE id=${E2E_KOMM_GID};"
fi
# Absicherung im GLEICHEN Nutzerkontext wie der Browser-Test (parlwin_praesidium):
# Seed-Kommission und das zugeordnete Geschäft müssen so geladen werden, sonst
# kann der Kommissionen-Browser-Test sie nie finden.
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/kommissionen" "200"
assert_json 'any(.[]; .name == "E2E Gemischte Kommission")' "Seed-Kommission «E2E Gemischte Kommission» fehlt in /kommissionen (praesidium-Sicht)"
api_expect_status GET "parlwin_praesidium" "$PRAESIDIUM_TOKEN" "/geschaefte?show_erledigt=1&limit=5000" "200"
assert_json 'any(.[]; (.status // "") | test("Gemischte"))' "Kein geladenes Geschäft mit Kommissions-Status «…Gemischte…» (praesidium-Sicht)"
E2E_FOLGE_GID="$(sql "SELECT geschaeft_id FROM ${TABLE_PREFIX}pw_traktanden WHERE geschaeft_id>0 AND geloescht=0 ORDER BY geschaeft_id LIMIT 1;")"
if [ -n "$E2E_FOLGE_GID" ]; then
  E2E_FOLGE_SIT_A="$(sql "SELECT sitzung_id FROM ${TABLE_PREFIX}pw_traktanden WHERE geschaeft_id='${E2E_FOLGE_GID}' AND geloescht=0 LIMIT 1;")"
  E2E_FOLGE_SIT_B="$(sql "SELECT id FROM ${TABLE_PREFIX}pw_sitzungen WHERE geloescht=0 AND id<>'${E2E_FOLGE_SIT_A}' ORDER BY id DESC LIMIT 1;")"
  if [ -n "$E2E_FOLGE_SIT_B" ]; then
    sql "INSERT INTO ${TABLE_PREFIX}pw_traktanden (sitzung_id,geschaeft_id,nummer,titel,beschreibung,geloescht,notizen,erstellt_am,aktualisiert_am) VALUES ('${E2E_FOLGE_SIT_B}','${E2E_FOLGE_GID}',99,'E2E Folgetraktandum','',0,'[]','2026-07-20 00:00:00','2026-07-20 00:00:00');"
    echo "[E2E] Geschäft ${E2E_FOLGE_GID} zusätzlich als Traktandum von Sitzung ${E2E_FOLGE_SIT_B} verknüpft (Sitzungsnotiz-Folge)"
  fi
fi
}

# int:votum
pr_votum() {
# Positiver Votum-Pfad (Backend-Feature ohne UI): eine Person wird für ein eigens
# angelegtes Geschäft zuständig gemacht (Mitglied mit nextcloud_uid=parlwin_protokoll),
# dann darf sie das Votum bearbeiten, als PDF abrufen und archivieren.
sql "INSERT INTO ${TABLE_PREFIX}pw_mitglieder (extern_id,name,vorname,partei,fraktion,email,nextcloud_uid,aktiv,geloescht,erstellt_am,aktualisiert_am) VALUES ('e2e-votum-mit','Votum','Vera','E2E-Partei','E2E-Fraktion','vera.votum@example.org','parlwin_protokoll',1,0,'2026-07-20 00:00:00','2026-07-20 00:00:00');"
api_expect_status POST "admin" "$ADMIN_TOKEN" "/geschaefte" "201" \
  --data-urlencode "titel=E2E Votum-Geschäft $(date +%s)"
VOTUM_G_ID="$(jq -r '.id' <<<"$LAST_BODY")"
api_expect_status PUT "admin" "$ADMIN_TOKEN" "/geschaefte/${VOTUM_G_ID}" "200" \
  --data-urlencode "zustaendigkeiten[0][mitgliedExternId]=e2e-votum-mit" \
  --data-urlencode "zustaendigkeiten[0][personName]=Votum Vera" \
  --data-urlencode "haupt_person_key=mitglied:e2e-votum-mit"
# Der Wortlaut wird bewusst mit ausführbaren Bestandteilen gespeichert: die
# Druckansicht muss die Formatierung erhalten, aber jedes ausführbare Element
# verlieren. Wer ein Votum erfassen darf, darf damit keinen Code in den Browser
# einer anderen Person bringen.
api_expect_status PUT "parlwin_protokoll" "$PROTOKOLL_TOKEN" "/geschaefte/${VOTUM_G_ID}/votum" "200" \
  --data-urlencode 'text=<p>E2E Votum im Rat</p><img/onerror="alert(1)" src=x><a href="javascript:alert(2)">Klick</a>'
assert_json '.aktionTyp == "votum"' "Votum-Bearbeitung (zuständig) wurde nicht gespeichert"
api_expect_status GET "parlwin_protokoll" "$PROTOKOLL_TOKEN" "/geschaefte/${VOTUM_G_ID}/votum/pdf" "200"
assert_body_contains "E2E Votum im Rat" "Der Wortlaut fehlt in der Druckansicht des Votums"
assert_body_contains "<p>E2E Votum im Rat</p>" "Die Formatierung des Wortlauts ging in der Druckansicht verloren"
assert_body_not_contains "onerror" "Die Druckansicht des Votums gibt einen Ereignis-Handler aus"
assert_body_not_contains "javascript:" "Die Druckansicht des Votums gibt einen ausführbaren Verweis aus"
api_expect_status POST "parlwin_protokoll" "$PROTOKOLL_TOKEN" "/geschaefte/${VOTUM_G_ID}/votum/archivieren" "200"
assert_json '.aktionTyp == "votum"' "Votum-Archivierung (zuständig) liefert keine Votum-Aktion"
# Das eigens angelegte Votum-Geschäft wieder entfernen: als neuestes eigenes
# Geschäft würde es sonst die «erstes Geschäft»-Auswahl der Browser-Tests
# (u.a. den Echtzeit-Test) verschieben.
sql "UPDATE ${TABLE_PREFIX}pw_geschaefte SET geloescht=1 WHERE id=${VOTUM_G_ID};"
}

# int:playwright
pr_playwright() {
echo "[E2E] Browser-Test mit drei gleichzeitigen Benutzern (Playwright)"
export PW_U1="parlwin_praesidium" PW_P1="PwtP4ss!Praesidium"
export PW_U2="parlwin_protokoll"  PW_P2="PwtP4ss!Protokoll"
export PW_U3="parlwin_mitglied"   PW_P3="PwtP4ss!Mitglied"
export PW_ADMIN_PASS="${NEXTCLOUD_ADMIN_PASSWORD}"
# WICHTIG: Auf den Exit-Code von `docker compose run` allein ist KEIN Verlass —
# er kam in der Praxis als 0 zurück, obwohl Playwright-Tests fehlschlugen (der
# Exit-Code des Containers ging verloren). Ein maskierter Testfehler ist
# gravierend, weil rote Tests dann unbemerkt als grün durchgehen. Daher wird der
# Lauf doppelt abgesichert: Exit-Code UND verbindliche Auswertung des
# JUnit-Reports (Anzahl tests/failures/errors).
#
# Der Testcontainer bekommt KEIN Host-Verzeichnis gemountet (die Tests stecken im
# Image). Der Report wird deshalb nach dem Lauf aus dem Container kopiert: der
# Container läuft ohne `--rm` unter festem Namen, `docker cp` holt den Report, dann
# wird der Container entfernt.
#
# Der Report liegt im frischen, pro Lauf erzeugten TEMP_DIR — NICHT in der
# Arbeitskopie: dort kann kein Alt-Report den aktuellen Lauf vortäuschen, und
# keine Altlast (z.B. ein root-owned tests/e2e/.junit früherer Läufe vor der
# docker-cp-Umstellung) kann den Lauf vor dem ersten Browser-Test abbrechen.
# Was der Verknüpfen-Dialog zu bieten hat: Er lädt `/geschaefte?limit=500` ohne
# `show_erledigt`, bekommt also die pendenten. Steht hier 0, fehlt dem Dialog
# die Grundlage, und sein Browsertest meldet «keine Geschäfte zur Verknüpfung
# angeboten» — das sieht in der Anzeige gleich aus wie ein kaputter Dialog.
api_request GET "parlwin_mitglied" "$MITGLIED_TOKEN" "/geschaefte?limit=500" >/dev/null 2>&1 || true
echo "[E2E] Diagnose: pendente Geschäfte für den Verknüpfen-Dialog: $(jq -r 'length' <<<"$LAST_BODY" 2>/dev/null || echo '?')"

PW_REPORT="${TEMP_DIR}/e2e-junit/e2e.xml"
PW_CONTAINER="${COMPOSE_PROJECT_NAME}-playwright"
mkdir -p "$(dirname "$PW_REPORT")"
# Reste eines abgebrochenen Laufs entfernen, sonst kollidiert der feste Name.
docker rm -f "$PW_CONTAINER" >/dev/null 2>&1 || true
PW_EXIT=0
# --build: Das Playwright-Image enthält die Testdateien per COPY — ohne Build
# liefe der Test still mit dem Stand des letzten Builds statt dem aktuellen.
docker compose run --build --name "$PW_CONTAINER" playwright || PW_EXIT=$?
# Report IMMER holen — auch nach rotem Lauf, denn er benennt die fehlgeschlagenen
# Tests. Erst danach auswerten und den Container abräumen.
docker cp "${PW_CONTAINER}:/work/.junit/e2e.xml" "$PW_REPORT" >/dev/null 2>&1 || true
docker cp "${PW_CONTAINER}:/work/test-results" "${ROOT_DIR}/tests/e2e/" >/dev/null 2>&1 || true
docker rm -f "$PW_CONTAINER" >/dev/null 2>&1 || true
[ -f "$PW_REPORT" ] || fail "Playwright-JUnit-Report fehlt ($PW_REPORT) — Testlauf nicht verifizierbar"
# Der Aufrufer (tests/run-all.sh) braucht den Report DIESES Laufs für die
# Gesamt-Zusammenfassung. Er wird direkt dorthin gelegt, wo der Aufrufer ihn
# erwartet — und nie im Repo abgelegt: eine dort liegende Altlast würde sonst als
# Ergebnis des aktuellen Laufs gezählt. Vor der Exit-Code-Prüfung, damit auch ein
# roter Lauf mit seinen fehlgeschlagenen Tests in der Zusammenfassung erscheint.
if [ -n "${PW_JUNIT_OUT:-}" ]; then
  mkdir -p "$(dirname "$PW_JUNIT_OUT")"
  cp "$PW_REPORT" "$PW_JUNIT_OUT"
fi
[ "$PW_EXIT" -eq 0 ] || fail "Multi-User-Browser-E2E (Playwright) fehlgeschlagen (Exit-Code $PW_EXIT)"
if grep -qE 'failures="[1-9][0-9]*"|errors="[1-9][0-9]*"' "$PW_REPORT"; then
  fail "Multi-User-Browser-E2E (Playwright): fehlgeschlagene Tests laut JUnit-Report ($PW_REPORT)"
fi
grep -qE 'tests="[1-9][0-9]*"' "$PW_REPORT" || fail "Playwright-JUnit-Report meldet 0 Tests ($PW_REPORT) — Lauf ungültig"
}

# int:cron
pr_cron() {
# --- Cron-/Background-Job-Test -------------------------------------------------
# Prüft den ECHTEN automatischen Mechanismus, der in Produktion fehlte: der
# parlwin-Watcher tickt selbst den Nextcloud-Cron (PARLWIN_CRON_INTERVAL, im Test
# 5s). Es wird NICHT manuell getriggert. Ablauf: sicherstellen dass kein Sync
# läuft, den SyncJob fällig machen, dann abwarten, bis der automatische Cron-Tick
# einen Sync mit Quelle "background-job" startet. Bewusst zuletzt, damit ein
# ausgelöster Sync die übrigen Prüfungen nicht beeinflusst.
# F34: Ein Dokument im Ordner «Fraktion/40_Vorstösse/10_Eigene» wird beim
# nächsten Hintergrund-Lauf automatisch als eigener Vorstoss übernommen. Der
# Import hat keine Oberfläche — er läuft ausschliesslich in SyncJob::run() (vor
# der Datensynchronisation) und liest den Ordner des Administrators. Deshalb
# gehört diese Prüfung hierher, an den deterministischen Cron-Trigger, und nicht
# in einen Browser-Test: die Datei wird jetzt abgelegt, der Cron-Tick unten löst
# den Job aus, und da der Import VOR dem Sync läuft, ist er fertig, sobald der
# Sync (source=background-job) sichtbar wird.
echo "[E2E] F34: Dokument für den automatischen Vorstoss-Import ablegen"
IMPORT_STAMP="$(date +%s)"
IMPORT_NAME="e2e-import-${IMPORT_STAMP}"
IMPORT_DAV_BASIS="${PROTOCOL}://${HOST}/remote.php/dav/files/admin"

# WebDAV MKCOL (Ordner anlegen; 405 = existiert bereits, ist in Ordnung) — der
# Import überspringt fehlende Ordner still, darum muss der Pfad existieren.
dav_mkcol() {
  docker compose exec -T -e DAV_URL="$1" -e DAV_USER="admin" -e DAV_PASS="${NEXTCLOUD_ADMIN_PASSWORD}" nextcloud-php-fpm php -r '
$ctx = stream_context_create(["http" => [
  "method" => "MKCOL",
  "header" => "Authorization: Basic ".base64_encode(getenv("DAV_USER").":".getenv("DAV_PASS"))."\r\n",
  "ignore_errors" => true, "timeout" => 30,
]]);
@file_get_contents(getenv("DAV_URL"), false, $ctx);
if (isset($http_response_header[0]) && preg_match("/\s(\d{3})\s/", $http_response_header[0], $m)) { echo $m[1]; }'
}
# WebDAV PUT mit Textinhalt.
dav_put() {
  docker compose exec -T -e DAV_URL="$1" -e DAV_BODY="$2" -e DAV_USER="admin" -e DAV_PASS="${NEXTCLOUD_ADMIN_PASSWORD}" nextcloud-php-fpm php -r '
$ctx = stream_context_create(["http" => [
  "method" => "PUT",
  "header" => "Authorization: Basic ".base64_encode(getenv("DAV_USER").":".getenv("DAV_PASS"))."\r\nContent-Type: text/plain\r\n",
  "content" => getenv("DAV_BODY"),
  "ignore_errors" => true, "timeout" => 30,
]]);
@file_get_contents(getenv("DAV_URL"), false, $ctx);
if (isset($http_response_header[0]) && preg_match("/\s(\d{3})\s/", $http_response_header[0], $m)) { echo $m[1]; }'
}
# WebDAV DELETE (Aufräumen; Fehler werden geschluckt).
dav_delete() {
  docker compose exec -T -e DAV_URL="$1" -e DAV_USER="admin" -e DAV_PASS="${NEXTCLOUD_ADMIN_PASSWORD}" nextcloud-php-fpm php -r '
$ctx = stream_context_create(["http" => [
  "method" => "DELETE",
  "header" => "Authorization: Basic ".base64_encode(getenv("DAV_USER").":".getenv("DAV_PASS"))."\r\n",
  "ignore_errors" => true, "timeout" => 30,
]]);
@file_get_contents(getenv("DAV_URL"), false, $ctx);' >/dev/null 2>&1 || true
}

# Ordnerkette sicherstellen (URL-Kodierung: ö → %C3%B6, Leerzeichen → %20).
dav_mkcol "${IMPORT_DAV_BASIS}/Fraktion" >/dev/null
dav_mkcol "${IMPORT_DAV_BASIS}/Fraktion/40_Vorst%C3%B6sse" >/dev/null
dav_mkcol "${IMPORT_DAV_BASIS}/Fraktion/40_Vorst%C3%B6sse/10_Eigene" >/dev/null
IMPORT_DAV_URL="${IMPORT_DAV_BASIS}/Fraktion/40_Vorst%C3%B6sse/10_Eigene/${IMPORT_NAME}.txt"
IMPORT_PUT_STATUS="$(dav_put "${IMPORT_DAV_URL}" "E2E Vorstoss-Dokument ${IMPORT_STAMP}")"
[[ "$IMPORT_PUT_STATUS" =~ ^(201|204)$ ]] || fail "F34: Dokument konnte nicht im Fraktionsordner abgelegt werden (Status='${IMPORT_PUT_STATUS}')"

# Vorbedingung: diesen Vorstoss gibt es noch nicht (der Dateiname ohne Endung
# wird zum Titel).
api_expect_status GET "admin" "$ADMIN_TOKEN" "/vorstoesse" "200"
assert_json "all(.[]; .titel != \"${IMPORT_NAME}\")" "F34: Testvorstoss existiert schon vor dem Import"

echo "[E2E] Hintergrundauftrag: der automatische Aufruf des Cron löst die Synchronisation aus"

# 1. Sicherstellen, dass kein Sync läuft; Fortschritt über die DB prüfen (der Job
#    läuft per CLI, daher nicht über den FPM-APCu-Cache der /sync/status-API).
api_request POST "admin" "$ADMIN_TOKEN" "/sync/cancel" >/dev/null 2>&1 || true  # best-effort: 200 (gestoppt) und 202 (Abbruch angefordert) sind beide gültig; der tatsächliche Stopp wird separat über die DB geprüft
CRON_CLEAN=0
for _ in $(seq 1 60); do
  CRON_PROG="$(sql "SELECT configvalue FROM ${TABLE_PREFIX}appconfig WHERE appid='parlwin' AND configkey='sync_progress';")"
  if ! grep -q '"running":true' <<<"$CRON_PROG"; then CRON_CLEAN=1; break; fi
  sleep 1
done
[[ "$CRON_CLEAN" == "1" ]] || fail "Vor dem Cron-Test läuft noch eine Synchronisation"
# Fortschritt zurücksetzen, damit ein neuer Lauf eindeutig erkennbar ist.
sql "DELETE FROM ${TABLE_PREFIX}appconfig WHERE appid='parlwin' AND configkey='sync_progress';" || true

# 2. Einen Zeitplan-Punkt auf JETZT setzen und den letzten Prüfzeitpunkt kurz davor,
#    damit der Job deterministisch fällig ist (der Punkt liegt im Prüf-Fenster).
NOW_DOW="$(TZ=Europe/Zurich date +%u)"
NOW_HHMM="$(TZ=Europe/Zurich date +%H:%M)"
NOW_MINUS="$(( $(date +%s) - 120 ))"
occ config:app:set parlwin sync_zeitplan --value="[{\"tage\":[${NOW_DOW}],\"zeit\":\"${NOW_HHMM}\"}]" >/dev/null
occ config:app:set parlwin sync_zeitplan_letzter_check --value="$NOW_MINUS" >/dev/null

# 3. Den registrierten Background-Job ermitteln und fällig machen. Der nächste
#    automatische Cron-Tick des Watchers führt ihn dann aus.
CRON_JOB_ID="$(sql "SELECT id FROM ${TABLE_PREFIX}jobs WHERE class LIKE '%ParliamentWinterthur%SyncJob%' ORDER BY id LIMIT 1;")"
[[ -n "$CRON_JOB_ID" ]] || fail "SyncJob ist nicht im JobList registriert – Cron würde ihn nie ausführen"
sql "UPDATE ${TABLE_PREFIX}jobs SET last_run=0, last_checked=0, reserved_at=0 WHERE id=${CRON_JOB_ID};"

# 4. KEIN manueller Trigger: abwarten, bis der automatische Cron-Tick des Watchers
#    einen Sync mit Quelle "background-job" startet (Tick alle PARLWIN_CRON_INTERVAL=5s).
#    Das Fenster deckt ab, was der Auftrag VOR der Synchronisation erledigt: den
#    Vorstoss-Import und das Einlesen des neuesten Budgetjahrs. Letzteres lädt
#    beide Budgetbücher von der Parlamentswebseite und liest sie; gemessen am
#    2026-09-22 am Buch 2027: 37,6 s Lesezeit auf dem Entwicklungsrechner, dazu
#    das Herunterladen und das Schreiben der 49 Produktegruppen in die Datenbank.
#    Ein Fenster von 40 s trug genau so lange, wie das Einlesen am Speicherlimit
#    abbrach. Kommt der Tick früher, bricht die Schleife sofort ab.
CRON_TRIGGERED=0
for versuch in $(seq 1 300); do
  CRON_PROG="$(sql "SELECT configvalue FROM ${TABLE_PREFIX}appconfig WHERE appid='parlwin' AND configkey='sync_progress';")"
  if grep -q '"source":"background-job"' <<<"$CRON_PROG"; then CRON_TRIGGERED=1; break; fi
  if (( versuch % 15 == 0 )); then
    echo "[E2E] Warte auf den Cron-Tick (${versuch}/300 × 2s; der Auftrag liest zuerst Vorstösse und Budget ein)"
  fi
  sleep 2
done
[[ "$CRON_TRIGGERED" == "1" ]] || fail "Der automatische Cron-Tick hat keinen Sync ausgelöst (sync_progress ohne source=background-job): ${CRON_PROG}"
echo "[E2E] Bestanden: der Hintergrundauftrag hat die Synchronisation ausgelöst"

# F34: Der Import läuft in SyncJob::run() VOR der Datensynchronisation. Sobald
# oben source=background-job sichtbar wurde, ist er also bereits durch. Der
# abgelegte «10_Eigene»-Vorstoss muss jetzt genau einmal existieren, mit
# Herkunft «eigene» und dem Dateinamen (ohne Endung) als Titel.
echo "[E2E] F34: Prüfe, dass das abgelegte Dokument als eigener Vorstoss übernommen wurde"
IMPORT_OK=0
for _ in $(seq 1 30); do
  api_request GET "admin" "$ADMIN_TOKEN" "/vorstoesse" >/dev/null || true
  if [[ "$LAST_STATUS" == "200" ]] && [[ "$(jq "[.[] | select(.titel == \"${IMPORT_NAME}\")] | length" <<<"$LAST_BODY")" == "1" ]]; then
    IMPORT_OK=1; break
  fi
  sleep 2
done
[[ "$IMPORT_OK" == "1" ]] || fail "F34: Das Dokument «${IMPORT_NAME}.txt» wurde nicht als genau ein Vorstoss übernommen"
assert_json "[.[] | select(.titel == \"${IMPORT_NAME}\")][0].herkunft == \"eigene\"" "F34: Der importierte Vorstoss trägt nicht die Herkunft «eigene»"
IMPORT_VID="$(jq -r "[.[] | select(.titel == \"${IMPORT_NAME}\")][0].id" <<<"$LAST_BODY")"

# Aufräumen: importierten Vorstoss und das abgelegte Dokument wieder entfernen.
[[ -n "$IMPORT_VID" && "$IMPORT_VID" != "null" ]] && api_expect_status DELETE "admin" "$ADMIN_TOKEN" "/vorstoesse/${IMPORT_VID}" "200"
dav_delete "${IMPORT_DAV_URL}"

# 6. Aufräumen: laufenden Sync stoppen, Test-Konfiguration entfernen.
api_request POST "admin" "$ADMIN_TOKEN" "/sync/cancel" >/dev/null 2>&1 || true  # best-effort: 200 (gestoppt) und 202 (Abbruch angefordert) sind beide gültig; der tatsächliche Stopp wird separat über die DB geprüft
occ config:app:delete parlwin sync_zeitplan >/dev/null 2>&1 || true
occ config:app:delete parlwin sync_zeitplan_letzter_check >/dev/null 2>&1 || true
}

# int:zeitplan-standard
pr_zeitplan_standard() {
# Standard-Zeitplan: ohne gespeicherten Zeitplan liefert die API die zwei
# vorbelegten Standard-Einträge (alle Wochentage, 10:00 und 18:00). Die
# Konfiguration ist nach dem Cron-Cleanup oben leer, der Default greift also.
echo "[E2E] Standard-Zeitplan der Synchronisation prüfen (leer → zwei Vorgaben 10:00/18:00, alle Wochentage)"
api_expect_status GET "admin" "$ADMIN_TOKEN" "/settings/sync-zeitplan" "200"
assert_json 'length == 2' "Standard-Zeitplan hat nicht genau zwei Einträge"
assert_json 'any(.[]; .zeit == "10:00")' "Standard-Zeitplan enthält keinen 10:00-Eintrag"
assert_json 'any(.[]; .zeit == "18:00")' "Standard-Zeitplan enthält keinen 18:00-Eintrag"
assert_json 'all(.[]; (.tage | length) == 7)' "Standard-Zeitplan gilt nicht an allen sieben Wochentagen"
}
# Kennung|Funktion|Art|Voraussetzungen|im vollen Lauf
ABSCHNITTE=(
  "int:projekt-statisch|pr_projekt_statisch|pruefung||1"
  "aufbau:start|ab_start|aufbau||1"
  "int:janus|pr_janus|pruefung|aufbau:start|1"
  "aufbau:nextcloud|ab_nextcloud|aufbau||1"
  "int:realtime|pr_realtime|pruefung|aufbau:nextcloud|1"
  "int:php-speicher|pr_php_speicher|pruefung|aufbau:nextcloud|1"
  "int:redis|pr_redis|pruefung|aufbau:nextcloud|1"
  "int:redis-ipc|pr_redis_ipc|pruefung|aufbau:nextcloud|1"
  "aufbau:app|ab_app|aufbau|aufbau:nextcloud|1"
  "int:tabellen|pr_tabellen|pruefung|aufbau:app|1"
  "int:sync-protokoll|pr_sync_protokoll|pruefung|aufbau:app|1"
  "int:sync-protokoll-race|pr_sync_protokoll_race|pruefung|aufbau:app|1"
  "aufbau:benutzer|ab_benutzer|aufbau|aufbau:app|1"
  "int:talk-janus|pr_talk_janus|pruefung|aufbau:benutzer|1"
  "int:talk-audio|pr_talk_audio|pruefung|aufbau:benutzer|1"
  "int:talk-relay|pr_talk_relay|pruefung|aufbau:benutzer|1"
  "int:talk-turn-udp|pr_talk_turn_udp|pruefung|aufbau:benutzer|1"
  "int:talk-turn-tcp|pr_talk_turn_tcp|pruefung|aufbau:benutzer|1"
  "int:talk-turn-authentication|pr_talk_turn_authentication|pruefung|aufbau:benutzer|1"
  "int:talk-turn-config|pr_talk_turn_config|pruefung|aufbau:benutzer|1"
  "int:websocket|pr_websocket|pruefung|aufbau:benutzer|1"
  "int:quellbasis|pr_quellbasis|pruefung|aufbau:abgleich|1"
  "int:scraper-weiterleitung-erlaubt|pr_scraper_weiterleitung_erlaubt|pruefung|aufbau:benutzer|1"
  "int:scraper-weiterleitung-fremd|pr_scraper_weiterleitung_fremd|pruefung|aufbau:benutzer|1"
  "int:websocket-appfreigabe|pr_websocket_appfreigabe|pruefung|aufbau:benutzer|1"
  "aufbau:abgleich|ab_abgleich|aufbau|aufbau:benutzer|1"
  "aufbau:budget|ab_budget|aufbau|aufbau:abgleich|1"
  "int:gegenstelle|pr_gegenstelle|pruefung|aufbau:abgleich|1"
  "int:eigenes-ueberlebt|pr_eigenes_ueberlebt|pruefung|aufbau:abgleich|1"
  "int:geschaeft-verschwindet|pr_geschaeft_verschwindet|pruefung|aufbau:abgleich|1"
  "int:stammdaten|pr_stammdaten|pruefung|aufbau:abgleich|1"
  "int:anlegen-ohne-titel|pr_anlegen_ohne_titel|pruefung|aufbau:benutzer|1"
  "int:startseite|pr_startseite|pruefung|aufbau:benutzer|1"
  "int:css|pr_css|pruefung|aufbau:app|1"
  "int:collabora|pr_collabora|pruefung|aufbau:app|1"
  "int:plausibilitaet|pr_plausibilitaet|pruefung|aufbau:abgleich|1"
  "int:geschaeft-aktionen|pr_geschaeft_aktionen|pruefung|int:plausibilitaet|1"
  "int:zustaendigkeiten|pr_zustaendigkeiten|pruefung|int:plausibilitaet|1"
  "int:vorstoss-api|pr_vorstoss_api|pruefung|int:plausibilitaet|1"
  "int:rechte-sitzungsmodus|pr_rechte_sitzungsmodus|pruefung|int:geschaeft-aktionen|1"
  "aufbau:rollen|ab_rollen|aufbau|aufbau:benutzer|0"
  "int:sitzung-traktandum|pr_sitzung_traktandum|pruefung|int:plausibilitaet|1"
  "int:filter-beschluss|pr_filter_beschluss|pruefung|int:geschaeft-aktionen|1"
  "int:db-tabellen|pr_db_tabellen|pruefung|int:geschaeft-aktionen,int:zustaendigkeiten,int:sitzung-traktandum,int:rechte-sitzungsmodus|1"
  "int:liste-gegen-db|pr_liste_gegen_db|pruefung|aufbau:abgleich|1"
  "int:notify-push|pr_notify_push|pruefung|aufbau:benutzer|1"
  "int:einrichtungsuebersicht|pr_einrichtungsuebersicht|pruefung|aufbau:benutzer|1"
  "int:amtliche-dokumente|pr_amtliche_dokumente|pruefung|aufbau:abgleich|1"
  "int:amtliche-dokumente-original|pr_amtliche_dokumente_original|pruefung|int:amtliche-dokumente|1"
  "int:dateien-suche|pr_dateien_suche|pruefung|int:amtliche-dokumente,int:fraktionsraum|1"
  "int:gleiche-liste|pr_gleiche_liste|pruefung|aufbau:abgleich|1"
  "int:fraktionsraum|pr_fraktionsraum|pruefung|aufbau:benutzer|1"
  "int:sitzungstyp-anlegen|pr_sitzungstyp_anlegen|pruefung|aufbau:benutzer|1"
  "int:fraktionsraum-migration|pr_fraktionsraum_migration|pruefung|int:fraktionsraum|1"
  "aufbau:firstrun|ab_firstrun|aufbau|aufbau:app|1"
  "aufbau:modus-aus|ab_modus_aus|aufbau|aufbau:benutzer|1"
  "int:testdaten|pr_testdaten|pruefung|aufbau:abgleich|1"
  "int:votum|pr_votum|pruefung|aufbau:abgleich|1"
  "int:playwright|pr_playwright|pruefung|int:testdaten,int:fraktionsraum,aufbau:modus-aus,aufbau:firstrun|1"
  "int:cron|pr_cron|pruefung|aufbau:abgleich|1"
  "int:zeitplan-standard|pr_zeitplan_standard|pruefung|int:cron|1"
)

case "$MODUS" in
  liste)
    for eintrag in "${ABSCHNITTE[@]}"; do
      IFS='|' read -r id fn art deps voll <<<"$eintrag"
      printf '%s\t%s\t%s\t%s\n' "$id" "$art" "$deps" "$voll"
    done
    exit 0
    ;;
  umgebung)
    for name in COMPOSE_FILE COMPOSE_PROJECT_NAME E2E_OWNER COMPOSE_DISABLE_ENV_FILE NEXTCLOUD_DB_PASSWORD NEXTCLOUD_ADMIN_PASSWORD NEXTCLOUD_SIGNALING_SECRET NEXTCLOUD_TURN_SECRET TURN_HOST NEXTCLOUD_HTTP_PORT HOST PROTOCOL \
        PARLWIN_REALTIME_WS_URL PARLWIN_REALTIME_PUBLISH_URL PARLWIN_REALTIME_SECRET PARLWIN_REALTIME_AUTH_REQUIRED \
        PARLWIN_NEXTCLOUD_BASE_URL PARLWIN_SYNC_LIMIT_GESCHAEFTE PARLWIN_SYNC_LIMIT_SITZUNGEN PARLWIN_SYNC_LIMIT_MITGLIEDER \
        PARLWIN_SYNC_LIMIT_KOMMISSIONEN PARLWIN_SYNC_LIMIT_FRAKTIONEN PW_U1 PW_P1 PW_U2 PW_P2 PW_U3 PW_P3 PW_ADMIN_PASS; do
      printf '%s=%s\n' "$name" "${!name}"
    done
    exit 0
    ;;
  abbau)
    # npm run stop:e2e: nur der Stack dieses Checkouts, und nur wenn alle seine
    # Container, Volumes und Netze sein Label tragen.
    trap - EXIT
    rm -rf "$TEMP_DIR"
    stack_down
    exit $?
    ;;
esac

GEWAEHLT=()
if [[ "$MODUS" == "nur" ]]; then
  IFS=',' read -r -a GEWAEHLT <<<"$NUR"
fi
gewaehlt() {
  local g
  for g in "${GEWAEHLT[@]}"; do [[ "$g" == "$1" ]] && return 0; done
  return 1
}
for g in "${GEWAEHLT[@]}"; do
  bekannt=0
  for eintrag in "${ABSCHNITTE[@]}"; do
    if [[ "${eintrag%%|*}" == "$g" ]]; then bekannt=1; fi
  done
  if [[ "$bekannt" != "1" ]]; then
    echo "Unbekannter Abschnitt «${g}»; --liste nennt alle" >&2
    exit 2
  fi
done

for eintrag in "${ABSCHNITTE[@]}"; do
  IFS='|' read -r id fn art deps voll <<<"$eintrag"
  if [[ "$MODUS" == "nur" ]]; then
    gewaehlt "$id" || continue
  elif [[ "$voll" != "1" ]]; then
    continue
  fi
  IFS=',' read -r -a voraussetzungen <<<"$deps"
  lauf_abschnitt "$id" "$fn" "${voraussetzungen[@]}"
done

if [[ "$FEHLER" -gt 0 ]]; then
  echo "[E2E] ${FEHLER} Abschnitte nicht bestanden oder gesperrt" >&2
  exit 1
fi
if [[ "$MODUS" == "voll" ]]; then
  echo "[E2E] Abgeschlossen: die Prüfungen am ganzen System und der Browser-Test mit mehreren Benutzern sind bestanden."
fi
