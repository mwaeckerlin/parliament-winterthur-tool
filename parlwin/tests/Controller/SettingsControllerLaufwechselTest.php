<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\SettingsController;
use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Service\EreignisService;
use OCA\ParliamentWinterthur\Service\SyncLockService;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;

final class SettingsControllerLaufwechselTest extends TestCase {
    public function testAlterAbbruchErhaeltDenInzwischenGestartetenLauf(): void {
        $this->pruefeLaufende(true);
    }

    public function testUnveraenderterLaufErhaeltSeinProtokolliertesEnde(): void {
        $this->pruefeLaufende(false);
    }

    public function testAbbruchVorDemProzessstartProtokolliertDenUrspruenglichenAusloeser(): void {
        $werte = [];
        $config = $this->createStub(IConfig::class);
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$werte): void {
            $werte[$key] = $value;
        });
        $protokoll = $this->createMock(EreignisService::class);
        $protokoll->method('syncStand')->willReturn([
            'fortschritt' => ['laufId' => 'wartender-lauf', 'running' => true, 'phase' => 'queued'],
            'lauf' => ['id' => 'wartender-lauf', 'source' => 'admin-ui', 'ausgeloestVon' => 'anna'], 'ereignis' => null,
        ]);
        $eintrag = new Ereignis();
        $eintrag->setLaufId('wartender-lauf');
        $eintrag->setLaufPhase('abgebrochen');
        $protokoll->expects(self::once())->method('protokolliere')->with(
            'sync', '', false, 'Synchronisation abgebrochen', self::isString(), 'anna', 'wartender-lauf', 'abgebrochen',
        )->willReturn($eintrag);
        $controller = (new \ReflectionClass(SettingsController::class))->newInstanceWithoutConstructor();
        foreach ([
            'config' => $config, 'ereignisse' => $protokoll, 'syncLockService' => $this->createStub(SyncLockService::class),
            'realtimePublisher' => $this->createStub(\OCA\ParliamentWinterthur\Service\RealtimePublisherService::class),
        ] as $name => $wert) {
            (new \ReflectionProperty(SettingsController::class, $name))->setValue($controller, $wert);
        }
        self::assertTrue($controller->cancelSync()->getData()['bereits_beendet']);
        $stand = json_decode($werte['sync_progress'], true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('wartender-lauf', $stand['laufId']);
        self::assertFalse($stand['running']);
        self::assertSame('abgebrochen', $stand['phase']);
    }

    public function testDerProzessstartTraegtDieKennungSeinesAuftrags(): void {
        $controller = (new \ReflectionClass(SettingsController::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty(SettingsController::class, 'userSession'))->setValue($controller, null);
        $argumente = (new \ReflectionMethod(SettingsController::class, 'syncKommando'))
            ->invoke($controller, 'php', 'occ', 'angefragter-lauf');
        self::assertContains('--lauf-id=angefragter-lauf', $argumente);
        self::assertContains('--source=admin-ui', $argumente);
        self::assertContains('--update-progress', $argumente);
    }

    public function testAbbruchGibtDieZustandssperreVorDemWartenAufDenWorkerFrei(): void {
        $pfad = sys_get_temp_dir() . '/parlwin-abbruch-warten-' . bin2hex(random_bytes(8));
        $sperre = new SyncLockService($pfad);
        self::assertTrue($sperre->acquire());
        $sperre->pidSetzen(getmypid());
        $protokoll = $this->createStub(EreignisService::class);
        $protokoll->method('syncStand')->willReturn([
            'fortschritt' => ['laufId' => 'lauf', 'running' => true, 'phase' => 'running'],
            'lauf' => ['id' => 'lauf', 'pid' => getmypid()], 'ereignis' => null,
        ]);
        $prozesse = $this->createMock(\OCA\ParliamentWinterthur\Service\SyncProcessService::class);
        $prozesse->expects(self::once())->method('ensureStopped')->willReturnCallback(static function () use ($pfad): array {
            $probe = fopen($pfad . '.zustand', 'c');
            try {
                self::assertTrue(flock($probe, LOCK_EX | LOCK_NB), 'Die Zustandssperre verhindert das Ende des Workers');
                flock($probe, LOCK_UN);
            } finally {
                fclose($probe);
            }
            return ['stopped' => false, 'forced' => false, 'signalled' => false];
        });
        $controller = (new \ReflectionClass(SettingsController::class))->newInstanceWithoutConstructor();
        foreach ([
            'config' => $this->createStub(IConfig::class), 'ereignisse' => $protokoll,
            'syncLockService' => $sperre, 'syncProcessService' => $prozesse,
            'realtimePublisher' => $this->createStub(\OCA\ParliamentWinterthur\Service\RealtimePublisherService::class),
        ] as $name => $wert) {
            (new \ReflectionProperty(SettingsController::class, $name))->setValue($controller, $wert);
        }
        try {
            self::assertTrue($controller->cancelSync()->getData()['abbruch_angefragt']);
            self::assertTrue($sperre->abbruchAngefordert());
        } finally {
            $sperre->pidSetzen(null);
            $sperre->abbruchAufheben();
            $sperre->release();
            foreach ([$pfad, $pfad . '.zustand'] as $datei) {
                if (is_file($datei)) unlink($datei);
            }
        }
    }

    private function pruefeLaufende(bool $neuerLauf): void {
        $alt = ['laufId' => 'voriger-lauf', 'running' => true, 'phase' => 'running'];
        $neu = ['laufId' => 'neuer-lauf', 'running' => true, 'phase' => 'queued'];
        $gespeichert = $alt;
        $ereignis = new Ereignis();
        $ereignis->setLaufId('voriger-lauf');
        $ereignis->setLaufPhase('abgeschlossen');
        $ereignis->setZeitpunkt(1234);

        $config = $this->createStub(IConfig::class);
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$gespeichert): void {
            if ($key === 'sync_progress') $gespeichert = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
        });
        $protokoll = $this->createStub(EreignisService::class);
        $protokoll->method('syncStand')->willReturn([
            'fortschritt' => $alt, 'lauf' => ['id' => 'voriger-lauf'], 'ereignis' => $ereignis,
        ]);
        // Dieser ergänzende Controller-Test prüft den Aufrufvertrag. Die
        // atomare DB-Bedingung muss zusätzlich am echten DB-Mapper laufen.
        if (method_exists(EreignisService::class, 'ersetzeSyncFortschritt')) {
            $protokoll->method('ersetzeSyncFortschritt')->willReturnCallback(static function (array $vorher, array $nachher) use (&$gespeichert): bool {
                if ($gespeichert !== $vorher) return false;
                $gespeichert = $nachher;
                return true;
            });
        }
        $sperre = $this->createStub(SyncLockService::class);
        $sperre->method('pidLesen')->willReturnCallback(static function () use (&$gespeichert, $neu, $neuerLauf): ?int {
            if ($neuerLauf) $gespeichert = $neu;
            return null;
        });
        $controller = (new \ReflectionClass(SettingsController::class))->newInstanceWithoutConstructor();
        foreach (['config' => $config, 'ereignisse' => $protokoll, 'syncLockService' => $sperre] as $name => $wert) {
            (new \ReflectionProperty(SettingsController::class, $name))->setValue($controller, $wert);
        }

        $antwort = $controller->cancelSync();
        self::assertTrue($antwort->getData()['bereits_beendet']);
        if ($neuerLauf) {
            self::assertSame($neu, $gespeichert, 'Der Abbruch des vorigen Laufs überschreibt den neuen Lauf');
        } else {
            self::assertSame('voriger-lauf', $gespeichert['laufId']);
            self::assertFalse($gespeichert['running']);
            self::assertSame('abgeschlossen', $gespeichert['phase']);
        }
    }
}
