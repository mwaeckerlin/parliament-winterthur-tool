import axios from '@nextcloud/axios'

/**
 * Wiederholt GET-, HEAD- und OPTIONS-Anfragen bei fehlender Antwort oder einem
 * HTTP-Status ab 500 unbegrenzt. Die Wartezeit wächst bis zur Obergrenze;
 * _pwKeinRetry schaltet Wiederholungen für eine Anfrage aus.
 *
 * Andere Methoden werden nicht automatisch wiederholt. Fehlt ihre Antwort,
 * bleibt offen, ob der Server den Auftrag ausgeführt hat. Der Interceptor
 * kennzeichnet solche Fehler mit ergebnisUnbekannt und einer Meldung zur
 * Prüfung des gespeicherten Stands. ERR_CANCELED erhält diese Kennzeichnung
 * nicht. HTTP-Clientfehler werden nicht wiederholt.
 */
const MAX_DELAY = 20000
const BASE_DELAY = 800
const LESEND = ['get', 'head', 'options']

const methode = (config) => String(config?.method || 'get').toLowerCase()

export function istLesend(config) {
  return LESEND.includes(methode(config))
}

export function maxVersuche(config) {
  return istLesend(config) ? Infinity : 0
}

export function istRetrybar(error) {
  if (!error || !error.config) {
    return false
  }
  // Eine Änderung nie blind wiederholen: Ohne Antwort ist ihr Ergebnis unbekannt.
  if (!istLesend(error.config)) {
    return false
  }
  // Kein Response = Netzwerk-/Timeout-Fehler (schlechte Leitung): Lesen wiederholen.
  if (!error.response) {
    return true
  }
  // Serverfehler (5xx) nur bei lesenden (idempotenten) Anfragen wiederholen.
  return Number(error.response.status) >= 500
}

export function wartezeit(versuch) {
  const d = BASE_DELAY * Math.pow(1.5, Math.max(0, versuch - 1))
  return Math.min(MAX_DELAY, Math.round(d * (0.5 + Math.random())))
}

/** Markiert den Fehler einer Änderung, deren Antwort fehlt: Der Server kann sie schon gespeichert haben. */
function markiereErgebnisUnbekannt(error) {
  // Vom Aufrufer abgebrochene Anfragen erhalten diese Kennzeichnung nicht.
  if (error && error.config && !error.response && error.code !== 'ERR_CANCELED' && !istLesend(error.config) && !error.ergebnisUnbekannt) {
    error.ergebnisUnbekannt = true
    error.message = 'Das Ergebnis ist unbekannt: Der Server hat die Änderung möglicherweise gespeichert. Bitte den Stand neu laden, bevor die Eingabe noch einmal gesendet wird.'
  }
}

/** Hängt den Retry-Interceptor an den geteilten Axios-Client. */
export function installiereRetry(client = axios) {
  client.interceptors.response.use(
    r => r,
    async error => {
      const config = error && error.config
      if (!config || config._pwKeinRetry || !istRetrybar(error)) {
        markiereErgebnisUnbekannt(error)
        return Promise.reject(error)
      }
      config._pwRetries = (config._pwRetries || 0) + 1
      if (config._pwRetries > maxVersuche(config)) {
        return Promise.reject(error)
      }
      await new Promise(res => setTimeout(res, wartezeit(config._pwRetries)))
      return client(config)
    },
  )
}
