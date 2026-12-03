<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * @extends QBMapper<GeschaeftDokument>
 */
class GeschaeftDokumentMapper extends QBMapper
{
    public function __construct(IDBConnection $db)
    {
        parent::__construct($db, 'pw_geschaeft_dokumente', GeschaeftDokument::class);
    }

    /**
     * Die Dokumente eines Geschäfts in der Reihenfolge der Quelle: der Antrag
     * steht vor seinen Beilagen, und das Datum ordnet die Antworten dahinter.
     *
     * @return GeschaeftDokument[]
     */
    public function findByGeschaeft(int $geschaeftId): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('geschaeft_id', $qb->createNamedParameter($geschaeftId, IQueryBuilder::PARAM_INT)))
            ->orderBy('datum', 'ASC')
            ->addOrderBy('id', 'ASC');
        return $this->findEntities($qb);
    }

    /**
     * Die Dokumente mehrerer Geschäfte auf einmal, nach Geschäft gruppiert —
     * die Übersicht zeigt sie zu jedem Geschäft an und darf dafür nicht je
     * Zeile eine Abfrage fahren.
     *
     * @param int[] $geschaeftIds
     * @return array<int, GeschaeftDokument[]>
     */
    public function findByGeschaefte(array $geschaeftIds): array
    {
        $ids = array_values(array_unique(array_map('intval', $geschaeftIds)));
        if ($ids === []) {
            return [];
        }
        $gruppiert = [];
        // Die Datenbanken begrenzen die Zahl der Werte einer IN-Liste; in
        // Blöcken bleibt die Abfrage auch bei einer vollen Übersicht gültig.
        foreach (array_chunk($ids, 500) as $block) {
            $qb = $this->db->getQueryBuilder();
            $qb->select('*')
                ->from($this->getTableName())
                ->where($qb->expr()->in('geschaeft_id', $qb->createNamedParameter($block, IQueryBuilder::PARAM_INT_ARRAY)))
                ->orderBy('datum', 'ASC')
                ->addOrderBy('id', 'ASC');
            foreach ($this->findEntities($qb) as $dokument) {
                $gruppiert[$dokument->getGeschaeftId()][] = $dokument;
            }
        }
        return $gruppiert;
    }

    /** Die Spalten, die die Übersicht von einem Dokument liest: alles ausser dem Text. */
    public const KOPF_SPALTEN = ['id', 'geschaeft_id', 'extern_id', 'titel', 'kategorie', 'datum', 'url', 'seiten', 'gelesen_am', 'fehler', 'original_hash'];

    /**
     * Die Köpfe der Dokumente mehrerer Geschäfte, nach Geschäft gruppiert,
     * ohne Markdown, Abschnitte und Volltext. Ob ein Dokument gelesen ist,
     * rechnet die Datenbank aus der Länge des Markdowns, ohne ihn zu liefern.
     *
     * @param int[] $geschaeftIds
     * @return array<int, list<array{dokument: GeschaeftDokument, hatInhalt: bool}>>
     */
    public function findKoepfeByGeschaefte(array $geschaeftIds): array
    {
        $ids = array_values(array_unique(array_map('intval', $geschaeftIds)));
        $gruppiert = [];
        foreach (array_chunk($ids, 500) as $block) {
            $qb = $this->db->getQueryBuilder();
            $qb->select(...self::KOPF_SPALTEN)
                ->selectAlias($qb->func()->octetLength('markdown'), 'inhalt_laenge')
                ->from($this->getTableName())
                ->where($qb->expr()->in('geschaeft_id', $qb->createNamedParameter($block, IQueryBuilder::PARAM_INT_ARRAY)))
                ->orderBy('datum', 'ASC')
                ->addOrderBy('id', 'ASC');
            $ergebnis = $qb->executeQuery();
            while (($zeile = $ergebnis->fetch()) !== false) {
                $hatInhalt = (int) ($zeile['inhalt_laenge'] ?? 0) > 0;
                unset($zeile['inhalt_laenge']);
                $dokument = $this->mapRowToEntity($zeile);
                $gruppiert[(int) $dokument->getGeschaeftId()][] = ['dokument' => $dokument, 'hatInhalt' => $hatInhalt];
            }
            $ergebnis->closeCursor();
        }
        return $gruppiert;
    }

    /**
     * Dokumente, die verzeichnet, aber noch nicht gelesen sind — der
     * Hintergrundauftrag holt sie Stück für Stück nach. Das jüngste zuerst:
     * Was jetzt beraten wird, ist zuerst da.
     *
     * @return GeschaeftDokument[]
     */
    public function findOhneInhalt(int $limit, string $fassung = ''): array
    {
        $qb = $this->db->getQueryBuilder();
        $offen = $qb->expr()->andX(
            $qb->expr()->orX(
                $qb->expr()->isNull('gelesen_am'),
                $qb->expr()->eq('gelesen_am', $qb->createNamedParameter(''))
            ),
            // Was einmal an seiner Grösse oder an einem Fehler gescheitert ist,
            // hält den Auftrag nicht auf: Es trägt seine Prüfsumme und ist damit
            // nicht mehr offen.
            $qb->expr()->orX(
                $qb->expr()->isNull('quelle_hash'),
                $qb->expr()->eq('quelle_hash', $qb->createNamedParameter(''))
            )
        );
        // Dazu jedes Dokument ohne gespeichertes Original-PDF: Der Lauf holt
        // die Datei und liest sie nur neu, wenn sie sich geändert hat.
        $ohneOriginal = $qb->expr()->orX(
            $qb->expr()->isNull('original_hash'),
            $qb->expr()->eq('original_hash', $qb->createNamedParameter(''))
        );
        $bedingungen = [$offen, $ohneOriginal];
        if ($fassung !== '') {
            // Dazu, was eine frühere Fassung des Lesers abgelegt hat: Die Datei
            // ist dieselbe, der abgelegte Inhalt trotzdem veraltet.
            $bedingungen[] = $qb->expr()->notLike(
                'quelle_hash',
                $qb->createNamedParameter($this->db->escapeLikeParameter($fassung) . '%')
            );
        }
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->orX(...$bedingungen))
            ->orderBy('datum', 'DESC')
            ->addOrderBy('id', 'DESC')
            ->setMaxResults(max(1, $limit));
        return $this->findEntities($qb);
    }

    /**
     * Stellt jedes Dokument wieder auf offen, das keinen Inhalt trägt und einen
     * Grund nennt. Ein gescheitertes Dokument behält sonst seine Prüfsumme und
     * wird nie wieder angefasst — richtig, solange der Grund bleibt, und falsch,
     * sobald der Betrieb die Grenze angehoben oder der Leser sich geändert hat.
     *
     * @return int Zahl der Dokumente, die wieder offen sind
     */
    public function vergisseGescheiterte(): int
    {
        $qb = $this->db->getQueryBuilder();
        $qb->update($this->getTableName())
            ->set('quelle_hash', $qb->createNamedParameter(''))
            ->where($qb->expr()->neq('fehler', $qb->createNamedParameter('')))
            ->andWhere($qb->expr()->isNotNull('fehler'))
            ->andWhere($qb->expr()->orX(
                $qb->expr()->isNull('markdown'),
                $qb->expr()->eq('markdown', $qb->createNamedParameter('')),
            ));
        $offen = $qb->executeStatement();

        // Ein Original, dessen Abruf gescheitert ist, steht ebenso wieder offen.
        $original = $this->db->getQueryBuilder();
        $original->update($this->getTableName())
            ->set('original_hash', $original->createNamedParameter(''))
            ->where($original->expr()->eq('original_hash', $original->createNamedParameter(GeschaeftDokument::ORIGINAL_FEHLT)));

        return $offen + $original->executeStatement();
    }

    /**
     * Das Dokument zu einer Nummer der Parlamentswebseite, falls es schon
     * gelesen wurde.
     */
    public function findByExternId(string $externId): ?GeschaeftDokument
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('extern_id', $qb->createNamedParameter($externId)));
        try {
            return $this->findEntity($qb);
        } catch (DoesNotExistException) {
            return null;
        }
    }

    /**
     * @throws DoesNotExistException
     */
    public function find(int $id): GeschaeftDokument
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
        return $this->findEntity($qb);
    }

    /**
     * Die Geschäfte, in deren Dokumenten der Begriff vorkommt — die Suche
     * greift damit auf den Inhalt der PDF zu, nicht nur auf ihre Titel.
     *
     * @return int[]
     */
    public function findGeschaeftIdsMitText(string $begriff, ?array $nurGeschaefte = null): array
    {
        $begriff = trim($begriff);
        if ($begriff === '' || $nurGeschaefte === []) {
            return [];
        }
        $muster = '%' . $this->db->escapeLikeParameter($begriff) . '%';
        // Mit einer Auswahl liest die Abfrage nur den Text dieser Geschäfte.
        $bloecke = $nurGeschaefte === null ? [null] : array_chunk(array_values(array_unique(array_map('intval', $nurGeschaefte))), 500);
        $ids = [];
        foreach ($bloecke as $block) {
            $qb = $this->db->getQueryBuilder();
            $qb->selectDistinct('geschaeft_id')
                ->from($this->getTableName())
                ->where($qb->expr()->iLike('volltext', $qb->createNamedParameter($muster)));
            if ($block !== null) {
                $qb->andWhere($qb->expr()->in('geschaeft_id', $qb->createNamedParameter($block, IQueryBuilder::PARAM_INT_ARRAY)));
            }
            $ergebnis = $qb->executeQuery();
            foreach ($ergebnis->fetchAll() as $zeile) {
                $ids[] = (int) $zeile['geschaeft_id'];
            }
            $ergebnis->closeCursor();
        }
        return $ids;
    }
}
