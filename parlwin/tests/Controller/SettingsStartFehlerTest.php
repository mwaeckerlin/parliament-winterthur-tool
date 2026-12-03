<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\SettingsController;
use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Service\EreignisService;
use OCA\ParliamentWinterthur\Service\SyncLockService;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;

final class SettingsStartFehlerTest extends TestCase {
    public function testStartfehlerNachProcOpenErhaeltDenAbgeschlossenenLauf(): void {
        $this->pruefeStartfehler('abgeschlossen');
    }

    public function testStartfehlerNachProcOpenErhaeltDenAbgebrochenenLauf(): void {
        $this->pruefeStartfehler('abgebrochen');
    }

    public function testStartfehlerNachProcOpenErhaeltDenFehlerstand(): void {
        $this->pruefeStartfehler('fehler');
    }

    public function testStartfehlerNachProcOpenUebernimmtDasBereitsProtokollierteEnde(): void {
        $this->pruefeStartfehler('abgeschlossen', true);
    }

    public function testStartfehlerNachProcOpenErhaeltDenEndstandOhneProtokolleintrag(): void {
        $this->pruefeStartfehler('abgeschlossen', false, false);
    }

    public function testStartfehlerOhneGespeichertesEndeWirdAlsFehlerGemeldet(): void {
        $this->pruefeStartfehler('queued', false, false);
    }

    private function pruefeStartfehler(string $phase, bool $fortschrittWartet = false, bool $mitProtokoll = true): void {
        $pfad = sys_get_temp_dir() . '/parlwin-startfehler-' . bin2hex(random_bytes(8));
        $lock = new SyncLockService($pfad);
        $werte = [];
        $fertig = null;
        $eintrag = null;
        $fehlerGesehen = false;
        $nachDemStartGeschrieben = [];
        $config = $this->createStub(IConfig::class);
        $config->method('getAppValue')->willReturnCallback(static function (string $app, string $key, string $default = '') use (&$werte): string { return $werte[$key] ?? $default; });
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$werte, &$nachDemStartGeschrieben): void {
            $werte[$key] = $value;
            if (SyncStartProbe::$gestartet && $key === 'sync_progress') $nachDemStartGeschrieben[] = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
        });
        $service = $this->createStub(EreignisService::class);
        $service->method('syncStand')->willReturnCallback(static function () use (&$werte, &$eintrag, &$fehlerGesehen): array {
            if (SyncStartProbe::$gestartet && !$fehlerGesehen) {
                $fehlerGesehen = true;
                throw new \RuntimeException('Kontrollierter Fehler der PID-Erfassung nach proc_open');
            }
            return [
                'lauf' => json_decode($werte['sync_lauf'] ?? '[]', true, 512, JSON_THROW_ON_ERROR),
                'fortschritt' => json_decode($werte['sync_progress'] ?? '[]', true, 512, JSON_THROW_ON_ERROR),
                'ereignis' => $eintrag,
            ];
        });
        $service->method('ersetzeSyncFortschritt')->willReturnCallback(static function (array $vorher, array $nachher) use (&$werte): bool {
            if (json_decode($werte['sync_progress'] ?? '[]', true, 512, JSON_THROW_ON_ERROR) !== $vorher) return false;
            $werte['sync_progress'] = json_encode($nachher, JSON_THROW_ON_ERROR);
            return true;
        });
        $controller = (new \ReflectionClass(SettingsController::class))->newInstanceWithoutConstructor();
        foreach (['config' => $config, 'ereignisse' => $service, 'syncLockService' => $lock, 'userSession' => null] as $key => $value) {
            (new \ReflectionProperty(SettingsController::class, $key))->setValue($controller, $value);
        }
        SyncStartProbe::$beimStart = static function (array $command) use (&$werte, &$fertig, &$eintrag, $phase, $fortschrittWartet, $mitProtokoll): void {
            $lauf = json_decode($werte['sync_lauf'], true, 512, JSON_THROW_ON_ERROR);
            self::assertContains('--lauf-id=' . $lauf['id'], $command);
            $fertig = json_decode($werte['sync_progress'], true, 512, JSON_THROW_ON_ERROR);
            if ($phase === 'queued') return;
            $fertig['running'] = false;
            $fertig['phase'] = $phase;
            $fertig['phaseLabel'] = match ($phase) { 'abgeschlossen' => 'Synchronisation abgeschlossen', 'abgebrochen' => 'Synchronisation abgebrochen', default => 'Fehler' };
            $fertig['finishedAt'] = '2026-11-09T20:00:00+00:00';
            $fertig['updatedAt'] = $fertig['finishedAt'];
            $fertig['error'] = $phase === 'abgeschlossen' ? null : 'Bereits gespeicherter Endstand';
            if (!$fortschrittWartet) $werte['sync_progress'] = json_encode($fertig, JSON_THROW_ON_ERROR);
            if ($mitProtokoll) {
                $eintrag = new Ereignis();
                $eintrag->setLaufId($lauf['id']);
                $eintrag->setLaufPhase($phase);
                $eintrag->setZeitpunkt(1234);
                $eintrag->setMeldung('Bereits gespeicherter Endstand');
            }
        };
        SyncStartProbe::$aktiv = true;
        try {
            $antwort = $controller->run();
            self::assertTrue(SyncStartProbe::$gestartet, 'Der tatsächliche Controller hat proc_open nicht erreicht');
            self::assertTrue($fehlerGesehen, 'Der Fehler nach proc_open wurde nicht erreicht');
            self::assertSame(500, $antwort->getStatus(), 'Die bestehende Antwort für den Fehler der Starterfassung bleibt erhalten');
            self::assertStringContainsString('Kontrollierter Fehler der PID-Erfassung nach proc_open', $antwort->getData()['fehler']);
            $nachher = json_decode($werte['sync_progress'], true, 512, JSON_THROW_ON_ERROR);
            self::assertSame($fertig['laufId'], $nachher['laufId']);
            if ($phase === 'queued') {
                self::assertFalse($nachher['running']);
                self::assertSame('fehler', $nachher['phase']);
                self::assertCount(1, $nachDemStartGeschrieben);
                return;
            } elseif ($fortschrittWartet) {
                self::assertFalse($nachher['running']);
                self::assertSame('abgeschlossen', $nachher['phase']);
                self::assertNotNull($nachher['finishedAt']);
            } else {
                self::assertSame($fertig, $nachher, 'Der Startfehler überschreibt den bereits gespeicherten Endstand desselben Laufs');
            }
            self::assertSame([], $nachDemStartGeschrieben, 'Ein alter queued-Stand wurde nach dem Start über IConfig veröffentlicht');
        } finally {
            SyncStartProbe::zuruecksetzen();
            $lock->release();
            foreach ([$pfad, $pfad . '.zustand', $pfad . '.pid', $pfad . '.abbruch'] as $file) if (is_file($file)) unlink($file);
        }
    }
}

/** Kontrollierte Systemaufrufe ausschliesslich während dieses eigenen Fixtures. */
final class SyncStartProbe {
    public static bool $aktiv = false;
    public static bool $gestartet = false;
    public static mixed $beimStart = null;
    public static mixed $handle = null;

    public static function zuruecksetzen(): void {
        self::$aktiv = false;
        self::$gestartet = false;
        self::$beimStart = null;
        if (is_resource(self::$handle)) fclose(self::$handle);
        self::$handle = null;
    }
}

namespace OCA\ParliamentWinterthur\Controller;

use OCA\ParliamentWinterthur\Tests\Controller\SyncStartProbe;

function is_file(string $file): bool {
    if (SyncStartProbe::$aktiv && $file === '/app/occ') return true;
    return \is_file($file);
}

function function_exists(string $name): bool {
    if (SyncStartProbe::$aktiv && $name === 'proc_open') return true;
    return \function_exists($name);
}

function ini_get(string $name): string|false {
    if (SyncStartProbe::$aktiv && $name === 'disable_functions') return '';
    return \ini_get($name);
}

function proc_open(mixed $command, array $descriptors, array &$pipes, ?string $cwd = null, ?array $env = null, ?array $options = null): mixed {
    if (!SyncStartProbe::$aktiv) return \proc_open($command, $descriptors, $pipes, $cwd, $env, $options);
    SyncStartProbe::$gestartet = true;
    (SyncStartProbe::$beimStart)($command);
    $pipes = [];
    return SyncStartProbe::$handle = \fopen('php://temp', 'w+');
}

function proc_get_status(mixed $handle): array|false {
    if (SyncStartProbe::$aktiv && $handle === SyncStartProbe::$handle) return ['pid' => 424242, 'running' => false];
    return \proc_get_status($handle);
}
