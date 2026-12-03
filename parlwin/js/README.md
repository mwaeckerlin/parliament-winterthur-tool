# Erzeugte JavaScript-Dateien

Die JavaScript-Dateien in diesem Verzeichnis entstehen aus den [Quellen unter `parlwin/src/js/`](https://github.com/mwaeckerlin/parliament-winterthur-tool/tree/master/parlwin/src/js). Die Dateien `*.js` und `*.js.map` sowie das Verzeichnis `chunks/` sind in `parlwin/.gitignore` ausgeschlossen.

## Quellen bearbeiten

Änderungen gehören in `parlwin/src/js/`. Der Einstieg der Anwendung ist `main.js`; weitere Einstiege sind `admin.js`, `calendar-prefill.js` und `druck.js`. `parlwin/webpack.js` legt fest, welche Dateien daraus entstehen.

Der nächste Bau überschreibt Änderungen an den erzeugten Dateien. webpack leert dieses Verzeichnis vor jedem Bau. Die Einstellung `output.clean.keep` erhält diese README und `.gitkeep`.

## Bauen

Die Befehle werden im Wurzelverzeichnis des Projekts ausgeführt:

```bash
npm run build:app
```

`npm run clean` entfernt die erzeugten Dateien.
