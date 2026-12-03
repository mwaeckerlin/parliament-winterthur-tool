# Vorstösse und Geschäftsverlauf

| Eintrag | Inhalt |
| --- | --- |
| Leser | Entwickler |
| Gegenstand | Eingelesene Vorstösse, nummerierte Geschäfte und ihre Verfahrensereignisse |
| Datengrundlage | Gespeicherte Parlamentsseiten vom 2026-05-12 und die Implementierung der App |

## Rechtsgrundlagen

Das Zürcher Gemeindegesetz (GG) regelt in §34 die möglichen parlamentarischen Vorstösse und in §35 deren Gegenstand und Wirkung. Die Organisationsverordnung des Stadtparlaments Winterthur (OV Parl) unterscheidet die Verfahren weiter.

| Bestimmung der OV Parl | Gegenstand |
| --- | --- |
| Art.77–79 | Einreichung, Form und allgemeines Verfahren einschliesslich Rückzug |
| Art.82–86 | Motion: Überweisung, Erheblicherklärung, Umsetzung und Abschreibung |
| Art.89–90 | Postulat: Bericht, Kenntnisnahme und Ergänzungsbericht |
| Art.94–95 | Interpellation und dringliche Interpellation |
| Art.98 | Schriftliche Anfrage |

Die Artikelangaben beziehen sich auf die [veröffentlichte OV Parl mit Stand 16. Mai 2022](https://winterthur.tlex.ch/api/de/versions/761/pdf_file).

## Angaben der Quelle

Die gespeicherten Detailseiten eines Geschäfts enthalten Angaben als `<dt>/<dd>`-Paare:

- `Nummer`, `Geschäftsart`, `Status`, `Eingangsdatum`
- `Beschlussdatum Stadtparlament`, `Beschlussart Stadtparlament` oder `Beschluss Stadtparlament`
- `Abstimmungsresultat Stadtparlament`
- `Frist für Antrag / Beantwortung bis`
- `Antrag und Bericht vom`
- `Frist Umsetzungsvorlage bis`
- `Geschäft in Vorberatung bei`
- `Bemerkungen`

Dieselbe Bezeichnung kann mehrmals vorkommen, etwa bei mehreren Beschlussphasen. Der Import erhält deshalb die Reihenfolge der Angaben.

## Datenmodell

### Nummerierte Geschäfte

`pw_geschaefte` speichert die offiziellen, nummerierten Geschäfte. Die technische Kennung stammt aus dem Verweis `/_rte/information/{id}` und steht in `extern_id`. Die App verwendet diese Zahl auch für die Datenbank-ID. Eine abweichende bestehende ID wird nur angeglichen, wenn die Ziel-ID frei ist; ein Konflikt bleibt bestehen. Die fachliche Geschäftsnummer steht getrennt in `nummer`, beispielsweise `2025.15`.

### Entwürfe ohne Nummer

`pw_vorstoss_entwuerfe` führt eingelesene Vorstösse, die noch keine Geschäftsnummer haben. Erhält ein Vorstoss später eine Nummer, sucht die App zuerst nach derselben `extern_id`. Findet sie keinen solchen Entwurf, sucht sie nach `titel_normalisiert` und berücksichtigt den `typ`, wenn er angegeben ist.

Der gefundene Entwurf erhält die Verknüpfung `geschaeft_id`. `match_art` hält fest, ob die Zuordnung über `extern_id` oder den Titel erfolgt ist. So bleibt die frühere Phase des Vorstosses erhalten.

### Verfahrensereignisse

`pw_geschaeft_ereignisse` speichert mehrere Ereignisse je Geschäft. `reihenfolge` erhält ihre Abfolge aus der Quelle. Ereignisarten sind beispielsweise `beschlussdatum`, `beschlussart`, `beschluss`, `abstimmungsresultat`, `frist`, `antrag_bericht`, `beantwortung`, `vorberatung`, `bemerkung` und `status`.

## Begründung des Modells

Ein Vorstoss durchläuft mehrere Phasen innerhalb desselben Geschäfts. Ein einzelnes Statusfeld bildet diese Abfolge nicht vollständig ab. Die getrennten Ereignisse erhalten den Verlauf; Entwürfe ohne Nummer können später dem offiziellen Geschäft zugeordnet werden.
