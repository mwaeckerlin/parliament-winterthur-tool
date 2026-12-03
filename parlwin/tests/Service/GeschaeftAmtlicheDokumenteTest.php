<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Db\Geschaeft;
use OCA\ParliamentWinterthur\Db\GeschaeftAktionMapper;
use OCA\ParliamentWinterthur\Db\GeschaeftDokument;
use OCA\ParliamentWinterthur\Db\GeschaeftEreignisMapper;
use OCA\ParliamentWinterthur\Db\GeschaeftMapper;
use OCA\ParliamentWinterthur\Db\GeschaeftZustaendigkeitMapper;
use OCA\ParliamentWinterthur\Db\FraktionsrolleMapper;
use OCA\ParliamentWinterthur\Db\KommissionMapper;
use OCA\ParliamentWinterthur\Db\MitgliedMapper;
use OCA\ParliamentWinterthur\Db\NotizRevisionMapper;
use OCA\ParliamentWinterthur\Service\FraktionsarbeitService;
use OCA\ParliamentWinterthur\Service\GeschaeftDokumentService;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

/**
 * Die amtlichen Dokumente stehen an jedem Geschäft (F121): In der Übersicht mit
 * Titel, Kategorie und Datum. Der Inhalt kommt über den einzelnen Abruf.
 */
class GeschaeftAmtlicheDokumenteTest extends TestCase
{
    private function dokument(): GeschaeftDokument
    {
        $dokument = new GeschaeftDokument();
        $dokument->setId(7);
        $dokument->setGeschaeftId(42);
        $dokument->setExternId('6821653');
        $dokument->setTitel('2026.15V');
        $dokument->setKategorie('Vorstoss');
        $dokument->setDatum('2026-03-02');
        $dokument->setUrl('https://parlament.winterthur.ch/_doc/6821653');
        $dokument->setMarkdown("# Schriftliche Anfrage\n\nWelche Immobilien …\n");
        $dokument->setStruktur('[{"art":"titel","seite":1,"text":"Schriftliche Anfrage"}]');
        $dokument->setSeiten(2);
        return $dokument;
    }

    private function geschaeft(): Geschaeft
    {
        $geschaeft = new Geschaeft();
        $geschaeft->setId(42);
        $geschaeft->setNummer('2026.15');
        $geschaeft->setTitel('Zweck der Immobilien im Finanzhaushalt');
        return $geschaeft;
    }

    private function dienst(?GeschaeftMapper $geschaeftMapper = null): FraktionsarbeitService
    {
        $geschaeftMapper ??= $this->createStub(GeschaeftMapper::class);
        $geschaeftMapper->method('find')->willReturn($this->geschaeft());

        $aktionMapper = $this->createStub(GeschaeftAktionMapper::class);
        $aktionMapper->method('findByGeschaeft')->willReturn([]);
        $aktionMapper->method('findLetzterGueltigerBeschluss')->willReturn(null);
        $aktionMapper->method('findAktuellesVotum')->willReturn(null);

        $zustaendigkeitMapper = $this->createStub(GeschaeftZustaendigkeitMapper::class);
        $zustaendigkeitMapper->method('findAktiveByGeschaeft')->willReturn([]);
        $zustaendigkeitMapper->method('findHauptByGeschaeft')->willReturn(null);

        $dokumente = $this->createMock(GeschaeftDokumentService::class);
        $dokumente->expects(self::never())->method('zuGeschaeft');
        $dokumente->method('zuGeschaeften')->willReturn([42 => [$this->dokument()]]);
        $dokumente->method('koepfeZuGeschaeften')->willReturn([42 => [['dokument' => $this->dokument(), 'hatInhalt' => true]]]);

        return new FraktionsarbeitService(
            $geschaeftMapper,
            $aktionMapper,
            $zustaendigkeitMapper,
            $this->createStub(FraktionsrolleMapper::class),
            $this->createStub(MitgliedMapper::class),
            $this->createStub(KommissionMapper::class),
            $this->createStub(GeschaeftEreignisMapper::class),
            $this->createStub(IConfig::class),
            $this->createStub(IUserSession::class),
            $this->createStub(IGroupManager::class),
            $this->createStub(NotizRevisionMapper::class),
            $dokumente,
        );
    }

    public function testDieUebersichtTraegtDieDokumenteOhneInhalt(): void
    {
        $liste = $this->dienst()->angereicherteGeschaefte([$this->geschaeft()]);
        $dokumente = $liste[0]['amtlicheDokumente'] ?? [];
        self::assertCount(1, $dokumente);
        self::assertSame('2026.15V', $dokumente[0]['titel']);
        self::assertSame('Vorstoss', $dokumente[0]['kategorie']);
        self::assertSame(2, $dokumente[0]['seiten']);
        self::assertArrayNotHasKey(
            'markdown',
            $dokumente[0],
            'der Inhalt kommt erst beim Aufklappen — sonst trägt die Liste Megabyte',
        );
    }

    public function testDasGeoeffneteGeschaeftTraegtDokumenteOhneInhalt(): void
    {
        $daten = $this->dienst()->angereichertesGeschaeft(42);
        $dokumente = $daten['amtlicheDokumente'] ?? [];
        self::assertCount(1, $dokumente);
        self::assertSame('2026.15V', $dokumente[0]['titel']);
        self::assertTrue($dokumente[0]['hatInhalt']);
        self::assertArrayNotHasKey('markdown', $dokumente[0]);
        self::assertArrayNotHasKey('abschnitte', $dokumente[0]);
    }

    public function testGeschaefteEinerSitzungWerdenZusammenMitGeloeschtenGelesen(): void
    {
        $geschaeft = $this->geschaeft();
        $geschaeft->setGeloescht(true);
        $mapper = $this->createMock(GeschaeftMapper::class);
        $mapper->expects(self::once())->method('findByIds')->with([42], true)->willReturn([$geschaeft]);
        $daten = $this->dienst($mapper)->angereicherteGeschaefteNachIds([42], true);
        self::assertCount(1, $daten);
        self::assertTrue($daten[0]['geloescht']);
        self::assertArrayNotHasKey('markdown', $daten[0]['amtlicheDokumente'][0]);
    }

    private function dokumentDienst(\OCA\ParliamentWinterthur\Db\GeschaeftDokumentMapper $mapper): GeschaeftDokumentService
    {
        return new GeschaeftDokumentService(
            $mapper,
            $this->createStub(\OCA\ParliamentWinterthur\Service\DokumentInhaltParser::class),
            $this->createStub(\OCP\Http\Client\IClientService::class),
            $this->createStub(\OCP\ITempManager::class),
            $this->createStub(\Psr\Log\LoggerInterface::class),
        );
    }

    /**
     * F149: Ein Dokument kommt nur über das Geschäft, zu dem es gehört.
     */
    public function testEinDokumentKommtNurUeberSeinGeschaeft(): void
    {
        $mapper = $this->createStub(\OCA\ParliamentWinterthur\Db\GeschaeftDokumentMapper::class);
        $mapper->method('find')->willReturn($this->dokument());
        $dienst = $this->dokumentDienst($mapper);

        self::assertSame(7, $dienst->einDokument(42, 7)?->getId());
        self::assertNull($dienst->einDokument(41, 7), 'ein Dokument von Geschäft 42 über Geschäft 41');
    }

    public function testEinUnbekanntesDokumentIstNichtGefunden(): void
    {
        $mapper = $this->createStub(\OCA\ParliamentWinterthur\Db\GeschaeftDokumentMapper::class);
        $mapper->method('find')->willThrowException(new \OCP\AppFramework\Db\DoesNotExistException('weg'));

        self::assertNull($this->dokumentDienst($mapper)->einDokument(42, 99));
    }
}
