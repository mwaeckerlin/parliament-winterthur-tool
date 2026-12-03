<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Command;

use OCA\ParliamentWinterthur\Command\SyncCancelCommand;
use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Service\EreignisService;
use OCA\ParliamentWinterthur\Service\RealtimePublisherService;
use OCA\ParliamentWinterthur\Service\SyncLockService;
use OCA\ParliamentWinterthur\Service\SyncProcessService;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

final class SyncCancelQueuedTest extends TestCase {
    public function testCliAbbruchBeendetDenAuftragVorDemProzessstart(): void {
        $pfad = sys_get_temp_dir() . '/parlwin-cli-queued-' . bin2hex(random_bytes(8));
        $fortschritt = ['laufId' => 'wartender-lauf', 'phase' => 'queued', 'running' => true];
        $lauf = ['id' => 'wartender-lauf', 'source' => 'admin-ui', 'ausgeloestVon' => 'anna'];
        $werte = [
            'sync_progress' => json_encode($fortschritt, JSON_THROW_ON_ERROR),
            'sync_lauf' => json_encode($lauf, JSON_THROW_ON_ERROR),
        ];
        $config = $this->createStub(IConfig::class);
        $config->method('getAppValue')->willReturnCallback(static fn (string $app, string $key, string $default = ''): string => $werte[$key] ?? $default);
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$werte): void {
            $werte[$key] = $value;
        });
        $protokoll = $this->createMock(EreignisService::class);
        $protokoll->method('syncStand')->willReturn(['fortschritt' => $fortschritt, 'lauf' => $lauf, 'ereignis' => null]);
        $eintrag = new Ereignis();
        $eintrag->setLaufId('wartender-lauf');
        $eintrag->setLaufPhase('abgebrochen');
        $protokoll->expects(self::once())->method('protokolliere')->with(
            'sync', '', false, 'Synchronisation abgebrochen', self::isString(), 'anna', 'wartender-lauf', 'abgebrochen',
        )->willReturn($eintrag);
        $prozesse = $this->createMock(SyncProcessService::class);
        $prozesse->expects(self::never())->method('ensureStopped');
        $realtime = $this->createStub(RealtimePublisherService::class);
        $ereignisse = [];
        $realtime->method('publish')->willReturnCallback(static function (string $typ) use (&$ereignisse): void {
            $ereignisse[] = $typ;
        });
        $lock = new SyncLockService($pfad);
        $command = new SyncCancelCommand($config, $lock, $realtime, $prozesse, $protokoll);
        try {
            $resultat = (new \ReflectionMethod($command, 'execute'))->invoke(
                $command, $this->createStub(InputInterface::class), $this->createStub(OutputInterface::class),
            );
            self::assertSame(0, $resultat);
            $stand = json_decode($werte['sync_progress'], true, 512, JSON_THROW_ON_ERROR);
            self::assertSame('wartender-lauf', $stand['laufId']);
            self::assertSame('abgebrochen', $stand['phase']);
            self::assertFalse($stand['running']);
            self::assertContains('sync.cancelled', $ereignisse);
            self::assertFalse($lock->abbruchAngefordert());
            self::assertNull($lock->pidLesen());
        } finally {
            foreach ([$pfad, $pfad . '.zustand', $pfad . '.pid', $pfad . '.abbruch'] as $datei) {
                if (is_file($datei)) unlink($datei);
            }
        }
    }
}
