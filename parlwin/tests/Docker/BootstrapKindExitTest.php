<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Docker;

use PHPUnit\Framework\TestCase;

/** Der tatsächliche Wrapper erhält die Exitcodes seiner synchronen PHP-Kinder. */
class BootstrapKindExitTest extends TestCase
{
    private string $verzeichnis = '';

    protected function setUp(): void
    {
        self::assertFileExists('/.dockerenv');
        self::assertTrue(function_exists('posix_geteuid'));
        self::assertGreaterThan(0, posix_geteuid());
        self::assertSame('docker-init', trim((string) file_get_contents('/proc/1/comm')));
        $namespace = readlink('/proc/self/ns/pid');
        self::assertNotFalse($namespace);
        self::assertSame($namespace, readlink('/proc/1/ns/pid'));
        self::assertTrue(function_exists('pcntl_signal'), 'Die native Signalregression benötigt php-pcntl im eigenen Testimage');
        $this->verzeichnis = sys_get_temp_dir() . '/parlwin-bootstrap-kind-' . bin2hex(random_bytes(8));
        self::assertTrue(mkdir($this->verzeichnis, 0700));
    }

    protected function tearDown(): void
    {
        if ($this->verzeichnis === '') {
            return;
        }
        foreach (glob($this->verzeichnis . '/*') ?: [] as $datei) {
            if (is_file($datei)) {
                unlink($datei);
            } elseif (is_dir($datei)) {
                foreach (glob($datei . '/*') ?: [] as $kind) {
                    unlink($kind);
                }
                rmdir($datei);
            }
        }
        rmdir($this->verzeichnis);
    }

    public function testBootstrapErhaeltErfolgreichenNativenPhpExitcode(): void
    {
        $ergebnis = $this->ausfuehren(0);
        self::assertSame(0, $ergebnis['kind_code'], json_encode($ergebnis, JSON_THROW_ON_ERROR));
        self::assertSame('vollstaendige Standardausgabe', $ergebnis['stdout']);
        self::assertSame('vollstaendige Fehlerausgabe', $ergebnis['stderr']);
    }

    public function testBootstrapErhaeltFehlgeschlagenenNativenPhpExitcode(): void
    {
        $ergebnis = $this->ausfuehren(17);
        self::assertSame(17, $ergebnis['kind_code'], json_encode($ergebnis, JSON_THROW_ON_ERROR));
        self::assertSame('vollstaendige Standardausgabe', $ergebnis['stdout']);
        self::assertSame('vollstaendige Fehlerausgabe', $ergebnis['stderr']);
    }

    public function testBootstrapHinterlaesstNachWatcherendeKeinenZombieprozess(): void
    {
        $ergebnis = $this->ausfuehren(0);
        self::assertGreaterThan(1, $ergebnis['watcher_pid']);
        self::assertFalse($ergebnis['watcher_vorhanden'], json_encode($ergebnis, JSON_THROW_ON_ERROR));
    }

    private function ausfuehren(int $code): array
    {
        $basis = $this->verzeichnis;
        $watcher = <<<'PHP'
            <?php
            file_put_contents(__DIR__ . '/watcher.pid', (string) getmypid());
            $frist = hrtime(true) + 5_000_000_000;
            while (!is_file(__DIR__ . '/kind.start')) {
                if (hrtime(true) > $frist) { exit(29); }
                usleep(1000);
                clearstatcache();
            }
            exit(23);
            PHP;
        file_put_contents($basis . '/watcher.php', $watcher);
        $office = <<<'PHP'
            <?php
            $pcntlGeladen = extension_loaded('pcntl') && function_exists('pcntl_signal');
            $handler = function_exists('pcntl_signal_get_handler') ? pcntl_signal_get_handler(SIGCHLD) : null;
            $handlerName = is_int($handler) ? $handler : get_debug_type($handler);
            $frist = hrtime(true) + 5_000_000_000;
            while (!is_file(__DIR__ . '/watcher.pid')) {
                if (hrtime(true) > $frist) { throw new RuntimeException('Der eigene Watcher meldet seine PID nicht'); }
                usleep(1000);
                clearstatcache();
            }
            $prozess = proc_open([PHP_BINARY, '-r', 'file_put_contents(' . var_export(__DIR__ . '/kind.start', true) . ', "gestartet"); usleep(200000); fwrite(STDOUT, "vollstaendige Standardausgabe"); fwrite(STDERR, "vollstaendige Fehlerausgabe"); exit(' . (int)getenv('BOOTSTRAP_KIND_CODE') . ');'],
                [0 => ['file', '/dev/null', 'r'], 1 => ['file', __DIR__ . '/kind.out', 'w'], 2 => ['file', __DIR__ . '/kind.err', 'w']], $rohre);
            if (!is_resource($prozess)) {
                throw new RuntimeException('Das eigene PHP-Kind wurde nicht gestartet');
            }
            $code = proc_close($prozess);
            $pid = (int)file_get_contents(__DIR__ . '/watcher.pid');
            $frist = hrtime(true) + 2_000_000_000;
            do {
                clearstatcache();
                $vorhanden = is_file('/proc/' . $pid . '/status');
                if (!$vorhanden) { break; }
                usleep(1000);
            } while (hrtime(true) < $frist);
            echo json_encode(['kind_code' => $code, 'stdout' => file_get_contents(__DIR__ . '/kind.out'),
                'stderr' => file_get_contents(__DIR__ . '/kind.err'), 'watcher_pid' => $pid,
                'watcher_vorhanden' => $vorhanden, 'pcntl_geladen' => $pcntlGeladen,
                'sigchld_handler' => $handlerName, 'sig_ign' => SIG_IGN, 'php_version' => PHP_VERSION], JSON_THROW_ON_ERROR);
            PHP;
        file_put_contents($basis . '/office.php', $office);
        $quelle = file_get_contents(dirname(__DIR__, 3) . '/docker/parlwin-bootstrap.php');
        self::assertIsString($quelle);
        // Ausschliesslich die Dateigegenstellen liegen in der eigenen privaten Fixture.
        foreach ([
            '/usr/local/share/nextcloud/seed/custom_apps/parlwin' => $basis . '/fehlender-seed',
            '/app/custom_apps' => $basis . '/apps',
            '/tmp/parlwin-php.d' => $basis . '/ini',
            '/usr/local/bin/parlwin-watcher.php' => $basis . '/watcher.php',
            '/usr/local/bin/office-bootstrap.php' => $basis . '/office.php',
            '/usr/bin/php' => PHP_BINARY,
        ] as $alt => $neu) {
            $quelle = str_replace($alt, $neu, $quelle, $anzahl);
            self::assertGreaterThan(0, $anzahl, $alt);
        }
        file_put_contents($basis . '/bootstrap.php', $quelle);
        $umgebung = ['BOOTSTRAP_KIND_CODE' => (string)$code];
        foreach (['PHP_INI_SCAN_DIR', 'LD_PRELOAD'] as $name) {
            $wert = getenv($name);
            if ($wert !== false) {
                $umgebung[$name] = $wert;
            }
        }
        $prozess = proc_open([PHP_BINARY, $basis . '/bootstrap.php'],
            [0 => ['file', '/dev/null', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $rohre,
            $basis, $umgebung);
        self::assertIsResource($prozess);
        $ausgabe = stream_get_contents($rohre[1]);
        $fehler = stream_get_contents($rohre[2]);
        fclose($rohre[1]);
        fclose($rohre[2]);
        self::assertSame(0, proc_close($prozess), $fehler);
        self::assertStringNotContainsString('Warning', $fehler);
        self::assertStringNotContainsString('Fatal', $fehler);
        $ergebnis = json_decode($ausgabe, true, 512, JSON_THROW_ON_ERROR);
        self::assertTrue($ergebnis['pcntl_geladen'], $ausgabe);
        self::assertNotNull($ergebnis['sigchld_handler'], $ausgabe);
        fwrite(STDERR, 'Bootstrap-Kindbeobachtung: ' . $ausgabe . "\n");
        return $ergebnis;
    }
}
