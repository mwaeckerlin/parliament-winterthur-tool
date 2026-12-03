<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Service\DokumentOriginalService;
use OCP\Files\IAppData;
use PHPUnit\Framework\TestCase;

/**
 * Name und Inhalt des abgelegten Original-PDF (F121): Zwei Nummern teilen sich
 * keine Datei, und nur ein PDF wird abgelegt.
 */
class DokumentOriginalServiceTest extends TestCase
{
    public function testEineGewoehnlicheNummerBleibtImNamen(): void
    {
        self::assertSame('6821653.pdf', DokumentOriginalService::dateiname('6821653'));
        self::assertSame('a-b_c.pdf', DokumentOriginalService::dateiname('a-b_c'));
    }

    public function testNummernMitUnterschiedlichenSonderzeichenHabenVerschiedeneNamen(): void
    {
        $a = DokumentOriginalService::dateiname('a/b');
        $b = DokumentOriginalService::dateiname('a_b');
        self::assertNotSame($a, $b, '«a/b» und «a_b» meinen verschiedene Dokumente');
        self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]+\.pdf$/', $a, 'der Name enthält nichts, das ein Pfad deuten könnte');
        self::assertSame('a_b.pdf', $b);
    }

    public function testEineLeereNummerHatKeinenNamen(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        DokumentOriginalService::dateiname('');
    }

    public function testEineLeereNummerFindetKeineDatei(): void
    {
        self::assertNull((new DokumentOriginalService($this->createStub(IAppData::class)))->datei(''));
    }

    public function testEinGeladenerInhaltOhnePdfKopfWirdNichtAbgelegt(): void
    {
        $pfad = tempnam(sys_get_temp_dir(), 'parlwin-original-');
        self::assertNotFalse($pfad);
        file_put_contents($pfad, '<html><body>Fehler 503</body></html>');
        $appData = $this->createMock(IAppData::class);
        $appData->expects(self::never())->method('newFolder');
        $appData->expects(self::never())->method('getFolder');
        try {
            $this->expectExceptionMessage('kein PDF');
            (new DokumentOriginalService($appData))->speichere('6821653', $pfad);
        } finally {
            unlink($pfad);
        }
    }
}
