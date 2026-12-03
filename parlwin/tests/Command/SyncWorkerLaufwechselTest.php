<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Command;

use OCA\ParliamentWinterthur\Command\SyncCommand;
use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Service\EreignisService;
use OCA\ParliamentWinterthur\Service\SyncLockService;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

final class SyncWorkerLaufwechselTest extends TestCase {
    public function testVerspaeteterWorkerErhaeltDenNeuerenLauf(): void {
        $this->pruefeAbgelehntenWorker('neuer-lauf', null);
    }

    public function testVerspaeteterWorkerErhaeltDenGespeichertenAbschluss(): void {
        $ende = new Ereignis();
        $ende->setLaufId('angefragter-lauf');
        $ende->setLaufPhase('abgeschlossen');
        $this->pruefeAbgelehntenWorker('angefragter-lauf', $ende);
    }

    public function testAbbruchVorDemProzessstartBleibtWirksam(): void {
        $this->pruefeAbgelehntenWorker('angefragter-lauf', null, 'abgebrochen');
    }

    public function testNachProtokolliertemAbschlussFolgtNurDerEndstand(): void {
        $pfad = sys_get_temp_dir() . '/parlwin-worker-abschluss-' . bin2hex(random_bytes(8));
        $werte = [
            'sync_lauf' => json_encode(['id' => 'lauf'], JSON_THROW_ON_ERROR),
            'sync_progress' => json_encode(['laufId' => 'lauf', 'phase' => 'queued', 'running' => true, 'sections' => []], JSON_THROW_ON_ERROR),
        ];
        $eintrag = null;
        $nachAbschluss = [];
        $config = $this->createStub(IConfig::class);
        $config->method('getAppValue')->willReturnCallback(static function (string $app, string $key, string $default = '') use (&$werte): string {
            return $werte[$key] ?? $default;
        });
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$werte, &$eintrag, &$nachAbschluss): void {
            $werte[$key] = $value;
            if ($key === 'sync_progress' && $eintrag !== null) {
                $nachAbschluss[] = json_decode($value, true, 512, JSON_THROW_ON_ERROR)['running'];
            }
        });
        $protokoll = $this->createStub(EreignisService::class);
        $protokoll->method('syncStand')->willReturnCallback(static function () use (&$werte, &$eintrag): array {
            return [
                'fortschritt' => json_decode($werte['sync_progress'], true, 512, JSON_THROW_ON_ERROR),
                'lauf' => json_decode($werte['sync_lauf'], true, 512, JSON_THROW_ON_ERROR), 'ereignis' => $eintrag,
            ];
        });
        $protokoll->method('protokolliere')->willReturnCallback(static function () use (&$eintrag): Ereignis {
            $eintrag = new Ereignis();
            $eintrag->setLaufId('lauf');
            $eintrag->setLaufPhase('abgeschlossen');
            return $eintrag;
        });
        $geschaefte = $this->createStub(\OCA\ParliamentWinterthur\Service\GeschaeftService::class);
        $geschaefte->method('synchronisieren')->willReturn(['neu' => 0, 'aktualisiert' => 0, 'geloescht' => 0]);
        $arbeit = $this->createStub(\OCA\ParliamentWinterthur\Service\FraktionsarbeitService::class);
        $arbeit->method('autoZuweisenKommissionsmitglieder')->willReturn([
            'gepruet' => 0, 'zugewiesen' => 0, 'uebersprungen' => 0, 'ohne_kommission' => 0, 'ohne_passendes_mitglied' => 0,
        ]);
        $lock = new SyncLockService($pfad);
        $command = new SyncCommand(
            $geschaefte,
            $this->createStub(\OCA\ParliamentWinterthur\Service\SitzungService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\MitgliedService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\StadtratsbeschlussService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\KalenderService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\RealtimePublisherService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\ScraperService::class), $lock, $arbeit, $config, $protokoll,
        );
        $input = $this->createStub(InputInterface::class);
        $input->method('getOption')->willReturnCallback(static fn (string $name): mixed => match ($name) {
            'source' => 'test', 'update-progress', 'nur-geschaefte' => true, default => null,
        });
        try {
            self::assertSame(0, (new \ReflectionMethod($command, 'execute'))->invoke($command, $input, $this->createStub(OutputInterface::class)));
            self::assertSame([false], $nachAbschluss);
            self::assertSame('abgeschlossen', json_decode($werte['sync_progress'], true, 512, JSON_THROW_ON_ERROR)['phase']);
        } finally {
            $lock->release();
            foreach ([$pfad, $pfad . '.zustand', $pfad . '.pid', $pfad . '.abbruch'] as $datei) {
                if (is_file($datei)) unlink($datei);
            }
        }
    }

    private function pruefeAbgelehntenWorker(string $laufId, ?Ereignis $ende, string $phase = 'queued'): void {
        $pfad = sys_get_temp_dir() . '/parlwin-worker-kennung-' . bin2hex(random_bytes(8));
        $lock = new SyncLockService($pfad);
        $lock->pidSetzen(424242);
        $lock->abbruchAnfordern();
        $config = $this->createMock(IConfig::class);
        $config->expects(self::never())->method('setAppValue');
        $protokoll = $this->createStub(EreignisService::class);
        $protokoll->method('syncStand')->willReturn([
            'fortschritt' => ['laufId' => $laufId, 'running' => $phase === 'queued', 'phase' => $phase],
            'lauf' => ['id' => $laufId], 'ereignis' => $ende,
        ]);
        $scraper = $this->createMock(\OCA\ParliamentWinterthur\Service\ScraperService::class);
        $scraper->expects(self::never())->method('prefetchTopLevelListen');
        $command = new SyncCommand(
            $this->createStub(\OCA\ParliamentWinterthur\Service\GeschaeftService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\SitzungService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\MitgliedService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\StadtratsbeschlussService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\KalenderService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\RealtimePublisherService::class),
            $scraper, $lock,
            $this->createStub(\OCA\ParliamentWinterthur\Service\FraktionsarbeitService::class),
            $config, $protokoll,
        );
        $input = $this->createStub(InputInterface::class);
        $input->method('getOption')->willReturnCallback(static fn (string $name): mixed => match ($name) {
            'lauf-id' => 'angefragter-lauf', 'source' => 'admin-ui', 'update-progress' => true,
            default => null,
        });
        try {
            $resultat = (new \ReflectionMethod($command, 'execute'))->invoke($command, $input, $this->createStub(OutputInterface::class));
            self::assertSame(0, $resultat);
            self::assertSame(424242, $lock->pidLesen());
            self::assertTrue($lock->abbruchAngefordert());
            self::assertFalse($lock->isLocked());
        } finally {
            $lock->pidSetzen(null);
            $lock->abbruchAufheben();
            $lock->release();
            foreach ([$pfad, $pfad . '.zustand'] as $datei) {
                if (is_file($datei)) unlink($datei);
            }
        }
    }
}
