/**
 * Einstieg der Vue-Oberfläche des Parlament Winterthur Tools.
 */

import { createApp } from 'vue'
import App from './App.vue'
import { startRealtimeBridge } from './realtime'
import { installiereRetry } from './axios-retry'
import { fensterKennungAnhaengen } from './nachladen'

// Der gemeinsame Axios-Client wiederholt fehlgeschlagene Leseanfragen.
installiereRetry()
// Jede Anfrage nennt ihr Fenster, damit es sein eigenes Ereignis erkennt.
fensterKennungAnhaengen()

const app = createApp(App)
app.mount('#parlwin-root')

// Anzeige des Verbindungsstatus für die Aktualisierung in Echtzeit.
const statusEl = document.createElement('div')
statusEl.id = 'pw-ws-status'
statusEl.className = 'pw-ws-status pw-ws-connecting'
statusEl.title = 'Status der Verbindung für Aktualisierungen'
const appShell = document.querySelector('#parlwin-root')
if (appShell && appShell.parentElement) {
  appShell.parentElement.appendChild(statusEl)
}

startRealtimeBridge()
