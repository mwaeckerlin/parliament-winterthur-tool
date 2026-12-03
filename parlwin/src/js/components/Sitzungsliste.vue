<template>
  <Teleport v-if="filterReady" to="#pw-search-slot">
    <NcTextField
      v-model="suche"
      label="Suche"
      placeholder="Sitzung, Traktanden, Namen, Notizen, Dokumente"
      trailing-button-icon="close"
      :show-trailing-button="!!suche"
      @trailing-button-click="suche = ''"
    />
  </Teleport>
  <Teleport v-if="filterReady" to="#pw-filter-slot">
    <FilterPanel @reset="filterZuruecksetzen">
      <PwMultiSelect :model-value="filterTyp" :options="typOptionen" input-label="Typ" placeholder="Alle" @update:model-value="filterTyp = $event || []" />
      <PwMultiSelect :model-value="filterZustaendigeOptions" :options="zustaendigeOptionen" input-label="Zuständigkeit" placeholder="Alle" @update:model-value="filterZustaendige = ($event || []).map(o => o.value)" />
      <PwMultiSelect :model-value="filterBeschlussOptions" :options="beschlussOptionen" input-label="Beschluss" placeholder="Alle" @update:model-value="filterBeschluss = ($event || []).map(o => o.value)" />
      <PwMultiSelect :model-value="filterPrioritaetOptions" :options="prioritaetOptionen" input-label="Priorität" placeholder="Alle" @update:model-value="filterPrioritaet = ($event || []).map(o => o.value)" />
      <PwMultiSelect :model-value="filterEinreicher" :options="einreicherOptionen" input-label="Einreicher" placeholder="Alle" @update:model-value="filterEinreicher = $event || []" />
      <NcCheckboxRadioSwitch v-model="nurErsteinreicher" type="switch">
        Nur Ersteinreicher
      </NcCheckboxRadioSwitch>
      <PwMultiSelect :model-value="filterPartei" :options="parteiOptionen" input-label="Partei" placeholder="Alle" @update:model-value="filterPartei = $event || []" />
      <NcCheckboxRadioSwitch v-model="nurKuenftige" type="switch">
        Nur zukünftige Sitzungen
      </NcCheckboxRadioSwitch>
    </FilterPanel>
  </Teleport>

  <section class="pw-view-content pw-sitzungen">
    <header class="pw-view-header">
      <h2 class="pw-view-title">Sitzungen</h2>
      <span class="pw-view-count">{{ gefilterteSitzungen.length }}</span>
      <!-- «+ Neue Sitzung» bietet je Sitzungstyp einen Menüeintrag an. -->
      <NcActions :aria-label="'Neue Sitzung aus Vorlage erstellen'" type="primary" menu-name="+ Neue Sitzung" :force-menu="true" class="pw-neue-sitzung-btn">
        <NcActionButton v-if="sitzungstypen.length === 0" :disabled="true">Kein Sitzungstyp definiert</NcActionButton>
        <NcActionButton
          v-for="typ in sitzungstypen"
          :key="typ.id"
          @click="waehleTypFuerNeueSitzung(typ)"
        >
          {{ typ.name }}
        </NcActionButton>
      </NcActions>
    </header>

    <div v-if="bestand?.zustand.fehler" class="pw-fehler" role="alert">
      <p>{{ bestand.zustand.fehler }}</p>
      <button type="button" class="button" :disabled="bestand.zustand.laden" :aria-busy="bestand.zustand.laden" @click="geschaefteErneutLaden">Erneut versuchen</button>
    </div>
    <div v-if="traktandenIndexFehler" class="pw-fehler" role="alert" data-traktanden-index-fehler>
      <p>Die Traktanden konnten nicht geladen werden. Filter und Suche zeigen deshalb keine Sitzungen.</p>
      <button type="button" class="button" @click="ladeTraktandenIndex">Erneut versuchen</button>
    </div>
    <p v-if="automatischNichtOffen > 0" class="pw-hinweis" data-automatisch-nicht-offen>
      {{ automatischNichtOffen }} weitere Sitzungen mit Treffern sind zugeklappt.
    </p>
    <div v-if="serverSucheFehler" class="pw-fehler" role="alert" data-server-suche-fehler>
      <p>Die Suche auf dem Server ist fehlgeschlagen. Durchsucht sind nur die angezeigten Angaben.</p>
      <button type="button" class="button" @click="serverSuchen">Erneut versuchen</button>
    </div>

  <!-- Formular für eine neue Sitzung aus einer Vorlage. -->
  <Teleport to="body">
    <!-- Der gemeinsame Dialoghintergrund liegt unter den an body angehängten Auswahllisten. -->
    <div v-if="gewaehlterTyp" class="pw-modal-overlay pw-neue-sitzung-overlay">
      <div class="pw-neue-sitzung-form pw-neue-sitzung-form-gross">
        <div class="pw-modal-kopf pw-modal-kopf-leer">
          <button type="button" class="button pw-btn-schliessen" aria-label="Dialog schliessen" @click.stop="schliesseNeueSitzung">✕</button>
        </div>
        <!-- Titel oberhalb der übrigen Felder. -->
        <input
          v-model="neueSitzungTitel"
          type="text"
          class="pw-sitzung-titel-input"
          placeholder="Titel eingeben …"
          autofocus
        />
        <hr class="pw-form-divider" />

        <!-- Datum -->
        <div class="pw-form-zeile">
          <span class="pw-form-ikon" aria-hidden="true">📅</span>
          <PwDatumInput :model-value="neueSitzungDatum" class="pw-form-feld pw-form-feld-flex" :min="heuteDatum" @update:model-value="neueSitzungDatum = $event" />
        </div>

        <!-- Von / Bis -->
        <div class="pw-form-zeile">
          <span class="pw-form-ikon" aria-hidden="true">🕐</span>
          <div class="pw-form-von-bis">
            <PwField label="Von">
              <input v-model="neueSitzungZeitVon" type="time" class="pw-form-feld pw-form-feld-zeit" />
            </PwField>
            <PwField label="Bis">
              <input v-model="neueSitzungZeitBis" type="time" class="pw-form-feld pw-form-feld-zeit" />
            </PwField>
          </div>
        </div>

        <!-- Ort -->
        <div class="pw-form-zeile">
          <span class="pw-form-ikon" aria-hidden="true">📍</span>
          <input v-model="neueSitzungOrt" type="text" class="pw-form-feld pw-form-feld-flex" placeholder="Ort" />
        </div>

        <!-- Zweck / Beschreibung -->
        <div class="pw-form-zeile pw-form-zeile-oben">
          <span class="pw-form-ikon" aria-hidden="true">≡</span>
          <textarea
            v-model="neueSitzungBemerkungen"
            class="pw-form-textarea"
            placeholder="Zweck / Beschreibung …"
            rows="3"
          />
        </div>

        <!-- Verknüpfen mit (nur wenn der Sitzungstyp es vorsieht) -->
        <div v-if="gewaehlterTyp && gewaehlterTyp.verknuepfen" class="pw-form-zeile pw-form-zeile-oben">
          <span class="pw-form-ikon" aria-hidden="true">🔗</span>
          <PwField label="Verknüpfen mit" class="pw-form-feld-flex">
            <NcSelect
              v-model="verknuepfungsAuswahl"
              :options="verknuepfungsOptionen"
              label="label"
              placeholder="Andere Sitzung wählen (optional) …"
            />
          </PwField>
        </div>

        <hr class="pw-form-divider" />

        <!-- Traktanden -->
        <div class="pw-form-zeile pw-form-zeile-oben">
          <span class="pw-form-ikon" aria-hidden="true">☰</span>
          <div class="pw-form-traktanden">
            <div class="pw-form-traktanden-kopf">Traktanden</div>
            <div
              v-for="(t, idx) in neueSitzungTraktanden"
              :key="idx"
              class="pw-form-traktandum"
              :class="{ 'pw-drag-over': dragOverIdx === idx }"
              @dragover.prevent="dragOverIdx = idx"
              @dragleave="dragOverIdx = null"
              @drop.prevent="dragDrop(idx, 'neueSitzungTraktanden')"
              @dragend="dragOverIdx = null"
            >
              <span
                class="pw-form-drag-handle"
                aria-hidden="true"
                draggable="true"
                @dragstart="dragStart(idx)"
              >⠿</span>
              <span class="pw-form-traktandum-nr">{{ idx + 1 }}.</span>
              <input v-model="t.titel" type="text" class="pw-form-feld pw-form-feld-flex" placeholder="Titel" />
              <input v-model="t.beschreibung" type="text" class="pw-form-feld pw-form-feld-flex" placeholder="Beschreibung (optional)" />
              <button
                type="button"
                class="pw-form-del-btn"
                :aria-label="'Traktandum ' + (idx + 1) + ' löschen'"
                @click="neueSitzungTraktanden.splice(idx, 1)"
              >✕</button>
            </div>
            <NcButton type="tertiary" @click="neueSitzungTraktanden.push({ titel: '', beschreibung: '' })">
              + Traktandum hinzufügen
            </NcButton>
          </div>
        </div>

        <!-- Teilnehmer (editierbar) -->
        <div class="pw-form-zeile pw-form-zeile-oben">
          <span class="pw-form-ikon" aria-hidden="true">👥</span>
          <div class="pw-form-teilnehmer">
            <div class="pw-form-traktanden-kopf">Teilnehmer</div>
            <div v-for="(p, idx) in neueSitzungTeilnehmer" :key="idx" class="pw-form-teilnehmer-zeile">
              <select v-model="p.art" class="pw-form-feld" @change="onArtChange(p)">
                <option value="mitglied">Einzelnes Mitglied</option>
                <option value="fraktion">Ganze Fraktion</option>
                <option value="eigeneFraktion">Eigene Fraktion</option>
                <option value="kommission">Ganze Kommission</option>
                <option value="rolle">Fraktionsrolle</option>
                <option value="ncGruppe">Nextcloud-Gruppe</option>
                <option value="ncUser">Nextcloud-Benutzer</option>
              </select>
              <select v-if="p.art === 'mitglied'" v-model.number="p.referenzId" class="pw-form-feld pw-form-feld-flex">
                <option :value="0">— Mitglied wählen —</option>
                <option v-for="m in aktiveMitglieder" :key="m.id" :value="m.id">{{ (m.vorname || '') + ' ' + (m.name || '') }}</option>
              </select>
              <select v-else-if="p.art === 'fraktion'" v-model="p.referenzName" class="pw-form-feld pw-form-feld-flex">
                <option value="">— Fraktion wählen —</option>
                <option v-for="f in aktiveFraktionen" :key="f.kuerzel || f.name" :value="f.name">{{ kuerze(f.name) }}</option>
              </select>
              <span v-else-if="p.art === 'eigeneFraktion'" class="pw-form-teilnehmer-hinweis">→ {{ konfigurierteGruppe || '(keine Gruppe konfiguriert)' }}</span>
              <select v-else-if="p.art === 'kommission'" v-model.number="p.referenzId" class="pw-form-feld pw-form-feld-flex">
                <option :value="0">— Kommission wählen —</option>
                <option v-for="k in aktiveKommissionen" :key="k.id" :value="k.id">{{ kuerze(k.name) }}</option>
              </select>
              <select v-else-if="p.art === 'ncGruppe'" v-model="p.referenzName" class="pw-form-feld pw-form-feld-flex">
                <option value="">{{ ncGruppenLaden ? 'Gruppen werden geladen…' : 'Nextcloud-Gruppe wählen' }}</option>
                <option v-for="g in ncGruppen" :key="g.gid" :value="g.gid">{{ g.displayName || g.gid }}</option>
              </select>
              <select v-else-if="p.art === 'ncUser'" v-model="p.referenzName" class="pw-form-feld pw-form-feld-flex">
                <option value="">{{ ncUserLaden ? 'Benutzer werden geladen…' : 'Nextcloud-Benutzer wählen' }}</option>
                <option v-for="u in ncUser" :key="u.uid" :value="u.uid">{{ u.displayName || u.uid }} ({{ u.uid }})</option>
              </select>
              <select v-else-if="p.art === 'rolle'" v-model="p.referenzName" class="pw-form-feld pw-form-feld-flex">
                <option value="">Fraktionsrolle wählen</option>
                <option v-for="r in verfuegbareRollen" :key="r.code" :value="r.code">{{ r.bezeichnung }}</option>
              </select>
              <input v-else v-model="p.referenzName" placeholder="Bezeichnung" class="pw-form-feld pw-form-feld-flex" />
              <button type="button" class="pw-form-del-btn" @click="neueSitzungTeilnehmer.splice(idx, 1)">✕</button>
            </div>
            <NcButton type="tertiary" @click="neueSitzungTeilnehmer.push({ art: 'eigeneFraktion', referenzId: 0, referenzName: '' })">
              + Teilnehmer hinzufügen
            </NcButton>
          </div>
        </div>

        <div v-if="neuerSitzungFehler" class="pw-neue-sitzung-fehler">{{ neuerSitzungFehler }}</div>

        <div class="pw-neue-sitzung-aktionen">
          <NcButton
            type="primary"
            :disabled="!neueSitzungDatum || neuerSitzungLaden"
            @click="erstelleNeueSession"
          >
            {{ neuerSitzungLaden ? 'Wird erstellt\u00a0…' : 'Erstellen' }}
          </NcButton>
          <NcButton @click="verwerfeNeueSitzung">Abbrechen</NcButton>
        </div>
      </div>
    </div>
  </Teleport>
    <div v-if="laden" class="pw-laden"><NcLoadingIcon :size="32" /></div>

    <div v-else>
      <div
        v-for="sitzung in gefilterteSitzungen"
        :key="sitzung.id"
        :id="'pw-sitzung-' + sitzung.id"
        class="pw-sitzung-karte"
        :class="{ 'pw-vergangen': istVergangen(sitzung.datum) }"
      >
        <div class="pw-sitzung-kopf" @click="toggleSitzung(sitzung.id)">
          <div class="pw-sitzung-datum">
            <strong>{{ formatieredatum(sitzung.datum) }}</strong>
            <span v-if="sitzung.zeitVon">{{ sitzung.zeitVon }}{{ sitzung.zeitBis ? ' – ' + sitzung.zeitBis : '' }}</span>
          </div>
          <div class="pw-sitzung-titel">
            <span v-if="sitzung.typId > 0" class="pw-badge-intern">intern</span>
            {{ sitzung.titel }}
          </div>
          <p v-if="sitzung.typId > 0 && sitzung.bemerkungen" class="pw-sitzung-zweck">{{ sitzung.bemerkungen }}</p>
          <div class="pw-sitzung-ort">{{ sitzung.ort }}</div>
          <!-- In der gemeinsamen Linkspalte steht «Protokoll» vor «Extern». -->
          <div v-if="sitzung.url || sitzung.protokollUrl" class="pw-sitzung-links">
            <a
              v-if="sitzung.protokollUrl"
              :href="sitzung.protokollUrl"
              target="_blank"
              rel="noopener noreferrer"
              :title="sitzung.protokollTitel"
              class="pw-protokoll-link"
              @click.stop
            >Protokoll</a>
            <a v-if="sitzung.url" :href="sitzung.url" target="_blank" @click.stop class="pw-extern-link">Extern</a>
          </div>
          <span class="pw-toggle">{{ offeneSitzungen.includes(sitzung.id) ? '▲' : '▼' }}</span>
        </div>

        <!-- Aufklappbarer Bereich mit Traktanden -->
        <div v-if="offeneSitzungen.includes(sitzung.id)" class="pw-sitzung-details">
          <!-- Notizen zur Sitzung (ersetzt frühere «Bemerkungen zur Sitzung»). -->
          <div class="pw-sitzung-notizen">
            <h4>Notizen zur Sitzung</h4>
            <NotizenListe
              :basis-url="'sitzungen/' + sitzung.id"
              :notizen="sitzungNotizenNs[sitzung.id] || []"
              :aktuelle-uid="aktuelleUid"
              @geaendert="v => sitzungNotizenNs = { ...sitzungNotizenNs, [sitzung.id]: v }"
            />
          </div>

          <!-- Dokumente zur Sitzung -->
          <div class="pw-sitzung-dokumente">
            <GeschaeftDokumente
              :api-basis="`/apps/parlwin/sitzungen/${sitzung.id}`"
              :praefix="sitzung.datum"
              :jahr-text="(sitzung.datum || '').slice(0, 4)"
              :ordner-hinweis="`Fraktion/10_Sitzungen/${(sitzung.datum || '').slice(0, 4)}/${sitzung.datum}-*`"
              objekt-typ="sitzung"
              :objekt-id="sitzung.id"
              :start-pfad="`Fraktion/10_Sitzungen/${(sitzung.datum || '').slice(0, 4)}`"
            />
          </div>

          <!-- Verknüpfte Geschäfte -->
          <div class="pw-sitzung-geschaefte">
            <h4>Verknüpfte Geschäfte</h4>
            <ul v-if="(verknuepfteGeschaeftIds[sitzung.id] || []).length" class="pw-verknuepfte-geschaefte">
              <li v-for="gid in verknuepfteGeschaeftIds[sitzung.id]" :key="gid">
                <span>{{ geschaeftTitel(gid) }}</span>
                <button type="button" class="button pw-btn-mini" title="Verknüpfung lösen" @click="entlinkeGeschaeftVonSitzung(sitzung.id, gid)">✕</button>
              </li>
            </ul>
            <NcSelect
              :options="geschaefteOptionenFuer(sitzung.id)"
              label="label"
              placeholder="Geschäft verknüpfen…"
              @update:model-value="opt => geschaeftAusgewaehlt(sitzung.id, opt)"
            />
          </div>

          <!-- Verknüpfte Vorstösse (eigene und fremde) -->
          <div class="pw-sitzung-vorstoesse">
            <h4>Verknüpfte Vorstösse</h4>
            <ul v-if="(verknuepfteVorstossIds[sitzung.id] || []).length" class="pw-verknuepfte-vorstoesse">
              <li v-for="vid in verknuepfteVorstossIds[sitzung.id]" :key="vid">
                <span>{{ vorstossTitel(vid) }}</span>
                <button type="button" class="button pw-btn-mini" title="Verknüpfung lösen" @click="entlinkeVorstossVonSitzung(sitzung.id, vid)">✕</button>
              </li>
            </ul>
            <NcSelect
              :options="vorstoesseOptionenFuer(sitzung.id)"
              label="label"
              placeholder="Vorstoss verknüpfen…"
              @update:model-value="opt => vorstossAusgewaehlt(sitzung.id, opt)"
            />
          </div>

          <!-- To-do als Deck-Karte -->
          <div class="pw-sitzung-todo">
            <h4>To-do zu Deck</h4>
            <div class="pw-todo-eingabe">
              <input
                :value="neuesTodoText[sitzung.id] || ''"
                type="text"
                class="pw-input"
                placeholder="Aufgabe für das Fraktions-Board…"
                @input="e => neuesTodoText = { ...neuesTodoText, [sitzung.id]: e.target.value }"
                @keyup.enter="todoZuDeck(sitzung)"
              />
              <NcButton type="secondary" @click="todoZuDeck(sitzung)">Hinzufügen</NcButton>
            </div>
          </div>

          <!-- Verknüpfte Sitzungen: aggregierte Notizen (nur Anzeige) -->
          <div v-if="sitzung.verknuepfungId" class="pw-verknuepfte-sitzungen">
            <h4>
              🔗 Verknüpfte Sitzungen
              <button type="button" class="button pw-btn-mini" @click.stop="entkoppleSitzung(sitzung)">Entkoppeln</button>
            </h4>
            <div v-if="!(verknuepfteSitzungen[sitzung.id] || []).length" class="pw-hinweis">
              Keine weiteren Sitzungen in dieser Verknüpfung.
            </div>
            <div v-for="vs in (verknuepfteSitzungen[sitzung.id] || [])" :key="vs.id" class="pw-verknuepfte-sitzung">
              <h5>{{ formatieredatum(vs.datum) }}, {{ vs.titel }}</h5>
              <NotizenListe
                :basis-url="'sitzungen/' + vs.id"
                :notizen="sitzungNotizenNs[vs.id] || []"
                :aktuelle-uid="aktuelleUid"
                :readonly="true"
              />
            </div>
          </div>

          <!-- Traktanden -->
          <div class="pw-traktanden">
            <h4>Traktanden</h4>
            <div v-if="ladenTraktanden[sitzung.id]" class="pw-laden">Traktanden werden geladen…</div>
            <template v-else>
              <!-- Interne Sitzung: vereinfachte Traktanden-Ansicht -->
              <template v-if="sitzung.typId > 0">
                <table class="pw-tabelle pw-tabelle-intern" lang="de">
                  <thead>
                    <tr>
                      <th class="pw-col-nr">Tr.</th>
                      <th class="pw-col-titel">Titel</th>
                    </tr>
                  </thead>
                  <tbody>
                    <template v-for="t in gefilterteTraktanden(sitzung.id)" :key="t.id">
                      <tr>
                        <td class="pw-col-nr"><strong>{{ t.nummer }}</strong></td>
                        <td class="pw-col-titel">
                          <div class="pw-intern-traktandum-titel">{{ t.titel }}</div>
                          <div v-if="t.beschreibung" class="pw-intern-traktandum-beschreibung">{{ t.beschreibung }}</div>
                        </td>
                      </tr>
                      <tr class="pw-traktandum-notizen-zeile" @click.stop>
                        <td></td>
                        <td>
                          <template v-if="geschaeftIdVon(t) > 0">
                            <div class="pw-sitzungsnotiz-hinweis">Sitzungsnotiz zum Geschäft</div>
                            <NotizenListe
                              :basis-url="'geschaefte/' + geschaeftIdVon(t)"
                              :notizen="sitzungsnotizen[geschaeftIdVon(t)] || []"
                              :aktuelle-uid="aktuelleUid"
                              kategorie="sitzungsnotiz"
                              @geaendert="v => sitzungsnotizen = { ...sitzungsnotizen, [geschaeftIdVon(t)]: v }"
                            />
                            <Aktionszeitleiste
                              v-if="(sitzungsnotizen[geschaeftIdVon(t)] || []).some(n => n.geloescht)"
                              :aktionen="sitzungsnotizen[geschaeftIdVon(t)] || []"
                              :basis-url="'geschaefte/' + geschaeftIdVon(t)"
                              :aktuelle-uid="aktuelleUid"
                              @notiz-wiederhergestellt="v => onSitzungsnotizWiederhergestellt(geschaeftIdVon(t), v)"
                            />
                          </template>
                          <template v-else>
                            <div class="pw-sitzungsnotiz-hinweis">Notiz zum Traktandum</div>
                            <NotizenListe
                              :basis-url="'sitzungen/' + t.sitzungId + '/traktanden/' + t.id"
                              :notizen="traktandumNotizenNs[t.id] || []"
                              :aktuelle-uid="aktuelleUid"
                              @geaendert="v => traktandumNotizenNs = { ...traktandumNotizenNs, [t.id]: v }"
                            />
                          </template>
                        </td>
                      </tr>
                    </template>
                  </tbody>
                </table>
                <p v-if="gefilterteTraktanden(sitzung.id).length === 0">
                  {{ geschaeftFilterAktiv || suchbegriff ? 'Keine Traktanden für diese Auswahl.' : 'Keine Traktanden vorhanden.' }}
                </p>
              </template>

              <!-- Parlamentssitzung: vollständige Traktanden-Ansicht mit Geschäften -->
              <template v-else>
                <div class="pw-table-wrap pw-table-desktop">
                  <table class="pw-tabelle pw-tabelle-geschaefte pw-tabelle-traktanden" lang="de">
                    <thead>
                      <tr>
                        <th class="pw-col-nr">Tr.</th>
                        <th class="pw-col-nr">Nr.</th>
                        <th class="pw-col-titel">Titel</th>
                        <th class="pw-col-zustaendig">Zuständig</th>
                        <th class="pw-col-beschluss">Beschluss</th>
                      </tr>
                    </thead>
                    <tbody>
                      <template v-for="t in gefilterteTraktanden(sitzung.id)" :key="t.id">
                        <tr
                          :class="['pw-table-row-clickable', { 'pw-geloescht': t.geschaeft?.geloescht, 'pw-prio-hoch': t.geschaeft?.prioritaet === 'hoch', 'pw-prio-tief': t.geschaeft?.prioritaet === 'tief' }]"
                          tabindex="0"
                          role="button"
                          :aria-label="`Traktandum ${t.nummer} öffnen`"
                          @click="oeffneGeschaeft(t, sitzung, $event)"
                          @keydown.enter.prevent="oeffneGeschaeft(t, sitzung)"
                          @keydown.space.prevent="oeffneGeschaeft(t, sitzung)"
                        >
                          <td data-label="Tr." class="pw-col-nr"><strong>{{ t.nummer }}</strong></td>
                          <td data-label="Nr." class="pw-col-nr">
                            <strong>{{ t.geschaeft?.nummer || '' }}</strong>
                            <span class="pw-col-nr-datum">{{ formatieredatumKurz(t.geschaeft?.datum) }}</span>
                            <span class="pw-col-nr-typ">{{ t.geschaeft?.typ || '' }}</span>
                          </td>
                          <td class="pw-titel pw-col-titel" data-label="Titel">
                            <a
                              v-if="t.geschaeft?.url"
                              :href="t.geschaeft.url"
                              target="_blank"
                              @click.stop
                              class="pw-inline-link"
                              title="Extern öffnen"
                            >↗</a>
                            <a
                              v-else-if="t.url"
                              :href="t.url"
                              target="_blank"
                              @click.stop
                              class="pw-inline-link"
                              title="Dokument öffnen"
                            >↗</a>
                            <a
                              v-else-if="sitzung.url"
                              :href="sitzung.url"
                              target="_blank"
                              @click.stop
                              class="pw-inline-link"
                              title="Originaltraktandum extern öffnen (kein verknüpftes Geschäft)"
                            >↗</a>
                            {{ t.geschaeft?.titel || t.titel }}
                            <a
                              v-if="t.protokoll"
                              :href="t.protokoll.url"
                              target="_blank"
                              rel="noopener noreferrer"
                              :title="t.protokoll.titel"
                              class="pw-traktandum-protokoll"
                              @click.stop
                            >{{ protokollBeschriftung(t.protokoll) }}</a>
                          </td>
                          <td v-if="t.geschaeft" data-label="Zuständig" class="pw-col-inline-edit pw-col-zustaendig" @click.stop>
                            <PwMultiSelect
                              class="pw-inline-select"
                              :model-value="zustaendigOptionenFuer(t.geschaeft)"
                              :options="zustaendigeOptionenFuerSelect"
                              :clearable="true"
                              placeholder="—"
                              label="label"
                              @update:model-value="aenderungZustaendig(t.geschaeft, sitzung.id, $event || [])"
                            />
                          </td>
                          <td v-else data-label="Zuständig" class="pw-col-zustaendig">—</td>
                          <td v-if="t.geschaeft" data-label="Beschluss" class="pw-col-inline-edit pw-col-beschluss" @click.stop>
                            <NcSelect
                              class="pw-inline-select"
                              :model-value="beschlussOptionFuer(t.geschaeft)"
                              :options="beschlussOptionenFuer(t.geschaeft)"
                              :clearable="true"
                              placeholder="—"
                              label="label"
                              @update:model-value="aenderungBeschluss(t.geschaeft, sitzung.id, $event)"
                            />
                          </td>
                          <td v-else data-label="Beschluss" class="pw-col-beschluss">—</td>
                        </tr>
                        <tr class="pw-traktandum-notizen-zeile" @click.stop>
                          <td></td>
                          <td colspan="4">
                            <template v-if="geschaeftIdVon(t) > 0">
                              <div class="pw-sitzungsnotiz-hinweis">Sitzungsnotiz zum Geschäft</div>
                              <NotizenListe
                                :basis-url="'geschaefte/' + geschaeftIdVon(t)"
                                :notizen="sitzungsnotizen[geschaeftIdVon(t)] || []"
                                :aktuelle-uid="aktuelleUid"
                                kategorie="sitzungsnotiz"
                                @geaendert="v => sitzungsnotizen = { ...sitzungsnotizen, [geschaeftIdVon(t)]: v }"
                              />
                              <Aktionszeitleiste
                                v-if="(sitzungsnotizen[geschaeftIdVon(t)] || []).some(n => n.geloescht)"
                                :aktionen="sitzungsnotizen[geschaeftIdVon(t)] || []"
                                :basis-url="'geschaefte/' + geschaeftIdVon(t)"
                                :aktuelle-uid="aktuelleUid"
                                @notiz-wiederhergestellt="v => onSitzungsnotizWiederhergestellt(geschaeftIdVon(t), v)"
                              />
                            </template>
                            <template v-else>
                              <div class="pw-sitzungsnotiz-hinweis">Notiz zum Traktandum</div>
                              <NotizenListe
                                :basis-url="'sitzungen/' + t.sitzungId + '/traktanden/' + t.id"
                                :notizen="traktandumNotizenNs[t.id] || []"
                                :aktuelle-uid="aktuelleUid"
                                @geaendert="v => traktandumNotizenNs = { ...traktandumNotizenNs, [t.id]: v }"
                              />
                            </template>
                          </td>
                        </tr>
                      </template>
                    </tbody>
                  </table>
                </div>
                <!-- Karten-Darstellung (bei schmaler Ansicht, via Container-Query) -->
                <div class="pw-card-mobile">
                  <div
                    v-for="t in gefilterteTraktanden(sitzung.id)"
                    :key="`karte-${t.id}`"
                    class="pw-traktandum-karte"
                    :class="{ 'pw-geloescht': t.geschaeft?.geloescht, 'pw-prio-hoch': t.geschaeft?.prioritaet === 'hoch', 'pw-prio-tief': t.geschaeft?.prioritaet === 'tief' }"
                  >
                    <div
                      class="pw-traktandum-karte-kopf"
                      role="button"
                      tabindex="0"
                      :aria-label="`Traktandum ${t.nummer} öffnen`"
                      @click="oeffneGeschaeft(t, sitzung, $event)"
                      @keydown.enter.prevent="oeffneGeschaeft(t, sitzung)"
                      @keydown.space.prevent="oeffneGeschaeft(t, sitzung)"
                    >
                      <div class="pw-traktandum-karte-kennung">
                        <strong>Tr.&nbsp;{{ t.nummer }}</strong>
                        <span v-if="t.geschaeft?.nummer">Nr.&nbsp;{{ t.geschaeft.nummer }}</span>
                      </div>
                      <span class="pw-traktandum-karte-titel">
                        <a
                          v-if="t.geschaeft?.url"
                          :href="t.geschaeft.url"
                          target="_blank"
                          @click.stop
                          class="pw-inline-link"
                          title="Extern öffnen"
                        >↗</a>
                        <a
                          v-else-if="t.url"
                          :href="t.url"
                          target="_blank"
                          @click.stop
                          class="pw-inline-link"
                          title="Dokument öffnen"
                        >↗</a>
                        <a
                          v-else-if="sitzung.url"
                          :href="sitzung.url"
                          target="_blank"
                          @click.stop
                          class="pw-inline-link"
                          title="Originaltraktandum extern öffnen"
                        >↗</a>
                        {{ t.geschaeft?.titel || t.titel }}
                        <a
                          v-if="t.protokoll"
                          :href="t.protokoll.url"
                          target="_blank"
                          rel="noopener noreferrer"
                          :title="t.protokoll.titel"
                          class="pw-traktandum-protokoll"
                          @click.stop
                        >{{ protokollBeschriftung(t.protokoll) }}</a>
                      </span>
                      <div class="pw-traktandum-karte-meta">
                        <span
                          v-if="t.geschaeft?.status"
                          :class="['pw-status-' + statusKlasse(t.geschaeft.status), 'pw-status-text']"
                        >{{ t.geschaeft.status }}</span>
                        <span v-if="t.geschaeft?.typ">{{ t.geschaeft.typ }}</span>
                        <span v-if="t.geschaeft?.datum">{{ formatieredatum(t.geschaeft.datum) }}</span>
                      </div>
                    </div>
                    <div v-if="t.geschaeft" class="pw-traktandum-karte-selektoren" @click.stop>
                      <label>Zuständig</label>
                      <PwMultiSelect
                        class="pw-inline-select"
                        :model-value="zustaendigOptionenFuer(t.geschaeft)"
                        :options="zustaendigeOptionenFuerSelect"
                        :clearable="true"
                        placeholder="—"
                        label="label"
                        @update:model-value="aenderungZustaendig(t.geschaeft, sitzung.id, $event || [])"
                      />
                      <label>Beschluss</label>
                      <NcSelect
                        class="pw-inline-select"
                        :model-value="beschlussOptionFuer(t.geschaeft)"
                        :options="beschlussOptionenFuer(t.geschaeft)"
                        :clearable="true"
                        placeholder="—"
                        label="label"
                        @update:model-value="aenderungBeschluss(t.geschaeft, sitzung.id, $event)"
                      />
                    </div>
                    <div @click.stop>
                      <template v-if="geschaeftIdVon(t) > 0">
                        <div class="pw-sitzungsnotiz-hinweis">Sitzungsnotiz zum Geschäft</div>
                        <NotizenListe
                          :basis-url="'geschaefte/' + geschaeftIdVon(t)"
                          :notizen="sitzungsnotizen[geschaeftIdVon(t)] || []"
                          :aktuelle-uid="aktuelleUid"
                          kategorie="sitzungsnotiz"
                          @geaendert="v => sitzungsnotizen = { ...sitzungsnotizen, [geschaeftIdVon(t)]: v }"
                        />
                        <Aktionszeitleiste
                          v-if="(sitzungsnotizen[geschaeftIdVon(t)] || []).some(n => n.geloescht)"
                          :aktionen="sitzungsnotizen[geschaeftIdVon(t)] || []"
                          :basis-url="'geschaefte/' + geschaeftIdVon(t)"
                          :aktuelle-uid="aktuelleUid"
                          @notiz-wiederhergestellt="v => onSitzungsnotizWiederhergestellt(geschaeftIdVon(t), v)"
                        />
                      </template>
                      <template v-else>
                        <div class="pw-sitzungsnotiz-hinweis">Notiz zum Traktandum</div>
                        <NotizenListe
                          :basis-url="'sitzungen/' + t.sitzungId + '/traktanden/' + t.id"
                          :notizen="traktandumNotizenNs[t.id] || []"
                          :aktuelle-uid="aktuelleUid"
                          @geaendert="v => traktandumNotizenNs = { ...traktandumNotizenNs, [t.id]: v }"
                        />
                      </template>
                    </div>
                  </div>
                </div>
                <p v-if="gefilterteTraktanden(sitzung.id).length === 0">
                  Keine Traktanden gefunden.
                </p>
              </template>
            </template>
          </div>

          <!-- Budgetdebatte (F93): offizielle Sitzungsanträge werden in die
               Sitzung gespiegelt, wenn das Budget traktandiert ist. -->
          <BudgetSitzungsantraege
            v-if="budgetJahrFuerSitzung(sitzung.id)"
            :jahr="budgetJahrFuerSitzung(sitzung.id)"
          />
        </div>
      </div>
      <p v-if="gefilterteSitzungen.length === 0" class="pw-leer">Keine Sitzungen gefunden.</p>
    </div>
  </section>

  <GeschaeftMaske
    :geschaeft-id="ausgewaehlteGeschaeftId"
    :bestand="bestand"
    :mitglieder="mitglieder"
    :traktandum-kontext="ausgewaehltesGeschaeftTraktandumKontext"
    @schliessen="schliesseGeschaeft"
    @gespeichert="geschaeftGespeichert"
    @sitzungsnotizen-geaendert="sitzungsnotizenUebernehmen"
    @oeffne-geschaeft="geschaeftOeffnen"
    @oeffne-traktandum="sprungZuSitzung"
  />
</template>

<script>
import { generateUrl } from '@nextcloud/router'
import axios from '@nextcloud/axios'
import { getCurrentUser } from '@nextcloud/auth'
import { vollerName, personKey, parseNotizen, kuerze, formatiereDatum } from '../utils'
import { showError } from '@nextcloud/dialogs'
import '@nextcloud/dialogs/style.css'
import { subscribeRealtime } from '../realtime'
import { ereignisseBuendeln, listeAbgleichen } from '../nachladen'
import { ABGLEICH_ENDE, BESTAND_SCHLUESSEL, bestandAnbinden, istErledigt } from '../geschaefte-bestand.js'
import {
  zustaendigkeitOptionen, geschaeftSuchtexte, enthaeltBegriff, SERVERSUCHE_AB, typOptionen, beschlussOptionen, prioritaetOptionen,
  einreicherOptionen, parteiIndex, parteiOptionen, passtGeschaeftFilter, filterGesetzt,
} from '../geschaeft-filter.js'
import GeschaeftMaske from './GeschaeftMaske.vue'
import BudgetSitzungsantraege from './BudgetSitzungsantraege.vue'
import NotizenListe from './NotizenListe.vue'
import Aktionszeitleiste from './Aktionszeitleiste.vue'
import GeschaeftDokumente from './GeschaeftDokumente.vue'
import NcActions from '@nextcloud/vue/components/NcActions'
import NcActionButton from '@nextcloud/vue/components/NcActionButton'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import FilterPanel from './FilterPanel.vue'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import PwMultiSelect from './PwMultiSelect.vue'
import PwField from './PwField.vue'
import PwDatumInput from './PwDatumInput.vue'

// Die Seite liefert den Wert aus PARLWIN_SITZUNGEN_AUTOMATISCH_OFFEN_MAX (Standard 25).
const AUTOMATISCH_OFFEN_STANDARD = 25
function automatischOffenMax() {
  const wert = Number(typeof window !== 'undefined' && window.PARLWIN_CONFIG && window.PARLWIN_CONFIG.sitzungenAutomatischOffenMax)
  return Number.isInteger(wert) && wert > 0 ? wert : AUTOMATISCH_OFFEN_STANDARD
}

export default {
  name: 'Sitzungsliste',
  components: { GeschaeftMaske, BudgetSitzungsantraege, NotizenListe, Aktionszeitleiste, GeschaeftDokumente, NcActions, NcActionButton, NcButton, NcCheckboxRadioSwitch, NcLoadingIcon, NcSelect, NcTextField, PwMultiSelect, PwField, PwDatumInput, FilterPanel },
  inject: { geteilterBestand: { from: BESTAND_SCHLUESSEL, default: null } },
  props: {
    mitglieder:   { type: Array, default: () => [] },
    fraktionen:   { type: Array, default: () => [] },
    kommissionen: { type: Array, default: () => [] },
  },
  data() {
    return {
      filterReady: false,
      sitzungen: [],
      laden: true,
      suche: '',
      nurKuenftige: true,
      // Filter über die Geschäfte der Traktanden, wie in der Ansicht «Geschäfte».
      filterZustaendige: [],
      filterTyp: [],
      filterBeschluss: [],
      filterPrioritaet: [],
      filterEinreicher: [],
      nurErsteinreicher: false,
      filterPartei: [],
      // Die Traktanden aller Sitzungen in knapper Form: Filter und Suche
      // wirken damit auch auf zugeklappte Sitzungen.
      traktandenIndex: [],
      // Was der Server zum Suchbegriff findet: Notizen, Dokumenttext,
      // verknüpfte Einträge und Dateinamen.
      serverTreffer: { sitzungIds: [], traktandumIds: [], geschaeftIds: [] },
      serverSucheNummer: 0,
      serverSucheFehler: false,
      // Wie viele Sitzungen mit Treffern die Suche über die Grenze hinaus nicht von selbst aufklappt.
      automatischNichtOffen: 0,
      traktandenIndexNummer: 0,
      traktandenIndexFehler: false,
      offeneSitzungen: [],
      traktanden: {},
      ladenTraktanden: {},
      traktandenLadeNummern: {},
      // Notizaktionen je Sitzungs-ID, geladen über den gemeinsamen NotizService.
      sitzungNotizenNs: {},
      traktandumNotizen: {},
      // Notizen geschäftsloser Traktanden über denselben NotizService.
      traktandumNotizenNs: {},
      // Sitzungsnotizen je Geschäfts-ID, am Geschäft mit Kategorie sitzungsnotiz gespeichert.
      sitzungsnotizen: {},
      verknuepfteSitzungen: {},
      verknuepfteGeschaeftIds: {},
      geschaefteAlle: [],
      verknuepfteVorstossIds: {},
      vorstoesseAlle: [],
      neuesTodoText: {},
      ausgewaehlteGeschaeftId: null,
      ausgewaehltesGeschaeftTraktandumKontext: null,
      unsubRealtime: null,
      // Neue Sitzung aus Vorlage
      sitzungstypen: [],
      gewaehlterTyp: null,
      sitzungsentwuerfe: {},
      sitzungsentwurfNummer: 0,
      sitzungErstellNummer: 0,
      // Felder des Sitzungsentwurfs zum gewählten Typ.
      neueSitzungDatum: '',
      neueSitzungTitel: '',
      neueSitzungOrt: '',
      neueSitzungZeitVon: '',
      neueSitzungZeitBis: '',
      neueSitzungBemerkungen: '',
      neueSitzungTraktanden: [],
      neueSitzungTeilnehmer: [],
      neueSitzungVerknuepfungId: null,
      neuerSitzungLaden: false,
      neuerSitzungFehler: '',
      // Drag & Drop
      dragSrcIdx: null,
      dragOverIdx: null,
      // Teilnehmer-Dropdowns
      ncGruppen: [],
      ncUser: [],
      ncGruppenLaden: false,
      ncUserLaden: false,
      verfuegbareRollen: [
        { code: 'kommissionsmitglied', bezeichnung: 'Kommissionsmitglied' },
        { code: 'fraktionspraesident', bezeichnung: 'Fraktionspräsident' },
        { code: 'fraktionspraesident_stellvertretung', bezeichnung: 'Fraktionspräsident Stellvertretung' },
        { code: 'protokollfuehrer', bezeichnung: 'Protokollführer' },
        { code: 'protokollfuehrer_stellvertretung', bezeichnung: 'Protokollführer Stellvertretung' },
      ],
    }
  },
  computed: {
    // Die Notizkomponente vergleicht diese UID mit dem Autor.
    aktuelleUid() {
      return getCurrentUser()?.uid || ''
    },
    heuteDatum() {
      return new Date().toISOString().slice(0, 10)
    },
    datumInEinerWoche() {
      const d = new Date()
      d.setDate(d.getDate() + 7)
      return d.toISOString().slice(0, 10)
    },
    aktiveMitglieder() {
      return (this.mitglieder || []).filter(m => m.aktiv !== false)
    },
    // Auswahl für «Verknüpfen mit»: zukünftige Sitzungen zuerst (aufsteigend),
    // danach vergangene (absteigend). Die gerade angelegte Sitzung ist noch
    // nicht in der Liste, daher keine Selbst-Ausfilterung nötig.
    verknuepfungsOptionen() {
      const heute = this.heuteDatum
      const sitzungen = (this.sitzungen || []).filter(s => !s.geloescht)
      const kuenftig = sitzungen
        .filter(s => (s.datum || '') >= heute)
        .sort((a, b) => (a.datum || '').localeCompare(b.datum || ''))
      const vergangen = sitzungen
        .filter(s => (s.datum || '') < heute)
        .sort((a, b) => (b.datum || '').localeCompare(a.datum || ''))
      return [...kuenftig, ...vergangen].map(s => ({
        id: s.id,
        label: `${this.formatieredatum(s.datum)}, ${s.titel}`,
      }))
    },
    verknuepfungsAuswahl: {
      get() {
        return this.verknuepfungsOptionen.find(o => o.id === this.neueSitzungVerknuepfungId) || null
      },
      set(opt) {
        this.neueSitzungVerknuepfungId = opt ? opt.id : null
      },
    },
    aktiveFraktionen() {
      return (this.fraktionen || []).filter(f => f.aktiv !== false)
    },
    aktiveKommissionen() {
      return (this.kommissionen || []).filter(k => k.aktiv !== false && !k.geloescht)
    },
    konfigurierteGruppe() {
      return (typeof window !== 'undefined' && window.PARLWIN_CONFIG && window.PARLWIN_CONFIG.nextcloudGruppe) || ''
    },
    // Der Schalter «Nur zukünftige Sitzungen» wirkt vor Filter und Suche.
    basisSitzungen() {
      if (!this.nurKuenftige) return this.sitzungen
      const heute = new Date().toISOString().slice(0, 10)
      return this.sitzungen.filter(s => (s.datum || '') >= heute)
    },
    geschaeftNachId() {
      return new Map(this.geschaefteAlle.map((g) => [Number(g.id), g]))
    },
    indexJeSitzung() {
      const jeSitzung = new Map()
      for (const t of this.traktandenIndex) {
        if (!jeSitzung.has(t.sitzungId)) jeSitzung.set(t.sitzungId, [])
        jeSitzung.get(t.sitzungId).push(t)
      }
      return jeSitzung
    },
    // Die Geschäfte der Traktanden aller Sitzungen, die der Schalter zeigt:
    // Aus ihnen kommen die Werte der Filter.
    geschaefteDerSitzungen() {
      const ids = new Set()
      for (const sitzung of this.basisSitzungen) {
        for (const t of this.traktandenVon(sitzung.id)) {
          if (t.geschaeftId > 0) ids.add(t.geschaeftId)
        }
      }
      return [...ids].map((id) => this.geschaeftNachId.get(id)).filter(Boolean)
    },
    zustaendigeOptionen() {
      return zustaendigkeitOptionen(this.geschaefteDerSitzungen, this.mitglieder, this.aktuelleUid)
    },
    filterZustaendigeOptions() {
      return this.zustaendigeOptionen.filter((o) => this.filterZustaendige.includes(o.value))
    },
    typOptionen() {
      return typOptionen(this.geschaefteDerSitzungen)
    },
    beschlussOptionen() {
      return beschlussOptionen(this.geschaefteDerSitzungen)
    },
    filterBeschlussOptions() {
      return this.beschlussOptionen.filter((o) => this.filterBeschluss.includes(o.value))
    },
    prioritaetOptionen() {
      return prioritaetOptionen(this.geschaefteDerSitzungen)
    },
    filterPrioritaetOptions() {
      return this.prioritaetOptionen.filter((o) => this.filterPrioritaet.includes(o.value))
    },
    einreicherOptionen() {
      return einreicherOptionen(this.geschaefteDerSitzungen)
    },
    parteiIndex() {
      return parteiIndex(this.mitglieder)
    },
    parteiOptionen() {
      return parteiOptionen(this.geschaefteDerSitzungen, this.parteiIndex)
    },
    // Die angebotenen Werte aller Filter als Text: ändert er sich, etwa mit dem Schalter «Nur zukünftige
    // Sitzungen», fallen gewählte Werte weg, die nicht mehr angeboten werden.
    optionenSchluessel() {
      const werte = (optionen) => optionen.map((o) => (o && typeof o === 'object' ? o.value : o))
      return JSON.stringify([
        werte(this.zustaendigeOptionen), werte(this.typOptionen), werte(this.beschlussOptionen),
        werte(this.prioritaetOptionen), werte(this.einreicherOptionen), werte(this.parteiOptionen),
      ])
    },
    // Die gesetzten Filter über die Geschäfte der Traktanden.
    filterObjekt() {
      return {
        zustaendige: this.filterZustaendige, typ: this.filterTyp, beschluss: this.filterBeschluss, prioritaet: this.filterPrioritaet,
        einreicher: this.filterEinreicher, nurErsteinreicher: this.nurErsteinreicher, partei: this.filterPartei,
      }
    },
    geschaeftFilterAktiv() {
      return filterGesetzt(this.filterObjekt)
    },
    suchbegriff() {
      return (this.suche || '').trim()
    },
    // Sitzungen, die schon über ihre eigenen Angaben, Notizen, Dokumente oder
    // Verknüpfungen zur Suche passen; sie zeigen alle Traktanden.
    sitzungenSelbstGetroffen() {
      if (!this.suchbegriff) return new Set()
      return new Set(this.sitzungenImFilter.filter((s) => this.sitzungTrifftSelbst(s)).map((s) => s.id))
    },
    // Die Sitzungen, die Schalter und Filter zeigen: der Bereich der Suche.
    sitzungenImFilter() {
      if (!this.geschaeftFilterAktiv) return this.basisSitzungen
      return this.basisSitzungen.filter((s) => this.traktandenVon(s.id).some((t) => this.traktandumPasstFilter(t)))
    },
    sitzungenImFilterSchluessel() {
      return this.sitzungenImFilter.map((s) => s.id).join(',')
    },
    gefilterteSitzungen() {
      const begriff = this.suchbegriff
      if (!begriff) return this.sitzungenImFilter
      return this.sitzungenImFilter.filter((sitzung) => this.sitzungenSelbstGetroffen.has(sitzung.id)
        || this.traktandenVon(sitzung.id).some((t) => this.traktandumPasstFilter(t) && this.traktandumTrifftSuche(t)))
    },
    // Sitzungen, die nur über ein Traktandum zur Suche passen, klappen von
    // selbst auf. Als Text, damit eine wieder zugeklappte Sitzung erst bei
    // einer neuen Trefferliste aufklappt.
    sitzungenMitTraktandumTreffer() {
      if (this.suchbegriff.length < SERVERSUCHE_AB) return ''
      return this.gefilterteSitzungen
        .filter((s) => !this.sitzungenSelbstGetroffen.has(s.id))
        .map((s) => s.id)
        .join(',')
    },
    zustaendigeOptionenFuerSelect() {
      return this.mitglieder
        .filter((m) => m.aktiv !== false && !!(m.nextcloudUid || m.nextcloud_uid))
        .map((member) => ({
          label: this.vollerName(member),
          value: this.personKey(member),
          mitglied: member,
        }))
        .filter((o) => !!o.label)
        .sort((a, b) => a.label.localeCompare(b.label))
    },
  },
  watch: {
    suche() {
      this.serverSuchen()
    },
    // Ändern Schalter oder Filter die gezeigten Sitzungen, sucht der Server neu.
    sitzungenImFilterSchluessel() {
      if (this.suchbegriff.length >= SERVERSUCHE_AB) this.serverSuchen()
    },
    optionenSchluessel() {
      this.veralteteFilterwerteEntfernen()
    },
    sitzungenMitTraktandumTreffer(liste) {
      // Die Suche klappt Sitzungen mit Treffern auf, höchstens so viele, wie der Betreiber
      // erlaubt (PARLWIN_SITZUNGEN_AUTOMATISCH_OFFEN_MAX, Standard 25): Jede aufgeklappte Sitzung
      // lädt ihre Traktanden und Notizen. Die übrigen lassen sich von Hand aufklappen.
      const ids = liste.split(',').filter(Boolean).map(Number)
      const grenze = automatischOffenMax()
      this.automatischNichtOffen = Math.max(0, ids.length - grenze)
      for (const sid of ids.slice(0, grenze)) {
        if (this.offeneSitzungen.includes(sid)) continue
        this.offeneSitzungen.push(sid)
        this.ladeTraktandenFuerSitzung(sid)
      }
    },
  },
  created() {
    const { bestand, eigener } = bestandAnbinden(this, this.geteilterBestand, () => this.geschaefteUebernehmen())
    this.bestand = bestand
    this.eigenerBestand = eigener
  },
  mounted() {
    this.$nextTick(() => { this.filterReady = true })
    this.ladeSitzungen()
    this.ladeSitzungstypen()
    // Filter und Suche brauchen die Traktanden aller Sitzungen und ihre Geschäfte.
    this.ladeTraktandenIndex()
    this.ladeGeschaefteAlle()
    // Ereignisse kommen gebündelt an, eigene fallen weg (nachladen.js).
    this.ereignisAnnehmen = ereignisseBuendeln(this.ereignisseVerarbeiten)
    this.unsubRealtime = subscribeRealtime(this.handleRealtimeEvent)
  },
  beforeUnmount() {
    this.serverSucheNummer++
    this.traktandenIndexNummer++
    for (const sid of Object.keys(this.traktandenLadeNummern)) this.traktandenLadeNummern[sid]++
    if (this.unsubRealtime) {
      this.unsubRealtime()
      this.unsubRealtime = null
    }
    if (this.ereignisAnnehmen) { this.ereignisAnnehmen.abbrechen() }
    if (this.eigenerBestand) { this.bestand.abbrechen() }
  },
  methods: {
    kuerze,
    // Ein gewählter Wert, den die gezeigten Sitzungen nicht mehr anbieten, bliebe sonst wirksam und
    // unsichtbar in der Auswahl. Solange die Geschäfte oder die Traktanden laden, fehlen Werte
    // vorübergehend; dann bleibt die Wahl, wie sie ist.
    veralteteFilterwerteEntfernen() {
      if (!this.traktandenIndex.length || this.bestand?.zustand?.laden || this.geschaefteDerSitzungen.length === 0) return
      const wertVon = (o) => (o && typeof o === 'object' ? o.value : o)
      const behalten = (auswahl, optionen) => {
        const angeboten = new Set(optionen.map(wertVon))
        const rest = auswahl.filter((o) => angeboten.has(wertVon(o)))
        return rest.length === auswahl.length ? auswahl : rest
      }
      this.filterZustaendige = behalten(this.filterZustaendige, this.zustaendigeOptionen)
      this.filterTyp = behalten(this.filterTyp, this.typOptionen)
      this.filterBeschluss = behalten(this.filterBeschluss, this.beschlussOptionen)
      this.filterPrioritaet = behalten(this.filterPrioritaet, this.prioritaetOptionen)
      this.filterEinreicher = behalten(this.filterEinreicher, this.einreicherOptionen)
      this.filterPartei = behalten(this.filterPartei, this.parteiOptionen)
    },
    filterZuruecksetzen() {
      this.suche = ''
      this.filterZustaendige = []
      this.filterTyp = []
      this.filterBeschluss = []
      this.filterPrioritaet = []
      this.filterEinreicher = []
      this.nurErsteinreicher = false
      this.filterPartei = []
      this.nurKuenftige = true
    },
    // Der Server sucht nur in den Sitzungen, die Schalter und Filter zeigen.
    async serverSuchen() {
      const nummer = ++this.serverSucheNummer
      const gesucht = this.suchbegriff
      if (gesucht.length < SERVERSUCHE_AB) {
        this.serverTreffer = { sitzungIds: [], traktandumIds: [], geschaeftIds: [] }
        this.serverSucheFehler = false
        return
      }
      // Die bisherigen Treffer bleiben stehen, bis die Antwort zum neuen Begriff
      // da ist; sonst schrumpft die Liste bei jedem Tastendruck und wächst wieder.
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/sitzungen/suche'), {
          // Der Server nimmt höchstens 200 Zeichen an.
          params: { begriff: gesucht.slice(0, 200), sitzungen: this.sitzungenImFilterSchluessel },
          // Eine überholte Suche wiederholt sich nicht im Hintergrund weiter.
          timeout: 30000,
          _pwKeinRetry: true,
        })
        if (nummer !== this.serverSucheNummer) return
        const ids = (liste) => (Array.isArray(liste) ? liste.map(Number) : [])
        this.serverTreffer = {
          sitzungIds: ids(data?.sitzungIds),
          traktandumIds: ids(data?.traktandumIds),
          geschaeftIds: ids(data?.geschaeftIds),
        }
        this.serverSucheFehler = false
      } catch (e) {
        // Ohne Antwort sucht die Liste in dem weiter, was sie selbst hat, und sagt es.
        if (nummer !== this.serverSucheNummer) return
        this.serverTreffer = { sitzungIds: [], traktandumIds: [], geschaeftIds: [] }
        this.serverSucheFehler = true
      }
    },
    async ladeTraktandenIndex() {
      const nummer = ++this.traktandenIndexNummer
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/sitzungen/traktanden'))
        if (nummer !== this.traktandenIndexNummer) return
        this.traktandenIndex = Array.isArray(data) ? data : []
        this.traktandenIndexFehler = false
      } catch (e) {
        if (nummer !== this.traktandenIndexNummer) return
        console.error('Fehler beim Laden der Traktanden für Filter und Suche:', e)
        this.traktandenIndexFehler = true
      }
    },
    // Die Traktanden einer Sitzung: geladen, wenn sie aufgeklappt war, denn
    // diese Liste folgt den Ereignissen; sonst aus der knappen Liste aller.
    traktandenVon(sitzungId) {
      return this.traktanden[sitzungId] || this.indexJeSitzung.get(sitzungId) || []
    },
    geschaeftFuer(t) {
      const gid = this.geschaeftIdVon(t)
      return gid > 0 ? (this.geschaeftNachId.get(gid) || t.geschaeft || null) : null
    },
    geschaeftPasstFilter(geschaeft) {
      return passtGeschaeftFilter(geschaeft, this.filterObjekt, this.parteiIndex)
    },
    // Ein gesetzter Filter zeigt nur Traktanden, deren Geschäft passt; ein
    // Traktandum ohne Geschäft hat keine Zuständigkeit und fällt dann weg.
    traktandumPasstFilter(t) {
      if (!this.geschaeftFilterAktiv) return true
      const geschaeft = this.geschaeftFuer(t)
      return !!geschaeft && this.geschaeftPasstFilter(geschaeft)
    },
    traktandumTrifftSuche(t) {
      const begriff = this.suchbegriff
      if (!begriff) return true
      if (this.serverTreffer.traktandumIds.includes(Number(t.id))) return true
      const gid = this.geschaeftIdVon(t)
      if (gid > 0 && this.serverTreffer.geschaeftIds.includes(gid)) return true
      return enthaeltBegriff([
        String(t.nummer ?? ''), t.titel, t.beschreibung, t.dokumentTitel,
        ...geschaeftSuchtexte(this.geschaeftFuer(t)),
      ], begriff)
    },
    // Was die Karte einer Sitzung zeigt, dazu ihr Typ und was der Server über
    // ihre Notizen, Dokumente und Verknüpfungen gefunden hat.
    sitzungTrifftSelbst(sitzung) {
      if (this.serverTreffer.sitzungIds.includes(Number(sitzung.id))) return true
      const typ = sitzung.typId > 0
        ? ['intern', this.sitzungstypen.find((t) => t.id === sitzung.typId)?.name]
        : []
      return enthaeltBegriff([
        sitzung.titel, sitzung.ort, sitzung.bemerkungen, sitzung.datum, this.formatieredatum(sitzung.datum),
        sitzung.zeitVon, sitzung.zeitBis, sitzung.protokollTitel, ...typ,
      ], this.suchbegriff)
    },
    async ladeSitzungstypen() {
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/sitzungstypen'))
        this.sitzungstypen = (data || []).filter(t => !t.geloescht)
      } catch (e) {
        console.error('Fehler beim Laden der Sitzungstypen:', e)
      }
    },
    bewahreSitzungsentwurf() {
      if (!this.gewaehlterTyp) return
      this.sitzungsentwuerfe[this.gewaehlterTyp.id] = {
        entwurfNummer: this.sitzungsentwurfNummer,
        neueSitzungDatum: this.neueSitzungDatum,
        neueSitzungTitel: this.neueSitzungTitel,
        neueSitzungOrt: this.neueSitzungOrt,
        neueSitzungZeitVon: this.neueSitzungZeitVon,
        neueSitzungZeitBis: this.neueSitzungZeitBis,
        neueSitzungBemerkungen: this.neueSitzungBemerkungen,
        neueSitzungTraktanden: this.neueSitzungTraktanden,
        neueSitzungTeilnehmer: this.neueSitzungTeilnehmer,
        neueSitzungVerknuepfungId: this.neueSitzungVerknuepfungId,
        neuerSitzungFehler: this.neuerSitzungFehler,
      }
    },
    schliesseNeueSitzung() {
      this.bewahreSitzungsentwurf()
      this.gewaehlterTyp = null
    },
    verwerfeNeueSitzung() {
      if (this.gewaehlterTyp) delete this.sitzungsentwuerfe[this.gewaehlterTyp.id]
      this.gewaehlterTyp = null
    },
    waehleTypFuerNeueSitzung(typ) {
      this.bewahreSitzungsentwurf()
      this.sitzungsentwurfNummer++
      this.neuerSitzungLaden = false
      this.gewaehlterTyp = typ
      const entwurf = this.sitzungsentwuerfe[typ.id]
      if (entwurf) {
        const felder = { ...entwurf }
        delete felder.entwurfNummer
        Object.assign(this, felder)
        return
      }
      this.neueSitzungDatum = this.datumInEinerWoche
      this.neueSitzungTitel = typ.name || ''
      this.neueSitzungOrt = typ.standardOrt || ''
      this.neueSitzungZeitVon = typ.standardZeitVon || ''
      this.neueSitzungZeitBis = typ.standardZeitBis || ''
      this.neueSitzungBemerkungen = typ.zweck || ''
      this.neueSitzungTraktanden = (typ.traktanden || []).map(t => ({
        titel: t.titel || '',
        beschreibung: t.beschreibung || '',
      }))
      this.neueSitzungTeilnehmer = (typ.teilnehmer || []).map(p => ({
        art: p.art || 'eigeneFraktion',
        referenzId: p.referenzId || 0,
        referenzName: p.referenzName || '',
      }))
      this.neueSitzungVerknuepfungId = null
      this.neuerSitzungFehler = ''
    },
    async erstelleNeueSession() {
      if (!this.gewaehlterTyp || !this.neueSitzungDatum || this.neuerSitzungLaden) return
      const typId = this.gewaehlterTyp.id
      const verknuepfungId = this.neueSitzungVerknuepfungId
      const entwurfNummer = this.sitzungsentwurfNummer
      const anfrageNummer = ++this.sitzungErstellNummer
      const istAktuell = () => this.gewaehlterTyp?.id === typId
        && this.sitzungsentwurfNummer === entwurfNummer && this.sitzungErstellNummer === anfrageNummer
      this.neuerSitzungLaden = true
      this.neuerSitzungFehler = ''
      try {
        const { data } = await axios.post(generateUrl('/apps/parlwin/sitzungen'), {
          typId,
          datum:       this.neueSitzungDatum,
          titel:       this.neueSitzungTitel,
          ort:         this.neueSitzungOrt,
          zeitVon:     this.neueSitzungZeitVon,
          zeitBis:     this.neueSitzungZeitBis,
          bemerkungen: this.neueSitzungBemerkungen,
          traktanden:  this.neueSitzungTraktanden,
          teilnehmer:  this.neueSitzungTeilnehmer,
        })
        let neueSitzung = data
        let verknuepftMitAnderer = false
        // Optional mit einer bestehenden Sitzung verknüpfen (gemeinsame Sicht).
        if (verknuepfungId) {
          try {
            const { data: verknuepft } = await axios.post(
              generateUrl(`/apps/parlwin/sitzungen/${data.id}/verknuepfen`),
              { zielId: verknuepfungId },
            )
            neueSitzung = verknuepft || data
            verknuepftMitAnderer = true
          } catch (e) {
            showError('Die Sitzung wurde erstellt. Die Verknüpfung ist fehlgeschlagen: ' + (e?.response?.data?.fehler || e?.message || ''))
          }
        }
        this.sitzungen.push(neueSitzung)
        this.sitzungen.sort((a, b) => (a.datum || '').localeCompare(b.datum || ''))
        // Die andere Sitzung trägt jetzt dieselbe Verknüpfung.
        if (verknuepftMitAnderer) { this.ladeSitzungen(false) }
        this.sitzungNotizenNs[neueSitzung.id] = []
        this.offeneSitzungen.push(neueSitzung.id)
        this.ladeTraktandenIndex()
        await this.ladeTraktandenFuerSitzung(neueSitzung.id)
        if (this.sitzungsentwuerfe[typId]?.entwurfNummer === entwurfNummer) delete this.sitzungsentwuerfe[typId]
        if (istAktuell()) {
          this.neuerSitzungLaden = false
          this.gewaehlterTyp = null
        }
      } catch (e) {
        const meldung = e?.response?.data?.fehler || e?.message || 'Unbekannter Fehler'
        if (istAktuell()) this.neuerSitzungFehler = 'Die Sitzung konnte nicht erstellt werden: ' + meldung
        showError('Die Sitzung konnte nicht erstellt werden: ' + meldung)
        console.error('Fehler beim Erstellen der Sitzung:', e)
      } finally {
        if (istAktuell()) this.neuerSitzungLaden = false
      }
    },
    onArtChange(p) {
      p.referenzId = 0
      p.referenzName = ''
      if (p.art === 'ncGruppe' && !this.ncGruppen.length) this.ladeNcGruppen()
      if (p.art === 'ncUser' && !this.ncUser.length) this.ladeNcUser()
    },
    async ladeNcGruppen() {
      this.ncGruppenLaden = true
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/sitzungstypen/nc/groups'))
        this.ncGruppen = Array.isArray(data) ? data : []
      } catch (e) {
        this.ncGruppen = []
      } finally {
        this.ncGruppenLaden = false
      }
    },
    async ladeNcUser() {
      this.ncUserLaden = true
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/sitzungstypen/nc/users'), { params: { limit: 100 } })
        this.ncUser = Array.isArray(data) ? data : []
      } catch (e) {
        this.ncUser = []
      } finally {
        this.ncUserLaden = false
      }
    },
    teilnehmerLabel(p) {
      const artLabel = {
        eigeneFraktion: 'Eigene Fraktion',
        fraktion: 'Fraktion',
        kommission: 'Kommission',
        rolle: 'Rolle',
        mitglied: 'Mitglied',
        ncGruppe: 'Nextcloud-Gruppe',
        ncUser: 'Nextcloud-Benutzer',
      }
      const prefix = artLabel[p.art] || p.art
      return p.referenzName ? `${prefix}: ${p.referenzName}` : prefix
    },
    dragStart(idx) {
      this.dragSrcIdx = idx
    },
    dragDrop(targetIdx, liste) {
      if (this.dragSrcIdx === null || this.dragSrcIdx === targetIdx) return
      const arr = this[liste]
      const moved = arr.splice(this.dragSrcIdx, 1)[0]
      arr.splice(targetIdx, 0, moved)
      this.dragSrcIdx = null
      this.dragOverIdx = null
    },
    vollerName,
    personKey,
    async ladeSitzungen(zeigeLaden = true) {
      // Hintergrundaktualisierungen lassen die Liste eingeblendet und gleichen
      // die vorhandenen Objekte über mergeSitzungen ab.
      if (zeigeLaden) this.laden = true
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/sitzungen'), {
          params: { limit: 100 },
        })
        this.mergeSitzungen(Array.isArray(data) ? data : [])
      } catch (e) {
        console.error('Fehler beim Laden der Sitzungen:', e)
      } finally {
        if (zeigeLaden) this.laden = false
      }
    },
    // Gleicht den Bestand unter Erhalt vorhandener Objekte nach Möglichkeit ab.
    mergeSitzungen(neu) {
      listeAbgleichen(this.sitzungen, neu)
    },
    async toggleSitzung(id) {
      if (this.offeneSitzungen.includes(id)) {
        this.offeneSitzungen = this.offeneSitzungen.filter(i => i !== id)
      } else {
        this.offeneSitzungen.push(id)
        await this.ladeSitzungNotizen(id)
        await this.ladeTraktandenFuerSitzung(id)
        await this.ladeVerknuepfteSitzungen(id)
        await this.ladeGeschaefteAlle()
        await this.ladeVerknuepfteGeschaefte(id)
        await this.ladeVorstoesseAlle()
        await this.ladeVerknuepfteVorstoesse(id)
      }
    },
    async ladeVerknuepfteGeschaefte(id) {
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/sitzungen/${id}/geschaefte`))
        this.verknuepfteGeschaeftIds = { ...this.verknuepfteGeschaeftIds, [id]: (data && data.geschaeftIds) || [] }
      } catch (e) {
        this.verknuepfteGeschaeftIds = { ...this.verknuepfteGeschaeftIds, [id]: [] }
      }
    },
    // Die Geschäfte kommen aus der Liste, die die Ansichten teilen (F150):
    // Aufklappen einer Sitzung lädt sie nur beim ersten Mal.
    async ladeGeschaefteAlle() {
      await this.bestand.laden()
      this.geschaefteUebernehmen()
    },
    async geschaefteErneutLaden() {
      await this.bestand.laden({ neu: true })
      this.geschaefteUebernehmen()
    },
    geschaefteUebernehmen() {
      listeAbgleichen(this.geschaefteAlle, this.bestand.zustand.geschaefte)
    },
    // Was die Maske gespeichert hat, kommt in den Traktanden der offenen
    // Sitzungen neu, auf denen das Geschäft steht; die geteilte Liste lädt die Maske.
    geschaeftGespeichert(id) {
      this.sitzungenMitGeschaeft(id).forEach((sid) => this.ladeTraktandenFuerSitzung(sid, true, true))
    },
    // Die Maske meldet die Sitzungsnotizen, die die Zeile des Traktandums zeigt.
    sitzungsnotizenUebernehmen(geschaeftId, liste) {
      this.sitzungsnotizen = { ...this.sitzungsnotizen, [geschaeftId]: liste }
    },
    // Die offenen Sitzungen, auf denen dieses Geschäft als Traktandum steht.
    sitzungenMitGeschaeft(geschaeftId) {
      return this.offeneSitzungen
        .filter((sid) => (this.traktanden[sid] || []).some((t) => this.geschaeftIdVon(t) === geschaeftId))
    },
    // Geschäfte heissen für den Leser immer bei ihrer Nummer des Parlaments und
    // ihrem Titel; die Zeilennummer der Datenbank sagt ihm nichts.
    geschaeftTitel(geschaeftId) {
      const g = this.geschaefteAlle.find(x => x.id === geschaeftId)
      return g ? `${g.nummer || ''} ${g.titel || ''}`.trim() : 'Unbekanntes Geschäft'
    },
    geschaefteOptionenFuer(sitzungId) {
      const verknuepft = new Set(this.verknuepfteGeschaeftIds[sitzungId] || [])
      // Zur Auswahl stehen noch nicht verknüpfte, hängige Geschäfte.
      return this.geschaefteAlle
        .filter(g => !verknuepft.has(g.id) && !istErledigt(g))
        .map(g => ({ id: g.id, label: `${g.nummer || ''} ${g.titel || ''}`.trim() }))
    },
    geschaeftAusgewaehlt(sitzungId, opt) {
      if (opt && opt.id) this.verlinkeGeschaeftMitSitzung(sitzungId, opt.id)
    },
    async verlinkeGeschaeftMitSitzung(sitzungId, geschaeftId) {
      try {
        const { data } = await axios.post(generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/geschaefte`), { geschaeftId })
        this.verknuepfteGeschaeftIds = { ...this.verknuepfteGeschaeftIds, [sitzungId]: (data && data.geschaeftIds) || [] }
      } catch (e) {
        showError('Das Geschäft konnte nicht verknüpft werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    async todoZuDeck(sitzung) {
      const titel = (this.neuesTodoText[sitzung.id] || '').trim()
      if (!titel) return
      try {
        await axios.post(generateUrl(`/apps/parlwin/sitzungen/${sitzung.id}/todo`), {
          titel,
          beschreibung: `Aus Sitzung: ${sitzung.titel} (${sitzung.datum})`,
        })
        this.neuesTodoText = { ...this.neuesTodoText, [sitzung.id]: '' }
      } catch (e) {
        showError('Die Aufgabe konnte nicht zu Deck hinzugefügt werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    async entlinkeGeschaeftVonSitzung(sitzungId, geschaeftId) {
      try {
        const { data } = await axios.delete(generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/geschaefte/${geschaeftId}`))
        this.verknuepfteGeschaeftIds = { ...this.verknuepfteGeschaeftIds, [sitzungId]: (data && data.geschaeftIds) || [] }
      } catch (e) {
        showError('Die Verknüpfung konnte nicht gelöst werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    // --- Verknüpfte Vorstösse (eigene und fremde), analog zu den Geschäften ---
    async ladeVorstoesseAlle() {
      if (this.vorstoesseAlle.length) return
      try {
        const { data } = await axios.get(generateUrl('/apps/parlwin/vorstoesse'))
        this.vorstoesseAlle = Array.isArray(data) ? data : []
      } catch (e) {
        this.vorstoesseAlle = []
      }
    },
    async ladeVerknuepfteVorstoesse(id) {
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/sitzungen/${id}/vorstoesse`))
        this.verknuepfteVorstossIds = { ...this.verknuepfteVorstossIds, [id]: (data && data.vorstossIds) || [] }
      } catch (e) {
        this.verknuepfteVorstossIds = { ...this.verknuepfteVorstossIds, [id]: [] }
      }
    },
    vorstossTitel(vorstossId) {
      const v = this.vorstoesseAlle.find(x => x.id === vorstossId)
      // Ein Vorstoss heisst bei seinem Titel; die Zeilennummer der Datenbank
      // sagt dem Leser nichts.
      if (!v) return 'Unbekannter Vorstoss'
      const herkunft = v.herkunft === 'fremde' ? 'fremd' : 'eigen'
      return `${v.titel || ''} (${v.art || herkunft})`.trim()
    },
    vorstoesseOptionenFuer(sitzungId) {
      const verknuepft = new Set(this.verknuepfteVorstossIds[sitzungId] || [])
      return this.vorstoesseAlle
        .filter(v => !v.geloescht && !verknuepft.has(v.id))
        .map(v => ({ id: v.id, label: `${v.titel || ''} (${v.art || (v.herkunft === 'fremde' ? 'fremd' : 'eigen')})`.trim() }))
    },
    vorstossAusgewaehlt(sitzungId, opt) {
      if (opt && opt.id) this.verlinkeVorstossMitSitzung(sitzungId, opt.id)
    },
    async verlinkeVorstossMitSitzung(sitzungId, vorstossId) {
      try {
        const { data } = await axios.post(generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/vorstoesse`), { vorstossId })
        this.verknuepfteVorstossIds = { ...this.verknuepfteVorstossIds, [sitzungId]: (data && data.vorstossIds) || [] }
      } catch (e) {
        showError('Der Vorstoss konnte nicht verknüpft werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    async entlinkeVorstossVonSitzung(sitzungId, vorstossId) {
      try {
        const { data } = await axios.delete(generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/vorstoesse/${vorstossId}`))
        this.verknuepfteVorstossIds = { ...this.verknuepfteVorstossIds, [sitzungId]: (data && data.vorstossIds) || [] }
      } catch (e) {
        showError('Die Verknüpfung konnte nicht gelöst werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    async ladeVerknuepfteSitzungen(id) {
      const sitzung = this.sitzungen.find(s => s.id === id)
      if (!sitzung || !sitzung.verknuepfungId) {
        this.verknuepfteSitzungen = { ...this.verknuepfteSitzungen, [id]: [] }
        return
      }
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/sitzungen/${id}/verknuepft`))
        const andere = (Array.isArray(data) ? data : []).filter(s => s.id !== id)
        this.verknuepfteSitzungen = { ...this.verknuepfteSitzungen, [id]: andere }
        // Notizen verknüpfter Sitzungen für die schreibgeschützte Anzeige nachladen.
        for (const vs of andere) { this.ladeSitzungNotizen(vs.id) }
      } catch (e) {
        this.verknuepfteSitzungen = { ...this.verknuepfteSitzungen, [id]: [] }
      }
    },
    async entkoppleSitzung(sitzung) {
      try {
        const { data } = await axios.post(generateUrl(`/apps/parlwin/sitzungen/${sitzung.id}/entkoppeln`))
        sitzung.verknuepfungId = (data && data.verknuepfungId) || null
        this.verknuepfteSitzungen = { ...this.verknuepfteSitzungen, [sitzung.id]: [] }
        // Auch die andere Sitzung ist jetzt entkoppelt.
        this.ladeSitzungen(false)
      } catch (e) {
        showError('Die Sitzungsverknüpfung konnte nicht gelöst werden: ' + (e?.response?.data?.fehler || e?.message || ''))
      }
    },
    /**
     * Lädt die Traktanden einer Sitzung und beim ersten Öffnen ihre Notizen.
     * Nach einem Ereignis
     * (`hintergrund`) lädt nur die Liste nach: Die angezeigte Tabelle bleibt
     * stehen und wird danach an Ort und Stelle angeglichen; die Notizen der
     * Traktanden, die schon dastanden, kommen über ihr eigenes Ereignis, die
     * eines neuen Traktandums gleich mit.
     */
    async ladeTraktandenFuerSitzung(sitzungId, force = false, hintergrund = false) {
      if (this.traktanden[sitzungId] && !force) return
      const nummer = (this.traktandenLadeNummern[sitzungId] || 0) + 1
      this.traktandenLadeNummern[sitzungId] = nummer
      const vorhanden = Array.isArray(this.traktanden[sitzungId])
      const bekannt = new Set(vorhanden ? this.traktanden[sitzungId].map((t) => t.id) : [])
      if (!hintergrund && !vorhanden) this.ladenTraktanden = { ...this.ladenTraktanden, [sitzungId]: true }
      try {
        const { data } = await axios.get(
          generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/traktanden`)
        )
        if (nummer !== this.traktandenLadeNummern[sitzungId]) return
        const liste = Array.isArray(data) ? data : []
        if (vorhanden) {
          listeAbgleichen(this.traktanden[sitzungId], liste)
        } else {
          this.traktanden = { ...this.traktanden, [sitzungId]: liste }
        }
        const notizen = { ...this.traktandumNotizen }
        liste.forEach(t => {
          notizen[t.id] = this.parseNotizen(t.notizen)
          if (hintergrund && bekannt.has(t.id)) return
          // Für verknüpfte Geschäfte die am Geschäft haftenden Sitzungsnotizen laden;
          // für geschäftslose Traktanden die am Traktandum haftenden Notizen.
          const gid = this.geschaeftIdVon(t)
          if (gid > 0) { this.ladeSitzungsnotizen(gid) } else { this.ladeTraktandumNotizen(sitzungId, t.id) }
        })
        this.traktandumNotizen = notizen
      } catch (e) {
        if (nummer !== this.traktandenLadeNummern[sitzungId]) return
        console.error('Fehler beim Laden der Traktanden:', e)
      } finally {
        if (nummer === this.traktandenLadeNummern[sitzungId]) this.ladenTraktanden = { ...this.ladenTraktanden, [sitzungId]: false }
      }
    },
    handleRealtimeEvent(event) {
      // Die geteilte Liste der Geschäfte bekommt ihre Ereignisse von App.vue.
      if (this.eigenerBestand) { this.bestand.ereignis(event) }
      if (this.ereignisAnnehmen) {
        this.ereignisAnnehmen(event)
      } else {
        this.ereignisseVerarbeiten([event])
      }
    },
    /**
     * Eine Runde gebündelter Ereignisse anderer Fenster: Geladen wird nur, was
     * sich geändert hat, und jedes nur einmal je Runde.
     * - eine Notiz an einem Traktandum ohne Geschäft: nur dessen Notizen;
     * - eine Notiz an einer Sitzung: nur deren Notizen;
     * - eine Aktion an einem Geschäft: nur dessen Sitzungsnotizen, und nur wenn
     *   es auf einer offenen Sitzung steht;
     * - geänderte Stammdaten eines Geschäfts: die Traktanden der offenen
     *   Sitzungen, auf denen es steht, im Hintergrund;
     * - geänderte Felder eines Traktandums: die Traktanden seiner Sitzung, im
     *   Hintergrund.
     * Eine zugeklappte Sitzung lädt nichts: Betrifft sie ein Ereignis, fallen
     * ihre geladenen Traktanden weg, und das nächste Aufklappen lädt sie neu.
     */
    ereignisseVerarbeiten(ereignisse) {
      let sitzungslisteNeu = false
      const sitzungNotizen = new Set()
      const traktandenNeu = new Set()
      const traktandumNotizen = new Map()
      const geschaeftNotizen = new Set()
      const verwerfen = new Set()
      const offen = (sid) => sid > 0 && this.offeneSitzungen.includes(sid)
      const zugeklappt = () => Object.keys(this.traktanden).map(Number).filter((sid) => !offen(sid))
      // Die zugeklappten Sitzungen, auf denen dieses Geschäft steht, verwerfen ihre Traktanden.
      const zugeklappteVerwerfen = (gid) => zugeklappt()
        .filter((sid) => this.traktanden[sid].some((t) => this.geschaeftIdVon(t) === gid))
        .forEach((sid) => verwerfen.add(sid))
      // Ein Geschäft mit geänderten Angaben: Zugeklappte Sitzungen verwerfen ihre
      // Traktanden, offene laden sie im Hintergrund.
      const geschaeftGeaendert = (gid) => {
        zugeklappteVerwerfen(gid)
        this.sitzungenMitGeschaeft(gid).forEach((sid) => traktandenNeu.add(sid))
      }
      for (const event of ereignisse) {
        const type = event?.type || ''
        const p = event?.payload || {}
        const id = Number(p.id || 0)
        if (ABGLEICH_ENDE.includes(type)) {
          if (type === 'sync.completed') { sitzungslisteNeu = true }
          // Der Abgleich nennt die Geschäfte, die er bis zu seinem Ende geändert hat (F150).
          if (Array.isArray(p.geschaeftIds)) { p.geschaeftIds.map(Number).filter((gid) => gid > 0).forEach(geschaeftGeaendert) }
        } else if (type === 'sitzungen.updated') {
          if (p.aktionTyp === 'notiz' && id > 0) { sitzungNotizen.add(id) } else { sitzungslisteNeu = true }
        } else if (type === 'traktanden.updated') {
          const sid = Number(p.sitzungId || 0)
          if (!offen(sid)) {
            if (sid > 0) { verwerfen.add(sid) }
            continue
          }
          if (p.aktionTyp === 'notiz' && id > 0) { traktandumNotizen.set(id, sid) } else { traktandenNeu.add(sid) }
        } else if (type === 'geschaefte.updated' || type === 'geschaefte.action') {
          if (id <= 0) {
            this.offeneSitzungen.forEach((sid) => traktandenNeu.add(sid))
            zugeklappt().forEach((sid) => verwerfen.add(sid))
            continue
          }
          if (type === 'geschaefte.action' && p.aktionTyp === 'sitzungsnotiz') {
            zugeklappteVerwerfen(id)
            if (this.sitzungenMitGeschaeft(id).length) { geschaeftNotizen.add(id) }
          } else {
            geschaeftGeaendert(id)
          }
        }
      }
      if (verwerfen.size) {
        const rest = { ...this.traktanden }
        verwerfen.forEach((sid) => {
          delete rest[sid]
          this.traktandenLadeNummern[sid] = (this.traktandenLadeNummern[sid] || 0) + 1
          this.ladenTraktanden = { ...this.ladenTraktanden, [sid]: false }
        })
        this.traktanden = rest
      }
      // Mit der Liste der Sitzungen kommen die Traktanden für Filter und Suche.
      if (sitzungslisteNeu) {
        this.ladeSitzungen(false)
        this.ladeTraktandenIndex()
      }
      sitzungNotizen.forEach((sid) => this.ladeSitzungNotizen(sid))
      traktandenNeu.forEach((sid) => this.ladeTraktandenFuerSitzung(sid, true, true))
      traktandumNotizen.forEach((sid, tid) => this.ladeTraktandumNotizen(sid, tid))
      geschaeftNotizen.forEach((gid) => this.ladeSitzungsnotizen(gid))
    },
    parseNotizen,
    parseTraktandumNotizen(tId) {
      return this.traktandumNotizen[tId] || []
    },
    // Geschäft-ID eines Traktandums (0, wenn kein Geschäft verknüpft ist).
    geschaeftIdVon(t) {
      return Number(t?.geschaeftId || t?.geschaeft?.id || 0)
    },
    // Lädt die am Geschäft haftenden Sitzungsnotizen (kategorie «sitzungsnotiz»).
    // Sie erscheinen so an jeder Sitzung, an der das Geschäft als Traktandum hängt.
    async ladeSitzungsnotizen(geschaeftId) {
      const gid = Number(geschaeftId || 0)
      if (gid <= 0) return
      try {
        const { data } = await axios.get(
          generateUrl(`/apps/parlwin/geschaefte/${gid}/notizen`),
          { params: { kategorie: 'sitzungsnotiz' } }
        )
        this.sitzungsnotizen = { ...this.sitzungsnotizen, [gid]: Array.isArray(data) ? data : [] }
      } catch (e) {
        this.sitzungsnotizen = { ...this.sitzungsnotizen, [gid]: [] }
      }
    },
    // Lädt Notizen eines geschäftslosen Traktandums über den gemeinsamen NotizService.
    async ladeTraktandumNotizen(sitzungId, traktandumId) {
      const tid = Number(traktandumId || 0)
      if (tid <= 0) return
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/traktanden/${tid}/notizen`))
        this.traktandumNotizenNs = { ...this.traktandumNotizenNs, [tid]: Array.isArray(data) ? data : [] }
      } catch (e) {
        this.traktandumNotizenNs = { ...this.traktandumNotizenNs, [tid]: [] }
      }
    },
    // Eine in der Aktionszeitleiste der Traktandenliste wiederhergestellte
    // Sitzungsnotiz zurück in die Notizliste übernehmen (geloescht=false).
    onSitzungsnotizWiederhergestellt(geschaeftId, data) {
      const gid = Number(geschaeftId || 0)
      if (gid <= 0 || !data?.id) return
      const liste = this.sitzungsnotizen[gid] || []
      const idx = liste.findIndex(a => a.id === data.id)
      if (idx < 0) return
      const kopie = [...liste]
      kopie[idx] = data
      this.sitzungsnotizen = { ...this.sitzungsnotizen, [gid]: kopie }
    },
    // Die Traktanden einer aufgeklappten Sitzung, die Filter und Suche
    // treffen. Passt die Sitzung selbst zur Suche, bleibt jedes Traktandum,
    // das den Filter erfüllt.
    gefilterteTraktanden(sitzungId) {
      const liste = (this.traktanden[sitzungId] || []).filter((t) => this.traktandumPasstFilter(t))
      if (!this.suchbegriff || this.sitzungenSelbstGetroffen.has(sitzungId)) return liste
      return liste.filter((t) => this.traktandumTrifftSuche(t))
    },
    // Budgetjahr, wenn die (Parlaments-)Sitzung das Budget traktandiert hat (F93):
    // aus einem Traktandum-Titel «Budget <Jahr>». 0, wenn kein Budget traktandiert.
    budgetJahrFuerSitzung(sitzungId) {
      const sitzung = this.sitzungen.find(s => s.id === sitzungId)
      if (!sitzung || sitzung.typId > 0) { return 0 }
      for (const t of (this.traktanden[sitzungId] || [])) {
        const m = String((t.geschaeft?.titel || t.titel) || '').match(/Budget\s*(20\d\d)/i)
        if (m) { return Number(m[1]) }
      }
      return 0
    },
    async speichereTraktandumNotizen(traktandum, notizen) {
      const tId = traktandum.id
      const liste = Array.isArray(notizen) ? notizen : []
      this.traktandumNotizen = { ...this.traktandumNotizen, [tId]: liste }
      const sitzungId = traktandum.sitzungId
      try {
        await axios.put(
          generateUrl(`/apps/parlwin/sitzungen/${sitzungId}/traktanden/${traktandum.id}`),
          { notizen: JSON.stringify(liste) }
        )
      } catch (e) {
        console.error('Fehler beim Speichern der Traktandum-Notizen:', e)
      }
    },
    // Lädt die Startliste der Sitzungsnotizen über den gemeinsamen NotizService.
    // NotizenListe speichert über sitzungen/{id}/notizen direkt.
    async ladeSitzungNotizen(id) {
      const sid = Number(id || 0)
      if (sid <= 0) return
      try {
        const { data } = await axios.get(generateUrl(`/apps/parlwin/sitzungen/${sid}/notizen`))
        this.sitzungNotizenNs = { ...this.sitzungNotizenNs, [sid]: Array.isArray(data) ? data : [] }
      } catch (e) {
        this.sitzungNotizenNs = { ...this.sitzungNotizenNs, [sid]: [] }
      }
    },
    zustaendigOptionenFuer(geschaeft) {
      const zust = Array.isArray(geschaeft.zustaendigkeiten) ? geschaeft.zustaendigkeiten : []
      return zust.map((z) => {
        const treffer = this.zustaendigeOptionenFuerSelect.find((o) => o.value === z.personKey)
        return treffer || { label: z.personName || z.personKey, value: z.personKey, mitglied: null }
      })
    },
    beschlussOptionenFuer(geschaeft) {
      const erlaubt = Array.isArray(geschaeft.erlaubteBeschluesse) ? geschaeft.erlaubteBeschluesse : []
      return erlaubt.map((b) => ({ label: b.label || b.code, value: b.code }))
    },
    beschlussOptionFuer(geschaeft) {
      const code = geschaeft.letzterBeschluss?.aktionCode || ''
      if (!code) return null
      const optionen = this.beschlussOptionenFuer(geschaeft)
      return optionen.find((o) => o.value === code) || { label: geschaeft.letzterBeschluss?.titel || code, value: code }
    },
    async aenderungZustaendig(geschaeft, sitzungId, optionen) {
      const optList = Array.isArray(optionen) ? optionen : (optionen ? [optionen] : [])
      const keys = optList.map((o) => o.value).filter(Boolean)
      const vorhandeneHaupt = (geschaeft.zustaendigkeiten || []).find((z) => z.istHaupt)?.personKey || ''
      const haupt = keys.includes(vorhandeneHaupt) ? vorhandeneHaupt : (keys[0] || '')
      const payload = keys.map((key) => {
        const member = this.mitglieder.find((m) => this.personKey(m) === key)
        const fallback = optList.find((o) => o.value === key)
        return {
          mitgliedExternId: member?.externId || member?.extern_id || '',
          personName: member ? this.vollerName(member) : (fallback?.label || ''),
        }
      })
      try {
        await axios.put(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}`), {
          zustaendigkeiten: payload,
          haupt_person_key: haupt,
        })
        await this.traktandenMitGeschaeftNachladen(geschaeft.id, sitzungId)
        await this.bestand.nachladen([geschaeft.id])
      } catch (fehler) {
        console.error('Fehler beim Speichern der Zuständigkeit:', fehler)
      }
    },
    async aenderungBeschluss(geschaeft, sitzungId, option) {
      const code = option?.value || ''
      try {
        if (code) {
          await axios.post(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}/beschluesse`), { code, text: '' })
        } else {
          await axios.delete(generateUrl(`/apps/parlwin/geschaefte/${geschaeft.id}/beschluesse`))
        }
        await this.traktandenMitGeschaeftNachladen(geschaeft.id, sitzungId)
        await this.bestand.nachladen([geschaeft.id])
      } catch (fehler) {
        console.error('Fehler beim Speichern des Beschlusses:', fehler)
      }
    },
    // Nach einer Änderung in der Zeile laden die Traktanden dieser Sitzung und
    // jeder weiteren offenen Sitzung mit demselben Geschäft im Hintergrund.
    async traktandenMitGeschaeftNachladen(geschaeftId, sitzungId) {
      const sitzungen = new Set([sitzungId, ...this.sitzungenMitGeschaeft(geschaeftId)])
      await Promise.all([...sitzungen].map((sid) => this.ladeTraktandenFuerSitzung(sid, true, true)))
    },
    // F115: Die Zeile öffnet das Geschäft. Links und andere Bedienelemente
    // behalten ihre eigene Aktion, geprüft am tatsächlichen Klickziel.
    oeffneGeschaeft(traktandum, sitzung, event) {
      if (event && event.target && event.target.closest('a, button, input, select, textarea, label')) { return }
      const id = Number(traktandum?.geschaeftId || traktandum?.geschaeft?.id || 0)
      if (id > 0) {
        this.ausgewaehlteGeschaeftId = id
        this.ausgewaehltesGeschaeftTraktandumKontext = sitzung ? {
          sitzungId: sitzung.id,
          sitzungDatum: sitzung.datum,
          sitzungTitel: sitzung.titel,
          traktandumNummer: traktandum.nummer,
          notizen: this.traktandumNotizen[traktandum.id] || [],
        } : null
      }
    },
    schliesseGeschaeft() {
      this.ausgewaehlteGeschaeftId = null
      this.ausgewaehltesGeschaeftTraktandumKontext = null
    },
    // Ein Verweis in der Maske öffnet ein anderes Geschäft, ohne Traktandum.
    geschaeftOeffnen(id) {
      this.ausgewaehltesGeschaeftTraktandumKontext = null
      this.ausgewaehlteGeschaeftId = id
    },
    async sprungZuSitzung(sitzungId) {
      this.schliesseGeschaeft()
      if (!sitzungId) return
      if (!this.offeneSitzungen.includes(sitzungId)) {
        this.offeneSitzungen.push(sitzungId)
        await this.ladeTraktandenFuerSitzung(sitzungId)
      }
      await this.$nextTick()
      document.getElementById('pw-sitzung-' + sitzungId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    istVergangen(datum) {
      if (!datum) return false
      return datum < new Date().toISOString().slice(0, 10)
    },
    formatieredatum(datum) {
      return formatiereDatum(datum, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    },
    // Beschriftung des Protokoll-Links am Traktandum (F115): «Protokoll» und das
    // Datum der Sitzung, die es protokolliert.
    protokollBeschriftung(protokoll) {
      const datum = (protokoll && protokoll.datum) || ''
      if (!datum) return 'Protokoll'
      const [jahr, monat, tag] = datum.split('-')
      return `Protokoll ${tag}.${monat}.${jahr}`
    },
    formatieredatumKurz(datum) {
      return formatiereDatum(datum, { day: '2-digit', month: '2-digit', year: '2-digit' })
    },
    statusKlasse(status) {
      if (!status) return ''
      const s = status.toLowerCase()
      if (s.includes('pendent') || s.includes('offen') || s.includes('laufend')) return 'offen'
      if (s.includes('erledigt') || s.includes('abgeschlossen') || s.includes('aufgehoben')) return 'erledigt'
      if (s.includes('abgelehnt') || s.includes('zurückgezogen')) return 'abgelehnt'
      return 'neutral'
    },
  },
}
</script>

<style scoped>
/* Der gemeinsame Dialoghintergrund wird über .pw-modal-overlay global gestaltet. */

.pw-neue-sitzung-form {
  background: var(--color-main-background);
  border-radius: var(--border-radius-large);
  padding: 1.5rem;
  min-width: 320px;
  max-width: 480px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.pw-neue-sitzung-form-gross {
  max-width: 660px;
  max-height: 90vh;
  overflow-y: auto;
}

/* Das Titelfeld verwendet die globale Gestaltung wie der bearbeitbare Geschäftstitel. */

.pw-form-divider {
  border: none;
  border-top: 1px solid var(--color-border-dark);
  margin: 0.25rem 0;
}

.pw-form-zeile {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.pw-form-zeile-oben {
  align-items: flex-start;
}

.pw-form-ikon {
  font-size: 1.1em;
  min-width: 1.5em;
  text-align: center;
  flex-shrink: 0;
}

.pw-form-von-bis {
  display: flex;
  gap: 12px;
  flex: 1;
}

.pw-form-label-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-weight: 500;
  flex: 1;
}

.pw-form-feld {
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius);
  padding: 0.35em 0.6em;
  background: var(--color-main-background);
  color: var(--color-main-text);
  font-size: 0.95em;
}

.pw-form-feld:focus {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

.pw-form-feld-flex {
  flex: 1;
  min-width: 0;
}

.pw-form-feld-zeit {
  width: 6.5em;
}

.pw-form-textarea {
  flex: 1;
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius);
  padding: 0.4em 0.6em;
  background: var(--color-main-background);
  color: var(--color-main-text);
  font-size: 0.95em;
  resize: vertical;
  min-height: 4em;
  font-family: inherit;
}

.pw-form-textarea:focus {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}

.pw-form-traktanden {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.pw-form-traktanden-kopf {
  font-weight: 600;
  font-size: 0.9em;
  color: var(--color-text-lighter);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 0.2rem;
}

.pw-form-traktandum {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.pw-form-traktandum.pw-drag-over {
  outline: 2px solid var(--color-primary);
  border-radius: var(--border-radius);
}

.pw-form-drag-handle {
  cursor: grab;
  color: var(--color-text-lighter);
  flex-shrink: 0;
  user-select: none;
}

.pw-form-teilnehmer {
  flex: 1;
}

.pw-form-teilnehmer-zeile {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.3rem;
}

.pw-form-teilnehmer-hinweis {
  color: var(--color-text-lighter);
  font-size: 0.9em;
  flex: 1;
}

.pw-form-traktandum-nr {
  min-width: 1.5em;
  font-weight: 600;
  text-align: right;
  flex-shrink: 0;
  color: var(--color-text-lighter);
}

.pw-form-del-btn {
  border: none;
  background: transparent;
  color: var(--color-text-lighter);
  cursor: pointer;
  padding: 0.2em 0.4em;
  border-radius: var(--border-radius);
  flex-shrink: 0;
}

.pw-form-del-btn:hover {
  color: var(--color-error);
  background: var(--color-background-hover);
}

.pw-neue-sitzung-fehler {
  color: var(--color-error);
  font-size: 0.9em;
}

.pw-neue-sitzung-aktionen {
  display: flex;
  gap: 0.5rem;
  justify-content: flex-end;
}

/* Kennzeichnung und Zweck einer internen Sitzung. */
.pw-badge-intern {
  display: inline-block;
  font-size: 0.7em;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  background: var(--color-primary-light, #e8f0fe);
  color: var(--color-primary, #0082c9);
  border-radius: 3px;
  padding: 0.1em 0.45em;
  vertical-align: middle;
  margin-right: 0.4em;
}

.pw-sitzung-zweck {
  margin: 0.2em 0 0;
  font-size: 0.85em;
  color: var(--color-text-lighter);
  white-space: pre-wrap;
  max-height: 3.5em;
  overflow: hidden;
}

/* Vereinfachte Traktanden-Tabelle für interne Sitzungen */
.pw-tabelle-intern {
  width: 100%;
  border-collapse: collapse;
}

.pw-tabelle-intern th,
.pw-tabelle-intern td {
  padding: 0.4em 0.6em;
  text-align: left;
  border-bottom: 1px solid var(--color-border);
}

.pw-intern-traktandum-titel {
  font-weight: 500;
}

.pw-intern-traktandum-beschreibung {
  font-size: 0.85em;
  color: var(--color-text-lighter);
  margin-top: 0.15em;
}

/* Hinweis, dass diese Notiz am Geschäft haftet (nicht an der Sitzung) und daher
   an jeder Sitzung erscheint, an der das Geschäft als Traktandum hängt. */
.pw-sitzungsnotiz-hinweis {
  font-size: 0.8em;
  font-weight: 600;
  color: var(--color-text-lighter);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 0.3em;
}
</style>
