<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\SettingsController;
use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Db\EreignisMapper;
use OCA\ParliamentWinterthur\Service\EreignisService;
use OCA\ParliamentWinterthur\Service\SyncLockService;
use OCA\ParliamentWinterthur\Service\SyncProcessService;
use OCP\IConfig;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class SyncAbbruchProtokollTest extends TestCase {
    private array $db;
    private array $eintraege;
    private string $sperrdatei;
    private EreignisService $ereignisse;

    protected function setUp(): void {
        $this->sperrdatei = sys_get_temp_dir() . '/parlwin-abbruch-protokoll-' . bin2hex(random_bytes(8)) . '.lock';
        $this->db = [
            'sync_progress' => json_encode(['running' => true, 'phase' => 'geschaefte', 'laufId' => 'lauf-eins', 'startedAt' => '2026-11-05T08:00:00+00:00']),
            'sync_lauf' => json_encode(['id' => 'lauf-eins', 'source' => 'admin-ui', 'ausgeloestVon' => 'startnutzer']),
        ];
        $this->eintraege = [];
        $mapper = new class($this->createStub(\OCP\IDBConnection::class), $this->db, $this->eintraege) extends EreignisMapper {
            private array $stand;
            private array $eintraege;
            public function __construct(\OCP\IDBConnection $db, array &$stand, array &$eintraege) { parent::__construct($db); $this->stand =& $stand; $this->eintraege =& $eintraege; }
            public function insert($e) { $e->setId(count($this->eintraege) + 1); $this->eintraege[] = $e; return $e; }
            public function insertEinmalig(Ereignis $e): Ereignis { return $this->findByLaufId((string) $e->getLaufId()) ?? $this->insert($e); }
            public function findByLaufId(string $id): ?Ereignis {
                foreach ($this->eintraege as $e) if ($e->getLaufId() === $id) return $e;
                return null;
            }
            public function syncStand(): array {
                return ['fortschritt' => json_decode($this->stand['sync_progress'] ?? '{}', true), 'lauf' => json_decode($this->stand['sync_lauf'] ?? '{}', true)];
            }
            public function loescheAelterAls(int $zeitpunkt): void {}
        };
        $zeit = new class implements \OCP\AppFramework\Utility\ITimeFactory { public function getTime(): int { return 100; } };
        $this->ereignisse = new EreignisService($mapper, $zeit, $this->createStub(\OCP\IUserSession::class), $this->createStub(IConfig::class));
    }

    protected function tearDown(): void {
        foreach (['', '.abbruch', '.pid'] as $ende) @unlink($this->sperrdatei . $ende);
    }

    /** Jeder Controller besitzt wie Nextcloud seinen eigenen unveränderlichen Lesecache. */
    private function config(): IConfig {
        return new class($this->db) implements IConfig {
            private array $db;
            private array $cache;
            public function __construct(array &$db) { $this->db =& $db; $this->cache = $db; }
            public function getAppValue(string $app, string $key, string $default = ''): string { return $this->cache[$key] ?? $default; }
            public function setAppValue(string $app, string $key, string $wert): void { $this->db[$key] = $this->cache[$key] = $wert; }
            public function getSystemValue(string $key, $default = '') { return $default; }
        };
    }

    private function controller(SyncLockService $lock, SyncProcessService $prozesse): SettingsController {
        $request = $this->createStub(\OCP\IRequest::class);
        $request->method('getParam')->willReturn(null);
        $request->method('offsetExists')->willReturn(false);
        $user = $this->createStub(\OCP\IUser::class);
        $user->method('getUID')->willReturn('abbruchnutzer');
        $session = $this->createStub(\OCP\IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $dienste = [\OCP\IRequest::class => $request, IConfig::class => $this->config(), SyncLockService::class => $lock,
            SyncProcessService::class => $prozesse, EreignisService::class => $this->ereignisse, \OCP\IUserSession::class => $session];
        $klasse = new \ReflectionClass(SettingsController::class);
        $argumente = array_map(fn (\ReflectionParameter $p) => $dienste[$p->getType()->getName()] ?? $this->createStub($p->getType()->getName()), $klasse->getConstructor()->getParameters());
        return $klasse->newInstanceArgs($argumente);
    }

    #[DataProvider('harteStopps')]
    public function testErzwungenerAbbruchStehtGenauEinmalMitUrspruenglichemAusloeserImProtokoll(bool $forced): void {
        $holder = new SyncLockService($this->sperrdatei);
        self::assertTrue($holder->acquire());
        $lock = new SyncLockService($this->sperrdatei);
        $lock->pidSetzen(getmypid());
        $signale = [];
        $prozesse = new SyncProcessService(static function (int $pid, int $signal) use ($holder, $forced, &$signale): bool {
            self::assertSame(getmypid(), $pid);
            $signale[] = $signal;
            if (($signal === 15 && !$forced) || $signal === 9) $holder->release();
            return true;
        }, static function (int $ms): void { usleep($ms * 1000); });
        $eins = $this->controller($lock, $prozesse);
        $zwei = $this->controller(new SyncLockService($this->sperrdatei), $prozesse);
        $antwort = $eins->cancelSync()->getData();
        self::assertTrue($antwort['abgebrochen']);
        self::assertTrue($antwort['signalled']);
        self::assertSame($forced, $antwort['forced']);
        self::assertSame($forced ? [15, 9] : [15], $signale);
        self::assertCount(1, $this->eintraege);
        $e = $this->eintraege[0];
        self::assertSame('sync', $e->getArt());
        self::assertSame(0, $e->getErfolg());
        self::assertSame('Synchronisation abgebrochen', $e->getTitel());
        self::assertSame('startnutzer', $e->getAusgeloestVon());
        $zwei->cancelSync();
        self::assertCount(1, $this->eintraege, 'Ein zweiter Aufruf mit altem Cache erzeugt keinen zweiten Eintrag');
        $this->ereignisse->protokolliere('sync', '', false, 'Synchronisation abgebrochen', 'Synchronisation wurde manuell abgebrochen', 'startnutzer', 'lauf-eins', 'abgebrochen');
        self::assertCount(1, $this->eintraege, 'Auch ein verspäteter Workerabschluss erzeugt keinen zweiten Eintrag');
    }

    public static function harteStopps(): array { return [[false], [true]]; }

    #[DataProvider('workerEnden')]
    public function testAbbruchLiestWorkerendeFrischAusDerDatenbankTrotzAltemConfigCache(string $phase, bool $workerLebt): void {
        $holder = new SyncLockService($this->sperrdatei);
        self::assertTrue($holder->acquire());
        $lock = new SyncLockService($this->sperrdatei);
        $lock->pidSetzen(getmypid());
        $prozesse = $this->createStub(SyncProcessService::class);
        $prozesse->method('ensureStopped')->willReturnCallback(function () use ($holder, $lock, $phase, $workerLebt): array {
            $holder->release();
            $this->db['sync_progress'] = json_encode(['running' => false, 'phase' => $phase, 'laufId' => 'lauf-eins', 'error' => $phase === 'fehler' ? 'Workerfehler' : null]);
            $e = new Ereignis();
            $e->setArt('sync');
            $e->setLaufId('lauf-eins');
            $e->setLaufPhase($phase);
            $e->setTitel('Synchronisation ' . $phase);
            $e->setAusgeloestVon('startnutzer');
            $e->setMeldung($phase === 'fehler' ? 'Workerfehler' : null);
            $this->eintraege[] = $e;
            if (!$workerLebt) $lock->pidSetzen(null);
            return ['stopped' => true, 'signalled' => false, 'forced' => false];
        });
        $controller = $this->controller($lock, $prozesse);
        self::assertTrue($controller->cancelSync()->getData()['bereits_beendet']);
        self::assertCount(1, $this->eintraege);
        self::assertSame($phase, json_decode($this->db['sync_progress'], true)['phase']);
        self::assertFalse(json_decode($this->db['sync_progress'], true)['running']);
        self::assertSame($phase === 'fehler' ? 'Workerfehler' : null, json_decode($this->db['sync_progress'], true)['error']);
        self::assertSame($workerLebt, $lock->abbruchAngefordert());
        self::assertSame($workerLebt ? getmypid() : null, $lock->pidLesen());
    }

    public static function workerEnden(): array { return [['abgebrochen', true], ['abgebrochen', false], ['abgeschlossen', true], ['abgeschlossen', false], ['fehler', true], ['fehler', false]]; }

    public function testStartfensterUndBereitsBeendeterLaufSchreibenKeinenVorzeitigenEintrag(): void {
        $lock = new SyncLockService($this->sperrdatei);
        $lock->pidSetzen(getmypid());
        $prozesse = $this->createStub(SyncProcessService::class);
        $prozesse->method('ensureStopped')->willReturn(['stopped' => true, 'signalled' => false, 'forced' => false]);
        $controller = $this->controller($lock, $prozesse);
        self::assertTrue($controller->cancelSync()->getData()['abbruch_angefragt']);
        self::assertSame([], $this->eintraege);
        self::assertTrue($lock->abbruchAngefordert());
        $lock->pidSetzen(null);
        $this->controller($lock, $prozesse)->cancelSync();
        self::assertSame([], $this->eintraege);
    }

    public function testGewoehnlicheEreignisseBleibenOhneLaufkennungEigenstaendig(): void {
        $this->ereignisse->protokolliere('budget_import', 'budget', true, 'Budget 2026 eingelesen');
        $this->ereignisse->protokolliere('budget_import', 'budget', true, 'Budget 2026 eingelesen');
        self::assertCount(2, $this->eintraege);
        self::assertSame($this->eintraege[0]->jsonSerialize()['titel'], $this->eintraege[1]->jsonSerialize()['titel']);
        self::assertArrayNotHasKey('laufId', $this->eintraege[0]->jsonSerialize());
    }

    private function workerAbbrechen(): SyncLockService {
        $lock = new SyncLockService($this->sperrdatei);
        $lock->abbruchAnfordern();
        $klasse = new \ReflectionClass(\OCA\ParliamentWinterthur\Command\SyncCommand::class);
        $dienste = [SyncLockService::class => $lock, IConfig::class => $this->config(), EreignisService::class => $this->ereignisse];
        $argumente = array_map(fn (\ReflectionParameter $p) => $dienste[$p->getType()->getName()] ?? $this->createStub($p->getType()->getName()), $klasse->getConstructor()->getParameters());
        $command = $klasse->newInstanceArgs($argumente);
        $input = $this->createStub(\Symfony\Component\Console\Input\InputInterface::class);
        $input->method('getOption')->willReturnCallback(static fn (string $name): mixed => match ($name) {
            'source' => 'admin-ui', 'ausgeloest-von' => 'startnutzer', 'update-progress' => true, default => false,
        });
        $resultat = (new \ReflectionMethod($command, 'execute'))->invoke($command, $input, $this->createStub(\Symfony\Component\Console\Output\OutputInterface::class));
        self::assertSame(0, $resultat);
        return $lock;
    }

    public function testEchterWorkerUndCancelVerwendenDieselbeKennungAusDemStartfenster(): void {
        $this->db['sync_progress'] = json_encode(['running' => true, 'phase' => 'queued', 'laufId' => 'lauf-eins']);
        $lock = $this->workerAbbrechen();
        self::assertCount(1, $this->eintraege);
        self::assertSame('lauf-eins', $this->eintraege[0]->getLaufId());
        self::assertSame('abgebrochen', $this->eintraege[0]->getLaufPhase());
        self::assertSame('startnutzer', $this->eintraege[0]->getAusgeloestVon());
        $antwort = $this->controller($lock, $this->createStub(SyncProcessService::class))->cancelSync();
        self::assertTrue($antwort->getData()['bereits_beendet']);
        self::assertCount(1, $this->eintraege);
    }

    public function testNeuerWorkerVerwendetKeineBereitsProtokollierteKennungAusAltemQueuedStatus(): void {
        $this->ereignisse->protokolliere('sync', '', true, 'Synchronisation abgeschlossen', '', 'startnutzer', 'lauf-eins', 'abgeschlossen');
        $this->db['sync_progress'] = json_encode(['running' => true, 'phase' => 'queued', 'laufId' => 'lauf-eins']);
        $this->workerAbbrechen();
        self::assertCount(2, $this->eintraege);
        self::assertNotSame('lauf-eins', $this->eintraege[1]->getLaufId());
        self::assertSame('abgeschlossen', $this->eintraege[0]->getLaufPhase());
        self::assertSame('abgebrochen', $this->eintraege[1]->getLaufPhase());
    }

    public function testAbbruchImNeuenStartfensterVerwechseltDenVorigenAbschlussNichtMitDemNeuenWorker(): void {
        $this->ereignisse->protokolliere('sync', '', true, 'Synchronisation abgeschlossen', '', 'startnutzer', 'lauf-eins', 'abgeschlossen');
        $this->db['sync_lauf'] = json_encode(['id' => 'lauf-eins', 'pid' => getmypid() + 1, 'source' => 'admin-ui', 'ausgeloestVon' => 'startnutzer']);
        $this->db['sync_progress'] = json_encode(['running' => false, 'phase' => 'abgeschlossen', 'laufId' => 'lauf-eins']);
        $holder = new SyncLockService($this->sperrdatei);
        self::assertTrue($holder->acquire());
        $lock = new SyncLockService($this->sperrdatei);
        $lock->pidSetzen(getmypid());
        $prozesse = $this->createMock(SyncProcessService::class);
        $prozesse->expects(self::never())->method('ensureStopped');
        $antwort = $this->controller($lock, $prozesse)->cancelSync()->getData();
        self::assertTrue($antwort['abbruch_angefragt']);
        self::assertTrue($lock->abbruchAngefordert());
        self::assertCount(1, $this->eintraege);
        $holder->release();
    }

    public function testAbbruchSignalisiertKeinenNachfolgendenWorkerBeiGewechselterProzessnummer(): void {
        $holder = new SyncLockService($this->sperrdatei);
        self::assertTrue($holder->acquire());
        $lock = new SyncLockService($this->sperrdatei);
        $lock->pidSetzen(getmypid());
        $signale = [];
        $prozesse = new SyncProcessService(static function (int $pid, int $signal) use (&$signale, $holder): bool {
            $signale[] = [$pid, $signal];
            $holder->release();
            return true;
        }, function () use ($lock): void {
            $lock->pidSetzen(getmypid() + 1);
            $this->db['sync_lauf'] = json_encode(['id' => 'lauf-zwei', 'pid' => getmypid() + 1]);
            $this->db['sync_progress'] = json_encode(['running' => true, 'phase' => 'geschaefte', 'laufId' => 'lauf-zwei']);
        });
        $antwort = $this->controller($lock, $prozesse)->cancelSync()->getData();
        self::assertTrue($antwort['bereits_beendet']);
        self::assertSame([], $signale);
        self::assertTrue($holder->isLocked());
        self::assertSame('lauf-zwei', json_decode($this->db['sync_progress'], true)['laufId']);
        self::assertTrue(json_decode($this->db['sync_progress'], true)['running']);
        $holder->release();
    }
}
