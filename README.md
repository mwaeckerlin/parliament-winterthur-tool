# Parlament Winterthur Tool

Geschäfte vorbereiten, Zuständigkeiten verteilen und Fraktionsbeschlüsse festhalten, gemeinsam in Nextcloud.

Das Parlament-Winterthur-Tool verbindet die öffentlichen Geschäfte, Sitzungen, Traktanden und Stadtratsbeschlüsse mit den Notizen, Vorstössen und Budgetanträgen der Fraktion.

## Zweck

Die Fraktion findet die amtlichen Unterlagen und ihren Arbeitsstand in derselben Anwendung. Vor der Sitzung bereiten die Zuständigen ihre Geschäfte vor. Während der Beratung hält der Protokollführer die Beschlüsse fest; Änderungen erscheinen auch bei den anderen angemeldeten Benutzern.

Die App übernimmt öffentliche Daten nach Zeitplan, standardmässig um 10:00 und 18:00. Fraktionsinterne Angaben speichert sie in der eigenen Nextcloud-Installation. Deren App-Freigabe bestimmt den Zugriff: Für einen auf die Fraktion beschränkten Zugang muss der Administrator die App entsprechend freigeben.

## Funktionen

| Bereich | Aufgabe |
| --- | --- |
| Geschäfte | Amtliche Unterlagen finden, Zuständige und Prioritäten festlegen, Notizen und Beschlüsse führen. |
| Sitzungen | Traktanden vorbereiten, Geschäfte und Vorstösse verknüpfen, Dokumente und Aufgaben ablegen. |
| Kommissionen und Mitglieder | Besetzung, Zuständigkeiten und pendente Geschäfte nachschlagen. |
| Stadtratsbeschlüsse | Veröffentlichte Beschlüsse mit ihren Dokumenten durchsuchen und intern kommentieren. |
| Vorstösse | Eigene Entwürfe und fremde Vorstösse bearbeiten, die Haltung der Fraktion festhalten und später das amtliche Geschäft verknüpfen. |
| Budget | Globalbudgets, Personal, Investitionen und Steuerfuss beraten, Anträge erfassen und ihre Wirkung vergleichen. |
| Fragestunde | Fragen sammeln, besprechen und einer Fragestunde und einem einreichenden Mitglied zuweisen. |
| Gemeinsame Arbeit | Änderungen in Echtzeit sehen und frühere Notizfassungen sowie protokollierte Änderungen nachlesen. |

Die Regeln zu Instrumenten und Verfahren stehen im [Parlamentsbetrieb](https://github.com/mwaeckerlin/parliament-winterthur-tool/blob/master/PARLAMENTSBETRIEB.md). Die [Funktionsübersicht](https://github.com/mwaeckerlin/parliament-winterthur-tool/blob/master/FEATURES.md) und die [Testübersicht](https://github.com/mwaeckerlin/parliament-winterthur-tool/blob/master/TESTS.md) ordnen Funktionen und Prüfungen über ihre Nummern einander zu.

## Bedienung

### Einstieg

1. **Vor der Fraktionssitzung:** Der Hauptzuständige liest seine Geschäfte und schreibt eine Empfehlung in die Notiz.
2. **In der Fraktionssitzung:** Die Fraktion bespricht die Empfehlungen am Bildschirm und hält die Beschlüsse im Geschäft fest.
3. **Vor der Parlamentssitzung:** Jedes Mitglied ruft seine Geschäfte auf und hat die Argumente zur Hand.
4. **Nach der Sitzung:** Der neue Stand erscheint mit der nächsten Synchronisation, nach Zeitplan oder von Hand mit «Jetzt synchronisieren» in der Verwaltung.

### Ansichten und Aufgaben

#### Geschäfte

Alle politischen Geschäfte (Anträge, Motionen, Interpellationen …) als Tabelle mit Suche und aktuellem Stand. Die Mehrfachauswahlen filtern nach Status, Typ, Zuständigkeit, Beschluss, Priorität, Einreicher und Partei. «Nur Ersteinreicher» beschränkt die Suche nach Einreichern auf den Erstunterzeichner. Nach dem Filtern zeigt die Liste höchstens die neuesten 500 Treffer; die Suche berücksichtigt den vollständig geladenen Bestand. Erledigte und abgeschlossene Geschäfte sind ausgeblendet, bis der Schalter «Erledigte anzeigen» sie einblendet. Im Ausdruck bleiben gewählte Prioritäten und zuständige Personen lesbar. Leere Angaben erscheinen als «—». Das Beschlussfeld an der schmalen Geschäftskarte trägt die sichtbare Beschriftung «Beschluss» und speichert wie in der Tabelle.

#### Sitzungen

Kommende Parlaments- und Kommissionssitzungen samt Traktandenliste. Der Filter «Zuständigkeit» zeigt nur die Sitzungen mit Traktanden, deren Geschäft die gewählte Person hauptverantwortlich führt, und darin nur diese Traktanden; der angemeldete Benutzer steht in der Auswahl zuoberst. Zu jedem Traktandum erfasst die Fraktion Bemerkungen und Notizen. Synchronisierte Sitzungen erscheinen im gemeinsamen Fraktionskalender (`Fraktion <Name>`). Bei selbst angelegten Sitzungen hängt der Kalendereintrag von der gespeicherten Konfiguration des Sitzungstyps ab. Neue Typen haben die Kalenderfunktion eingeschaltet; die Bearbeitungsmaske bietet dafür keinen eigenen Schalter. Beim Anlegen erhalten Aussenklick und Escape die Eingaben. Das ✕ schliesst das Formular und bewahrt den Entwurf für den jeweiligen Sitzungstyp, solange die Ansicht geöffnet bleibt; «Abbrechen» verwirft ihn. Beim Erstellen bleiben Sitzungstyp und gewählte Verknüpfung an die abgesendeten Eingaben gebunden, auch wenn während der Antwort ein anderer Entwurf geöffnet wird. Eine verspätete Antwort einer früheren Erstellung verändert weder Eingaben, Fehlermeldung noch Ladeanzeige eines inzwischen geöffneten Entwurfs, auch beim selben Sitzungstyp. Erfolgreich angelegte Sitzungen bleiben in der Liste sichtbar.

#### Mitglieder

Alle Parlamentarier mit Partei, Fraktion und Kommissionszugehörigkeit; sortierbar nach Funktion (Standard), Fraktion, Partei oder Name und filterbar nach Funktion (Fraktionspräsident oder Kommissionspräsident) und nach einzelner Kommission. Der Administrator ordnet die Fraktionsmitglieder einer Nextcloud-Gruppe zu und kann ausgewählte Konten mit Einladung per E-Mail anlegen.

#### Kommissionen

Welche Kommission welches Geschäft behandelt und wer in ihr sitzt. Fehlen pendente Geschäfte, steht der Hinweis anstelle der Geschäftsliste vor den Mitgliedern und nennt die Kommission mit ihren konfigurierten Kürzeln.

#### Fraktionsarbeit

- Jedem Geschäft weist die Fraktion Zuständige aus den eigenen Reihen zu, einen Hauptzuständigen und weitere Mitarbeiter. Die Auswahllisten führen die aktiven Mitglieder zuerst und die inaktiven getrennt darunter.
- Bei Kommissionsgeschäften weist die Synchronisation die Fraktionsmitglieder der zuständigen Kommission automatisch zu.
- Zu jedem Geschäft legt die Fraktion Notizen, Argumente und Hintergrunddokumente ab. Notizen zu Geschäften und Sitzungen lassen sich formatieren (Fett, Kursiv, Listen, Überschriften, Zitate, Code, Links); der Editor zeigt das Ergebnis beim Schreiben, gespeichert wird Markdown.
- Notizen speichern ausschliesslich über «✓». Die Bestätigung behält ihren Text, ihre Notiz-ID und ihr Ziel, auch während eine andere Notiz geöffnet wird. Eine verspätete Antwort lässt den neuen Editor unverändert; ein Speicherfehler erhält die Eingabe für einen weiteren Versuch. Beim Wiederherstellen einer älteren Fassung bleiben Arbeitsstand und gewählte Fassung am ursprünglichen Eintrag. Das Budget fragt vor dem Verwerfen ungespeicherter Notizen beim Tab- oder Jahreswechsel und beim Zuklappen nach.
- Die Beschlüsse der Fraktion stehen als Einträge in der Aktionszeitleiste des Geschäfts. Ein Filter zeigt die Geschäfte, die noch keinen gültigen Beschluss tragen oder deren Quelle sich nach dem letzten gültigen Beschluss geändert hat. Eine während der Rücknahme gewählte neue Beschlussfassung bleibt im Feld und wird anschliessend gespeichert, auch wenn sie dem zuvor zurückgenommenen Beschluss entspricht.
- Im Fraktionssitzungsmodus erfasst nur der Protokollführer oder seine aktive Stellvertretung Beschlüsse; Notizen schreiben alle. Die Rollen sind Fraktionspräsident und Protokollführer, je mit zeitlich befristeter Stellvertretung, dazu Kommissionsmitglied.

#### Gemeinsames Aufgaben-Board (Deck)

Die App richtet ein mit der Fraktion geteiltes Kanban-Board «Fraktion» ein, wie den gemeinsamen Ordner und Kalender. Ohne die App Deck bleibt die Funktion aus.

#### Sitzungen verknüpfen und Dokumente ablegen

Sitzungen lassen sich miteinander verknüpfen, etwa eine Kommissionssitzung mit der vorbereitenden Fraktionssitzung. Zu jeder Sitzung lassen sich Dokumente ablegen und einzelne Geschäfte verknüpfen.

#### Automatische Geschäfts-Verknüpfung

Sitzungstypen können «beratene» Kommissionen festlegen; die in diesen Kommissionen hängigen Geschäfte verknüpft die App vor jeder Sitzung dieses Typs automatisch.

#### Aufgaben aus der Sitzung ins Deck-Board

Aus einer Sitzung lassen sich Aufgaben direkt als Karte im Aufgaben-Board «Fraktion» anlegen.

#### Stadtratsbeschlüsse

Die Beschlüsse des Stadtrats in einer eigenen Ansicht, der jüngste zuerst. Jede Karte zeigt Nummer, Titel, die Felder «Beschlossen», «Departement», «Sitzung» und «Veröffentlicht», die amtlichen Dokumente als Verweise und hinter einem Schalter die Notizen der Fraktion, mit derselben Notizliste wie am Geschäft. Ein Pfeil führt auf den Beschluss bei der Stadt. Die Suche greift auf Nummer, Titel, Departement und Sitzung, dazu kommen die Auswahllisten «Departement» und «Jahr»; beide führen nur Werte, die in den Beschlüssen vorkommen. Die Synchronisation holt die Beschlüsse von der Webseite der Stadt, standardmässig die 120 jüngsten. «Dokumente (n):» und «Notizen (n):» verwenden dieselbe Schriftgestaltung wie die anderen Feldbeschriftungen. Beim Druck belegt ein geschlossener Notizenbereich keinen Platz; geöffnete gespeicherte Notizen und ihre Beschriftung mit der Zahl bleiben sichtbar.

#### Vorstösse

Eigene und fremde politische Vorstösse (Motion, Postulat, Interpellation …) erfassen und verwalten: Herkunft (eigene oder fremde), Status, Priorität, Zuständigkeit (Mehrfachauswahl), Notizen und Inhalt im Formatierungs-Editor; bei fremden Vorstössen dazu die eigene Haltung, die Herkunftsfraktion und deren Ansprechpartner. Beim Bearbeiten speichert jede Eingabe sofort. Dokumente lassen sich anlegen, hochladen oder aus «Fraktion/40_Vorstösse» wählen; von dort übernimmt die App sie auch automatisch. Die Liste filtert nach Herkunft und Status. Änderungen an einem Vorstoss stehen mit Autor sowie altem und neuem Wert in der Aktionszeitleiste; die Notizen behalten ihren eigenen Versionsverlauf. Eine verspätete Speicherantwort erhält inzwischen bearbeitete, gelöschte oder neu hinzugekommene Notizen sowie bereits empfangene Änderungen. Bei überlappenden Feldänderungen bleibt der jüngste Stand erhalten, auch nach dem erneuten Öffnen. Ein inzwischen geöffneter neuer Vorstoss bleibt ein ungespeicherter Entwurf, wenn die ältere Antwort eintrifft. Die Verknüpfung mit einem Geschäft schliesst den Vorstoss ab und überträgt seine Priorität. Der Auswahldialog durchsucht die verfügbaren Geschäfte nach Nummer oder Titel. Von den Treffern zeigt er die neuesten 500, die dem Vorstosstitel ähnlichsten zuerst. Der Auswahldialog zeigt Laden und Ladefehler getrennt von einer leeren Liste; nach einem Fehler lässt er sich schliessen und erneut öffnen. Gelöscht wird über die Karte, mit Rückfrage.

#### Budget

Ein eigener Bereich für den städtischen Budgetprozess mit den Tabs Globalbudgets, Personalbestand, Investitionsrechnung, Steuerfuss, Anträge und Grafik, mit Filtern (Jahr, Kommission oder Departement, Kostensteigerung) und einer ständig mitlaufenden Summenzeile. Eigene und fremde Anträge je Produktegruppe; Pauschalanträge verteilen Kürzungen nach dem als beeinflussbar eingeordneten Aufwand, mit wählbaren Einsparungen oder einem absoluten Ergebnisziel; Personal-, Investitions- und Steuerfuss-Anträge; dazu Anträge auf einen einzelnen Verpflichtungskredit, auf sein Bewilligungsorgan und auf ein Departementssekretariat. Die Angaben zur Beeinflussbarkeit beruhen auf der Kostenarteneinteilung und dienen der Orientierung; jede Produktegruppe nennt ihre Seite im Budgetbuch. Viele Anträge lassen sich in einer Tabelle erfassen oder aus einer `.csv`- oder `.xlsx`-Datei übernehmen. Jeder Antrag trägt Dokumente, und Notizen gibt es auf jeder Ebene: zum ganzen Budgetjahr, zu jedem Departement und zu jedem Tab. Die Anträge gehen als PDF je Kommission und als Excel-Tabelle hinaus, die Tabelle wahlweise in den Fraktionsordner oder zum Herunterladen. Während der Sitzung werden die Beschlüsse mitgeführt. Die Budgetdaten stammen aus den städtischen Budgetbüchern.

#### Grafische Übersicht

Der letzte Budget-Tab zeigt die ausgewählten Produktegruppen als geschachtelte Kreise, deren Fläche dem Betrag entspricht: Einnahmen und Ausgaben, darin die Departemente, darin die Produktegruppen, darin die Produkte. Ein Klick öffnet einen Kreis, der Weg im Kopf und Escape führen zurück. Beim Öffnen bewegen sich die Kreise in ihre berechneten Positionen; wer mit dem Zeiger darüberfährt, sieht Name, Betrag und Anteil jedes einzelnen, auch der kleinsten.

#### Fragestunde

Ein eigener Bereich für die Fragen der Fraktion. Gesammelt wird jederzeit, auch ohne angesetzte Fragestunde: Wem etwas auffällt, trägt es ein, und die Fraktion nutzt es später in irgendeiner Fragestunde. Sie bespricht die Fragen in ihrer Sitzung, passt sie an, teilt sie einer Fragestunde zu und bestimmt, wer jede einreicht: meist das Mitglied, das sie eingebracht hat, sonst ein anderes, weil jedes Mitglied nur eine Frage einreicht. Die Seite führt die Frist (der Donnerstag vor der Fragestunde) und die Grenze von 1'000 Zeichen mit und meldet, wenn einem Mitglied mehr als eine Frage zugeteilt ist.

#### Priorität pro Geschäft und Vorstoss

Hoch, mittel oder tief; ohne Wahl zeigt die App «—», und der Eintrag zählt wie mittel. Die Priorität lässt sich in der Übersicht wie in der Detailansicht einstellen. In den Übersichten sind hohe Einträge dezent hervorgehoben und tiefe abgeschwächt, mit eigenem Filter.
Im Geschäftsdetail bleibt die neuere Prioritäts- und Zuständigkeitswahl erhalten, wenn eine überholte Antwort eintrifft. Eine während der Speicherung erfasste Nachladung übernimmt keinen älteren Stand dieser Felder.

#### Anlegen und Bearbeiten überall gleich

Der Neu-Knopf öffnet dieselbe vollständige Maske wie das Bearbeiten, mit allen Feldern. Beim Anlegen wird nichts vorab gespeichert: Unten stehen «Speichern» und «Abbrechen»; «Speichern» ist gesperrt, solange die Pflichtangabe fehlt, und führt danach direkt in die Bearbeitung. Ein Klick neben die Maske bewirkt dabei nichts, damit keine Eingabe verloren geht, und verworfen wird ausschliesslich über «Abbrechen». Beim Bearbeiten speichert jede Eingabe sofort (keine Knöpfe, «✕» schliesst nur). Notizen, Dokumente und der Verlauf gehören zu einem bestehenden Eintrag und erscheinen deshalb erst nach dem Speichern; ein Hinweis in der Maske sagt das. Stehen Vorlagen zur Auswahl (Sitzungstypen), öffnet der Neu-Knopf ein Aktionsmenü mit je einem Eintrag pro Vorlage, nach dem Nextcloud-Standard aus der App «Dateien».

#### Notizfassungen und Änderungsverlauf

Bearbeitete Notizen behalten frühere Fassungen. Die Aktionszeitleiste eines Geschäfts oder Vorstosses zeigt protokollierte Änderungen mit Autor sowie altem und neuem Wert, darunter geänderte Angaben und Prioritäten.

#### Änderungsverlauf

Ein eigener Bereich zeigt den Versionsverlauf der App als aufklappbare, formatierte Liste.

#### Aktualisierung in Echtzeit

Ändert jemand in der Fraktion etwas, sehen alle anderen es sofort, ohne die Seite neu zu laden.

#### Suche und Filter

Für alle Geschäfte, Sitzungen, Kommissionen, Stadtratsbeschlüsse, Mitglieder und Vorstösse. In «Geschäfte» und «Sitzungen» durchsucht das Suchfeld alles, was die Ansicht zeigt: Nummern, Titel, Typ, Status, die Namen der Zuständigen und der Einreicher, den letzten Beschluss und die Titel der amtlichen Dokumente. Ab drei Zeichen fragt die Ansicht zusätzlich den Server nach dem Text der amtlichen Dokumente; die Sitzungen finden so auch Wörter aus ihren Notizen, aus den Sitzungsnotizen der Geschäfte, aus den Namen der Dokumente im Sitzungsordner und aus den verknüpften Geschäften und Vorstössen.

#### Amtliche Dokumente als Original

Ein Klick auf ein amtliches Dokument zeigt das Original-PDF im Betrachter des Browsers, gespeichert in Nextcloud und für angemeldete Benutzer mit App-Zugriff zugänglich. Daneben stehen «PDF in neuem Fenster öffnen» und der Pfeil zum Original auf der Website. Den Text des PDF liest die App weiterhin für die Suche.

#### Fehlermeldungen

Die globalen Fehlermeldungen nennen oben am Bildschirm den Grund einer gescheiterten Aktion; ist der Eintrag inzwischen verschwunden, sagt sie, dass die Ansicht neu zu laden ist. Bei einem unerwarteten Fehler steht dort eine achtstellige Kennung, unter der die Einzelheiten im Protokoll der Nextcloud-Installation zu finden sind.

Die Anwendung verwendet intern UTC. Zeitangaben in Notizen, Aktionszeitleisten, Geschäftsdetails und unter «Eingetragen» in der Fragestunde erscheinen in der Zeitzone des Browsers mit der Sommer- oder Winterzeit des jeweiligen Zeitpunkts. Ein mitgesendeter Zeitzonenoffset wird bei der Umrechnung berücksichtigt. Reine Datumswerte im Format `YYYY-MM-DD`, etwa Sitzungstage und Fristen, behalten ihren Kalendertag.

### Votum vorbereiten und drucken

Im geöffneten Geschäft erfasst ein zuständiges Mitglied unter «Votum im Rat» den Wortlaut. Die Werkzeugleiste formatiert den Text; Änderungen werden automatisch gespeichert. Andere Mitglieder können ein vorhandenes Votum lesen.

Sobald das Votum Inhalt hat, öffnet «Votum als PDF drucken» die Druckansicht in einem neuen Tab. Im Druckdialog des Browsers lässt sich der Text drucken oder als PDF speichern. «Votum archivieren» übernimmt den gespeicherten Wortlaut in den Verlauf und leert das aktuelle Votum. Das Archivieren bleibt den Zuständigen vorbehalten.

### Nextcloud-Funktionen

Nextcloud ist eine Sammlung von Werkzeugen für Dateien, Dokumente, Termine und Chats, die auf einem Server der Fraktion läuft. Die Freigaben bestimmen, wer auf Dateien, Kalender und Chats zugreifen darf. Öffentliche Links geben Inhalte auch für Empfänger ohne Konto frei. Nextcloud öffnet sich im Webbrowser (Chrome, Firefox, Safari), dazu gibt es Apps für Telefon und Computer.

| Aufgabe                        | Google / Microsoft        | Nextcloud                          |
|--------------------------------|---------------------------|------------------------------------|
| Dateien ablegen und teilen     | Google Drive / OneDrive   | **Dateien**                        |
| Dokumente gemeinsam schreiben  | Google Docs / Word Online | **Nextcloud Office (Collabora)**   |
| Termine                        | Google Calendar / Outlook | **Kalender**                       |
| Adressbuch                     | Google Contacts           | **Kontakte**                       |
| Aufgabenlisten                 | Google Tasks / To Do      | **Aufgaben / Deck**                |
| Kanban-Board (Projektplanung)  | Trello / Planner          | **Deck**                           |
| Chat                           | Google Chat / Teams       | **Talk**                           |
| Video-Konferenz                | Meet / Teams              | **Talk**                           |
| Umfragen und Terminfindung     | Forms                     | **Forms / Polls**                  |

Neben diesem Plugin bringt Nextcloud weitere Werkzeuge mit. Die Tabelle nennt die Apps, die für die Fraktionsarbeit nützlich sind. Jede erscheint als Symbol oben in der Menüleiste, sobald sie aktiviert ist.

#### Empfohlene Apps

| App                              | Name auf Englisch           | Zweck                                                                                                |
|----------------------------------|-----------------------------|------------------------------------------------------------------------------------------------------|
| **Dateien**                      | Files                       | Zentrale Ablage der Dateien auf dem Server.                                                         |
| **Nextcloud Office** (Collabora) | Nextcloud Office (Collabora Online) | Word-, Excel- und PowerPoint-Dokumente im Browser gemeinsam bearbeiten.                    |
| **Kalender**                     | Calendar                    | Persönliche und gemeinsame Termine. Sitzungen aus dem Plugin erscheinen automatisch.                |
| **Kontakte**                     | Contacts                    | Gemeinsames Adressbuch der Fraktion.                                                                |
| **Talk**                         | Talk                        | Chat und Videokonferenz innerhalb der Fraktion.                                                     |
| **Deck**                         | Deck                        | Kanban-Board mit den Spalten «To-do», «In Arbeit» und «Erledigt», etwa eines je Geschäft oder Kampagne. |
| **Aufgaben**                     | Tasks                       | Einfache Aufgabenlisten, abgeglichen mit dem Telefon.                                               |
| **Notizen**                      | Notes                       | Notizen in Markdown.                                                                                |
| **Forms**                        | Forms                       | Umfragen innerhalb der Fraktion, zum Beispiel «Wer kommt am 15. Mai?».                              |
| **Polls**                        | Polls                       | Terminfindung.                                                                                      |
| **Mail**                         | Mail                        | E-Mail-Konto in Nextcloud einbinden (optional).                                                     |
| **Lesezeichen**                  | Bookmarks                   | Gemeinsame Linksammlung, zum Beispiel wichtige Artikel und Gesetzestexte.                           |

#### Apps je Aufgabe

- **Termine koordinieren:** Kalender und Polls
- **Dokumente gemeinsam erarbeiten:** Dateien und Nextcloud Office
- **Schnelle Abstimmung im Vorfeld:** Talk (Chat) oder Forms
- **Wahlkampf und Kampagnen planen:** Deck und Dateien
- **Fraktionsbeschlüsse festhalten:** Notizen am Geschäft, direkt im Plugin


### Organisation der Fraktionsarbeit

Die folgende Ablage hält Privates, Geteiltes und Öffentliches getrennt, und jedes Dokument hat einen festen Ort.

#### Bereiche der Ablage

1. **Persönlicher Bereich.** Nur der Eigentümer sieht ihn.
2. **Fraktions-Bereich.** Alle Fraktionsmitglieder sehen ihn.
3. **Öffentlicher Bereich.** Ein Link lässt sich nach aussen weitergeben, an Medien oder andere Parteien, und ist darum nur bewusst zu nutzen.

Das Symbol neben dem Namen einer Datei oder eines Ordners zeigt den Bereich: das Symbol mit Personen eine Freigabe, das Symbol mit der Weltkugel einen öffentlichen Link.

#### Dokumente in der Fraktion teilen

Die App legt diese Ordnerstruktur im Administratorkonto an und gibt sie der Fraktionsgruppe frei:

```text
Fraktion/
├── 00_Allgemein/           ← Statuten, Geschäftsordnung, Mitgliederliste
├── 10_Sitzungen/
│   └── 2026/               ← Dokumente der Sitzungen, mit dem Datum der Sitzung vor dem Namen
├── 20_Geschäfte/           ← Hintergrund pro Geschäft (alternativ direkt im Plugin)
├── 30_Kommissionen/
│   ├── Aufsichtskommission/
│   ├── Sachkommission Bildung Sport Kultur/
│   └── …
├── 40_Vorstösse/
│   ├── 10_Eigene/          ← Vorstösse werden von hier automatisch übernommen
│   └── 20_Fremde/          ← Fremde Vorstösse werden von hier ebenfalls automatisch übernommen
├── 50_Wahlkampf/
├── 60_Medien/              ← Pressemitteilungen, Communiqués
└── 90_Archiv/
```

Bestehende Ablagen werden beim Start automatisch auf diese Struktur gebracht: `40_Wahlkampf` wird zu `50_Wahlkampf`, `50_Medien` zu `60_Medien` (Inhalte bleiben erhalten). Erst danach entsteht `40_Vorstösse`, damit die Nummern nicht kollidieren. Die Nummern laufen in Zehnerschritten.

##### Berechtigungen

Die Freigabe gibt der ganzen Fraktionsgruppe Lesen, Anlegen, Ändern und Löschen im ganzen Ordner. Die Tabelle ist die Abmachung, wer wo schreibt; Nextcloud setzt sie nicht durch.

| Ordner                | Lesen          | Schreiben                              |
|-----------------------|----------------|----------------------------------------|
| `00_Allgemein/`       | Alle           | Fraktionspräsidium                     |
| `10_Sitzungen/`       | Alle           | Alle (Protokoll: Protokollführer)      |
| `20_Geschäfte/`       | Alle           | Hauptzuständige und Mitarbeiter        |
| `30_Kommissionen/X/`  | Alle           | Mitglieder der Kommission X            |
| `40_Vorstösse/`       | Alle           | Zuständige des Vorstosses              |
| `50_Wahlkampf/`       | Alle           | Wahlkampfleitung                       |
| `60_Medien/`          | Alle           | Mediensprecher                         |
| `90_Archiv/`          | Alle (nur lesen) | Fraktionspräsidium                  |

Ein Dokument liegt in Nextcloud, und geteilt wird sein Link. Ein Anhang einer E-Mail ist eine zweite Fassung, die neben der aktuellen veraltet.

#### Gemeinsamen Kalender teilen

Die Fraktion kann die folgenden Kalender verwenden:

- **Fraktion `<Name>`** (vom Plugin verwaltet, mit der Fraktion geteilt). Der zentrale Kalender der Fraktion enthält automatisch alle Sitzungen, die das Plugin synchronisiert (Parlament, Kommissionen, weitere Sitzungstypen). Einträge des Plugins überschreibt die nächste Synchronisation, darum werden sie nicht von Hand bearbeitet. Eigene Termine der Fraktion (Fraktionssitzung, Fraktionsausflug, …) dürfen dazukommen.
- **Kommission X** (geteilt mit den Mitgliedern der Kommission), wenn die Kommissionsarbeit eng koordiniert wird.
- **Persönlich** (privat), für alles, was nur den Eigentümer betrifft.

Der mit der Fraktionsgruppe geteilte Kalender erscheint in der Nextcloud-App «Kalender». Dort lässt er sich in der Kalenderliste einblenden. Eine eigene Kalenderfreigabe oder ein Abonnement ist nur für zusätzlich bereitgestellte Kalender nötig.

Auf Android übernimmt ein CalDAV-Client wie DAVx5 die Synchronisation mit der Kalender-App des Telefons. Die Nextcloud-App bietet dafür unter den Einstellungen die Einrichtung der Kalender- und Kontaktsynchronisation an. Anschliessend wird der Fraktionskalender im CalDAV-Client ausgewählt. Die [Nextcloud-Anleitung für Android](https://docs.nextcloud.com/server/latest/user_manual/en/groupware/sync_android.html) beschreibt die Einrichtung und die Anmeldung mit einem App-Passwort. Andere Geräte verbinden ihren Kalender ebenfalls über CalDAV.

#### Geteilt und persönlich

##### Fraktions-Bereich

- Protokolle aller Fraktionssitzungen
- Fraktionsbeschlüsse, Positionen, Argumentarien
- Vorlagen (Briefkopf, Pressemitteilung, Vorstosstexte)
- Adressbuch mit Parlamentariern und wichtigen Kontakten
- Terminkalender (Sitzungen, Kampagnen)
- Hintergrundunterlagen zu Geschäften
- Medienspiegel

##### Persönlicher Bereich

- Eigene Recherchenotizen, Entwürfe von Reden
- Persönliche Termine
- Private Korrespondenz mit Wählern
- Eigene Lesezeichen / Quellen

Braucht ein zweites Mitglied das Dokument oder soll es dieses sehen, gehört es in den Fraktionsordner. Betrifft es nur den Eigentümer oder ist es unfertiges Material, bleibt es im persönlichen Bereich. Im Zweifel liegt es zuerst im persönlichen Bereich und kommt später in den geteilten Ordner.

#### Regeln der Ablage

1. **Eine Datei, ein Ort.** Dateien bleiben in Nextcloud und werden als Link geteilt.
2. **Dateinamen mit Datum vorne,** die den Inhalt nennen: `2026-05-20_Antrag_Velobruecke.odt`.
3. **Nichts löschen.** Veraltetes kommt nach `90_Archiv/`. Nextcloud führt dazu eine Versionsgeschichte.
4. **Persönliche Daten über eine Freigabe mit Anmeldung teilen.**
5. **Vor dem Schreiben nachsehen, wer das Dokument gerade geöffnet hat.** Nextcloud Office zeigt das oben rechts an; mehrere Benutzer können gleichzeitig schreiben.
6. **Talk statt WhatsApp** für Themen der Fraktion, denn Talk läuft auf dem Server der Fraktion.

### Fragestunde

Das Parlament hält in der Regel zweimal im Jahr eine Fragestunde. Der Bereich **«Fragestunde»** (in der Navigation direkt hinter «Budget») führt den Ablauf der Fraktion:

1. **Fragen eintragen, jederzeit.** Jedes Mitglied trägt seine Fragen selbst ein («+ Neue Frage»), ohne dass eine Fragestunde angesetzt sein muss: wer sie eingebracht hat (vorbelegt), die Frage, ein Kommentar für die Fraktionssitzung und Notizen. Neben dem Feld steht die Zeichenzahl. Eine Frage über **1'000 Zeichen** nimmt der Parlamentsdienst nicht entgegen, und die App speichert sie dann auch nicht.
2. **Fragestunde anlegen, sobald sie feststeht.** «+ Neue Fragestunde» mit dem Datum. Titel und Frist ergeben sich daraus: Die Fragen müssen bis spätestens am **Donnerstag vor der Fragestunde** schriftlich beim Parlamentsdienst eingereicht werden (Art. 103 Abs. 2 der Organisationsverordnung des Stadtparlaments).
3. **In der Fraktionssitzung besprechen.** Jede Frage lässt sich anpassen, und ihr Status geht von «Neu» über «Besprochen» zu «Eingereicht» oder «Zurückgezogen».
4. **Einer Fragestunde und einem Mitglied zuteilen.** Im Feld «Fragestunde» entscheidet die Fraktion, in welcher Fragestunde die Frage gestellt wird, im Feld «Einzureichen von», wer sie einreicht. Meist reicht sie das Mitglied ein, das sie eingebracht hat, und weil **jedes Mitglied nur eine Frage einreicht**, manchmal ein anderes. Ist einem Mitglied mehr als eine Frage zugeteilt, meldet die Seite es mit Namen.

Jede Änderung speichert sofort, und alle in der Fraktion sehen sie in Echtzeit. Sobald das Parlament die Fragestunde als Geschäft veröffentlicht hat, steht der Verweis darauf auf der Karte.

### Budget-Fassungen

Der Hintergrundauftrag importiert das neueste verfügbare Budgetjahr bis einschliesslich 1. Dezember des Vorjahres. Für den Stichtag gilt die eingestellte Budgetzeitzone, standardmässig `Europe/Zurich`. Vergangene fehlende Jahre werden von Hand importiert.

Für bereits vorhandene Budgetjahre übernimmt die Synchronisation verfügbare Novemberbrief-Korrekturen automatisch. Der manuelle Knopf «Novemberbrief einlesen» erscheint frühestens 48Stunden nach dem ersten bestätigten Fund, solange die Korrekturen noch fehlen. Ein Fehler eines Jahres hält die Verarbeitung der übrigen Jahre nicht auf. Fehlgeschlagene Abschlüsse werden beim nächsten Lauf nachgeholt; bereits übernommene Korrekturen werden dabei nicht nochmals addiert.

«Budget neu einlesen» holt die Budgetquelle erneut. Dabei werden die Anträge des Jahres samt ihren Notizen und Notizfassungen, die zugehörigen Entscheide und die Pauschalanträge endgültig gelöscht. Andere Budgetnotizen gehören nicht zu diesem Löschpfad. Vor «Neu einlesen» verlangt der Dialog eine zusätzliche Löschbestätigung über ein Kontrollkästchen.

Im Budgetprozess entstehen mehrere Fassungen desselben Budgets. Die App verwendet diese Begriffe:

- **Stadtratsbudget.** Das Budget **1:1 aus der Weisung des Stadtrats**, mit dem Novemberbrief, sofern einer vorliegt. Es ist der unveränderte Ausgangsstand.
- **Fraktionsbudget.** Das Budget **mit allen erfassten Anträgen, welche die Fraktion einreicht oder unterstützt**. Es zeigt das Budget nach dem Willen der eigenen Fraktion.
- **Kommissionsbudget.** Das Budget **mit allen Mehrheitsbeschlüssen aus den Kommissionen**. Die App stellt es nicht eigens dar.
- **Parlamentsbudget.** Das vom **Parlament beschlossene, finale und gültige** Budget.

### Pauschalanträge und Steuerfuss

Im Tab «Globalbudgets» enthält der Kasten «Pauschalanträge» die Verteilungen des Budgetjahres. Bei einem neuen Jahr ist die Liste leer. «+ Pauschalantrag» legt einen Eintrag mit dem Ziel «Einsparungen» an. Jeder Eintrag enthält Antragsteller-Fraktion, Ausnahmen, Begründung und den Entscheid «Einreichen» oder «Nicht einreichen».

- «Einsparungen» verteilt einen Betrag in Franken oder einen Prozentsatz des ursprünglichen Aufwands. Mehrere solcher Anträge sind zulässig; ihre Kürzungen summieren sich.
- «Schwarze Null», «Fester Ertrag» und «Festes Defizit» legen ein absolutes Gesamtergebnis fest. Pro Budgetjahr lässt die App höchstens eines dieser Ziele zu. Sie rechnet es nach den festen Einsparungen und den unterstützten manuellen Anträgen. Ergibt sich zum Ziel eine Kürzung, verteilt sie diese auf die Produktegruppen. Einen bereits höheren Überschuss lässt sie bestehen.

Änderungen am Pauschalantrag werden kurz nach der letzten Eingabe übernommen. Jede Verteilung erzeugt je betroffener Produktegruppe einen Einzelantrag. «Nicht einreichen» entfernt diese erzeugten Anträge aus dem Antrags-PDF. Ausnahmen lassen sich im Pauschalantrag oder am Schalter der einzelnen Produktegruppe setzen; die Verteilung berücksichtigt dann die übrigen Positionen.

Manuelle Anträge können eine Position um mehr als ihr Budget kürzen; auch mehrere Anträge können zusammen mehr als 100% erreichen. Die Angabe zum beeinflussbaren Aufwand ist eine Einordnung anhand der Kostenarten. Ob eine konkrete Ausgabe rechtlich gebunden ist, hängt von ihrer Rechtsgrundlage und den bestehenden Verpflichtungen ab. Die Einordnung sperrt keinen manuellen Antrag.

Jede automatische Pauschalverteilung verwendet den als beeinflussbar eingeordneten Aufwand als Bezugsgrösse. Fehlt die Kostengliederung einer Produktegruppe, verwendet sie deren gesamten Aufwand. Innerhalb dieser Verteilung begrenzt sie die Kürzung je Position auf diese Bezugsgrösse und verteilt einen Überhang auf die übrigen Positionen. Reicht der verbleibende Aufwand nicht, fällt die verteilte Summe kleiner aus als der gewünschte Betrag.

Im Tab «Steuerfuss» kann die App einen verbleibenden Überschuss für eine automatische Senkung in ganzen Prozentpunkten verwenden. Der Wert eines Steuerprozents entspricht «Steuerertrag geteilt durch Steuerfuss», auf ganze Franken abgerundet. Die App senkt so weit, wie der Überschuss reicht, höchstens bis zum Steuerfuss von 0%. Ein verbleibender Rest erscheint im Ergebnis. Die Senkung ist ein Antrag der eigenen Fraktion, reduziert die Einnahmen und steht am Ende der Antragsliste und des Antrags-PDF. Für einen eigenen Steuerfuss wird die Automatik ausgeschaltet und der manuelle Antrag über «Antrag stellen» aktiviert.

Ein absoluter Ziel-Pauschalantrag und die Steuerfuss-Automatik können gleichzeitig wirken. Zuerst verteilt der Pauschalantrag die erforderliche Kürzung; danach verwendet die Steuerfuss-Automatik den entstandenen Überschuss. Das gilt auch für einen ausdrücklich gewünschten Ertrag. Soll dieser Ertrag im Budget verbleiben, bleibt die Steuerfuss-Automatik ausgeschaltet.

## Betrieb

### Ubuntu-VM

Das Beispiel richtet eine neue Installation auf einer Ubuntu-VM ein, mit HTTPS über Let's Encrypt und Traefik. Die Befehle werden der Reihe nach in derselben Shell ausgeführt. Für eine bestehende Installation gilt der Abschnitt «Start und Aktualisierung».

#### Einmalige Einrichtung

##### Docker installieren

Auf der bereitgestellten Ubuntu-VM kommen Docker Engine und Compose aus der offiziellen Quelle:

```bash
# Offizielle Docker-Quelle einrichten (Ubuntu 22.04/24.04)
sudo apt-get update
sudo apt-get install -y ca-certificates curl pwgen git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
```

##### Docker-Zugriff

Die Gruppe `docker` erlaubt die Bedienung des Docker-Daemons ohne `sudo`. Ihre Mitglieder erhalten damit Rechte auf dem Rechner, die Root-Rechten entsprechen. Die [Docker-Dokumentation](https://docs.docker.com/engine/install/linux-postinstall/) erläutert diese Berechtigung.

Die neue Gruppenzuordnung gilt nach einer erneuten Anmeldung oder in der mit `newgrp docker` geöffneten Shell:

```bash
sudo usermod -aG docker "$USER"
newgrp docker
```

##### Projekt klonen

```bash
git clone https://github.com/mwaeckerlin/parliament-winterthur-tool.git
```

##### Konfigurationsdatei anlegen

Für die neue Installation enthält `.env` Adresse, Mailadresse für Let's Encrypt und die erzeugten Kennwörter. `umask 077` beschränkt den Zugriff auf neu angelegte Dateien auf den Eigentümer. Eine bestehende `.env` wird beim Aktualisieren um die fehlenden Einstellungen ergänzt.

```bash
cd parliament-winterthur-tool/example
umask 077
cat > .env << EOF
HOST=your-site.com
LETSENCRYPT_EMAIL=info@your-site.com
NEXTCLOUD_DB_PASSWORD=$(pwgen -s 40 1)
NEXTCLOUD_ADMIN_PASSWORD=$(pwgen -s 40 1)
NEXTCLOUD_SIGNALING_SECRET=$(pwgen -s 64 1)
NEXTCLOUD_TURN_SECRET=$(pwgen -s 64 1)
TALK_PUBLIC_IP=203.0.113.10
EOF
```

`HOST` ist der öffentliche Domainname, zum Beispiel `fraktion.example.com`. Die Ports 80 und 443 erscheinen auf allen Adressen des Servers, IPv4 und IPv6. Wer sie auf eine Adresse beschränken will, ergänzt die Zeile `BIND_ADDRESS=<Adresse>`: `127.0.0.1` lässt nur den Server selbst zu, eine IPv6-Adresse steht in Klammern wie `[::1]`, und `0.0.0.0` öffnet alle IPv4-Adressen und keine IPv6-Adresse. An `LETSENCRYPT_EMAIL` schickt Let's Encrypt die Hinweise zu den Zertifikaten. Die beiden Kennwörter erzeugt `pwgen` als zufällige Zeichenketten von 40 Zeichen.

##### Speicher und Neustart

Jede Variable steht mit ihrem Standard und ihrer Wirkung in `example/.env.sample`; wer einen Wert ändert, ergänzt die Zeile in `.env` und startet den Stack wie unten beschrieben neu. Die Containergrenzen reservieren keinen Speicher. PHP, MariaDB und Collabora dürfen zusammen bis zu 2304MB belegen; ein Server mit 1,9GB kann diese Höchstwerte nicht gleichzeitig tragen. Massgeblich ist der gemessene Gesamtverbrauch bei parallelem Einlesen und geöffneten Office-Dokumenten.

- `RESTART_POLICY` (Standard: `unless-stopped`) Jeder Dienst startet nach einem Absturz und nach einem Neustart des Servers von selbst wieder. Nur ein Dienst, den `docker compose stop` angehalten hat, bleibt aus.
- `MAX_REQUEST_WORKERS` (Standard: `8`) So viele PHP-Prozesse beantworten gleichzeitig Anfragen (`pm.max_children` von php-fpm); jede weitere Anfrage wartet, bis ein Prozess frei ist. Der Wert muss mindestens `3` sein, weil das Image bis zu drei wartende Prozesse hält (`pm.max_spare_servers`); darunter startet php-fpm nicht. Ohne diese Zeile im Stack nähme das Image `100`.
- `PHP_FPM_MEM_LIMIT` (Standard: `1280m`) Die Obergrenze für den Speicher des Containers `nextcloud-php-fpm`, mit allem, was darin läuft: den PHP-Prozessen, dem Hintergrundauftrag und der Synchronisation samt dem Prozess, der ihre Dokumente liest. Die Vorlage und ihr Konfigurationstest verlangen eine Reserve von mindestens 256MB über `PARLWIN_PHP_MEMORY_LIMIT`. Diese Reserve ist eine Schätzung für die weiteren Prozesse im Container; der tatsächliche Bedarf hängt von der gleichzeitigen Last ab.
- `PARLWIN_PHP_MEMORY_LIMIT` und `MEMORY_LIMIT` (Standard: je `1024M`) Die Grenzen eines PHP-Prozesses auf der Kommandozeile beziehungsweise einer Anfrage an php-fpm. Die Auslieferungsvorlage verlangt für `PHP_FPM_MEM_LIMIT` den geschätzten Abstand von 256MB zu beiden Grenzen.
- `DB_MEM_LIMIT` (Standard: `384m`) und `COLLABORA_MEM_LIMIT` (Standard: `640m`) Die Grenzen für MariaDB und Collabora. Grössere Datenbestände und mehrere gleichzeitig geöffnete Dokumente können mehr Speicher brauchen. Eine Überschreitung kann den betreffenden Dienst beenden; dessen Neustartregel gilt weiterhin.
- `DB_OOM_SCORE_ADJ` (Standard: `-500`) Senkt die Wahrscheinlichkeit, dass der Kernel bei Speichermangel des Hosts MariaDB beendet. Die eigene Speichergrenze des Datenbank-Containers bleibt wirksam. Einstellbar ist ein Wert von `-1000` bis `1000`.
- `MAX_INPUT_TIME` (Standard: `3600`) So viele Sekunden darf eine Anfrage an php-fpm eintreffen und in PHP rechnen: Das Image `mwaeckerlin/nextcloud:php-fpm` startet php-fpm mit `max_input_time` und `max_execution_time` auf diesem Wert. Ebenso lange wartet nginx auf die Antwort von PHP (`fastcgi_read_timeout`). `MAX_INPUT_TIME` ist die einzige Variable für `max_execution_time`: Die Variable `MAX_EXECUTION_TIME` des Basis-Images `mwaeckerlin/php-fpm` (Standard `30`) wirkt hier nicht, weil die Angabe beim Start von php-fpm jede ini-Datei übersteuert. Auf der Kommandozeile hat PHP keine Zeitgrenze (`max_execution_time` 0); das gilt für `occ`, den Hintergrundauftrag und die Synchronisation.

Wird nur die Grenze des PHP-Containers überschritten, beendet der Kernel einen Prozess dieses Containers. Seine Anfrage endet mit einem Fehler; endet der ganze Container, startet ihn `RESTART_POLICY` neu. Bei Speichermangel des Hosts berücksichtigt der Kernel unter anderem Verbrauch und OOM-Zuschlag aller Prozesse; die Datenbank ist dadurch nicht absolut geschützt. Eine zu tiefe Grenze kann das Einlesen eines Budgetbuchs oder den Prozess zum Lesen eines Dokuments abbrechen. Die frühere Dokumentation verzeichnet für das Budgetbuch 2027 einen Bedarf von 574,7MB in einem einzelnen Prozess. Scheitert das Lesen eines Dokuments an der Grenze, gilt: Das Dokument trägt dann den Abbruch als Grund, und der Lauf liest weiter. Mehr PHP-Prozesse und mehr Office-Dokumente erhöhen den Gesamtverbrauch. `docker stats` zeigt den Verbrauch der Container im Betrieb.

`MAX_INPUT_TIME` bleibt bei einer Stunde, weil das Einlesen eines Budgetbuchs in der HTTP-Anfrage selbst läuft und Minuten dauert. Eine kürzere Grenze bricht es ab. «Budget neu einlesen» lädt und prüft das vollständige neue Buch unter der Jahressperre, bevor es Anträge mitsamt ihren Notizen und Notizfassungen sowie Pauschalanträge und Entscheide des Jahres löscht. Das Löschen und das Speichern des neuen Budgets liegen in einer Datenbanktransaktion. Bei einem Quellenfehler oder einer belegten Jahressperre bleiben die bisherigen Daten erhalten. Dasselbe gilt für `parlwin:budget-reimport --purge`. Eine Grenze nach verstrichener Zeit, die eine hängende Anfrage unabhängig von ihrer Rechenzeit beendet (`request_terminate_timeout` von php-fpm), bietet das Image nicht an.

#### Start und Aktualisierung

Vor der Aktualisierung einer bestehenden Installation werden die bisher fehlenden Einträge `NEXTCLOUD_SIGNALING_SECRET`, `NEXTCLOUD_TURN_SECRET` und `TALK_PUBLIC_IP` in `.env` ergänzt. Die beiden neuen Schlüssel werden jeweils unabhängig mit `pwgen -s 64 1` erzeugt. Bestehende Kennwörter und andere Einträge bleiben erhalten. `TALK_PUBLIC_IP` ist die tatsächliche öffentliche IP des Medienservers. Die Medien- und TURN-Ports werden vor dem Start gemäss der folgenden Tabelle freigegeben.

Die folgenden Befehle laufen im Verzeichnis `example` des Checkouts:

```bash
git pull
docker compose up -d --build --remove-orphans --force-recreate --pull always
```

Dieselben Befehle gelten für den ersten Start und für jede Aktualisierung: `git pull` holt die aktuelle Version, `--pull always` lädt die neuen Docker-Images, und `--build` baut den vorgelagerten Proxy neu.

Der vorgelagerte Proxy wird gebaut, weil `COPY` seine Weiterleitungen (`example/traefik/dynamic.yml`) in sein Image legt. So bekommt kein Container ein Verzeichnis des Rechners zu sehen, und der Docker-Socket bleibt ebenfalls draussen. Deshalb ist der Docker-Provider von Traefik abgeschaltet, und die Weiterleitungen kommen aus dieser Datei. Wer sie ändert, baut den Proxy neu:

```bash
docker compose up -d --build traefik
```

#### Talk, Redis und Firewall

Die Standard-Compose und die Auslieferung enthalten Signaling, NATS, Janus, coturn, Redis und Client Push. Nextcloud richtet das Signaling und den TURN-Server mit den Docker-Secrets `NEXTCLOUD_SIGNALING_SECRET` und `NEXTCLOUD_TURN_SECRET` ein. Die beiden Schlüssel sind unabhängig. Redis hält Dateisperren und den verteilten Cache; seine Daten liegen im benannten Volume `redis`.

Client Push verwendet das Basisimage `mwaeckerlin/nextcloud:notify-push`. Der Dienst liest das gemeinsame Konfigurationsvolume ausschliesslich lesend und erreicht Nextcloud, MariaDB und Redis über interne Netze. nginx leitet `/push/` weiter; ein zusätzlicher öffentlicher Port entfällt. `NOTIFY_PUSH_ENDPOINT` setzt bei Bedarf eine abweichende öffentliche Adresse. Ohne Wert richtet der Bootstrap die Nextcloud-Adresse mit `/push` ein. `int:notify-push` führt den vorhandenen `occ notify_push:self-test` aus und erhält dessen vollständige Ausgabe und Fehlerstatus.

Am 6. November 2026 meldete der eigene Teststack MariaDB `13.0.2-MariaDB-ubu2604` und Nextcloud `35.0.2.2`. Nextcloud empfahl MariaDB ab `10.11` bis `12.3`. Die Compose-Dateien verwenden weiterhin ausdrücklich `mariadb:latest`; dessen Versionswarnung bleibt in der Einrichtungsübersicht sichtbar. Eine erfolgreiche Integration belegt die gemessenen Abläufe dieser Versionen.

`TALK_PUBLIC_IP` erhält die öffentliche numerische Adresse des Servers. `203.0.113.10` im Beispiel ist durch diese Adresse zu ersetzen. Hinter einem Router müssen öffentliche und interne Portnummern übereinstimmen. Der öffentliche TURN-Hostname ist standardmässig `HOST`; `TURN_HOST` setzt einen eigenen Namen. Die Browser erreichen Signaling über HTTPS unter `/standalone-signaling/` derselben Domain.

| Zweck | Eingehende Freigabe am Server und gegebenenfalls am Router | Ziel |
| --- | --- | --- |
| Nextcloud, Signaling und Zertifikate | TCP 80 und 443 | Traefik |
| TURN-Verbindung | TCP und UDP `TURN_PORT`, standardmässig 3478 | coturn |
| TURN-Relay | UDP `TURN_MIN_PORT` bis `TURN_MAX_PORT`, standardmässig 49160 bis 49200 | coturn |
| Audio und Video | UDP `JANUS_RTP_MIN_PORT` bis `JANUS_RTP_MAX_PORT`, standardmässig 20000 bis 20100 | Janus |

Die Medienports umgehen den HTTP-Proxy. Der Router leitet sie direkt auf denselben Port des Docker-Hosts weiter. Die Firewall muss auch ausgehenden und zugehörigen Rückverkehr erlauben. NATS, Redis und Janus-Port 8188 bleiben intern. `BIND_ADDRESS` begrenzt auch die Medienports. Änderungen an einem Bereich werden in der Konfiguration, der Firewall und der Weiterleitung gemeinsam übernommen. Die automatische TURN-Einrichtung bietet UDP und TCP zum TURN-Server; TLS-TURN auf Port 5349 ist in dieser Konfiguration nicht eingerichtet.

Nach dem Start prüft der Administrator unter den Verwaltungseinstellungen von Talk das Hochleistungs-Backend und TURN. Ein vollständiger Funktionstest verbindet Benutzer aus verschiedenen Netzen mit Audio und Video und wiederholt den Anruf über einen Anschluss, der direkte UDP-Verbindungen verhindert. Die Speicherangaben für PHP, Datenbank und Collabora enthalten den zusätzlichen Bedarf von Talk und Redis nicht; `docker stats` misst den Gesamtverbrauch.

#### AppAPI und HaRP

AppAPI installiert zusätzliche Nextcloud-Apps als eigene Container. Parlwin benötigt diese Funktion nicht. Die optionale Datei `docker-compose.appapi.yml` startet HaRP erst mit dem Profil `appapi` und hält seine Zertifikate im Volume `harp-certs`. HaRP bekommt keinen Docker-Socket dieses Servers. Die externe Docker Engine verbindet sich über einen TLS-geschützten FRP-Tunnel mit HaRP. Deren Administrator entscheidet über den Zugriff auf seinen Docker-Socket; der Tunnel erlaubt die Verwaltung dieser Engine.

Für die optionale Konfiguration werden `NEXTCLOUD_HARP_SECRET`, eine vom externen Docker-Host erreichbare `APPAPI_FRP_BIND_ADDRESS` und bei Bedarf `APPAPI_FRP_PORT` in `.env` gesetzt. Die Firewall lässt diesen TCP-Port ausschliesslich vom externen Docker-Host zu. Die Standardadresse `127.0.0.1` erlaubt zunächst nur lokale Verbindungen. Der HTTP-Verwaltungsport 8780 bleibt im internen Netz.

```bash
docker compose -f docker-compose.yml -f docker-compose.appapi.yml --profile appapi up -d
```

Der externe Docker-Host verwendet einen FRP-Client nach der [offiziellen Anleitung für externe Docker Engines](https://github.com/nextcloud/HaRP#remote-docker-engines-via-frp). Die Client-Zertifikate stammen aus `/certs/frp` des HaRP-Containers. `serverAddr` bezeichnet den HaRP-Server, `serverPort` den veröffentlichten FRP-Port und `remotePort` standardmässig `24001`. Dieser Port muss in `APPAPI_DOCKER_ENGINE_PORTS` stehen. TLS bleibt eingeschaltet; der Servername des FRP-Zertifikats ist `harp.nc`. Die Schlüsseldateien und das gemeinsame Kennwort werden auf dem externen Host mit Zugriff nur für dessen Administrator gespeichert.

Der Administrator aktiviert AppAPI in Nextcloud und registriert in dessen Verwaltung einen HaRP-Daemon mit HTTP-Adresse `appapi-harp:8780`, FRP-Adresse des Servers, demselben gemeinsamen Schlüssel und Docker-Socket-Port `24001`. Die [Nextcloud-Anleitung zu Deploy Daemons](https://docs.nextcloud.com/server/latest/admin_manual/exapps_management/ManagingDeployDaemons.html) beschreibt diese Felder. «Test deploy» muss anschliessend die Beispiel-App tatsächlich bereitstellen und erreichbar machen. Die Deaktivierung erfolgt durch einen Neustart mit der Standard-Compose ohne Overlay und Profil; vorhandene externe Apps und ihre Daten auf der anderen Engine werden dadurch erhalten.

### Images je Nextcloud-Linie

Die drei Images gibt es je Nextcloud-Hauptversion, weil eine Aktualisierung von Nextcloud keine Hauptversion auslassen darf: Eine Installation auf Nextcloud 33 geht auf 34 und erst danach auf 35. Welchen Tag eine Instanz braucht, sagt ihr eigener Stand.

| Tag | Inhalt |
| --- | --- |
| `mwaeckerlin/parliament-winterthur-tool:php-fpm` | parlwin auf der neuesten Nextcloud-Linie, rollend |
| `…:php-fpm-v1.10.0` | parlwin 1.10.0 auf der neuesten Linie, festgelegt |
| `…:php-fpm-nc34` | parlwin auf Nextcloud 34, rollend |
| `…:php-fpm-nc34-v1.8.18` | parlwin 1.8.18 auf Nextcloud 34, festgelegt |

Dasselbe gilt für `nginx` und `realtime`. Eine Version trägt in jedem Tag ihr `v`, gleich wie der Git-Tag derselben Auslieferung. Dazu gibt es jeden dieser Tags auch mit dem Datum des Baus am Ende (`…:php-fpm-v1.10.0-20261026`), wenn ein Bau desselben Stands wiederholbar sein muss. Festgelegt ist der Code von parlwin, die Basis nicht: Ein Git-Tag `v<X.Y.Z>-<n>` baut ein früheres Release auf seiner Nextcloud-Linie neu, etwa mit einem gepatchten PHP, und veröffentlicht es unter denselben Tags, zum Beispiel `…:php-fpm-v1.8.18` auf Nextcloud 34. Die Auslieferungsvorlage bindet die drei eigenen Images auf die Version dieses Projekts. Nextcloud erlaubt ein Upgrade innerhalb derselben oder auf die direkt folgende Hauptversion. Ein Image mit einer älteren Nextcloud-Version als der gespeicherten Installation wird als Downgrade abgewiesen; ebenso ist das Überspringen einer Hauptversion beim Upgrade ausgeschlossen.

Die Zweige der Linien erzeugt `./create-branches.sh` (auch `npm run branches`): Es baut je Version den Zweig `nc<version>` aus `master`, setzt darin die `FROM`-Zeilen auf `mwaeckerlin/nextcloud:php-fpm-nc<version>` und `:nginx-nc<version>` und schiebt ihn nach GitHub. Nach jedem Push auf `master` führt der Bau auf GitHub (`.github/workflows/docker.yml`) das Skript selbst aus, sobald die Images von `master` veröffentlicht sind, mit dem Commit dieses Pushes, und baut danach jeden Zweig für amd64 und arm64. Stündlich prüft der Bau, ob sich ein Basis-Image oder eine Datei geändert hat, die der Bau herunterlädt, oder ob ein veröffentlichtes Image sieben Tage alt ist, und baut dann neu, auf `master` und auf jedem Zweig. Von Hand braucht es das Skript nur für eine Linie ausserhalb von 33 bis 35.

### Lokale Docker-Umgebung (mwaeckerlin/nextcloud und Plugin)

Im Wurzelverzeichnis des Projekts liegt eine eigenständige `docker-compose.yml` ohne externe `extends`-Verweise.

Wie im Projekt `mwaeckerlin/nextcloud` hat jede Verbindung ihr eigenes Netz:
- `nginx-php`: `nextcloud-nginx` ↔ `nextcloud-php-fpm`
- `php-db`: `nextcloud-php-fpm` ↔ `nextcloud-db`
- `php-smtp`: `nextcloud-php-fpm` ↔ `smtp-relay`
- `nginx-collabora`: `nextcloud-nginx` ↔ `collabora`
- `php-collabora`: `nextcloud-php-fpm` ↔ `collabora`
- `php-realtime`: `nextcloud-php-fpm` ↔ `parlwin-realtime`
- `nginx-realtime`: `nextcloud-nginx` ↔ `parlwin-realtime`

Alle Netze sind wie im Projekt `mwaeckerlin/nextcloud` mit `driver_opts.encrypted=1` definiert. Die Subnetze vergibt Docker Compose; das Projekt legt keine festen `ipam`-Subnetze fest.

Pflichtvariablen, zum Beispiel in `.env` im Wurzelverzeichnis des Projekts:
- `NEXTCLOUD_DB_PASSWORD`
- `NEXTCLOUD_ADMIN_PASSWORD`

Variablen für die Verbindung in Echtzeit; `docker-compose.yml` belegt sie vor:
- `PARLWIN_REALTIME_WS_URL` (Dienst `nextcloud-php-fpm`, Standard: leer, dann aus der Herkunft der Seite: `ws(s)://<host>[<WEBROOT>]/ws/parlwin/`) Nur zu setzen, wenn Nextcloud unter einer anderen öffentlichen Adresse erreichbar ist.
- `PARLWIN_REALTIME_PUBLISH_URL` (Dienst `nextcloud-php-fpm`, Standard: `http://parlwin-realtime:3001/publish`)
- `PARLWIN_REALTIME_SECRET` (beide Dienste, optional) Gemeinsames Geheimnis für `/publish`.
- `PARLWIN_REALTIME_AUTH_REQUIRED` (Dienst `parlwin-realtime`, Standard: `1`) Die Anmeldung an der WebSocket-Verbindung ist verlangt.
- `PARLWIN_NEXTCLOUD_BASE_URL` (Dienst `parlwin-realtime`, Standard: `http://nextcloud-nginx:8080`) Die Adresse für die Prüfung dieser Anmeldung.
- `PARLWIN_NEXTCLOUD_AUTH_URL` (Dienst `parlwin-realtime`, optional) Ersetzt die Adresse für die Anmeldung und App-Freigabe vollständig. Die Gegenstelle muss beide Bedingungen prüfen und das Ergebnis im bestehenden OCS-Format liefern.

Ohne eigene Authentifizierungsadresse fragt der Echtzeit-Dienst beim Verbindungsaufbau `GET /index.php/apps/parlwin/realtime/auth` unter `PARLWIN_NEXTCLOUD_BASE_URL` ab. Nextcloud prüft dort die Anmeldung und seine App-Freigabe für diesen Benutzer. Eine auf Gruppen beschränkte App erlaubt nur den dort berechtigten Benutzern eine Verbindung. Bei allgemein freigegebener App ist keine zusätzliche Fraktionsgruppe erforderlich.

Die folgenden Variablen liest der Code im Container `nextcloud-php-fpm`. Ausser `PARLWIN_PHP_MEMORY_LIMIT` reicht keine Compose-Datei des Projekts sie durch: Wer eine setzt, trägt sie unter `environment` des Dienstes `nextcloud-php-fpm` ein.

Variablen für die Geschwindigkeit der Synchronisation und den Start:
- `PARLWIN_SYNC_SECTION_PARALLEL` (Standard: `6`) Wie viele Hauptlisten gleichzeitig vorgeladen werden (`geschäfte`, `sitzungen`, `mitglieder`, `kommissionen`, `fraktionen`).
- `PARLWIN_SYNC_GESCHAEFTE_PARALLEL` (Standard: `10`) Anzahl gleichzeitiger Abfragen auf die Detailseiten der Geschäfte (`/_rte/information/{id}`).
- `PARLWIN_SYNC_HTTP_CONNECT_TIMEOUT` (Standard: `8`, von 1 bis 60), `PARLWIN_SYNC_HTTP_TIMEOUT` (Standard: `25`, von 5 bis 180), `PARLWIN_SYNC_HTTP_LOW_SPEED_TIME` (Standard: `12`, von 3 bis 120) und `PARLWIN_SYNC_HTTP_LOW_SPEED_LIMIT` (Standard: `1`, von 1 bis 1024) Jeder Abruf einer Webseite gibt nach so vielen Sekunden auf, wenn die Verbindung nicht steht oder die ganze Antwort nicht da ist. Ruft die Synchronisation mehrere Seiten gleichzeitig ab, gibt ein Abruf zudem auf, wenn er so viele Sekunden lang weniger als so viele Byte je Sekunde empfängt, höchstens so lange wie die Grenze für den ganzen Abruf. Ein Wert ausserhalb der Spanne gilt als die nächste Grenze der Spanne, ein Wert, der nicht nur aus Ziffern besteht, als der Standard.
- `PARLWIN_SETUP_REPAIR` (Standard: `1`) Beim Start legt der Container die fehlenden Datenbank-Indizes an und führt die Mimetype-Migrationen aus. Nextcloud lässt beides bei der Aktualisierung aus, weil es auf grossen Installationen lange dauert, und meldet es in der Übersicht. Mit `0` unterbleiben beide Schritte; sie gehören dann von Hand in ein Wartungsfenster (`occ db:add-missing-indices`, `occ maintenance:repair --include-expensive`).

Variablen für die amtlichen Dokumente:
- `PARLWIN_DOKUMENT_PRO_LAUF` (Standard: `25`) So viele amtliche Dokumente liest ein Lauf höchstens. Die Synchronisation verzeichnet jedes Dokument sofort mit Titel, Kategorie und Datum; den Inhalt liest sie nur bis zu dieser Zahl, und ein stündlicher Hintergrundauftrag holt den Rest nach. Ohne diese Grenze liefe die erste Synchronisation über tausend Geschäfte mit mehreren PDF je Geschäft stundenlang.
- `PARLWIN_DOKUMENT_ZEIT_PRO_LAUF` (Standard: `120`) Nach dieser Anzahl Sekunden beginnt die Synchronisation kein weiteres Dokument zu lesen. Die Zeit läuft ab dem ersten Dokument und wird vor jedem weiteren geprüft. Ein bereits laufender Lesevorgang kann länger dauern. Die Synchronisation meldet dem Status regelmässig, dass sie läuft; bleibt diese Meldung länger als 15 Minuten aus, gilt der Lauf als abgestürzt und wird abgebrochen. Die übrigen Dokumente bleiben verzeichnet, und der stündliche Auftrag liest sie nach.
- `PARLWIN_DOKUMENT_MAX_MB` (Standard: `150`) Bis zu dieser Grösse wird ein amtliches Dokument gelesen und sein Inhalt abgelegt. Ein grösseres bleibt am Geschäft verzeichnet und trägt seine Grösse als Grund; der Verweis auf das PDF beim Parlament steht weiterhin da. Die Beilagen zum Budget sind die grössten Dokumente, die vorkommen.
- `PARLWIN_DOKUMENT_LESER_SPEICHER` (Standard: `4096M`) So viel Speicher bekommt der Prozess, der ein einzelnes Dokument liest. Jedes Dokument wird in einem eigenen Prozess gelesen, weil das Entpacken der Ströme eines PDF beliebig viel Speicher braucht und ein überschrittenes Limit den Prozess ohne abfangbaren Fehler beendet. Endet dieser Prozess, trägt das Dokument diesen Grund, und der Lauf liest weiter. Beim Nachlesen offener Dokumente beginnt der Lauf kein weiteres Dokument, sobald die Hälfte der PHP-Speichergrenze belegt ist.

Wer nicht auf den stündlichen Auftrag warten will, liest die Dokumente von Hand nach:

```bash
docker compose exec nextcloud-php-fpm php occ parlwin:dokumente-lesen --anzahl=200
```

Jedes geladene Dokument legt sein Original-PDF in den App-Daten von Nextcloud ab (`appdata_<Instanz>/parlwin/amtliche-dokumente/<Nummer>.pdf`), auch ein Dokument über `PARLWIN_DOKUMENT_MAX_MB`. Die Ansicht zeigt dieses PDF über `GET /apps/parlwin/geschaefte/{id}/amtliche-dokumente/{dokumentId}/original`; ohne Anmeldung liefert Nextcloud es nicht aus. Ein Dokument, das vor Version 1.10.3 gelesen wurde, hat noch kein Original: Der stündliche Auftrag, jede Synchronisation und der Befehl oben holen es nach. Ist die geladene Datei dieselbe wie beim letzten Lesen, gemessen an ihrer Prüfsumme, wird sie nur abgelegt und nicht noch einmal zerlegt. Eine grössere `--anzahl` erhöht die Zahl der Dokumente, die der Befehl in einem Lauf nachliest. Die Speicherprüfung kann den Lauf früher beenden; ein erneuter Aufruf arbeitet den verbleibenden Bestand weiter ab.

Die Suche greift auch in den Inhalt der Dateien im Ordner «Fraktion» (PDF, `.docx`, `.odt`, `.txt`, `.md`). Den Text liest derselbe stündliche Auftrag, nur für neue und geänderte Dateien, und vergisst den Text gelöschter Dateien:
- `PARLWIN_DATEI_PRO_LAUF` (Standard: `200`) So viele Dateien des Ordners «Fraktion» liest ein Lauf höchstens; der nächste Lauf liest die übrigen.

Wer nicht auf den stündlichen Auftrag warten will, liest die Dateien von Hand; der Befehl nennt die Zahl der Dateien, der gelesenen und der entfernten und die Dauer:

```bash
docker compose exec nextcloud-php-fpm php occ parlwin:dateien-lesen --anzahl=1000
```

Ein Dokument, das an einer Grenze gescheitert ist, trägt seinen Grund und wird nicht immer wieder versucht; dasselbe gilt für ein Original, dessen Abruf scheiterte. Nach einer angehobenen Grenze oder wenn die Quelle wieder erreichbar ist, holt `--auch-gescheiterte` genau diese zurück:

```bash
docker compose exec nextcloud-php-fpm php occ parlwin:dokumente-lesen --anzahl=200 --auch-gescheiterte
```

Variablen für den Speicher:
- `PARLWIN_PHP_MEMORY_LIMIT` (Standard: `1024M`) Die Speichergrenze von PHP auf der Kommandozeile im Container, gültig für `occ`, den Hintergrundauftrag und die Synchronisation; die Compose-Dateien reichen diese Variable durch. Der Start des Containers schreibt den Wert in ein eigenes ini-Verzeichnis, das `PHP_INI_SCAN_DIR` zusätzlich zum Standard nennt. Ohne diese Datei gälte dort `MEMORY_LIMIT` des Images (Standard `1000M`). Die frühere Dokumentation verzeichnet für das Budgetbuch 2027 einen Bedarf von 574,7MB in einem einzelnen Prozess. Für die Anfragen an php-fpm gilt `MEMORY_LIMIT`: Die Auslieferungsvorlage setzt ausdrücklich `1024M`. Das Image setzt die Grenze beim Start von php-fpm, und sie übersteuert jede ini-Datei.
- `PARLWIN_BUDGET_MEMORY_LIMIT` (Standard: `1024M`) Die Speichergrenze, die während des Lesens eines Budgetbuchs gilt; danach gilt wieder die der Installation. Sie greift dort, wo die Installation weniger gibt als das Buch braucht, etwa in einer Anfrage an php-fpm oder ausserhalb des mitgelieferten Containers. Ein Buch belegt beim Lesen mehrere hundert Megabyte, mehr, als Nextcloud einer Anfrage standardmässig zugesteht. Wächst das Buch weiter, gehört der Wert hier herauf; eine bereits höhere oder aufgehobene Grenze der Installation bleibt unangetastet.

Die folgenden Befehle laufen im Wurzelverzeichnis des Checkouts. Bei einer neuen Installation wird `.env` aus der Vorlage erstellt und mit den eigenen Werten ergänzt. Bei einer bestehenden Installation bleiben die vorhandene Datei und ihre Kennwörter erhalten.

```bash
cp .env.sample .env
```

Der folgende Befehl startet den Entwicklungs-Stack:

```bash
npm run start:daemon
```

Die npm-Skripte tragen dieselben Namen wie in den übrigen Projekten der Familie:
- `npm run build`: `docker compose build`
- `npm start`: `docker compose up --build --force-recreate --remove-orphans`, im Vordergrund mit den Protokollen aller Container
- `npm run start:daemon`: dasselbe im Hintergrund
- `npm run start:dev`: dasselbe wie `npm start`
- `npm stop`: `docker compose down --remove-orphans`, entfernt die Container und Netze und lässt die Volumes stehen

Für den lokalen Betrieb gilt ausserdem:
- nginx wartet `MAX_INPUT_TIME` Sekunden auf die Antwort von PHP (Standard `3600`), damit eine vollständige Synchronisation und das Einlesen eines Budgetbuchs nicht nach den 60s, die nginx ohne Angabe wartet, mit HTTP 504 abbrechen; beide dauern Minuten. Diese Grenze setzt die Location für PHP im Basis-Image `mwaeckerlin/nextcloud:nginx`. Die `36000s` in `docker/nginx/parlwin.conf` stehen auf der Ebene des Servers und gelten für keine Anfrage an PHP, weil die Location für PHP ihre eigene Angabe trägt.
- Nach Änderungen an einem `Dockerfile` immer mit Neubau starten (`npm run start:daemon` oder `docker compose up -d --build`).
- `parlwin-watcher.php` im Container `nextcloud-php-fpm` aktiviert die App beim Start, sobald Nextcloud installiert ist.
- Das Volume `apps` auf `/app/custom_apps` hält die Apps von Nextcloud. Das Verzeichnis `parlwin` darin ersetzt der Start des Containers jedes Mal durch die Fassung aus dem Image (`docker/parlwin-bootstrap.php`), also läuft nach jedem Neubau die Oberfläche aus dem Image.

Der folgende Befehl beendet den Entwicklungs-Stack:

```bash
npm stop
```

Der HTTP-Port ist lokal standardmässig `29824` (anpassbar über `NEXTCLOUD_HTTP_PORT`), auf allen Adressen des Rechners, IPv4 und IPv6; `BIND_ADDRESS` beschränkt ihn auf eine Adresse, `127.0.0.1` auf den eigenen Rechner. Den WebSocket-Server erreicht der Browser über denselben Port, unter `ws://localhost:29824/ws/parlwin/` (siehe «WebSocket-Dienst»).

Von Hand aktiviert wird die App so:

```bash
docker compose exec nextcloud-php-fpm php occ app:enable parlwin
```

### WebSocket-Dienst (`parlwin-realtime`)

Die App folgt der **Regel für WebSocket-Apps** von `mwaeckerlin/nextcloud:nginx` (siehe README dort, Abschnitt «WebSocket Apps»):

- Der Dienst im Compose heisst **`parlwin-realtime`** und hört intern auf Port **`3001`**.
- Kein Port muss nach aussen freigegeben werden: Der Browser erreicht den WebSocket-Server **am gleichen Rechner und Port wie Nextcloud selbst** über den Pfad **`/ws/parlwin/`**. `nextcloud-nginx` schaltet die Verbindung auf WebSocket um und reicht sie unverändert an `http://parlwin-realtime:3001/` weiter.
- Die Verbindung des Browsers geht an dieselbe Herkunft wie die Seite, und die vorgegebene CSP von Nextcloud (`connect-src 'self'`) deckt sie ab, ohne dass etwas überschrieben werden muss. Ein zweiter Port bräuchte eine Ausnahme in der CSP.
- PHP ruft den Dienst direkt über den internen Hostnamen auf (`http://parlwin-realtime:3001/publish`), etwa um ein Ereignis zu veröffentlichen; nginx liegt nicht auf diesem Weg.

Wer Parlwin in einer bestehenden Nextcloud-Installation einsetzt, muss **nginx nicht anpassen**: Es genügt, den Dienst `parlwin-realtime` in die eigene Compose-Datei aufzunehmen und ans gleiche Netz wie `nextcloud-nginx` zu hängen.

Die Dienste `nextcloud-nginx` und `nextcloud-php-fpm` werden aus `Dockerfile.nginx` und `Dockerfile.php-fpm` gebaut und bauen auf:
- `mwaeckerlin/nodejs-build` (Bau-Stufe für die Oberfläche in `Dockerfile.php-fpm` und `Dockerfile.realtime`)
  - Die gebauten Dateien entstehen unter einem eigenen Benutzer (`BUILD_USER`).
- `mwaeckerlin/nodejs` (Grundlage für den Betrieb von `parlwin-realtime`, mit eigenem Benutzer `RUN_USER`)
- `mwaeckerlin/nextcloud:nginx` (auf einem `nc`-Zweig der Tag der Linie, `:nginx-nc<version>`)
- `mwaeckerlin/nextcloud:php-fpm` (auf einem `nc`-Zweig `:php-fpm-nc<version>`)
- `mariadb` (`latest`)
- `collabora/code`
- `parlwin-realtime` (WebSocket-Verteiler auf Node, gebaut aus `Dockerfile.realtime`)

## Administration

### Voraussetzungen

Die bereitgestellten Images enthalten Nextcloud und die benötigte PHP-Laufzeit. Die Linien und der Aktualisierungsweg stehen unter «Images je Nextcloud-Linie».

Bei der Installation in eine bestehende Nextcloud-Instanz muss deren PHP-Version zur gewählten Nextcloud-Linie passen. Die App und ihre Laufzeitabhängigkeiten benötigen mindestens PHP 8.2. Das App-Manifest deklariert Nextcloud ab Version 25; die bereitgestellten Image-Linien reichen derzeit von 33 bis 35.

Für den Bau aus dem Quelltext werden zusätzlich Composer sowie Node.js ab 22.11 und npm benötigt. Die Node.js-Untergrenze stammt aus den Anforderungen von `sass-loader` 17.

### Installation im Nextcloud-Apps-Verzeichnis

Gebaut wird die Oberfläche im Wurzelverzeichnis des Repositorys, denn dort liegen `package.json` und der Aufruf von webpack; `parlwin/` hat kein `package.json`. Danach kommen die PHP-Abhängigkeiten in `parlwin/`, und `parlwin/` wird in das Verzeichnis `apps` von Nextcloud kopiert:

```bash
cd parliament-winterthur-tool
npm ci
npm run build:app
composer install --no-dev --working-dir=parlwin
cp -r parlwin /path/to/nextcloud/apps/
```

In der Nextcloud-Administrationsoberfläche unter **Apps** das Plugin **Parlament Winterthur Tool** aktivieren.

### Konfiguration

Nach der Aktivierung in den **Verwaltungseinstellungen** von Nextcloud den Abschnitt **Parlament Winterthur** öffnen. Die erste Synchronisation liest die Fraktionen ein; danach lassen sich die Fraktion und die Nextcloud-Gruppe festlegen.

Die Verwaltung bietet folgende Einstellungen:

- **Fraktion**: die Fraktion, für die das Tool arbeitet; Pflichtauswahl aus den synchronisierten aktiven Fraktionen
- **Nextcloud-Gruppe**: die Nextcloud-Gruppe der Fraktionsmitglieder, die das Plugin anlegt und nachführt (Einladung per E-Mail)
- **Automatische Synchronisation**: Zeitplan, wann die Daten geholt werden
- **Fraktionssitzung**: Modus aktiv oder inaktiv
- **Fraktionspräsident**: primäre Rolle des Präsidiums
- **Protokollführer**: primäre Rolle für das Protokoll der Beschlüsse
- **Stellvertretungen**: befristete Delegation mit `gueltig_von` und `gueltig_bis`
- **Verbindung in Echtzeit (WebSocket)**: immer aktiv, ohne eigene Adresse in der Konfiguration; angemeldet wird über die laufende Nextcloud-Sitzung
- **Fraktionsmitglieder ↔ Nextcloud-Benutzer**: ordnet den Parlamentsmitgliedern die lokalen Nextcloud-Benutzer zu und zeigt die verwaisten Benutzer (siehe «Verwaiste Benutzer»)

Die Verwaltungsseite folgt diesen Regeln:
- **Nextcloud-Gruppe** lässt sich als bestehende Gruppe wählen oder als neuer Gruppenname eintragen; die Seite zeigt an, ob der Name bereits existiert.
- **Fraktionsraum** (gemeinsamer Ordner und Kalender): Die App stellt ihn über das Administratorkonto bereit und teilt ihn mit der Fraktionsgruppe, beim Öffnen der App und bei jeder Änderung der Fraktionsgruppe. Es gibt dafür weder eine Einstellung «Kalender-Benutzer» noch einen Knopf. Hat ein Mitglied bereits einen eigenen Ordner «Fraktion» mit der Gruppe geteilt, übernimmt die App ihn: Der Ordner bleibt beim Eigentümer als «Fraktion.bak» erhalten, und sein Inhalt kommt in den Ordner der App.
- **Fraktionsmitglieder zuordnen:** Nach der Wahl der Fraktion erscheinen alle aktiven Mitglieder:
  - Vorgeschlagener Benutzername: `vorname-nachname` (klein, normalisiert)
  - Der Benutzername lässt sich ändern und wird in `pw_mitglieder.nextcloud_uid` gespeichert
  - Die Prüfung vor Ort zeigt, in welchen Gruppen der Benutzer bereits ist
  - Sammelaktion **Ausgewählte abgleichen**: legt fehlende Benutzer an und nimmt sie in die gewählte Fraktionsgruppe auf; bestehende Benutzer werden aktualisiert und bei Bedarf wieder aktiviert. Ausgewählte verwaiste Benutzer werden aus der Gruppe entfernt und deaktiviert.
- Die Verwaltungsseite passt sich der Fensterbreite an und verwendet den Standardaufbau der Nextcloud-Einstellungen (`section` und die üblichen Formularfelder) ohne eigene Klassen für die Gestaltung der Eingabefelder.

Bei der Synchronisation von Mitgliedern, Fraktionen und Kommissionen führt die App die konfigurierte Nextcloud-Gruppe für die gewählte Fraktion automatisch nach. Sie sucht die Fraktionsmitglieder über ihre E-Mail-Adresse und nimmt bestehende Benutzer in die Gruppe auf. Bei fehlendem Konto verschickt sie eine Einladung; ein Konto erzeugt erst der ausdrückliche Abgleich ausgewählter Mitglieder. Die automatische Synchronisation entfernt oder deaktiviert keine Benutzer.

### Protokollaufbewahrung

Die Ansicht «Protokoll» enthält Ereignisse der Synchronisation und der Budgetimporte. Standardmässig bleiben sie unbefristet erhalten. Eine positive ganze Zahl im Feld «Protokoll aufbewahren (Tage)» begrenzt ihre Aufbewahrung; beim Schreiben eines Ereignisses entfernt die App die älteren Einträge.

Ein leeres Feld übernimmt `PARLWIN_PROTOKOLL_AUFBEWAHRUNG_TAGE`. Ohne gültige positive Tageszahl im Feld und in der Umgebungsvariable bleibt das Protokoll unbefristet erhalten. Die Frist gilt für das Ereignisprotokoll; Geschäfte, Beschlüsse und Notizfassungen haben ihre eigene Speicherung.

Mit `PARLWIN_EINSTELLUNGEN_AUS=1` sperrt der Betreiber das Speichern über die Einstellungs-Schnittstelle. Für die Protokollaufbewahrung gilt dann ausschliesslich die Umgebungsvariable. Andere bereits gespeicherte App-Einstellungen werden von ihren jeweiligen Diensten weiter gelesen.

`PARLWIN_SITZUNGEN_AUTOMATISCH_OFFEN_MAX` (Standard: `25`) begrenzt, wie viele Sitzungen mit Treffern die Suche in der Ansicht «Sitzungen» von selbst aufklappt. Jede aufgeklappte Sitzung lädt ihre Traktanden und Notizen; eine kurze Suche trifft sonst Dutzende Sitzungen auf einmal. Die übrigen Sitzungen mit Treffern bleiben zugeklappt, und die Ansicht nennt ihre Zahl. Eine ungültige oder leere Angabe gilt als nicht gesetzt.

### Erste Synchronisation

1. Nextcloud unter `https://your-site.com` aufrufen und mit dem Administratorkonto anmelden; das Kennwort steht in `NEXTCLOUD_ADMIN_PASSWORD`.
2. In den **Verwaltungseinstellungen** von Nextcloud, Abschnitt **Parlament Winterthur**, **Jetzt synchronisieren** klicken und den Abschluss abwarten. Die erste Synchronisation lädt auch die Fraktionen und Mitglieder des Parlaments.
3. Die eigene Fraktion aus den eingelesenen Fraktionen wählen, die Nextcloud-Gruppe und die E-Mail-Einstellungen festlegen und speichern. Danach die gewünschten Fraktionsmitglieder den Nextcloud-Benutzern zuordnen.

### Verwaiste Benutzer

Die Verwaltung zeigt unter **«Fraktionsmitglieder ↔ Nextcloud-Benutzer»** alle Benutzer der konfigurierten Nextcloud-Gruppe. Wer in der Gruppe ist, aber keinen aktuellen Parlamentseintrag hat, erscheint **durchgestrichen** (Name und E-Mail); Benutzername und Gruppen stehen normal da. «Ausgewählte abgleichen» entfernt nur die angewählten verwaisten Benutzer aus der Gruppe und deaktiviert sie, die anderen bleiben unberührt.

Die automatische Synchronisation entfernt niemanden aus der Gruppe. Benutzer entfernt oder deaktiviert nur «Ausgewählte abgleichen», mit ausdrücklicher Auswahl durch die Verwaltung. Als verwaist erscheint ein Konto der Nextcloud-Gruppe, das keinem der ermittelten aktiven Fraktionsmitglieder zugeordnet ist. Dazu können frühere Mitglieder und Mitarbeiter ohne Parlamentsmandat gehören.

### Synchronisation

Von Hand startet der Administrator die Synchronisation auf der Kommandozeile:

```bash
php /path/to/nextcloud/occ parlwin:sync
```

Nur die Beschlüsse des Stadtrats holen:

```bash
php /path/to/nextcloud/occ parlwin:sync --nur-stadtratsbeschluesse
```

Antwortet die Webseite der Stadt nicht, laufen die übrigen Bereiche zu Ende, und die Meldung steht in der Ansicht «Protokoll» und in der Verwaltung unter der Statuszeile der Synchronisation, etwa «Die Liste der Stadtratsbeschlüsse unter https://stadt.winterthur.ch/stadtratsbeschluesse ist nicht erreichbar (HTTP 500).». Sie nennt die Adresse und den HTTP-Status oder den Grund des Netzfehlers, etwa «keine Verbindung zum Rechner».

Laufende Synchronisation abbrechen:

```bash
php /path/to/nextcloud/occ parlwin:sync:cancel
```

Ein Budgetjahr neu aus dem Budgetbuch einlesen, etwa wenn die Datenbank eine fehlerhafte Fassung hält. Der Befehl ersetzt Produktegruppen, Investitionen und Kennzahlen, und die eigenen Anträge bleiben erhalten:

```bash
php /path/to/nextcloud/occ parlwin:budget-reimport 2026
```

Mit `--purge` werden zusätzlich die Anträge des Jahres samt ihren Notizen und Notizfassungen, die zugehörigen Entscheide und die Pauschalanträge gelöscht. Andere Budgetnotizen bleiben erhalten:

```bash
php /path/to/nextcloud/occ parlwin:budget-reimport 2026 --purge
```

In der Verwaltung startet «Jetzt synchronisieren» denselben Ablauf und zeigt den Fortschritt laufend an:
- den aktuellen Bereich samt betroffenen Tabellen
- `processed/total`
- die bisherige Laufzeit und die voraussichtliche Restzeit (`hh:mm:ss`)
- Stand über die Schnittstelle: `GET /apps/parlwin/sync/status`
- Abbruch über die Schnittstelle: `POST /apps/parlwin/sync/cancel`

#### Typen für eigene Geschäfte

Die Typen, die beim Anlegen eines eigenen Geschäfts zur Auswahl stehen, pflegt der Administrator im Bereich «Typen für eigene Geschäfte» (App-Einstellung `eigene_typen`, JSON-Liste von Bezeichnungen). Ohne Eintrag bleibt es beim Typ «Eigenes Geschäft». Für den Status eines eigenen Geschäfts schlägt die App die Werte vor, die in der Datenbank bereits vorkommen (`GET /apps/parlwin/geschaefte/statuswerte`); jeder andere Wert lässt sich eintragen.

#### Hintergrundauftrag

Das Plugin registriert einen Hintergrundauftrag, der die Daten automatisch synchronisiert. Den Zeitplan stellt die Verwaltung ein: beliebige Einträge mit Wochentagen (Mo–So) und Uhrzeit (App-Einstellung `sync_zeitplan`, JSON `[{"tage":[1,3],"zeit":"06:30"}]`, 1 = Montag … 7 = Sonntag, Europe/Zurich); verpasste Zeitpunkte werden nachgeholt. Ohne konfigurierten Zeitplan gilt der Standard: **zwei Läufe an allen Wochentagen, um 10:00 und um 18:00 Uhr**; dieser Standard erscheint in der Verwaltung vorbelegt und lässt sich dort bearbeiten.

Den Cron von Nextcloud ruft der mitgelieferte Container selbst auf: `parlwin-watcher.php` setzt `backgroundjobs_mode=cron` und startet den Cron in festem Abstand (`PARLWIN_CRON_INTERVAL`, Standard 300s). Ein Cron-Dienst auf dem Rechner ist nicht nötig.

Der Hintergrundauftrag nutzt denselben Befehl wie die Verwaltung (`--source=background-job`). Ein automatisch gestarteter Lauf erscheint darum ebenfalls im Fortschritt der Verwaltung (`/sync/status`), mit Quelle, Stand und voraussichtlicher Restzeit.

## Entwicklung

```bash
cd parliament-winterthur-tool
npm install
npm run composer:update   # holt parlwin/vendor samt PHPUnit aus dem Bau
npm run composer:update -- --lock   # erzeugt parlwin/composer.lock neu und prüft sie mit composer audit
npm run dev               # baut die Oberfläche bei jeder Änderung neu
npm run lock:aktualisieren   # erzeugt package-lock.json mit dem npm des Baus neu
```

`npm run lock:aktualisieren` gehört zu jeder Änderung an `dependencies`, `devDependencies` oder `overrides` in `package.json`. Das Skript löst die Abhängigkeiten in der Stufe `npm-lock` von `Dockerfile.php-fpm` mit dem npm von `mwaeckerlin/nodejs-build` auf, holt `package-lock.json` heraus und installiert sie mit derselben Fassung von npm in `node_modules`. npm 9 bricht beim Auflösen dieses Baums mit «Cannot read properties of null (reading 'edgesOut')» ab.

`parlwin/vendor` ist git-ignoriert und entsteht im Bau: Die Stufe `php-deps` von `Dockerfile.php-fpm` installiert mit `composer install --no-dev` genau die Fassungen aus `parlwin/composer.lock` für das ausgelieferte Image, die Stufe `php-deps-test` dieselben samt PHPUnit. `npm run composer:update` holt die zweite auf den Rechner, also braucht der Rechner weder Composer noch PHPUnit. Die Tests nehmen immer dieses PHPUnit. Ein PHPUnit des Rechners wäre eine zweite, andere Fassung und gäbe über denselben Tests ein anderes Ergebnis.

Nach jeder Änderung an `parlwin/composer.json` erzeugt folgender Befehl die Lockdatei neu:

```bash
npm run composer:update -- --lock
```

Das Skript löst die Abhängigkeiten in der Stufe `composer-lock` von `Dockerfile.php-fpm` neu auf, schreibt `parlwin/composer.lock`, prüft sie in der Stufe `php-audit` mit `composer audit --locked --no-dev` und holt danach `parlwin/vendor`. Meldet das Audit eine Lücke, bricht das Skript ab, und `parlwin/vendor` bleibt unverändert. Jede Fassung in `parlwin/composer.lock` ist mindestens zwei Wochen alt; das Feld `time` jedes Pakets nennt ihr Erscheinungsdatum.

Die Obergrenzen in `parlwin/composer.json` halten Fassungen fern, die beim Festlegen jünger als zwei Wochen waren: `league/commonmark` unter 2.10.11 (2026-12-01) und `phpunit/phpunit` unter 13.5.0 (2026-12-04). `smalot/pdfparser` verlangt mindestens 2.15.0 (2026-12-07) ohne Obergrenze, weil jede ältere Fassung einen Hinweis mit hohem Schweregrad trägt (GHSA-4w9h-57gf-h3px, GHSA-2fjp-6r8q-fg35) und Composer sie nicht lädt. Unter `conflict` stehen `nikic/php-parser` ab 5.10.0 (2026-11-28) und `php-cs-fixer/shim` ab 3.95.33 (2026-12-03). `conflict` begrenzt Pakete, die nur über eine andere Bibliothek kommen, ohne sie zu einer eigenen Abhängigkeit zu machen. Eine Obergrenze rückt weiter oder fällt weg, sobald die Fassungen, die sie ausschliesst, zwei Wochen alt sind: `nikic/php-parser` 5.10.0 am 2026-12-12, `league/commonmark` 2.10.11 am 2026-12-15, `php-cs-fixer/shim` 3.95.33 am 2026-12-17 und `phpunit/phpunit` 13.5.0 am 2026-12-18. Das nächste Prüfdatum ist der 2026-12-18; an diesem Tag lassen sich alle vier Grenzen in einem Schritt versetzen. Dieses Datum steht in `extra.comment-obergrenzen`, und danach schlägt `parlwin/src/js/tests/abhaengigkeiten-sicherheit.test.js` fehl.

Die Architektur mit Diensten, Bausteinen, Abläufen und Entscheidungen steht in [ARCHITECTURE.md](ARCHITECTURE.md); `npm run build:doc` zeichnet ihre Diagramme nach `doc/`.

### Tests ausführen

Der Integrationsabschnitt `int:geschaeft-verschwindet` prüft eine aus der kontrollierten Parlamentsquelle verschwundene ID bis zur Löschmarkierung und zum erhaltenen Datenbankeintrag. Der vorhandene Kontext-Browserfall prüft den gemeinsamen Sync-Lauf zweier verschiedener Administratoren und den sichtbaren Fortschritt beider Seiten. Die Tests stellen die Quelle wieder her und entfernen den eigens angelegten zweiten Administrator.

Ein vollständiges Verzeichnis aller Tests, nach Testart gruppiert und je Test mit der abgedeckten Funktionsnummer aus [FEATURES.md](FEATURES.md), steht in [TESTS.md](TESTS.md).

Eine Auswahl von PHP-, JavaScript-, Compose- oder Audit-Tests startet keinen Nextcloud-Stack. Für das vollständige Inventar baut der Lauf das PHP-Testimage und sammelt die PHP-Fälle darin. Die Playwright-Fälle werden mit `--list` gesammelt; die nicht ausgewählten Tests bleiben im Inventar. Ohne Stack sammelt sie ein eigener Container ohne Netz aus dem Playwright-Image, der sich danach selbst entfernt; der Stand der E2E-Stacks und ihr gespeicherter Ersteller bleiben dabei unberührt.

Jede Quellkopie der npnp-Prüfung erhält eine eigene Git-Wurzel mit einem Index ihrer erfassten Dateien und Dateimodi. Beim Anlegen dieses Index bleiben Git-Konfiguration, Hooks, Templates und Filter des Benutzerkontos ausgeschlossen. Die installierten Node-Pakete bleiben als symbolischer Link ausserhalb des Index erhalten. Auch eine weitere Kopie aus der Testphase verwendet deren eigenen Quellstand.

Die Testbefehle laden keine `.env`-Datei des Projektverzeichnisses automatisch. Docker Compose erhält in den Testskripten und den zentralen Prozesshelfern `COMPOSE_DISABLE_ENV_FILE=1`; eine ausdrücklich angegebene `--env-file` und bereits gesetzte Prozessvariablen bleiben wirksam. Vitest verwendet `envDir: false` in der Projektkonfiguration und zusätzlich im gemeinsamen API-Einstieg vor Sammlung und Ausführung. Das API-Override gilt auch bei eigenen `--root`- oder `--config`-Argumenten. Vor dem Import der Konfiguration wertet der Einstieg die native CLI aus, einschliesslich `-r`, `-c` und der Schreibweise mit Gleichheitszeichen. Er verwendet die Resolver und die Suchreihenfolge der geladenen Vitest-Fassung und prüft die tatsächlich gewählte Root- und Konfigurationsquelle. Gültige eigene Unterordner und Konfigurationspakete bleiben möglich; fremde oder symbolische Konfigurationspfade werden vor ihrem Import abgewiesen, auch bei automatischer Auswahl. Die Prüfung verwendet ausschliesslich eigene synthetische dotenv-Dateien; normale Befehle für Bau, Start und Auslieferung behalten ihre Konfiguration.

Alle Tests (Klassen und Dienste, Abfragen gegen die echte Webseite, e2e) im Wurzelverzeichnis des Projekts:

```bash
cd parliament-winterthur-tool
npm test
```

Der Lauf ruft jede Gruppe aus `tests/run-all.sh` auf: `php-unit`, `php-pdf`, `js` (vitest), `php-live`, `compose` (Compose-Vertrag), `image` (Image-Vertrag), `quelle` (Vertrag der lokalen Quelle `parlwin-quelle`), `lint` (ESLint), `audit` (npm audit der App), `realtime-audit` (npm audit des Echtzeit-Dienstes), `composer-audit` (composer audit über `parlwin/composer.lock`) und die E2E-Tests. Für die E2E-Tests baut er ein Compose-Projekt für Chromium (`parlwin_e2e_chromium`, mit dem iPhone-Projekt) und, wenn der Speicher reicht, eines für Firefox (`parlwin_e2e_firefox`) und hält sie bis zum Ende des Laufs. Jedes Image baut er nur, wenn sein Tag aus dem Hash seiner Eingaben noch fehlt. Sind alle Tests grün, schreibt er ihr Urteil ins Journal und nimmt danach auf dem Chromium-Stack die Bilder des Design-Laufs auf, nach `/tmp/parlwin-design/out`; die Aufnahme ist der Fall `bild:aufnahme` und gibt nur mit mindestens einem Bild frei.

`npm run lint` prüft JavaScript und Vue unter `parlwin/src` mit `eslint.config.mjs`, `@eslint/js` (`recommended`) und `eslint-plugin-vue` (`flat/essential`). Die Konfiguration erhält die bestehenden deutschen Komponentennamen ausdrücklich. Im gemeinsam gehaltenen Formularobjekt von `BudgetAntragForm` bleiben Änderungen einzelner Werte zulässig; eine Neuzuweisung des Props bleibt ein Fehler. Die bestehenden Einrückungen und die Formatierung der Vorlagen bleiben erhalten.

Der Echtzeit-Dienst installiert seine eigenen Abhängigkeiten beim Imagebau mit `npm ci` aus `realtime-server/package-lock.json`. `npm run lock:realtime` aktualisiert diese Datei. `npm run test:realtime-audit` prüft das zugehörige Manifest; dieselbe Prüfung gehört zur vollständigen Regression. `int:realtime` vergleicht die tatsächlich im Container installierte WebSocket-Bibliothek mit der festgelegten Fassung.

Nach dem Austausch der Realtime-Quelle startet die Prozessmessung das Programm des laufenden Hauptprozesses über `/proc/1/exe`. Damit benötigt sie keinen Eintrag für `node` in `PATH`. Ein fehlgeschlagener Aufruf meldet seinen Exit-Code und die Ausgabe von `stderr`; der Lauf speichert dann keine neue Messung.

`int:talk-janus`, `int:talk-audio` und `int:talk-relay` verwenden das zuvor bereitgestellte Image `mwaeckerlin/nextcloud:talk-media-test`. Der Lauf prüft dessen Image-ID und die tatsächlichen Prüfquellen vor dem Import. Die Abschnitte messen Audioübertragung über Janus, einen Talk-Anruf mit zwei echten Benutzern und denselben Anruf mit erzwungenem TURN-Relay. Beide Talk-Teilnehmer müssen Audio empfangen und sich mit MCU-Unterstützung anmelden. Der Relay-Fall verlangt bei beiden Teilnehmern tatsächlich ausgewählte Relay-Kandidaten. Der Browser läuft in den bestehenden Bridge-Netzen und entfernt Raum und Benutzer nach dem Anruf. Die gemeinsamen Prüfprogramme bleiben im Nextcloud-Image. Die Abschnitte benötigen `aufbau:benutzer`.

`int:talk-turn-udp`, `int:talk-turn-tcp` und `int:talk-turn-authentication` führen die gemeinsamen Nextcloud-Prüfprogramme für TURN aus. UDP und TCP müssen Nutzdaten in beide Richtungen übertragen und ihre Zuordnung freigeben; falsche Zugangsdaten müssen abgewiesen werden. `int:talk-turn-config` liest die tatsächliche Talk-Konfiguration, führt die gemeinsame Registrierung erneut aus und prüft in einem neuen PHP-Prozess, dass ein manuell eingetragener TURN-Server erhalten bleibt. Anschliessend stellt die Prüfung die vorherige Serverliste wieder her. Alle vier Abschnitte benötigen `aufbau:benutzer` und ein bereitgestelltes Medienimage mit genau den gebundenen Prüfquellen.

`int:websocket-appfreigabe` liest vor der Gruppenbeschränkung beide HTTP-Ausgangswerte und prüft danach die tatsächliche App-Freigabe vor dem WebSocket-Verbindungsaufbau. `PARLWIN_E2E_APPFREIGABE_TIMEOUT` setzt für die HTTP-Abrufe und ihre Wiederholungen standardmässig eine Frist von 15s und verlangt eine positive endliche Zahl. Jeder cURL-Abruf erhält die verbleibende Frist. Nach dem Ende des Docker-Aufrufs prüft der Helfer die Frist erneut und weist eine verspätete Antwort zurück. Der synchrone Docker-Aufruf wartet auf sein tatsächliches Ende; ein blockierter Docker-Daemon kann die Rückkehr deshalb über die HTTP-Frist hinaus verzögern. Bei Erfolg und Fehler stellt der Abschnitt den gespeicherten Appconfigwert wieder her und prüft beide ursprünglichen HTTP-Statuswerte sowie die erneute WebSocket-Zulassung.

Die Datenbankprüfung `int:sync-protokoll` verwendet für den tatsächlichen `MigrationService` dieselbe konkrete `OC\DB\Connection` wie Nextclouds offizieller occ-Migrationsaufrufer. `int:sync-protokoll-race` bezieht die Verbindung für EreignisService und Mapper über die öffentliche Schnittstelle `\OCP\Server::get(\OCP\IDBConnection::class)`. Die Prüfungen führen die Migration wiederholt aus und messen einen tatsächlichen Konflikt der eindeutigen Laufkennung gegen die Datenbank des Teststacks.

Der PHP-Helfer für `int:websocket-appfreigabe` gibt seinen nativen cURL-Handle mit `unset` frei. Ein PHP-Test führt den Freigabeschritt aus dem tatsächlichen Heredoc mit einem strengen Handler für `E_DEPRECATED` aus und prüft die Freigabe über `WeakReference`.

`BootstrapKindExitTest` führt den tatsächlichen PHP-Wrapper mit privaten Datei-Gegenstellen aus. Native PHP-Kinder liefern Exitcodes, Standardausgabe und Fehlerausgabe; ein eigener kurzlebiger Watcher prüft das Aufräumen nach seinem Ende. Der Test protokolliert die geladene PCNTL-Erweiterung und den tatsächlich verwendeten SIGCHLD-Handler. Der gemeinsame Office-Bootstrap ist in dieser Prüfung durch eine eigene Gegenstelle ersetzt.

Der Stack speichert seinen tatsächlichen Ersteller im vorhandenen `stack.json`. Für einen direkten menschlichen Aufruf erzeugt er vor dem ersten eigenen Aufbau eine lokale UUID; ein Aufruf aus der Queue verwendet deren Owner. Dienste, Netzwerke und Volumes erhalten diese Zuordnung. Vor Aufbau und Abbau prüft er die tatsächlichen Ressourcen; unbekannte oder fremde bleiben erhalten. Direkte `test:stack`-Aufrufe verwenden die vorhandene Testsperre und benötigen keine Queue. Ein fehlgeschlagener Abbau oder ein verbliebenes Volume erhält den Stand für den nächsten Versuch.

Der Oberflächenbau kopiert aus der nach einem erfolgreichen `docker create` gespeicherten Container-ID. Vor dem Kopieren und Entfernen prüft er die eigenen Erstellerlabels. Eine Namenskollision führt zu einem Fehler, bevor er einen vorhandenen Container verwendet. Das Verzeichnis `app-bau-*` in der Testablage erhält die CID-Datei und `resource.json`; fehlgeschlagenes Aufräumen bleibt als `cleanup_failed` dokumentiert. Verwaltete PHP-Aufrufe verlangen vor dem Start dieselbe Queue-Zuordnung und die tatsächliche Aufnahme ihres Projekts in den eigenen Queue-Eintrag.

Die Konsole zeigt auch die letzte Ausgabe eines Kindprozesses an, wenn sie ohne Zeilenumbruch endet. `still` unterdrückt weiterhin die Konsolenausgabe; Protokoll, Exitcode und die Verarbeitung der Zeilen bleiben erhalten.

Der Lauf schreibt jeden Test vor dem Start und nach dem Ergebnis mit seinem Quellstand in das Journal `tests/.regression/journal.jsonl`. Bricht er ab, setzt der nächste `npm test` mit den unterbrochenen oder roten Tests und ihren nötigen Voraussetzungen fort; bereits grüne Ergebnisse bleiben erhalten. Anschliessend prüft ein Nachlauf nur die Tests, die auf dem aktuellen Quellstand noch nicht bestanden haben. Für die Freigabe müssen alle Pflichtprüfungen und die Aufnahme auf diesem Stand grün sein, und der Quellstand darf sich während des Laufs nicht ändern. Ein freigegebener Lauf startet auf unverändertem Stand weder Tests noch Bilder erneut. Nach einer Quellenänderung holt derselbe logische Lauf die fehlenden Prüfungen auf dem neuen Stand nach. Bricht er in der Aufnahme ab, setzt er nur dort fort. `php-live`, `audit` und `composer-audit` fragen externe Dienste und verwenden deshalb keinen früheren Gruppencache; ein bereits grünes Ergebnis auf dem aktuellen Quellstand zählt auch für sie im Nachlauf. Andere Gruppen können unveränderte Eingaben über ihren Gruppencache wiederverwenden. Ein roter Test hält die von ihm unabhängigen Prüfungen nicht auf.

Ein Playwright-Test, der auf dem Ergebnis eines anderen Tests derselben Datei und desselben `describe`-Blocks aufbaut, nennt dessen Titel mit der Annotation `braucht`, und eine Reparaturrunde führt den Vorgänger mit aus. Steht im selben `describe`-Block kein Test mit diesem Titel, bricht das Inventar mit einer Meldung ab. Beendet ein Signal (SIGINT, SIGTERM, SIGHUP) den Lauf, entfernt er jeden Container der Tests, in dem gerade Playwright läuft; der nächste Aufruf legt ihn neu an.

| Aufruf | Wirkung |
| --- | --- |
| `npm test -- --list` | Inventar mit Nummer, Kennung und Voraussetzungen jedes Tests |
| `npm test -- --from <kennung> --to <kennung>` | nur dieser Bereich (Kennung oder Nummer aus `--list`), ohne Freigabe |
| `npm test -- --groups php-unit,js --match <muster>` | die passenden Kennungen dieser Gruppen, mit vollständigem Inventar und ohne Freigabe |
| `npm test -- --neu` | ein neuer Lauf statt Fortsetzen |
| `npm test -- --ohne-bild` | ohne die Bilder des Design-Laufs; ohne sie gibt der Lauf nicht frei |
| `npm test -- --bild <ziel>` | Bilder des Design-Laufs im angegebenen Zielverzeichnis ablegen |
| `npm test -- --behalten` | die Stacks bleiben nach einem freigegebenen Lauf stehen |
| `npm test -- --npnp <datei.json>` | zuerst die Doppelprüfung nach der Datei, dann der Nachlauf offener Pflichtprüfungen und die Bilder |
| `npm test -- --npnp <datei.json> --npnp-only` | nur die angegebenen Beweisphasen, ohne Freigabe |
| `npm run test:stack -- ab` | baut die Stacks des Laufs ab |

Eine Gruppe allein startet `bash tests/run-all.sh <gruppe>`, etwa `bash tests/run-all.sh php-unit`, über dasselbe Inventar und Journal. Nach `--` folgen Argumente für das Werkzeug, etwa `--filter` für PHPUnit oder `-t` für Vitest. Die Skripte `test:unit`, `test:pdf`, `test:live`, `test:js`, `test:compose` und `test:image` verwenden ebenfalls diesen Weg. `--from`, `--to` und `--resume` bleiben auch bei einem Einzelaufruf verfügbar. Neue Fälle werden vorab aus PHPUnit und Vitest gesammelt; die Inventarliste braucht keinen Nextcloud-Stack. Vitest sammelt die Testdateien mit der Projektkonfiguration. Archivierte Quellkopien unter `tests/.regression` bleiben ausserhalb des Inventars. Eine Betriebssystem-Sperre verhindert gleichzeitige Schreiber und wird auch beim Verlust des aufrufenden Prozesses freigegeben. Die gewählte Laufzeit steht beim Beginn jeder Gruppe im Journal und wird nach deren Ende erneut verglichen. `test:ci` ruft `npm test` ohne die E2E-Tests auf. `test:stack` ruft `tests/regression/stack.mjs` auf: `auf` baut die Stacks für Chromium und Firefox auf, ohne zu prüfen, ob der Speicher für den zweiten reicht, und führt dabei jeden Abschnitt von `run-compose-e2e.sh` aus, der im vollen Lauf vor Playwright steht; ein roter Abschnitt des Aufbaus bricht ab, von den übrigen meldet es die roten. `ab` baut die Stacks ab, `status` nennt ihren Stand, und `bild [<ziel>]` nimmt die Bilder des Design-Laufs auf, ohne Angabe nach `/tmp/parlwin-design/out`. `--browser chromium` oder `--browser firefox` beschränkt `auf`, `ab` und `status` auf einen Stack.

Die Bildaufnahme umfasst auch die geladene Sitzungsübersicht sowie Kommissionen mit ausgeschaltetem Aktivfilter und geöffneten Mitgliederlisten. Beide Zustände verwenden vorhandene Daten und die bestehenden Bildschirm- und Papierformate; die Bilder und jede gerenderte PDF-Seite werden einzeln beurteilt.

Auch `npm run test:e2e`, die vorhandenen gezielten E2E-Skripte und direkte Aufrufe von `tests/e2e/run-compose-e2e.sh` verwenden das gemeinsame Inventar und Journal mit Bereich und Wiederaufnahme. `--nur` erhält die genauen Abschnittskennungen aus `--liste`, einschliesslich `aufbau:*` und `int:playwright`; die reine Ausgabe von `--liste` und `--umgebung` bleibt unverändert. `npm run test:e2e:browser` sammelt seine Auswahl mit Playwright selbst. Datei, `--project`, `--grep` und zusätzliche Reporter bleiben wirksam; die für das Journal erforderlichen Reporter werden ergänzt. Nicht gewählte Nachbarn bleiben im vollständigen Inventar.

Einzelaufrufe sammeln ihre Auswahl mit dem Filter des jeweiligen Werkzeugs, zusätzlich zum vollständigen Inventar. Das erhält auch die Kurzschreibweise von PHPUnit für nummerierte oder benannte Datensätze. Für eine Reparatur schreibt der Lauf die nativen PHPUnit-Kennungen aus dem tatsächlichen Inventar mit vollem Namensraum und Datensatzkennung in eine Datei. Die Hostdatei erhält Leserechte `0444` in einem privaten Verzeichnis. Der Lauf erzeugt den unprivilegierten Testcontainer mit `init` zunächst angehalten. Verwaltete Aufrufe erstellen dafür einen regulären Compose-Dienst; direkte Aufrufe ohne Queue-Owner verwenden `docker create --init`. Der Lauf kopiert die Auswahl mit `docker cp` nach `/test/phpunit-auswahl.txt` und startet ihn mit `docker start --attach`. PHPUnit liest diese reguläre Datei mit `--test-id-filter-file`. Danach misst der Lauf den Exit-Code des Containers mit `docker inspect`, holt den JUnit-Bericht und entfernt den Container auch bei einem Abbruch. Scheitert das Kopieren des Berichts oder das Entfernen des Containers, wird ein bis dahin erfolgreicher Aufruf zum Fehler. Ein vorhandener Fehler- oder Signalcode bleibt erhalten. Die Meldung nennt den betroffenen Container beziehungsweise das Berichtziel. Signal- und EXIT-Behandlung führen das Entfernen zusammen höchstens einmal aus. Die Übergabe braucht keinen Bind-Mount und keinen langen regulären Ausdruck. Bei JavaScript bindet die native Vitest-API den Namensfilter aus Gruppen- und Testnamen an die jeweilige Datei. Gleichnamige Nachbarn anderer Dateien bleiben ausserhalb der Auswahl. Die genaue JavaScript-Auswahl steht als JSON-Datei in der geprüften Testablage; `PARLWIN_VITEST_AUSWAHL_DATEI` übergibt nur ihren Pfad. Die bisherige JSON-Variable `PARLWIN_VITEST_AUSWAHL` bleibt als Lesepfad erhalten. Die Sammlung leert beide geerbten Auswahlwerte. Sammlung und Ausführung verwenden denselben Einstieg; die übrigen Werkzeugoptionen, Reporter und ursprünglichen Fehlermeldungen bleiben erhalten. Ein eigener TeamCity-Logger hält die Fallereignisse auch bei `--debug` und `--testdox` fest; Warnungen der Zusammenfassung machen den betroffenen Fall rot. Für eine Beweisphase mit `php: {direkt: true, filter: …, argumente: […]}` entsteht eine eigene Git-Wurzel. Der symbolische Link `node_modules` zu den installierten Paketen bleibt über `.git/info/exclude` als Laufzeitabhängigkeit erhalten; die Liste der Quelldateien erfasst die eigenen Git-Dateien. Der tatsächliche Aufruf von `npm run test:unit` liefert sein dauerhaft gespeichertes Journal an die Doppelprüfung.

Die Datei der Doppelprüfung nennt unter `schalter` die Schalter im Format `[Kennung, Datei, Zeile, alt, neu, Art]` und unter `phasen` je Phase ihren Namen (`name`), die Kennungen der eingeschalteten Schalter (`schalter`), die Tests und die Erwartung. Die Tests einer Phase stehen unter `vitest` (`dateien`, `t`), `php` (`filter`), `compose`, `lint`, `int` (Liste vorhandener Integrationskennungen) und `e2e` (`dateien`, `grep`). Die Erwartung steht unter `rot` und `gruen`, je mit Teilen von Kennungen, und `uebrige` sagt, ob jeder nicht genannte Test grün sein muss (`gruen`, der Wert, der gilt, wenn nichts gesetzt ist). Jeder Schritt erhält eine eigene Quellkopie. Geänderte Bytes, geladene Pfade und Dateirechte stehen im Journal und werden vor der Ausführung geprüft; der gemeinsame Arbeitsbaum bleibt bestehen. Die Bibliotheken unter `node_modules` bleiben gemeinsam und werden nicht geändert, die PHP-Bibliotheken gehen mit ins Testimage. Ein Schalter der Art `alle` gilt in jedem Schritt der Phase, einer der Art `vitest` oder `php` nur in diesem Schritt. Für den Schritt `e2e` baut ein Schalter in `parlwin/src` die Oberfläche aus der Kopie in der Stufe `app-build` von `Dockerfile.php-fpm`, und ein Schalter in einer anderen Datei unter `parlwin/` geht als Datei mit. Zusätzlich lässt sich `realtime-server/server.js` im eigenen Echtzeit-Dienst austauschen; der Lauf prüft dessen Eigentümer und misst Datei und Hauptprozess nach dem Neustart. Andere Schalter ausserhalb von `parlwin/` wirken im Stack nicht, und der Lauf meldet das. Vor diesem Schritt entfernt der Lauf je Stack den Container `nextcloud-php-fpm`, spielt die Datenbank und das Volume `data` auf den Stand zurück, den die Browser-Tests im vollen Lauf vorfinden, legt den Container aus dem Image neu an, kopiert die neu gebaute Oberfläche (`js/`, `css/`) und die geschalteten Dateien hinein und startet ihn. Am Ende eines Schritts wird dessen Quellkopie entfernt. Den Browser-Stack und sein Inventar bereitet die Doppelprüfung erst in der ersten E2E- oder Integrationsphase vor. Scheitert diese Vorbereitung, behalten die folgenden Browserphasen denselben Fehler; unabhängige PHP- und JavaScript-Phasen laufen weiter, und ihre Ergebnisse bleiben gespeichert.

Der Ersatztext eines Schalters wird wörtlich in die private Quelldatei übernommen. Dollarzeichen und die folgenden Zeichen bleiben unverändert; der Austausch deutet sie nicht als Platzhalter für den gefundenen Text oder seine Umgebung.

Eine Testgruppe aus einer privaten Quellvariante verwendet deren eigene Ablage unter `tests/.regression`. Der Gruppenaufrufer prüft die gewählte Ablage und legt sie vor der nativen PHP-Auswahldatei bei Bedarf an. Die Auswahldatei entsteht dort, damit der aus der Variante gestartete Helfer sie prüfen kann. Modus `0444`, genaue Kennungen und Containerziel bleiben erhalten. Das äussere Journal und das Gruppenprotokoll bleiben erhalten. Ein ausdrücklich übergebener Ablagewert bleibt wirksam. Die Quellaufnahme verwendet die tatsächliche Git-Auswahl; Dateien des eigenen Laufordners unter `.claude/runs` ändern die Sourceidentität nicht und gelangen nicht in weitere Varianten.

Die Einstellung `PARLWIN_REGRESSION_ABLAGE` legt Journal, Varianten und Ergebnisse in einer eigenen Ablage ab. Erlaubt sind Unterordner von `tests/.regression`, `.claude/runs` im Projekt sowie private Ordner unter `/tmp`. Der gewählte Ordner darf keine symbolischen Links oder geschützten Pfadteile enthalten. `.claude/runs` ist vollständig von Git und allen Docker-Kontexten des Projekts ausgeschlossen. Ein Lauf auf dem Projektdateisystem kann dadurch seine Dateien unabhängig von der persönlichen `/tmp`-Quota speichern.

Die CLI-Testfixtures enthalten auch die importierten Speicherhelfer. Ihre kontrollierten Docker-Gegenstellen schreiben die angeforderte CID-Datei; Image- und Aufräumprüfungen berücksichtigen konfigurierbare Namen und den Nachweis der eigenen Containererzeugung. Die direkte Composer-Audit-Prüfung erhält keine geerbte Queue-Zuordnung. Die Compose-Prüfung verlangt im vollständigen Playwright-Dienst genau einen unveränderten Wartebefehl und im nginx-Dienst keinen zusätzlichen Befehl. Die begrenzte Frist der Quellenprüfung gilt auch bei fehlgeschlagenem Aufräumen.

Speicher: Verwaltete KI-Läufe prüfen vor Image-Bau, PHP- und JavaScript-Inventar, Testgruppen und dem ersten Stack den zusätzlichen Speicherbedarf und verlangen danach mindestens 8GB freien Hostspeicher. Lokale Arbeit muss mit ihrem gesamten zusätzlichen Bedarf innerhalb von `memory.max` und höchstens 90% von `memory.high` bleiben. Reicht das gemeinsame Budget für parallele PDF-, lokale und Stackarbeit nicht, laufen diese Teile nacheinander. Eine erfolglose begrenzte Wartezeit beendet den Aufruf vor dem Start. Ein weiterer Stack berücksichtigt die konfigurierten Testgrenzen und noch nicht belegte Zusagen der vorhandenen Stacks. Verwaltete Vitest-Aufrufe erhalten höchstens zwei Worker; ihre Node-Kindprozesse verwenden höchstens 512MB Heap pro Prozess. Der aufrufende Node-Prozess braucht seine eigene Heapgrenze in seiner Umgebung. Alle 30 Sekunden stehen `MemAvailable` und die Werte der eigenen cgroup (`memory.current`, `memory.high`, `memory.max`, `memory.events`) in `tests/.regression/speicher.jsonl` und im Protokoll `tests/.regression/lauf.log`. Die Dauer jeder Phase steht im Protokoll und im Journal `tests/.regression/journal.jsonl`.

Vitest speichert seine wiederverwendbaren transformierten Module über `test.experimental.fsModuleCache` unter dem projektbezogenen Pfad `tests/.regression/vitest-module-cache`. Die Einstellung verändert `TMPDIR` und `os.tmpdir()` nicht. Module mit `import.meta.glob` oder einem ausdrücklich ausgeschlossenen Cacheeintrag können weiterhin temporäre Transformkopien verwenden. Diese Ausnahme verwendet den bisherigen temporären Pfad.

Die Grenzen der zusätzlichen Test-Compose stehen in `tests/regression/ressourcen.mjs`. `PARLWIN_TEST_MEMORY_<DIENST>` überschreibt eine Dienstgrenze; der Dienstname steht dafür grossgeschrieben mit Unterstrichen anstelle von Bindestrichen. RAM- und RAM-/Swap-Grenze sind gleich. Die ersten Grenzen beruhen auf gespeicherten Verbrauchswerten mit zusätzlicher Reserve; für neue Dienste bestehen vorläufige Annahmen, die vor weiteren Stacks mit tatsächlichen Messungen zu prüfen sind. Die Produktions-Compose erhält dadurch keine neuen Grenzen. `PARLWIN_TEST_STACK_BUDGET` ist standardmässig `7g` und bezeichnet den Speicher, den ein Stack für die Startentscheidung braucht: Gemessen in 3633 Stichproben alle 30 Sekunden belegte er höchstens 5,33GB (Firefox) und im Median 2,2GB; das Budget ist die höchste Spitze plus 30% Reserve. Die Summe der Grenzen je Dienst (14,4GB) ist es nicht, sie bleibt die Obergrenze je Container. Die Wartezeit vor einem Start ohne genug freien Speicher beträgt höchstens 30 Sekunden, damit ein wartender Lauf die Warteschlange nicht hält. `PARLWIN_TEST_BUILD_MEMORY_BUDGET` ist standardmässig `8g` und bezeichnet eine Schätzung für die Startentscheidung. Eine tatsächliche Kernelgrenze des vorhandenen Docker-Builders bleibt gesondert nachzuweisen. Die periodische Protokollierung schreibt Messwerte; sie beendet laufende Prozesse nicht.

Test des Parsers gegen die echten Adressen (ohne Datenbank):

```bash
cd parliament-winterthur-tool
npm run test:live
```

Dieser Test ruft `parlament.winterthur.ch` auf und prüft nur, wie das HTML gelesen wird (`data-entities`); die Datenbank bleibt aussen vor.

### Testlauf im Bau

Der Bau auf GitHub ruft `npm run test:ci` auf (Eingabe `test` der gemeinsamen Vorlage `mwaeckerlin/scratch`): zuerst `npm run composer:update`, dann derselbe `npm run test` wie auf dem Rechner. Der Runner hat weder Composer noch PHPUnit noch `parlwin/vendor`, und `npm test` allein könnte die PHP-Suiten darum nicht starten.

Die beiden Aufrufe des gemeinsamen Docker-Workflows geben ausschliesslich das benötigte Secret `DOCKERHUB_TOKEN` weiter. Ein mit `ref` gestarteter Release-Aufruf erhält für den Repository-Inhalt nur `contents: read`; seine Image-Prüfung und Veröffentlichung bleiben erhalten. Die Branch-Erzeugung im normalen Aufruf benötigt weiterhin Schreibrechte. Deren Begrenzung auf die schreibenden Jobs gehört in den gemeinsamen Workflow von `mwaeckerlin/scratch`.

Die PHP-Suiten laufen in einem eigenen Image (`Dockerfile.php-test`, gebaut über `tests/docker-compose.php-test.yml` und gestartet über `tests/php-suite.sh`), also mit dem PHP der Anwendung. Das PHP des Rechners ist eine andere Fassung und prüft damit die falsche Laufzeit; auf dem Runner liegt PHP 8.3, und PHPUnit 13 braucht mindestens 8.4.1.

Verwaltete KI-Läufe erstellen ihre PHP-Testcontainer als reguläre Dienste eines eigenen Compose-Projekts. Der Projektname wird aus dem tatsächlichen Queue-Owner und dem eindeutigen Containernamen abgeleitet; dadurch erhalten auch zwei PHP-Suiten desselben Owners verschiedene Projekte. Der Lauf erstellt den Container angehalten, prüft Owner, Projekt, Arbeitsverzeichnis und die tatsächlichen Compose-Kennzeichnungen und wartet vor dem Start auf die Registrierung bei der zuständigen Queue. Reguläre Compose-Dienste können über deren Projekt pausiert und fortgesetzt werden. Unbekannte vorhandene Container, Netze und Volumes bleiben erhalten; ein belegter Name oder ein belegtes Projekt verhindert den Start. Direkte Aufrufe ohne Queue-Owner behalten ihre bisherigen Namen, Optionen und das Standardimage. Das tatsächliche Pausieren und Fortsetzen bleibt eine eigene Integrationsprüfung.

Jeder PHP-Testcontainer erhält standardmässig höchstens 3GB RAM und eine CPU. Docker erlaubt ihm keinen zusätzlichen Swap. `PARLWIN_PHP_TEST_MEMORY_LIMIT` und `PARLWIN_PHP_TEST_CPUS` passen die Grenzen an; die Speichergrenze gilt zugleich als Gesamtgrenze für RAM und Swap. Der normale Start und die genaue PHPUnit-Auswahl verwenden dieselben Werte, sowohl für verwaltete Compose-Dienste als auch für direkte Aufrufe ohne Queue-Owner. Auch das eigene Compose-Netz trägt die Erstellerzuordnung. Dollarzeichen in PHPUnit-Argumenten bleiben durch die Compose-Interpolation erhalten. RAM-Grenzen müssen positive ganze Bytezahlen ergeben; die Swap-Grenze muss denselben Wert haben. CPU-Grenzen müssen positive endliche Zahlen sein. Auch direkte menschliche PHP-Aufrufe prüfen diese Werte vor dem Containerstart.

Verwaltete KI-Läufe verwenden für Image-Vertrag und Composer denselben regulären PHP-Testdienst. Die Image-Prüfung übernimmt den tatsächlich im Image eingetragenen unprivilegierten Benutzer; ein fehlender Benutzer oder root verhindert den Start. Composer übernimmt die tatsächlich gerenderte Dienstkonfiguration mit identischem Image. OOM und Runtimefehler bleiben im gemessenen Container-Endstand sichtbar und lassen den Aufruf scheitern. Ein tatsächlich fehlender Interpreter erhält eine eigene Diagnose. Direkte PHP-Aufrufe speichern die tatsächlich erzeugte Container-ID und verwenden sie für Bericht und Cleanup. Docker-Metadatenaufrufe des gemeinsamen Helpers besitzen standardmässig eine Frist von 30000ms; `PARLWIN_TEST_DOCKER_TIMEOUT_MS` passt sie an.

Der eigenständige Quellenvertrag erstellt in verwalteten Läufen zwei reguläre eigene Compose-Projekte für Quellenserver und Curl. Der Quellenserver behält sein Image-Kommando, Curl verwendet dessen tatsächlich zugeordneten Container-Netzwerkraum. `PARLWIN_QUELLE_MEMORY_LIMIT` und `PARLWIN_CURL_MEMORY_LIMIT` stehen standardmässig auf `64m`; `PARLWIN_QUELLE_TEST_CPUS` steht auf `1`. Beide RAM-Grenzen und die CPU-Grenze werden auch bei direkten menschlichen Aufrufen geprüft. Curl wird vor dem Quellenserver aufgeräumt; ein fehlgeschlagenes Curl-Cleanup erhält den Quellenserver und die Erstellungsnachweise. Die kontrollierten JS-Regressionen prüfen diese Aufrufe und Konfigurationen mit synthetischen Docker-Werkzeugen. Tatsächliche Kernelgrenzen, Queue-Pause und Resume sowie die HTTP-Verbindung werden in eigenen Integrationen gemessen.

Die Gruppe `php-live` läuft im Bau mit. Ihre sieben Endpunktfälle fragen `parlament.winterthur.ch` mit acht lesenden Anfragen ab. Verbindungsfehler, HTTP-Fehler und leere Antworten lassen den tatsächlichen Live-Abruf scheitern; gespeicherte HTML-Seiten ersetzen diese Antwort nicht. Acht zusätzliche lokale Fälle prüfen die Fehlerbehandlung und eine erfolgreiche Antwort mit einem privaten HTTP-Server, jeweils über cURL und PHP-Streams. Diese Live-Prüfung kontrolliert die Parlamentsquelle im wöchentlichen Bau. Eine geänderte Seitenstruktur kann dadurch bereits vor dem nächsten Abruf der Anwendung auffallen.

Der E2E-Lauf fragt die Webseite des Parlaments nicht ab. Er bringt seine eigene Quelle mit: den Dienst `parlwin-quelle` (`Dockerfile.quelle`), einen Webserver, der die gespeicherten Seiten und PDF aus `parlwin/tests/Fixtures` unter denselben Adressen ausliefert. Die Synchronisation zeigt mit `PARLWIN_QUELLE_BASE_URL` dorthin, und eine Prüfung im Lauf misst am Zugriffsprotokoll von `parlwin-quelle`, dass sie dort war. Die frühere Dokumentation verzeichnet für einen Abruf der Parlamentswebseite 1236 Detailseiten und mehr als 34 Minuten auf dem GitHub-Runner. Der tatsächliche Umfang hängt vom aktuellen Bestand ab.

`PARLWIN_QUELLE_BASE_URL` ersetzt die Parlamentsquelle; leer bedeutet die ursprüngliche Parlamentswebseite. Erlaubt sind `http` oder `https` mit Rechnername, optionalem Port und Pfad. Benutzer, Passwort, Abfrage und Anker sind ausgeschlossen. Die Prüfung erfolgt vor der ersten Anfrage; ihre Fehlermeldung nennt die Einstellung und den Grund und gibt den übergebenen Inhalt nicht aus. Für `PARLWIN_STADT_BASE_URL` gilt dieselbe Prüfung.

`parlwin-quelle` erzeugt beim Bauen, was die gespeicherten Seiten nicht enthalten: je Budgetjahr eine Weisung aus der Vorlage von 2027 mit den Büchern des Jahres, auch bei einem Listentitel «Budgets» im Plural. Vorhandene Novemberbrief-PDF werden mit ihrem eigenen Inhalt verlinkt und ausgeliefert. Für jede Behörde der Fraktions- und der Kommissionsliste entsteht eine Detailseite mit heutigen Mitgliedern. Ihre Adressen prüft `npm run test:quelle` einzeln, ohne Stack.

`parlwin-quelle` hat einen Endpoint für die Tests: `PUT http://parlwin-quelle:8080/_steuerung/stadtratsbeschluesse-fehler` lässt die Liste der Stadtratsbeschlüsse mit 500 antworten, `DELETE` auf dieselbe Adresse nimmt das zurück. Nur das Image der Quelle stellt diesen Endpoint bereit.

`npm run test:ci` setzt `PARLWIN_TESTS_OHNE_E2E=1`. Damit entfallen die Stacks, die E2E-Tests und die Bilder; Image- und Quellen-Vertrag bauen ihre Images dann selbst. Der vollständige E2E-Teil läuft auf dem Rechner der Entwicklung.

`npm test` ist **streng** eingestellt: `skip`, `warning`, `deprecation`, `notice`, `risky` und `incomplete` gelten als **Fehler**.

### Automatischer E2E-Test (Compose-basiert)

Der Abschnitt `int:janus` läuft unmittelbar nach `aufbau:start` und vor `aufbau:nextcloud`. Er sichert die tatsächliche Container-ID, Image-ID, Startargumente, den Zustand und die Anzahl Neustarts sowie das vollständige Janus-Log mit Zeitstempeln. Ein fehlender, neu startender oder bereits neu gestarteter Janus lässt die Startprüfung scheitern. Die unabhängigen Nextcloud- und App-Prüfungen behalten ihre bisherigen Voraussetzungen. Auch ein wiederverwendeter Stack wird vor seiner weiteren Nutzung geprüft; ein roter Janus-Zustand wird gemeldet. Vor dem regulären Stackabbau entsteht eine zweite Aufnahme. Beide Aufnahmen bleiben unter `tests/.regression/janus-diagnose/<Compose-Projekt>/` erhalten; eine mit `PARLWIN_REGRESSION_ABLAGE` gewählte Ablage enthält dieselbe Struktur. Der Logabruf beginnt erst nach Prüfung der vollständigen Container-ID, der tatsächlichen Compose-Projektwurzel und des mit `PARLWIN_STACK_OWNER` gebundenen Erstellers. Ein leerer Ersteller wird verweigert. Der bestehende gespeicherte lokale Ersteller erhält direkte menschliche Aufrufe ohne Queue. Der Startnachweis belegt den Containerzustand zum Messzeitpunkt. Die tatsächliche Medienübertragung über Janus wird gesondert geprüft. Die nativen Docker-Abfragen warten auf ihre Rückkehr; das vorhandene Queue-Cleanup begrenzt den eigenen Lauf. Ein abrupter Abbruch kann die letzte Aufnahme verhindern, die bereits geschriebene Startaufnahme bleibt erhalten.

Der Browserfall «Pauschalantrag speichert Ziel-Typ und Zielbetrag über HTTP und nach Neuladen (F84)» wählt «Festes Defizit» und gibt den Betrag über die vorhandenen Felder ein. Die tatsächlichen PUT- und GET-Antworten müssen denselben gespeicherten Ziel-Typ und Zielbetrag liefern; nach erneutem Öffnen zeigt das Formular diese Angaben weiterhin. Der Fall entfernt seinen eigenen Antrag und stellt ein vorübergehend geändertes vorhandenes absolutes Ziel wieder her. Wählt man ein zweites absolutes Ziel, wird das ältere zur Einsparung 0.

Der Browserfall «Zwei Pauschalanträge desselben Jahres kumulieren und bleiben nach Neuladen erhalten (F100)» legt zwei Anträge über die vorhandenen Bedienelemente an und ändert deren CHF-Einsparungen. Er prüft die tatsächlichen gespeicherten Anträge, die Beträge ihrer erzeugten Einzelanträge und deren gemeinsame Wirkung. Nach erneutem Öffnen der App müssen beide Formulare und dieselben Wirkungen erhalten sein. Anschliessend entfernt der Fall ausschliesslich seine erfassten Antrags-IDs über die vorhandene API und prüft den vorherigen Bestand.

Die Prüfung `int:websocket-appfreigabe` berücksichtigt Nextclouds tatsächlichen HTTP412-Status für eine gesperrte App. Nach der Wiederherstellung wartet sie innerhalb ihrer bestehenden Frist wieder auf die ursprünglichen HTTP200-Antworten und prüft anschliessend die erneute WebSocket-Zulassung. Unbekannte HTTP-Status bleiben Fehler.

Der Abschnitt `int:redis` setzt ausschliesslich `aufbau:nextcloud` voraus und läuft in jeder vollständigen Regression. Zwei native PHP-Prozesse verwenden die tatsächliche `ICacheFactory` und den tatsächlichen `ILockingProvider` der gestarteten Nextcloud. Sie lesen denselben Redis-Wert, verweigern den zweiten Erwerb einer bereits exklusiven Sperre und erwerben die Sperre nach ihrer Freigabe. Eine Rückantwort über Redis belegt auch die Gegenrichtung. Der Abschnitt entfernt seine zufällig benannten Testschlüssel und seine eigenen Sperren im `finally`; unabhängige Cleanup-Schritte laufen auch nach einer Ausnahme weiter. `int:redis-ipc` prüft dieselbe nicht blockierende IPC mit einem eigenen Kind ohne Antwort und dessen tatsächlichem Ende nach EOF. Die monotone Frist gilt für IPC. `proc_close` und der Docker-Aufruf warten nativ auf ihr tatsächliches Ende. Ein Kind, das auch auf EOF nicht endet, benötigt das vorhandene Queue-Cleanup des eigenen Stacks; der Abschnitt behauptet dafür keine harte Gesamtfrist.

Eine npnp-Phase für Integrationsabschnitte kann ausschliesslich `tests/e2e/run-compose-e2e.sh` aus ihrer erfassten privaten Projektkopie ausführen. Die Kopie bleibt bis zum Ende des tatsächlichen Bash-Aufrufs erhalten. Pfade, Inhalt und Dateimodus werden davor und danach geprüft. Die positive Phase verwendet denselben privaten Quellpfad; gemeinsame Quellen und der bestehende Stack bleiben erhalten. `PARLWIN_STACK_WURZEL` bezeichnet dabei stets die tatsächliche Projektwurzel des gestarteten Stacks. Der Aufrufer bindet sie nach zusätzlichen Umgebungswerten fest; die private Quellwurzel bleibt davon getrennt.

Die unabhängigen Abschnitte `int:scraper-weiterleitung-erlaubt` und `int:scraper-weiterleitung-fremd` setzen jeweils `aufbau:benutzer` voraus und prüfen den bestehenden Scraper mit dem tatsächlichen HTTP-Client von Nextcloud. Eine eigene Weiterleitung führt zur gespeicherten Liste und zum vollständigen Stadtratsbeschluss. Eine Weiterleitung auf die gemessene Container-IP derselben lokalen Testquelle wird vor dem Zielabruf abgewiesen; eine anschliessende direkte Kontrollanfrage prüft Inhalt und Erreichbarkeit. Das Zugriffsprotokoll unterscheidet den verweigerten Abruf von dieser Kontrolle.

Die Prüfung `int:amtliche-dokumente` verwendet ein gelesenes Dokument mit mehr als 200 Zeichen Volltext. Geschäfts-ID und Text kommen aus derselben nach Dokument-ID geordneten Auswahl. Ausschliesslich die Textabfrage verwendet die unveränderte Ausgabe des MariaDB-Clients mit `--raw`, damit echte Zeilenumbrüche und Tabulatoren erhalten bleiben. Ein geeigneter Suchbegriff muss vorhanden sein, und die Dokumentsuche muss das tatsächliche Ursprungsgeschäft liefern. Die übrigen SQL-Abfragen behalten ihr bisheriges Batchformat. Danach setzt `int:amtliche-dokumente-original` bei einem gelesenen Dokument die Prüfsumme des Originals auf NULL und verlangt, dass `occ parlwin:dokumente-lesen` das Original nachholt, ohne das Dokument neu zu lesen.

Der E2E-Test nutzt dieselbe `docker-compose.yml` wie der lokale Betrieb, ergänzt um `tests/e2e/docker-compose.e2e.yml`:

```bash
cd parliament-winterthur-tool
./tests/e2e/run-compose-e2e.sh
```

Das Skript besteht aus Abschnitten mit eigener Kennung (`./tests/e2e/run-compose-e2e.sh --liste`). Ein roter Abschnitt beendet nur sich selbst; gesperrt sind die Abschnitte, die ihn voraussetzen, alle übrigen laufen weiter. `--nur <kennung,…>` führt einzelne Abschnitte gegen einen laufenden Stack aus; so ruft `npm test` sie auf. Was ein Abschnitt an Variablen setzt, liest der nächste aus `zustand/variablen.sh`; die Datei kann nur das eigene Konto lesen, und eine Variable, die das Skript erbt, steht nicht darin.

Die Browser-Tests melden jeden Testbenutzer, für den ein Passwort gesetzt ist, einmal je Lauf an, bis zu vier, und legen ihre Cookies als `storageState` ab (`tests/e2e/globale-anmeldung.js`); `login()` in `tests/e2e/anmeldung.js` übernimmt sie und meldet über das Formular an, wenn die Sitzung nicht mehr gilt. Der Container der Tests ist der Dienst `playwright` des Compose-Projekts; `npm run test:stack -- ab` entfernt ihn mit dem Stack und meldet einen Fehler, wenn danach noch ein Container des Projekts steht. Playwright läuft je Stack mit einem Worker; `PW_WORKERS=2` startet zwei. Chromium und die Tests am Telefon laufen in einem Stack nacheinander; reicht der Speicher des Rechners, läuft Firefox gleichzeitig in einem zweiten Stack, sonst im selben. `tests/e2e/sperre.js` führt in `ALLEIN` die Dateien, die globale Einstellungen schreiben, Anfragen und Zähler einer ganzen Ansicht messen oder ein synchronisiertes Geschäft ändern, das andere Dateien lesen; sie laufen allein, wenn ein Lauf mit `PW_WORKERS=2` mehrere Worker startet.

Direkt aufgerufen führt das Skript einen vollständigen End-to-End-Ablauf aus:
- erzeugt bei jedem Lauf eine **neue leere Datenbank** (`docker compose down -v` und `up`)
- aktiviert die App und legt eigene Benutzer für den Test an
- synchronisiert die gespeicherten Seiten des Parlaments aus `parlwin-quelle` über dieselbe Schnittstelle wie der Knopf `Jetzt synchronisieren` in der Oberfläche (`POST /apps/parlwin/sync`)
- prüft, ob die eingelesenen Listen plausibel sind (Geschäfte, Sitzungen, Mitglieder, Kommissionen, Fraktionen)
- prüft die Startseite der Oberfläche (`/apps/parlwin/`)
- prüft `parlwin-realtime` (`/health`) und ob die Oberfläche dessen Konfiguration ausgeliefert bekommt
- prüft das ausgelieferte CSS der App auf die Umschaltpunkte für breite und schmale Fenster und auf die zentralen Klassen des Layouts (`80rem`, `54rem`, die Karten der Verwaltung und die Tabellenansicht für schmale Fenster)
- prüft die Sicherheit des laufenden Containers `parlwin-realtime` (läuft nicht als root, die gebauten Dateien sind dort nicht schreibbar)
- prüft die von Hand ausgelöste Synchronisation samt Fortschritt (`POST /sync` und `GET /sync/status`) mit den laufenden Zählwerten `processed/total`
- schreibt über dieselbe Schnittstelle wie die Oberfläche (Notiz, Beschluss, Votum, Zuständigkeiten)
- prüft den Fraktionssitzungsmodus samt Rechten und Verboten (Mitglied gegenüber Protokollführung und Stellvertretung)
- ändert Felder von Sitzungen und Traktanden und prüft, dass sie gespeichert bleiben
- prüft die Daten über die Antworten der Schnittstelle und zusätzlich direkt per SQL auf den Tabellen
- räumt die Container am Ende wieder auf (`down -v`)
- läuft standardmässig in einem eigenen Compose-Projekt `parlwin_e2e-<Hash>` (der Hash des Pfads des Checkouts, `tests/stack.sh`) und ohne nach aussen veröffentlichte Ports (nur interne Docker-Netze), damit die Volumes der Entwicklung (`parlwin_dev`) nicht gelöscht werden; jeder Dienst, jedes Volume und jedes Netz trägt das Label `parlwin.e2e-owner` mit diesem Hash, und `npm run stop:e2e` sowie der Abbau am Ende des Laufs entfernen den Stack nur, wenn alle seine Container, Volumes und Netze dieses Label tragen

Die Synchronisation lässt sich je Bereich auf eine Zahl von Einträgen begrenzen. Jede Grenze ist standardmässig leer, und leer heisst ohne Grenze; auch `tests/e2e/run-compose-e2e.sh` setzt sie leer. Der Code liest die Grenzen in jeder Umgebung, `docker-compose.yml` reicht alle ausser `PARLWIN_SYNC_LIMIT_STADTRATSBESCHLUESSE` durch, und `example/docker-compose.yml` reicht keine durch.
- `PARLWIN_SYNC_LIMIT_GESCHAEFTE` Die Quelle liefert ihre Liste unsortiert, und jede Grenze schneidet irgendwann das Budget-Geschäft weg, aus dem der Budget-Import sein Buch holt.
- `PARLWIN_SYNC_LIMIT_SITZUNGEN`
- `PARLWIN_SYNC_LIMIT_MITGLIEDER`
- `PARLWIN_SYNC_LIMIT_KOMMISSIONEN`
- `PARLWIN_SYNC_LIMIT_FRAKTIONEN`
- `PARLWIN_SYNC_LIMIT_STADTRATSBESCHLUESSE` Die Zahl der Beschlüsse.
- `PARLWIN_SYNC_LIMIT_ALL` Eine Grenze für jeden Bereich, der keine eigene trägt.

Die Stadtratsbeschlüsse kommen von der Webseite der Stadt und haben darum zwei eigene Einstellungen. Der Code liest beide in jeder Umgebung; `docker-compose.yml` und der E2E-Lauf reichen sie durch, `example/docker-compose.yml` nicht.
- `PARLWIN_STADT_BASE_URL` Die Adresse der Quelle; leer heisst `https://stadt.winterthur.ch`. Der E2E-Lauf zeigt damit auf `parlwin-quelle`, das auch die Seiten des Parlaments ausliefert. Erlaubt ist eine Adresse mit `http://` oder `https://` und Rechnername, ohne Benutzer, Passwort, Abfrage und Anker; eine andere hält den Bereich der Stadtratsbeschlüsse mit einer Meldung an, die die Einstellung nennt.
- `PARLWIN_SRB_SEITEN` Wie viele Listenseiten gelesen werden, je zwölf Beschlüsse. Standard ist `10`, also die 120 jüngsten; `0` liest alle Seiten. Die Ansicht zeigt davon höchstens 500, weil die Schnittstelle ohne Angabe von `limit` nicht mehr liefert (`StadtratsbeschlussController::GRENZE`).

Eine Grenze für einen einzelnen Lauf steht vor dem Befehl. Sie schneidet Fälle weg, die der Lauf prüft; mit einer Grenze für die Sitzungen fehlt etwa die Sitzung, an der F115 das Protokoll prüft.

```bash
PARLWIN_SYNC_LIMIT_SITZUNGEN=30 ./tests/e2e/run-compose-e2e.sh
```

In Nextcloud 33 hat `OCP\AppFramework\Db\Entity` kein eingebautes `jsonSerialize()`. Die Entities der App implementieren `jsonSerialize()` darum selbst, damit die Endpunkte (`/geschaefte`, `/sitzungen`, `/mitglieder`, `/kommissionen`, `/fraktionen`) JSON liefern.

Wie ein Vorstoss seinen Weg nimmt, beschreibt `parlwin/docs/vorstoss-modell.md` im Einzelnen.

### Dokumentationsregel

- Jede fachliche Änderung (Einlesen, Parser, Aufbau der Datenbank, Rollen, Rechte, Abläufe, Synchronisation, Testaufbau) wird im selben Commit im README beschrieben oder dort nachgeführt.
- Änderungen am Weg eines Vorstosses zusätzlich in `parlwin/docs/vorstoss-modell.md` nachführen.

### Geplante Funktionen

- **Abstimmung zu Vorlagen und Vorstössen.** Jedes Fraktionsmitglied kann zu jeder Vorlage (Geschäft) und jedem Vorstoss angeben, ob es **dafür, dagegen oder neutral** ist, und die Haltung begründen. Wo die Fraktion einig ist, entfällt die Besprechung in der Fraktionssitzung, und kurzfristige Entscheide fallen ohne Sitzung.

## Interna

### Datensynchronisation

- Ein Hintergrundauftrag lädt nach Zeitplan alle nötigen Daten von der Parlamentswebseite herunter und speichert sie in der Nextcloud-Datenbank.
- Es werden **keine Einträge gelöscht**. Elemente, die auf der Webseite verschwinden, werden als `gelöscht` markiert (Spalte `geloescht = true`), bleiben aber in der Datenbank erhalten.
- Die Daten stehen als JSON im HTML-Attribut `data-entities="…"` der jeweiligen Seiten und werden von dort ausgelesen.
- Für Geschäfte wird der Link aus dem Titel (`/_rte/information/{id}`) verfolgt, damit zusätzliche Detailfelder (`<dt>/<dd>`) strukturiert eingelesen werden.
- Wichtige Schreibvorgänge werden als Ereignis veröffentlicht; offene Fenster aktualisieren sich über die WebSocket-Verbindung von selbst.
- Der Arbeitsprozess hat keine Zeitgrenze (`set_time_limit(0)`).
- Lebt der Arbeitsprozess nicht mehr, steht der Lauf sofort auf `abgebrochen` und bleibt nicht auf dem letzten Prozentstand stehen.
- Ein beendeter Lauf behält seine Abschluss-, Fehler- oder Abbruchmeldung, während sein Arbeitsprozess aufräumt. Auch eine später eintreffende Antwort auf den Abbruch erhält die Meldung des beendeten Laufs.
- Fortsetzen über mehrere Läufe: Nach `abgebrochen` oder `fehler` macht jeder Bereich (`mitglieder`, `fraktionen`, `kommissionen`, `geschaefte`, `sitzungen`, `stadtratsbeschluesse`) dort weiter, wo er stehen geblieben ist. Ein Abbruch während des Starts erhält die gespeicherten Fortsetzungspunkte. Bei den Stadtratsbeschlüssen wird die Quelle vollständig gelesen; geschrieben werden die Beschlüsse nach dem gespeicherten Punkt. Nach einem Schreibfehler bleibt der letzte durchgehend gespeicherte Punkt stehen; beim Fortsetzen werden der Fehler und die danach bereits gespeicherten Beschlüsse erneut verarbeitet, ohne doppelte Einträge anzulegen. Fehlt dieser Punkt inzwischen in der Quelle, werden alle gelesenen Beschlüsse geschrieben. Überlappende Listenseiten werden vor dem Laden der Details nach der Kennung zusammengeführt.
- Bereits verarbeitete Datensätze bleiben gespeichert, denn geschrieben wird Element für Element.
- Geschäfte, die lokal als `erledigt` oder `abgeschlossen` markiert sind, überschreibt die Synchronisation nicht; abgeschlossene Geschäfte gelten als endgültig.
- Eine einzige Sperre: Systemweit läuft immer nur **eine** Synchronisation, gleich ob von Hand oder nach Zeitplan gestartet.
- Startet ein zweiter Benutzer während einer laufenden Synchronisation, hängt sich sein Aufruf an den bestehenden Lauf an.
- Auch nach einem Seitenwechsel erscheint eine laufende Synchronisation sofort wieder. Die Aktualisierung kommt als Ereignis über die WebSocket-Verbindung (`sync.progress`); fällt diese Verbindung aus, fragt die Seite regelmässig über HTTP nach.
- In der Verwaltung lässt sich eine laufende Synchronisation über «Synchronisierung abbrechen» anhalten. Der Arbeitsprozess beendet sich geordnet; reagiert er nicht, wird er nach kurzer Frist hart beendet (TERM/KILL), danach steht der Status auf `abgebrochen` und die Sperre ist wieder frei. Auch nach einem Signal steht der Lauf genau einmal als abgebrochen im Protokoll, mit dem ursprünglichen Auslöser. Wiederholtes Abbrechen und ein verspäteter Abschluss erzeugen keinen weiteren Eintrag. Ein inzwischen abgeschlossener oder fehlgeschlagener Lauf behält sein Ergebnis; ein nachfolgender Worker wird über seine eigene Laufkennung und Prozessnummer unterschieden. Das gilt auch gleich nach dem Start: Zwischen dem Start des Arbeitsprozesses und dem Greifen seiner Sperre liegen ein bis zwei Sekunden. Das Abbruch-Signal (die Datei neben der Sperrdatei) trägt seinen Zeitpunkt, der startende Lauf nimmt an, was nach seinem Start kam, und räumt nur weg, was von einem früheren Lauf übrig blieb. Ein wartender Auftrag lässt sich bereits vor dem Prozessstart abbrechen. Ein verspäteter Worker startet nach dem Abbruch keinen neuen Lauf. Ein Fehler bei der Starterfassung erhält den bereits gespeicherten oder protokollierten Endstand desselben Laufs.
- Die Verwaltung zeigt einen Gesamtfortschritt von 0 bis 100% über alle laufenden Bereiche (`100% = alle Bereiche vollständig synchronisiert`).

Synchronisation über die Schnittstelle starten:
- `POST /apps/parlwin/sync` startet den Lauf im Hintergrund (`202 Accepted`).
- `POST /apps/parlwin/sync/cancel` fordert den Abbruch der laufenden Synchronisation an. Wenn der Lauf sofort beendet werden konnte, kommt die Antwort direkt mit `abgebrochen=true`; sonst bleibt `abbruch_angefragt=true` (`202 Accepted`).
- Wenn bereits ein Lauf aktiv ist, liefert die Schnittstelle `bereits_laufend=true`; der Aufrufer hängt sich an den bestehenden Lauf an.
- Die Arbeit läuft im selben PHP-FPM-Container ohne Shell-Aufruf (kein `bash`/`sh` erforderlich).
- Fortschritt und Abschluss werden über `GET /apps/parlwin/sync/status` geliefert.
- `sync/status` zeigt laufende Synchronisationen unabhängig davon, wer sie gestartet hat (`admin-ui`, `background-job`, `occ`).
- Die Hauptlisten (`Geschäfte`, `Sitzungen`, `Mitglieder`, `Kommissionen`, `Fraktionen`) werden vorab parallel geladen.
- Der Fortschritt für `Geschäfte` hat zwei Phasen:
  - Phase 1: die Detailseiten der Parlamentswebseite laden
  - Phase 2: in `pw_geschaefte` und `pw_geschaeft_ereignisse` schreiben
  - Der Zähler zeigt schon beim Herunterladen laufende Werte.
  - Werden die Seiten ohne `curl_multi` nacheinander geladen, zählt der Zähler je geladenem Geschäft weiter.

#### Budgetimporte

Der Hintergrundauftrag liest das neueste verfügbare Budgetjahr bis einschliesslich 1. Dezember des Vorjahres ein. Der Tag endet in der App-Einstellung `budget_zeitzone`, standardmässig `Europe/Zurich`. Vergangene fehlende Jahre bleiben dem manuellen Import vorbehalten. Die Synchronisation der Geschäfte prüft für alle vorhandenen Budgetjahre, ob eine Quelle Novemberbrief-Korrekturen enthält, und übernimmt sie automatisch. Ein Fehler eines Jahres lässt die übrigen Jahre weiterlaufen. Die Budgetansicht liest den gespeicherten Stand ohne weiteren Abruf; «Novemberbrief einlesen» erscheint frühestens 48 Stunden nach dem ersten bestätigten Fund, solange die Korrekturen noch fehlen. Diese Frist gilt für die manuelle Schaltfläche; der automatische Import übernimmt Korrekturen unmittelbar. Neu-Einlesen und Novemberbrief-Import desselben Jahres sind gegeneinander gesperrt. Die Novemberbrief-Korrekturen und ihre Markierung werden gemeinsam gespeichert, sodass eine fehlgeschlagene Änderung vollständig zurückgerollt wird. Nach erfolgreichem Import berechnet die App ihre Automatik neu und schreibt einen Eintrag je Jahr ins Protokoll. Scheitert dieser Abschluss, holt der nächste Lauf ihn nach und erhält die bereits korrigierten Budgetzahlen. Das gilt auch im geplanten Hintergrundauftrag und beim erstmaligen Einlesen eines Budgetjahres ohne Novemberbrief. Hintergrundauftrag und Synchronisation können denselben offenen Abschluss übernehmen; ein reiner Budgetentwurf wird ohne Novemberbrief-Zusatz protokolliert. Quellenprüfung, Importentscheidung und Abschluss halten dieselbe Jahressperre, sodass ein zweiter Import und ein Neu-Einlesen nicht dazwischen schreiben. Nach erfolgreichem Abschluss wird er nicht nochmals ausgeführt. Ein bereits gespeicherter offener Abschluss verwendet nur die vorhandenen Budgetdaten und benötigt keinen neuen Quellenabruf. Neuberechnung, Erfolgseintrag und Abschlusskennzeichen werden gemeinsam in einer Transaktion bestätigt. Bei einem Fehler bleiben keine Teiländerungen dieses Abschlusses zurück; auch der Konfigurationscache erhält den vorherigen offenen Stand. Die Echtzeitmeldung folgt erst nach dem Commit.

### Datenquellen

| Datenquelle          | URL                                                  |
|----------------------|------------------------------------------------------|
| Geschäfte            | https://parlament.winterthur.ch/politbusiness        |
| Sitzungen            | https://parlament.winterthur.ch/sitzung              |
| Mitglieder           | https://parlament.winterthur.ch/stadtparlament/27428 |
| Kommissionen         | https://parlament.winterthur.ch/kommissionen         |
| Fraktionen           | https://parlament.winterthur.ch/fraktionen           |
| Parteien             | https://parlament.winterthur.ch/fraktionen           |
| Stadtratsbeschlüsse  | https://stadt.winterthur.ch/stadtratsbeschluesse     |

### Datenstrukturen

#### Geschäfte

Geschäftsdetails und die Traktanden einer Sitzung laden die amtlichen Dokumente ohne ihren Text. Der Server liest die Geschäfte aller Traktanden zusammen; beim Aufklappen lädt der Browser das gespeicherte Original-PDF. Der gelesene Text bleibt für die Suche verfügbar.

Die vorhandenen Kartenlisten verwenden Masonry auf ihren bisherigen HTML-Elementen. Spaltenbreite und Abstände folgen den zentralen CSS-Werten. Nachfolgende Karten nutzen den Platz unter kürzeren Karten. Aufklappen, Suche und Breitenwechsel erhalten DOM-Reihenfolge und Bedienung. Ohne messbare Breite oder die benötigten Browser-Schnittstellen bleibt das CSS-Raster wirksam. Vor dem Druck endet Masonry; danach kehrt die Bildschirmdarstellung zurück.

Die Ansicht «Geschäfte» erzeugt am Bildschirm jeweils die Tabelle oder die Karten, sobald ihre Breite und die Fensterabfrage verfügbar sind. Karten gelten bei höchstens 60em Containerbreite oder höchstens 60rem Fensterbreite, entsprechend den bestehenden CSS-Regeln. Im Druck erscheint je verfügbarer Containerbreite die Tabelle oder die Karten. Die Karten stehen auf dem Papier untereinander; die Titelzellen der Tabelle behalten ihre gemeinsame Zeilenkante. Die Auswahlwerte für Zuständigkeiten und Beschlüsse bleiben je Geschäft gespeichert, bis sich deren Daten ändern; eine Änderung eines anderen Geschäfts berechnet sie nicht erneut.

Eingelesene Felder aus der Parlamentswebseite, nur lesbar:
- `id` / `extern_id`: numerische ID aus `/_rte/information/{id}`, die technische Kennung
- `titel`: Bezeichnung des Geschäfts
- `nummer`: Geschäftsnummer
- `typ`: Art des Geschäfts
- `status`: aktueller Stand
- `datum`: Eingangsdatum
- `url`: Link auf die Webseite
- `quelle_hash`: Hash der zuletzt eingelesenen öffentlichen Fassung
- `quelle_aktualisiert_am`: Zeitpunkt der letzten inhaltlichen Änderung an der Quelle

Das rohe JSON der Quelle wird nicht als Ganzes gespeichert (`roh_daten`). Der Import übernimmt nur fachlich relevante, normalisierte Felder.

#### Entwürfe ohne Geschäftsnummer

Nicht oder noch nicht nummerierte Vorstösse stehen in `pw_vorstoss_entwuerfe`:
- `extern_id`: sofern vorhanden, etwa aus `/_rte/information/{id}`
- `titel`, `titel_normalisiert`, `typ`, `eingangsdatum`, `url`
- `status`: etwa `eingereicht_ohne_nummer`, `gematcht`
- `geschaeft_id`: Verknüpfung auf das offizielle Geschäft nach Einreichung oder Nummerierung
- `match_art`: `extern_id` oder `titel`

#### Verfahrensereignisse pro Geschäft

Detailseiten werden über den Link im Titel geladen (`/_rte/information/{id}`) und als Ereignisse gespeichert:
- Tabelle `pw_geschaeft_ereignisse`
- Beispiele: Datum und Art des Beschlusses, Abstimmungsresultat, Fristen, Vorberatung, Erheblicherklärung, Abschreibung

#### Fraktionsinterne Arbeitsdaten pro Geschäft

Die beschreibbaren Felder der Fraktion liegen in eigenen Tabellen, getrennt von den eingelesenen Feldern:

- `pw_geschaeft_zustaendigkeiten`
  - mehrere zuständige Mitglieder je Geschäft
  - Markierung des Hauptzuständigen
- `pw_geschaeft_aktionen`
  - Zeitleiste aller Aktionen der Fraktion mit Autor und Zeitstempel
  - Unter anderem die Typen `notiz`, `beschluss`, `votum` und `zuweisung`
  - Beschlüsse tragen `entscheid_gueltig`; Listen zeigen standardmässig den letzten gültigen Beschluss
- Pro Geschäft berechnet die App einen abgeleiteten `fraktionsstatus`:
  - `offen` (noch kein gültiger Fraktionsbeschluss)
  - `neu_zu_entscheiden` (die Quelle hat sich nach dem letzten Beschluss inhaltlich geändert)
  - `entschieden` (keine Änderung an der Quelle seit dem letzten Beschluss)
- Daraus folgt `entscheidungsbedarf` (bool) für die Listen der Fraktionssitzung

#### Votum mit Formatierung

Das «Votum im Rat» wird in einem Editor erfasst, der das Ergebnis gleich so zeigt, wie es aussieht (`PwWysiwyg.vue`, auf TipTap und ProseMirror aufgebaut). TipTap nutzt auch Nextcloud Text; es liefert sauberes, semantisches HTML, ohne den Umweg über ein Office-Format. Verfügbar sind: fett, kursiv, unterstrichen, durchgestrichen, Überschriften H2 und H3, Aufzählungen und nummerierte Listen, Blockzitat, Verweise mit automatischer Erkennung, Rückgängig und Wiederholen sowie «Formatierung entfernen». Die Werkzeugleiste zeichnet ihre Symbole direkt als SVG (Material Design Icons, Apache 2.0), sodass weder Schriftarten für Symbole noch zusätzliche Aufrufe an den Webserver nötig sind.

#### Votum als PDF herunterladen

Über den PDF-Knopf in der Werkzeugleiste (er erscheint, sobald Inhalt vorhanden ist) öffnet sich `/apps/parlwin/geschaefte/{id}/votum/pdf` in einem neuen Tab. Diese Route gibt das aktuelle Votum als HTML für den Druck auf A4 aus (Helvetica 11pt, Kopf- und Fusszeile mit Linien, eine Tabelle mit den Angaben zum Geschäft und dem letzten gültigen Beschluss) und ruft `window.print()` von selbst auf; im Druckdialog bieten die Browser «Als PDF speichern» an. Dieser Weg spart eine zusätzliche PHP-Bibliothek für PDF samt ihrer Abhängigkeit in Composer.

Das Skript der Druckseite muss ein `nonce="<?php p($votumNonce); ?>"` tragen (gleiche Herleitung wie in `main.php`/`admin.php`). Die Content-Security-Policy von Nextcloud blockiert Inline-Skripte ohne Nonce ersatzlos und ohne sichtbaren Fehler: Ohne Nonce öffnet sich weder der Druck-Dialog automatisch, noch reagiert der Knopf «Als PDF speichern / drucken». Aus demselben Grund bindet das Skript mit der Nonce den Klick an den Knopf; ein Inline-`onclick` würde blockiert. Der Dialog wird zusätzlich über ein Zeitlimit ausgelöst, damit er auch dann erscheint, wenn `document.fonts.ready` nicht auslöst (nicht ladbare Schrift).

Der Wortlaut wird als HTML ausgegeben, damit die Formatierung im Ausdruck erhalten bleibt. Dafür ist `Service\HtmlSanitizer` zuständig: Er parst den Text und behält ausschliesslich die dort aufgezählten Elemente und Attribute; Verweise dürfen nur `http`, `https`, `mailto` oder `tel` als Schema tragen. Eine Negativliste («entferne `script`, entferne `on…`-Attribute») lässt sich umgehen: `<img/onerror=…>` umgeht die Prüfung auf ein Leerzeichen vor dem Attribut, und `href="javascript:…"` kommt darin gar nicht vor. Der Text stammt aus dem Editor, wird aber über die Schnittstelle gespeichert und ist damit frei wählbar; nur die Positivliste begrenzt ihn verlässlich. Zwei Tests prüfen das: `parlwin/tests/Templates/VotumPdfSicherheitTest.php` rendert die ausgelieferte Vorlage, und der e2e-Lauf prüft die Ausgabe des realen Endpunkts.

#### Automatische Zuständigkeit über Kommissionsmitgliedschaft

Ist ein Geschäft in einer Kommission hängig (das letzte Verfahrensereignis nennt die Kommission als Organ) und ist ihm niemand der eigenen Fraktion zugewiesen, weist die Synchronisation, sobald Mitglieder und Geschäfte eingelesen sind, automatisch alle Mitglieder dieser Kommission zu, die zur eigenen Fraktion gehören. Das erste gefundene Mitglied wird Hauptzuständiger; jede Zuweisung steht als gewöhnliche Aktion (Typ `zuweisung`) in der Aktionszeitleiste des Geschäfts. Bestehende Zuständigkeiten überschreibt sie nie.

#### Fraktionssitzungsmodus

- Notizen schreiben immer alle.
- Beschlüsse schreiben im Modus `Fraktionssitzung` nur der Protokollführer oder seine aktive Stellvertretung.
- Der Fraktionspräsident und seine aktive Stellvertretung schalten den Modus um und setzen den Protokollführer.
- Eine befristete Stellvertretung des Protokollführers setzen der Protokollführer oder das Präsidium.
- Bei aktivem Modus wählt die Geschäftsübersicht im Filter «Beschluss» beim Öffnen «Offen (noch kein Beschluss)» und «Neu zu entscheiden».

Zusätzliche Rollenverwaltung:
- Tabelle `pw_fraktionsrollen` für zeitlich gültige Rollen und Stellvertretungen
- Rollen:
  - `kommissionsmitglied`
  - `fraktionspraesident`
  - `fraktionspraesident_stellvertretung`
  - `protokollfuehrer`
  - `protokollfuehrer_stellvertretung`

#### Sitzungen

Zwei Typen von Sitzungen werden in `pw_sitzungen` gespeichert:

Eine Parlamentssitzung kommt von der Webseite:

- `extern_id` ist gesetzt (ID der Parlamentswebseite)
- Felder: `extern_id`, `titel`, `datum`, `zeit_von`, `zeit_bis`, `ort`, `url`
- Für jede Sitzung wird automatisch ein **Kalendereintrag** im Fraktions-Kalender (`Fraktion <Name>`) erstellt

Eine interne Fraktionssitzung legt die Fraktion selbst an:

- `extern_id` ist NULL, `typ_id` verweist auf einen `pw_sitzungstypen`-Eintrag
- Felder: `titel`, `datum`, `zeit_von`, `zeit_bis`, `ort`, `bemerkungen` (Zweck)
- Traktanden in `pw_traktanden` (ohne Parlamentsgeschäfts-Verknüpfung)
- Optionaler Kalender-Eintrag: DESCRIPTION = Zweck + Traktanden-Liste
- Die Synchronisation mit dem Parlament löscht interne Sitzungen nie, denn sie berücksichtigt nur Zeilen mit `extern_id IS NOT NULL`

#### Traktanden

Felder aus der Parlamentswebseite:
- `sitzung_id`, `nummer`, `titel`, `beschreibung`, `url`
- `geschaeft_id` (Verknüpfung auf `pw_geschaefte`, falls vorhanden)

Fraktionsinterne Felder:
- `bemerkungen`: Kurznotiz zum Traktandum, etwa «Dringlichkeit klären»
- `notizen`: bestehendes JSON-Feld mit Zeitstempel, Autor und Freitext; die aktuelle Notizoberfläche verwendet zusätzlich den gemeinsamen `NotizService` mit den Objekttypen `traktandum` und, bei einem zugeordneten Geschäft, `geschaeft`

#### Mitglieder

- Name, Vorname, Partei, Fraktion, E-Mail, Adresse des Fotos, Kennzeichen «aktiv»
- `nextcloud_uid`: Verknüpfung auf den lokalen Nextcloud-Benutzer

#### Kommissionen und Fraktionen

- Name, Beschreibung, Mitgliederliste (extern_id)

### Datenbankmodell

Die folgende Übersicht zeigt die wichtigsten Tabellen und Felder. Die Entitäten unter `parlwin/lib/Db` und die Migrationen unter `parlwin/lib/Migration` enthalten das vollständige Schema.

```text
pw_geschaefte               pw_geschaeft_ereignisse
────────────────────────    ───────────────────────
id (=_rte information id)   id
extern_id                   geschaeft_id -> pw_geschaefte
titel                       reihenfolge
nummer                      typ
typ                         organ
status                      label
datum                       wert
url                         datum
geloescht                   erstellt_am
quelle_hash                 aktualisiert_am
quelle_aktualisiert_am

pw_geschaeft_zustaendigkeiten    pw_geschaeft_aktionen
─────────────────────────────    ─────────────────────
id                               id
geschaeft_id -> pw_geschaefte    geschaeft_id -> pw_geschaefte
person_key                       objekt_typ, objekt_schluessel
mitglied_extern_id               aktion_typ, aktion_code
person_name                      titel, text
ist_haupt                        autor_uid, autor_name
aktiv                            entscheid_gueltig
erstellt_am                      geloescht
aktualisiert_am                  erstellt_am

pw_mitglieder               pw_fraktionen        pw_kommissionen
──────────────────────────  ──────────────────   ───────────────
id                          id                   id
extern_id                   extern_id            extern_id
name, vorname               name                 name
partei                      aktiv                beschreibung
fraktion                    erstellt_am          aktiv
email, foto_url             aktualisiert_am      erstellt_am
aktiv, geloescht                                 aktualisiert_am
nextcloud_uid

pw_sitzungen                pw_traktanden
──────────────────────────  ──────────────────────────
id                          id
extern_id                   sitzung_id -> pw_sitzungen
titel                       geschaeft_id -> pw_geschaefte
datum                       nummer
zeit_von, zeit_bis          titel
ort, url                    beschreibung, url
typ_id                      bemerkungen
verknuepfung_id              notizen (JSON)
teilnehmer (JSON)
protokoll_url, protokoll_titel
geloescht                   geloescht
erstellt_am                 erstellt_am
aktualisiert_am             aktualisiert_am

pw_vorstoss_entwuerfe               pw_fraktionsrollen
───────────────────────────────     ─────────────────────────
id                                  id
extern_id                           uid
titel, titel_normalisiert           name
typ                                 rolle_code
eingangsdatum, url                  gueltig_von, gueltig_bis
status                              gesetzt_von_uid
geschaeft_id -> pw_geschaefte       aktiv
match_art                           erstellt_am
erstellt_am                         aktualisiert_am
aktualisiert_am

pw_sitzungstypen                     pw_sitzungstyp_teilnehmer
────────────────────────────         ─────────────────────────
id                                   id
name                                 typ_id -> pw_sitzungstypen
zweck                                art (eigeneFraktion|mitglied|ncUser|…)
kalender_anlegen                     referenz_id
einladung_versenden                  referenz_name
standard_ort                         erstellt_am
standard_zeit_von
standard_zeit_bis
geloescht
erstellt_am
aktualisiert_am

pw_sitzungstyp_traktanden
─────────────────────────
id
typ_id -> pw_sitzungstypen
position
titel
beschreibung

pw_sitzung_geschaeft                 pw_vorstoesse
─────────────────────────────        ─────────────────────────
id                                   id
sitzung_id -> pw_sitzungen           titel, art
geschaeft_id -> pw_geschaefte        herkunft (eigene|fremde)
automatisch (0|1)                    status (neu|entwurf|bereit|
                                       eingereicht|erledigt|pausiert)
                                     beschluss, zustaendigkeit
                                     inhalt, dokument
                                     geloescht
                                     erstellt_am, aktualisiert_am

pw_fragestunden                      pw_fragestunde_fragen
─────────────────────────────        ──────────────────────────────────
id                                   id
datum                                fragestunde_id -> pw_fragestunden
titel                                urheber_key, urheber_name
frist (Donnerstag davor)             frage (höchstens 1'000 Zeichen)
geschaeft_id -> pw_geschaefte        kommentar
erstellt_am                          einreicher_key, einreicher_name
aktualisiert_am                      status (neu|besprochen|
                                       eingereicht|zurueckgezogen)
                                     geloescht
                                     erstellt_am, aktualisiert_am

pw_stadtratsbeschluesse
─────────────────────────────
id
nummer (2026/1279)
extern_id (20261279, eindeutig)
titel
datum (beschlossen)
departement
sitzung
publiziert_am
url
dokumente (JSON: titel, url)
erstellt_am, aktualisiert_am
```

Zusätzliche Spalten für die Sitzungs-Verknüpfung:

- `pw_sitzungen.verknuepfung_id`: Gruppen-ID verknüpfter Sitzungen.
- `pw_sitzungstypen.verknuepfen`: beim Anlegen die Verknüpfung anbieten.
- `pw_sitzungstypen.kommissionen`: JSON-Liste der IDs der «beratenen» Kommissionen, deren hängige Geschäfte die App automatisch über `pw_sitzung_geschaeft` verknüpft.

`pw_stadtratsbeschluesse` hält die Beschlüsse des Stadtrats, wie sie auf der Webseite der Stadt stehen. Die Synchronisation schreibt nur die Felder der Quelle; die Notizen der Fraktion liegen im geteilten Speicher der Notizen wie am Geschäft und am Vorstoss und bleiben bei jedem Lauf erhalten.

`pw_vorstoesse` hält die Vorstösse, die die Fraktion selbst pflegt (Tab «Vorstösse»). `pw_vorstoss_entwuerfe` hält die aus der Quelle des Parlaments eingelesenen, noch nicht nummerierten Vorstösse.

### Gemeinsam arbeiten in Echtzeit (WebSocket)

- Ereignisse, die der Server bei Änderungen sendet:
  - `geschaefte.updated`, `geschaefte.action`
  - `sitzungen.created`, `sitzungen.updated`, `sitzungstypen.updated`, `traktanden.updated`
  - `fraktionssitzung.updated`, `fraktion.roles.updated`
  - `fragestunde.updated`, `vorstoesse.updated`, `budget.updated`
  - `settings.updated`, `settings.members.provisioned`
  - `stadtratsbeschluesse.updated`
  - `sync.progress`, `sync.cancel.requested`, `sync.cancelled`, `sync.failed`
  - `sync.completed`
- Die Oberfläche verbindet sich immer mit dem Dienst `parlwin-realtime`, über den Pfad `/ws/parlwin/` am Port von Nextcloud (`ws(s)://<host>[<WEBROOT>]/ws/parlwin/`).
- Jeder Verbindungsaufbau wird gegen die laufende Nextcloud-Anmeldung und die App-Freigabe des Benutzers geprüft (Sitzungs-Cookie, App-Passwort oder HTTP-Basisauthentifizierung).
- Offene Fenster hören auf diese Ereignisse und laden nur die geänderten Einträge nach, etwa ein einzelnes Geschäft oder die Notizen eines Traktandums; `sync.completed`, `sync.cancelled` und `sync.failed` nennen in `geschaeftIds` die Geschäfte, die die Synchronisation bis zu ihrem Ende geändert hat; bei `null` lädt die Oberfläche die ganze Liste. Eigene Ereignisse lösen keine weitere Nachladung aus; die Ansicht übernimmt ihre gespeicherte Antwort oder lädt das betroffene Geschäft selbst nach. Beim Verknüpfen wird auch das Geschäft mit der übernommenen Priorität ausdrücklich nachgeladen. Eine Änderung des Fraktionssitzungsmodus lädt die ganze Geschäftsliste. Das offene Geschäft holt seine Aktionen auch nach einer abgebrochenen oder fehlgeschlagenen Synchronisation und erhält aktuelle Eingaben. Die Kommissionsansicht bündelt Abschlussereignisse und übernimmt nur die jüngste Antwort. Die geteilte Geschäftsliste vereinigt überlappende Seiten nach ID und zeigt ein Geschäft einmal mit seinen zuletzt gelieferten Angaben. Ein endgültiger Ladefehler bleibt in «Geschäfte», «Kommissionen» und «Sitzungen» sichtbar; «Erneut versuchen» lädt bewusst neu und erhält bis zum Erfolg einen vorhandenen Bestand. Nach endgültig gescheiterter Erstladung kann auch ein relevantes fremdes Ereignis den vollständigen Versuch auslösen. Ein offener Verknüpfen-Dialog übernimmt neue und entfernte Geschäfte und erhält seinen Suchtext.

### Datenstruktur und Geschäftsablauf

#### Struktur der eingelesenen Seiten

- Die Listen (`/politbusiness`, `/sitzung`, `/stadtparlament/27428`, `/kommissionen`, `/fraktionen`) liefern ihre Daten über `data-entities="..."`.
- Bei `/fraktionen` kommt der Status «aktiv» aus den Feldern `datumVon` und `datumBis`:
  - `aktiv = true`, wenn `datumBis` leer ist oder in der Zukunft liegt und `datumVon` nicht in der Zukunft liegt.
  - `aktiv = false`, wenn `datumBis` in der Vergangenheit liegt.
  - Die Statusauswahl der Quelle (`Aktiv`/`Inaktiv`) folgt derselben Regel.
- Bei `/stadtparlament/27428` (Mitglieder) folgt `aktiv` aus mehreren Angaben der Quelle:
  - zuerst aus `_funktionAktiv` und `_funktionInaktiv`, falls gesetzt
  - sonst aus `_mandatPersonDatumVon` und `_mandatPersonDatumBis`, mit derselben Regel wie bei den Fraktionen
  - Der Wert steht in `pw_mitglieder.aktiv`.
- Bei Geschäften enthält `title` in der Regel einen HTML-Link auf `/_rte/information/{id}`.
- Dieser Link ist die technische Kennung (`extern_id`, `id` in der Datenbank).
- `_nummer` oder `number` ist die fachliche Geschäftsnummer und bleibt ein eigenes Feld.
- Die Detailseiten der Geschäfte liefern weitere Angaben zum Verfahren als `<dt>/<dd>`, die in `pw_geschaeft_ereignisse` abgelegt werden.

#### Kennung und Nummer

Ausgewertet wurde die Liste der Geschäfte, wie die Webseite sie am 2026-05-12 lieferte, mit 1230 Einträgen. Jede Kennung `/_rte/information/{id}` gehörte zu genau einer Geschäftsnummer, und jede Geschäftsnummer zu genau einer Kennung.

Die beiden bleiben trotzdem getrennte Felder (`id`/`extern_id` und `nummer`), damit die App eine Abweichung von dieser Regel behandeln kann.

#### Modellierung der Vorstoss-Phasen

- Nummerierte Geschäfte laufen in `pw_geschaefte`.
- Nicht nummerierte oder noch nicht eingereichte Vorstösse laufen in `pw_vorstoss_entwuerfe`.
- Bekommt ein Vorstoss später seine Nummer, wird er zuerst über `extern_id` zugeordnet, sonst über `titel_normalisiert` und `typ`.

#### Modellierung der Fraktionsarbeit

- Die eingelesenen Felder sind nur lesbar und kommen ausschliesslich aus der Synchronisation.
- Die Fraktion arbeitet in `pw_geschaeft_zustaendigkeiten` (mehrere Zuständige und ein Hauptzuständiger) und `pw_geschaeft_aktionen` (die Zeitleiste: Notizen, Beschlüsse, Voten, Änderungen der Zuweisung).
- Jede Aktion trägt Autor und Zeitstempel.
- Zeitstempel werden intern in UTC verarbeitet und in der lokalen Zeitzone des Browsers angezeigt. Die Sommer- oder Winterzeit richtet sich nach dem Datum des Eintrags. Das gilt auch für die Verwaltung, das Erfassungsdatum eines Vorstosses und die Druckansichten von Votum und Budgetanträgen. Die Druckansichten setzen die lokale Anzeige vor dem automatischen und dem manuellen Druck. Sitzungstage, Fristen und andere reine Datumswerte bleiben unverändert.
- Verzögerte Antworten im Geschäftsdetail bleiben an das angefragte Geschäft gebunden. Beschluss- und Votumeingaben bleiben während des Nachladens erhalten. Schreibaufträge behalten ihr ursprüngliches Ziel auch beim direkten Wechsel auf ein anderes Geschäft; die Liste erhält weiterhin die gespeicherte ursprüngliche ID.
- Die Standardansicht zeigt den letzten gültigen Beschluss; das Detail zeigt alle Aktionen.
- Der Fraktionsstatus folgt aus zwei Zeitpunkten:
  - letzter gültiger Fraktionsbeschluss (`pw_geschaeft_aktionen.erstellt_am`)
  - letzte inhaltliche Änderung an der Quelle (`pw_geschaefte.quelle_aktualisiert_am`)
- Ist die Quelle neuer als der letzte Beschluss, gilt das Geschäft als `neu_zu_entscheiden` und hat `entscheidungsbedarf = true`.
- Wer im Fraktionssitzungsmodus was darf, steht unter «Fraktionssitzungsmodus» im Abschnitt «Datenstrukturen».

#### Rollenmodell in der Fraktion

- `kommissionsmitglied`:
  - Wird als eigene Rolle geführt (optional befristet), damit Kommissionsarbeit unabhängig von Geschäfts-Zuständigkeiten auswertbar bleibt.
- `fraktionspraesident`:
  - Primäre Leitungsrolle.
  - Darf befristete Präsidiums-Stellvertretungen setzen.
- `fraktionspraesident_stellvertretung`:
  - Zeitlich befristete Delegation durch Präsidium.
  - Während Gültigkeit können Präsident und Stellvertretung parallel handeln.
- `protokollfuehrer`:
  - Primäre Rolle für Beschlussprotokollierung im Fraktionssitzungsmodus.
  - Darf befristete Protokoll-Stellvertretung setzen.
- `protokollfuehrer_stellvertretung`:
  - Zeitlich befristete Delegation durch Protokollführung oder Präsidium.
  - Während Gültigkeit können Protokollführer und Stellvertretung parallel handeln.

#### Rechtlicher Rahmen (Überblick)

- Kanton Zürich, Gemeindegesetz (GG), insbesondere §§ 34–35.
- Stadt Winterthur, Organisationsverordnung Stadtparlament (OV Parl), insbesondere Art. 77 ff.

#### Geschäftsgang nach Vorstossart

- **Motion:** Einreichung, Überweisung oder Ablehnung, Bericht und Antrag, Erheblicherklärung oder Abschreibung.
- **Postulat:** Einreichung, Überweisung oder Ablehnung, Bericht, Kenntnisnahme, wenn nötig Nachbericht.
- **Interpellation und schriftliche Anfrage:** Einreichung, Beantwortung, Kenntnisnahme.
- Die Webseite zeigt die Abläufe teils in mehreren Schritten innerhalb eines Geschäfts; deshalb führt die App den Ablauf als Folge von Ereignissen und nicht als ein einzelnes Statusfeld.

#### Geschäftsarten je Kategorie

Die Geschäftsarten der Quelle gehören zu diesen Kategorien; eine unbekannte Art gilt als `default`:

- `motion`: `Motion`, `Dringliche Motion`, `Budget-Motion`
- `postulat`: `Postulat`, `Dringliches Postulat`, `Budget-Postulat`
- `interpellation`: `Interpellation`, `Dringliche Interpellation`, `Fragestunde`
- `schriftliche_anfrage`: `Schriftliche Anfrage`
- `bericht`: `Bericht`, `Jahresrechnung`, `Kreditabrechnung`
- `initiative`: `Volksinitiative`, `Einzelinitiative`, `Parlamentarische Initiative`
- `vorlage`: `Kreditantrag`, `Budget`, `Beschlussantrag`, `Parlamentseigene Vorlage`, `Verordnung / Rechtserlass`, `Vertrag / Vereinbarung`, `Rechtsmittel`, `Referendum`, `übrige Geschäfte`
- `wahlen`: `Wahlen`

Die Zuordnung steht an einer Stelle, in `parlwin/lib/Service/GeschaeftWorkflow.php`, und `parlwin/tests/Service/GeschaeftWorkflowTest.php` prüft sie mit den Kategorien, die in der Quelle vorkommen.

## Lizenz

MIT

