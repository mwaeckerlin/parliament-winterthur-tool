<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Service\DateiTextService;
use OCA\ParliamentWinterthur\Service\GeschaeftDokumentService;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\ITempManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/**
 * Der Text der Dateien im Fraktionsordner für die Suche: DOCX, ODT, TXT und MD
 * werden gelesen, PDF über den Leser der amtlichen Dokumente.
 */
class DateiTextServiceTest extends TestCase
{
    private string $ablage = '';

    protected function setUp(): void
    {
        $this->ablage = sys_get_temp_dir() . '/pwdtext-' . bin2hex(random_bytes(6));
        mkdir($this->ablage, 0700);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->ablage . '/*') ?: [] as $datei) {
            unlink($datei);
        }
        rmdir($this->ablage);
    }

    private function dienst(?GeschaeftDokumentService $dokumente = null): DateiTextService
    {
        return new DateiTextService(
            $this->createStub(IDBConnection::class),
            $this->createStub(IRootFolder::class),
            $this->createStub(ITempManager::class),
            $dokumente ?? $this->createStub(GeschaeftDokumentService::class),
            $this->createStub(LoggerInterface::class),
        );
    }

    /** @param array<string, string> $eintraege */
    private function zip(string $name, array $eintraege): string
    {
        $pfad = $this->ablage . '/' . $name;
        $zip = new \ZipArchive();
        $zip->open($pfad, \ZipArchive::CREATE);
        foreach ($eintraege as $eintrag => $inhalt) {
            $zip->addFromString($eintrag, $inhalt);
        }
        $zip->close();
        return $pfad;
    }

    public function testDocxLiefertDenTextDerAbsaetze(): void
    {
        $pfad = $this->zip('antrag.docx', [
            'word/document.xml' => '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Antrag zum</w:t></w:r><w:r><w:t xml:space="preserve"> Veloweg</w:t></w:r></w:p>'
                . '<w:p><w:r><w:t>Kosten &amp; Nutzen</w:t></w:r></w:p></w:body></w:document>',
        ]);
        $text = $this->dienst()->textAusDatei($pfad, 'docx');
        self::assertStringContainsString('Antrag zum Veloweg', $text);
        self::assertStringContainsString("\nKosten & Nutzen", $text);
        self::assertStringNotContainsString('<w:', $text);
    }

    public function testOdtLiefertDenTextDerAbsaetze(): void
    {
        $pfad = $this->zip('notiz.odt', [
            'mimetype' => 'application/vnd.oasis.opendocument.text',
            'content.xml' => '<office:document-content><office:body><office:text><text:h>Schulhausplanung</text:h>'
                . '<text:p>Zweite <text:span>Etappe</text:span></text:p></office:text></office:body></office:document-content>',
        ]);
        $text = $this->dienst()->textAusDatei($pfad, 'odt');
        self::assertStringContainsString('Schulhausplanung', $text);
        self::assertStringContainsString('Zweite Etappe', $text);
    }

    public function testTxtUndMdKommenAlsText(): void
    {
        file_put_contents($this->ablage . '/a.md', "# Lärmschutz\n\n- Strasse");
        file_put_contents($this->ablage . '/b.txt', mb_convert_encoding('Grünfläche', 'Windows-1252', 'UTF-8'));
        self::assertStringContainsString('Lärmschutz', $this->dienst()->textAusDatei($this->ablage . '/a.md', 'md'));
        self::assertSame('Grünfläche', $this->dienst()->textAusDatei($this->ablage . '/b.txt', 'txt'), 'Windows-1252 wird zu UTF-8');
    }

    public function testPdfGehtUeberDenLeserDerAmtlichenDokumente(): void
    {
        $dokumente = $this->createMock(GeschaeftDokumentService::class);
        $dokumente->expects(self::once())->method('textAusPdf')->with('/pfad/x.pdf')->willReturn('Text aus dem PDF');
        self::assertSame('Text aus dem PDF', $this->dienst($dokumente)->textAusDatei('/pfad/x.pdf', 'pdf'));
    }

    public function testEinZuGrosserEntpackterEintragWirdNichtGelesen(): void
    {
        // 51 MB Nullen packen auf wenige KB; gelesen würden sie 51 MB Speicher.
        $pfad = $this->zip('gross.docx', ['word/document.xml' => str_repeat('0', 51 * 1048576)]);
        self::assertLessThan(1048576, filesize($pfad), 'die gepackte Datei ist klein');
        $this->expectExceptionMessage('entpackt grösser als 50 MB');
        $this->dienst()->textAusDatei($pfad, 'docx');
    }

    public function testNurLesbareLiefertNurDiePfadeDieDerBenutzerSieht(): void
    {
        $ordner = $this->createStub(\OCP\Files\Folder::class);
        $ordner->method('nodeExists')->willReturnCallback(
            static fn (string $pfad): bool => $pfad === 'Fraktion/10_Sitzungen/2026/2026-03-02-a.pdf',
        );
        $pfade = ['10_Sitzungen/2026/2026-03-02-a.pdf', '10_Sitzungen/2026/2026-03-02-geheim.pdf'];
        self::assertSame(['10_Sitzungen/2026/2026-03-02-a.pdf'], $this->dienst()->nurLesbare($pfade, $ordner));
        self::assertSame([], $this->dienst()->nurLesbare($pfade, null), 'ohne Benutzer ist nichts lesbar');
    }

    public function testEinKaputtesOfficeDokumentNenntDenGrund(): void
    {
        file_put_contents($this->ablage . '/kaputt.docx', 'kein Zip');
        $this->expectExceptionMessage('kein lesbares Office-Dokument');
        $this->dienst()->textAusDatei($this->ablage . '/kaputt.docx', 'docx');
    }
}
