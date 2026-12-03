# Amtliche Testdokumente

Die gespeicherten PDF-Dokumente des Parlaments dienen als Testdaten für das Lesen und Gliedern ihres Inhalts. Die Tests laufen ohne Netz und prüfen die Umwandlung von Titeln, Überschriften, Absätzen und Listen in Markdown.

## Herkunft

| Datei | Quellpfad | Heruntergeladen |
| --- | --- | --- |
| `vorstoss-2026-15.pdf` | `/_doc/6821653` | 2026-09-23 |
| `medienmitteilung-budget-2027.pdf` | `/_doc/7242631` | 2026-09-23 |

Die Quellpfade gehören zu `https://parlament.winterthur.ch`. Die Datumsangaben beziehen sich auf Europe/Zurich.

## Schriftliche Anfrage

`vorstoss-2026-15.pdf` enthält die Schriftliche Anfrage 2026.15 «Zweck der Immobilien im Finanzhaushalt» auf zwei Seiten: einen grossen fett gesetzten Titel, zwei fette Zwischentitel, eine nummerierte Liste mit sieben Punkten und Folgezeilen sowie die Begründung. Ihr letzter Absatz steht auf der zweiten Seite.

## Medienmitteilung zum Budget

`medienmitteilung-budget-2027.pdf` enthält die Medienmitteilung des Stadtrats zum Budget 2027 auf zwei Seiten. Die erste Seite zeigt den Kontaktkopf der Kommunikationsstelle, einen zweizeiligen Titel und einen fett gesetzten einleitenden Absatz. Fette Einzelzeilen gliedern den weiteren Text.

## Weitere Testdateien

- `antwort-stadtrat-2026-15.pdf`: Der Parser erkennt die kursiv wiederholte Anfrage als Zitat; Anzeige und Suche erhalten den Text der Antwort.
- `vorstoss-2026-86.pdf`: Der Parser unterscheidet den Vorstosstext von der Rückseite mit den Unterschriften.
