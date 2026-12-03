<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\Entity;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Datenbankzugriff für politische Geschäfte.
 *
 * @extends QBMapper<Geschaeft>
 */
class GeschaeftMapper extends QBMapper
{
    public function __construct(IDBConnection $db)
    {
        parent::__construct($db, 'pw_geschaefte', Geschaeft::class);
    }

    /**
     * Nächste freie Primärschlüssel-ID (max + 1, mindestens 1).
     *
     * Wird für selbst angelegte Geschäfte benötigt: die Tabelle wird nicht in
     * allen Installationen mit AUTO_INCREMENT geführt (die importierten
     * Geschäfte tragen die Geschäftsnummer als ID), deshalb muss beim Anlegen
     * ohne externe Nummer eine ID explizit vergeben werden.
     */
    public function naechsteId(): int
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select($qb->func()->max('id'))->from($this->getTableName());
        $result = $qb->executeQuery();
        $max = (int) $result->fetchOne();
        $result->closeCursor();
        return $max + 1;
    }

    /**
     * Wandelt eine Datenbankzeile in eine Geschaeft-Entity um und ersetzt dabei
     * NULL-Spaltenwerte durch Leerstrings.
     *
     * Die String-Properties der Entity (z.B. quelleAktualisiertAm, das in der DB
     * eine nullable datetime-Spalte ist) sind nicht nullable typisiert. Eine
     * einzige NULL-Zeile würde sonst beim Mapping einen TypeError werfen und damit
     * die GESAMTE Geschäftsliste mit HTTP 500 abbrechen lassen («Keine Geschäfte
     * gefunden»). Nullable Spalten gibt es hier nur für String-Felder, daher ist
     * die Ersetzung NULL → '' unbedenklich.
     */
    protected function mapRowToEntity(array $row): Entity
    {
        foreach ($row as $spalte => $wert) {
            if ($wert === null) {
                $row[$spalte] = '';
            }
        }
        return parent::mapRowToEntity($row);
    }

    /**
     * Gibt alle nicht gelöschten Geschäfte zurück.
     *
     * @return Geschaeft[]
     */
    public function findAll(int $limit = 100, int $offset = 0, bool $inklusiveErledigt = false): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->orderBy('datum', 'DESC')
            ->setMaxResults($limit)
            ->setFirstResult($offset);

        if (!$inklusiveErledigt) {
            $statusLower = $qb->func()->lower('status');
            $qb->andWhere($qb->expr()->orX(
                $qb->expr()->isNull('status'),
                $qb->expr()->notLike($statusLower, $qb->createNamedParameter('%erledigt%'))
            ));
            $qb->andWhere($qb->expr()->orX(
                $qb->expr()->isNull('status'),
                $qb->expr()->notLike($statusLower, $qb->createNamedParameter('%abgeschlossen%'))
            ));
            $qb->andWhere($qb->expr()->orX(
                $qb->expr()->isNull('status'),
                $qb->expr()->notLike($statusLower, $qb->createNamedParameter('%aufgehoben%'))
            ));
        }

        return $this->findEntities($qb);
    }

    /**
     * Volltext-Suche über Nummer und Titel (für Unified Search Provider).
     *
     * @return Geschaeft[]
     */
    public function searchByText(string $text, int $limit = 20, array $zusatzIds = []): array
    {
        $qb = $this->db->getQueryBuilder();
        $like = '%' . $this->db->escapeLikeParameter($text) . '%';
        $bedingungen = [
            $qb->expr()->iLike('titel', $qb->createNamedParameter($like)),
            $qb->expr()->iLike('nummer', $qb->createNamedParameter($like)),
        ];
        // Geschäfte, die der Begriff nur in ihren amtlichen Dokumenten trifft.
        $zusatzIds = array_values(array_unique(array_map('intval', $zusatzIds)));
        if ($zusatzIds !== []) {
            $bedingungen[] = $qb->expr()->in(
                'id',
                $qb->createNamedParameter($zusatzIds, IQueryBuilder::PARAM_INT_ARRAY)
            );
        }
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->andWhere($qb->expr()->orX(...$bedingungen))
            ->orderBy('datum', 'DESC')
            ->setMaxResults($limit);
        return $this->findEntities($qb);
    }

    /**
     * Das Budget-Geschäft (die Weisung) eines Jahres — «Budget <Jahr> … Festsetzung
     * des Steuerfusses» bzw. «Genehmigung des Budgets <Jahr> …». Erkannt am Titel
     * (enthält «Budget», die Jahreszahl und «Steuerfuss»), damit Budget-Postulate/
     * -Motionen («Budget <Jahr> - …» ohne Steuerfuss) nicht mitzählen. Liefert null,
     * wenn keine Weisung vorliegt.
     */
    public function findeBudgetWeisung(int $jahr): ?Geschaeft
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter('Budget') . '%')))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter((string) $jahr) . '%')))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter('Steuerfuss') . '%')))
            ->orderBy('id', 'DESC')
            ->setMaxResults(1);
        $treffer = $this->findEntities($qb);
        return $treffer[0] ?? null;
    }

    /**
     * Alle Budget-Weisungen (Budget-Geschäfte «Budget <Jahr> … Steuerfuss»),
     * neueste zuerst — Grundlage für die live verfügbaren Budgetjahre (das
     * Budgetjahr wird aus dem Titel «Budget <Jahr>» gelesen).
     *
     * @return Geschaeft[]
     */
    public function alleBudgetWeisungen(): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter('Budget') . '%')))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter('Steuerfuss') . '%')))
            ->orderBy('id', 'DESC');
        return $this->findEntities($qb);
    }

    /**
     * Das Geschäft einer Fragestunde — das Parlament führt jede als eigenes
     * Geschäft «Fragestunde vom 2. März 2026 (Beginn 20.00 Uhr)». Gesucht wird
     * über das Wort «Fragestunde» und das Datum in seiner langen Form, wie es im
     * Titel steht. Liefert null, solange das Parlament sie noch nicht
     * veröffentlicht hat (die Fraktion sammelt ihre Fragen vorher).
     */
    public function findeFragestunde(string $datumLang): ?Geschaeft
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter('Fragestunde') . '%')))
            ->andWhere($qb->expr()->iLike('titel', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($datumLang) . '%')))
            ->orderBy('id', 'DESC')
            ->setMaxResults(1);
        $treffer = $this->findEntities($qb);
        return $treffer[0] ?? null;
    }

    /**
     * Gibt ein Geschäft anhand seiner ID zurück.
     *
     * @throws DoesNotExistException wenn nicht gefunden
     */
    public function find(int $id): Geschaeft
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
        return $this->findEntity($qb);
    }

    /**
     * Die nicht gelöschten Geschäfte mit diesen IDs, erledigte eingeschlossen,
     * in Blöcken von 500 IDs. Eine ID ohne Geschäft fehlt im Ergebnis.
     * `inklusiveGeloescht` erhält auch die gelöschten Geschäfte an Traktanden.
     *
     * @param int[] $ids
     * @return Geschaeft[]
     */
    public function findByIds(array $ids, bool $inklusiveGeloescht = false): array
    {
        $geschaefte = [];
        foreach (array_chunk(array_values(array_unique(array_map('intval', $ids))), 500) as $block) {
            $qb = $this->db->getQueryBuilder();
            $qb->select('*')
                ->from($this->getTableName())
                ->where($qb->expr()->in('id', $qb->createNamedParameter($block, IQueryBuilder::PARAM_INT_ARRAY)))
                ->orderBy('datum', 'DESC');
            if (!$inklusiveGeloescht) {
                $qb->andWhere($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)));
            }
            $geschaefte = [...$geschaefte, ...$this->findEntities($qb)];
        }
        return $geschaefte;
    }

    /**
     * Die IDs der Geschäfte mit diesen Nummern, für die Dateien im
     * Fraktionsordner, die mit der Nummer beginnen.
     *
     * @param string[] $nummern
     * @return int[]
     */
    public function findIdsByNummern(array $nummern): array
    {
        $ids = [];
        foreach (array_chunk(array_values(array_unique($nummern)), 500) as $block) {
            $qb = $this->db->getQueryBuilder();
            $qb->select('id')
                ->from($this->getTableName())
                ->where($qb->expr()->in('nummer', $qb->createNamedParameter($block, IQueryBuilder::PARAM_STR_ARRAY)));
            $ergebnis = $qb->executeQuery();
            while (($zeile = $ergebnis->fetch()) !== false) {
                $ids[] = (int) $zeile['id'];
            }
            $ergebnis->closeCursor();
        }
        return $ids;
    }

    /**
     * Die eigenen Geschäfte, die mit einem offiziellen Geschäft verknüpft sind
     * (neueste zuerst) — Gegenstück zur Vorstoss→Geschäft-Verknüpfung.
     *
     * @return Geschaeft[]
     */
    public function findByVerknuepft(int $zielId): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('verknuepft_geschaeft_id', $qb->createNamedParameter($zielId, IQueryBuilder::PARAM_INT)))
            ->andWhere($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
            ->orderBy('aktualisiert_am', 'DESC');
        return $this->findEntities($qb);
    }

    /**
     * Sucht ein Geschäft anhand der externen ID (von der Parlamentswebseite).
     *
     * @throws DoesNotExistException wenn nicht gefunden
     */
    public function findByExternId(string $externId): Geschaeft
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('extern_id', $qb->createNamedParameter($externId)));
        return $this->findEntity($qb);
    }

    /**
     * Gibt alle externen IDs der bekannten Geschäfte zurück.
     *
     * @return string[]
     */
    public function findAllExternIds(): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('extern_id')
            ->from($this->getTableName());
        $result = $qb->executeQuery();
        $ids = [];
        while ($row = $result->fetch()) {
            $ids[] = $row['extern_id'];
        }
        $result->closeCursor();
        return $ids;
    }

    /**
     * Markiert alle Geschäfte, deren externe IDs nicht in $bekannteIds sind, als gelöscht.
     *
     * Implementierung ohne `NOT IN (große-liste)`, da Nextclouds DBAL Oracle-kompatible
     * Limits durchsetzt (max. 1000 IN-Werte). Wir laden die aktuell ungelöschten
     * extern_ids, ermitteln in PHP, welche fehlen, und löschen sie chunkweise via `IN`.
     *
     * @param string[] $bekannteIds Externe IDs, die noch auf der Webseite vorhanden sind
     */
    public function markiereNichtMehrVorhandeneAlsGeloescht(array $bekannteIds): int
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('extern_id')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geloescht', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)));
        $result = $qb->executeQuery();
        $aktive = [];
        while ($row = $result->fetch()) {
            $aktive[] = (string) $row['extern_id'];
        }
        $result->closeCursor();

        $bekanntSet = array_flip(array_map('strval', $bekannteIds));
        // Eigene Geschäfte (extern_id "eigen:…") und Einträge ohne externe ID nie
        // löschen: sie stammen nicht von der Parlamentswebseite und bleiben von der
        // Synchronisation unberührt (Feature «eigene Geschäfte bleiben erhalten»).
        // Ohne diesen Ausschluss markiert jeder Sync alle eigenen Geschäfte als
        // gelöscht, weil ihre extern_id nie in der Quellliste vorkommt.
        $zuLoeschen = array_values(array_filter(
            $aktive,
            static fn(string $id): bool => $id !== '' && !str_starts_with($id, 'eigen:') && !isset($bekanntSet[$id]),
        ));
        if ($zuLoeschen === []) {
            return 0;
        }

        $jetzt = (new \DateTime())->format('Y-m-d H:i:s');
        $total = 0;
        foreach (array_chunk($zuLoeschen, 900) as $chunk) {
            $qbu = $this->db->getQueryBuilder();
            $qbu->update($this->getTableName())
                ->set('geloescht', $qbu->createNamedParameter(true, IQueryBuilder::PARAM_BOOL))
                ->set('aktualisiert_am', $qbu->createNamedParameter($jetzt))
                ->where($qbu->expr()->eq('geloescht', $qbu->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)))
                ->andWhere($qbu->expr()->in('extern_id', $qbu->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
            $total += $qbu->executeStatement();
        }
        return $total;
    }

    /**
     * Stellt sicher, dass die interne Primary-ID der externen `_rte/information/{id}`-ID entspricht.
     *
     * Falls nötig, werden auch referenzierende Traktanden auf die neue ID umgehängt.
     */
    public function harmonisiereIdMitExternId(Geschaeft $geschaeft, int $externIdAlsInt): void
    {
        $aktuelleId = $geschaeft->getId();
        if ($aktuelleId === $externIdAlsInt) {
            return;
        }

        if ($this->idExistiert($externIdAlsInt)) {
            // Konfliktfall: Ziel-ID ist bereits belegt, keine automatische Umschlüsselung.
            return;
        }

        $qb = $this->db->getQueryBuilder();
        $qb->update($this->getTableName())
            ->set('id', $qb->createNamedParameter($externIdAlsInt, IQueryBuilder::PARAM_INT))
            ->where($qb->expr()->eq('id', $qb->createNamedParameter($aktuelleId, IQueryBuilder::PARAM_INT)));
        $qb->executeStatement();

        $qb = $this->db->getQueryBuilder();
        $qb->update('pw_traktanden')
            ->set('geschaeft_id', $qb->createNamedParameter($externIdAlsInt, IQueryBuilder::PARAM_INT))
            ->where($qb->expr()->eq('geschaeft_id', $qb->createNamedParameter($aktuelleId, IQueryBuilder::PARAM_INT)));
        $qb->executeStatement();

        $geschaeft->setId($externIdAlsInt);
    }

    /**
     * Alle tatsächlich vorkommenden Status-Werte, alphabetisch. Grundlage der
     * Status-Auswahl beim eigenen Geschäft: angeboten wird, was es wirklich
     * gibt — statt einer erfundenen Liste.
     *
     * @return list<string>
     */
    public function alleStatusWerte(): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->selectDistinct('status')
            ->from($this->getTableName())
            ->where($qb->expr()->neq('status', $qb->createNamedParameter('')))
            ->orderBy('status', 'ASC');
        $result = $qb->executeQuery();
        $werte = [];
        while (($zeile = $result->fetch()) !== false) {
            $status = trim((string) ($zeile['status'] ?? ''));
            if ($status !== '' && !in_array($status, $werte, true)) {
                $werte[] = $status;
            }
        }
        $result->closeCursor();

        return $werte;
    }

    private function idExistiert(int $id): bool
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('id')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
            ->setMaxResults(1);
        $result = $qb->executeQuery();
        $row = $result->fetch();
        $result->closeCursor();

        return is_array($row);
    }
}
