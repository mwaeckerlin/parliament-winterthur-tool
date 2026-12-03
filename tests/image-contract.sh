#!/usr/bin/env bash
# Image contract: every shipped image must be headless.
#
# A production image must contain nothing that lets an attacker who reaches
# code execution pivot: no shell, no perl, no busybox. The image ships the
# service binary, its libraries and its configuration — nothing else.
#
# The check runs the interpreter as the container entrypoint instead of asking
# the image to look at its own filesystem: a headless image has no `ls` either,
# so a missing tool must be detected from outside. `--pull=never` keeps docker
# from silently pulling a stale image from the registry when the local build is
# missing; that would test the wrong artefact.
#
# Usage: tests/image-contract.sh IMAGE...

set -uo pipefail

PASS=0
FAIL=0
declare -a FAILED_NAMES
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
umask 077
PROBE=0
PROTOKOLLE="${PARLWIN_REGRESSION_ABLAGE:-${ROOT}/tests/.regression}/image-contract-$$"
mkdir -p "$PROTOKOLLE"

_probe() {
    local image="$1" executable="$2" rc
    shift 2
    PROBE=$((PROBE + 1))
    local datei
    datei=$(mktemp "${PROTOKOLLE}/probe-XXXXXX.log") || return 1
    PARLWIN_TEST_IMAGE="$image" PARLWIN_TEST_PRESERVE_IMAGE_USER=1 PARLWIN_TEST_USER="" PARLWIN_TEST_WORKDIR="" PARLWIN_TEST_ENV_JSON="" PARLWIN_TEST_INHERIT_COMMAND=0 PARLWIN_TEST_SERVICE_SPEC="" PARLWIN_TEST_ENTRYPOINT="$executable" PARLWIN_TEST_NETWORK_MODE=none PARLWIN_PHP_TEST_GEBAUT=1 PARLWIN_PHP_AUSWAHL_DATEI="" \
        bash tests/php-suite.sh "image-contract-${PROBE}" "" -- "$@" >"$datei" 2>&1
    rc=$?
    node tests/regression/php-container.mjs --image-result "$rc" "$executable" "$datei"
    rc=$?
    if [[ "$rc" -eq 0 ]]; then cat "$datei"; fi
    return "$rc"
}

_pass() { PASS=$((PASS + 1)); echo "  PASS  $1"; }
_fail() { FAIL=$((FAIL + 1)); FAILED_NAMES+=("$1"); echo "  FAIL  $1: $2"; }

# Absence of the interpreter is the pass condition, so the image itself must be
# present — otherwise every check would "pass" on a nonexistent image.
_image_exists() {
    local image="$1"
    if docker image inspect "${image}" > /dev/null 2>&1; then
        return 0
    fi
    _fail "${image}_image_exists" "image not built — run 'npm run build' first"
    return 1
}

_no_interpreter() {
    local image="$1" path="$2" name="$3"
    shift 3
    _probe "$image" "$path" "$@" >/dev/null
    local rc=$?
    if [[ "$rc" -eq 0 ]]; then
        _fail "${image}_no_${name}" "${path} exists — image is not headless"
    elif [[ "$rc" -eq 127 ]]; then
        _pass "${image}_no_${name}"
    else
        _fail "${image}_no_${name}" "Die Ausführung konnte nicht zuverlässig geprüft werden"
    fi
}

# PHP-Images müssen eine vollständige iconv-Abdeckung haben. Die musl-iconv der
# Alpine-Basis kennt «macintosh»/MacRoman NICHT und gibt false zurück — dann
# extrahiert smalot aus MacRoman-kodierten Budgetbüchern leeren Text und der
# Import parst 0 Produktegruppen (der Budget-Wipe). GNU libiconv (per LD_PRELOAD)
# behebt das. Geprüft wird nur, wo ein PHP-Interpreter vorhanden ist.
_php_iconv() {
    local image="$1"
    _probe "$image" /usr/bin/php -v >/dev/null
    local rc=$?
    if [[ "$rc" -eq 127 ]]; then return 0; fi
    if [[ "$rc" -ne 0 ]]; then
        _fail "${image}_php_version" "Der PHP-Start ist fehlgeschlagen"
        return 1
    fi
    if _probe "$image" /usr/bin/php -r 'exit(@iconv("macintosh","UTF-8","A")==="A" ? 0 : 1);' >/dev/null; then
        _pass "${image}_iconv_macroman"
    else
        _fail "${image}_iconv_macroman" "iconv('macintosh') liefert kein Ergebnis — GNU libiconv (LD_PRELOAD) fehlt; smalot dekodiert MacRoman-PDF nicht"
    fi
}

# CVE-2026-109618, CVE-2026-109619: the base image locks both flags off, and nothing of this image turns them on.
_php_fpm_locked() {
    local image="$1" pool info flag
    _probe "$image" /usr/bin/php -v >/dev/null
    local rc=$?
    if [[ "$rc" -eq 127 ]]; then return 0; fi
    if [[ "$rc" -ne 0 ]]; then
        _fail "${image}_php_fpm_version" "Der PHP-Start ist fehlgeschlagen"
        return 1
    fi
    if ! pool=$(_probe "$image" /usr/sbin/php-fpm -tt); then
        _fail "${image}_php_fpm_pool" "Die tatsächliche Pool-Konfiguration konnte nicht gelesen werden"
        return 1
    fi
    for flag in session.upload_progress.enabled fatal_error_backtraces; do
        if grep -Eq "${flag//./\\.}\] = (off|no|0)" <<< "${pool}"; then
            _pass "${image}_${flag}_locked"
        else
            _fail "${image}_${flag}_locked" "the pool does not lock ${flag} off"
        fi
    done
    if ! info=$(_probe "$image" /usr/sbin/php-fpm -i); then
        _fail "${image}_php_fpm_info" "Die tatsächliche PHP-Konfiguration konnte nicht gelesen werden"
        return 1
    fi
    if grep -Eiq 'session\.upload_progress\.enabled( => |</td><td class="v">)(Off|0)' <<< "${info}"; then
        _pass "${image}_session_upload_progress_off"
    else
        _fail "${image}_session_upload_progress_off" "$(grep -i 'session.upload_progress.enabled' <<< "${info}" || echo 'setting not reported')"
    fi
}

echo "==> Image contract: headless images"

for image in "$@"; do
    _image_exists "${image}" || continue
    _no_interpreter "${image}" /bin/sh      sh      -c :
    _no_interpreter "${image}" /bin/bash    bash    -c :
    _no_interpreter "${image}" /bin/busybox busybox ls /
    _no_interpreter "${image}" /usr/bin/perl perl   -e 1
    _php_iconv "${image}"
    _php_fpm_locked "${image}"
done

echo ""
echo "==> Image contract results: ${PASS} passed, ${FAIL} failed"
if [[ ${FAIL} -gt 0 ]]; then
    echo "==> Failed contracts: ${FAILED_NAMES[*]}"
    exit 1
fi
