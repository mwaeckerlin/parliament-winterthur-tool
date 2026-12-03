<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\IDBConnection;
use OCP\ITempManager;
use Psr\Log\LoggerInterface;

/**
 * Der Text der Dateien im Fraktionsordner, damit die Suche der Ansichten ihren
 * Inhalt findet und nicht nur ihren Namen.
 *
 * Gelesen werden PDF (mit dem Leser der amtlichen Dokumente), DOCX, ODT, TXT
 * und MD. Eine Datei wird nur gelesen, wenn ihr ETag sich geändert hat und ihre
 * Prüfsumme eine andere ist als beim letzten Mal.
 */
class DateiTextService
{
    private const TABELLE = 'pw_datei_texte';
    private const FRAKTIONSORDNER = 'Fraktion';
    private const ENDUNGEN = ['pdf', 'docx', 'odt', 'txt', 'md'];
    private const FEHLER_MAX_ZEICHEN = 500;
    private const PRO_LAUF_STANDARD = 200;
    /** Grösste entpackte Grösse des Textteils eines Office-Dokuments. */
    private const EINTRAG_HOECHSTENS = 50 * 1048576;

    public function __construct(
        private readonly IDBConnection $db,
        private readonly IRootFolder $rootFolder,
        private readonly ITempManager $tempManager,
        private readonly GeschaeftDokumentService $dokumente,
        private readonly LoggerInterface $logger,
    ) {
    }

    /**
     * Gleicht den Text aller lesbaren Dateien im Fraktionsordner ab.
     *
     * @return array{dateien: int, gelesen: int, entfernt: int}
     */
    public function aktualisiere(?int $hoechstens = null): array
    {
        $hoechstens = max(1, $hoechstens ?? $this->proLauf());
        try {
            $wurzel = $this->rootFolder->getUserFolder(FraktionsraumService::ADMIN_USER)->get(self::FRAKTIONSORDNER);
        } catch (NotFoundException) {
            return ['dateien' => 0, 'gelesen' => 0, 'entfernt' => 0];
        }
        if (!$wurzel instanceof Folder) {
            return ['dateien' => 0, 'gelesen' => 0, 'entfernt' => 0];
        }
        $bestand = $this->bestand();
        $gesehen = [];
        $gelesen = 0;
        foreach ($this->dateien($wurzel, '') as [$pfad, $datei]) {
            $fileId = (int) $datei->getId();
            $gesehen[$fileId] = true;
            $alt = $bestand[$fileId] ?? null;
            $etag = (string) $datei->getEtag();
            if ($alt !== null && $alt['etag'] === $etag && $alt['pfad'] === $pfad) {
                continue;
            }
            if ($alt !== null && $alt['etag'] === $etag) {
                // Umbenannt oder verschoben, der Inhalt ist derselbe.
                $this->schreibe($fileId, $pfad, $etag, $alt['pruefsumme'], null, null);
                continue;
            }
            if ($gelesen >= $hoechstens) {
                continue;
            }
            ++$gelesen;
            $this->lies($datei, $fileId, $pfad, $etag, $alt);
        }
        $entfernt = $this->entferneFehlende(array_keys($gesehen), array_keys($bestand));
        return ['dateien' => \count($gesehen), 'gelesen' => $gelesen, 'entfernt' => $entfernt];
    }

    /**
     * Die Pfade unter dem Fraktionsordner, deren Name oder Text den Begriff
     * trägt, optional nur unter einem Teilordner.
     *
     * @return list<string>
     */
    public function pfadeMitBegriff(string $begriff, string $unterordner = ''): array
    {
        $begriff = trim($begriff);
        if ($begriff === '') {
            return [];
        }
        $muster = '%' . $this->db->escapeLikeParameter($begriff) . '%';
        $qb = $this->db->getQueryBuilder();
        $qb->select('pfad')
            ->from(self::TABELLE)
            ->where($qb->expr()->orX(
                $qb->expr()->iLike('text', $qb->createNamedParameter($muster)),
                $qb->expr()->iLike('pfad', $qb->createNamedParameter($muster)),
            ));
        if ($unterordner !== '') {
            $qb->andWhere($qb->expr()->like('pfad', $qb->createNamedParameter($this->db->escapeLikeParameter($unterordner) . '/%')));
        }
        $ergebnis = $qb->executeQuery();
        $pfade = [];
        while (($zeile = $ergebnis->fetch()) !== false) {
            $pfade[] = (string) $zeile['pfad'];
        }
        $ergebnis->closeCursor();
        return $pfade;
    }

    /**
     * Von den Pfaden unter dem Fraktionsordner nur die, die der Benutzer in
     * seinem eigenen Ordner sieht. Der Index entsteht mit den Rechten des
     * Fraktionsraums; die Suche zeigt nur, was der Suchende selbst lesen darf.
     *
     * @param list<string> $pfade
     * @return list<string>
     */
    public function nurLesbare(array $pfade, ?Folder $benutzerOrdner): array
    {
        if ($benutzerOrdner === null) {
            return [];
        }
        return array_values(array_filter(
            $pfade,
            static fn (string $pfad): bool => $benutzerOrdner->nodeExists(self::FRAKTIONSORDNER . '/' . $pfad),
        ));
    }

    /**
     * Der Text einer Datei; die Endung bestimmt, wie gelesen wird.
     */
    public function textAusDatei(string $pfad, string $endung): string
    {
        return match ($endung) {
            'pdf' => $this->dokumente->textAusPdf($pfad),
            'docx' => self::textAusXml(self::zipEintrag($pfad, 'word/document.xml'), ['</w:p>', '<w:br/>', '<w:tab/>']),
            'odt' => self::textAusXml(self::zipEintrag($pfad, 'content.xml'), ['</text:p>', '</text:h>', '<text:line-break/>', '<text:tab/>']),
            default => self::alsUtf8((string) file_get_contents($pfad)),
        };
    }

    /**
     * @return iterable<array{0: string, 1: File}>
     */
    private function dateien(Folder $ordner, string $praefix): iterable
    {
        foreach ($ordner->getDirectoryListing() as $knoten) {
            $pfad = $praefix === '' ? $knoten->getName() : $praefix . '/' . $knoten->getName();
            if ($knoten instanceof Folder) {
                yield from $this->dateien($knoten, $pfad);
            } elseif ($knoten instanceof File && \in_array(strtolower(pathinfo($pfad, PATHINFO_EXTENSION)), self::ENDUNGEN, true)) {
                yield [$pfad, $knoten];
            }
        }
    }

    /** @param array{etag: string, pfad: string, pruefsumme: string}|null $alt */
    private function lies(File $datei, int $fileId, string $pfad, string $etag, ?array $alt): void
    {
        $endung = strtolower(pathinfo($pfad, PATHINFO_EXTENSION));
        $ablage = $this->tempManager->getTemporaryFile('.' . $endung);
        if ($ablage === false) {
            $this->schreibe($fileId, $pfad, $etag, '', null, 'Kein Platz für die Zwischenablage der Datei');
            return;
        }
        try {
            if ($datei->getSize() > $this->dokumente->grenzeMb() * 1024 * 1024) {
                throw new \RuntimeException(sprintf(
                    'Die Datei ist grösser als %d MB und wird nicht gelesen (PARLWIN_DOKUMENT_MAX_MB).',
                    $this->dokumente->grenzeMb(),
                ));
            }
            $quelle = $datei->fopen('rb');
            if ($quelle === false) {
                throw new \RuntimeException('Die Datei liess sich nicht öffnen');
            }
            $ziel = fopen($ablage, 'wb');
            if ($ziel === false) {
                fclose($quelle);
                throw new \RuntimeException('Die Zwischenablage der Datei liess sich nicht öffnen');
            }
            stream_copy_to_stream($quelle, $ziel);
            fclose($quelle);
            fclose($ziel);
            $pruefsumme = (string) hash_file('sha256', $ablage);
            if ($alt !== null && $alt['pruefsumme'] === $pruefsumme) {
                // Neuer ETag, derselbe Inhalt: Der Text gilt weiter.
                $this->schreibe($fileId, $pfad, $etag, $pruefsumme, null, null);
                return;
            }
            $this->schreibe($fileId, $pfad, $etag, $pruefsumme, $this->textAusDatei($ablage, $endung), '');
        } catch (\Throwable $e) {
            $this->logger->warning('Parlament Winterthur: Datei nicht lesbar: ' . $e->getMessage(), ['pfad' => $pfad, 'exception' => $e]);
            $this->schreibe($fileId, $pfad, $etag, '', '', mb_substr($e->getMessage(), 0, self::FEHLER_MAX_ZEICHEN));
        } finally {
            $this->tempManager->clean();
        }
    }

    /** Schreibt eine Zeile; `null` beim Text und beim Fehler lässt den bisherigen Wert stehen. */
    private function schreibe(int $fileId, string $pfad, string $etag, string $pruefsumme, ?string $text, ?string $fehler): void
    {
        $werte = ['pfad' => $pfad, 'etag' => $etag, 'pruefsumme' => $pruefsumme, 'gelesen_am' => (new \DateTimeImmutable())->format('Y-m-d H:i:s')];
        if ($text !== null) {
            $werte['text'] = $text;
        }
        if ($fehler !== null) {
            $werte['fehler'] = $fehler;
        }
        $qb = $this->db->getQueryBuilder();
        $qb->update(self::TABELLE)->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)));
        foreach ($werte as $spalte => $wert) {
            $qb->set($spalte, $qb->createNamedParameter($wert));
        }
        if ($qb->executeStatement() > 0) {
            return;
        }
        $neu = $this->db->getQueryBuilder();
        $neu->insert(self::TABELLE)->setValue('file_id', $neu->createNamedParameter($fileId, IQueryBuilder::PARAM_INT));
        foreach ($werte + ['text' => '', 'fehler' => ''] as $spalte => $wert) {
            $neu->setValue($spalte, $neu->createNamedParameter($wert));
        }
        $neu->executeStatement();
    }

    /** @return array<int, array{etag: string, pfad: string, pruefsumme: string}> */
    private function bestand(): array
    {
        $qb = $this->db->getQueryBuilder();
        $qb->select('file_id', 'etag', 'pfad', 'pruefsumme')->from(self::TABELLE);
        $ergebnis = $qb->executeQuery();
        $bestand = [];
        while (($zeile = $ergebnis->fetch()) !== false) {
            $bestand[(int) $zeile['file_id']] = [
                'etag' => (string) ($zeile['etag'] ?? ''),
                'pfad' => (string) ($zeile['pfad'] ?? ''),
                'pruefsumme' => (string) ($zeile['pruefsumme'] ?? ''),
            ];
        }
        $ergebnis->closeCursor();
        return $bestand;
    }

    /**
     * @param list<int> $gesehen
     * @param list<int> $bekannt
     */
    private function entferneFehlende(array $gesehen, array $bekannt): int
    {
        $weg = array_values(array_diff($bekannt, $gesehen));
        foreach (array_chunk($weg, 500) as $block) {
            $qb = $this->db->getQueryBuilder();
            $qb->delete(self::TABELLE)->where($qb->expr()->in('file_id', $qb->createNamedParameter($block, IQueryBuilder::PARAM_INT_ARRAY)));
            $qb->executeStatement();
        }
        return \count($weg);
    }

    private function proLauf(): int
    {
        $wert = getenv('PARLWIN_DATEI_PRO_LAUF');
        return max(1, is_string($wert) && $wert !== '' ? (int) $wert : self::PRO_LAUF_STANDARD);
    }

    private static function zipEintrag(string $pfad, string $eintrag): string
    {
        $zip = new \ZipArchive();
        if ($zip->open($pfad, \ZipArchive::RDONLY) !== true) {
            throw new \RuntimeException('Die Datei ist kein lesbares Office-Dokument');
        }
        try {
            // Die Grössengrenze der Datei gilt für die gepackte Datei; der Eintrag
            // entpackt sich beliebig gross und wird darum vor dem Lesen gemessen.
            $stand = $zip->statName($eintrag);
            if ($stand !== false && $stand['size'] > self::EINTRAG_HOECHSTENS) {
                throw new \RuntimeException('Der Eintrag ' . $eintrag . ' ist entpackt grösser als ' . (self::EINTRAG_HOECHSTENS / 1048576) . ' MB');
            }
            $inhalt = $zip->getFromName($eintrag);
            if ($inhalt === false) {
                throw new \RuntimeException('Im Office-Dokument fehlt ' . $eintrag);
            }
            return $inhalt;
        } finally {
            $zip->close();
        }
    }

    /**
     * Text aus dem XML eines Office-Dokuments: Absatz- und Zeilenenden werden
     * zu Zeilenumbrüchen, alle übrigen Auszeichnungen fallen weg.
     *
     * @param list<string> $umbrueche
     */
    private static function textAusXml(string $xml, array $umbrueche): string
    {
        $text = str_replace($umbrueche, "\n", $xml);
        $text = html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_XML1, 'UTF-8');
        return trim((string) preg_replace("/[ \t]+/", ' ', $text));
    }

    private static function alsUtf8(string $text): string
    {
        return mb_check_encoding($text, 'UTF-8') ? $text : mb_convert_encoding($text, 'UTF-8', 'Windows-1252');
    }
}
