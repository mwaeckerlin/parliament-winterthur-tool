<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Docker;

use OCA\ParliamentWinterthur\Tests\Service\StadtratsbeschluesseAdressenTest;
use PHPUnit\Framework\TestCase;

require_once dirname(__DIR__) . '/Service/StadtratsbeschluesseAdressenTest.php';

/** Der tatsächliche HTTP-Helfer erhält Nextclouds App-Sperre und deren Wiederherstellung. */
class AppFreigabeHttpStatusTest extends TestCase
{
    private ?StadtratsbeschluesseAdressenTest $quelle = null;
    private string $verzeichnis = '';
    private array $umgebung = [];

    protected function setUp(): void
    {
        self::assertFileExists('/.dockerenv', 'Die Prozessfixture läuft ausschliesslich im Docker-Testcontainer');
        self::assertTrue(function_exists('posix_geteuid'));
        self::assertGreaterThan(0, posix_geteuid(), 'Die Prozessfixture läuft ohne root');
        self::assertSame('docker-init', trim((string) file_get_contents('/proc/1/comm')));
        $namespace = readlink('/proc/self/ns/pid');
        self::assertNotFalse($namespace);
        self::assertSame($namespace, readlink('/proc/1/ns/pid'));
        foreach (['PARLWIN_QUELLE_BASE_URL', 'PARLWIN_STADT_BASE_URL', 'PARLWIN_SRB_SEITEN', 'PARLWIN_SYNC_HTTP_TIMEOUT', 'PARLWIN_SYNC_HTTP_LOW_SPEED_TIME'] as $name) {
            $this->umgebung[$name] = getenv($name);
        }
        $this->quelle = new StadtratsbeschluesseAdressenTest('testParallelerAbrufGibtAbbruchAusDemFortschrittUnveraendertWeiter');
        (new \ReflectionMethod($this->quelle, 'setUp'))->invoke($this->quelle);
    }

    protected function tearDown(): void
    {
        if ($this->verzeichnis !== '') {
            @unlink($this->verzeichnis . '/statusfolge.json');
        }
        if ($this->quelle !== null) {
            (new \ReflectionMethod($this->quelle, 'tearDown'))->invoke($this->quelle);
        }
        foreach ($this->umgebung as $name => $wert) {
            putenv($wert === false ? $name : $name . '=' . $wert);
        }
    }

    public function testAusgeschlossenerCallerErwartetTatsaechlichesNextcloudHttp412(): void
    {
        $quelle = $this->helferQuelle();
        self::assertSame(1, preg_match('/ws_app_http_warten parlwin_mitglied "\$MITGLIED_TOKEN" (\d{3}) \|\| fail/', $quelle, $aufruf));
        $ergebnis = $this->abrufen([412], $aufruf[1]);
        self::assertSame(0, $ergebnis['code'], $ergebnis['stderr']);
        self::assertSame('412', $ergebnis['stdout']);
        self::assertSame([412], $ergebnis['status']);
        self::assertStringContainsString('Status=412', $ergebnis['stderr']);
    }

    public function testWiederherstellungWartetNachEchtemHttp412AufHttp200(): void
    {
        $ergebnis = $this->abrufen([412, 200], '200');
        self::assertSame(0, $ergebnis['code'], $ergebnis['stderr']);
        self::assertSame('200', $ergebnis['stdout']);
        self::assertSame([412, 200], $ergebnis['status']);
        self::assertStringContainsString('Status=412', $ergebnis['stderr']);
        self::assertStringContainsString('Status=200', $ergebnis['stderr']);
    }

    public function testHttpHelferErhaeltTatsaechlichesHttp200(): void
    {
        $ergebnis = $this->abrufen([200], '200');
        self::assertSame(0, $ergebnis['code'], $ergebnis['stderr']);
        self::assertSame('200', $ergebnis['stdout']);
        self::assertSame([200], $ergebnis['status']);
    }

    public function testHttpHelferVerwirftUnbekanntesTatsaechlichesHttp404(): void
    {
        $ergebnis = $this->abrufen([404], '200');
        self::assertSame(1, $ergebnis['code'], $ergebnis['stderr']);
        self::assertSame('', $ergebnis['stdout']);
        self::assertSame([404], $ergebnis['status']);
        self::assertStringContainsString('Unerwarteter HTTP-Status der App-Freigabe: 404', $ergebnis['stderr']);
    }

    private function helferQuelle(): string
    {
        $quelle = file_get_contents(dirname(__DIR__, 3) . '/tests/e2e/run-compose-e2e.sh');
        self::assertIsString($quelle);
        return $quelle;
    }

    private function abrufen(array $statusfolge, string $erwartet): array
    {
        self::assertTrue(function_exists('curl_init'));
        $port = (new \ReflectionMethod($this->quelle, 'starteServer'))->invoke($this->quelle);
        $this->verzeichnis = (new \ReflectionProperty($this->quelle, 'verzeichnis'))->getValue($this->quelle);
        file_put_contents($this->verzeichnis . '/statusfolge.json', json_encode($statusfolge, JSON_THROW_ON_ERROR));
        file_put_contents($this->verzeichnis . '/router.php', <<<'PHP'
            <?php
            $folge = json_decode(file_get_contents(__DIR__ . '/statusfolge.json'), true, 512, JSON_THROW_ON_ERROR);
            $protokoll = __DIR__ . '/anfragen.log';
            $anzahl = is_file($protokoll) ? count(file($protokoll, FILE_IGNORE_NEW_LINES)) : 0;
            $status = $folge[min($anzahl, count($folge) - 1)];
            file_put_contents($protokoll, $status . "\n", FILE_APPEND);
            http_response_code($status);
            header('Content-Type: application/json');
            echo json_encode(['status' => $status]);
            PHP);
        $quelle = $this->helferQuelle();
        $anfang = strpos($quelle, '  ws_app_http_warten() {');
        self::assertNotFalse($anfang);
        self::assertSame(1, preg_match('/const php = String\.raw`\n(.*?)\n`/s', substr($quelle, $anfang), $php));
        // Ausschliesslich die fremde HTTP-Gegenstelle wird durch den eigenen Server ersetzt.
        $programm = str_replace('http://nextcloud-nginx:8080/index.php/apps/parlwin/realtime/auth',
            'http://127.0.0.1:' . $port . '/auth', $php[1], $ersetzt);
        self::assertSame(1, $ersetzt);
        $prozess = proc_open([PHP_BINARY, '-r', $programm],
            [0 => ['file', '/dev/null', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $rohre,
            $this->verzeichnis, ['WS_APP_DEADLINE' => (string)(microtime(true) + 5),
                'WS_APP_EXPECTED' => $erwartet, 'WS_APP_USER' => 'eigener-test', 'WS_APP_TOKEN' => 'synthetisch']);
        self::assertIsResource($prozess);
        $ausgabe = stream_get_contents($rohre[1]);
        $fehler = stream_get_contents($rohre[2]);
        fclose($rohre[1]);
        fclose($rohre[2]);
        $code = proc_close($prozess);
        self::assertFileExists($this->verzeichnis . '/anfragen.log', $fehler);
        $status = array_map('intval', file($this->verzeichnis . '/anfragen.log', FILE_IGNORE_NEW_LINES));
        return ['stdout' => $ausgabe, 'stderr' => $fehler, 'code' => $code, 'status' => $status];
    }
}
