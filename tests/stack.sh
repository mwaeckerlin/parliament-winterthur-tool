# Wird von tests/e2e/run-compose-e2e.sh eingebunden: Der Compose-Stack eines
# Laufs gehört dem Checkout. Sein Projektname trägt den Hash des Pfads des
# Checkouts, jeder Dienst, jedes Volume und jedes Netz trägt ihn als Label
# parlwin.e2e-owner (tests/e2e/docker-compose.e2e.yml), ein Befehl am Stack läuft
# unter dem flock in build/, und ein Stack wird erst entfernt, nachdem seine
# Container, Volumes und Netze aufgelistet wurden und alle dieses Label dieses
# Checkouts tragen. Eine Auflistung, die fehlschlägt, lässt den Stack stehen.

STACK_ROOT="$(dirname "$(dirname "$(realpath "${BASH_SOURCE[0]}")")")"
# Der Hash des Pfads dieses Checkouts: die Eigentümer-Kennung seiner Stacks und Images.
STACK_EIGENTUEMER="$(printf '%s' "${STACK_ROOT}" | sha256sum | cut -c1-8)"
# Ein Aufrufer, der den Stack schon beschreibt (tests/regression/stack.mjs), gibt den
# Eigentümer vor; ein Wert, der keine solche Kennung ist, gilt nicht.
if [[ ! "${E2E_OWNER:-}" =~ ^[0-9a-f]{8}$ ]]; then
    E2E_OWNER="${STACK_EIGENTUEMER}"
fi
export E2E_OWNER

# stack_use <name>: das Projekt des Stacks <name> dieses Checkouts, unter seiner Sperre;
# ein vom Aufrufer vorgegebenes COMPOSE_PROJECT_NAME bleibt bestehen
stack_use() {
    export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-$1-${E2E_OWNER}}"
    STACK_NAME="${COMPOSE_PROJECT_NAME}"
    local lock="${E2E_LOCK_DIR:-${STACK_ROOT}/build}/e2e-${STACK_NAME}.lock"
    mkdir -p "$(dirname "${lock}")"
    exec 9> "${lock}"
    if ! flock -n 9; then
        echo "FAIL  another command of the stack ${STACK_NAME} of this checkout runs" >&2
        exit 1
    fi
}

# stack_owned: der Stack ist leer oder gehört diesem Checkout. Container, Volumes und
# Netze des Projekts wurden aufgelistet, und jedes trägt das Eigentümer-Label dieses
# Checkouts; eine Ressource ohne Label, mit einem fremden Label oder eine
# Auflistung, die fehlschlägt, lässt alles stehen. Volumes und Netze werden über das
# Projekt-Label von Compose und über das Namenspräfix `<projekt>_` gefunden.
stack_owned() {
    local listing id name owner kind filter
    if ! listing=$(docker ps -a --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" --format '{{.ID}} {{.Label "parlwin.e2e-owner"}}'); then
        echo "the containers of the stack ${COMPOSE_PROJECT_NAME} could not be listed, so the stack stays" >&2
        return 1
    fi
    while read -r id owner; do
        [[ -z "${id}" ]] && continue
        if [[ "${owner}" != "${E2E_OWNER}" ]]; then
            echo "the stack ${COMPOSE_PROJECT_NAME} holds the container ${id} of another owner or without an owner label and stays" >&2
            return 1
        fi
    done <<< "${listing}"
    for kind in volume network; do
        for filter in "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" "name=${COMPOSE_PROJECT_NAME}_"; do
            if ! listing=$(docker "${kind}" ls --filter "${filter}" --format '{{.Name}} {{.Label "parlwin.e2e-owner"}}'); then
                echo "the ${kind}s of the stack ${COMPOSE_PROJECT_NAME} could not be listed, so the stack stays" >&2
                return 1
            fi
            while read -r name owner; do
                [[ -z "${name}" ]] && continue
                # der Namensfilter trifft auch mitten im Namen; nur das Präfix gehört zu diesem Projekt
                [[ "${filter}" == name=* && "${name}" != "${COMPOSE_PROJECT_NAME}_"* ]] && continue
                if [[ "${owner}" != "${E2E_OWNER}" ]]; then
                    echo "the stack ${COMPOSE_PROJECT_NAME} holds the ${kind} ${name} of another owner or without an owner label and stays" >&2
                    return 1
                fi
            done <<< "${listing}"
        done
    done
}

# stack_down: entfernt den Stack von COMPOSE mit seinen Volumes, wenn er diesem
# Checkout gehört; ein fehlschlagendes `compose down` lässt die Funktion fehlschlagen
stack_down() {
    stack_owned || return 1
    if ! "${COMPOSE[@]}" --profile tools --profile werkzeug down --volumes --remove-orphans; then
        echo "removing the stack ${COMPOSE_PROJECT_NAME} failed, so it may still stand" >&2
        return 1
    fi
}

# stack_ist_kopie: der Checkout ist eine Kopie oder ein Git-Worktree. Nur der
# Haupt-Checkout hat .git als Verzeichnis; in einem Worktree ist .git eine Datei,
# in einer Kopie fehlt es. Eine Variante der Doppelprüfung liegt unter
# tests/.regression/ und hat ein eigenes .git-Verzeichnis, gilt aber als Kopie.
stack_ist_kopie() {
    [[ ! -d "${STACK_ROOT}/.git" || "${STACK_ROOT}" == */.regression/* ]]
}

# stack_image_rm <image>...: entfernt die Images, die es gibt; sie werden mit
# `docker image ls --filter reference=` gefunden. Die Aufrufer nennen nur Images mit
# dem Hash dieses Checkouts (STACK_EIGENTUEMER). Ein Image, von dem noch ein Container
# abstammt, bleibt stehen: Ein anderer Lauf desselben Checkouts nutzt es. Eine
# Auflistung oder ein Entfernen, das fehlschlägt, lässt die Funktion fehlschlagen.
stack_image_rm() {
    local image listing nutzer status=0
    for image in "$@"; do
        if ! listing=$(docker image ls --quiet --filter "reference=${image}"); then
            echo "the image ${image} could not be listed, so it stays" >&2
            status=1
            continue
        fi
        [[ -z "${listing}" ]] && continue
        if ! nutzer=$(docker ps -a --quiet --filter "ancestor=${image}"); then
            echo "the containers of the image ${image} could not be listed, so it stays" >&2
            status=1
            continue
        fi
        [[ -n "${nutzer}" ]] && continue
        docker image rm "${image}" > /dev/null || status=1
    done
    return "${status}"
}

# stack_finish: die EXIT-Falle eines Skripts; sie ruft die Funktion aus
# STACK_CLEANUP auf, behält den Status der Arbeit und färbt einen grünen Lauf rot,
# wenn dieses Aufräumen am Ende fehlschlägt
stack_finish() {
    local status=$?
    trap - EXIT
    if ! "${STACK_CLEANUP}"; then
        echo "the final cleanup failed" >&2
        [[ ${status} -eq 0 ]] && status=1
    fi
    exit "${status}"
}
