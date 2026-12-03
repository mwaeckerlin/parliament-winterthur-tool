<template>
  <section class="pw-budget-grafik">
    <nav class="pw-grafik-pfad" aria-label="Weg in der Grafik">
      <button
        v-for="(name, i) in pfadNamen"
        :key="i"
        type="button"
        class="pw-grafik-pfad-schritt"
        :aria-current="i === pfadNamen.length - 1 ? 'true' : null"
        @click="zuEbene(i)"
      >{{ name }}</button>
    </nav>

    <div class="pw-grafik-seiten">
      <figure
        v-for="seite in seiten"
        :key="seite.name"
        class="pw-grafik-seite"
        :data-seite="seite.name"
      >
        <figcaption class="pw-grafik-seite-kopf">
          <span class="pw-grafik-seite-titel">{{ seite.name }}</span>
          <span v-if="seite.fokus" class="pw-grafik-seite-betrag">{{ wert(seite.fokus.data.betrag) }}</span>
        </figcaption>
        <p v-if="!seite.fokus" class="pw-hinweis">Keine {{ seite.name }} für diesen Ausschnitt.</p>
        <svg
          v-else
          class="pw-grafik-flaeche"
          viewBox="0 0 1000 1000"
          tabindex="0"
          role="application"
          :aria-label="seite.name + ' als geschachtelte Kreise'"
          @keydown.esc="zurueck"
          @click.self="zurueck"
        >
          <g
            v-for="k in seite.kreise"
            :key="k.schluessel"
            class="pw-bubble"
            :class="[
              'pw-bubble-e' + Math.min(k.ebene, 4),
              k.richtung ? 'pw-bubble-' + k.richtung : '',
              { 'pw-bubble-blatt': !k.knoten.children, 'pw-bubble-wach': schwebt === k.schluessel },
            ]"
            :data-richtung="k.richtung || null"
            :style="{
              '--pw-bubble-farbton': k.farbton,
              transform: `translate(${k.x}px, ${k.y}px) scale(${k.r})`,
            }"
            @mouseenter="schwebt = k.schluessel"
            @mouseleave="schwebt = schwebt === k.schluessel ? '' : schwebt"
          >
            <circle
              r="1"
              vector-effect="non-scaling-stroke"
              :data-name="k.knoten.data.name"
              :data-ebene="k.ebene"
              :data-r="k.r"
              @click.stop="oeffne(k.knoten)"
            >
              <title>{{ beschreibung(k.knoten) }}</title>
            </circle>
          </g>
          <text
            v-for="k in seite.beschriftet"
            :key="'t' + k.schluessel"
            class="pw-bubble-titel"
            :class="{ 'pw-bubble-titel-kind': k.ebene > 1 }"
            :data-name="k.knoten.data.name"
            :data-ebene="k.ebene"
            :style="{ transform: `translate(${k.x}px, ${k.textY}px)` }"
            :font-size="k.schrift"
          >
            <tspan
              v-for="(zeile, zi) in k.zeilen"
              :key="zi"
              x="0"
              :dy="zi === 0 ? '0' : '1.15em'"
            >{{ zeile }}</tspan>
            <tspan v-if="k.ebene === 1" x="0" dy="1.15em" class="pw-bubble-betrag">{{ wert(k.knoten.data.betrag) }}</tspan>
          </text>
        </svg>
      </figure>
    </div>
    <p v-if="!seiten.length" class="pw-hinweis">Keine Budgetzahlen für die Grafik vorhanden.</p>
  </section>
</template>

<script>
import { forceCollide, forceSimulation, forceX, forceY } from 'd3-force'
import { hierarchy, pack } from 'd3-hierarchy'
import { budgetHierarchie, personalHierarchie } from '../budget-hierarchie'
import { frankenFormat } from '../utils'

// Koordinatensystem einer Seite; die Grösse auf dem Bildschirm macht das
// Stylesheet. Alle Werte hier sind viewBox-Einheiten und skalieren mit.
const SEITE = 1000
const MITTE = SEITE / 2
// Der grösste Kreis füllt die Fläche bis auf diesen Rand.
const AUSSEN = 470
// Wie hoch über der Kreismitte der Text sitzt, als Anteil des Radius. In der
// Mitte liegen die grössten Kindkreise; weiter oben ist der Kreis noch breit
// genug für den Namen und der Text steht frei.
const BESCHRIFTUNG_HOCH = 0.45
// Schriftgrössen in viewBox-Einheiten: unter der kleinsten ist nichts mehr zu
// lesen, über der grössten sprengt der Text kleine Kreise.
const SCHRIFT_MIN = 13
const SCHRIFT_MAX = 40
// Geschätzte mittlere Zeichenbreite für die Zeilenaufteilung.
const ZEICHENBREITE = 0.55
// Die Positionskräfte wachsen während der Simulation, damit die Kreise
// zunächst sichtbar bewegt werden und sich anschliessend ihren Zielorten nähern.
const ZUG_ANFANG = 0.012
const ZUG_ENDE = 0.45
// Über wie viele Bilder der Zug von seinem Anfangs- auf seinen Endwert wächst.
const ZUG_DAUER = 260
// Gleichzeitig nimmt die Kollisionskraft ab, damit sie die Annäherung an
// die bereits gepackten Zielorte weniger beeinflusst.
const STOSS_ANFANG = 0.9
const STOSS_ENDE = 0.15
// Geschwindigkeitsabnahme je Simulationsschritt, als d3 velocityDecay gesetzt.
const REIBUNG = 0.28
// Abnahme des Simulationsparameters alpha je Schritt.
const ENERGIE_ZERFALL = 0.008
// Das positive alphaTarget hält die Simulation nach der ersten Anordnung aktiv.
const REST_ENERGIE = 0.006
// Neue Kreise beginnen auf einem Ring um die Mitte, mit zufälliger Streuung.
const START_RING = 0.52
const START_RING_STREUUNG = 0.12

/**
 * Der Betrag, aus dem die Fläche eines Kreises entsteht. Bei Blättern steht er
 * in den Daten, bei Eltern berechnet d3 die Summe ihrer Blätter in
 * `value`. Beide Wege führen zum selben Wert, weil die Produkte einer Gruppe auf
 * deren Budget normiert sind; wo ein Zweig gar nichts beisteuert, gilt der
 * eigene Betrag.
 */
const betragVon = (knoten) => Math.max(
  Number(knoten?.value) || 0,
  Math.max(0, Number(knoten?.data?.flaeche) || 0),
)

/**
 * F111: Das Budget als geschachtelte Kreise. Einnahmen und Ausgaben haben je
 * ihre eigene Zeichenfläche. Auf schmalen Seiten stehen sie untereinander.
 * Beide verwenden denselben gewählten Ausschnitt: Ein
 * Klick auf ein Departement zoomt beide Seiten dorthin, so lassen sich Aufwand
 * und Ertrag derselben Einheit vergleichen. Die Grössenrelation zwischen den
 * Seiten bleibt dabei erhalten (die kleinere Summe bekommt den kleineren Kreis).
 */
export default {
  name: 'BudgetGrafik',
  props: {
    // Die Produktegruppen der Budgetansicht, bereits gefiltert (F76).
    produktegruppen: { type: Array, default: () => [] },
    jahr: { type: Number, default: 0 },
    // F123: franken zeigt Einnahmen und Ausgaben, stellen den Stellenplan
    // mit Farben für Aufbau, Abbau und unveränderten Bestand.
    masseinheit: { type: String, default: 'franken' },
  },
  data() {
    // schwebt bezeichnet den Kreis unter dem Zeiger; lagen enthält die
    // simulierten Positionen. Die Simulationsobjekte bleiben ausserhalb
    // der Vue-Reaktivität, getrennt nach Zeichenfläche.
    this.simulationen = []
    // Die Schrittzahl steuert Positions- und Kollisionskräfte.
    this.tickZaehler = new Map()
    return { pfadNamen: [this.masseinheit === 'stellen' ? 'Stellenplan' : 'Budget'], schwebt: '', lagen: {} }
  },
  mounted() {
    this.simulationNeu()
    // Beim Sichtbarwerden beginnt die Anordnung erneut, auch wenn die Grafik
    // vorher bereits in einem ausgeblendeten Tab vorhanden war.
    if (typeof IntersectionObserver === 'function') {
      this.sichtbarkeit = new IntersectionObserver(([eintrag]) => {
        if (eintrag && eintrag.isIntersecting) { this.neuAnordnen() }
      }, { threshold: 0.05 })
      this.sichtbarkeit.observe(this.$el)
    }
  },
  beforeUnmount() {
    this.simulationEnde()
    if (this.sichtbarkeit) { this.sichtbarkeit.disconnect() }
  },
  watch: {
    // Neue Daten und Navigationsschritte erneuern die Simulation. Bestehende
    // Positionen bleiben als Startorte erhalten. Einzelne Simulationstakte
    // lösen diesen Neuaufbau nicht aus.
    pfadNamen() {
      this.simulationNeu()
    },
    produktegruppen() {
      this.simulationNeu()
    },
    // F123: Der Wechsel zwischen Franken und Stellen baut einen anderen Baum,
    // also suchen die Kreise ihre Plätze neu.
    masseinheit() {
      this.pfadNamen = [this.baum.name]
      this.simulationNeu()
    },
  },
  computed: {
    stellenModus() {
      return this.masseinheit === 'stellen'
    },
    baum() {
      return this.stellenModus
        ? personalHierarchie(this.produktegruppen)
        : budgetHierarchie(this.produktegruppen)
    },
    /** Je Seite der gepackte Kreisbaum (Einnahmen zuerst, dann Ausgaben). */
    baeume() {
      return (this.baum.children || []).map(daten => {
        const knoten = hierarchy(daten)
          .sum(d => (d.children && d.children.length ? 0 : Math.max(0, Number(d.flaeche) || 0)))
          .sort((a, b) => (b.value || 0) - (a.value || 0))
        return { name: daten.name, wurzel: pack().size([SEITE, SEITE]).padding(SEITE / 150)(knoten) }
      })
    },
    /**
     * Wohin die Kreise gehören: die reine Packung, ohne die Bewegung. Die
     * Simulation zieht sie von hier aus zusammen; `seiten` legt das Ergebnis
     * darüber.
     */
    layout() {
      const fokusse = this.baeume.map(b => ({ ...b, fokus: this.fokusVon(b.wurzel) }))
      // Der grösste Ausschnitt füllt seine Fläche; die andere Seite wird im
      // Verhältnis ihrer Beträge dazu gezeichnet.
      const groesster = Math.max(...fokusse.map(f => (f.fokus ? betragVon(f.fokus) : 0)), 1)
      return fokusse.map(f => {
        if (!f.fokus) {
          return { name: f.name, fokus: null, kreise: [], beschriftet: [] }
        }
        const radius = AUSSEN * Math.sqrt(betragVon(f.fokus) / groesster)
        // Die aktuelle Ebene wird getrennt gepackt, ihre Einheiten zählen als
        // Blätter. Damit bestimmt der Betrag die Kreisfläche unabhängig davon,
        // wie viele untergeordnete Kreise und Abstände eine Einheit enthält.
        const platzierung = pack().size([2 * radius, 2 * radius]).padding(radius / 40)(
          hierarchy({ children: (f.fokus.children || []).map(k => ({ knoten: k })) })
            .sum(d => (d.knoten ? betragVon(d.knoten) : 0))
            .sort((a, b) => (b.value || 0) - (a.value || 0)),
        )
        // Jede Einheit bringt ihren eigenen Inhalt mit: Die inneren Kreise
        // behalten ihre Packung und werden auf den neuen Radius skaliert.
        const knotenListe = []
        for (const platz of platzierung.children || []) {
          const wurzel = platz.data.knoten
          const s = platz.r / wurzel.r
          const dx = MITTE - radius + platz.x - wurzel.x * s
          const dy = MITTE - radius + platz.y - wurzel.y * s
          // Wo diese Einheit gerade steht: die Simulation schiebt sie von ihrem
          // Platz aus zusammen; ihr Inhalt wandert um denselben Betrag mit.
          const einheit = wurzel.data.name
          const zielX = MITTE - radius + platz.x
          const zielY = MITTE - radius + platz.y
          for (const n of wurzel.descendants()) {
            knotenListe.push({
              n,
              x: dx + n.x * s,
              y: dy + n.y * s,
              r: n.r * s,
              ebene: n.depth - wurzel.depth + 1,
              elter: n.parent ? n.parent.data.name : '',
              einheit,
              zielX,
              zielY,
            })
          }
        }
        const kreise = knotenListe.map((eintrag, i) => {
          const knoten = eintrag.n
          const r = eintrag.r
          const ebene = eintrag.ebene
          const name = knoten.data.name
          // Die Schrift folgt dem Kreis, bleibt aber lesbar. Beschriftet wird auf
          // der Höhe BESCHRIFTUNG_HOCH über der Mitte; dort ist der Kreis noch
          // fast so breit wie in der Mitte, aber die grossen Kindkreise liegen
          // weiter unten. Der Name wird anhand der dortigen Breite auf Zeilen verteilt.
          const schrift = Math.min(SCHRIFT_MAX, r / 3.6)
          const halbbreite = r * Math.sqrt(1 - BESCHRIFTUNG_HOCH * BESCHRIFTUNG_HOCH)
          const platz = Math.floor((halbbreite * 1.9) / (schrift * ZEICHENBREITE))
          const zeilen = this.namensZeilen(name, platz)
          return {
            knoten,
            ebene,
            schluessel: f.name + '|' + name + '|' + knoten.depth + '|' + i,
            x: eintrag.x,
            y: eintrag.y,
            r,
            farbton: this.farbtonVon(knoten),
            // F123: Im Stellen-Modus trägt jeder Kreis die Richtung gegenüber
            // dem Vorjahr; sie bestimmt die Farbe und steht im Hinweistext.
            richtung: this.stellenModus ? (knoten.data.richtung || 'gleich') : '',
            zeilen,
            schrift,
            // Der Textblock liegt oberhalb der Mitte; seine Zeilenzahl fliesst
            // in die vertikale Zentrierung ein.
            textY: eintrag.y - r * BESCHRIFTUNG_HOCH - ((zeilen.length - 1) * 1.15 * schrift) / 2,
            platz,
            // Der Elternname ordnet die beim Überfahren angezeigten Kinder zu.
            elter: eintrag.elter,
            // Die Einheit der aktuellen Ebene, mit der dieser Kreis mitwandert,
            // und der Platz, den die Packung ihr zugewiesen hat.
            einheit: eintrag.einheit,
            zielX: eintrag.zielX,
            zielY: eintrag.zielY,
          }
        })
        return { name: f.name, fokus: f.fokus, kreise }
      })
    },
    /**
     * Was gezeichnet wird: die Packung, verschoben um das, was die Simulation
     * aus ihr gemacht hat. Der Inhalt einer Einheit wandert mit ihr.
     */
    seiten() {
      return this.layout.map(seite => {
        const kreise = seite.kreise.map(k => {
          const lage = this.lagen[seite.name + '§' + k.einheit]
          if (!lage) { return k }
          const vx = lage.x - k.zielX
          const vy = lage.y - k.zielY
          return { ...k, x: k.x + vx, y: k.y + vy, textY: k.textY + vy }
        })
        return {
          ...seite,
          kreise,
          // Die aktuelle Ebene wird beschriftet, beim Überfahren zusätzlich
          // geeignete Kinder. Weitere Angaben stehen im Hinweistext.
          beschriftet: this.beschriftungen(kreise),
        }
      })
    },
    /**
     * Verteilt die Farbtöne über die Departemente. Dasselbe Departement
     * erhält auf beiden Zeichenflächen denselben Farbton.
     */
    farbtoene() {
      const namen = []
      for (const gruppe of this.produktegruppen || []) {
        const dep = String(gruppe?.departement || 'Ohne Departement').trim()
        if (!namen.includes(dep)) { namen.push(dep) }
      }
      return new Map(namen.map((dep, i) => [dep, Math.round((i * 360) / Math.max(1, namen.length))]))
    },
  },
  methods: {
    fr: frankenFormat,
    /** Stellen stehen mit zwei Nachkommastellen da, Franken als ganze Zahl. */
    stellenFormat(wert) {
      return (Number(wert) || 0).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    },
    /** Der angezeigte Wert eines Kreises, in der Einheit der Darstellung. */
    wert(betrag) {
      return this.stellenModus ? this.stellenFormat(betrag) : this.fr(betrag)
    },
    /**
     * F123: Der Stellenmodus zeigt Aufbau rot, Abbau
     * grün, unverändert grau (der Farbton ist dort gleichgültig, die Sättigung
     * nimmt ihn im Stylesheet zurück). Im Franken-Modus bleibt es beim Farbton
     * des Departements, der beim Hineinzoomen die Herkunft zeigt.
     */
    farbtonVon(knoten) {
      if (this.stellenModus) {
        return { aufbau: 4, abbau: 135 }[knoten?.data?.richtung] ?? 210
      }
      return this.farbtoene.get(this.departementVon(knoten)) ?? 210
    },
    /**
     * Simuliert die aktuelle Ebene mit Positionskräften zu den gepackten
     * Zielorten und einer Kollisionskraft. Untergeordnete Kreise bewegen sich
     * mit ihrer Einheit. Das positive alphaTarget hält die Simulation aktiv.
     */
    simulationNeu() {
      this.simulationEnde()
      // Getrennte Simulationen verhindern Kollisionen zwischen Einnahmen und Ausgaben.
      this.simulationen = this.layout.map(seite => {
        const eigene = seite.kreise.filter(k => k.ebene === 1)
        const knoten = eigene.map((k, i) => {
          const schluessel = seite.name + '§' + k.einheit
          const alt = this.lagen[schluessel]
          // Vorhandene Kreise starten an ihrer letzten Position, neue auf dem Ring.
          const winkel = (i / Math.max(1, eigene.length)) * 2 * Math.PI + Math.random() * 0.6
          const weite = SEITE * (START_RING + Math.random() * START_RING_STREUUNG)
          return {
            schluessel,
            r: k.r,
            zielX: k.zielX,
            zielY: k.zielY,
            x: alt ? alt.x : MITTE + Math.cos(winkel) * weite,
            y: alt ? alt.y : MITTE + Math.sin(winkel) * weite,
          }
        })
        if (!knoten.length) { return null }
        const sim = forceSimulation(knoten)
          .force('x', forceX(d => d.zielX).strength(ZUG_ANFANG))
          .force('y', forceY(d => d.zielY).strength(ZUG_ANFANG))
          .force('stoss', forceCollide(d => d.r).strength(STOSS_ANFANG))
          .velocityDecay(REIBUNG)
          .alphaDecay(ENERGIE_ZERFALL)
          .alpha(1)
          .alphaTarget(REST_ENERGIE)
        this.tickZaehler.set(sim, 0)
        sim.on('tick', () => {
          this.zugNachziehen(sim)
          this.lagenUebernehmen()
        })
        return sim
      }).filter(Boolean)
    },
    /**
     * Verwirft die bisherigen Positionen und beginnt die Anordnung erneut.
     */
    neuAnordnen() {
      this.lagen = {}
      this.simulationNeu()
    },
    /**
     * Ändert die Positions- und Kollisionskräfte quadratisch mit dem Anteil
     * der bereits ausgeführten Schritte bis ZUG_DAUER.
     */
    zugNachziehen(sim) {
      const bilder = (this.tickZaehler.get(sim) || 0) + 1
      this.tickZaehler.set(sim, bilder)
      const anteil = Math.min(1, bilder / ZUG_DAUER)
      sim.force('x').strength(ZUG_ANFANG + (ZUG_ENDE - ZUG_ANFANG) * anteil * anteil)
      sim.force('y').strength(ZUG_ANFANG + (ZUG_ENDE - ZUG_ANFANG) * anteil * anteil)
      sim.force('stoss').strength(STOSS_ANFANG + (STOSS_ENDE - STOSS_ANFANG) * anteil * anteil)
    },
    /** Die Positionen aller Simulationen in den Zustand übernehmen. */
    lagenUebernehmen() {
      const lagen = {}
      for (const sim of this.simulationen) {
        for (const d of sim.nodes()) {
          lagen[d.schluessel] = { x: d.x, y: d.y }
        }
      }
      this.lagen = lagen
    },
    simulationEnde() {
      for (const sim of this.simulationen) {
        sim.stop()
      }
      this.simulationen = []
      this.tickZaehler.clear()
    },
    /**
     * Rechnet die Simulationen für Tests ohne Zeitgeber um n Schritte weiter.
     * Gerechnet wird Bild für Bild, weil der Zug mit jedem Bild fester anzieht;
     * d3s eigener Sprung über mehrere Bilder löst keine Ereignisse aus.
     */
    simulationSchritte(n) {
      if (!this.simulationen.length) { this.simulationNeu() }
      for (const sim of this.simulationen) {
        for (let i = 0; i < n; i++) {
          this.zugNachziehen(sim)
          sim.tick(1)
        }
      }
      this.lagenUebernehmen()
    },
    /**
     * Welche Kreise ihren Namen tragen. Immer die aktuelle Ebene, soweit der Name
     * lesbar hineinpasst. Zusätzlich die Kinder des Kreises unter dem Zeiger: So
     * sieht man, was in einem Departement steckt, bevor man es öffnet.
     *
     * @param {Array<object>} kreise
     */
    beschriftungen(kreise) {
      const lesbar = k => k.schrift >= SCHRIFT_MIN && k.platz >= 5
      const oben = kreise.filter(k => k.ebene === 1 && lesbar(k))
      const zeiger = kreise.find(k => k.schluessel === this.schwebt)
      if (!zeiger) {
        return oben
      }
      // Kinder unter dem Zeiger dürfen kleinere Beschriftungen als die Hauptebene haben.
      const kinder = kreise.filter(k => k.ebene === zeiger.ebene + 1
        && k.elter === zeiger.knoten.data.name
        && k.platz >= 4)
      return [...oben, ...kinder]
    },
    /** Der Knoten einer Seite, auf den der gemeinsame Weg zeigt (null: gibt es dort nicht). */
    fokusVon(wurzel) {
      let knoten = wurzel
      for (const name of this.pfadNamen.slice(1)) {
        const kind = (knoten.children || []).find(k => k.data.name === name)
        if (!kind) { return null }
        knoten = kind
      }
      return knoten.children ? knoten : null
    },
    /** Das Departement, unter dem ein Kreis hängt (zweite Ebene unter der Seite). */
    departementVon(knoten) {
      const weg = knoten.ancestors().reverse()
      return weg.length > 1 ? weg[1].data.name : ''
    },
    /**
     * Verteilt den vollständigen Namen an Leerzeichen auf mehrere Zeilen.
     * Einzelne längere Wörter bleiben vollständig, auch über der geschätzten Breite.
     *
     * @param {string} name
     * @param {number} platz Zeichen, die in eine Zeile passen
     * @returns {string[]}
     */
    namensZeilen(name, platz) {
      const breite = Math.max(1, platz)
      const zeilen = []
      for (const wort of String(name).split(/\s+/).filter(Boolean)) {
        const letzte = zeilen.length - 1
        if (letzte >= 0 && (zeilen[letzte] + ' ' + wort).length <= breite) {
          zeilen[letzte] += ' ' + wort
        } else {
          zeilen.push(wort)
        }
      }
      return zeilen.length ? zeilen : [String(name)]
    },
    /**
     * F129: Die Seite im Budgetbuch, wo die Produktegruppe eine trägt. In der
     * Grafik ist der Hinweistext die einzige Stelle, an der sie stehen kann.
     */
    buchseiteTeil(knoten) {
      const seite = Number(knoten.data.buchseite || 0)
      return seite > 0 ? ['Buch S. ' + seite] : []
    },
    beschreibung(knoten) {
      if (this.stellenModus) {
        return this.stellenBeschreibung(knoten)
      }
      const teile = [knoten.data.name, this.fr(knoten.data.betrag) + ' CHF', ...this.buchseiteTeil(knoten)]
      const eltern = knoten.parent
      if (eltern && eltern.value > 0) {
        const anteil = ((knoten.value / eltern.value) * 100).toFixed(1).replace('.', ',')
        teile.push(anteil + '% von ' + eltern.data.name)
      }
      // Die Produkte im Budgetbuch erklären das Budget ihrer Gruppe nicht immer
      // vollständig. Weil die Kreisflächen der Produkte auf die Gruppe normiert
      // sind, nennt der Hinweistext zusätzlich den ausgewiesenen Anteil.
      const deckung = knoten.data.produktDeckung
      if (typeof deckung === 'number' && deckung < 99.5) {
        teile.push('Produkte weisen ' + Math.round(deckung) + '% aus')
      }
      return teile.join(' · ')
    },
    /**
     * F123: Der Hinweistext im Stellen-Modus nennt die Stellen des Jahres, den
     * Vorjahreswert und Veränderung mit Vorzeichen zusätzlich zur Farbe.
     */
    stellenBeschreibung(knoten) {
      const daten = knoten.data
      const veraenderung = Number(daten.veraenderung) || 0
      const vorzeichen = veraenderung > 0 ? '+' : (veraenderung < 0 ? '−' : '±')
      const teile = [
        daten.name,
        this.stellenFormat(daten.betrag) + ' Stellen',
        'Vorjahr ' + this.stellenFormat(daten.vorjahr),
        vorzeichen + this.stellenFormat(Math.abs(veraenderung)),
        ...this.buchseiteTeil(knoten),
      ]
      const eltern = knoten.parent
      if (eltern && eltern.value > 0) {
        teile.push(((knoten.value / eltern.value) * 100).toFixed(1).replace('.', ',') + '% von ' + eltern.data.name)
      }
      return teile.join(' · ')
    },
    oeffne(knoten) {
      // Ein Kreis mit Kindern öffnet sich direkt. Bei einem Blatt wird der
      // nächste Vorfahr unterhalb des aktuellen Ausschnitts geöffnet, damit
      // innenliegende Blätter die Navigation in ihre Eltern nicht verhindern.
      const ziel = knoten.children
        ? knoten
        : (knoten.ancestors().reverse()[this.pfadNamen.length] || knoten)
      if (!ziel.children) { return }
      // Beide Zeichenflächen verwenden die Namen unterhalb der Seitenebene.
      this.pfadNamen = ['Budget', ...ziel.ancestors().reverse().slice(1).map(k => k.data.name)]
    },
    zurueck() {
      if (this.pfadNamen.length > 1) { this.pfadNamen = this.pfadNamen.slice(0, -1) }
    },
    zuEbene(index) {
      this.pfadNamen = this.pfadNamen.slice(0, index + 1)
    },
  },
}
</script>

<style scoped lang="scss">
.pw-budget-grafik { display: flex; flex-direction: column; gap: 0.5rem; }

/* Der Weg in den geöffneten Kreis: jeder Schritt führt dorthin zurück. */
.pw-grafik-pfad { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem; }
.pw-grafik-pfad-schritt {
  border: none;
  background: none;
  padding: 0 0.15rem;
  font-size: 0.95rem;
  color: var(--color-primary-element);
  cursor: pointer;
}
.pw-grafik-pfad-schritt::after { content: '›'; padding-inline-start: 0.4rem; color: var(--color-text-maxcontrast); }
.pw-grafik-pfad-schritt:last-child { color: var(--color-main-text); cursor: default; }
.pw-grafik-pfad-schritt:last-child::after { content: none; }

/* Nebeneinander über die volle Breite; auf schmalen Seiten untereinander. */
.pw-grafik-seiten { display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-start; }
.pw-grafik-seite { flex: 1 1 24rem; min-inline-size: 0; margin: 0; }
.pw-grafik-seite-kopf {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.5rem;
  padding-block-end: 0.25rem;
}
.pw-grafik-seite-titel { font-weight: bold; }
/* Die Summe der Zeichenfläche wird im Kopf hervorgehoben. */
.pw-grafik-seite-betrag {
  font-variant-numeric: tabular-nums;
  font-size: 1.35rem;
  font-weight: 700;
  line-height: 1.2;
}

.pw-grafik-flaeche { inline-size: 100%; block-size: auto; display: block; }
.pw-grafik-flaeche:focus-visible { outline: 0.15rem solid var(--color-primary-element); }

/* Farbe: der Farbton kommt je Departement aus den Daten, Sättigung und Helligkeit
   stehen hier. Tiefere Ebenen erhalten einen dunkleren Farbwert. */
.pw-bubble {
  --pw-bubble-saettigung: 55%;
  --pw-bubble-helligkeit: 92%;
}
.pw-bubble-e2 { --pw-bubble-helligkeit: 84%; }
.pw-bubble-e3 { --pw-bubble-helligkeit: 74%; }
.pw-bubble-e4 { --pw-bubble-helligkeit: 64%; }

/* F123: Der Stellenmodus verwendet gesättigte Farben für Auf- und Abbau.
   Unveränderte Bestände werden mit Sättigung 0 grau dargestellt. */
.pw-bubble-aufbau,
.pw-bubble-abbau { --pw-bubble-saettigung: 68%; }
.pw-bubble-gleich { --pw-bubble-saettigung: 0%; }

/* Jeder Kreis nimmt den Zeiger an, auch der kleinste: Beim Überfahren nennt er
   seinen Namen und seinen Betrag, und gerade die kleinen tragen keine
   Beschriftung mehr. oeffne() bestimmt die passende Navigationsebene. */

.pw-bubble circle {
  fill: hsl(var(--pw-bubble-farbton) var(--pw-bubble-saettigung) var(--pw-bubble-helligkeit));
  stroke: var(--color-main-background);
  stroke-width: 0.1rem;
  /* Der Kreis hat den Radius 1 und wird von seiner Gruppe skaliert; ein eigener
     Übergang gilt relativ zu seiner Grösse für das Anwachsen unter dem Zeiger. */
  transform-box: fill-box;
  transform-origin: center;
  transition: transform 0.25s ease-out;
}
.pw-bubble:not(.pw-bubble-blatt) circle { cursor: pointer; }
.pw-bubble circle:hover { filter: brightness(0.94); }

/* Der Kreis unter dem Zeiger wird vergrössert und stärker umrandet. */
.pw-bubble-wach > circle {
  transform: scale(1.05);
  stroke-width: 0.2rem;
  filter: brightness(0.97);
}

.pw-bubble-titel {
  text-anchor: middle;
  dominant-baseline: middle;
  pointer-events: none;
  fill: var(--color-main-text);
  font-weight: 600;
  /* Der Name steht über den Kindkreisen, die hinter ihm liegen. Ein Rand in der
     Hintergrundfarbe, VOR der Füllung gezeichnet, hält ihn auf jedem Untergrund
     lesbar. */
  stroke: var(--color-main-background);
  stroke-width: 0.28em;
  stroke-linejoin: round;
  paint-order: stroke fill;
  transition: transform 0.55s cubic-bezier(0.4, 0, 0.2, 1);
}
.pw-bubble-betrag { font-variant-numeric: tabular-nums; font-weight: 400; }

/* Die Namen der Kinder erscheinen nur, solange der Zeiger auf ihrem Kreis steht.
   Sie sind kleiner und blenden sanft ein, damit das Bild nicht springt. */
.pw-bubble-titel-kind {
  font-weight: 400;
  animation: pw-einblenden 0.25s ease-out;
}

@keyframes pw-einblenden {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* Reduzierte Bewegung deaktiviert die CSS-Animationen und Übergänge.
   Die JavaScript-Kraftsimulation läuft davon unabhängig weiter. */
@media (prefers-reduced-motion: reduce) {
  .pw-bubble-titel { transition: none; }
  .pw-bubble circle { transition: none; }
  .pw-bubble-titel-kind { animation: none; }
}
</style>
