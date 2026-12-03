<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\SitzungSucheController;
use OCA\ParliamentWinterthur\Service\SitzungSucheService;
use OCP\AppFramework\Http;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

/**
 * Die Suche der Ansicht «Sitzungen» nimmt die Sitzungen, die die Ansicht zeigt,
 * als Liste von Nummern entgegen und weist alles andere ab.
 */
class SitzungSucheControllerTest extends TestCase
{
    /** @param list<int>|null $erwartet die Sitzungen, die der Dienst erhalten muss; null heisst: der Dienst wird nicht aufgerufen */
    private function controller(?string $sitzungen, ?array $erwartet): SitzungSucheController
    {
        $request = $this->createStub(IRequest::class);
        $request->method('getParam')->willReturnCallback(
            static fn (string $name, mixed $standard = null): mixed => match ($name) {
                'begriff' => 'Wort',
                'sitzungen' => $sitzungen ?? $standard,
                default => $standard,
            },
        );
        $dienst = $this->createMock(SitzungSucheService::class);
        if ($erwartet === null) {
            $dienst->expects(self::never())->method('suche');
        } else {
            $dienst->expects(self::once())->method('suche')
                ->with('Wort', null, $erwartet)
                ->willReturn(['sitzungIds' => [], 'traktandumIds' => [], 'geschaeftIds' => []]);
        }
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn(null);
        return new SitzungSucheController($request, $dienst, $session, $this->createStub(IRootFolder::class));
    }

    public function testEineEinzelneUndEineLangeListeKommenAlsZahlenAnDenDienst(): void
    {
        self::assertSame(Http::STATUS_OK, $this->controller('999999999', [999999999])->suche()->getStatus());
        $viele = range(1, 4000);
        self::assertSame(Http::STATUS_OK, $this->controller(implode(',', $viele), $viele)->suche()->getStatus());
    }

    public function testEineLeereListeHeisstKeineSitzung(): void
    {
        self::assertSame(Http::STATUS_OK, $this->controller('', [])->suche()->getStatus());
    }

    public function testKeineListeHeisstAlleSitzungen(): void
    {
        $request = $this->createStub(IRequest::class);
        $request->method('getParam')->willReturnCallback(
            static fn (string $name, mixed $standard = null): mixed => $name === 'begriff' ? 'Wort' : $standard,
        );
        $dienst = $this->createMock(SitzungSucheService::class);
        $dienst->expects(self::once())->method('suche')->with('Wort', null, null)
            ->willReturn(['sitzungIds' => [], 'traktandumIds' => [], 'geschaeftIds' => []]);
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn(null);
        $controller = new SitzungSucheController($request, $dienst, $session, $this->createStub(IRootFolder::class));
        self::assertSame(Http::STATUS_OK, $controller->suche()->getStatus());
    }

    public function testEinZuLangerBegriffWirdAbgewiesen(): void
    {
        $request = $this->createStub(IRequest::class);
        $request->method('getParam')->willReturnCallback(
            static fn (string $name, mixed $standard = null): mixed => $name === 'begriff' ? str_repeat('ä', SitzungSucheService::BEGRIFF_HOECHSTENS + 1) : $standard,
        );
        $dienst = $this->createMock(SitzungSucheService::class);
        $dienst->expects(self::never())->method('suche');
        $controller = new SitzungSucheController($request, $dienst, $this->createStub(IUserSession::class), $this->createStub(IRootFolder::class));
        self::assertSame(Http::STATUS_BAD_REQUEST, $controller->suche()->getStatus());
    }

    public function testEinBegriffAmHoechstmassWirdAngenommen(): void
    {
        $begriff = str_repeat('ä', SitzungSucheService::BEGRIFF_HOECHSTENS);
        $request = $this->createStub(IRequest::class);
        $request->method('getParam')->willReturnCallback(
            static fn (string $name, mixed $standard = null): mixed => $name === 'begriff' ? $begriff : $standard,
        );
        $dienst = $this->createMock(SitzungSucheService::class);
        $dienst->expects(self::once())->method('suche')->willReturn(['sitzungIds' => [], 'traktandumIds' => [], 'geschaeftIds' => []]);
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn(null);
        $controller = new SitzungSucheController($request, $dienst, $session, $this->createStub(IRootFolder::class));
        self::assertSame(Http::STATUS_OK, $controller->suche()->getStatus());
    }

    public function testEinBegriffUnterDerMindestlaengeSuchtNichts(): void
    {
        $dienst = new SitzungSucheService($this->createStub(\OCP\IDBConnection::class), $this->createStub(\OCA\ParliamentWinterthur\Db\GeschaeftDokumentMapper::class));
        $leer = ['sitzungIds' => [], 'traktandumIds' => [], 'geschaeftIds' => []];
        self::assertSame($leer, $dienst->suche('ab', null), 'zwei Zeichen suchen nichts, auch ohne Datenbankzugriff');
        self::assertSame($leer, $dienst->suche('  a ', null));
    }

    /** @return list<array{string}> */
    public static function ungueltigeListen(): array
    {
        return [['abc'], ['1,,2'], ['1,2,'], ['-1'], ['1;2'], ['12345678901'], [implode(',', range(1, 5001))]];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('ungueltigeListen')]
    public function testUngueltigeListenWerdenAbgewiesen(string $liste): void
    {
        $antwort = $this->controller($liste, null)->suche();
        self::assertSame(Http::STATUS_BAD_REQUEST, $antwort->getStatus());
    }
}
