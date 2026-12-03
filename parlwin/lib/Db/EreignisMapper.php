<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Db;

use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * @extends QBMapper<Ereignis>
 */
class EreignisMapper extends QBMapper {
    public function __construct(IDBConnection $db) {
        parent::__construct($db, 'pw_ereignis', Ereignis::class);
    }

    public function findByLaufId(string $id): ?Ereignis {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')->from($this->getTableName())
            ->where($qb->expr()->eq('lauf_id', $qb->createNamedParameter($id)));
        try {
            return $this->findEntity($qb);
        } catch (\OCP\AppFramework\Db\DoesNotExistException) {
            return null;
        }
    }

    /** Der eindeutige DB-Index entscheidet auch bei gleichzeitigen Aufrufern. */
    public function insertEinmalig(Ereignis $ereignis): Ereignis {
        $vorhanden = $this->findByLaufId((string) $ereignis->getLaufId());
        if ($vorhanden !== null) return $vorhanden;
        try {
            return $this->insert($ereignis);
        } catch (\OCP\DB\Exception $e) {
            if ($e->getReason() !== \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) throw $e;
            return $this->findByLaufId((string) $ereignis->getLaufId()) ?? throw $e;
        }
    }

    /** Ein inzwischen geänderter Fortschritt bleibt erhalten. */
    public function ersetzeSyncFortschritt(array $vorher, array $nachher): bool {
        $lesen = $this->db->getQueryBuilder();
        $lesen->select('configvalue')->from('appconfig')
            ->where($lesen->expr()->eq('appid', $lesen->createNamedParameter('parlwin')))
            ->andWhere($lesen->expr()->eq('configkey', $lesen->createNamedParameter('sync_progress')));
        $resultat = $lesen->executeQuery();
        try {
            $zeile = $resultat->fetch();
        } finally {
            $resultat->closeCursor();
        }
        if ($zeile === false) return false;
        $roh = (string) $zeile['configvalue'];
        if (json_decode($roh, true) !== $vorher) return false;

        $schreiben = $this->db->getQueryBuilder();
        $schreiben->update('appconfig')
            ->set('configvalue', $schreiben->createNamedParameter(json_encode($nachher, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)))
            ->where($schreiben->expr()->eq('appid', $schreiben->createNamedParameter('parlwin')))
            ->andWhere($schreiben->expr()->eq('configkey', $schreiben->createNamedParameter('sync_progress')))
            ->andWhere($schreiben->expr()->eq('configvalue', $schreiben->createNamedParameter($roh)));
        return $schreiben->executeStatement() === 1;
    }

    /** Der Cancel-Aufruf liest den aktuellen DB-Stand ohne den IConfig-Lesecache. */
    public function syncStand(): array {
        $qb = $this->db->getQueryBuilder();
        $qb->select('configkey', 'configvalue')->from('appconfig')
            ->where($qb->expr()->eq('appid', $qb->createNamedParameter('parlwin')))
            ->andWhere($qb->expr()->in('configkey', $qb->createNamedParameter(['sync_progress', 'sync_lauf'], IQueryBuilder::PARAM_STR_ARRAY)));
        $resultat = $qb->executeQuery();
        $werte = [];
        try {
            while (($zeile = $resultat->fetch()) !== false) {
                $wert = json_decode((string) $zeile['configvalue'], true);
                if (!is_array($wert)) throw new \RuntimeException('Gespeicherter Synchronisationszustand ist ungültig: ' . $zeile['configkey']);
                $werte[$zeile['configkey']] = $wert;
            }
        } finally {
            $resultat->closeCursor();
        }
        return ['fortschritt' => $werte['sync_progress'] ?? [], 'lauf' => $werte['sync_lauf'] ?? []];
    }

    /**
     * Die neuesten Ereignisse zuerst.
     *
     * @return Ereignis[]
     */
    public function neueste(int $limit = 200): array {
        $qb = $this->db->getQueryBuilder();
        $qb->select('*')
            ->from($this->getTableName())
            ->orderBy('zeitpunkt', 'DESC')
            ->addOrderBy('id', 'DESC')
            ->setMaxResults(max(1, $limit));
        return $this->findEntities($qb);
    }

    /**
     * Ereignisse älter als der Grenz-Zeitpunkt löschen (Aufräumen, damit das
     * Protokoll nicht unbegrenzt wächst).
     */
    public function loescheAelterAls(int $zeitpunkt): void {
        $qb = $this->db->getQueryBuilder();
        $qb->delete($this->getTableName())
            ->where($qb->expr()->lt('zeitpunkt', $qb->createNamedParameter($zeitpunkt, IQueryBuilder::PARAM_INT)));
        $qb->executeStatement();
    }
}
