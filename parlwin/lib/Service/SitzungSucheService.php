<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Service;

use OCA\ParliamentWinterthur\Db\GeschaeftDokumentMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\IDBConnection;

/**
 * Was die Ansicht «Sitzungen» zum Filtern und Suchen vom Server braucht.
 *
 * Die Ansicht lädt Traktanden erst beim Aufklappen einer Sitzung. Filter und
 * Suche wirken aber über alle Sitzungen: Dafür liefert der Server die
 * Traktanden aller Sitzungen in knapper Form, und was der Browser nicht hat
 * (Notizen, Dokumenttext, verknüpfte Einträge, Dateinamen), sucht er selbst.
 */
class SitzungSucheService
{
    /** Ordner der Sitzungsdokumente im Fraktionsraum, darunter je Jahr ein Ordner. */
    private const SITZUNGS_UNTERORDNER = '10_Sitzungen';
    private const SITZUNGS_ORDNER = 'Fraktion/' . self::SITZUNGS_UNTERORDNER;
    /** Kürzere Begriffe durchsuchen den Server nicht: Die Ansicht fragt erst ab dieser Länge. */
    public const BEGRIFF_MINDESTENS = 3;
    public const BEGRIFF_HOECHSTENS = 200;

    public function __construct(
        private readonly IDBConnection $db,
        private readonly GeschaeftDokumentMapper $dokumente,
        private readonly ?DateiTextService $dateien = null,
    ) {
    }

    /**
     * Die Traktanden aller nicht gelöschten Sitzungen, ohne Notizen und
     * Bemerkungen.
     *
     * @return list<array{id: int, sitzungId: int, geschaeftId: int, nummer: int, titel: string, beschreibung: string, dokumentTitel: string}>
     */
    public function traktanden(): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('t.id', 't.sitzung_id', 't.geschaeft_id', 't.nummer', 't.titel', 't.beschreibung', 't.dokument_titel')
            ->from('pw_traktanden', 't')
            ->innerJoin('t', 'pw_sitzungen', 's', $qb->expr()->eq('s.id', 't.sitzung_id'))
            ->where($qb->expr()->eq('t.geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->andWhere($qb->expr()->eq('s.geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->orderBy('t.sitzung_id', 'ASC')
            ->addOrderBy('t.nummer', 'ASC');
        $ergebnis = $qb->executeQuery();
        $liste = [];
        while (($zeile = $ergebnis->fetch()) !== false) {
            $liste[] = [
                'id' => (int) $zeile['id'],
                'sitzungId' => (int) $zeile['sitzung_id'],
                'geschaeftId' => (int) ($zeile['geschaeft_id'] ?? 0),
                'nummer' => (int) ($zeile['nummer'] ?? 0),
                'titel' => (string) ($zeile['titel'] ?? ''),
                'beschreibung' => (string) ($zeile['beschreibung'] ?? ''),
                'dokumentTitel' => (string) ($zeile['dokument_titel'] ?? ''),
            ];
        }
        $ergebnis->closeCursor();
        return $liste;
    }

    /**
     * Die Sitzungen, Traktanden und Geschäfte, deren Notizen, Dokumente oder
     * verknüpfte Einträge den Begriff enthalten.
     *
     * @return array{sitzungIds: list<int>, traktandumIds: list<int>, geschaeftIds: list<int>}
     */
    public function suche(string $begriff, ?Folder $benutzerOrdner, ?array $nurSitzungen = null): array
    {
        $begriff = trim($begriff);
        if (mb_strlen($begriff) < self::BEGRIFF_MINDESTENS || $nurSitzungen === []) {
            return ['sitzungIds' => [], 'traktandumIds' => [], 'geschaeftIds' => []];
        }
        $muster = '%' . $this->db->escapeLikeParameter($begriff) . '%';

        // Gesucht wird nur, was die Ansicht zeigt: die Sitzungen, die Schalter
        // und Filter durchlassen, ihre Traktanden und deren Geschäfte.
        $erlaubteSitzungen = $nurSitzungen === null ? null : array_flip($nurSitzungen);
        $traktanden = $erlaubteSitzungen === null ? null : array_filter(
            $this->traktanden(),
            static fn (array $t): bool => isset($erlaubteSitzungen[$t['sitzungId']]),
        );
        $traktandumIds = $traktanden === null ? null : array_column($traktanden, 'id');
        $geschaefte = $traktanden === null ? null : self::eindeutig(array_column($traktanden, 'geschaeftId'));

        $sitzungIds = array_merge(
            $this->notizObjekte('sitzung', 'notiz', $muster),
            $this->verknuepfteSitzungen('pw_sitzung_geschaeft', 'geschaeft_id', 'pw_geschaefte', ['titel', 'nummer'], $muster),
            $this->verknuepfteSitzungen('pw_sitzung_vorstoss', 'vorstoss_id', 'pw_vorstoesse', ['titel', 'art'], $muster),
            $this->sitzungenMitDateiname($begriff, $benutzerOrdner),
            $this->sitzungenMitDateiinhalt($begriff, $benutzerOrdner),
        );
        $geschaeftIds = array_merge(
            $geschaefte === [] ? [] : $this->dokumente->findGeschaeftIdsMitText($begriff, $geschaefte),
            $this->notizObjekte('geschaeft', 'sitzungsnotiz', $muster),
        );

        return [
            'sitzungIds' => self::nurAus(self::eindeutig($sitzungIds), $nurSitzungen),
            'traktandumIds' => self::nurAus(self::eindeutig($this->notizObjekte('traktandum', 'notiz', $muster)), $traktandumIds),
            'geschaeftIds' => self::nurAus(self::eindeutig($geschaeftIds), $geschaefte),
        ];
    }

    /**
     * Die Sitzungen, deren Dateien im Fraktionsordner den Begriff im Text
     * tragen, nach dem Datum vorne im Dateinamen.
     *
     * @return list<int>
     */
    private function sitzungenMitDateiinhalt(string $begriff, ?Folder $benutzerOrdner): array
    {
        if ($this->dateien === null) {
            return [];
        }
        $daten = [];
        $pfade = $this->dateien->nurLesbare($this->dateien->pfadeMitBegriff($begriff, self::SITZUNGS_UNTERORDNER), $benutzerOrdner);
        foreach ($pfade as $pfad) {
            if (preg_match('#/(\d{4}-\d{2}-\d{2})-[^/]*$#', $pfad, $treffer) === 1) {
                $daten[$treffer[1]] = true;
            }
        }
        return $this->sitzungenAmDatum(array_keys($daten));
    }

    /**
     * @param list<int> $ids
     * @param list<int>|null $erlaubt
     * @return list<int>
     */
    private static function nurAus(array $ids, ?array $erlaubt): array
    {
        return $erlaubt === null ? $ids : array_values(array_intersect($ids, $erlaubt));
    }

    /**
     * Die Objekte einer Art, deren nicht gelöschte Notizen den Begriff tragen.
     *
     * @return list<int>
     */
    private function notizObjekte(string $objektTyp, string $kategorie, string $muster): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->selectDistinct('geschaeft_id')
            ->from('pw_geschaeft_aktionen')
            ->where($qb->expr()->eq('objekt_typ', $qb->createNamedParameter($objektTyp)))
            ->andWhere($qb->expr()->eq('aktion_typ', $qb->createNamedParameter($kategorie)))
            ->andWhere($qb->expr()->orX(
                $qb->expr()->isNull('geloescht'),
                $qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)),
            ))
            ->andWhere($qb->expr()->iLike('text', $qb->createNamedParameter($muster)));
        return $this->spalte($qb, 'geschaeft_id');
    }

    /**
     * Die Sitzungen, an denen ein Eintrag hängt, dessen Felder den Begriff
     * tragen: ein verknüpftes Geschäft oder ein verknüpfter Vorstoss.
     *
     * @param list<string> $felder
     * @return list<int>
     */
    private function verknuepfteSitzungen(string $verknuepfung, string $schluessel, string $ziel, array $felder, string $muster): array
    {
        $qb = $this->db->getQueryBuilder();
        $bedingungen = array_map(
            fn (string $feld) => $qb->expr()->iLike('z.' . $feld, $qb->createNamedParameter($muster)),
            $felder,
        );
        $qb->selectDistinct('v.sitzung_id')
            ->from($verknuepfung, 'v')
            ->innerJoin('v', $ziel, 'z', $qb->expr()->eq('z.id', 'v.' . $schluessel))
            ->where($qb->expr()->orX(...$bedingungen));
        return $this->spalte($qb, 'sitzung_id');
    }

    /**
     * Die Sitzungen, deren Dokumente im Fraktionsordner den Begriff im
     * Dateinamen tragen. Die Dateien einer Sitzung beginnen mit ihrem Datum.
     *
     * @return list<int>
     */
    private function sitzungenMitDateiname(string $begriff, ?Folder $benutzerOrdner): array
    {
        if ($benutzerOrdner === null) {
            return [];
        }
        try {
            $ordner = $benutzerOrdner->get(self::SITZUNGS_ORDNER);
        } catch (NotFoundException) {
            return [];
        }
        if (!$ordner instanceof Folder) {
            return [];
        }
        $daten = [];
        foreach ($ordner->getDirectoryListing() as $jahr) {
            if (!$jahr instanceof Folder) {
                continue;
            }
            foreach ($jahr->getDirectoryListing() as $datei) {
                $name = $datei->getName();
                if (preg_match('/^(\d{4}-\d{2}-\d{2})-/', $name, $treffer) === 1 && mb_stripos($name, $begriff) !== false) {
                    $daten[$treffer[1]] = true;
                }
            }
        }
        return $this->sitzungenAmDatum(array_keys($daten));
    }

    /**
     * @param list<string> $daten
     * @return list<int>
     */
    private function sitzungenAmDatum(array $daten): array
    {
        if ($daten === []) {
            return [];
        }
        $qb = $this->db->getQueryBuilder();
        $qb->select('id')
            ->from('pw_sitzungen')
            ->where($qb->expr()->in('datum', $qb->createNamedParameter($daten, IQueryBuilder::PARAM_STR_ARRAY)));
        return $this->spalte($qb, 'id');
    }

    /** @return list<int> */
    private function spalte(IQueryBuilder $qb, string $spalte): array
    {
        $ergebnis = $qb->executeQuery();
        $ids = [];
        while (($zeile = $ergebnis->fetch()) !== false) {
            $ids[] = (int) $zeile[$spalte];
        }
        $ergebnis->closeCursor();
        return $ids;
    }

    /**
     * @param list<int> $ids
     * @return list<int>
     */
    private static function eindeutig(array $ids): array
    {
        return array_values(array_unique(array_filter($ids, static fn (int $id): bool => $id > 0)));
    }
}
