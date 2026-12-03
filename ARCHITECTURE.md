# Architektur des Parlament-Winterthur-Tools

| Angabe | Wert |
| --- | --- |
| Leser | Betreiber und Entwickler |
| Gegenstand | Die App `parlwin`, ihre drei Images, die Dienste der Compose-Dateien und der Bau |
| Grundlage | `docker-compose.yml`, `example/docker-compose.yml`, die Dockerfiles, `parlwin/lib`, `parlwin/src`, `realtime-server`, [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md), [FEATURES.md](FEATURES.md), [TESTS.md](TESTS.md) |
| Datum | 2026-12-01 |

## 1. Einführung und Ziele

Das Werkzeug ist eine App der [Kollaborationsplattform](#kollaborationsplattform) für die Fraktionsarbeit im Stadtparlament Winterthur. Es übernimmt öffentliche Parlamentsdaten und ergänzt sie um Notizen, Zuständigkeiten, Beschlüsse, Voten und Budgetanträge der Fraktion. Die App-Freigabe der Kollaborationsplattform bestimmt, wer auf diese Daten zugreifen kann. Die Regeln der parlamentarischen Arbeit stehen in [PARLAMENTSBETRIEB.md](PARLAMENTSBETRIEB.md).

### 1.1 Anforderungen

Ein Mitglied meldet sich an der Installation der Fraktion an und arbeitet in den Ansichten der Seitenleiste; der Administrator stellt die Fraktion ein und startet die Synchronisation. Jede Funktion steht mit ihrer Nummer in [FEATURES.md](FEATURES.md).

![User Story](doc/parlwin-user-story.svg)

<details>
<summary>PlantUML-Quelle</summary>

```plantuml
@startuml parlwin-user-story
hide empty description
state "Geschäfte" as Geschaefte
state "Geschäft" as Geschaeft
[*] --> Anmeldung
Anmeldung --> Geschaefte : App öffnen
Geschaefte --> Geschaeft : Klick auf ein Geschäft
Geschaeft --> Geschaefte : schliessen
Geschaefte --> Sitzungen : Seitenleiste
Geschaefte --> Budget : Seitenleiste
Budget --> Sitzungsmodus : Schalter «Sitzungsmodus»
Sitzungsmodus --> Budget : Schalter aus
Budget --> Antrag : + Antrag
Antrag --> Budget : speichern
Anmeldung --> Verwaltung : als Administrator
Verwaltung --> Geschaefte : Jetzt synchronisieren
@enduml
```

</details>

### 1.2 Qualitätsziele

| Ziel | Bedeutung | Funktion oder Prüfung |
| --- | --- | --- |
| Aktuelle Daten | öffentliche Daten werden nach Zeitplan übernommen; bereits gespeicherte Geschäfte bleiben beim Abgleich erhalten | F1, F2, F3 |
| Gemeinsame Arbeit | offene Fenster laden die betroffenen Einträge nach einer Änderung ohne vollständigen Seitenwechsel nach | F53, F54, F147, F150 |
| Bedienung wie die Kollaborationsplattform | Aussehen und Bedienung wie die Standard-Apps der [Kollaborationsplattform](#kollaborationsplattform) | F5 |
| [Gehärtete Images](#81-gehärtete-images) | die ausgelieferten Images haben weder Shell noch eine zweite Skriptsprache neben ihrer eigenen Laufzeit | [Image-Vertrag](tests/image-contract.sh) |
| Erreichbarkeit | die Standardkonfiguration veröffentlicht die Ports auf allen Host-Adressen; eine Beschränkung erfolgt ausdrücklich über `BIND_ADDRESS` | F142 |

### 1.3 Beteiligte

| Rolle | Erwartung |
| --- | --- |
| Fraktionsmitglied | findet Geschäfte, Sitzungen und Budget aktuell vor und arbeitet mit den anderen gleichzeitig daran |
| Fraktionspräsident und Protokollführer | führen die Fraktionssitzung und halten Beschlüsse fest |
| Administrator | stellt Fraktion, Gruppe, Zeitplan und Kürzel ein |
| Betreiber | setzt den Stack mit Umgebungsvariablen und Secrets auf |
| Entwickler | findet jede Regel in [CONTRIBUTING.md](CONTRIBUTING.md) und jeden Test in [TESTS.md](TESTS.md) |

## 2. Randbedingungen

- Die App läuft in der [Kollaborationsplattform](#kollaborationsplattform) und folgt deren Oberfläche und Komponenten 1:1 ([CONTRIBUTING.md](CONTRIBUTING.md), Anforderung 9).
- Die ausgelieferten Images bauen auf `mwaeckerlin/nextcloud:php-fpm` und `mwaeckerlin/nextcloud:nginx`, diese auf `mwaeckerlin/php-fpm` und `mwaeckerlin/nginx`, alle ohne feste Version; der Echtzeit-Dienst baut auf `mwaeckerlin/nodejs`.
- Kein ausgeliefertes Image enthält eine Shell; was die App startet, läuft in der [Programmiersprache des Servers](#programmiersprache-des-servers).
- Kein Container bekommt ein Verzeichnis des Rechners zu sehen; Daten liegen in benannten Volumes.
- Einstellungen des Betreibers sind Umgebungsvariablen mit Standard, Einstellungen der Fraktion stehen in der Verwaltung der App.
- Dokumentation, Kommentare und Testnamen sind deutsch, Bezeichner der Fachsprache bleiben deutsch (`Geschaeft`, `Vorstoss`, `Traktandum`).

## 3. Kontextabgrenzung

### 3.1 Fachlicher Kontext

![Kontext](doc/parlwin-context.svg)

<details>
<summary>PlantUML-Quelle</summary>

```plantuml
@startuml parlwin-context
left to right direction
actor "Fraktionsmitglied" as mitglied
actor "Administrator" as admin
rectangle "Parlament-Winterthur-Tool" as tool
cloud "[[#parlamentswebseite Parlamentswebseite]]" as web
cloud "[[#stadtwebseite Stadtwebseite]]" as stadt
cloud "[[#mail-server Mail-Server]]" as mail
cloud "[[#office-bearbeitung Office-Bearbeitung]]" as office
mitglied --> tool : Browser
admin --> tool : Verwaltung
tool --> web : Listen, Detailseiten, PDF
tool --> stadt : Stadtratsbeschlüsse, PDF
tool --> mail : Einladungen
tool --> office : Dokumente bearbeiten
@enduml
```

</details>

### 3.2 Technischer Kontext

| Partner | Schnittstelle | Richtung |
| --- | --- | --- |
| Browser | HTTP auf Port `NEXTCLOUD_HTTP_PORT` (Standard 29824) aller Adressen des Rechners oder der Adresse `BIND_ADDRESS`, in der Auslieferung HTTPS über den [vorgelagerten Proxy](#vorgelagerter-proxy) auf 80 und 443; WebSocket unter `/ws/parlwin/` | herein |
| [Parlamentswebseite](#parlamentswebseite) | HTML mit JSON im Attribut `data-entities`, Detailseiten `/_rte/information/{id}`, PDF; Adresse `PARLWIN_QUELLE_BASE_URL` | hinaus |
| [Stadtwebseite](#stadtwebseite) | HTML der Liste `/stadtratsbeschluesse?page=<n>`, Detailseiten `/stadtratsbeschluesse/<datum>/<nummer>`, PDF unter `/download/resolution-document/…`; Adresse `PARLWIN_STADT_BASE_URL` | hinaus |
| [Mail-Server](#mail-server) | SMTP über `mwaeckerlin/smtp-relay` | hinaus |
| [Office-Bearbeitung](#office-bearbeitung) | WOPI zwischen der [Kollaborationsplattform](#kollaborationsplattform) und der [Office-Bearbeitung](#office-bearbeitung) | beide |
| [Datenbank](#datenbank) | MySQL-Protokoll, Kennwort als Secret `nextcloud_db_password` | hinaus |

## 4. Lösungsstrategie

- Anmeldung, Gruppen, Dateien, Kalender, Aufgabenboard und Suche kommen von der [Kollaborationsplattform](#kollaborationsplattform); die App ergänzt die Fachdaten der Fraktion.
- Die öffentlichen Daten werden von der [Parlamentswebseite](#parlamentswebseite) gelesen und in eigenen Tabellen gespeichert; was dort verschwindet, wird markiert und nie gelöscht.
- Jede wichtige Änderung wird als Ereignis an den Echtzeit-Dienst gesendet, und die anderen offenen Fenster laden nach (Abschnitt 6.3).
- Je Hauptversion der [Kollaborationsplattform](#kollaborationsplattform) gibt es einen Zweig `nc<Version>`, weil ein Upgrade keine Hauptversion auslassen darf.

## 5. Bausteinsicht

### 5.1 Stack

Das Diagramm zeigt die Dienste der App und ihre externen Schnittstellen. Die vollständige Dienstliste in Abschnitt 5.2 beschreibt zusätzlich den geteilten Cache, die Dateisperren, die Benachrichtigung offener Clients und die Telefon- und Videokonferenzen.

![Bausteine](doc/parlwin-building-blocks.svg)

<details>
<summary>PlantUML-Quelle</summary>

```plantuml
@startuml parlwin-building-blocks
package "mwaeckerlin" {
  component "nextcloud-nginx" as nginx
  component "nextcloud-php-fpm (App parlwin)" as php
  component "parlwin-realtime" as rt
  component "smtp-relay" as smtp
  component "access-fix" as fix
}
package "Nextcloud GmbH" {
  component "[[#kollaborationsplattform Kollaborationsplattform]]" as nc
}
package "MariaDB Foundation" {
  component "[[#datenbank Datenbank]]" as db
}
package "Collabora Productivity" {
  component "[[#office-bearbeitung Office-Bearbeitung]]" as office
}
package "Stadt Winterthur" {
  component "[[#parlamentswebseite Parlamentswebseite]]" as web
  component "[[#stadtwebseite Stadtwebseite]]" as stadt
}
nginx --> php : FastCGI
nginx --> rt : /ws/parlwin/
php ..> nc : Basis-Image
php --> db : SQL
php --> rt : Ereignisse
php --> smtp : Mail
php --> web : Synchronisation
php --> stadt : Stadtratsbeschlüsse
php --> office : WOPI
fix ..> php : Rechte der Volumes
@enduml
```

</details>

### 5.2 Dienste

| Dienst | Image | Aufgabe | Volume |
| --- | --- | --- | --- |
| `nextcloud-nginx` | `mwaeckerlin/parliament-winterthur-tool:nginx` | der [Webserver](#webserver), reicht die Seitenaufrufe an `nextcloud-php-fpm` und `/ws/parlwin/` an `parlwin-realtime` weiter | `apps` auf `/app/custom_apps`, nur lesend |
| `nextcloud-php-fpm` | `mwaeckerlin/parliament-winterthur-tool:php-fpm` | die [Kollaborationsplattform](#kollaborationsplattform) mit der App, aktiviert sie beim Start und ruft den Cron alle `PARLWIN_CRON_INTERVAL` Sekunden auf | `data`, `config`, `apps` |
| `parlwin-realtime` | `mwaeckerlin/parliament-winterthur-tool:realtime` | WebSocket-Verteiler auf Port 3001, prüft jede Verbindung gegen die Anmeldung der [Kollaborationsplattform](#kollaborationsplattform) | keines |
| `notify-push` | `mwaeckerlin/nextcloud:notify-push` | benachrichtigt offene Clients; erreicht die [Kollaborationsplattform](#kollaborationsplattform), die [Datenbank](#datenbank) und `redis` intern; der [Webserver](#webserver) leitet `/push/` weiter | `config` auf `/app/config`, nur lesend |
| `redis` | `mwaeckerlin/redis` | teilt Cachewerte und Dateisperren zwischen den Prozessen der [Kollaborationsplattform](#kollaborationsplattform) | `redis` auf `/data` |
| `signaling` | `mwaeckerlin/nextcloud:signaling` | steuert Telefon- und Videokonferenzen über die [Kollaborationsplattform](#kollaborationsplattform), `nats` und `janus`; der öffentliche Zugriff erfolgt über `/standalone-signaling/` | keines |
| `nats` | `nats:latest` | vermittelt interne Nachrichten für `signaling`; JetStream ist ausgeschaltet | keines |
| `janus` | `mwaeckerlin/nextcloud:janus` | überträgt Audio und Video; Signaling erreicht intern Port 8188, Teilnehmer die konfigurierten UDP-Medienports | keines |
| `coturn` | `mwaeckerlin/nextcloud:coturn` | vermittelt Verbindungen über TURN mit TCP und UDP; verwendet das gemeinsame TURN-Secret und die konfigurierten Relay-Ports | keines |
| `nextcloud-db` | `mariadb` | die [Datenbank](#datenbank) | `db` auf `/var/lib/mysql` |
| `collabora` | `collabora/code` | die [Office-Bearbeitung](#office-bearbeitung) | keines |
| `smtp-relay` | `mwaeckerlin/smtp-relay`, in der Entwicklung `mwaeckerlin/fake-smtp` | reicht Mails an den [Mail-Server](#mail-server) weiter | in der Entwicklung `mails` |
| `access-fix` | `mwaeckerlin/allow-write-access` | gibt die Volumes beim Start dem Benutzer der [Kollaborationsplattform](#kollaborationsplattform) | `data`, `config`, `apps` |
| `traefik` | `parlwin-traefik`, nur in `example/` | der [vorgelagerte Proxy](#vorgelagerter-proxy) mit eingebauter Weiterleitung und Zertifikaten | `traefik-letsencrypt` |

`docker-compose.appapi.yml` ergänzt optional den Dienst `appapi-harp` aus `mwaeckerlin/nextcloud:appapi-harp`. Das Profil `appapi` verbindet eine separate Docker Engine über TLS-FRP; der Dienst erhält keinen lokalen Docker-Socket. Zertifikate bleiben im Volume `harp-certs` auf `/certs`. Die Standard-Compose startet diesen Dienst nicht. Öffentliche Adressen, Secrets, TURN- und Medienports sowie die Firewall-Freigaben stehen im [README](README.md#talk-redis-und-firewall).

### 5.3 App `parlwin`

| Verzeichnis | Inhalt |
| --- | --- |
| `parlwin/lib/Controller` | die HTTP-Schnittstelle der Oberfläche unter `/apps/parlwin/…` |
| `parlwin/lib/Service` | die Fachlogik: Synchronisation (`ScraperService`, `SyncProcessService`, `SyncLockService`), Geschäfte, Sitzungen, Vorstösse, Stadtratsbeschlüsse (`StadtratsbeschlussService`), Notizen, Budget (`BudgetBuchParser`, `BudgetImportService`), Dokumente, Ereignisse (`EreignisService`, `RealtimePublisherService`) |
| `parlwin/lib/Db` und `parlwin/lib/Migration` | die Tabellen `pw_…` und ihre Migrationen |
| `parlwin/lib/BackgroundJob` | Synchronisation nach Zeitplan, Lesen der Dokumente, Neueinlesen der Budgetbücher, Verknüpfung der Kommissionen |
| `parlwin/lib/Command` | die Befehle `occ parlwin:sync`, `parlwin:sync:cancel`, `parlwin:budget-reimport`, `parlwin:dokumente-lesen`, `parlwin:migrationen-pruefen` |
| `parlwin/src/js` | die Oberfläche im [Oberflächen-Framework](#oberflaechen-framework) mit den Komponenten der [Kollaborationsplattform](#kollaborationsplattform) |
| `realtime-server/server.js` | der WebSocket-Verteiler |
| `docker/` | Bootstrap und Watcher in der [Programmiersprache des Servers](#programmiersprache-des-servers), die Einstellungen des [Webservers](#webserver), die Hilfsbibliothek für die Umwandlung der Zeichensätze |

## 6. Laufzeitsicht

### 6.1 Synchronisation

![Ablauf der Synchronisation](doc/parlwin-runtime-sync.svg)

<details>
<summary>PlantUML-Quelle</summary>

```plantuml
@startuml parlwin-runtime-sync
actor Administrator as admin
participant "SyncJob / Verwaltung" as start
participant "SyncProcessService" as proc
participant "ScraperService" as scraper
participant "[[#parlamentswebseite Parlamentswebseite]]" as web
database "[[#datenbank Datenbank]]" as db
participant "parlwin-realtime" as rt
admin -> start : Jetzt synchronisieren
start -> proc : Lauf starten (Sperre)
proc -> scraper : Bereiche laden
scraper -> web : Listen und Detailseiten
web --> scraper : data-entities
scraper -> db : Eintrag für Eintrag schreiben
proc -> rt : sync.progress
rt --> admin : Fortschritt
proc -> rt : sync.completed
@enduml
```

</details>

Systemweit läuft immer nur ein Lauf; ein zweiter Start hängt sich an den laufenden an. Ein abgebrochener Lauf setzt beim nächsten Start in jedem Bereich am gespeicherten Punkt fort. Bei den Stadtratsbeschlüssen wird die Quelle vollständig gelesen; das Schreiben setzt nach dem letzten durchgehend gespeicherten Beschluss fort. Nach einem Schreibfehler bleibt dieser Punkt stehen, damit das Fortsetzen keinen Beschluss auslässt. Antwortet die [Stadtwebseite](#stadtwebseite) nicht, endet nur der Bereich der Stadtratsbeschlüsse: Der Lauf weist danach die Kommissionsmitglieder als Zuständige zu, sendet `sync.completed` und schreibt seine Zusammenfassung ins Protokoll.

### 6.2 Budgetbuch einlesen

Der Hintergrundauftrag `SyncJob` liest das neueste Budgetjahr ein, sobald seine Weisung vorliegt und das Jahr noch fehlt, bis einschliesslich 1. Dezember seines Vorjahres in der Budget-Zeitzone. Danach und für ältere fehlende Jahre erfolgt der Import von Hand. Die Synchronisation übernimmt vorhandene Novemberbrief-Korrekturen für alle importierten Jahre. Importentscheidung, Schreiben und Abschluss verwenden dieselbe Jahressperre. Ein offener Abschluss mit Neuberechnung und Protokolleintrag bleibt gespeichert und kann vom Hintergrundauftrag oder von der Synchronisation nachgeholt werden, auch ohne Novemberbrief. Ein bereits offener Abschluss verwendet gespeicherte Daten ohne neuen Quellenabruf. Neuberechnung, Erfolgseintrag und Abschlusskennzeichen werden gemeinsam transaktional bestätigt; die Aktualisierung der anderen Fenster folgt nach dem Commit. `BudgetImportService` holt die Budgetbücher als PDF, `BudgetBuchParser` liest Produktegruppen, Investitionen und Kennzahlen, und `BudgetImportService` ersetzt den Stand des Jahres erst, wenn das Ergebnis plausibel ist; die Anträge der Fraktion bleiben stehen. Steigt die Fassung des Parsers, liest der Hintergrundauftrag `BudgetNeuEinlesenJob` die bereits gelesenen Jahre neu, stündlich eines.

### 6.3 Gemeinsam arbeiten

Nach jeder wichtigen Änderung sendet `RealtimePublisherService` ein Ereignis an `http://parlwin-realtime:3001/publish`; der Verteiler gibt es an jedes angemeldete Fenster weiter, und die Oberfläche lädt nur die geänderten Einträge nach (F147, F150); das Fenster, das gespeichert hat, lädt nichts. Die ganze Liste der Geschäfte lädt sie bei `fraktionssitzung.updated` und bei einem `sync.completed`, `sync.cancelled` oder `sync.failed` ohne `geschaeftIds`.

## 7. Verteilungssicht

### 7.1 Entwicklung

`npm start` startet `docker-compose.yml` mit allen Diensten auf einem Rechner in der [Container-Engine](#container-engine) und baut die drei Images aus dem Quelltext. Die Dienste sind über eigene Netze verbunden; Client Push teilt die Netze zur Datenbank und zu Redis.

### 7.2 Auslieferung

`example/docker-compose.yml` zieht die Images in der Version des Projekts (`nginx-v<Version>`) und stellt den [vorgelagerten Proxy](#vorgelagerter-proxy) davor. Auf welchen Adressen die Ports 80 und 443 erscheinen, legt Entscheidung 9.4 fest.

### 7.3 Images und Linien

Bei einem Image-Tag wie `nginx-v<Version>` bezeichnet `<Version>` die App-Version; bei einem Zweig oder Tag mit `nc<Version>` bezeichnet es die Hauptversion der [Kollaborationsplattform](#kollaborationsplattform).

Der Bau auf dem [Bau-Dienst](#bau-dienst) ruft den gemeinsamen Workflow von `mwaeckerlin/scratch` auf. Jeder Push auf `master` baut die drei Images für amd64 und arm64 und veröffentlicht sie auf der [Image-Registry](#image-registry) als `nginx`, `nginx-<JJJJMMTT>`, `nginx-v<Version>` und `nginx-v<Version>-<JJJJMMTT>`, mit dem Datum des Baus, ebenso `php-fpm` und `realtime`. Danach erzeugt `create-branches.sh` die Zweige `nc33` bis `nc35` aus diesem Commit neu, und jeder Zweig wird mit den Tags `…-nc<Version>` gebaut. Stündlich prüft der Bau, ob sich ein Basis-Image oder eine Datei geändert hat, die der Bau herunterlädt, oder ob das veröffentlichte Image sieben Tage alt ist, und baut dann neu.

### 7.4 Test

Der E2E-Lauf ergänzt den Entwicklungs-Stack um `tests/e2e/docker-compose.e2e.yml`: den Dienst `parlwin-quelle`, der gespeicherte Seiten und PDF der [Parlamentswebseite](#parlamentswebseite) und der [Stadtwebseite](#stadtwebseite) ausliefert, und den Dienst `playwright` mit dem [Browser-Test](#browser-test). Der volle Testlauf baut daraus den Stack `parlwin_e2e_chromium` für den ersten [Browser](#browser) und die Tests am Telefon und, wenn der Speicher des Rechners reicht, einen zweiten Stack `parlwin_e2e_firefox` für den zweiten Browser, und hält sie über alle Phasen des Laufs; sonst läuft auch der zweite Browser in `parlwin_e2e_chromium`. Die Tests mit dem [Testwerkzeug des Servers](#testwerkzeug-des-servers) laufen im Image aus `Dockerfile.php-test`, mit derselben Fassung der [Programmiersprache des Servers](#programmiersprache-des-servers) wie die Anwendung.

## 8. Querschnittliche Konzepte

### 8.1 Gehärtete Images

Die ausgelieferten Images haben weder eine Shell noch eine Sammlung von Kommandozeilenwerkzeugen noch eine zweite Skriptsprache; Bootstrap, Watcher und Hintergrundprozesse sind in der [Programmiersprache des Servers](#programmiersprache-des-servers) geschrieben. `tests/image-contract.sh` prüft das am gebauten Image.

### 8.2 Einstellungen

Der Betreiber setzt Umgebungsvariablen mit Standardwerten, etwa `PARLWIN_PHP_MEMORY_LIMIT`, `PARLWIN_DOKUMENT_…`, `PARLWIN_SYNC_…` und `BIND_ADDRESS`. In der Verwaltung der App stehen Fraktion, Gruppe, Zeitplan, Kürzel und Typen für eigene Geschäfte.

Für die Protokollaufbewahrung hat eine gültige positive Tageszahl im App-Dialog Vorrang vor `PARLWIN_PROTOKOLL_AUFBEWAHRUNG_TAGE`. Ein leeres Feld übernimmt die Umgebungsvariable. Ohne gültige positive Zahl in beiden Quellen bewahrt die App die Ereignisse unbefristet auf. Mit `PARLWIN_EINSTELLUNGEN_AUS=1` verweigert die Einstellungs-Schnittstelle das Speichern; für die Protokollaufbewahrung gilt dann ausschliesslich die Umgebungsvariable. Bereits gespeicherte andere App-Einstellungen werden von ihren jeweiligen Diensten weiter gelesen.

### 8.3 Aufbewahrung der Daten

Die Synchronisation erhält gespeicherte Geschäfte, die von der [Parlamentswebseite](#parlamentswebseite) verschwinden, und markiert sie als gelöscht. Die Aktionszeitleiste bewahrt Beschlüsse und archivierte Voten; Notizen haben einen Versionsverlauf.

Das Ereignisprotokoll für Synchronisationen und Budgetimporte hat eine eigene Aufbewahrung. Standardmässig bleiben die Ereignisse unbefristet erhalten. Bei einer konfigurierten Tageszahl löscht `EreignisService::protokolliere()` nach dem Schreiben die älteren Ereignisse. Die Frist und ihr Vorrang stehen in Abschnitt8.2. Sie begrenzen weder die Aufbewahrung der Geschäfte noch den Notizverlauf.

### 8.4 Gespeicherter Text

Formatierter Text wird über die Positivliste von `Service\HtmlSanitizer` ausgegeben.

### 8.5 Tests

`npm test` startet `tests/regression.mjs`. Der Lauf ruft jede reguläre Gruppe aus `tests/run-all.sh` auf, einschliesslich `lint`. ESLint prüft JavaScript und Vue mit der Projektkonfiguration; Warnungen führen ebenfalls zu einem Fehler. Zu den Gruppen gehören die Tests mit dem [Testwerkzeug des Servers](#testwerkzeug-des-servers) und dem [Testwerkzeug der Oberfläche](#testwerkzeug-der-oberflaeche), die Live-Tests und die Prüfung der gebauten Images (`tests/image-contract.sh`). Die E2E-Tests führt er mit dem [Browser-Test](#browser-test) in allen drei [Browsern](#browser) aus, in einem oder zwei Stacks (Abschnitt 7.4). Jeder Test steht im Journal `tests/.regression/journal.jsonl`, ein abgebrochener Lauf setzt fort. Nach Reparaturen prüft ein Nachlauf nur die Tests, die auf dem aktuellen Quellstand noch nicht bestanden haben. Bereits grüne Ergebnisse auf diesem Stand bleiben gültig. Die Freigabe verlangt alle Pflichtprüfungen und die Aufnahme auf unverändertem Quellstand. [TESTS.md](TESTS.md) ordnet jeden Test seiner Funktion zu.

### 8.6 Zugriff

Die Controller der Fachdaten verlangen eine Anmeldung und die Freigabe der App für den Benutzer. Sie prüfen keine zusätzliche Fraktionsgruppe. Der Betreiber beschränkt die App auf die Fraktionsgruppe oder betreibt eine ausschliesslich für die Fraktion zugängliche Instanz. Die Zuordnung zu einer Fraktion in den App-Einstellungen allein begrenzt den Zugriff nicht. Der WebSocket-Verbindungsaufbau prüft ebenfalls die Nextcloud-Anmeldung und die App-Freigabe.

Verwaltungseinstellungen verlangen die entsprechenden Administrationsrechte. Beschlüsse im Fraktionssitzungsmodus, das Bearbeiten und Archivieren des aktiven Votums sowie das Ändern eigener Notizen haben zusätzliche Berechtigungsprüfungen. Die Einzelheiten stehen in [CONTRIBUTING.md](CONTRIBUTING.md#berechtigungsmodell).

## 9. Architekturentscheidungen

### 9.1 Daten aus `data-entities`

Die [Parlamentswebseite](#parlamentswebseite) führt ihre Listen als JSON im Attribut `data-entities`; die App liest es dort, statt die Darstellung zu zerlegen.

### 9.2 Linien je Hauptversion

Die [Kollaborationsplattform](#kollaborationsplattform) lässt beim Upgrade keine Hauptversion aus und verweigert ein Image, das eine Hauptversion überspringt. Deshalb trägt jede Hauptversion ab 33 einen Zweig und eigene Tags.

### 9.3 Quelle im Test

Im E2E-Lauf liefert der Dienst `parlwin-quelle` die gespeicherten Seiten und PDF der [Parlamentswebseite](#parlamentswebseite) und der [Stadtwebseite](#stadtwebseite) aus. So hängt der Lauf nicht an der Erreichbarkeit und der Antwortzeit fremder Webseiten, und jeder Lauf arbeitet mit denselben Daten.

### 9.4 Ports auf allen Adressen

Ohne `BIND_ADDRESS` erscheinen die Ports 80 und 443 der Auslieferung und der Port 29824 des Entwicklungs-Stacks auf allen Adressen, IPv4 und IPv6. So bleibt eine bestehende Auslieferung nach jedem Neustart von aussen erreichbar. Wer die Ports auf eine Adresse beschränken will, setzt `BIND_ADDRESS`.

## 10. Qualitätsanforderungen

### 10.1 Szenarien

| Szenario | Erwartung | Test |
| --- | --- | --- |
| Ein Eintrag verschwindet von der Webseite | er bleibt erhalten und ist als gelöscht markiert | `int:geschaeft-verschwindet` in [Serverprüfungen](tests/e2e/run-compose-e2e.sh) führt die veränderte tatsächliche HTTP-Quelle durch den Geschäftsabgleich bis zur gespeicherten Erstmarkierung. Der DB-Datensatz und seine übrigen Angaben bleiben erhalten; der echte Wiederabgleich stellt ihn unter derselben ID wieder her. |
| Zwei Benutzer starten die Synchronisation | es läuft ein Lauf, beide sehen seinen Fortschritt | [SyncCommandTest::testZweiterStartWirdAnLaufendenSyncAngehaengt](parlwin/tests/Command/SyncCommandTest.php) prüft die echte Dateisperre. Der Browserfall [Eine in Kontext B gestartete Synchronisation erscheint in Kontext A, ohne dass die Seite neu geladen wird](tests/e2e/admin-sync-echtzeit.spec.js) verwendet zwei nachweislich verschiedene Administratoren, verlangt dieselbe Laufkennung und zeigt den Fortschritt in beiden offenen Ansichten ohne Navigation. |
| Ein Image wird gebaut | es enthält keine Shell | [Image-Vertrag](tests/image-contract.sh) |
| Ein Port wird ohne das Präfix `BIND_ADDRESS` veröffentlicht | der Test schlägt fehl | [Compose-Ports](parlwin/src/js/tests/compose-ports.test.js) |

## 11. Risiken und technische Schulden

### 11.1 Risiken

- Ändert die [Parlamentswebseite](#parlamentswebseite) ihren Aufbau, scheitert die Synchronisation; die Live-Tests fragen die Webseite in jedem Bau mit acht Anfragen ab.
- Der Volltext eines Dokuments mit Tabellen zieht Zellen zusammen, und die Suche über den Inhalt findet solche Stellen nicht ([TODO.md](TODO.md)).

### 11.2 Technische Schulden

- Der E2E-Teil läuft im Bau auf dem [Bau-Dienst](#bau-dienst) nicht mit (`PARLWIN_TESTS_OHNE_E2E=1`), nur auf dem Rechner.
- Ob in der [Image-Registry](#image-registry) zusätzliche Builds eingerichtet sind, legt dieses Repository nicht fest.

## 12. Glossar

### 12.1 Begriffe

| Begriff | Bedeutung |
| --- | --- |
| Geschäft | ein Gegenstand des Parlaments, von der Webseite oder von der Fraktion selbst angelegt |
| Vorstoss | ein Instrument eines Mitglieds, etwa Motion, Postulat, Interpellation |
| Traktandum | ein Punkt auf der Tagesordnung einer Sitzung |
| Linie | die Images für eine Hauptversion der [Kollaborationsplattform](#kollaborationsplattform), Zweig `nc<Version>` |
| Tag | der Name, unter dem die [Image-Registry](#image-registry) eine Fassung eines Images führt, etwa `php-fpm-nc35-v1.8.18` |

### 12.2 Logische Bezeichnungen

<table>
<thead><tr><th>Logische Bezeichnung</th><th>Beschreibung</th><th colspan="2">Anbieter und Produkt</th></tr></thead>
<tbody>
<tr><td><a id="kollaborationsplattform"></a>Kollaborationsplattform</td><td>die Plattform, in der die App läuft, mit Anmeldung, Gruppen, Dateien, Kalender, Aufgabenboard und Suche; Images <code>mwaeckerlin/nextcloud:*</code></td><td colspan="2">Nextcloud GmbH (Nextcloud)</td></tr>
<tr><td><a id="parlamentswebseite"></a>Parlamentswebseite</td><td>die öffentliche Webseite des Stadtparlaments, <code>https://parlament.winterthur.ch</code>, die Quelle der Geschäfte, Sitzungen, Mitglieder, Kommissionen und Fraktionen</td><td>—</td><td>Stadt Winterthur</td></tr>
<tr><td><a id="stadtwebseite"></a>Stadtwebseite</td><td>die öffentliche Webseite der Stadt, <code>https://stadt.winterthur.ch</code>, die Quelle der Stadtratsbeschlüsse samt ihren Dokumenten</td><td>—</td><td>Stadt Winterthur</td></tr>
<tr><td><a id="datenbank"></a>Datenbank</td><td>die relationale Datenbank der Kollaborationsplattform und der App, selbst betrieben</td><td colspan="2">MariaDB Foundation (MariaDB)</td></tr>
<tr><td><a id="office-bearbeitung"></a>Office-Bearbeitung</td><td>die Bearbeitung von Dokumenten im Browser, selbst betrieben</td><td colspan="2">Collabora Productivity (Collabora Online)</td></tr>
<tr><td><a id="mail-server"></a>Mail-Server</td><td>der Server, an den <code>mwaeckerlin/smtp-relay</code> die Mails der Kollaborationsplattform weitergibt; der Betreiber wählt ihn</td><td>—</td><td>—</td></tr>
<tr><td><a id="webserver"></a>Webserver</td><td>der Webserver im Image <code>nginx</code>, der statische Dateien ausliefert und die Anfragen an die Programmiersprache des Servers und an den WebSocket-Verteiler weiterreicht</td><td colspan="2">F5, Inc. (nginx)</td></tr>
<tr><td><a id="programmiersprache-des-servers"></a>Programmiersprache des Servers</td><td>die Sprache und Laufzeit der Kollaborationsplattform und der App im Image <code>php-fpm</code>, auch für Bootstrap, Watcher und die Testsuiten</td><td colspan="2">The PHP Group (PHP)</td></tr>
<tr><td><a id="oberflaechen-framework"></a>Oberflächen-Framework</td><td>das JavaScript-Framework der Oberfläche, dasselbe wie in den Apps der Kollaborationsplattform</td><td colspan="2">Open-Source-Projekt ohne Firma (Vue)</td></tr>
<tr><td><a id="testwerkzeug-des-servers"></a>Testwerkzeug des Servers</td><td>das Werkzeug der Tests der Klassen in <code>parlwin/lib</code></td><td colspan="2">Sebastian Bergmann (PHPUnit)</td></tr>
<tr><td><a id="testwerkzeug-der-oberflaeche"></a>Testwerkzeug der Oberfläche</td><td>das Werkzeug der Tests der Module in <code>parlwin/src/js</code></td><td colspan="2">VoidZero Inc. (Vitest)</td></tr>
<tr><td><a id="browser-test"></a>Browser-Test</td><td>das Werkzeug, das die E2E-Tests in einem echten Browser ausführt</td><td colspan="2">Microsoft Corporation (Playwright)</td></tr>
<tr><td><a id="browser"></a>Browser</td><td>die drei Browser, in denen die E2E-Tests laufen, die Tests am Telefon mit dem Gerät «iPhone 13»</td><td colspan="2">Google LLC (Chromium), Mozilla Corporation (Firefox), Apple Inc. (WebKit)</td></tr>
<tr><td><a id="vorgelagerter-proxy"></a>Vorgelagerter Proxy</td><td>der Reverse-Proxy der Auslieferung mit den Zertifikaten</td><td colspan="2">Traefik Labs (Traefik), Internet Security Research Group (Let's Encrypt)</td></tr>
<tr><td><a id="image-registry"></a>Image-Registry</td><td>die Registry, die die veröffentlichten Images ausliefert</td><td colspan="2">Docker, Inc. (Docker Hub)</td></tr>
<tr><td><a id="container-engine"></a>Container-Engine</td><td>die Engine mit Compose, die den Stack und die Test-Stacks ausführt</td><td colspan="2">Docker, Inc. (Docker Engine)</td></tr>
<tr><td><a id="bau-dienst"></a>Bau-Dienst</td><td>der Dienst, der den Workflow ausführt, der die Images baut, prüft und veröffentlicht</td><td colspan="2">GitHub, Inc. (GitHub Actions)</td></tr>
</tbody>
</table>
