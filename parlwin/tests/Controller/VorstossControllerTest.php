<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\VorstossController;
use OCA\ParliamentWinterthur\Db\Vorstoss;
use OCA\ParliamentWinterthur\Service\DokumentLinkService;
use OCA\ParliamentWinterthur\Service\RealtimePublisherService;
use OCA\ParliamentWinterthur\Service\VorstossService;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Http;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class VorstossControllerTest extends TestCase
{
    private function makeRequest(array $params): IRequest
    {
        $request = $this->createStub(IRequest::class);
        $request->method('getParam')->willReturnCallback(
            static fn (string $key, mixed $default = null): mixed => $params[$key] ?? $default
        );
        return $request;
    }

    private function controller(
        IRequest $request,
        ?VorstossService $service = null,
        ?RealtimePublisherService $realtime = null,
    ): VorstossController {
        return new VorstossController(
            $request,
            $service ?? $this->createStub(VorstossService::class),
            $realtime ?? $this->createStub(RealtimePublisherService::class),
            $this->createStub(IRootFolder::class),
            $this->createStub(IUserSession::class),
            $this->createStub(LoggerInterface::class),
            $this->createStub(DokumentLinkService::class),
        );
    }

    /**
     * Ohne Titel wird nichts angelegt.
     *
     * Die Neu-Maske sammelt die Eingaben und legt erst beim ausdrücklichen
     * Speichern an; ein leerer Titel ist damit kein gültiger Anlege-Auftrag.
     */
    public function testCreateGibt400OhneTitel(): void
    {
        $response = $this->controller($this->makeRequest([]))->create();

        $this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
    }

    public function testCreateGibt201MitVorstoss(): void
    {
        $vorstoss = new Vorstoss();
        $vorstoss->setId(7);
        $vorstoss->setTitel('Mehr Velowege');

        $service = $this->createStub(VorstossService::class);
        $service->method('erstelle')->willReturn($vorstoss);

        $request = $this->makeRequest(['titel' => 'Mehr Velowege', 'herkunft' => 'eigene']);
        $response = $this->controller($request, $service)->create();

        $this->assertSame(Http::STATUS_CREATED, $response->getStatus());
        $this->assertSame('Mehr Velowege', $response->getData()->getTitel());
    }

    public function testUpdateGibt404WennNichtGefunden(): void
    {
        $service = $this->createStub(VorstossService::class);
        $service->method('aktualisiere')->willThrowException(new DoesNotExistException('weg'));

        $request = $this->makeRequest(['titel' => 'X']);
        $response = $this->controller($request, $service)->update(99);

        $this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
    }

    public function testUpdateLiefertDenAktuellenVerlaufMitErhaltenenFeldern(): void {
        $v = new Vorstoss();
        $v->setId(7);
        $v->setTitel('Neuer Titel');
        $daten = $v->jsonSerialize();
        $daten['aktionen'] = [['aktionTyp' => 'aenderung', 'text' => 'Titel geändert']];
        $service = $this->createMock(VorstossService::class);
        $service->expects(self::once())->method('aktualisiere')->with(7, ['titel' => 'Neuer Titel'])->willReturn($v);
        $service->expects(self::once())->method('mitNotizen')->with([$v])->willReturn([$daten]);
        $antwort = $this->controller($this->makeRequest(['titel' => 'Neuer Titel']), $service)->update(7);
        self::assertSame($daten, $antwort->getData());
    }

    public function testAddNotizOhneTextGibt400(): void
    {
        // Leerer Text wird — wie beim Geschäft — im geteilten NotizService
        // abgewiesen (InvalidArgumentException) und vom Controller auf 400 gemappt.
        $service = $this->createStub(VorstossService::class);
        $service->method('notizHinzufuegen')
            ->willThrowException(new \InvalidArgumentException('Notiztext darf nicht leer sein'));

        $response = $this->controller($this->makeRequest([]), $service)->addNotiz(5);
        $this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
    }

    public function testVerknuepfenOhneGeschaeftGibt400(): void
    {
        $response = $this->controller($this->makeRequest([]))->verknuepfen(5);
        $this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
    }

    public function testVerknuepfenSchliesstAbUndGibtVorstoss(): void
    {
        $vorstoss = new Vorstoss();
        $vorstoss->setId(5);
        $vorstoss->setStatus('erledigt');
        $service = $this->createStub(VorstossService::class);
        $service->method('verknuepfen')->willReturn($vorstoss);
        $service->method('mitNotizen')->willReturn([$vorstoss->jsonSerialize() + ['aktionen' => []]]);

        $request = $this->makeRequest(['geschaeftId' => 42]);
        $response = $this->controller($request, $service)->verknuepfen(5);

        $this->assertSame('erledigt', $response->getData()['status']);
    }

    /**
     * Die Verknüpfung schreibt die Priorität des Vorstosses ins Geschäft; die
     * geteilte Liste der Geschäfte erfährt das über `geschaefte.updated` mit
     * der ID des Geschäfts.
     */
    public function testVerknuepfenMeldetAuchDasGeschaeft(): void
    {
        $vorstoss = new Vorstoss();
        $vorstoss->setId(5);
        $service = $this->createStub(VorstossService::class);
        $service->method('verknuepfen')->willReturn($vorstoss);
        $service->method('mitNotizen')->willReturn([$vorstoss->jsonSerialize() + ['aktionen' => []]]);
        $meldungen = [];
        $realtime = $this->createMock(RealtimePublisherService::class);
        $realtime->expects($this->exactly(2))
            ->method('publish')
            ->willReturnCallback(static function (string $typ, array $payload) use (&$meldungen): void {
                $meldungen[] = [$typ, $payload];
            });

        $this->controller($this->makeRequest(['geschaeftId' => 42]), $service, $realtime)->verknuepfen(5);

        $this->assertSame([
            ['vorstoesse.updated', ['id' => 5]],
            ['geschaefte.updated', ['id' => 42, 'grund' => 'verknuepft']],
        ], $meldungen);
    }

    public function testVerknuepfenOhneVorstossMeldetNichts(): void
    {
        $service = $this->createStub(VorstossService::class);
        $service->method('verknuepfen')->willThrowException(new DoesNotExistException('weg'));
        $realtime = $this->createMock(RealtimePublisherService::class);
        $realtime->expects($this->never())->method('publish');

        $response = $this->controller($this->makeRequest(['geschaeftId' => 42]), $service, $realtime)->verknuepfen(5);

        $this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
    }
}
