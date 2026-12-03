<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Service;

use OCA\ParliamentWinterthur\Db\Vorstoss;
use OCA\ParliamentWinterthur\Db\VorstossMapper;

/**
 * CRUD für politische Vorstösse.
 */
class VorstossService
{
    public const HERKUENFTE = ['eigene', 'fremde'];
    public const STATUS = ['neu', 'entwurf', 'bereit', 'eingereicht', 'erledigt', 'pausiert'];

    /** Objekt-Typ für den geteilten Notiz-Code. */
    private const OBJEKT_TYP = 'vorstoss';

    public function __construct(
        private readonly VorstossMapper $mapper,
        private readonly GeschaeftService $geschaeftService,
        private readonly NotizService $notizService,
        private readonly FraktionsarbeitService $fraktionsarbeitService,
    ) {
    }

    private function jetzt(): string
    {
        return (new \DateTime())->format('Y-m-d H:i:s');
    }

    /**
     * @return Vorstoss[]
     */
    public function alle(): array
    {
        return $this->mapper->findAll();
    }

    public function find(int $id): Vorstoss
    {
        return $this->mapper->find($id);
    }

    public function erstelle(array $daten): Vorstoss
    {
        $jetzt = $this->jetzt();
        $vorstoss = new Vorstoss();
        // ALLE Felder explizit setzen: der QBMapper schreibt beim INSERT nur
        // die per Setter markierten Felder — der INSERT darf nie davon
        // abhängen, welche Felder der Client mitschickt (NOT-NULL-Spalten
        // ohne DB-Default brächen ihn sonst).
        $this->uebernehmeFelder($vorstoss, array_merge([
            'titel' => '',
            'art' => '',
            'herkunft' => 'eigene',
            'status' => 'neu',
            'prioritaet' => '',
            'beschluss' => '',
            'zustaendigkeit' => '',
            'herkunftFraktion' => '',
            'ansprechpartner' => '',
            'inhalt' => '',
            'dokument' => '',
        ], $daten));
        $vorstoss->setNotizen('[]');
        $vorstoss->setGeschaeftId(0);
        $vorstoss->setGeloescht(false);
        $vorstoss->setErstelltAm($jetzt);
        $vorstoss->setAktualisiertAm($jetzt);
        return $this->mapper->insert($vorstoss);
    }

    public function aktualisiere(int $id, array $daten): Vorstoss
    {
        return $this->mitVerlauf($id, function (Vorstoss $vorstoss) use ($daten): Vorstoss {
            $this->uebernehmeFelder($vorstoss, $daten);
            $vorstoss->setAktualisiertAm($this->jetzt());
            return $this->mapper->update($vorstoss);
        });
    }

    public function loesche(int $id): void
    {
        $this->mitVerlauf($id, function (Vorstoss $vorstoss): Vorstoss {
            $vorstoss->setGeloescht(true);
            $vorstoss->setAktualisiertAm($this->jetzt());
            return $this->mapper->update($vorstoss);
        });
    }

    /**
     * Notizen laufen über den GETEILTEN Code (NotizService) — identisch zu den
     * Geschäfts-Notizen: Versionen, Soft-Delete, Undo. Kein eigener Notiz-Code.
     *
     * @return array<int, array<string, mixed>>
     */
    public function notizen(int $id): array
    {
        $this->mapper->find($id); // 404 wenn der Vorstoss nicht existiert
        return $this->notizService->liste(self::OBJEKT_TYP, $id);
    }

    /**
     * Notizen mehrerer Vorstösse gruppiert (für die Listen-Anreicherung, kein N+1).
     *
     * @param int[] $ids
     * @return array<int, array<int, array<string, mixed>>>
     */
    public function notizenGruppiert(array $ids): array
    {
        return $this->notizService->listeGruppiert(self::OBJEKT_TYP, $ids);
    }

    /**
     * Reichert Vorstoss-Entities für die API mit ihren Notizen («aktionen») an —
     * die shared NotizenListe-Komponente liest, wie beim Geschäft, «aktionen».
     *
     * @param Vorstoss[] $vorstoesse
     * @return array<int, array<string, mixed>>
     */
    public function mitNotizen(array $vorstoesse): array
    {
        $ids = array_map(static fn(Vorstoss $v): int => (int) $v->getId(), $vorstoesse);
        $notizen = $this->notizenGruppiert($ids);
        $aenderungen = $this->notizService->listeGruppiert(self::OBJEKT_TYP, $ids, 'aenderung');
        return array_map(
            static function (Vorstoss $v) use ($notizen, $aenderungen): array {
                $daten = $v->jsonSerialize();
                $daten['aktionen'] = array_merge($notizen[(int) $v->getId()] ?? [], $aenderungen[(int) $v->getId()] ?? []);
                usort($daten['aktionen'], static fn (array $a, array $b): int =>
                    [(string) ($b['erstelltAm'] ?? ''), (int) ($b['id'] ?? 0)] <=> [(string) ($a['erstelltAm'] ?? ''), (int) ($a['id'] ?? 0)]);
                return $daten;
            },
            $vorstoesse
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function notizHinzufuegen(int $id, string $text): array
    {
        $this->mapper->find($id);
        return $this->notizService->hinzufuegen(self::OBJEKT_TYP, $id, $text);
    }

    /**
     * @return array<string, mixed>
     */
    public function notizAktualisieren(int $id, int $aktionId, string $text): array
    {
        return $this->notizService->aktualisieren(self::OBJEKT_TYP, $id, $aktionId, $text);
    }

    public function notizLoeschen(int $id, int $aktionId): void
    {
        $this->notizService->loeschen(self::OBJEKT_TYP, $id, $aktionId);
    }

    /**
     * @return array<string, mixed>
     */
    public function notizWiederherstellen(int $id, int $aktionId): array
    {
        return $this->notizService->wiederherstellen(self::OBJEKT_TYP, $id, $aktionId);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function notizRevisionen(int $id, int $aktionId): array
    {
        return $this->notizService->revisionen(self::OBJEKT_TYP, $id, $aktionId);
    }

    /**
     * Verknüpft den Vorstoss mit einem Geschäft (schliesst ihn als «erledigt» ab)
     * und übernimmt die Priorität des Vorstosses ins Geschäft.
     */
    public function verknuepfen(int $id, int $geschaeftId): Vorstoss
    {
        return $this->mitVerlauf($id, function (Vorstoss $vorstoss) use ($geschaeftId): Vorstoss {
            $prio = (string) $vorstoss->getPrioritaet();
            $vorstoss->setGeschaeftId($geschaeftId);
            $vorstoss->setStatus('erledigt');
            $vorstoss->setAktualisiertAm($this->jetzt());
            $aktualisiert = $this->mapper->update($vorstoss);
            $prioritaetsAenderung = [];
            if ($geschaeftId > 0 && $prio !== '') {
                try {
                    $vorher = (string) $this->geschaeftService->eins($geschaeftId)->getPrioritaet();
                    $this->geschaeftService->aktualisiereInterneFelder($geschaeftId, ['prioritaet' => $prio]);
                    $prioritaetsAenderung = ['Priorität' => [$vorher, $prio]];
                } catch (\Throwable) {
                    // Die bestehende Verknüpfung bleibt auch bei fehlendem Geschäft erhalten.
                }
            }
            $this->fraktionsarbeitService->protokolliereAenderung($geschaeftId, $prioritaetsAenderung);
            return $aktualisiert;
        });
    }

    /** Speichert Daten und ihre Änderungsspur gemeinsam. */
    private function mitVerlauf(int $id, callable $speichern): Vorstoss {
        $aktualisiert = null;
        $this->mapper->transaktion(function () use ($id, $speichern, &$aktualisiert): void {
            $vorstoss = $this->mapper->find($id);
            $vorher = $vorstoss->jsonSerialize();
            $aktualisiert = $speichern($vorstoss);
            $nachher = $aktualisiert->jsonSerialize();
            $aenderungen = [];
            foreach ([
                'titel' => 'Titel', 'art' => 'Art', 'herkunft' => 'Herkunft', 'status' => 'Status',
                'prioritaet' => 'Priorität', 'beschluss' => 'Beschluss', 'zustaendigkeit' => 'Zuständigkeit',
                'herkunftFraktion' => 'Herkunft (fremde Fraktion)', 'ansprechpartner' => 'Ansprechpartner',
                'inhalt' => 'Inhalt', 'dokument' => 'Dokument', 'geschaeftId' => 'Geschäft', 'geloescht' => 'Gelöscht',
            ] as $feld => $bezeichnung) {
                if ($vorher[$feld] === $nachher[$feld]) continue;
                $text = static fn (mixed $wert): string => is_array($wert)
                    ? implode(', ', array_map(static fn (array $person): string => (string) ($person['name'] ?? $person['key'] ?? ''), $wert))
                    : (is_bool($wert) ? ($wert ? 'ja' : 'nein') : (string) $wert);
                $aenderungen[$bezeichnung] = [$text($vorher[$feld]), $text($nachher[$feld])];
            }
            $this->fraktionsarbeitService->protokolliereAenderung($id, $aenderungen, self::OBJEKT_TYP);
        });
        return $aktualisiert;
    }

    /**
     * @return Vorstoss[] Die mit einem Geschäft verknüpften Vorstösse.
     */
    public function fuerGeschaeft(int $geschaeftId): array
    {
        return $this->mapper->findByGeschaeft($geschaeftId);
    }

    /** Übernimmt nur erlaubte Felder; normalisiert Herkunft/Status auf gültige Werte. */
    private function uebernehmeFelder(Vorstoss $vorstoss, array $daten): void
    {
        if (array_key_exists('titel', $daten)) {
            $vorstoss->setTitel(trim((string) $daten['titel']));
        }
        if (array_key_exists('art', $daten)) {
            $vorstoss->setArt(trim((string) $daten['art']));
        }
        if (array_key_exists('herkunft', $daten)) {
            $herkunft = (string) $daten['herkunft'];
            $vorstoss->setHerkunft(in_array($herkunft, self::HERKUENFTE, true) ? $herkunft : 'eigene');
        }
        if (array_key_exists('status', $daten)) {
            $status = (string) $daten['status'];
            $vorstoss->setStatus(in_array($status, self::STATUS, true) ? $status : 'neu');
        }
        if (array_key_exists('prioritaet', $daten)) {
            $p = (string) $daten['prioritaet'];
            $vorstoss->setPrioritaet(in_array($p, ['', 'hoch', 'mittel', 'tief'], true) ? $p : '');
        }
        if (array_key_exists('beschluss', $daten)) {
            $vorstoss->setBeschluss(trim((string) $daten['beschluss']));
        }
        if (array_key_exists('zustaendigkeit', $daten)) {
            $vorstoss->setZustaendigkeit(self::personenJson($daten['zustaendigkeit']));
        }
        if (array_key_exists('herkunftFraktion', $daten)) {
            $vorstoss->setHerkunftFraktion(trim((string) $daten['herkunftFraktion']));
        }
        if (array_key_exists('ansprechpartner', $daten)) {
            $vorstoss->setAnsprechpartner(self::personenJson($daten['ansprechpartner']));
        }
        if (array_key_exists('inhalt', $daten)) {
            $vorstoss->setInhalt((string) $daten['inhalt']);
        }
        if (array_key_exists('dokument', $daten)) {
            $vorstoss->setDokument(trim((string) $daten['dokument']));
        }
    }

    /**
     * Normalisiert eine Personen-Liste zu JSON. Ein Array (vom Frontend) wird
     * JSON-kodiert; ein Plain-String (Legacy) wird als Ein-Personen-Liste
     * abgelegt; leer bleibt leer.
     */
    private static function personenJson(mixed $wert): string
    {
        if (is_array($wert)) {
            return $wert === [] ? '' : (string) json_encode(array_values($wert));
        }
        $text = trim((string) $wert);
        return $text === '' ? '' : (string) json_encode([['key' => '', 'name' => $text]]);
    }
}
