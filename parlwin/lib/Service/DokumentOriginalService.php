<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Service;

use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;

/**
 * Das Original-PDF der amtlichen Dokumente (F121), abgelegt in den App-Daten
 * von Nextcloud. Die Ansicht zeigt dieses PDF statt des daraus gelesenen
 * Texts; ein Benutzer sieht die Datei nur über die App, nie in «Dateien».
 */
class DokumentOriginalService
{
    private const ORDNER = 'amtliche-dokumente';

    public function __construct(private readonly IAppData $appData)
    {
    }

    /**
     * Legt die Datei unter der Nummer des Dokuments auf der Parlamentswebseite
     * ab und ersetzt eine frühere Fassung.
     */
    public function speichere(string $externId, string $pfad): void
    {
        $quelle = fopen($pfad, 'rb');
        if ($quelle === false) {
            throw new \RuntimeException('Das geladene Dokument liess sich zum Ablegen nicht öffnen');
        }
        try {
            // Die Ansicht liefert die Datei als PDF aus; eine Fehlerseite oder ein anderer Inhalt gehört nicht dazu.
            if (fread($quelle, 5) !== '%PDF-') {
                throw new \RuntimeException('Das geladene Dokument ist kein PDF');
            }
            rewind($quelle);
            $ordner = $this->ordner();
            $name = self::dateiname($externId);
            if ($ordner->fileExists($name)) {
                $ordner->getFile($name)->putContent($quelle);
            } else {
                $ordner->newFile($name, $quelle);
            }
        } finally {
            if (\is_resource($quelle)) {
                fclose($quelle);
            }
        }
    }

    /** Die abgelegte Datei, oder null, solange keine vorliegt. */
    public function datei(string $externId): ?ISimpleFile
    {
        if ($externId === '') {
            return null;
        }
        try {
            return $this->appData->getFolder(self::ORDNER)->getFile(self::dateiname($externId));
        } catch (NotFoundException) {
            return null;
        }
    }

    /**
     * Der Dateiname: die Nummer der Parlamentswebseite. Zeichen, die ein Pfad
     * deuten könnte, werden zu «_»; dann hängt eine Prüfsumme der ursprünglichen
     * Nummer am Namen, damit «a/b» und «a_b» nicht dieselbe Datei meinen.
     */
    public static function dateiname(string $externId): string
    {
        if ($externId === '') {
            throw new \InvalidArgumentException('Das Dokument hat keine Nummer auf der Parlamentswebseite');
        }
        $name = (string) preg_replace('/[^A-Za-z0-9_-]/', '_', $externId);
        if ($name !== $externId) {
            $name .= '-' . substr(hash('sha256', $externId), 0, 8);
        }
        return $name . '.pdf';
    }

    private function ordner(): ISimpleFolder
    {
        try {
            return $this->appData->getFolder(self::ORDNER);
        } catch (NotFoundException) {
            return $this->appData->newFolder(self::ORDNER);
        }
    }
}
