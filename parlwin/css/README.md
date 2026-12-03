# Erzeugte CSS-Dateien

Die CSS-Dateien in diesem Verzeichnis entstehen beim Bauen aus `parlwin/src/css/style.scss`. Die Dateien `*.css` und `*.css.map` sind in `parlwin/.gitignore` ausgeschlossen.

## Quelle bearbeiten

Änderungen gehören in die [SCSS-Quelle](https://github.com/mwaeckerlin/parliament-winterthur-tool/blob/master/parlwin/src/css/style.scss). Der nächste Bau überschreibt Änderungen an den erzeugten Dateien.

## Bauen

Die Befehle werden im Wurzelverzeichnis des Projekts ausgeführt:

```bash
npm run build:css
```

`npm run build:app` baut die JavaScript- und CSS-Dateien gemeinsam. `npm run clean` entfernt die erzeugten Dateien.
