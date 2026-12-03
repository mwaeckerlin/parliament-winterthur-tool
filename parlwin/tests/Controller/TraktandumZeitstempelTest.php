<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\TraktandumController;
use OCA\ParliamentWinterthur\Db\Traktandum;
use OCA\ParliamentWinterthur\Service\FraktionsarbeitService;
use OCA\ParliamentWinterthur\Service\NotizService;
use OCA\ParliamentWinterthur\Service\RealtimePublisherService;
use OCA\ParliamentWinterthur\Service\SitzungService;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class TraktandumZeitstempelTest extends TestCase {
    private function aktualisiere(array $notiz): array {
        $request = $this->createStub(IRequest::class);
        $request->method('offsetExists')->willReturnCallback(static fn (string $name): bool => $name === 'notizen');
        $request->method('getParam')->willReturnCallback(static fn (string $name, mixed $standard = null): mixed => $name === 'notizen' ? [$notiz] : $standard);
        $gespeichert = [];
        $service = $this->createStub(SitzungService::class);
        $service->method('aktualisiereInternesTraktandum')->willReturnCallback(static function (int $id, array $felder) use (&$gespeichert): Traktandum {
            $gespeichert = json_decode($felder['notizen'], true, 512, JSON_THROW_ON_ERROR);
            $traktandum = new Traktandum();
            $traktandum->setId($id);
            $traktandum->setNotizen($felder['notizen']);
            return $traktandum;
        });
        $controller = new TraktandumController($request, $service,
            $this->createStub(FraktionsarbeitService::class), $this->createStub(RealtimePublisherService::class),
            $this->createStub(IUserSession::class), $this->createStub(NotizService::class), $this->createStub(LoggerInterface::class));
        self::assertSame(200, $controller->update(7, 42)->getStatus());
        return $gespeichert;
    }

    public function testEinFehlenderNotizzeitpunktWirdAlsUtcSqlZeitstempelGespeichert(): void {
        $vorherigeZone = date_default_timezone_get();
        try {
            foreach (['UTC', 'Europe/Zurich'] as $zone) {
                date_default_timezone_set($zone);
                $vorher = time();
                $notizen = $this->aktualisiere(['text' => 'Neue Notiz']);
                $nachher = time();
                self::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $notizen[0]['datum']);
                $zeitpunkt = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $notizen[0]['datum'], new \DateTimeZone('UTC'));
                self::assertInstanceOf(\DateTimeImmutable::class, $zeitpunkt);
                self::assertGreaterThanOrEqual($vorher, $zeitpunkt->getTimestamp(), $zone);
                self::assertLessThanOrEqual($nachher, $zeitpunkt->getTimestamp(), $zone);
            }
        } finally { date_default_timezone_set($vorherigeZone); }
    }

    public function testEinGespeicherterFruehererNotizzeitpunktBleibtUnveraendert(): void {
        $notizen = $this->aktualisiere(['text' => 'Bestehende Notiz', 'datum' => '24.05.2026 10:00', 'uid' => 'autor', 'displayName' => 'Autor']);
        self::assertSame('24.05.2026 10:00', $notizen[0]['datum']);
        self::assertSame('autor', $notizen[0]['uid']);
        self::assertSame('Autor', $notizen[0]['displayName']);
    }
}
