# Änderungsverlauf

- 2026-12-11 **1.10.9**
    - Sicherheit: `smalot/pdfparser`, das die PDF-Dokumente liest, steht auf 2.15.0. Mit einem präparierten PDF liess sich das Auslesen des Textes in älteren Fassungen blockieren: durch eine endlose Rekursion (GHSA-2fjp-6r8q-fg35, bis 2.14.0) oder durch eine quadratische Laufzeit (GHSA-4w9h-57gf-h3px, CVE-2026-134129, bis 2.13.1), beide mit hohem Schweregrad. 2.15.0 ist die einzige behobene Fassung und gilt, obwohl sie jünger als zwei Wochen ist. Seit 2.15.0 steht der Text eines Formulars, das eine Seite mehrfach einbindet, etwa ein Wasserzeichen, nur einmal im ausgelesenen Text.
    - Sicherheit: `league/commonmark` steht auf 2.10.10. Die Obergrenzen von `phpunit/phpunit`, `nikic/php-parser` und `php-cs-fixer/shim` bleiben, weil ihre ausgeschlossenen Fassungen noch keine zwei Wochen alt sind; die nächste Nachprüfung ist am 2026-12-18. `composer audit` meldet keine Hinweise.
    - Fehler behoben: Die erzwungene Fassung 2.1.7 von `brace-expansion` passte nicht zu `minimatch` 11, das die Linie 5 verlangt, und Muster mit geschweiften Klammern brachen in `minimatch` ab. Der Eintrag ist entfernt, `minimatch` erhält `brace-expansion` 5.1.4. Ebenfalls entfernt sind die erzwungenen Fassungen von `form-data` und `nanoid`, die ihre Abhängigen inzwischen selbst verlangen, und von `js-yaml` 4 und `postcss-selector-parser` 6, die nicht mehr gebraucht werden. Die nächste Nachprüfung der erzwungenen Fassungen ist am 2027-01-10. `npm audit` meldet unverändert die 6 niedrigen Hinweise zu `elliptic` aus 1.10.8, für die es keine behobene Fassung gibt.

- 2026-12-10 **1.10.8**
    - Sicherheit: Die Entwicklungswerkzeuge laufen auf `eslint` 10 mit `@nextcloud/eslint-config` 9.0.1 und `eslint-plugin-vue` 10. `eslint.config.mjs` ersetzt `.eslintrc.cjs` mit denselben Regeln: `@eslint/js` `recommended`, `flat/essential`, die Globals, die Liste der Komponentennamen und `vue/no-mutating-props` mit `shallowOnly` für `BudgetAntragForm.vue`. `npm audit` meldet damit 6 statt 22 Hinweise, alle niedrig. Die Hinweise zu `glob` und `minimatch` sind behoben, zwei Overrides (`js-beautify` → `glob`, `editorconfig` → `minimatch`) heben die Pakete unter `@vue/test-utils`.
    - Sicherheit: Übrig bleibt `elliptic` (GHSA-848j-6mx2-7j84, niedrig) mit `node-polyfill-webpack-plugin`, `crypto-browserify`, `browserify-sign`, `create-ecdh` und `@nextcloud/webpack-vue-config`. Das Advisory nennt keine behobene Fassung, und `@nextcloud/webpack-vue-config` 7.1.0 verlangt das Plugin fest. Erreichbarkeit: Das Paket liegt nur in `node_modules` des Webpack-Baus, kein eigener Quelltext importiert `crypto`, das gebaute Bundle enthält keinen Code von `elliptic`, und das ausgelieferte Image enthält kein `node_modules`.
    - Korrektur: `eslint` 10 meldete neue Befunde, die der Code jetzt behebt. 34 `catch (e)` ohne Verwendung der Variablen stehen als `catch`, vier Zuweisungen ohne Wirkung (`dept`, `pos`, `neuerTab`, `pfad`) sind ohne Anfangswert deklariert, und fünf `eslint-disable no-alert` ohne Wirkung sind entfernt.

- 2026-12-10 **1.10.7**
    - Sicherheit: `npm audit --omit=dev` meldete GHSA-3924-r96c-gp9w für `minimatch` 11.0.9 im Teilbaum von `webdav`, und die Prüfgruppe `audit` schlug in jedem Bau fehl. Der Override verlangt jetzt `^11.0.10`, die kleinste behobene Fassung. Sie ist jünger als zwei Wochen; CONTRIBUTING nennt die Ausnahme für ausgelieferte Abhängigkeiten.
    - Sicherheit: Die 22 Hinweise in den Entwicklungswerkzeugen (6 niedrig, 16 mittel) haben keine Abhilfe ohne inkompatiblen Wechsel: `elliptic` hat keine behobene Fassung, `minimatch` und `glob` verlangen `eslint` 10 mit `@nextcloud/eslint-config` 9.0.1. Erreichbarkeit: Alle liegen nur in `node_modules` für Lint und Webpack-Bau; kein eigener Quelltext importiert `crypto`, das gebaute `parlwin-main.js` enthält keinen Code von `elliptic`, und das ausgelieferte Image enthält kein `node_modules`. Die Einzelheiten stehen in CONTRIBUTING unter «Sicherheit».
    - Korrektur: `SettingsControllerTest` prüft beim Speichern der Aufbewahrung des Protokolls, dass `RealtimePublisherService::publish('settings.updated')` einmal und `IConfig::setAppValue` mindestens einmal aufgerufen werden. PHPUnit 13.4.8 meldete für die Mocks ohne Erwartung eine Notiz, und die Prüfgruppe `php-unit` (`--fail-on-notice`) schlug fehl.

- 2026-12-09 **1.10.6**
    - Korrektur: Das Prüfdatum der Obergrenzen in `parlwin/composer.json` (2026-12-08) war abgelaufen, und `abhaengigkeiten-sicherheit.test.js` schlug deshalb im Bau fehl. Die Obergrenzen stehen jetzt auf den neuesten Fassungen, die zwei Wochen alt sind: `league/commonmark` unter 2.10.10, `phpunit/phpunit` unter 13.5.0, `php-cs-fixer/shim` ab 3.95.33 ausgeschlossen. `composer.lock` ist neu aufgelöst und mit `composer audit` geprüft. Nächstes Nachprüfen am 2026-12-11.

- 2026-12-04 **1.10.5**
    - Korrektur: Die Beispiel-Compose-Datei bindet die drei Images auf die Version dieses Projekts (`compose-images.test.js`); sie blieb bei der Version 1.10.4 auf 1.10.3 stehen.
    - Korrektur: Der Test des Sync-Jobs für den Nachlauf stellt die Aufbewahrung des Protokolls ein, sonst ruft `EreignisService` die Bereinigung nicht auf und der Fehlerfall «protokoll» tritt nicht ein.

- 2026-12-04 **1.10.4**
    - Sicherheit: `npm audit fix` hebt `dompurify` (Umgehung von `SAFE_FOR_TEMPLATES`, GHSA-qm7q-q8h9-jg8q und GHSA-hrxw-jjj6-2g2j) sowie die Entwicklungswerkzeuge `cross-spawn`, `http-proxy-middleware`, `terser` und `ws` auf behobene Versionen. Offen bleiben Meldungen mittlerer und niedriger Stufe in `elliptic` und `minimatch`; beide stehen nur in Entwicklungsabhängigkeiten (`@nextcloud/webpack-vue-config`, `@nextcloud/eslint-config`), und die Behebung verlangt dort einen Hauptversionssprung.
    - Korrektur: Der Bootstrap des Containers setzt `SIGCHLD` nicht mehr auf `SIG_IGN`. Ein ignoriertes Signal liess `proc_close()` jedes synchronen Kindes `-1` liefern, auch wenn das Kind mit 0 oder 17 endete. Ein Handler holt jetzt nur den eigenen Watcher ab.
    - Korrektur: Die Image-Prüfung wertet ein fehlendes Programm auch dann als nicht vorhanden, wenn der Init-Prozess (tini) es meldet und nicht die Laufzeit.
    - Korrektur: Die PHP-Tests kennen die Schnittstellen `IAppData`, `ISimpleFolder` und `ISimpleFile`; der Test des Sync-Jobs übergibt `EreignisService` alle vier Argumente; der Test des Gesamtlaufs zählt die Suiten `php-unit`, `php-pdf` und `php-live`.
    - Korrektur: Die Zuordnungstests der PHP-Container berechnen den Eigentümer unabhängig vom `E2E_OWNER` des äusseren Laufs.

- 2026-12-03 **1.10.3**
    - Sicherheit: Der Realtime-Server nutzt `ws` 8.23.1; die Version 8.22.1 hatte eine Lücke (Speichererschöpfung durch unbegrenzte automatische Pong-Antworten, GHSA-37g9-w4hg-h9qr).
    - Testläufe: Der Compose-Stack des E2E-Laufs, das Projekt des PHP-Testimages und das der Gruppe «composer-audit» gehören dem Checkout: Das Projekt trägt den Hash des Pfads, jeder Dienst, jedes Volume und jedes Netz das Label `parlwin.e2e-owner`, ein Befehl am Stack läuft unter einer Sperre in `build/`, und `npm run stop:e2e` wie der Abbau am Ende des Laufs entfernen den Stack nur, wenn alle seine Container, Volumes und Netze dieses Label tragen. Ein Abbau, der fehlschlägt, färbt den Lauf rot. Die Images `parlwin-php-test` und `parlwin-composer-audit` tragen statt `:lokal` den Hash des Checkouts als Tag.
    - Sitzungen: Die Filter der Geschäfte stehen jetzt auch hier: «Typ», «Zuständigkeit», «Beschluss», «Priorität», «Einreicher» mit «Nur Ersteinreicher» und «Partei». Ein Filter zeigt nur die Sitzungen, an denen ein passendes Geschäft traktandiert ist, und darin nur diese Traktanden. In «Zuständigkeit» steht die eigene Person zuoberst, auch in der Ansicht «Geschäfte».
    - Sitzungen: Die Suche durchsucht alle gezeigten Sitzungen, auch zugeklappte, und alles, was die Ansicht zeigt: Sitzung, Traktanden, Geschäfte mit Zuständigen und Einreichern, Notizen, Namen und Inhalt der Sitzungsdokumente, verknüpfte Geschäfte und Vorstösse und den Text der amtlichen Dokumente. Ist «Nur zukünftige Sitzungen» eingeschaltet, findet sie nichts in vergangenen Sitzungen.
    - Geschäfte: Der Filter «Entscheidungsbedarf» geht im Filter «Beschluss» auf, der zuerst «Offen (noch kein Beschluss)» und «Neu zu entscheiden» anbietet; im Sitzungsmodus sind beim Öffnen beide gewählt.
    - Geschäfte und Sitzungen: Der Filter «Partei» bietet «Stadtrat» für die Anträge des Stadtrats an, erkannt an der Geschäftsart.
    - Geschäfte: Die Suche findet ein Geschäft auch über Typ, Status, die Namen der Zuständigen und der Einreicher und den letzten Beschluss.
    - Suche: Ein Wort, das nur in einer Datei im Ordner «Fraktion» steht (PDF, Word, OpenDocument, Text, Markdown), findet die Sitzung, das Geschäft oder den Vorstoss, zu dem die Datei gehört. Der stündliche Auftrag liest neue und geänderte Dateien; `occ parlwin:dateien-lesen` löst das Lesen sofort aus.
    - Suche: Kommissionen, Mitglieder, Sitzungstypen, Vorstösse und Stadtratsbeschlüsse durchsuchen alles, was ihre Ansicht zeigt, und der Platzhalter jedes Suchfelds nennt es.
    - Amtliche Dokumente: Ein Klick zeigt das Original-PDF statt des daraus gelesenen Texts. Das PDF ist in der Nextcloud gespeichert und nur für angemeldete Benutzer erreichbar; bereits gelesene Dokumente bekommen ihr Original mit den nächsten Synchronisationen und dem stündlichen Auftrag. Die Suche greift weiterhin in den Text der PDF.
    - Sicherheit: `fast-xml-parser` steht auf 5.12.1, denn `npm audit` meldet bis 5.11.2 eine Lücke (GHSA-474x-hrwr-fgx4, niedrig). Die Obergrenzen der PHP-Bibliotheken in `parlwin/composer.json` stehen auf der neuesten Fassung, die beim Festlegen mindestens zwei Wochen alt war, mit den gemessenen Veröffentlichungsdaten; das nächste Prüfdatum ist der 2026-12-01.
    - Bedienungsanleitung: Überschriften des README tragen Anker, Verweise auf Überschriften springen dorthin, relative Verweise auf Dateien öffnen sie im Repository, und relative Bilder aus `parlwin/img/` kommen aus der App. Andere relative Bilder und Verweise, die das Repository verlassen, stehen als Text. Die Notizen rendern unverändert.
    - Protokoll: Ereignisse bleiben standardmässig unbefristet erhalten; bisher löschte das Protokoll Einträge nach 180Tagen. Unter «Protokoll» lässt sich die Aufbewahrung in Tagen einstellen. Ein leeres Feld verwendet `PARLWIN_PROTOKOLL_AUFBEWAHRUNG_TAGE`; fehlt auch dort eine Grenze, bleibt die Aufbewahrung unbefristet. `PARLWIN_EINSTELLUNGEN_AUS=1` sperrt das Speichern über den Einstellungsdialog. Für die Protokollaufbewahrung gilt dann die Variable. Andere gespeicherte App-Einstellungen bleiben davon unberührt.
    - PHP: `info.xml` und `composer.json` verlangen PHP 8.2 statt 8.0. Der Code nutzt `readonly`-Eigenschaften (ab 8.1), und die ausgelieferte Bibliothek `nette/utils` 4.1.6 verlangt 8.2 bis 8.6.
    - Sicherheit: `POST /geschaefte/{id}/voten` legt ein historisches Votum nur noch für die zuständige Person an, wie das Bearbeiten und Archivieren des aktiven Votums. Wer nicht zuständig ist, erhält 403 und es entsteht kein Eintrag.
    - Sitzungstypen: Beim Anlegen eines neuen Sitzungstyps geht der erfasste Zweck nicht mehr verloren; bisher sendete die Maske den Zweck immer leer.
    - Robustes Nachladen: Eine Änderung (Speichern, Löschen), deren Antwort fehlt, sendet die App nicht mehr selbst noch einmal, weil der Server sie schon gespeichert haben kann und ein zweites Senden sie doppelt anlegte. Die Meldung sagt, dass das Ergebnis unbekannt ist; die Eingabe bleibt stehen. Lesende Anfragen (GET, HEAD, OPTIONS) wiederholt die App weiter.
    - Budget: «Anträge erfassen» und «Aus einer Tabelle übernehmen» räumen eine Zeile erst nach der Bestätigung des Servers ab. Eine abgelehnte Zeile bleibt mit ihrem Grund stehen, und die Meldung nennt die Zahl der gespeicherten und der nicht gespeicherten Anträge. Bisher verschwanden alle Zeilen sofort, und die Meldung nannte alle Anträge gespeichert. Kommt zu einem Antrag keine Antwort, bleibt die Zeile als «Ergebnis unbekannt» stehen und geht erst nach der Freigabe noch einmal hinaus. Eine Zeile, die der Benutzer während des Speicherns weiter bearbeitet hat, bleibt mit ihrer neuen Eingabe stehen, und ein Wechsel des Budgetjahres oder der Phase während des Speicherns lenkt keinen Antrag um.
    - Testlauf: Nach den Reparaturrunden führt der Lauf keine vollständige Schlussregression mehr aus, sondern den Nachlauf: Er führt nur die Tests aus, die auf dem jetzigen Quellstand noch nicht bestanden haben. Jedes Bestanden-Ergebnis trägt den Quellstand, auf dem es lief. Ein freigegebener Lauf beginnt bei unverändertem Quellstand weder einen neuen Lauf noch eine neue Aufnahme; bei geändertem Quellstand setzt er mit dem Nachlauf im selben Lauf fort. Die Aufnahme bleibt Pflicht für die Freigabe, und ein Quellstand, der sich während des Laufs ändert, verhindert sie.
    - Pipeline: Ein Push bricht die laufende Pipeline eines früheren Commits desselben Branches ab (`concurrency` mit `cancel-in-progress` bei Push). Ein von Hand gestarteter Lauf behält seine eigene Gruppe und wird nie abgebrochen.
    - Testlauf: `npm run test:js` und die anderen lokalen Gruppen sammeln die Playwright-Fälle für das Inventar in einem eigenen Container ohne Netz. Sie lesen und ändern den Stand der E2E-Stacks nicht mehr und scheitern deshalb nicht mehr an einem gespeicherten fremden Ersteller. Scheitert `--list`, nennt die Meldung den Ladefehler der Testdatei.

- 2026-11-05 **1.10.2**
    - Geschäftsdetail: Eine verzögerte Beschlussrücknahme erhält eine inzwischen neue Widgetwahl. Die anschliessende Speicherung übernimmt auch eine erneut gewählte identische Beschlussfassung. Überholte Prioritäts- und Zuständigkeitsantworten desselben Geschäfts setzen neuere Eingaben nicht zurück; während der Speicherung erfasste alte Nachladungen ersetzen keinen inzwischen bestätigten Stand.
    - Notizen: Bewusst bestätigte Texte und wiederhergestellte Fassungen behalten ihr ursprüngliches Ziel. Verzögerte Antworten erhalten neu geöffnete oder weiterbearbeitete Editoren; Fehler erhalten die Eingabe und die gewählte Fassung. Revisions-, Lösch- und Wiederherstellungsantworten verändern kein inzwischen geöffnetes anderes Objekt. Budgetnotizen verwerfen Entwürfe beim Tab- oder Jahreswechsel und beim Zuklappen erst nach Rückfrage; veraltete Leseantworten ersetzen keinen jüngeren Stand.
    - Geschäftsdetail: Verzögerte Lade- und Schreibantworten behalten ihre ursprüngliche Geschäfts-ID. Beschlüsse derselben Eingabesession aktualisieren ihre ursprüngliche Aktion; Votum-Timer und Archivieren erhalten Ziel und Text. Neuere Eingaben bleiben während älterer Antworten erhalten. Ein fehlgeschlagenes Votumspeichern verhindert das Archivieren.
    - Sitzungen: Verzögerte Erstellantworten erhalten inzwischen geöffnete Entwürfe auch desselben Typs. Alte Fehler und Abschlüsse verändern deren Eingaben, Fehlermeldung und Ladeanzeige nicht.
    - Zeitangaben: Auch die Verwaltung, das Erfassungsdatum eines Vorstosses und die Druckansichten von Votum und Budgetanträgen verwenden die lokale Browserzeitzone. Stand, Beschlusszeit und Druckzeit werden vor dem automatischen und manuellen Drucken lokalisiert; Sommer- und Winterzeit richten sich nach dem jeweiligen Zeitpunkt. Bestehende Traktandumsnotizen behalten ihren gespeicherten Inhalt und zeigen den lokalen Zeitpunkt. Die Verwaltung nennt die eigene Versionsnummer als Version.
    - Testfixtures: Private CLI-Kopien enthalten die benötigten Speicherhelfer; kontrollierte Docker-Gegenstellen schreiben die angeforderte CID-Datei. Die Prüfungen berücksichtigen konfigurierbare Image- und Containernamen, eigene Erstellungsnachweise und den direkten Composer-Audit-Aufruf. Die Tests prüfen im vollständigen Playwright-Dienst genau den Wartebefehl und verbieten einen zusätzlichen nginx-Befehl; die begrenzte Quellen-Testfrist gilt auch bei fehlgeschlagenem Aufräumen.
    - Testlauf: Vitest verwendet einen eigenen Filesystem-Modulcache unter `tests/.regression/vitest-module-cache`. Normale Forks-Transformkopien liegen dadurch auf dem Projektdateisystem; ausdrücklich vom Modulcache ausgeschlossene Module behalten ihren temporären Pfad.
    - Testlauf: Verwaltete Starts prüfen den vollständigen zusätzlichen Speicherbedarf mit 8GB Hostreserve und der lokalen Speichergrenze. Erfolgloses Warten verhindert den Start; unzureichendes gemeinsames Budget führt die Gruppen nacheinander aus. PHP, Composer, Image- und Quellenprüfungen erhalten begrenzte eigene Container. Ungültige Grenzen, OOM und Runtimefehler bleiben Fehler des Aufrufs; eigenes Aufräumen erhält fremde Ressourcen.
    - Testlauf: Private npnp-Phasen erhalten einen eigenen Git-Index mit den erfassten Quelldateien und Dateimodi. Git-Konfiguration, Hooks, Templates und Filter des Benutzerkontos bleiben beim Erzeugen des Index ausgeschlossen.
    - Testfixtures: Geschäftsdaten werden für jeden Fall neu angelegt; der Kommissionstest wartet auf die tatsächliche Bündelungsfrist. Die direkten CLI-Prüfungen verwenden ihre eigene Umgebung und erhalten ihre bisherigen Assertions.
    - Beispielkonfiguration: Die öffentlichen TURN- und Client-Push-Adressen verwenden den bereits verpflichtenden `HOST`-Wert.
    - Zeitangaben: Notizen, Aktionszeitleisten und Geschäftsdetails zeigen intern in UTC verarbeitete Zeitpunkte in der Zeitzone des Browsers. Auch «Eingetragen» in der Fragestunde verwendet den lokalen Tag. Sommer- und Winterzeit richten sich nach dem angezeigten Zeitpunkt. Reine Datumswerte, Sitzungstage und Fristen behalten ihren Kalendertag.
    - Testlauf: Das JavaScript-Inventar schliesst archivierte Quellkopien im Ausgabeordner `tests/.regression` aus. Die Originaltests bleiben in der Standardsammlung enthalten.
    - Testlauf: Verwaltete PHP-Tests verwenden reguläre Compose-Dienste und je tatsächlichem Aufrufer und eindeutigem Containernamen ein eigenes Projekt. Container und Netz tragen dieselbe Erstellerzuordnung. Die Queue erfasst das Projekt vor dem Teststart. Belegte Namen oder Projekte verhindern den Start; vorhandene fremde Ressourcen bleiben erhalten. Direkte Aufrufe und PHPUnit-Argumente behalten ihre bisherigen Vorgaben. Jeder PHP-Testcontainer erhält standardmässig höchstens 3GB RAM, keinen zusätzlichen Swap und eine CPU. Die Grenzen lassen sich über `PARLWIN_PHP_TEST_MEMORY_LIMIT` und `PARLWIN_PHP_TEST_CPUS` einstellen und gelten für den normalen Start und die genaue Auswahl.
    - Testlauf: Eine private Ablage unter `.claude/runs` im Projekt speichert Journal, Varianten und Ergebnisse auf dem Projektdateisystem. Git und sämtliche Docker-Kontexte des Projekts schliessen den Laufordner aus. Private Gruppen und ihre native PHP-Auswahldatei verwenden dieselbe gewählte Ablage. Der Gruppenaufrufer prüft und erzeugt die Ablage vor der Auswahldatei. Die bestehenden Pfadprüfungen, Dateirechte und äusseren Protokolle bleiben erhalten.
    - Tests: Ein aus der kontrollierten Parlamentsliste entfernter Eintrag wird erstmals als gelöscht markiert und bleibt mit seinen gespeicherten Angaben in der Datenbank. Der vorhandene Kontext-Browserfall verwendet zwei verschiedene Administratoren und prüft ihren gemeinsamen Sync-Lauf samt Fortschritt in beiden offenen Ansichten.
    - Testlauf: Auch die letzte Ausgabe eines Kindprozesses ohne Zeilenumbruch erscheint auf der Konsole. Fehlerdiagnosen und Exitcode bleiben erhalten.
    - Testlauf: Der tatsächliche Janus-Start wird vor der Nextcloud-Einrichtung geprüft. Containerzustand, Image-ID und vollständiges Janus-Log bleiben nach dem Stackabbau als Diagnose erhalten; vor dem Abbau entsteht eine weitere Aufnahme.
    - Testlauf: Direkte menschliche Stack-Aufrufe speichern einen lokalen Ersteller und verwenden die vorhandene Testsperre. Dienste, Netzwerke und Volumes werden vor Änderungen und Abbau zugeordnet; unbekannte Ressourcen bleiben erhalten. Ein fehlgeschlagener Abbau erhält seinen Stand für einen weiteren Versuch.
    - Testlauf: Der Oberflächenbau verwendet nur die nach erfolgreichem Create gespeicherte und über Erstellerlabels geprüfte Container-ID. Namenskollisionen verwenden und entfernen keinen vorhandenen Container; Cleanup-Fehler erhalten den Erstellungsnachweis. Verwaltete PHP-Starts weisen eine fehlende oder abweichende Queue-Zuordnung zurück.
    - Testlauf: Die vorhandenen Janus- und Talk-Prüfungen erhalten einen weiteren Talk-Anruf mit erzwungenem TURN-Relay. Beide realen Teilnehmer müssen Audio empfangen und tatsächliche Relay-Kandidaten verwenden; der gemeinsame Nextcloud-Worker entfernt die eigenen Benutzer und den Raum.
    - Testlauf: Die TURN-Prüfungen verwenden die gemeinsamen Nextcloud-Programme für echte UDP-/TCP-Nutzdaten, abgewiesene falsche Zugangsdaten und den Erhalt manueller TURN-Einträge nach erneuter Registrierung. Die Abschnitte prüfen die tatsächlichen Image- und Quelldateien vor der Ausführung und stellen die vorherige TURN-Liste wieder her.
    - Geschäfte: Leere Priorität und Zuständigkeit erscheinen im Ausdruck als «—»; gewählte Werte bleiben erhalten. Auf schmalen Geschäftskarten ist das Beschlussfeld sichtbar beschriftet und lässt sich über seine Beschriftung fokussieren.
    - Budget: Die vorhandenen HTTP-Endpunkte übernehmen Ziel-Typ und Zielbetrag des Pauschalantrags. Gespeicherte absolute Ziele bleiben nach erneutem Öffnen im Formular erhalten.
    - Tests: Ein tatsächlicher Browserfall legt zwei Pauschalanträge desselben Jahres an und prüft ihre kumulierten Einsparungen sowie den erhaltenen Stand nach Neuladen. Er entfernt anschliessend seine eigenen Datensätze über die vorhandene API.
    - Sicherheit: Der Docker-Workflow reicht ausschliesslich den benötigten Docker-Hub-Token weiter. Der Release-Aufruf erhält Leserechte auf den Repository-Inhalt; Image-Prüfung und Veröffentlichung bleiben erhalten.
    - Kommissionen: Der Hinweis zu fehlenden pendenten Geschäften steht anstelle der Geschäftsliste vor den Mitgliedern, auch beim Druck. Der Status im Hinweis verwendet innere Guillemets und den konfigurierten Kurznamen.
    - Bildaufnahme: Die geladene Sitzungsübersicht und die Kommissionen mit ausgeschaltetem Aktivfilter und geöffneten Mitgliedern erhalten eigene Aufnahmen in allen bestehenden Bildschirm- und Papierformaten.
    - Karten: Nachfolgende Einträge nutzen den Platz unter kürzeren Karten. Suche, Aufklappen und Breitenwechsel erhalten ihre Reihenfolge und Bedienung; gleich breite Budgetbereiche zeigen gleich breite Karten. Beim Druck kehren die Karten in den normalen Fluss zurück. Kommissions- und Personennamen erhalten ihre Wortgrenzen. Name und «Neues Geschäft» bleiben bei jeder Breite links und rechts oben in derselben Reihe; Kopf und Inhalt teilen dieselbe Kante.
    - Stadtratsbeschlüsse: «Dokumente (n):» und «Notizen (n):» verwenden dieselbe Feldbeschriftung wie die weiteren Angaben. Ein geschlossener Notizenbereich belegt im Druck keinen Platz; geöffnete gespeicherte Notizen und ihre Beschriftung mit der Zahl bleiben sichtbar.
    - Druck: Geschäfts-, Vorstoss- und Traktandenlisten behalten je verfügbarer Breite eine sichtbare Darstellung. Titelzellen bleiben im Tabellenfluss.
    - Betrieb: Standard- und Beispiel-Compose richten Client Push über das vorhandene Nextcloud-Basisimage ein. Der Integrationslauf prüft den tatsächlichen Selbsttest einschliesslich Redis, Datenbank und Rückverbindung. Die gemessene Versionswarnung von MariaDB latest bleibt dokumentiert.
    - Testlauf: Die App-Gruppenfreigabe erwartet Nextclouds tatsächlichen HTTP412-Sperrstatus und wartet bei der Wiederherstellung wieder auf HTTP200, bevor sie den WebSocket-Zugang erneut prüft.
    - Testlauf: Eine native PHP-Regression erfasst die tatsächlichen Exitcodes synchroner Kinder, ihre beiden Ausgaben und das Aufräumen des eigenen Watchers im Bootstrap-Wrapper.
    - Tests: Zwei tatsächliche PHP-Prozesse prüfen den gemeinsamen Redis-Cache und die wirksame exklusive Dateisperre samt Freigabe im vollständigen Integrationslauf.
    - Tests: Integrationsphasen führen ihre erfasste private Fassung des bestehenden Abschnittsskripts aus und prüfen deren Inhalt, Pfad und Dateimodus. Der gemeinsame Quellstand bleibt erhalten.
    - Testlauf: Der HTTP-Helfer der WebSocket-Appfreigabe gibt seinen cURL-Handle mit `unset` frei. Die PHP-Regression führt den tatsächlichen Freigabeschritt unter einem strengen Deprecation-Handler aus und prüft, dass keine starke Referenz zurückbleibt.
    - Testlauf: Die WebSocket-Appfreigabe wartet begrenzt auf die tatsächliche HTTP-Wirkung der Gruppenbeschränkung. Einzelabrufe erhalten die verbleibende Gesamtfrist; verspätete passende Antworten führen zum Fehler. Der eigene HTTP-Prozess endet vor Rückkehr des Helfers. Ausgangswerte, tatsächliche Statusmeldungen und die Wiederherstellung einschliesslich erneuter WebSocket-Zulassung bleiben prüfbar.
    - Betrieb: Standard- und Beispiel-Compose enthalten Talk-Signaling, NATS, Janus, TURN und Redis. Die Anleitung nennt öffentliche Adressen, Medienports und Firewall-Regeln. Ein optionaler HaRP-Daemon verbindet eine externe Docker Engine über TLS-FRP und erhält keinen lokalen Docker-Socket. Eigene Image-Tags folgen bei Version und Nextcloud-Linie automatisch der eigenen Projektversion.
    - Testlauf: Die Prozessmessung nach dem Austausch der Realtime-Quelle verwendet `/proc/1/exe` und benötigt keinen Eintrag für `node` in `PATH`. Fehlgeschlagene Aufrufe melden Exit-Code und `stderr`. Die Migrationsprüfung der Synchronisationsprotokollierung verwendet die konkrete Datenbankverbindung des offiziellen Nextcloud-Migrationsaufrufers. Die Prüfung des EreignisService und Mappers verwendet die öffentliche Schnittstelle für `IDBConnection`.
    - Live-Tests: Verbindungsfehler, HTTP-Fehler und leere Antworten führen zum tatsächlichen Abruffehler mit Adresse und Ursache. Gespeicherte Seiten ersetzen keine fehlgeschlagene Live-Antwort. Die sieben bestehenden Endpunktfälle bleiben erhalten; acht lokale cURL- und Stream-Fälle prüfen Fehler und erfolgreiche Inhalte.
    - Geschäfte: Überlappende Listenseiten führen jedes Geschäft einmal mit seinen aktuellen Angaben. Nach endgültigem Erstladefehler lädt ein relevantes fremdes Ereignis erneut den vollständigen Bestand. «Geschäfte», «Kommissionen» und «Sitzungen» zeigen Ladefehler mit «Erneut versuchen» und erhalten einen vorhandenen Bestand bis zum erfolgreichen Versuch.
    - Ansichten: Verspätete Budget-, Dokument- und Traktandenantworten ersetzen keinen jüngeren Stand und beenden keine neuere Ladeanzeige. Ein neuer Suchbegriff entfernt alte PDF-Treffer sofort. Beim Verlassen enden ausstehende Budgetfilter; verworfene Traktandenstände nehmen alte Antworten nicht wieder an. Erledigte, abgeschlossene und aufgehobene Geschäfte fehlen auch bei ausdrücklicher Kommissionszuweisung unter den pendenten Geschäften.
    - Testquelle: Zwei unabhängige Prüfungen verwenden den tatsächlichen Nextcloud-Client für eigene und fremde Weiterleitungen. Sie messen den vollständigen Beschluss, die Ablehnung vor dem fremden Zielabruf sowie eine anschliessende direkte Kontrolle mit Inhaltsvergleich und Zugriffsprotokoll.
    - PHP-Tests: Ein fehlender JUnit-Bericht oder ein nicht entfernter Testcontainer lässt einen zuvor erfolgreichen Aufruf scheitern. Der ursprüngliche Fehlercode bleibt erhalten, und die Meldung nennt Berichtziel oder Container. Signal- und EXIT-Behandlung entfernen denselben Container höchstens einmal. Die lesende Datenbank-Fixture erfüllt das aktualisierte Interface; ein eigener PHP-Kindprozess prüft ihre Klassendeklaration und Leseabfrage.
    - Testlauf: Die Dokumentprüfung liest Volltext mit echten Zeilenumbrüchen und Tabulatoren aus dem MariaDB-Client, während andere SQL-Aufrufe ihr Batchformat behalten. Text und Geschäfts-ID stammen aus derselben geordneten Auswahl. Ein fehlender Suchbegriff oder Treffer ohne das Ursprungsgeschäft beendet die Prüfung mit einer ausdrücklichen Fehlermeldung.
    - Echtzeit: Ein offenes Geschäft lädt seine Notizen auch nach abgebrochener oder fehlgeschlagener Synchronisation nach und erhält aktuelle Eingaben. Die Kommissionen bündeln Abschlussereignisse und behalten bei vertauschten Antworten den jüngsten Stand. Ein offener Verknüpfen-Dialog übernimmt neue und entfernte Geschäfte und erhält die Suche.
    - Vorstösse: Änderungen aller bearbeitbaren Angaben, Verknüpfen und Löschen stehen unter «Angaben geändert» mit Autor und alten und neuen Werten im Verlauf. Daten und Historie werden gemeinsam gespeichert. Bestehende Notizen bleiben erhalten; unveränderte Eingaben erzeugen keinen weiteren Verlaufseintrag. Verspätete Feldantworten erhalten inzwischen bearbeitete, gelöschte oder neu erfasste Notizen und alle bereits empfangenen Änderungsaktionen. Überlappende Speicheranfragen lassen den jüngsten Titel auch nach erneutem Öffnen bestehen. Ein inzwischen geöffneter neuer Vorstoss bleibt nach einer älteren Antwort ein ungespeicherter Entwurf.
    - Budget: Ein offener Importabschluss wird aus gespeicherten Daten auch bei einem Ausfall der Quelle beendet. Neuberechnung, Erfolgseintrag und Abschlusskennzeichen werden gemeinsam bestätigt; nach einem Rollback bleibt der Abschluss auch im Konfigurationscache offen. Die Echtzeitmeldung folgt nach dem Commit.
    - Protokoll: Abgebrochene Synchronisationen stehen genau einmal mit ihrem ursprünglichen Auslöser und einer Fehlermarkierung im Protokoll, auch wenn die App den Arbeitsprozess mit einem Signal beendet. Wiederholte Abbruchaufrufe und verspätete Abschlüsse erhalten den vorhandenen Eintrag; ein nachfolgender Worker bleibt davon getrennt. Fehlgeschlagene automatische Zuständigkeitszuweisungen zählen ebenfalls als Fehler des Laufs. Ein wartender Auftrag lässt sich bereits vor dem Prozessstart abbrechen. Ein verspäteter Worker startet nach dem Abbruch keinen neuen Lauf. Ein Fehler bei der Starterfassung erhält den bereits gespeicherten oder protokollierten Endstand desselben Laufs.
    - Testlauf: Direkte PHP-Beweisphasen erhalten den symbolischen Link zu den installierten Paketen als Laufzeitabhängigkeit ihrer eigenen Git-Wurzel. Die Liste der Quelldateien erfasst die Projektdateien, und die Prüfung der ausgeführten Quelle bleibt erhalten.
    - Testauswahl: JavaScript übergibt lange genaue Auswahlen als Datei in der geprüften Testablage. Eine zuvor 199'304Byte grosse Umgebungsvariable führte bereits beim Prozessstart zu `E2BIG`. PHPUnit erhält native Kennungen aus dem Inventar mit vollem Namensraum und Datensatz als reguläre Datei im unprivilegierten Container. Der Lauf erzeugt den Container, kopiert die lesbare Auswahl hinein und startet ihn erst danach. Er misst den tatsächlichen Container-Exit-Code und erhält JUnit-Bericht und Aufräumen. Der zuvor 54'652Byte lange reguläre Ausdruck ergab unter PHP 8.5.12 mit PCRE 10.49 bei `preg_match` den Rückgabewert `false` und «Internal error». Datei- und Datensatzauswahl bleiben erhalten; ein Bind-Mount ist dafür nicht nötig.
    - Testquelle: Auch die Listentitel «Budgets» erzeugen die Weisungsseiten der vorhandenen Jahrgänge. Vorhandene Novemberbriefe werden verlinkt und mit ihrem tatsächlichen PDF-Inhalt ausgeliefert. Der Vertrag prüft sechs Plural-Jahrgänge und die PDF von Teil B und Novemberbrief 2022 bytegenau.
    - Testlauf: Die Doppelprüfung bereitet Browser-Stack und Inventar erst für die erste Browserphase vor. Ein Aufbau- oder Inventarfehler bleibt für deren weitere Phasen erhalten; unabhängige PHP- und JavaScript-Phasen laufen davor und danach weiter und speichern ihre Ergebnisse.
    - Budget: Auch der geplante Hintergrundauftrag holt einen fehlgeschlagenen Budget-Abschluss mit oder ohne Novemberbrief nach. Hintergrundauftrag und Synchronisation können diesen Abschluss gegenseitig übernehmen; ein Budgetentwurf erhält dabei keinen Novemberbrief-Zusatz im Protokoll. Quellenprüfung, Import und Abschluss halten durchgehend dieselbe Jahressperre. Die Stadtratsbeschlüsse erhalten bei einem Schreibfehler den letzten durchgehend gespeicherten Fortsetzungspunkt, sodass der nächste Lauf keinen fehlgeschlagenen Beschluss auslässt.
    - Sitzungen: Aussenklick und Escape erhalten das Formular zum Anlegen. Das ✕ schliesst es und bewahrt den Entwurf je Sitzungstyp; «Abbrechen» verwirft nur diesen Entwurf. Beim Erstellen bleiben Sitzungstyp und Verknüpfung an den abgesendeten Stand gebunden; ein inzwischen geöffneter anderer Entwurf behält seine eigene Auswahl. Bei den Stadtratsbeschlüssen bleibt die Ladeanzeige bis zur jüngsten Antwort sichtbar. Der Dialog zum Verknüpfen eines Geschäfts unterscheidet Ladefehler von einer leeren Liste und lädt beim erneuten Öffnen nach einem Fehler neu.
    - Synchronisation: Ein Abbruch während paralleler Abrufe und ihrer Wiederholung erreicht den Arbeitsprozess. Fortsetzungspunkte bleiben auch bei einem Abbruch während des Starts erhalten. Die Stadtratsbeschlüsse setzen beim Schreiben nach dem gespeicherten Punkt fort und übernehmen Beschlüsse von überlappenden Listenseiten nur einmal. Antworten des vorigen Laufs verändern nach dem Start weder Fortschritt noch Bereichsfehler.
    - Testlauf: Schalter der Doppelprüfung übernehmen Ersatztexte mit Dollarzeichen wörtlich in die private Variante. Die Zeichen werden beim Austausch nicht als Platzhalter ausgewertet.
    - Testumgebung: Die Testbefehle von Docker Compose und Vitest laden keine dotenv-Dateien des Projektverzeichnisses automatisch. Ausdrücklich angegebene Testdateien und Prozessvariablen bleiben wirksam. Die Auswahl einzelner JavaScript-Fälle bindet Vitests native Namensfilter an die jeweilige Datei und erhält Reporter, Fehlermeldungen und bereits erfolgreiche Nachbarn. Eigene Root- und Konfigurationsargumente werden zunächst nativ aufgelöst; die tatsächlich gewählten Quellen werden vor dem Konfigurationsimport geprüft. Das erhält gültige Unterordner, Paketnamen und Kurzoptionen und verweigert fremde oder symbolische Konfigurationen.
    - Budget neu einlesen: Das vollständige neue Buch wird unter der Jahressperre geladen und geprüft, bevor bestehende Anträge, Notizen und Zahlen ersetzt werden. Löschen und Schreiben erfolgen gemeinsam in einer Datenbanktransaktion. Quellenfehler und eine belegte Jahressperre erhalten die bisherigen Daten, auch beim Kommandozeilenaufruf mit `--purge`.
    - Budget: Die Ansicht prüft den Novemberbrief anhand des zuletzt synchronisierten Stands und lädt dafür keine Quelldokumente. Die Synchronisation übernimmt vorhandene Korrekturen für alle importierten Budgetjahre und berechnet die Automatik neu; das manuelle Angebot verlangt 48 Stunden seit dem ersten bestätigten Fund. Die Prüfung zeigt ihren Fortschritt und beachtet den Abbruch vor dem Schreiben. Fehlende Budgetjahre werden nach dem 1. Dezember ihres Vorjahres nur noch von Hand eingelesen. Eine gemeinsame Sperre und eine Datenbanktransaktion schützen vor doppelten und teilweise gespeicherten Novemberbrief-Korrekturen. Nach einem Fehler holt der nächste Lauf die Neuberechnung und den Protokolleintrag nach, ohne die Korrekturen erneut anzuwenden.
    - Auslieferung: Die Vorlage setzt für PHP auf Kommandozeile und in Anfragen je 1024MB, für den PHP-Container 1280MB, MariaDB 384MB und Collabora 640MB. Ein negativer OOM-Zuschlag senkt die Wahrscheinlichkeit, dass der Kernel bei Speichermangel des Hosts MariaDB beendet. Die Anleitung nennt die Grenzen der gleichzeitigen Nutzung auf einem Server mit 1,9GB.
    - Geschäfte und Sitzungen: Auch das Öffnen eines Geschäfts und seiner Ablage lädt keine Dokumenttexte mehr. Die Traktanden einer Sitzung lesen ihre Geschäfte zusammen mit den Angaben für die Liste. Gelöschte Geschäfte bleiben an ihren Traktanden sichtbar; der Dokumenttext kommt beim Aufklappen.
    - Geschäfte: Die Ansicht erzeugt am Bildschirm jeweils die Tabelle oder die Karten und erhält beide bestehenden CSS-Bedingungen für Container- und Fensterbreite sowie die Druckdarstellungen. Zuständigkeits- und Beschlussoptionen unveränderter Geschäfte bleiben beim Öffnen und Ändern eines anderen Geschäfts bestehen.
    - Echtzeit: Beim Verbindungsaufbau prüft Nextcloud neben der Anmeldung auch die App-Freigabe des Benutzers. Die Gruppenbeschränkung der App gilt damit auch für neue WebSocket-Verbindungen. Eine eigene Authentifizierungsadresse bleibt möglich und übernimmt beide Prüfungen.
    - Sicherheit: Die Adresse der Parlamentsquelle wird vor der ersten Anfrage geprüft. Benutzer, Passwort, Abfrage und Anker in der Adresse werden ohne Ausgabe ihres Inhalts abgewiesen. Der Echtzeit-Dienst installiert festgelegte Abhängigkeiten aus seiner eigenen Lockdatei; die vollständige Regression prüft auch deren Sicherheitshinweise und die tatsächlich installierte Fassung.
    - Entwicklung: ESLint prüft JavaScript und Vue mit einer vorhandenen Projektkonfiguration und läuft regulär in der vollständigen Regression. Die Prüfung erhält die deutschen Komponentennamen und das gemeinsam gehaltene Antragsformular. Doppelte Datenfelder, ungenutzte Importe und gleichwertige, unnötige Escape-Zeichen sind korrigiert. Direkte E2E- und Playwright-Aufrufe verwenden dasselbe Inventar und Journal mit Bereich und Wiederaufnahme; die vorhandene Abschnitts-, Projekt- und Namensauswahl bleibt wirksam.
    - Verwaltung: Nach dem Ende einer Synchronisation bleibt deren Abschluss-, Fehler- oder Abbruchmeldung stehen, während der Arbeitsprozess aufräumt. Eine verspätete Antwort auf den Abbruch ersetzt die Meldung des beendeten Laufs nicht mehr. Der Server speichert den Abbruchwunsch, bevor er dem Arbeitsprozess das Signal gibt.
    - Entwicklung: Eine gezielte Prüfung von PHP, JavaScript, Compose oder Abhängigkeiten startet keine Nextcloud-Instanz und synchronisiert keine Testdaten. Sämtliche Fälle werden vorab ins Inventar aufgenommen. Die einzelnen Gruppenbefehle für PHP, JavaScript, Compose und Images verwenden dasselbe Journal mit Auswahl und Wiederaufnahme; offene gewählte Fälle verhindern einen erfolgreichen Abschluss. Eine Betriebssystem-Sperre verhindert gleichzeitige Schreiber. Die Warteschlange erkennt die Container des Laufs an ihrem Aufrufer.
- 2026-11-05 **1.10.1**
    - Auslieferung: **die Images für Nextcloud 33, 34 und 35 entstehen wieder**. Mit 1.10.0 erzeugt der Bau auf GitHub die Zweige `nc33`, `nc34` und `nc35` nach jedem Push auf master selbst, und dafür ruft er `./create-branches.sh` auf. Das Skript war in git nicht ausführbar, der Schritt brach mit «Permission denied» ab, und für 1.10.0 entstanden nur die Images von master. Jetzt ist das Skript ausführbar, und `example/docker-compose.yml` zieht die Tags `…-v1.10.1`
- 2026-11-04 **1.10.0**
    - Geschäfte: **die Liste lädt die amtlichen Dokumente ohne ihren Text**. Am 03.11.2026 belegte die erste Seite von 1000 Geschäften 362'176KB Speicher auf dem Server, weil jedes Dokument mit seinem ganzen Text kam; der Kernel beendete darauf die Datenbank, und die Instanz stand von 20:04 bis 20:53 UTC still. Jetzt nennt die Liste von jedem Dokument Titel, Kategorie, Datum, Seitenzahl und ob sein Inhalt gelesen ist. Den Text lädt die Ansicht erst beim Aufklappen, und nur den Text dieses einen Dokuments. Beschlüsse und Zuständigkeiten liest der Server für 500 Geschäfte mit je einer Abfrage statt mit drei Abfragen je Geschäft
    - Geschäfte, Kommissionen, Sitzungen: **eine Liste der Geschäfte für alle drei Ansichten**. Bisher lud jede Ansicht die ganze Liste selbst, und jedes Ereignis lud sie in jeder Ansicht noch einmal. Jetzt kommt sie einmal, ein Wechsel der Ansicht lädt nichts, und eine Änderung durch ein anderes Mitglied lädt nur das geänderte Geschäft; ein gelöschtes verschwindet aus der Liste. Nach einer Synchronisation kommen nur die Geschäfte, die sie angelegt, geändert, wieder aufgenommen oder zugewiesen hat, und die, deren Dokumente sie neu gelesen hat; bricht sie ab oder scheitert sie, kommen die, die sie bis dahin geändert hat. Die ganze Liste kommt neu, wenn sich eine Fraktionssitzung ändert oder eine Meldung kein Geschäft nennt
    - Auslieferung: **zu viel Arbeit in PHP legt die Datenbank nicht mehr still**. Füllte PHP den Speicher des Servers, beendete der Kernel bisher die Datenbank, und die ganze Instanz stand still, bis jemand sie von Hand startete. Jetzt hat PHP in der Compose-Datei der Auslieferung eine eigene Obergrenze von 1280MB (`PHP_FPM_MEM_LIMIT`), und an ihr endet nur ein Prozess von PHP. Höchstens acht Anfragen arbeiten gleichzeitig in PHP (`MAX_REQUEST_WORKERS`, bisher 100), und jeder Dienst startet nach einem Absturz und nach einem Neustart des Servers von selbst wieder (`RESTART_POLICY`). Die Vorlage der Umgebungsvariablen nennt jede Variable des Stacks mit ihrem Standard und ihrer Wirkung
    - Sicherheit: **die npm-Pakete der ausgelieferten Oberfläche haben keine gemeldete Lücke mehr**. Vorher waren 46 Pakete betroffen, eines davon kritisch und 13 hoch eingestuft. Geschlossen ist unter anderem eine Lücke im Textfeld der Notizen, über das eingefügter Inhalt Code ausführen konnte, und eine in der WebDAV-Anbindung, über die ein Suchmuster den Browser blockieren konnte. Offen bleiben Hinweise in den Werkzeugen der Entwicklung, die in keinem ausgelieferten Image stecken; sie stehen in CONTRIBUTING unter «Sicherheit»
    - Sicherheit: **die PHP-Bibliotheken des Images sind festgehalten und geprüft**. Der Bau installiert festgehaltene Fassungen aus der Lockdatei, die mindestens zwei Wochen alt sind, und die Sicherheitsprüfung von Composer meldet für sie keine Lücke. Werkzeuge der Entwicklung wie PHPUnit gelangen nicht mehr ins Image, auch wenn es auf einem Rechner der Entwicklung gebaut wird
    - Sicherheit: **die Synchronisation fragt Webseiten nur über http und https ab und folgt einer Weiterleitung nur innerhalb derselben Webseite**; eine Weiterleitung auf einen anderen Rechner fragt sie gar nicht erst an. Bei den Stadtratsbeschlüssen gilt die eingestellte Adresse der Stadt als Grenze, und eine eingestellte Adresse mit Benutzer, Passwort, Abfrage oder Anker hält diesen Bereich mit einer Meldung an
    - Protokoll: **jede Synchronisation steht im Protokoll, auch die mit «Jetzt synchronisieren» gestartete**. Der Eintrag nennt, wie viele Einträge neu und geändert sind, wie viele nicht gespeichert wurden und welcher Bereich nicht gelesen werden konnte; ein Lauf mit solchen Fehlern trägt ein ✕. Als Auslöser steht die Benutzer-ID des Administrators. Bisher stand ein Lauf von Hand nur dann im Protokoll, wenn der Server keinen eigenen Prozess für die Synchronisation starten konnte
    - Entwicklung: **die Werkzeuge der Entwicklung haben keine hoch eingestufte Lücke mehr**. Von 59 Hinweisen der Sicherheitsprüfung von npm bleiben 35, keiner davon hoch. Sie gehen auf `minimatch` und `glob` zurück, für die es noch keine behobene Fassung gibt, die zwei Wochen alt ist, und auf `elliptic`, das in keiner Fassung behoben ist. Ein eigener Befehl legt die Versionen der Pakete mit derselben npm-Fassung fest, mit der das Image gebaut wird, weil npm 9 an diesen Abhängigkeiten scheitert
    - Entwicklung: **die Vorlage der Umgebungsvariablen für die Entwicklung sagt, welche Variablen der Stack an einen Container weitergibt**. Die Variablen der Synchronisation und der Dokumente hatten dort ohne Hinweis keine Wirkung. Von ihnen nennt die Vorlage die Zeitgrenzen der Abrufe, mit dem Hinweis, wo sie einzutragen sind; die Bedienungsanleitung nennt alle und sagt, wo sie einzutragen sind
    - Neu: **die Stadtratsbeschlüsse**, eine eigene Ansicht zwischen «Kommissionen» und «Vorstösse». Jede Karte zeigt Nummer, Titel, die Daten «Beschlossen» und «Veröffentlicht», das Departement, die Sitzung und die amtlichen Dokumente, dazu einen Pfeil auf den Beschluss bei der Stadt. Die Suche greift auf Nummer, Titel, Departement und Sitzung, und zwei Auswahllisten grenzen auf ein Departement und auf ein Jahr ein. Jeder Beschluss trägt Notizen der Fraktion, mit derselben Notizenliste wie das Geschäft und der Vorstoss. Die Synchronisation holt die Beschlüsse von der Webseite der Stadt und liest die 120 jüngsten; im Entwicklungs-Stack lässt sich eine andere Zahl von Listenseiten mit je zwölf Beschlüssen einstellen. Antwortet die Webseite der Stadt nicht, läuft die übrige Synchronisation zu Ende, und das Protokoll nennt die Adresse und den Fehler. Fehlt die Seite eines einzelnen Beschlusses, behält er seine Dokumente und sein Datum der Veröffentlichung
    - Entwicklung: **ein abgebrochener Testlauf lässt keinen Container zurück**. Die Testläufe des Servers entfernen ihren Container jetzt auch dann, wenn der Lauf von aussen beendet wird. Am 29.10.2026 standen vier beendete Container bis zu zwei Tage auf dem Rechner; sie gehörten zu den 18 Containern, die seinen Speicher füllten
    - Entwicklung: **ein abgebrochener Testlauf setzt fort, statt von vorn zu beginnen**. Der Testlauf baut einen Stack für Chromium und, wenn der Speicher des Rechners reicht, einen zweiten für Firefox, hält jeden Test in einem Journal fest und beginnt nach einem Abbruch beim unterbrochenen Test. Nach roten Tests führt er nur diese aus, dazu die Tests, auf denen ein roter aufbaut, und ein roter Komponententest läuft allein statt mit seiner ganzen Gruppe. Erst eine vollständige Schlussregression gibt frei. Sie schliesst die Bilder des Design-Laufs ein, die erst nach dem Urteil über die Tests entstehen, und die Prüfung der PHP-Abhängigkeiten auf gemeldete Lücken
    - Verwaltung: **nach «Synchronisierung abbrechen» bleiben «Abbruch angefragt...» und der gesperrte Knopf stehen, bis die Synchronisation endet**. Bisher sprang die Meldung bis zum Aufnehmen des Signals zurück auf «Synchronisiere...», als wäre der Klick nicht angekommen, in Firefox zwanzig Sekunden lang, und der Knopf wurde wieder frei; ein zweiter Klick schickte den Abbruch noch einmal. Kommt der Abbruch nicht beim Server an, meldet die Seite den Fehler, und die nächste Meldung des Laufs gibt den Knopf wieder frei
    - Verwaltung: **ein Bereich, den die Synchronisation nicht lesen konnte, steht mit seiner Meldung unter der Statuszeile**, etwa die Stadtratsbeschlüsse, wenn die Webseite der Stadt nicht antwortet
    - Sitzungen: **wenn jemand anderes während der Sitzung etwas eingibt, bleibt die Traktandentabelle stehen**. Bisher verschwand sie bei jeder Eingabe hinter «Traktanden laden...», und bei langsamer Leitung stand sie erst Sekunden später wieder da. Geladen wird jetzt im Hintergrund und nur, was sich geändert hat, etwa die Notizen des einen Traktandums statt der ganzen Sitzung samt den Notizen aller Traktanden; das Fenster, das gespeichert hat, lädt nichts nach. Auch die Kommissionen bleiben nach einer Synchronisation stehen
    - Kommissionen: **ein Knopf «Neues Geschäft» an jeder aktiven Kommission**. Er öffnet dieselbe Maske wie «+ Eigenes Geschäft» in der Ansicht «Geschäfte», mit dieser Kommission schon im Feld, und nach dem Speichern bearbeitet dieselbe Maske das neue Geschäft. Bisher führte der Weg über die andere Ansicht und die Auswahl der Kommission von Hand
    - Alle Ansichten: **die beiden Griffe am Kopf der Seitenleiste stehen als Paar**. Bei offener Leiste stehen sie rechtsbündig an ihrem Rand, bei zugeklappter rückt das Paar nach links, bis der linke Knopf am Bildrand steht. Vorher ragten sie 42 Pixel in den Inhalt und zugeklappt 26 Pixel aus dem Bild
    - Alle Ansichten: **die Liste eines Filterfeldes wächst mit ihren Einträgen**. Wer am Telefon «Departement» antippte, solange das Budget noch lud, bekam die leere Liste, und sie behielt deren Höhe, als die Departemente ankamen. Im Bild stand dann nur ein Streifen des ersten Departements
    - Alle Ansichten: **der Vollbild-Knopf steht bei jeder Schirmhöhe**. Bisher erschien er nur auf einem Schirm von höchstens 56rem Höhe
    - Budget: **ein Antrag auf Zielwerte zeigt den geänderten Zielwert dort, wo sonst der Betrag steht**, in der Antragsübersicht und im Antrags-PDF. Bisher blieb die Betragsspalte leer oder stand auf null, und die Zielwerte hingen am Ende der Begründung. Trägt ein Antrag Zielwerte und einen Betrag, bleibt der Betrag in seiner Spalte, und die Zielwerte folgen der Begründung
    - Budget: **die Seite im Budgetbuch steht jetzt auch im Tab «Personalbestand» und in der Grafik**, auf der Karte neben der Produktegruppe, in der Grafik im Hinweistext des Kreises, in beiden Masseinheiten
    - Auslieferung: **jeder Docker-Tag trägt seine Version mit führendem `v`**. Aus `nginx-1.9.9` wird `nginx-v1.10.0`, gleich wie der Git-Tag derselben Auslieferung und gleich wie die Tags der Nextcloud-Linien (`nginx-nc35-v1.8.18`). Die Compose-Datei der Auslieferung zieht diesen Tag statt des rollenden, sodass ein Neustart dieselbe Fassung holt
    - Auslieferung: **nach jedem Push auf `master` baut GitHub auch die Linien `nc33` bis `nc35` neu**, aus genau dem Commit dieses Pushes, für amd64 und arm64. Bisher trugen die Linien den Stand, den das Skript zuletzt von Hand geschoben hatte
    - Auslieferung: **ein früheres Release bekommt die Korrekturen seiner Basis unter seinen eigenen Tags**. Ein Git-Tag `v<X.Y.Z>-<n>` baut das Release `v<X.Y.Z>` neu und veröffentlicht es als `php-fpm-v<X.Y.Z>`, `nginx-v<X.Y.Z>` und `realtime-v<X.Y.Z>`. So tragen `php-fpm-v1.7.35` und `php-fpm-v1.8.18` seit dem 31.10.2026 PHP 8.5.12 auf Nextcloud 34, für amd64 und arm64; vorher PHP 8.5.9
    - Auslieferung: **`BIND_ADDRESS` beschränkt die Ports 80 und 443 auf eine Adresse des Servers**. Ohne Angabe erscheinen sie wie bisher auf allen Adressen, IPv4 und IPv6; mit `BIND_ADDRESS=127.0.0.1` nur noch auf dem Server selbst
    - Entwicklung: **`BIND_ADDRESS` beschränkt den Entwicklungsport auf eine Adresse des Rechners** (Standard 29824). Ohne Angabe erscheint er wie bisher auf allen Adressen, IPv4 und IPv6
    - Entwicklung: **eine Architekturbeschreibung**: Dienste, Bausteine der App, Synchronisation, Linien und Entscheidungen, mit Diagrammen

- 2026-10-26 **1.9.9**
    - Budget: **eine Position lässt sich über ihr Budget hinaus kürzen**. Wer mehr streicht, als sie kostet, will aus ihr Ertrag statt Aufwand machen. Bisher wies der Server einen solchen Antrag ab, und im Browser stand «Antrag speichern fehlgeschlagen: Request failed with status code 500». Der beeinflussbare Anteil ist die Orientierung und keine Sperre; die einzige harte Grenze bleibt die automatische Pauschalverteilung, die nur auf den beeinflussbaren Aufwand verteilt
    - Alle Ansichten: **jeder Fehler im Server wird zu einer Meldung, die man lesen kann**. Die Meldung nennt den Grund im Klartext, bei einem fehlenden Eintrag den Hinweis auf das Neuladen und bei einem unerwarteten Fehler eine achtstellige Kennung, unter der die Einzelheiten im Protokoll der Nextcloud-Installation stehen. «Request failed with status code 500» erscheint nie mehr

- 2026-10-25 **1.9.8**
    - Budget: **der Hintergrundauftrag liest ein Budgetjahr je Lauf neu ein**. Mit allen Jahren in einem Lauf stand der Hintergrund von Nextcloud minutenlang still, und die Synchronisation kam erst danach
    - Alle Ansichten: **der Vollbild-Knopf ist derselbe Knopf wie der Griff daneben**. Er ist dieselbe Komponente im selben Behälter mit demselben CSS und stand vorher als eigene Fläche daneben
    - Budget: **die Anträge gibt es auch als Tabelle**. «Excel in die Dateien» legt sie unter «Fraktion/50_Budget/<Budgetjahr>» ab und nennt den Pfad, «Excel herunterladen» gibt dieselbe Datei direkt. Die Tabelle hat eine Zeile je Antrag, Betrag, Stellen, Prozent und Buchseite als Zahl und eine Kopfzeile mit Filter. Damit lässt sich die Liste sortieren, filtern und summieren. Auswahl und Reihenfolge sind dieselben wie im PDF
    - Budget: **im PDF stehen die drei neuen Antragsarten mit Namen**. Ein Antrag auf einen Verpflichtungskredit stand ohne Departement und mit der internen Kennung «12|3000.1» als Position da; das Bewilligungsorgan stand als Betrag 0. Dazu nennt das PDF jetzt die Seite im Budgetbuch
    - Budget: **drei Antragsarten, die bisher fehlten**, auf einen einzelnen **Verpflichtungskredit** (das Jahresprogramm eines Vorhabens), auf das **Departementssekretariat** (sein Aufwand steht in Teil A vor der Umlage auf die Produktegruppen) und auf das **Bewilligungsorgan** eines Kredits (ein Antrag ohne Betrag). Alle drei kommen in den Drehbüchern der Budgetberatungen vor
    - Budget: **der Tab «Personalbestand» hat denselben Detail-Knopf wie die Globalbudgets**, mit der Zahl der Zielvorgaben, in derselben Aktionszeile wie «+ Antrag»
    - Budget: **die Begründung eines Antrags ist formatierter Text**. Im Antragsformular, im Pauschalantrag und in der Erfassungstabelle steht dieselbe mehrzeilige Komponente wie bei den Notizen, und die Begründung erscheint formatiert auf der Karte, in der Antragsliste und im PDF
    - Alle Ansichten: **ein Knopf führt auf flachem Schirm ins Vollbild**, neben dem Griff der Seitenleiste, nur dort sichtbar, wo er etwas bringt und der Browser ihn unterstützt. Er nimmt die Adressleiste und die Schaltflächen des Browsers weg
    - Alle Ansichten: **die Navigationsleiste scrollt, wenn ihr Inhalt nicht auf den Schirm passt**. Auf dem Tablet quer standen die Filter ab «Budgetjahr» unerreichbar unter dem unteren Rand
    - Budget: **ein verbesserter Einleser liest bereits gelesene Bücher von selbst neu**, ohne dass ein Antrag, eine Notiz, ein Dokument, ein Entscheid oder eine Pauschalverteilung der Fraktion verloren geht oder sich verschiebt
    - Budget: **der beeinflussbare Anteil steht unter jedem Betrag**. Gebundene Kosten, interne Verrechnungen und beeinflussbare Kosten sind je Zeile eingestuft, je Produktegruppe und über das ganze gefilterte Budget summiert. Die **automatische Pauschalverteilung verteilt nur noch auf den beeinflussbaren Anteil** und kürzt eine Position höchstens um ihn; alles andere bleibt Orientierung und sperrt nichts
    - Budget: **jede Produktegruppe nennt ihre Seite im Budgetbuch**, auf der Karte, im Vollbild und in der Antragsliste
    - Neu: **`PARLAMENTSBETRIEB.md`**, die Regeln des Parlamentsbetriebs für die Arbeit im Rat: Vorstösse, Kommissionen, Informationsbeschaffung, Budgetverfahren, Fragestunde, Sitzung
    - Budget: **ein zweiter Pauschalantrag im selben Jahr lässt sich anlegen**. Die Tabelle liess je Budgetjahr nur einen zu, und «+ Pauschalantrag» endete beim zweiten mit einem Fehler
    - Budget: **die Karte des Departementssekretariats steht nur noch bei den Globalbudgets**. Beim Personalbestand stand ein Betrag in Franken zwischen lauter Stellen
    - Alle Ansichten: **auf flachem Schirm steht die Anwendung wieder da**. Auf jedem Schirm bis 56rem Höhe, also auf jedem Laptop, war der Inhaltsbereich auf einen Streifen zusammengefallen und die Navigationsleiste lag darüber; zu sehen war der blaue Hintergrund. Ursache war die fehlende Einheit an der Null, mit der die Anwendung den Rand unten wegnimmt
    - Budget: **jede Zielvorgabe trägt ihren Namen**. Bei Schutz und Intervention (470) standen in den Büchern 2025, 2026 und 2027 je zwei Vorgaben ohne Bezeichnung da, weil das Buch die Messgrösse selbst nummeriert («2.4 Alle gemeldeten Berufsunfälle SIW in %») und ihre Werte auf eine eigene Zeile setzt
    - Budget: **drei weitere Fälle gleich benannter Zielvorgaben behoben**: Stadtentwicklung (eine Vorgabe, die das Buch mit «Bericht» misst), Städtische Museen (Gliederung über den Beschreibungssatz statt über Nummern) und Amt für Baubewilligungen (Label «Messung:» ohne den Zusatz «/ Bewertung»)
    - Budget: **Notizen auf jeder Ebene**, zum ganzen Budgetjahr, zu jedem Tab und zu jedem Departement, mit derselben Notizenliste wie überall. Bisher trug nur der einzelne Antrag Notizen
    - Budget: **ein Antrag trägt Dokumente**. Sie lassen sich ansehen, anlegen und hochladen wie am Geschäft, am Vorstoss und an der Sitzung und liegen unter «Fraktion/50_Budget/<Budgetjahr>»
    - Budget: **viele Anträge in einer Tabelle erfassen**: eine Zeile je Antrag, die gemeinsamen Angaben einmal darüber, die Eingabetaste öffnet die nächste Zeile
    - Budget: **Anträge aus einer Tabellendatei übernehmen**: Vorlage herunterladen, `.csv` oder `.xlsx` hochladen, Vorschau mit dem Befund je Zeile, dann übernehmen
    - Budget: **jeder Benutzer dieser Nextcloud steht als Antragsteller zur Wahl**. Wer der Fraktion angehört, ohne im Parlament zu sitzen, konnte sich nicht wählen
    - Alle Ansichten: **auf flachem Schirm bleibt mehr Platz für den Inhalt**. Der Rand von Nextcloud fällt weg, die Abstände rücken eine Stufe zusammen, der Budgetkopf zeigt nur die Differenz (mit einem Griff für die beiden anderen Zeilen), die Pauschalanträge starten zugeklappt, und die Kopfleiste weicht beim Blättern nach unten
    - Budget: **zwei Zielvorgaben mit derselben Messgrösse heissen verschieden**. Bei den Immobilien standen «Wohnliegenschaften», «Gewerbeliegenschaften» und «Restaurantbetriebe» je zweimal da, einmal mit Soll 1.00 und einmal mit 2.31, 2.98 und 2.38. Das Buch gliedert sie in die minimale und die durchschnittliche Nettorendite, und dieser Teil des Namens steht jetzt im Formular, auf der Karte, in der Antragsliste und im PDF. Ein Antrag auf die eine traf vorher die andere
    - Alle Ansichten: **eine Karte bleibt in ihrer Spalte**. Mit offenem Antragsformular war sie breiter als ihre Spalte im Kartenraster und stand in der rechten Spalte über den Fensterrand hinaus: «Betrag CHF», «Betrag %» und jedes Feld «neuer Soll» waren abgeschnitten
    - Budget: **ein Antragsteller steht mit Vorname und Nachname**. In der Auswahl und auf jedem Antrag stand nur der Nachname
    - Budget: **eine Zielvorgabe, die das Buch mit «Bericht» statt mit Zahlen misst, zählt als Wert**. Bei Stadtentwicklung (142) standen die vier Messgrössen des Ziels 2 «Quartiermanagement und Integrationsförderung» unter Ziel 1, und «Anteil Ressourcen in Projekten (in %)» stand dort zweimal
    - Alle Ansichten: **im Kopf einer Karte steht keine leere Fläche mehr**. Auf dem Tablet hochkant und auf jedem Telefon klaffte zwischen dem Titel und dem Betrag eine leere Fläche von 192 Pixeln über die ganze Kartenbreite
    - Budget: **auf dem Telefon steht jedes Feld des Antragsformulars auf einer eigenen Zeile**. Zu zweit nebeneinander blieb vom Namen des Antragstellers «D⋯ Review»
    - Budget: **ein Antrag auf Zielwerte zeigt die Zielwerte**. Auf der Karte der Produktegruppe und in der Antragsliste stand nur die Begründung; wer den Antrag stellt, sah nicht, worüber er abstimmen lässt. Je Änderung steht jetzt die Messgrösse, der heutige Soll und der beantragte, im PDF ebenso
    - Alle Ansichten: **ein Filterfeld lässt sich am Telefon bedienen**. Tippt man es an, fährt die Bildschirmtastatur hoch und nimmt die halbe Fläche; die Liste öffnete sich trotzdem nach unten und stand dahinter. Sie bleibt jetzt im sichtbaren Teil, auch wenn das Feld selbst hinter der Tastatur liegt, und wird auf dessen Höhe gekürzt
    - Budget: **die Übersicht verdeckt am Telefon nichts mehr**. Sie füllt dort den ganzen Bildschirm und lag als haftender Block über den Bedienelementen darunter, die dadurch keinen Klick annahmen. Haften bleibt die Tab-Leiste
    - Alle Ansichten: **ein Knopf im Kopf behält seine Beschriftung**. Am Telefon standen «Budget neu einlesen» und «+ Neu» als «B·» und «-» da
    - Budget: **unter «Differenz» steht am Telefon keine Beschriftung ohne Wert**
    - Budget: **die Bezeichnung eines Investitionskontos steht für sich**. Sie trug die Zahlen und das Statuszeichen der Zeile mit sich («Grundstücke 0 24'738'420 V»)
    - Alle Ansichten: **nichts geht über den Bildschirm hinaus**. Was nicht nebeneinander passt, bricht um und macht die Seite höher, und kein Behälter scrollt mehr zur Seite. Am Telefon war die Jahresreihe eines Investitionsvorhabens nach «Plan 2027» abgeschnitten, und der Kopf einer Karte war breiter als die Karte. Auf dem Telefon wird die Schrift der Zahlentabellen kleiner, dafür steht die ganze Tabelle da
    - Alle Ansichten: **ein offenes Detail druckt als Blatt**. Die Abdeckung hinter dem Fenster stand als dunkelgraue Fläche auf jeder Seite, dreimal dasselbe Bild mit dem Fenster in der Mitte, und das A4 des Investitionsdetails trug 190 Seiten, weil die ganze Liste dahinter mitdruckte. Jetzt steht das Detail allein auf einem weissen Blatt
    - Budget: **die Jahresreihe eines Investitionsvorhabens liest sich**. Die erste Spalte nahm 40% der Breite, am Telefon schoben sich die Spaltentitel übereinander, und über der Zeile lag ein graues Band, in dem die Spalte des Budgetjahres als einzige hell stand
    - Budget: **die Kontotabelle eines Investitionsvorhabens schliesst mit ihrem Total**. Der bewilligte Kredit darüber ist die Summe dieser Konten, und wer das nachrechnen wollte, brauchte dafür das PDF des Budgetbuchs
    - Budget: **die beiden Zahlen eines Investitionsvorhabens heissen verschieden**. «Gesamtkosten» stand auf der Karte für die Summe der ausgewiesenen Jahre und im Detail für den bewilligten Kredit, mit verschiedenen Werten. Die Summe heisst jetzt überall «Summe der Jahre» und rechnet auch die Planjahre mit, der freigegebene Betrag überall «Bewilligter Kredit», und er steht auch im Detail
    - Budget: **die Grafik zeigt auf Wunsch den Stellenplan**. Über den Kreisen steht ein Umschalter «Franken / Stellen». Auf «Stellen» misst die Kreisfläche die Stellen je Departement und Produktegruppe, und die Farbe sagt die Richtung gegenüber dem Vorjahr: rot, wo Stellen dazukommen, grün, wo welche wegfallen, grau, wo sich nichts bewegt hat. Beim Überfahren stehen die Zahlen dahinter: Stellen des Jahres, Vorjahr und Veränderung
    - Betrieb: **die Adresse der Datenquelle ist einstellbar** (`PARLWIN_QUELLE_BASE_URL`). Leer heisst sie die Webseite des Parlaments, wie bisher
    - Entwicklung: **der Testlauf fragt die Webseite des Parlaments nicht mehr ab**. Er bringt seine eigene Quelle mit, einen Dienst im Compose, der die gespeicherten Seiten und PDF ausliefert. Vorher holte jeder Lauf 1236 Detailseiten von der Webseite des Parlaments
    - Geschäfte: **der Name in der Spalte «Zuständig» bricht an den Trennstellen**, nicht mitten im Wort; dasselbe bei den Kommissionen auf dem Telefon, wo ein langer Titel mitten im Wort umbrach
    - Geschäfte: **die Spalte «Status» ist so breit wie ihr längstes Wort**. Sie war auf zweieinhalb Zeichen geschrumpft, und «Bei der Aufsichtskommission pendent» stand darin als sieben getrennte Zeilen, die jede Zeile der Tabelle hoch machten, während die Spalte «Titel» zur Hälfte leer blieb
    - Geschäfte: **der Titel hört bei der Lesebreite auf**. Auf einem breiten Schirm nahm er die halbe Tabelle, ohne sie zu füllen, und die vier rechten Spalten standen im letzten Viertel. Was er nicht braucht, bekommt die Spalte «Beschluss», in die der Anwender selbst schreibt
    - Kommissionen: **der Ausdruck zeigt die Mitglieder**. Am Schirm ist die Liste eingeklappt, und eingeklappt heisst, dass sie gar nicht im Dokument steht; auf dem Papier stand «Mitglieder (12):» und darunter nichts. Der Druck klappt jetzt auf und gibt danach den Zustand zurück
    - Geschäfte: **die beiden Felder einer Karte sehen gleich aus**. «Priorität» stand auf drei Vierteln der Breite neben einem «Beschluss» auf voller, und seine Beschriftung trug eine andere Schrift als «Typ» und «Datum» darüber
    - Mitglieder: **die Kommissionen einer Karte lesen sich als Inhalt**. Sie standen in Grossbuchstaben und in der Farbe der Beschriftung, genau wie das Wort «Kommission» darüber
    - Alle Ansichten: **die Schweizer Anführungszeichen «…»** statt der deutschen „…“; auf einer Kachel standen beide Formen nebeneinander
    - Kommissionen: **eine kurze Karte läuft nicht mehr leer** bis zur Höhe der längsten
    - Alle Ansichten: **Drucken ist gestaltet**. Die Kopfleiste von Nextcloud und die Bedienelemente stehen nicht auf dem Papier, der Inhalt nimmt die ganze Breite, Flächen drucken ohne Vollton, ein Titel wird nicht abgeschnitten, und eine Zeile, eine Karte und ein Antrag bleiben zusammen. Am gedruckten Blatt kamen vier Stellen dazu: Der Hintergrund von Nextcloud lief als blauer Strich über den rechten Blattrand, jede Karte brach beim Seitenwechsel mitten durch, weil die Behälter darüber fest positioniert sind und am Seitenumbruch nicht teilnehmen, unter «Priorität» stand ein leerer Kasten, und der Pfeil zum Aufklappen druckte mit

- 2026-10-23 **1.9.7**
    - Sicherheit: **der Bau prüft im fertigen Image, dass die Gegenmassnahmen gegen CVE-2026-109618 und CVE-2026-109619 wirken**. Der Fortschritt eines Uploads bleibt abgeschaltet und gesperrt, und ein schwerer Fehler gibt keinen Backtrace aus. Schaltet eine Einstellung der App eines davon wieder ein, schlägt der Bau fehl

- 2026-10-21 **1.9.6**
    - Sicherheit: **das Image baut wieder auf dem gehärteten PHP** von `mwaeckerlin/nextcloud:php-fpm`, mit den Gegenmassnahmen gegen die beiden PHP-Lücken CVE-2026-109618 und CVE-2026-109619 vom 21. Oktober. Der Bau war an einer Aufnahme mit Playwright gescheitert, die Vitest als Test lud; Vitest lädt sie nicht mehr

- 2026-10-03 **1.9.5**
    - Entwicklung: **ein Docker-Image heisst in den Dokumenten «Image»**. So sagen es die Praktiker, und so steht es in jedem Compose-File und in jedem Befehl. Die Dokumente, die Kommentare und drei Testnamen schrieben «Abbild»; alle diese Stellen sind umbenannt

- 2026-10-03 **1.9.4**
    - Entwicklung: **die PHP-Tests laufen mit dem PHP der Anwendung**, in einem eigenen Image statt auf dem Rechner. Vorher nahmen sie das PHP des Rechners: auf dem Runner des Baus eine zu alte Fassung, mit der PHPUnit gar nicht erst anlief, und auf jedem Rechner eine andere Fassung als die der Anwendung
    - Entwicklung: **eine Prüfung des Abgleichs ruft die Webseite des Parlaments nicht mehr auf**. Sie holte deren Detailseiten wirklich ab, 1229 Stück je Lauf. Damit dauerte der Lauf 6,5 Minuten statt 8 Sekunden, hing an der Erreichbarkeit einer fremden Webseite, und das Lesen der Detailseiten war dabei gar nicht geprüft
    - Betrieb: **der Abgleich meldet keine Verwerfung mehr**. Ein Aufruf, der seit PHP 8.0 ohne Wirkung ist und seit 8.5 verworfen wird, ist entfernt
    - Entwicklung: **der Bau prüft alles, was ohne die echte Webseite zu prüfen ist**. Die Browsertests bleiben dort aussen vor, weil ihr Stack die Webseite des Parlaments vollständig synchronisiert: 1236 Geschäfte mit je einer Detailseite, auf dem Runner nach 34 Minuten nicht fertig. Sie laufen auf dem Rechner vor dem Commit

- 2026-10-03 **1.9.3**
    - Entwicklung: **der Testlauf braucht kein PHPUnit auf dem Rechner**. `npm run composer:update` holt `parlwin/vendor` samt PHPUnit aus dem Bau, und jeder Testlauf nimmt dieses. Vorher lief er gegen ein PHPUnit des Rechners, das auf einem anderen Rechner fehlt oder eine andere Fassung ist und über denselben Tests ein anderes Ergebnis gibt
    - Entwicklung: **der Bau auf GitHub richtet die PHP-Abhängigkeiten selbst ein**. Dort gibt es kein PHPUnit und kein `parlwin/vendor`. Der Bau ruft jetzt `npm run test:ci`, das beides zuerst holt
    - Entwicklung: **eine Verwerfung von PHPUnit selbst gilt als Fehler**. Was PHPUnit 13 verwirft, fällt in PHPUnit 14 aus; sieben solche Stellen in vier Tests sind korrigiert

- 2026-10-02 **1.9.2**
    - Geschäfte: **der Ausdruck des Votums nennt die Geschäftsnummer des Parlaments**, «2025.82» statt der internen Kennung der Parlamentswebseite. Dieselbe Bezeichnung steht im Titel des Fensters und in der Fusszeile; ein Geschäft ohne Titel wird über seine Nummer benannt
    - Sitzungen: **verknüpfte Geschäfte und Vorstösse heissen bei ihrem Namen**. Stand ein Eintrag nicht in der geladenen Liste, zeigte die Verknüpfung die Zeilennummer der Datenbank
    - Betrieb: **lange Vorgänge brechen nicht mehr mit einem Fehler ab**. Eine vollständige Synchronisation und der Import eines Budgetbuchs dauern Minuten; der Webserver beendete sie nach einer Minute mit einer Fehlermeldung, während die Arbeit im Hintergrund weiterlief
    - Geschäfte: **der Schliessknopf des Dialogs bleibt sichtbar**. Die Werkzeugleiste des Texteditors deckte ihn zur Hälfte zu, sobald man im Geschäft nach unten scrollte
    - Betrieb: **der Start meldet eine Migration, die nie gelaufen ist**. Nextcloud führt die Migrationen einer App nur bei einer höheren Version aus; blieb die Version gleich, arbeitete die Installation still mit dem alten Schema weiter, und das Lesen der Dokumente endete mit «Data too long». Jetzt hält der Container an und nennt die fehlende Migration (`occ parlwin:migrationen-pruefen`)
    - Betrieb: **die Befehle heissen gleich wie in den übrigen Projekten**. `npm start` läuft im Vordergrund und zeigt die Protokolle, `npm run start:daemon` im Hintergrund. Wer von einem Projekt zum nächsten wechselt, tippt denselben Befehl
    - Betrieb: **die Kommandozeile arbeitet auch unter Nextcloud 35**. Dessen Console-Bibliothek liest die alte Form des Befehlsnamens nicht mehr, und dadurch scheiterte jeder einzelne `occ`-Aufruf der Installation, auch jeder fremde. Damit startete keine Synchronisation mehr, und ein Abgleich endete nach 15 Minuten ohne Lebenszeichen
    - Betrieb: **ein Abgleich bleibt nicht mehr am Dokumentenlesen hängen**. Ein einzelnes grosses PDF kann Minuten brauchen, und nach 15 Minuten ohne Lebenszeichen gilt ein Abgleich als abgestürzt. Er liest jetzt höchstens zwei Minuten lang Dokumente und überlässt den Rest dem stündlichen Auftrag (`PARLWIN_DOKUMENT_ZEIT_PRO_LAUF`)
    - Betrieb: **der Abbruch-Knopf wirkt auch während des Dokumentenlesens**. Ein Abgleich liest bis zu 25 Dokumente, und eines davon kann eine Minute dauern; jetzt hört er nach dem laufenden Dokument auf
    - Geschäfte: **ein grosses Dokument beendet den Lauf nicht mehr**. Beim Entpacken eines PDF ging dem Lauf der Speicher aus, und alle noch offenen Dokumente blieben ungelesen liegen. Jedes Dokument wird jetzt in einem eigenen Prozess gelesen: Geht diesem der Speicher aus, trägt das Dokument seinen Grund und der Lauf liest weiter. Wie viel Speicher ein Dokument bekommt, lässt sich im Betrieb setzen (`PARLWIN_DOKUMENT_LESER_SPEICHER`, Standard 4096M), und `occ parlwin:dokumente-lesen --auch-gescheiterte` holt nach einer angehobenen Grenze genau die Dokumente zurück, die an ihr gescheitert sind
    - Betrieb: **die Einrichtungsübersicht von Nextcloud meldet nichts mehr, was der Container selbst beheben kann**. Der Server erreicht sich für seine Selbstprüfungen (Datenverzeichnis, JavaScript-Module, Source Maps, WebDAV, `.well-known`, Schriftarten), die fehlenden Datenbank-Indizes und die Mimetype-Migrationen laufen beim Start, die Dateisperre nutzt den Zwischenspeicher statt der Datenbank, die Serverkennung steht, und `/ocm-provider/` wird aufgelöst. Ohne HTTPS bleiben die beiden Hinweise zu HSTS und zu den erzeugten URLs stehen; die Version der Datenbank folgt dem Image von MariaDB. Die Aufräumschritte lassen sich abschalten (`PARLWIN_SETUP_REPAIR=0`)
    - Geschäfte: **Tabellen in den amtlichen Dokumenten bleiben Tabellen**. Gelesen wird über dieselben Positionsdaten wie beim Budgetbuch, darum stehen die Zahlen wieder in ihren Spalten. Die Antwort des Stadtrats zeigt die kursiv wiederholte Anfrage nicht mehr, denn sie steht im Vorstoss selbst; die Rückseite des Vorstosses mit der Liste der Unterzeichner bleibt weg. In der Übersicht klappt zuerst die Dokumentliste auf und erst dann das einzelne Dokument
    - Geschäfte: **die amtlichen Dokumente stehen mit ihrem Inhalt im Geschäft**: Vorstoss, Antrag und Antwort des Stadtrats, Beilagen und Medienmitteilung. Der Abgleich liest jedes PDF und zerlegt es in Titel, Überschriften, Absätze und Listen. In der Übersicht steht unter jedem Geschäft die Liste seiner Dokumente; ein Klick auf einen Titel klappt das ganze Dokument auf, genau wie die Mitglieder einer Kommission. Auch die Suche greift in diesen Inhalt: Ein Wort, das nur im PDF steht, findet das Geschäft. Ein neues Dokument steht sofort mit Titel und Datum da, sein Inhalt kommt kurz darauf dazu. Wie viele Dokumente ein Lauf liest und wie gross eines höchstens sein darf, lässt sich im Betrieb setzen (`PARLWIN_DOKUMENT_PRO_LAUF`, Standard 25; `PARLWIN_DOKUMENT_MAX_MB`, Standard 150MB)
    - Budget: **ein Filter für die Produktegruppe, gleich unter dem Departement**. Er bietet nur die Produktegruppen des gewählten Departements an und grenzt alle Tabs darauf ein. Die Investitionsrechnung führt so viele Vorhaben, dass sie ohne diesen zweiten Schritt unübersichtlich ist
    - Geschäfte: **auch erledigte Geschäfte tragen ihre Einreicher**. Wer nach einer Person oder einer Partei filterte, sah ein erledigtes Geschäft nicht, weil bei ihm nie jemand als Einreicher stand. Der Abgleich hat ein abgeschlossenes Geschäft nie wieder angefasst; was die Anwendung später zusätzlich aus der Parlamentswebseite liest, kam dort nie an. In der Instanz betraf das 1197 von 1276 Geschäften. Beim nächsten Abgleich werden sie nachgetragen

- 2026-09-23 **1.8.18**
    - Betrieb: **es gibt Images je Nextcloud-Hauptversion**: `…:php-fpm-nc34` und `…:php-fpm-nc34-v1.8.18`, dasselbe für nginx und realtime. Eine Installation kann damit auf der Linie bleiben, auf der sie steht, und Schritt für Schritt aufsteigen; Nextcloud lässt beim Upgrade keine Hauptversion aus. Bisher gab es nur den rollenden Tag auf der neuesten Linie, und wer sie zog, während seine Installation zurücklag, bekam einen Server, der nicht mehr startete
    - Betrieb: **der Server gibt jeder Anfrage 1024MB Speicher**. Bisher waren es 512MB, und das reichte für ein Budgetbuch nicht mehr. Der Wert lässt sich im Betrieb setzen (`PARLWIN_PHP_MEMORY_LIMIT`) und gilt für die Oberfläche, die Kommandozeile und den Hintergrundauftrag gleichermassen
    - Budget: **ein Budgetbuch lässt sich auch dann lesen, wenn es gewachsen ist**. Das Budget 2027 brach beim Einlesen mit «Allowed memory size exhausted» ab, weil das neue Buch mehr Speicher braucht, als eine Nextcloud-Installation einer Anfrage gibt. Für die Dauer des Lesens gilt jetzt eine höhere Grenze, danach wieder die der Installation; wer sie anders will, setzt sie im Betrieb (`PARLWIN_BUDGET_MEMORY_LIMIT`)
    - Budget: **das Budget 2027 wird gelesen**. Die Stadt hat es am 22. September 2026 aufgeschaltet, und die Anwendung liest Teil A und Teil B von selbst ein, sobald die Synchronisation die Weisung kennt. Zwei Stellen las sie zuerst falsch: Die Berufsbildung stand mit einem Globalkredit von null statt 8'869'746 Franken da, weil das Buch dort den Tabellenkopf und seine Werte auf eine Zeile setzt; und die Sozial- und Erwachsenenhilfe stand ohne jede parlamentarische Zielvorgabe da, weil sie ihre Kennzahlen auf das Budgetjahr hin ersetzt und die neuen erst ab 2027 Werte tragen
    - Budget: **Kennzahlen ohne Ist-Wert erscheinen jetzt**. Eine parlamentarische Zielvorgabe, die im Buch keine Ist-Spalte hat, fehlte bisher in jedem Jahrgang. Allein im Budget 2026 waren es 15 der 17 Kennzahlen der Produktegruppe «Schutz und Intervention», dazu vier beim Tiefbau und je zwei bei Immobilien und Stadtgrün. Ebenso gelesen werden jetzt Sollwerte, die das Buch als Vergleich («>22000»), als Spanne («1 bis 2»), mit Prozentzeichen oder mit mehr als drei Fussnotenzeichen schreibt
    - Budget: **jede Kennzahl trägt ihren Namen**. Wo eine Messgrösse über zwei Zeilen läuft und die zweite mit einer Zahl beginnt, stand die Kennzahl bisher ohne Bezeichnung da; wo ein Ziel mehrere Kennzahlen führt, trug sie statt des Namens die ganze Zielbeschreibung
    - Budget: **Produktnamen stehen vollständig da**. Bricht die Überschrift im Buch mitten im Satz um, endete der Name in der Anwendung ebenso: «Ausführung von Vermessungsaufträgen sowie Unterhalt und»
    - Vorstösse: **die Übersicht ist aufgebaut wie die der Geschäfte**: eine Tabelle mit Art, Titel, Priorität, Status, Zuständigkeit und Beschluss, statt grosser Karten, auf denen der Titel unterging. Priorität, Zuständigkeit und Beschluss lassen sich direkt in der Zeile ändern; ein Klick in die Zeile öffnet den Vorstoss mit allen Details. Auf schmalen Fenstern erscheinen weiterhin Karten
    - Budget: **ein begonnener Antrag geht nicht mehr verloren**. Bisher verwarf jedes Neuladen der Ansicht die Eingaben in offenen Antragsformularen, ohne jede Meldung. Das geschah nach jedem gespeicherten Antrag, bei einer Änderung durch jemand anderen und beim Wechsel in den Sitzungsmodus: Wer gerade einen Betrag tippte, sah das Feld plötzlich wieder leer
    - Geschäfte: **das PDF des Votums zeigt die Formatierung, die im Editor erfasst wurde**: Fettschrift, Absätze, Überschriften und Listen. Bisher stand die Markdown-Schreibweise wörtlich im Ausdruck, und Absätze gingen verloren
    - Kommissionen: **die pendenten Geschäfte stehen offen da**. Sie sind das, wofür die Lasche geöffnet wird, und brauchen kein Aufklappen mehr. Dafür stehen die Mitglieder eingeklappt hinter einem Schalter, der ihre Zahl auch zugeklappt nennt; wer einen Namen sucht, dem klappt seine Kommission von selbst auf
    - Budget: **jede Produktegruppe zeigt oben, was unsere Anträge an ihr bewirken**. Wirken sie, steht oben der Betrag des Stadtrats und darunter der Betrag der Fraktion, jeder mit seiner Differenz zum Vorjahr. Bisher stand dort allein der Betrag des Stadtrats, und die beantragten Einsparungen waren im Kopf der Karte nicht abgezogen. Dasselbe gilt im Personalbestand mit den Stellen
    - Budget: **die Differenz zum Vorjahr wird nicht mehr abgeschnitten**. Reicht die Breite der Karte nicht, rückt der Betrag unter die Bezeichnung der Produktegruppe und steht auch dort an der rechten Kante der Karte, statt am Kartenrand zu enden
    - Budget: **ein Antrag lässt sich durch einen Klick in seine Zeile bearbeiten**. Es öffnet dasselbe Formular wie beim Anlegen, gefüllt mit dem, was am Antrag steht; die Bedienelemente der Zeile behalten ihre eigene Wirkung, und automatisch erzeugte Anträge der Pauschalverteilung bleiben unberührt. Ein geänderter Betrag wird auch wirklich gespeichert: Bisher machte der unverändert stehengebliebene Prozentsatz die Änderung stillschweigend rückgängig
    - Sitzungen: **der Protokoll-Link am Traktandum öffnet nur noch das Protokoll**. Er steht in der anklickbaren Titelzeile, und ein Klick auf ihn öffnete bisher zusätzlich das Geschäft
    - Budget: **Zielvorgaben-Änderungen und Einsparungsverteilung gehen beim Speichern nicht mehr verloren**. Die Schnittstelle nahm beide Felder gar nicht entgegen, sodass beim Anlegen eines Antrags verschwand, was unter «Zielvorgaben ändern» und «Einsparung verteilen» erfasst war

- 2026-09-05 **1.8.17**
    - Sitzungen: **jedes Protokoll ist mit einem Klick erreichbar**, oben auf der Karte der Sitzung, die es protokolliert, und noch einmal in der Folgesitzung beim Traktandum, das es abnimmt, dort mit dem Datum der protokollierten Sitzung. Beide Links öffnen das Protokoll in einem neuen Fenster; solange das Parlament nur den Entwurf zur Abnahme stellt, führt der Link am Traktandum auf diesen

- 2026-09-01 **1.8.16**
    - Auslieferung: **das Beispiel-Compose fährt die Images dieses Projekts**. Für nginx stand dort das Basisimage `mwaeckerlin/nextcloud:nginx`, während jeder Test gegen `parliament-winterthur-tool:nginx` lief; geprüft wurde damit ein anderes Image als ausgeliefert. Der vorgelagerte Proxy heisst jetzt `parlwin-traefik` ohne Registry-Namensraum, denn er entsteht nur lokal beim Bauen. Ein Test hält beides fest: Jedes Image im Namensraum des Projekts hat sein Dockerfile, und dieselbe Rolle trägt in Entwicklung und Auslieferung dasselbe Image
    - Kommissionen: **ein eigenes Geschäft, das einer Kommission zugewiesen ist, erscheint bei ihr**. Die Lasche «Kommissionen» suchte die Geschäfte einer Kommission allein in deren Status («Bei Kommission … pendent»), wie ihn das Parlament schreibt. Ein selbst angelegtes Geschäft trägt den Status «Pendent» und nennt darin keine Kommission: Die Zuweisung im Feld «Kommission» blieb dort ohne Wirkung. Jetzt zählt beides, und der Hinweis auf der Karte sagt, dass weder ein Status noch eine Zuweisung auf sie zeigt
    - Geschäfte: **die automatische Zuständigkeit folgt derselben Regel**. Wer in der zugewiesenen Kommission sitzt, wird nach der Synchronisation zuständig, auch wenn die Kommission nur im Feld «Kommission» steht. Bestehende Zuweisungen bleiben unberührt, und wer das Geschäft eingereicht hat, geht weiterhin vor
    - **Fragestunde: Fragen lassen sich jederzeit sammeln**, auch wenn keine Fragestunde angesetzt ist. Wem etwas auffällt, trägt es ein; die Fraktion teilt es später im Feld «Fragestunde» einer zu. Die Seite führt alle Fragen, die neueste zuoberst, jede mit ihrer Fragestunde oder dem Hinweis «noch keiner zugeteilt»; die angesetzten Fragestunden stehen darüber, mit Frist und der Zahl der ihnen zugeteilten Fragen
    - **Fragestunde**, ein neuer Bereich hinter dem Budget für die Fragestunde des Parlaments, die in der Regel zweimal im Jahr stattfindet. Jedes Fraktionsmitglied trägt seine Fragen ein, die Fraktion bespricht sie in ihrer Sitzung, passt sie an und teilt sie einander zum Einreichen zu. Zu jeder Frage gehören: wer sie eingebracht hat, die Frage selbst, ein Kommentar und Notizen. Die Seite führt die Frist mit (der Donnerstag vor der Fragestunde) und die in der Organisationsverordnung festgelegte Grenze von 1'000Zeichen; darüber lässt sich nicht speichern. Weil jedes Mitglied nur eine Frage einreicht, meldet die Seite, wenn jemandem mehr als eine zugeteilt ist
    - Budget: **die Budgetbücher der Jahrgänge 2017 bis 2026 lassen sich einlesen**. Die alten Bücher rechnen nach einem anderen Modell, trennen die Tausender mit Leerzeichen statt Apostroph (in einer Zelle auch beides), setzen Buchhaltungszeichen hinter die Beträge und die Jahreszahlen des Tabellenkopfs untereinander. Dadurch stand für 2020 ein Gesamtaufwand von 33Millionen statt 1,4Milliarden, für 2021 kein Steuerertrag, und der Investitionsanhang 2020 zeigte 33 der 108Millionen
    - Budget: **die Drehbücher zur Budgetbehandlung der Jahre 2022 bis 2026 lassen sich einlesen**. Im Drehbuch 2022 steht der Betrag allein in der Antragsspalte, und die Kommission «BBK» gab es damals noch: Ohne sie fielen acht Anträge der falschen Produktegruppe zu. Ein Antrag zu einer parlamentarischen Zielvorgabe oder zu einem Verpflichtungskredit zählt nicht als Antrag auf den Globalkredit, ein Antrag auf einen anderen Steuerfuss wird als solcher geführt
    - Budget: **der Novemberbrief wird aus seiner eigenen Beilage gelesen**. Bis zum Budget 2022 reicht der Stadtrat ihn als Beilage zum Budget-Geschäft nach, mit den Korrekturen von Aufwand, Ertrag und Nettokosten je Produktegruppe. Bisher wurde nur die Spalte «NB» des Drehbuchs gesucht, die es dort noch nicht gibt; und eingelesen wurde am Ende gar nichts, weil die Korrekturen als neue Absolutwerte gesucht wurden, die keine Quelle liefert
    - Verwaltung: **der Abbruch über die Kommandozeile wirkt** (`occ parlwin:sync:cancel`). Er schrieb das Signal nur in die App-Konfiguration, die der laufende Abgleich nie zu sehen bekommt, und lief deshalb ins Leere; jetzt geht er denselben Weg wie der Knopf in der Verwaltung
    - Verwaltung: **der Abbruch wirkt auch gleich nach dem Start**. Zwischen dem Start des Synchronisationsprozesses und dem Greifen seiner Sperre vergehen ein bis zwei Sekunden. Wer in dieser Zeit abbrach, sah «abgebrochen», während die Synchronisation weiterlief und die Oberfläche danach minutenlang eine laufende Synchronisation zeigte. Das Abbruch-Signal trägt jetzt seinen Zeitpunkt: Der startende Lauf nimmt an, was nach seinem Start kam, und räumt nur weg, was von einem früheren Lauf übrig blieb. Ein abgebrochener Lauf lädt ausserdem gar nichts mehr von der Parlamentswebseite
    - Budget: **ein Jahr nimmt den Novemberbrief genau einmal an**. Seine Zahlen sind Korrekturen am Entwurf, und ein zweiter Aufruf hätte sie ein zweites Mal aufaddiert. Wer das Jahr neu einliest, holt den Entwurf von der Webseite: Der Novemberbrief steht danach wieder zum Einlesen bereit

- 2026-08-31 **1.8.15**
    - Budget: **ein Budgetjahr lässt sich wieder einlesen**. Der Import brach mit einem Serverfehler ab, weil beim Lesen zwei Budgetbücher gleichzeitig im Speicher lagen und die Grenze von PHP sprengten. Gehalten wird jetzt nur das Buch, das gerade gelesen wird; aus demselben Grund starb auch eine laufende Synchronisation still
    - Budget: **die Sitzungsanträge aus dem Drehbuch lassen sich wieder einlesen**. Die Kürzungsgrenze zählte die Anträge aller Fraktionen zusammen und wies das Einlesen ab. In einer Sitzung stellen mehrere Fraktionen Anträge auf dieselbe Produktegruppe, von denen höchstens einer angenommen wird; die Grenze gilt für das, was zusammen wirkt: die eigenen Anträge und die unterstützten fremden
    - **Die Sprache ist überall Deutsch**. In der Verwaltung heisst die Karte jetzt «Fraktionsmitglieder ↔ Nextcloud-Benutzer», die Fortschrittszeile nennt die «Restzeit» statt «ETA», eine misslungene automatische Speicherung meldet «Automatisches Speichern fehlgeschlagen», ein misslungenes Hochladen «Hochladen fehlgeschlagen», und die Fusszeile sagt «gebaut am». Alle Dokumente des Projekts sind durchgesehen: erfundene Wörter und englische Begriffe, für die es das deutsche gibt, sind ersetzt

- 2026-08-31 **1.8.14**
    - Budget: in der **Grafik nennt jeder Kreis beim Überfahren sich selbst**: Name, Betrag und Anteil, auch der kleinste ohne Beschriftung. Zuvor zeigte der Hinweis mal den Kreis unter dem Zeiger, mal den grossen darüber
    - Budget: die **Summe jeder Seite der Grafik steht hervorgehoben im Kopf**

- 2026-08-31 **1.8.13**
    - Verwaltung: **eine Synchronisation, die hart beendet wurde, blockiert die Anzeige nicht mehr**. Ihr Fortschritt blieb als Notiz stehen und behauptete weiter, sie laufe; der Abbruch räumte nur das Signal auf und liess ihn stehen, und die Oberfläche zeigte für immer eine laufende Synchronisation. Ob eine läuft, sagen jetzt die Sperre und der Arbeitsprozess
    - Budget: die **Kreise der Grafik kommen von weit her zusammen und sind dabei mehrere Sekunden unterwegs**. Sie starten auf einem Ring weit ausserhalb, wandern aus allen Richtungen herein, schieben einander beiseite und schwingen sich ein. Der Zug zum Platz zieht dabei langsam fester an und die Kollision lässt nach, damit jeder Kreis wirklich ankommt. Zuvor sass jeder nach einem halben Dutzend Bildern auf seinem Platz, und vom Zusammenfinden war nichts zu sehen

- 2026-08-30 **1.8.12**
    - Budget: **gekürzt wird höchstens auf null**. Was nicht ausgegeben wird, kann nicht gespart werden. Die Grenze gilt für die Summe aller Anträge auf dieselbe Position und in jedem Feld: Globalbudget, Personalbestand, Investitionen. Ein Antrag, der darüber hinausgeht, wird abgewiesen und die Meldung nennt das Budget, das bereits Beantragte und was noch möglich ist; die automatische Pauschalverteilung legt um, was eine Position nicht mehr tragen kann
    - Budget: die **Gesamtkosten eines Investitionsprojekts sind die Summe seiner Jahre**: bereits getätigt, Budgetjahr und die drei Planjahre. Der bewilligte Kredit steht daneben als eigener Wert; er sagt, was das Parlament freigegeben hat
    - Budget: der **Betrag des Budgetjahres ist der grösste und stärkste Wert jeder Karte**. Über ihn wird entschieden
    - Budget: in der **Grafik stehen die vollen Namen**, an den Leerzeichen umgebrochen, nie gekürzt. Vier Produkte «Bewirtschaftung …» standen als viermal «Bewirtscha…» nebeneinander und waren nicht zu unterscheiden
    - Budget: die **Kreise der Grafik finden ihren Platz**. Sie werden an die Stelle gezogen, die ihnen zusteht, schieben einander dabei beiseite und ordnen sich, bis alles passt. Jede Seite rechnet für sich: Einnahmen und Ausgaben teilen sich dasselbe Koordinatensystem, und gemeinsam gerechnet stiessen ihre Kreise einander quer über die Zeichenflächen weg. Beim Öffnen einer Ebene wandern sie von dort, wo sie stehen, an die neuen Plätze. Die Bewegung kommt aus der Kraftsimulation von d3 statt aus einer Schleife, die jeden Kreis für sich hat kreisen lassen
    - Budget: der Filter **«Nur mit Betrag im Budgetjahr»** steht in der Seitenleiste bei den anderen Filtern, sobald die Investitionsrechnung offen ist, und nennt, wie viele Projekte von wie vielen übrig bleiben
    - Budget: **auch mehrdeutige Tabellenzellen der alten Bücher werden aufgelöst**. Der Anhang «Kontrolle der Investitionskredite» führt denselben Betrag in einer Tabelle mit nur zwei Wertspalten und entscheidet damit, wie eine Zelle mit fünf Spalten zu lesen ist. Im Buch 2024 fehlten dadurch 1,3 Millionen Franken
    - Vorstösse: **der Inhalt geht nicht mehr verloren, wenn man gleich nach dem Tippen schliesst**. Der Editor speichert beim Verlassen, und die Maske schloss über die laufende Anfrage hinweg; beim nächsten Öffnen stand der Stand von davor da
    - Verwaltung: **der Abbruch einer laufenden Synchronisation wirkt**. Die Synchronisation ist ein einziger Aufruf, der Abbruch kommt aus einem zweiten, und Nextcloud hält Konfigurationswerte pro Aufruf im Speicher: Der Lauf sah bis zu seinem Ende den Stand von seinem Beginn und lief weiter. Das Signal geht jetzt einen Weg, der keinen solchen Zwischenspeicher kennt
    - Budget: in der **Grafik finden die Kreise ihre Plätze, wenn man den Tab öffnet**. Die Fläche steht als Tab unter mehreren von Anfang an im Dokument, und die Bewegung war längst gelaufen, bevor jemand hinsah
    - Budget: **jedes Departement der Investitionsrechnung trifft die Summe, die im Buch steht**, in allen fünf eingelesenen Jahrgängen. Bisher glich nur die Summe der ganzen Stadt, und die verdeckte, was sich gegenseitig aufhob: Im Buch 2024 zählte eine Planungszeile, die ihren Rahmenkredit beim Namen nennt statt bei der Nummer, als eigenes Projekt und legte 430'000 Franken auf das Departement Bau und Mobilität, während anderswo derselbe Betrag fehlte
    - Budget: **Departemente heissen wieder nach ihrem Namen**. Wo das Buch die Zeile nicht an den Spalten trennt, stand auf jeder Karte «Behörden und Stadtkanzlei 2 670 000 1 287 000 900 000 900 000 748 000»; und wo es die Nummer zerreisst, hiess die Einheit «65 Stadtkanzlei»
    - Budget: **ein Betrag steht in der Spalte, in der er im Buch steht**. Nennt die Kreditkontrolle den Betrag des Budgetjahres und findet er sich in der Investitionsplanung eine Spalte daneben, richten sich die Spalten danach aus
    - Budget: die **bewilligten Kredite werden richtig gelesen**. Bei einem Projekt, dessen Name selbst Zahlen trägt («Masterplan Bahnhof: Rahmenkredit (11334) AP1 + AP2»), galten diese als Betrag und Kredit; eine im Buch zerrissene Zahl wurde als ihr Bruchstück gelesen. Beträge und Kredite stammen jetzt aus den beiden Wertspalten, und beide Tabellen des Anhangs nennen für über 1300 Projekte denselben Betrag
    - Budget: **ein abgewiesener Antrag sagt jetzt, warum**. Bisher blieb das Formular offen und nichts geschah; der Grund stand nur in der Browser-Konsole. Das gilt für jede Aktion im Budget: Antrag stellen, ändern, löschen, entscheiden, Haltung umschalten, Pauschalantrag, Steuerfuss, Import und Neu-Einlesen
    - Budget: das **Einlesen eines Budgetbuchs ist deutlich schneller**. Jedes Buch wurde bisher dreimal von Grund auf gelesen, obwohl es sich dabei nicht ändert

- 2026-08-29 **1.8.8**
    - Budget: neuer letzter Tab **«Grafik»**, das ganze Budget als geschachtelte Kreise, deren Fläche dem Betrag entspricht: Einnahmen und Ausgaben nebeneinander über die volle Breite (auf schmalen Seiten untereinander), darin die Departemente, darin die Produktegruppen, darin die Produkte. Ein Klick auf ein Departement zoomt **beide Seiten** dorthin, so stehen Aufwand und Ertrag derselben Einheit nebeneinander, im selben Massstab, die kleinere Summe bleibt der kleinere Kreis. Der Weg im Kopf und die Taste Escape führen zurück, der Wechsel läuft als ruhige Bewegung. Jeder Kreis der aktuellen Ebene ist beschriftet und nennt beim Überfahren Betrag, Anteil am übergeordneten Kreis und, wo die Produkte das Budget ihrer Gruppe nicht erklären, wie viel Prozent sie ausweisen
    - Budget: die Auswahl **«Vergangenes Budgetjahr importieren»** zeigt wieder alle Jahre, für die eine Budgetweisung vorliegt. Bisher fehlten die Jahre ab 2020, weil die Stadt ihre Weisungen seit dem Budget 2020 als «Genehmigung des Budgets …» betitelt und die App nur die frühere Schreibweise «Budget …» las
    - Budget: in der **Grafik öffnet ein Klick jetzt zuverlässig eine Ebene**. Bisher fing der kleine Kreis eines Produkts den Klick ab, der dem Departement galt, und es geschah gar nichts; ein Departement liess sich nur dort öffnen, wo zufällig kein Produkt lag
    - Kommissionen: die Ansicht zeigt wieder **alle pendenten Geschäfte**. Sie lud höchstens tausend Geschäfte und filterte daraus; bei einem grösseren Bestand fehlten pendente Geschäfte, ohne dass es sichtbar wurde
    - Budget: die **Kopfzahlen eingelesener Jahrgänge stimmen wieder**: Gesamtergebnis, Steuerertrag sowie die Totale von Aufwand und Ertrag samt Vorjahr. Bis zum Budget 2024 stellt die Stadt die Spalten ihres Erfolgsausweises anders (das Budgetjahr steht hinten statt vorne); die App las deshalb für 2022 bis 2024 die Zahlen der Rechnung von vor zwei Jahren, plausible Werte aus dem falschen Jahr. Für 2022 und 2023 fehlte zudem das Gesamtergebnis ganz, für 2022 auch der Steuerertrag, weil beide an einer Formulierung hingen, die diese Bücher nicht verwenden
    - Budget: die **Investitionsrechnung vergangener Jahre wird eingelesen**. Bisher blieb sie für jedes Jahr vor 2025 leer, weil der Anhang dort anders heisst, Tausender mit einem Leerzeichen trennt und kürzere Projektnummern führt. Neu erkannt werden auch «Behörden und Stadtkanzlei» als eigene Einheit neben den Departementen sowie Zeilen, die den Betrag darüber nur aufschlüsseln; damit stimmt die Summe der Projekte mit dem Total der Stadt überein. In den Büchern bis 2024 fehlen einzelne Projekte, deren Beträge in der Tabelle nicht eindeutig einer Spalte zuzuordnen sind. Dort zeigt die App lieber weniger als eine erfundene Zahl
    - Tests: der Regressionslauf umfasst jetzt auch die Budget-Parser-Tests (Drehbuch und Budgetbücher). Sie liefen bisher nur auf Abruf, wodurch der ganze Weg vom Budget-Geschäft über das Drehbuch bis ins Buch in keinem vollständigen Testlauf geprüft wurde
    - Tests: die Browser-Tests prüfen wieder das, was die Oberfläche seit der Vereinheitlichung von Löschen und Navigation tatsächlich zeigt. Der Löschknopf einer Notiz, die zehn Einträge der Navigation und der Kasten «Pauschalanträge» wurden unter ihren alten Namen gesucht und liefen deshalb ins Leere
    - Budget: die Ausnahmen eines Pauschalantrags gleichen sich wieder in **beide Richtungen** ab. Wird eine Produktegruppe unten an ihrer Karte wieder aufgenommen oder ausgenommen, zeigt die Mehrfachauswahl oben im Pauschalantrag denselben Stand. Bisher übernahm der Pauschalantrag nur, was oben eingestellt wurde, und schrieb den alten Stand bei der nächsten Änderung zurück. Der Abgleich hielt danach nur bis zur ersten Eingabe im Pauschalantrag; jetzt kommt eine unten gesetzte Ausnahme auch nach dem Speichern wieder oben an
    - Budget: als **Antragsteller eines eigenen Antrags** stehen nur noch die eigene Fraktion und ihre Mitglieder zur Wahl. Bisher waren dort alle Ratsmitglieder aufgeführt. Bei einem fremden Antrag bleiben wie bisher alle Fraktionen und alle Mitglieder wählbar
    - Budget: die **Werte eingelesener Bücher stimmen auch dort, wo der Buchtext sie verdeckt**. Im Buch 2021 überschrieb der Satz «Die Nettokosten/Globalkredit steigen … um rund 1,31 Mio. Franken» die echten Beträge des Tiefbaus, und im Buch 2024 lief das Kapitel «Bibliotheken» weiter in die «Subventionsverträge», weil deren Überschrift im Satz umbricht: die Bibliotheken zeigten die Beträge der Subventionsverträge, die Subventionsverträge gar keine
    - Budget: bei **Steuern und Finanzausgleich** stimmt der Ertrag wieder. Dort ist der Ertrag ein Vielfaches der Kosten, der Anteil in der Prozentspalte deshalb vierstellig, und die App las ihn als Betrag: angezeigt wurde der Ertrag des Vorjahres statt des Budgetjahres. Betrifft jeden eingelesenen Jahrgang
    - Budget: die **Stelleneinheiten** stammen wieder aus dem Stellenplan. Bei den Informatikdiensten stand die Leistungsmenge «Geschätzter Zeitaufwand umgerechnet in Stelleneinheiten» im selben Kapitel und überschrieb die echten 85 Stellen mit 7; bei anderen Produktegruppen setzte ein Satz mit demselben Wort die Stellen auf null
    - Budget: jedes Investitionsprojekt nennt wieder seine **Produktegruppe**. Auf den Karten stand «Projekt», weil das Buch «( PG )» mit Leerzeichen in den Klammern schreibt
    - Budget: ein Betrag, der im Buch als letzter einer Zeile steht, **fällt nicht mehr aus der Tabelle**. Bei einem Projekt der Investitionsplanung 2026 verschwanden so 1,5 Millionen aus dem letzten Planjahr
    - Budget: bei jedem Investitionsprojekt stehen **Gesamtkosten und bereits getätigte Investitionen** wieder da. Beide Felder zeigten für jedes Projekt eine Null. Das bereits Investierte steht in der Jahresspalte vor dem Budgetjahr, die Gesamtkosten im Anhang «Kontrolle der Investitionskredite», den die App bisher nicht las
    - Budget: ein Klick auf **«Details»** eines Investitionsprojekts öffnet die Angaben, die auf der Karte keinen Platz haben: die Jahresreihe vom bereits Investierten über das Budgetjahr bis in die drei Planjahre, den Planungsanteil und die **bewilligten Kredite je Konto samt Bewilligungsdatum**
    - Budget: die **Kostentabelle eines Produkts zeigt nur ihre eigenen Zeilen**. Bei der Stadtentwicklung stand der Hinweis «Die Produkte wurden Anfang 2023 neu definiert …» als fünfte Zeile mit dem Wert 2023 in jeder Tabelle
    - Budget: die **Investitionsrechnung der Jahre bis 2024 ist vollständig**. Diese Bücher trennen die Tausender mit einem Leerzeichen und setzen mehrere Beträge in eine Tabellenzelle («100 000 751 000»); wo die Aufteilung nicht eindeutig war, liess die App die Zeile weg. 2024 fehlte damit die Hälfte der Projekte und zwei Drittel der Summe. Neu wird jede Zelle aufgelöst, sofern genau eine Lesart den Regeln der Tabelle entspricht; 2022, 2023, 2024 und 2026 stimmen jetzt mit dem Total der Stadt überein
    - Budget: ein **misslungener Import ersetzt den vorhandenen Stand nicht mehr**. Bisher schützte nur ein ganz leeres Ergebnis; liefert das Buch dagegen ein paar wenige Produktegruppen (geändertes Dokument, falscher Link), wurde der vollständige Stand dadurch ersetzt. Jetzt bricht der Import mit einer Meldung ab, die Quelle und Anzahl nennt, und lässt das eingelesene Budget unangetastet
    - Budget: bei einer **neuen Produktegruppe ohne Vorjahreszahlen** stehen die Werte wieder in der richtigen Spalte. Wo die Ist-Spalte im Buch leer bleibt (Öffentliche Beleuchtung, Stadtgrün, Grosser Gemeinderat, Schulpflege), zeigte die App den Wert des Vorjahres als Ist-Wert und den ersten Planwert als Budgetjahr
    - Budget: die **Investitionsrechnung aller Jahrgänge ist vollständig**. Die Summe der Projekte trifft in 2022, 2023, 2025 und 2026 das Total der Stadt auf den Franken, in 2024 bis auf eine Zeile, deren Beträge im Buch mehrdeutig stehen. Behoben wurden: Tranchen, die zusätzlich zu ihrem Rahmenkredit zählten (der Rahmenkredit trägt genau ihre Summe); die Aufschlüsselung «IR-Plan: Rahmenkredit …», die als eigenes Projekt zählte; eine Zeile, die das Buch einmal gekürzt und einmal vollständig setzt und die dadurch doppelt zählte; eine zerrissene Projektnummer («134 11» statt 13411), die als Bereichs-Subtotal galt; und zwei Fälle, in denen Beträge mit Leerzeichen als Tausendertrenner falsch zerlegt wurden. «550 000 1 390 000 …» ergab 1'390 statt 1'390'000, und ein Betrag mit führender Null machte die ganze Zeile mehrdeutig
    - Budget: die **Investitionsrechnung 2025 ist vollständig**. Die Summe jedes Departements stimmt jetzt auf den Franken mit dem Buch überein, zuletzt fehlten 5,5%. Das Buch zerreisst Beträge mitten in der Zahl («960'00» und «0» ergaben 960 statt 960'000, betraf 24 Zeilen); eine Zelle mit zwei Beträgen schob die ganze Zeile um eine Spalte nach rechts, wodurch bei zwei Projekten 3,5 Millionen ins Planjahr statt ins Budgetjahr fielen; und die einzelnen Vorhaben unter einem Sammelposten oder Rahmenkredit wurden zusätzlich zu diesem gezählt. Welche Zeilen zu einem Sammelposten gehören, entscheidet neu die Summe, die das Buch für jede Produktegruppe nennt
    - Tests: die Bücher **2019, 2020 und 2021** liegen als Testfixture bei und werden bei jedem Lauf gegen die im Buch nachgeschlagenen Zahlen geprüft (Globalkredit über alle sechs Spalten, Kosten, Erlöse, Stelleneinheiten); damit ist der Import jedes Budgets seit 2019 abgedeckt

- 2026-08-27 **1.8.7**
    - Budget: jede Produktegruppe zeigt jetzt ihre **Parlamentarischen Zielvorgaben** (WoV), die nummerierten Ziele mit ihren Messgrössen und den Jahreswerten (Ist, Soll, Planjahre). Der vom Parlament entscheidbare Wert («Soll» des Budgetjahres) ist hervorgehoben
    - Budget: **Antrag auf eine Zielvorgabe**. Zu jeder Zahl lässt sich ein neuer Soll-Wert beantragen (z.B. 100 statt 90), einzeln oder mehrere in einem Antrag. Ein Zielvorgaben-Antrag hat keine automatische Budgetwirkung; er kann mit einer Budgetanpassung kombiniert werden oder allein stehen
    - Budget: **Einsparungsverteilung im Antrag**. Weil das Parlament nur über die Produktegruppe bestimmt, lässt sich angeben, wo innerhalb der Produktegruppe der beantragte Betrag einzusparen ist (Kostenzeilen, Produkte), je mit Betrag oder Prozent. Ist oben kein Betrag gesetzt, ergibt sich der Betrag der Produktegruppe aus der Summe unten; ist er oben gesetzt, dient die Verteilung der Begründung. Die Verteilung erscheint im Antrags-PDF in der Begründung
    - Budget: eine Produktegruppe öffnet auf Klick ein **Vollbild-Detail** (wie bei den Geschäften), oben die Zielvorgaben, darunter die Produkte als Karten mit ihrer Kostentabelle (Kosten, Erlös, Nettokosten, Kostendeckungsgrad über Ist, Soll Vorjahr und Soll aktuell) und ihren Leistungen, dann die Erläuterungen; die Karte bleibt dadurch geschlossen übersichtlich
    - Budget: die **Erläuterungen behalten ihre Formatierung** (Absätze und Aufzählungen) statt zu einem Textblock zu verschmelzen
    - Budget: neues Tab **«N Anträge»** hinter dem Steuerfuss zeigt alle Anträge zusammengefasst (nach Departement), damit man sie auf einen Blick sieht, ohne das PDF zu erzeugen; der Knopf «Anträge als PDF» steht jetzt in diesem Tab. Die Spalten (Position, Betrag, Stellen/Prozent, Antragsteller, Begründung, Beschluss) fluchten zeilen- und departementsübergreifend: Zahlen rechtsbündig, die Einheit auf einer gemeinsamen Kante
    - Budget: die Antrags-Bedienung ist vereinfacht: ein einziger Schalter je Antrag («Antrag stellen» bei eigenen, «Unterstützen» bei fremden) statt der Auswahlliste; gelöscht wird mit «✕»; der Beschluss (angenommen/abgelehnt) erscheint nur im Sitzungsmodus
    - Budget: im **Anträge-PDF** steht als Antragsteller immer die Fraktion (im Rat stellt die Fraktion die Anträge); die Person erscheint nur in der Übersicht. Eine Option nimmt die von uns unterstützten fremden Anträge zusätzlich ins PDF. Der Titel nennt die eigene Fraktion namentlich («Budgetanträge der …») statt allgemein «der Fraktion»
    - Budget: auf schmalen Bildschirmen (Handy) scrollt die Seite nicht mehr waagrecht. Die Tab-Leiste bricht um und die Anträge-Übersicht stapelt sich statt in die Breite zu laufen
    - Budget: der Filter **«Anstieg ab CHF/%»** richtet sich nach dem angezeigten Anstieg des Globalkredits. Negative und zu kleine Anstiege werden nicht mehr gezeigt
    - Budget: Übersicht und Tabs bleiben beim Scrollen zusammen am oberen Rand (ohne sich zu überlagern); der Link zur Weisung steht im Kopf ganz rechts
    - Budget: der **Antragsteller** eines neuen Antrags ist standardmässig die **eigene Fraktion** (im Rat stellt die Fraktion die Anträge); eine Person lässt sich weiterhin wählen. Gilt für Einzel- und Pauschalanträge
    - Budget: ein **Pauschalantrag speichert automatisch**. Der «Übernehmen»-Knopf entfällt, Änderungen werden kurz nach der Eingabe übernommen
    - Budget: eine Produktegruppe lässt sich wieder mit einem **Schalter direkt an der Produktegruppe** vom Pauschalantrag ausnehmen (zusätzlich zur Mehrfachauswahl im Pauschalantrag selbst)
    - **Löschen sieht überall gleich aus:** ein einheitliches «✕» an derselben Stelle (Antrag, Pauschalantrag, Notiz, Vorstoss, Sitzungstyp), kein Papierkorb-Symbol, kein «Löschen»-Text mehr
    - Alle Listen (Geschäfte, Vorstösse, Sitzungen, Mitglieder, Kommissionen, Budget) haben im Filter einen einheitlichen Knopf **«Filter zurücksetzen»**

- 2026-08-26 **1.8.5**
    - Protokoll: neue Ansicht «Protokoll», ein Verlauf der Synchronisationen und der eingelesenen Budgets (wann abgeglichen wurde, was neu und was geändert kam) und der Ort, an dem Probleme beim Einlesen festgehalten werden (z.B. ein Budgetbuch, aus dem keine Produktegruppen gelesen werden konnten). Fehler-Ereignisse sind hervorgehoben
    - Budget: im Sitzungsmodus lassen sich über «Sitzungsanträge einlesen» die tatsächlichen Anträge der Budgetsitzung einlesen. Sie werden direkt aus dem Drehbuch zur Budgetbehandlung geladen (der Beilage der Budgetsitzung). Zu jedem Antrag kommen Quelle (Kommission oder Fraktion), Richtung und Betrag, Begründung und das Abstimmungsergebnis der Kommission dazu; die Anträge sind fremde Anträge und stehen zunächst offen. Erneutes Einlesen dupliziert nichts und lässt eigene Haltungen und Entscheide unberührt
    - Budget: der Novemberbrief wird jetzt ebenfalls aus dem Drehbuch der Budgetsitzung gelesen (die Spalte «NB»); führt das Drehbuch eines Jahres keine solchen Korrekturen, gibt es für dieses Jahr keinen Novemberbrief einzulesen
    - Budget: das Budgetbuch wird jetzt auch aus PDFs mit Macintosh-Schriften korrekt gelesen. Bisher las der Server aus solchen PDFs leeren Text, sodass beim Einlesen gar keine Produktegruppen erkannt wurden; das ist behoben
    - Budget: «Budget neu einlesen» zerstört das Budget nicht mehr, wenn das geladene Budgetbuch keine Produktegruppen liefert (falscher Link, Fehlerseite, unerwartete Struktur): der Vorgang bricht ab und lässt den bestehenden Stand unverändert, statt alle Produktegruppen zu löschen und das ganze Ergebnis in die Position «Interne Verrechnung / Abgrenzung» zu schieben. Die Fehlermeldung nennt die geladene Adresse. Ebenso wird eine Antwort, die kein PDF ist, sofort mit klarer Meldung abgewiesen
    - Protokoll: der Verlauf ist eine einspaltige Liste (neueste oben) statt einer mehrspaltigen Kachelwand. So liest sich die Zeitfolge von oben nach unten; jeder Eintrag zeigt Erfolg oder Fehler als farbigen Randstreifen und Zeichen
    - Budget: der Steuerfuss-Tab ist überarbeitet. Der Schalter «Steuerfuss bei Überschuss automatisch senken» wird pro Budgetjahr gespeichert und überlebt das Neuladen. Schaltet man ihn aus, fällt der Steuerfuss auf den Stadtratsantrag zurück; es erscheint ein Eingabefeld (vorbelegt mit dem Stadtratsantrag) und der Schalter «Antrag stellen». «Antrag stellen» ist jetzt ein Schalter statt eines Knopfes. Einschalten stellt den Antrag, ausschalten löscht ihn wieder. Mehrfaches Klicken erzeugt keine doppelten Anträge mehr, und ein gestellter Antrag lässt sich wieder entfernen
    - Budget: der automatisch erzeugte Steuerfuss-Antrag trägt jetzt die eigene Fraktion als Antragsteller (er stand bisher im Antrags-PDF ohne Antragsteller)
    - Budget: die Tabs (Globalbudgets, Personalbestand, Investitionsrechnung, Steuerfuss) bleiben beim Scrollen oben stehen, sodass man zum Wechseln nicht hochscrollen muss; die Scrollposition wird je Tab gemerkt und beim Zurückwechseln wiederhergestellt
    - Budget: ein Departement wird nicht mehr als «……… 175» angezeigt. Eine umgebrochene Zeile aus Füllpunkten und Seitenzahl im Inhaltsverzeichnis des Budgetbuchs wird nicht mehr als Departementsname gelesen; die betroffene Produktegruppe erscheint wieder unter ihrem richtigen Departement (wirkt beim nächsten Neu-Einlesen des Budgets)

- 2026-08-26 **1.8.4**
    - Budget: die Budgetbücher werden jetzt zur Laufzeit von der Parlamentswebseite geladen (die Beilagen Teil A und Teil B des Budget-Geschäfts) und eingelesen. Neue Bücher landen in der Datenbank, ohne dass ein neues Image gebaut werden muss; im Image liegt kein Budgetbuch
    - Budget: «Budget neu einlesen» direkt im Tool liest ein Budgetjahr vollständig neu aus dem Budgetbuch ein. Weil dabei alle bestehenden Anträge, Notizen, Pauschalanträge und Entscheide zu diesem Budget unwiederbringlich gelöscht werden, geschieht das nur nach doppelter Bestätigung (Dialog «Bist du ganz sicher?» und ein Kontrollkästchen, mit dem man das bestätigt). Nach dem Bestätigen schliesst der Dialog sofort, ein Fortschrittsbalken zeigt das laufende Einlesen, am Ende erscheint eine Erfolgs- oder (bei einem Fehler) eine Fehlermeldung
    - Budget: der aktive Tab sieht jetzt beim Öffnen der Seite gleich aus wie nach einem Mausklick (kein hängenbleibender Fokus-Hintergrund)
    - Budget: neuer Wartungsbefehl `occ parlwin:budget-reimport <Jahr>`, um ein Budgetjahr sauber neu aus dem Budgetbuch einzulesen (ersetzt Produktegruppen, Investitionen und Kennzahlen); mit `--purge` werden zusätzlich die Anträge und Pauschalanträge des Jahres gelöscht
    - Budget: die Übersicht oben vergleicht jetzt das Stadtratsbudget (wie vorgelegt) mit dem Fraktionsbudget (mit unseren Anträgen) und zeigt die Differenz je Kennzahl (Ausgaben, Einnahmen, Ergebnis, Steuerfuss, Stellen)
    - Budget: das Anträge-PDF ist nach Departement gruppiert: innerhalb eines Departements zuerst das Budget (Globalbudget, Personal), dann die Investitionen; der Steuerfuss steht in einem eigenen Abschnitt am Ende. Ohne Anträge erscheint «Keine Anträge»
    - Budget: der Steuerfuss-Tab zeigt jetzt den beantragten Steuerfuss und die Differenz zum Vorjahr
    - Budget: die Pauschalanträge sind jetzt einheitlich. Jeder trägt einen Ziel-Typ (Einsparungen, schwarze Null, fester Ertrag, festes Defizit). Die Liste startet leer und wird über «+ Pauschalantrag» befüllt; der frühere Schalter «Defizit automatisch verteilen» und der Knopf «Defizit verteilen» entfallen. Von den absoluten Zielen ist immer nur eines aktiv. Wählt man ein zweites, wird das ältere zur Einsparung 0
    - Budget: die Gesamtsumme geht jetzt exakt auf das vom Stadtrat deklarierte Ergebnis auf. Posten, die in keiner Produktegruppe stehen (interne Verrechnung und Abgrenzung), erscheinen als eigene, abgesetzte Position «Interne Verrechnung / Abgrenzung» beim Departement Finanzen; auf sie sind keine Anträge und keine Pauschalkürzung möglich
    - Budget: die Budgetdaten stammen ausschliesslich aus dem echten Budgetbuch (dem Weisungs-PDF des Budget-Geschäfts). Es gibt keine statische Zwischendatei mehr, und das Einlesen selbst wird an mehreren echten Jahrgängen geprüft
    - Budget: die grünen und roten Differenz-Zahlen sind dunkler und dadurch besser lesbar
    - Budget: ein neu geöffnetes Antragsformular lässt sich mit «Abbrechen» wieder schliessen, ohne einen Antrag anzulegen
    - Budget: das Zielbetrag-Feld der Defizit-Verteilung lässt sich ungestört eintippen. Es wird beim Nachladen (auch durch Änderungen anderer) nicht mehr überschrieben, solange man darin schreibt
    - Budget: der Steuerfuss in der Summenzeile weist aus, wenn er durch die automatische Senkung vom geltenden Wert abweicht («gesenkt von 125%»)
    - Budget: die automatische Steuerfusssenkung bei Überschuss ist jetzt ein echter Antrag. Sie reduziert die Einnahmen in der Summenzeile (der Ertrag geht dadurch auf null) und erscheint am Ende der Antragsliste und des Antrags-PDF
    - Budget: klar geregeltes Zusammenspiel von gewünschtem Ertrag und Steuerfusssenkung. Sind beide Automatiken eingeschaltet, wird ein Überschuss (auch ein als Zielbetrag gewünschter Ertrag) über die Steuerfusssenkung ausgeglichen, sodass der Gesamtertrag null ist
    - Budget: das Anträge-PDF enthält nur noch die tatsächlich einzureichenden Anträge. Ein Pauschalantrag, dessen Einreichen-Entscheid abgeschaltet ist, erscheint nicht mehr darin
    - Budget: der Knopf «Novemberbrief einlesen» erscheint nur noch, wenn wirklich ein passender, mindestens zwei Tage alter Novemberbrief vorliegt (nicht mehr ganzjährig)
    - Budget: ein Pauschalantrag trägt einen Antragsteller (Fraktion, vorbelegt mit der eigenen Fraktion)
    - Budget: der automatische Defizit-Ausgleich und die weiteren Pauschalanträge stehen jetzt in einem gemeinsamen Kasten «Pauschalanträge»
    - Grün und Rot für positive/negative Werte sind jetzt überall in der App identisch und stammen aus einer zentralen Farbdefinition (vorher stellenweise abweichend eingefärbt)
    - Budget: im Kopf der Budgetseite steht jetzt ein Link zur Weisung (dem Budget-Geschäft mit seiner Nummer) auf der Parlamentswebseite
    - Neuer Bereich «Bedienungsanleitung» (vor «Änderungsverlauf»): zeigt die Anleitung direkt im Tool, formatiert aus dem README
    - Jeder Bereich ist jetzt über einen Link direkt aufrufbar und teilbar (z.B. …/#budget); Vor/Zurück im Browser wechselt den Bereich

- 2026-08-24 **1.8.2**
    - Budget-Anträge erhalten Herkunft, Haltung, Prozentwert, unterstützende Fraktionen und Notizen
        - Jeder Antrag hat eine Herkunft «eigen» oder «fremd», wie beim Vorstoss; der Antragsteller wird aus einer Liste gewählt (eigene Anträge: eine Person, vorbelegt mit dem, der ihn einträgt; fremde: eine Fraktion oder Person)
        - Der Betrag lässt sich in CHF oder in Prozent des Budgetwerts der Position eingeben; das jeweils andere Feld wird sofort nachgerechnet, ein Umschalter wechselt zwischen Reduktion (Standard) und Mehrausgabe
        - Steuerfuss-Anträge werden in Prozentpunkten gestellt; der Einfluss auf die erwarteten Steuereinnahmen wird anteilig berechnet
        - Zu jedem Antrag lässt sich unsere Haltung festhalten (eigene: einreichen/nicht einreichen; fremde: unterstützen/nicht/offen) und mit einer Mehrfachauswahl, welche Fraktionen ihn unterstützen. Die eigene Fraktion ist bei Zustimmung automatisch dabei
        - Anträge können Notizen tragen, mit demselben Editor wie überall (Versionen, Löschen mit Wiederherstellen)
        - In der Übersicht zählt nur, was die Fraktion unterstützt; im Sitzungsmodus nur die vom Parlament angenommenen Anträge
        - Ein Pauschalantrag hat einen Einreichen-Entscheid; einzelne Positionen lassen sich davon ausnehmen, der eingesparte Betrag verteilt sich dann neu auf die übrigen
        - Beliebig viele, voneinander unabhängige Pauschalanträge lassen sich anlegen (Einsparung in CHF oder in Prozent des ursprünglichen Aufwands); ihre Kürzungen kumulieren, der automatische Ausgleich auf ein Ziel wird zuletzt gerechnet
        - Vorbereitungs- und Sitzungsanträge werden bei Eindeutigkeit (gleiche Position, gleicher Betrag) automatisch verknüpft und übernehmen die Haltung; im Sitzungsmodus ist der Verknüpfungsstand sichtbar
    - Alle Notizen nutzen jetzt dieselbe Notizenliste und dasselbe Aussehen wie überall (aufklappbare Liste, «+ Neue Notiz», Versionen, Löschen mit Wiederherstellen), auch die Notizen zur Sitzung, die Notizen an einem Traktandum ohne Geschäftsbezug und die nur lesend gezeigten Notizen verknüpfter Sitzungen; der frühere abweichende Editor entfällt vollständig, bestehende Notizen werden automatisch übernommen
    - Filter bieten überall nur noch die Werte an, die tatsächlich vorkommen: der Zuständigkeitsfilter der Geschäfte zeigt nur Personen, die wirklich zuständig sind (nicht jedes Mitglied), der Prioritätsfilter nur vorkommende Stufen, die Vorstoss-Filter nur vorkommende Herkünfte und Status, und bei den Mitgliedern bieten die Kommissions- und Funktionsfilter nur an, was es auch gibt, keine leeren Auswahlmöglichkeiten mehr
        - Ein leerer/undefinierter Wert ist ebenfalls ein echter Wert: gibt es Geschäfte ohne Zuständige, lässt sich nach «Nicht zugewiesen» filtern; gibt es Geschäfte ohne gesetzte Priorität, nach «Undefiniert» (getrennt von «Mittel»)
    - Robustes Nachladen bei schlechter Leitung: kann etwas nicht geladen werden, wird es automatisch immer wieder versucht, bis es klappt (mit wachsender Wartezeit); nichts bleibt mehr dauerhaft «hängen»

- 2026-08-22 **1.8.1**
    - Neuer Bereich «Budget» zur Unterstützung des städtischen Budgetprozesses
        - Budget-Seite mit vier Tabs: Globalbudgets (Teil B), Personalbestand, Investitionsrechnung und Steuerfuss
        - Filter nach Budgetjahr (nur vorhandene Jahre, neuestes zuvorderst), zuständiger Kommission bzw. Departement sowie nach Kostensteigerung in Prozent und in Franken
        - Ständig sichtbare Summenzeile (Total Stellen, Ausgaben, Einnahmen, Ertrag bzw. Defizit, Steuerfuss) mit Differenz zum Vorjahr; sie richtet sich immer nach den gesetzten Filtern
        - Eigene und fremde Anträge je Produktegruppe erfassen; globale Kürzungen werden anteilig zum Aufwand automatisch auf die Produktegruppen verteilt. Ein Defizit wird standardmässig zur schwarzen Null ausgeglichen, ein Überschuss bleibt erhalten, das Ziel (Defizit/Ertrag) ist einstellbar
        - Personalanträge (Stellen mit Betrag, Standardbetrag pro Stelle im Verwaltungsbereich konfigurierbar), Investitionsanträge je Projekt und automatische Steuerfuss-Senkung bei Überschuss
        - Anträge der Fraktion als PDF erzeugen (gesamt oder je Kommission) und Beschlüsse in der Sitzung live mitverfolgen
        - Budgetdaten werden aus den städtischen Budgetbüchern (Teil A und Teil B als PDF) eingelesen; über «+ Neu» lässt sich ein vergangenes Budgetjahr aus der Liste der Jahre mit vorhandenen Unterlagen importieren und der Novemberbrief nachträglich einlesen
        - Beim Import werden je Produktegruppe Globalkredit, Aufwand, Ertrag und Stellen, der vollständige Produktegruppenname, der Auftragstext, die einzelnen Produkte (mit Nettokosten) sowie die Erläuterungen und Begründungen (Stellenplan, Abweichung, Finanzplan, Massnahmen), dazu der Steuerfuss, der Gesamt-Steuerertrag und die Investitionen je einzelnem Projekt (mit Departement, Produktegruppe, Budget- und Planwerten) aus den Büchern übernommen; das Einlesen ist gegenüber dem genauen Seitenaufbau tolerant und wurde gegen die Budgetbücher 2022 bis 2026 geprüft
        - Automatisch erzeugte Kürzungsanträge lassen sich in der Antragsliste eigens filtern (alle, nur manuelle, nur automatische)
        - Filter «Zuständige Kommission»: im Verwaltungsbereich lässt sich jedem Departement seine Sachkommission zuordnen; der Filter engt die Ansicht auf die Departemente der gewählten Kommission ein und ist mit dem Departement-Filter verknüpft
        - Sitzungsmodus (Schalter unten im Budget-Filter): trennt die internen Fraktionsanträge der Vorbereitung von den offiziellen Sitzungsanträgen der Budgetdebatte; im Sitzungsmodus zählen für die Summen nur die angenommenen Sitzungsanträge, und die automatische Verteilung entfällt
        - Die offiziellen Sitzungsanträge werden in die Sitzung mit Budgetdebatte gespiegelt: dort erscheinen dieselben Anträge samt dem Entscheid im Saal (angenommen/abgelehnt/offen), sobald das Budget traktandiert ist
        - Ein neues Budgetjahr wird automatisch eingelesen, sobald dessen Weisung vorliegt; ein vorhandener Novemberbrief wird dabei nachgezogen
        - Beschlüsse zu Budgetanträgen (angenommen/abgelehnt/offen) werden während der Sitzung laufend und für alle gleichzeitig sichtbar mitverfolgt

- 2026-08-22 **1.8.0**
    - In der Geschäfteliste lässt sich neu nach Einreicher filtern, je ein Filter für die Person und für die Partei
        - Beim Person-Filter schaltet «Nur Ersteinreicher» (standardmässig aus) die Auswahl auf den Erstunterzeichner um; sonst zählt jeder Einreicher (Erst- und Mitunterzeichner)
        - Der Partei-Filter zeigt Geschäfte, bei denen ein Einreicher zur gewählten Partei gehört
    - Dokumente lassen sich überall gleich verwalten und zusätzlich mit bestehenden Dateien verknüpfen
        - Neuer Knopf «Verknüpfen» (neben «+ Neues Dokument» und «Hochladen»): eine bestehende Datei über den Dateiauswahldialog einbinden, unabhängig vom Dateinamen; der Dialog startet im Jahres-Ordner, ist aber frei navigierbar
        - Verknüpfte Dokumente sind gekennzeichnet und lassen sich wieder lösen (die Datei selbst bleibt bestehen)
        - Dokument-Ordner sind jahr-basiert statt nach interner Versionsnummer (kein «V6-» mehr im Pfad)
    - Behoben: Änderungen anderer Benutzer liessen die Liste kurz verschwinden und den Scrollbalken/Fokus springen. Sitzungen und Geschäfte aktualisieren sich jetzt an Ort und Stelle, ohne Lade-Flackern
    - «Beschlussantrag» ist neu als Vorstossart wählbar
    - Wichtigkeit (Priorität) ist jetzt in allen Ansichten farblich hinterlegt, auch bei den Traktanden einer Sitzung
    - Eine Sitzung lässt sich jetzt auch mit Vorstössen verknüpfen (eigene wie fremde), im Sitzungsdetail unter «Verknüpfte Vorstösse», damit sie an der Sitzung traktandiert sind

- 2026-08-10 **1.7.34**
    - Ein selbst angelegtes Geschäft lässt sich jetzt mit dem offiziellen Parlamentsgeschäft verknüpfen, genau wie ein Vorstoss mit einem Geschäft
        - In der Maske eines eigenen Geschäfts öffnet «Mit offiziellem Geschäft verknüpfen» einen Auswahldialog, der die ähnlichsten Geschäfte zuoberst vorschlägt (Suche nach Nummer oder Titel möglich); angeboten werden nur offizielle Geschäfte, erledigte eingeschlossen
        - Nach der Wahl ist das eigene Geschäft erledigt und mit dem offiziellen verknüpft
        - Notizen und alle weiteren Angaben (Priorität, Typ, Kommission, Datum, Inhalt, Zuständigkeit) wandern dabei ins offizielle Geschäft, sofern sie dort noch nicht gesetzt sind. Bereits vorhandene Angaben des offiziellen Geschäfts bleiben unverändert
        - Die beiden Geschäfte sind gegenseitig verlinkt und lassen sich hin und her anklicken: das offizielle zeigt die verknüpften eigenen Geschäfte, das eigene verweist zurück aufs offizielle

- 2026-08-07 **1.7.33**
    - Die Auswahlfelder für Kommission, Priorität, Typ und Datum funktionieren überall gleich. Dasselbe Feld sieht überall gleich aus und verhält sich gleich
        - Das Kommissions-Auswahlfeld zeigt die Namen jetzt gekürzt an (wie überall sonst); gespeichert wird weiterhin der volle Name
    - Wer ein eigenes Geschäft anlegt, ist automatisch als zuständig vorausgewählt (vor dem Speichern noch änderbar)
    - Ein Statuswechsel erzeugt jetzt genau einen Eintrag in der Aktionszeitleiste (bisher entstand zusätzlich ein irreführender Zwischeneintrag «→ —»)

- 2026-07-27 **1.7.32**
    - Notizen speichern jetzt nur noch bewusst über das Häkchen; Abbrechen (✕) verwirft
        - Kein automatisches Zwischenspeichern mehr nach fünf Sekunden und kein Speichern beim Verlassen des Feldes. Das führte zu unvollständig gespeicherten Notizen und einer unzuverlässigen Versionsgeschichte
        - Wer eine noch nicht gespeicherte Notiz offen hat und die Seite verlässt (Zurück, anderer Link, Tab schliessen) oder den Dialog schliesst, wird gewarnt
        - Der Versionsverlauf ist wieder verlässlich: jedes bewusste Speichern legt eine Version an, mehrzeilige Notizen gehen nicht mehr verloren
    - Gelöschte Notizen erscheinen wieder in der Aktionszeitleiste als «… hat seine Notiz gelöscht» (mit Wiederherstellen für den Verfasser), nicht mehr zwischen den aktiven Notizen
        - Das gilt auch für Sitzungsnotizen direkt in der Traktandenliste einer Sitzung: gelöscht und wiederhergestellt wird dort über dieselbe Aktionszeitleiste
    - Das «Votum im Rat» erfasst weiterhin der Zuständige; für alle anderen erscheint das Feld nur, wenn ein Votum vorliegt (kein leerer, unbrauchbarer Kasten mehr)

- 2026-07-26 **1.7.31**
    - Eigenes Geschäft anlegen ist vollständiger: das Datum ist auf heute vorbelegt, direkt unter dem Titel steht ein Beschreibungstext (mit Formatierung), der Titel nutzt die ganze Breite
        - Neu wählbar: eine Kommission (nur aktive, höchstens eine, «keine» ist erlaubt)
        - Der Typ kommt aus einer Liste, die der Administrator pflegt; der Status wird aus den bereits vorkommenden Werten vorgeschlagen und lässt sich frei überschreiben
    - Neuer Verwaltungsbereich «Typen für eigene Geschäfte»: Bezeichnungen hinzufügen und löschen, automatisch gespeichert
    - Bei einer neuen Sitzung zeigt «Verknüpfen mit» die Auswahl wieder an. Die aufgeklappte Liste war bisher hinter dem Dialog verborgen

- 2026-07-24 **1.7.30**
    - Die Aktionszeitleiste gibt es jetzt auch bei den Vorstössen, dieselbe Darstellung wie beim Geschäft
    - Sitzungstypen lassen sich wieder anlegen; das Anlegen mit nur einem Namen schlug bisher fehl, und im Bearbeiten stehen alle Felder zur Verfügung
    - Im Sitzungstyp sind die beiden Schalter «Eigene Fraktion» und «Beim Anlegen Verknüpfung anbieten» wieder anklickbar
    - «+ Neue Sitzung» öffnet ein Menü mit je einem Eintrag pro Sitzungstyp; ein Klick darauf führt direkt ins vollständige Formular, ohne definierten Sitzungstyp steht ein Hinweis im Menü
    - Eigene Geschäfte lassen sich jetzt vollständig pflegen: Titel, Typ, Status und Datum sind direkt in der Geschäftsmaske änderbar, und ein selbst angelegtes Geschäft kann wieder gelöscht werden
        - Geschäfte von der Parlamentswebseite bleiben unverändert schreibgeschützt, damit die Angaben aus der Quelle erhalten bleiben
    - «+ Neuer Vorstoss», «+ Eigenes Geschäft» und «+ Neuer Typ» öffnen dieselbe vollständige Maske wie das Bearbeiten, mit allen Feldern
        - Beim Anlegen wird nichts vorab gespeichert: unten stehen «Speichern» und «Abbrechen»; erst «Speichern» legt den Eintrag an und die Maske geht gleich in die Bearbeitung über, sodass sich Dokumente und Notizen direkt anschliessen lassen
        - Ein Klick neben die Maske verwirft nichts mehr. So gehen angefangene Eingaben nicht mehr versehentlich verloren; verworfen wird nur über «Abbrechen»
        - Notizen, Dokumente und der Verlauf erscheinen erst nach dem Speichern, weil sie sich auf einen bereits bestehenden Eintrag beziehen; ein Hinweis in der Maske sagt das
    - Jede Änderung hinterlässt eine Spur: geänderte Angaben und Prioritäten erscheinen mit Vorher- und Nachher-Wert im Verlauf des Geschäfts
    - Das Votum im Rat lässt sich jetzt direkt im Geschäft erfassen: Wortlaut schreiben, laufend automatisch gespeichert, als PDF drucken und archivieren
        - Erfassen darf es der für das Geschäft Zuständige; alle anderen sehen den Wortlaut, können ihn aber nicht ändern
        - Bisher war diese Funktion nur über die Druckansicht erreichbar, ohne Möglichkeit, den Text einzugeben
        - In der Druckansicht öffnet sich der Druckdialog wieder von selbst, und der Knopf «Als PDF speichern / drucken» reagiert wieder. Beides blieb bisher wirkungslos
        - Der Dialog erscheint jetzt auch dann, wenn eine Schriftart nicht geladen werden kann
        - Die Druckansicht übernimmt weiterhin die volle Formatierung, gibt aber nur noch Gestaltungselemente aus: eingebettete Skripte, an Elementen hängender Code für Ereignisse und Verweise mit ausführbarem Ziel erscheinen nicht mehr im Ausdruck
    - Neue Sitzungsnotizen: Notizen, die man in einer Sitzung zu einem verknüpften Geschäft erfasst, haften nun am Geschäft (nicht mehr nur an dieser einen Sitzung)
        - Sie erscheinen automatisch bei jeder aktuellen und künftigen Sitzung, an der dasselbe Geschäft hängt, auch wenn das Geschäft auf eine spätere Sitzung verschoben wird
        - Im Geschäft selbst erscheinen die Sitzungsnotizen separat unter den normalen Notizen, aufklappbar und standardmässig eingeklappt
    - Der Hinweistext beim Synchronisations-Zeitplan nennt jetzt die tatsächlich vorbelegten Standardzeiten (alle Wochentage um 10:00 und 18:00 Uhr) statt der früheren Zeiten
    - Selbst angelegte Geschäfte bleiben bei der automatischen Aktualisierung erhalten. Bisher konnten sie bei einer Synchronisation fälschlich verschwinden
    - Die Gesamt-Testauswertung zeigt nur noch Ergebnisse des aktuellen Laufs; ein liegengebliebener Bericht eines früheren Laufs wurde bisher mitgezählt
    - Beim Betrieb bekommt kein Dienst mehr ein Verzeichnis des Servers zu sehen: die Routing-Einstellungen des vorgelagerten Webservers stecken jetzt in seinem Image; beim Aktualisieren wird er mitgebaut (`--build`, siehe Betriebsanleitung)

- 2026-07-20 **1.7.29**
    - Notizen bei Vorstössen funktionieren jetzt genau gleich wie bei Geschäften: derselbe Editor mit Formatierung, ein Versionsverlauf zum Zurückblättern und Übernehmen älterer Fassungen, Zwischenspeichern während des Tippens, sofortiges Speichern beim Verlassen sowie Löschen und Wiederherstellen durch den Verfasser
    - Eingereichte Geschäfte werden dem einreichenden Fraktionsmitglied wieder automatisch als zuständig zugeordnet, auch wenn die Parlamentswebseite den Namen in der Reihenfolge «Nachname Vorname» liefert
    - Läuft die automatische Aktualisierung ohne eigenen Zeitplan, gilt neu ein sinnvoller Standard: zwei Läufe an allen Wochentagen um 10:00 und um 18:00 Uhr; dieser Standard erscheint in der Verwaltung vorbelegt und lässt sich dort bearbeiten
    - Die Funktions- und Entwickler-Dokumentation wurde vollständig ausformuliert: alle Auswahlwerte, Standard-Sortierungen, Berechtigungen und Fehlerfälle sind nun vollständig beschrieben

- 2026-07-19 **1.7.28**
    - Jede Eingabe speichert überall sofort. Die Knöpfe zum Abbrechen und Speichern entfallen in der ganzen App (Konsistenz)
        - Vorstösse: Neu-Anlegen über einen minimalen Titel-Dialog («Erstellen»), danach öffnet direkt die Bearbeitung; Notizen speichern beim Verlassen des Editors
        - Sitzungstypen: Bearbeiten per Klick auf die Karte, jede Eingabe speichert sofort; Neu-Anlegen über einen minimalen Namens-Dialog
        - Auch die Dialoge «Eigenes Geschäft», «Neue Sitzung» und «Neues Dokument» kommen ohne Abbrechen-Knopf aus (✕ schliesst)
    - Die Priorität ist neu auch in der Geschäfts-Detailansicht sichtbar und einstellbar
    - Verbindliche Design-Anforderungen und eine vollständige Funktions-Spezifikation sind neu dokumentiert (CONTRIBUTING, FEATURES)
    - Der Browser-Testlauf prüft immer den aktuellen Stand: das Image für den Test wird vor jedem Lauf neu gebaut, der Testbericht liegt in einem frischen Verzeichnis pro Lauf
    - Kürzel gelten neu überall: die definierten Kurzformen kürzen Status sowie Partei-, Fraktions- und Kommissionsnamen, in allen Listen, Karten und Auswahlfeldern; das Suchtext-Feld der Verwaltung schlägt zusätzlich die aktuellen Fraktions- und Parteinamen vor
    - Der Zeitplan der automatischen Synchronisation ist in der Verwaltung einstellbar: beliebige Einträge mit Wochentagen (Mo–So) und Uhrzeit, mit Hinzufügen und Löschen; verpasste Zeitpunkte werden nachgeholt

- 2026-07-18 **1.7.27**
    - Vorstösse werden wieder angezeigt. Die Liste blieb komplett leer («Keine Vorstösse vorhanden»), sobald ein Vorstoss ohne Notiz, Zuständigkeit oder Ansprechpartner gespeichert war
    - Der Inhalt eines Vorstosses wird beim Bearbeiten nicht mehr durchgehend fett dargestellt

- 2026-07-18 **1.7.26**
    - Eine nicht gesetzte Priorität wird in der Übersicht wieder als «—» (nicht gesetzt) angezeigt und lässt sich auch wieder auf «nicht gesetzt» zurückstellen. Vorher erschien sie fälschlich als «Mittel»

- 2026-07-18 **1.7.25**
    - Vorstösse haben jetzt Notizen, wie die Geschäfte, im selben Formatierungs-Editor
    - Ein Vorstoss lässt sich mit einem Geschäft verknüpfen und so als Vorstufe abschliessen: die Auswahl schlägt die zum Titel ähnlichsten Geschäfte zuerst vor (sonst die neuesten); beim Verknüpfen wird die Priorität des Vorstosses ins Geschäft übernommen und der Vorstoss auf «erledigt» gesetzt
    - Im Geschäft werden die verknüpften Vorstösse mit ihren Angaben (Haltung, Zuständigkeit, Notizen) angezeigt

- 2026-07-18 **1.7.24**
    - Behoben: Ein gespeicherter Vorstoss zeigte beim Öffnen keine Daten mehr. Titel, Zuständigkeit, Haltung und Inhalt werden wieder korrekt geladen und angezeigt
    - Die Vorstoss-Übersicht ist jetzt wie die Geschäfte aufgebaut: ein Klick auf eine Karte öffnet die Bearbeitung; ein separater Löschen-Knopf entfällt. Der Lebenszyklus wird über den Status gesteuert
    - Vorstösse haben neu eine Priorität (hoch, mittel, tief; Standard nicht gesetzt); hohe Vorstösse werden in der Übersicht hervorgehoben, tiefe abgeschwächt, wie bei den Geschäften

- 2026-07-18 **1.7.23**
    - Beim Erfassen eines neuen Vorstosses ist man selbst als zuständig vorausgewählt
    - Beim Erstellen eines Dokuments (Geschäfte und Vorstösse) ist der Dateiname bereits mit dem Titel vorbelegt. Leerzeichen werden zu Unterstrichen, der Cursor steht am Ende, sodass nur noch eine Ergänzung (z.B. «-rede») angehängt werden muss

- 2026-07-18 **1.7.22**
    - Die App-Aktualisierung bleibt nicht mehr im Wartungsmodus stecken: Lässt sich eine Datenbank-Anpassung bei der Aktualisierung nicht anwenden, stoppt der Dienst jetzt zuverlässig und macht den Fehler sichtbar, statt unerreichbar hängen zu bleiben. Nach einem Neustart läuft die Aktualisierung erneut

- 2026-07-17 **1.7.21**
    - Jedes Geschäft hat neu eine Priorität (hoch, mittel, tief)
        - Eine nicht gesetzte Priorität wird wie «mittel» behandelt
        - In den Übersichten werden Geschäfte mit hoher Priorität dezent hervorgehoben und solche mit tiefer Priorität abgeschwächt (sichtbar, aber zurückhaltend)
        - Neuer Filter nach Priorität
    - Der «Neuer Vorstoss»-Dialog nutzt jetzt dieselben Eingabe-Elemente wie die übrigen Ansichten
        - Die Art wird aus den bekannten Vorstoss-Arten gewählt und lässt sich frei überschreiben
        - Die Zuständigkeit ist eine Personen-Liste statt eines Freitextfelds
        - Der Inhalt wird im selben Formatierungs-Editor wie die Notizen erfasst
        - Dokumente lassen sich anlegen, hochladen oder aus dem Vorstoss-Ordner auswählen
        - Bei einem fremden Vorstoss lassen sich zusätzlich die Haltung (miteinreichen, unterstützen, Stimmfreigabe, ablehnen, Ablehnungsantrag stellen), die Herkunftsfraktion und die Ansprechpartner dieser Fraktion erfassen

- 2026-07-16 **1.7.20**
    - Der Löschen-Knopf einer Notiz zeigt neu ein Mülleimer-Symbol. So ist er klar vom Schliessen-Kreuz (✕) des Fensters unterscheidbar und wird nicht mehr verwechselt
    - Ein Klick auf das Schliessen-Kreuz eines Dialogs schliesst nur noch den Dialog und wird nicht mehr an dahinterliegende Elemente weitergegeben

- 2026-07-16 **1.7.19**
    - Beim Blättern durch die Versionen einer Notiz wird der tatsächliche Arbeitsstand gespeichert
        - «Zur neuesten Version» (»») bringt wieder den aktuellen Bearbeitungsstand zurück, nicht die zuletzt gespeicherte Fassung
        - Automatisches Speichern und der Fokus-Verlust sichern immer den Arbeitsstand
    - Eine ältere Fassung lässt sich wiederherstellen: zur gewünschten Version zurückblättern und mit dem Haken bestätigen. Die alte Fassung wird als neue aktuelle Version übernommen, der bisherige Verlauf bleibt vollständig erhalten
    - Abbrechen während des Blätterns verwirft die laufende Bearbeitung, ohne etwas zu speichern

- 2026-07-16 **1.7.18**
    - Der Löschen-Knopf einer Notiz sitzt jetzt ganz rechts, bündig mit dem Wiederherstellen-Knopf in der Aktionszeitleiste

- 2026-07-15 **1.7.17**
    - Notizen erfassen und bearbeiten laufen jetzt vollständig gleich ab
        - Eine neue Notiz öffnet sofort denselben Editor wie das Bearbeiten. Die Notiz wird erst gespeichert, sobald sie Text enthält
        - Eine neu getippte Notiz erscheint nicht mehr doppelt (einmal im Editor, einmal als fertiger Eintrag)
        - Wird der Editor leer geschlossen (Haken oder Verlassen des Feldes), entsteht keine leere Notiz mehr
        - Der Knopf «Neue Notiz» bleibt immer sichtbar

- 2026-07-15 **1.7.16**
    - Der Browser-Testlauf arbeitet vollständig mit einer eigenen, beim Bauen erstellten Kopie der Tests
        - Er greift nicht mehr auf das Arbeitsverzeichnis zu: Änderungen während eines laufenden Tests verfälschen das Ergebnis nicht mehr, und ein Testlauf kann am Arbeitsstand nichts mehr verändern
        - Der Testbericht wird nach dem Lauf aus dem Container geholt und gehört dem angemeldeten Benutzer, nicht mehr dem Systemverwalter
        - Der Testlauf läuft ohne besondere Rechte

- 2026-07-14 **1.7.15**
    - Die ausgelieferten Container werden neu automatisch darauf geprüft, dass sie keine Shell und keine Skriptsprache enthalten. Wer Codeausführung im Container erreicht, findet dort kein Werkzeug vor, mit dem er weiterkommt
    - Der Browser-Testlauf lädt seine Werkzeuge nicht mehr bei jedem Durchgang aus dem Internet nach; er läuft dadurch verlässlich durch, auch wenn die Paketquelle gerade nicht erreichbar ist

- 2026-07-14 **1.7.14**
    - Die Ordnerstruktur im Fraktions-Ordner wird zuverlässig auf den aktuellen Stand gebracht
        - «40_Wahlkampf» heisst neu «50_Wahlkampf», «50_Medien» neu «60_Medien». Die Inhalte wandern mit
        - Erst danach entsteht «40_Vorstösse», damit die Nummern nicht doppelt vergeben werden; die Nummerierung läuft lückenlos in 10er-Schritten
        - Blieb ein Ordner aus einem früheren, abgebrochenen Lauf unter dem alten Namen zurück, wird sein Inhalt jetzt übernommen und der alte Ordner entfernt; gleichnamige Dateien werden dabei nie überschrieben

- 2026-07-14 **1.7.13**
    - Notizen haben einen eigenen Bereich (direkt nach dem Beschluss) und stehen nicht mehr in der Aktionszeitleiste
        - Statt eines grossen leeren Formulars erscheint nur ein Knopf «Neue Notiz». Der Editor öffnet sich erst auf Klick
    - Eine gelöschte Notiz bleibt mit ihrem Inhalt gespeichert und wird ausgeblendet
        - In der Aktionszeitleiste erscheint «… hat seine Notiz gelöscht»; der Verfasser kann das Löschen rückgängig machen, worauf die Notiz samt Verlauf zurückkehrt
    - Beim Bearbeiten einer Notiz bleibt die bisherige Fassung als Version erhalten
        - Im Editor lässt sich mit «←» und «→» durch die Versionen blättern; «»» führt zurück zur neuesten Fassung
        - Ältere Fassungen werden nur angezeigt, bearbeitet wird immer die neueste
    - Der Absatz-Knopf ist aus der Formatierungsleiste verschwunden (Zeilenumbrüche genügen)
    - Notizen sehen in der Vorschau genauso aus wie fertig dargestellt, mit sichtbaren Aufzählungspunkten und Absatzabständen
    - Zuständigkeit wird automatisch gesetzt, wenn Fraktionsmitglieder ein Geschäft eingereicht haben, in der Reihenfolge der Einreicher und mit Vorrang vor der Zuweisung nach Kommission
    - Im Änderungsverlauf sind alle Einträge der aktuellen Version aufgeklappt, ältere bleiben zugeklappt
    - Die Synchronisation bricht nicht mehr mitten im Lauf ab

- 2026-07-14 **1.7.12**
    - Notiz erfassen: Ein Klick auf die Formatierungsleiste (Fett, Kursiv, Aufzählung …) verwarf bisher den bereits getippten Text und speicherte die Notiz vorzeitig
        - Der getippte Text bleibt beim Formatieren nun erhalten; gespeichert wird erst, wenn das Eingabefeld wirklich verlassen wird
    - Das Notizfeld sitzt nicht mehr in einem überflüssigen Rahmen: es beginnt kompakt, wächst mit dem Inhalt und rollt erst, wenn es seine maximale Höhe erreicht
    - Rückmeldungen wie «Notiz gespeichert» erscheinen neu als gewohnte Nextcloud-Benachrichtigung statt als übersehbare Zeile am Seitenende

- 2026-07-10 **1.7.11**
    - Behoben (seit 1.6.2): Beim langsamen Tippen einer Notiz oder eines Fraktionsbeschlusses erschien dieselbe Änderung mehrfach im Verlauf
        - Zwischenspeichern während des Tippens führt die Stände nun in einem einzigen Eintrag zusammen
        - Erst beim Verlassen des Feldes wird definitiv gespeichert und das Eingabefeld geleert; nur ein späteres, erneutes Bearbeiten erzeugt einen neuen Verlaufseintrag
    - Bei fehlender Office-Integration meldet der Testlauf die Ursache und endet mit einem Fehler

- 2026-06-25 **1.7.10**
    - Einheitliche Bedienung: «Neue Sitzung» erscheint nun wie «Neuer Vorstoss», «Neuer Typ» und «Eigenes Geschäft» als beschrifteter Knopf statt als rundes Symbol; Filter erscheinen überall in der Seitenleiste

- 2026-06-24 **1.7.9**
    - Neuer Bereich «Vorstösse» (zwischen Kommissionen und Sitzungstypen): politische Vorstösse erfassen und verwalten
        - Herkunft «eigene» oder «fremde»; bei fremden Vorstössen lässt sich die eigene Haltung als Beschluss festhalten
        - Status neu, Entwurf, bereit, eingereicht, erledigt oder pausiert; mit Zuständigkeit, Art und Inhalt
        - Filter nach Herkunft und Status sowie Suche nach Titel, Art und Zuständigkeit
        - Dokumente im Ordner «Fraktion/40_Vorstösse» (10_Eigene/20_Fremde) werden automatisch als Vorstösse übernommen

- 2026-06-24 **1.7.8**
    - In einer aufgeklappten Sitzung lassen sich To-dos erfassen, die als Karte im Deck-Board «Fraktion» (Spalte «To-do») landen, mit Bezug auf die Sitzung
    - Änderungsverlauf: die Einträge werden nun sauber als Liste mit Aufzählung, Verschachtelung und Fettschrift dargestellt statt als zusammenhängender Textblock

- 2026-06-24 **1.7.7**
    - Sitzungstypen können «beratene» Kommissionen festlegen: die in diesen Kommissionen hängigen Geschäfte werden für künftige Sitzungen dieses Typs automatisch verknüpft (regelmässig im Hintergrund, sodass kurz vor der Sitzung alles bereitsteht)

- 2026-06-24 **1.7.6**
    - In einer aufgeklappten Sitzung lassen sich Geschäfte verknüpfen: bereits verknüpfte Geschäfte werden aufgelistet, weitere können über eine Auswahl hinzugefügt und einzeln wieder entfernt werden

- 2026-06-24 **1.7.5**
    - Zu jeder Sitzung lassen sich Dokumente ablegen und öffnen (im Ordner «Fraktion/10_Sitzungen/{Jahr}», nach Sitzungsdatum benannt), gleiche Bedienung wie die Dokumente bei den Geschäften

- 2026-06-24 **1.7.4**
    - Behoben: Beim automatischen Aktualisieren (wenn jemand anderes etwas speichert) sprangen die Sitzungs- und die Geschäftsliste an den Anfang; sie werden nun an Ort und Stelle aktualisiert, ohne dass die Ansicht springt

- 2026-06-24 **1.7.3**
    - Verknüpfte Sitzungen zeigen nun die Notizen der jeweils anderen Sitzungen der Verknüpfung gesammelt an (nur Anzeige); eine Sitzung lässt sich direkt wieder entkoppeln, wobei alle Notizen an ihrem Platz bleiben

- 2026-06-24 **1.7.1**
    - Notizen lassen sich jetzt formatieren: Eingabe über eine Werkzeugleiste mit Fett, Kursiv, Unterstrichen, Durchgestrichen, Überschriften, Aufzählungen, nummerierten Listen, Zitat, Code und Links
        - Alle Notizfelder (Geschäfte, Sitzungen, Traktanden) verwenden denselben Editor; neue und bestehende Notizen werden formatiert angezeigt
        - Intern werden Notizen als Markdown gespeichert
    - Gemeinsames Aufgaben-Board: Ein Deck-Board «Fraktion» wird automatisch angelegt und mit der Fraktionsgruppe geteilt (analog zum gemeinsamen Ordner und Kalender), mit den Spalten «To-do», «In Arbeit» und «Erledigt». Ist Deck nicht installiert, bleibt die Funktion einfach inaktiv
    - Erweiterte Ordnerstruktur im Fraktionsordner: neuer Ordner «40_Vorstösse» mit den Unterordnern «10_Eigene» und «20_Fremde»; die bisherigen Ordner «Wahlkampf» und «Medien» heissen neu «50_Wahlkampf» und «60_Medien». Die Inhalte werden dabei automatisch und verlustfrei übernommen
    - Sitzungen lassen sich verknüpfen: Sitzungstypen können «Verknüpfen» aktivieren; beim Anlegen einer solchen Sitzung kann sie mit einer anderen Sitzung verknüpft werden (zukünftige Sitzungen zuerst, danach vergangene)
    - Neuer Tab «Änderungsverlauf» zeigt diese Änderungsliste direkt in der App

- 2026-06-24 **1.7.0**
    - Tab «Mitglieder»: neue Sortier- und Filtermöglichkeiten
        - Sortierung wählbar über «Sortieren»: Funktion (Standard), Fraktion, Partei, Name
        - Standard-Sortierung nach Funktion: Fraktionspräsident, Stellvertreter, Kommissionspräsident, Kommissionsmitglied, danach Partei und Name
        - Neuer Filter «Funktion»: nur Fraktionspräsidenten oder nur Kommissionspräsidenten anzeigen
        - Neuer Filter «Kommission»: nur Mitglieder einer bestimmten Kommission anzeigen
        - Sortieren und Filtern sind nun deutlich voneinander abgegrenzt (eigene Abschnitte)
    - App-Symbol einfarbig wie die übrigen Nextcloud-Apps (vorher als einziges zweifarbig)
    - Neue Sitzungen sind als Datum standardmässig auf eine Woche im Voraus vorbelegt
    - Behoben: In der Geschäftsliste war der Beschluss nicht lesbar. Die Spalte war zu schmal und schnitt den Text ab (z.B. nur «Zu» statt «Zustimmung»); sie ist jetzt breit genug
    - Behoben: Bei nur einem Sitzungstyp liess sich keine neue Sitzung anlegen. Der «+»-Knopf führte die Aktion direkt aus, statt das Auswahlmenü zu öffnen; jetzt erscheint immer das Menü
    - Behoben: In der Geschäfts-Detailansicht sprengten lange Verfasser-Listen die Breite; die Tabelle bricht jetzt um. «Einreichende» heisst neu «Einreicher», und die Rollen erscheinen ohne Schrägstrich-Gendern (z.B. «Erstunterzeichner» statt «Erstunterzeichner/-in»)

- 2026-06-19 **1.6.2**
    - Behebt, dass sich die App nach einem Nextcloud-Upgrade nicht mehr aktivieren liess («could not enable app»): Eine Datenbank-Anpassung beim Aktivieren verwendete eine in Nextcloud 34 entfernte interne Funktion und brach die Aktivierung ab. Sie ermittelt den Tabellennamen jetzt über die System-Konfiguration

- 2026-06-19 **1.6.1**
    - Weitere Anpassungen an Nextcloud 34 (Fortsetzung von 1.6.0):
        - Geschäfts- und Sitzungslisten laden wieder vollständig (Nextcloud 34 wies grosse Listenabfragen mit «Interner Serverfehler» ab; betraf auch die Verwaltungsseite und die Status-Kürzel)
        - Auch die Verwaltungsseite öffnet wieder fehlerfrei (gleiche in Nextcloud 34 entfernte interne Schnittstelle wie bei der Startseite)
        - Seitenleiste sieht wieder genau wie die übrigen Nextcloud-Apps (z.B. Dateien) aus: durchgängig Nextclouds Standard-Aufbau und -Symbole übernommen (statt eigener Darstellung mit Emoji), inklusive korrektem Hintergrund und Layout nach der Aktualisierung

- 2026-06-19 **1.6.0**
    - Kompatibilität mit Nextcloud 34 wiederhergestellt: Nextcloud wurde kurz nach der letzten Veröffentlichung von Version 33 auf 34 angehoben. Dieser Versionssprung brachte mehrere Änderungen, mit denen das bisherige Tool nicht mehr zusammenpasste. Es wurde unter Nextcloud 34 sogar automatisch abgeschaltet. Die folgenden Anpassungen stellen die Kompatibilität wieder her (fortgesetzt in 1.6.1):
        - Die App bleibt nach Aktualisierungen von Nextcloud aktiv: die obere Nextcloud-Versionsgrenze wurde aufgehoben, sodass ein Nextcloud-Upgrade die App nicht mehr automatisch deaktiviert
        - Lauffähig unter Nextcloud 34: die Startseite lädt wieder (eine in Nextcloud 34 entfernte interne Schnittstelle wird nicht mehr verwendet; vorher «Interner Serverfehler»)
    - Die Uhrzeiten der automatischen Synchronisation sind konfigurierbar (Standard 03:00 und 15:00 Uhr)
    - Behoben: Automatische Synchronisation lief nicht

- 2026-06-18 **1.5.3**
    - Hatte ein Mitglied selbst schon einen «Fraktion»-Ordner mit der Gruppe geteilt, wird dieser jetzt sauber in den offiziellen Ordner überführt: der bisherige Ordner bleibt beim Eigentümer als «Fraktion.bak» erhalten, sein Inhalt (auch eigene Unterordner und Dateien) wird in den offiziellen Ordner übernommen, und alle anderen Mitglieder sehen nur noch den offiziellen Ordner
    - Beim Zusammenführen gehen keine Dateien verloren: bei gleichem Namen wird die übernommene Datei als «name.migrated» abgelegt
    - Der offizielle Fraktionsordner erscheint bei allen Mitgliedern zuverlässig unter «Fraktion» (nicht mehr versehentlich als «Fraktion (2)»)

- 2026-06-18 **1.5.2**
    - Der geteilte Fraktionsordner erscheint jetzt zuverlässig bei allen Mitgliedern, auch wenn die Freigabe zuvor nicht automatisch angenommen wurde oder ein Mitglied erst später dazukam (die Freigabe wird beim Öffnen und bei jeder Gruppenänderung für alle Mitglieder bestätigt)

- 2026-06-17 **1.5.1**
    - Status-Kürzel-Verwaltung: Suchtext-Feld nutzt jetzt die volle verfügbare Breite, das Kürzel-Feld behält eine passende Breite und der Löschen-Knopf beansprucht nur den nötigen Platz

- 2026-06-17 **1.5.0**
    - Geschäfteliste zeigt wieder zuverlässig alle Geschäfte: eine einzelne unvollständige Datenzeile (fehlendes Quell-Datum) blendete bisher die gesamte Liste aus («Keine Geschäfte gefunden»)
    - Synchronisation bricht nicht mehr ab, wenn Miteinreicher importiert werden
    - Namen von Einreichern werden korrekt dargestellt (keine «&#39;»-Zeichen mehr bei Apostrophen)
    - Geschäfte lassen sich serverseitig nach Status filtern
    - Geteilter Fraktionsordner erscheint jetzt zuverlässig bei allen Mitgliedern und bleibt erhalten (wurde vorher teils wieder entfernt)
    - Geteilter Fraktionskalender erscheint und ist bearbeitbar bei allen Mitgliedern
    - Fraktionsordner und Kalender werden automatisch beim Öffnen und bei Wechsel der Fraktionsgruppe geprüft und ergänzt. Der Knopf von Hand und die Einstellung «Kalender-Benutzer» entfallen (es wird immer das Administratorkonto verwendet)
    - Eigene Geschäfte lassen sich wieder anlegen (Speicherfehler behoben)
    - Status-Kürzel bleiben gespeichert, werden automatisch gespeichert und in der Verwaltung korrekt angezeigt (vorher «[object Object]» bzw. in Firefox eine leere Liste durch zwei sich überschreibende Implementierungen)
    - Beschluss- und Notizänderungen erscheinen bei allen Mitgliedern sofort ohne Neuladen
    - Zusammenarbeit mehrerer Mitglieder durchgehend mit einem Test über mehrere Benutzer abgesichert (Ordner, Kalender, Dokumente, Echtzeit)

- 2026-06-15 **1.4.1**
    - Fraktionsordner und Kalender funktionieren jetzt korrekt mit Gruppenmitgliedern
        - Das Administratorkonto legt Ordner und Kalender an und teilt sie mit der Gruppe
        - Alle Mitglieder sehen Ordner und Kalender
        - Dateien und Termine für alle Mitglieder lesbar und bearbeitbar

- 2026-06-14 **1.3.4**
    - Status-Kürzel in der Verwaltung
        - Textersetzungen für lange Statusbeschriftungen (z.B. «BSKK»)
        - Automatisches Speichern nach 5s oder beim Verlassen des Feldes
    - Dokumente hochladen: bestehende Dateien direkt hochladen
    - Eigene Geschäfte erstellen: Geschäfte ausserhalb des Parlamentsregisters
    - Fraktions-Infrastruktur automatisch beim Start prüfen

- 2026-05-29 **1.3.3**
    - Miteinreicher aus Parlamentswebseite einlesen
        - Alle Einreicher mit ihrer Rolle in der Detailansicht
        - Namen als Zusatzzeile in Geschäftsliste
    - Behoben: Freier Text im Fraktionsentscheid korrekt anzeigen
    - Geschäftslisten: Nr., Datum, Typ untereinander in Nr.-Spalte
    - Sitzungsliste: Status-Spalte entfernt
    - Aktionszeitleiste: Uhrzeit unter Datum

- 2026-05-27 **1.3.2**
    - Versionsnummer in Navigationsleiste (aus info.xml)
    - Synchronisation: 2x täglich (03:00 + 15:00 Uhr)
    - Das Feld für den Beschluss ist überall gleich
        - Kartensicht, Tabellenansicht, Detailansicht gleich
        - Freitext-Beschlüsse korrekt gespeichert

- 2026-05-27 **1.3.1**
    - Notizen speichern in der Sitzungsliste automatisch
        - Beim Verlassen des Feldes oder nach 5s Pause
        - «+»-Knopf entfernt
    - Gemeinsame Hilfsfunktionen für Namen und Notizen
        - An einer Stelle statt in jeder Ansicht
        - Doppelter Code beseitigt

- 2026-05-27 **1.3.0**
    - Ungültige HTML-Struktur in Geschäfts-Detail behoben
    - Fehler beim Laden der Kommissionsliste behoben
    - Teststabilität verbessert: Eine Fehlermeldung in der Konsole des Browsers lässt den Test scheitern
    - Hinweise von PHPUnit in den Tests gegen die echte Webseite behoben

- 2026-05-27 **1.2.9**
    - WebSocket-Verbindung funktioniert wieder
        - Nginx-Pfad korrekt konfiguriert
        - Name des Container-Dienstes angepasst
    - Nextcloud bleibt nicht im Wartungsmodus hängen
    - Beschlusstext speichert beim Feldverlust, nicht sofort

- 2026-05-26 **1.2.8**
    - Synchronisations-Zuverlässigkeit verbessert
        - Fehler während der Synchronisation führen zu keinen falschen Löschungen
    - Traktanden einzeln abgeglichen statt neu angelegt
        - Bestehende Notizen bleiben
    - Gelöschte Objekte bei der nächsten Synchronisation automatisch wiederhergestellt
    - Migrationen beim Start zuverlässig ausgeführt
    - Notizen/Beschlüsse mit Maus verschiebbar (nur über ⠿-Symbol)
    - Das Feld für den Beschluss ist überall gleich, ein freier Text speichert automatisch
    - Formular-Beschriftungen einheitlich

- 2026-05-24 **1.2.7**
    - Interne Fraktionssitzungen in Liste
        - Mit Titel, Zweck, Traktanden, Notizen
    - Erstellungsformular im Stil des Nextcloud-Kalenders
    - Interne Sitzungen gekennzeichnet
    - Der Abgleich mit dem Parlament löscht interne Sitzungen nicht
    - «Fraktionsmitglieder ↔ Nextcloud-Benutzer»: auch inaktive Personen anzeigen

- 2026-05-22 **1.2.6**
    - Fehler beim Erstellen einer Sitzung aus einer Vorlage behoben

- 2026-05-21 **1.2.5**
    - Sitzungstyp-Formular vollständig funktionsfähig
    - Notizen pro Sitzung (Protokollführung)
    - Kommissionen per Suchfeld findbar
    - Dokumente direkt aus dem Tool erstellen

- 2026-05-24 **1.2.4**
    - Notizen und Beschlüsse speichern automatisch
        - Kein «Speichern»-Knopf mehr
        - Bei Fokusverlust oder nach 5s Pause
    - Beim Speichern flimmert nichts
    - Offene Fenster und Auswahllisten bleiben bei gleichzeitiger Arbeit offen
    - Zeitleiste zeigt «Von: X → Nach: Y»
    - Traktanden-Tabelle: Karten-Layout auf schmalen Bildschirmen
    - Dokument-Links (PDF) direkt beim Traktandum

Einzelheiten zu den Versionen vor 1.2.4 stehen im Verlauf von Git.
