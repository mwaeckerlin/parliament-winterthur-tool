<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/ScraperLiveEndpointTest.php';
require_once __DIR__ . '/StadtratsbeschluesseAdressenTest.php';

/** Der Live-Abruf muss tatsächliche Fehler melden und erfolgreiche HTTP-Antworten erhalten. */
class ScraperLiveAbrufTest extends TestCase
{
    private ?StadtratsbeschluesseAdressenTest $quelle = null;
    private string $verzeichnis = '';
    private array $umgebung = [];

    protected function setUp(): void
    {
        self::assertFileExists('/.dockerenv', 'Die private Prozessfixture läuft ausschliesslich im Docker-Testcontainer');
        self::assertTrue(function_exists('posix_geteuid'));
        self::assertGreaterThan(0, posix_geteuid(), 'Die private Prozessfixture läuft ohne root');
        self::assertSame('docker-init', trim((string) file_get_contents('/proc/1/comm')), 'PID 1 muss der eigene Docker-Init des Testaufrufs sein');
        $namespace = readlink('/proc/self/ns/pid');
        self::assertNotFalse($namespace);
        self::assertSame($namespace, readlink('/proc/1/ns/pid'), 'Der Test muss im PID-Namespace seines eigenen Docker-Init laufen');
        foreach (['PARLWIN_QUELLE_BASE_URL', 'PARLWIN_STADT_BASE_URL', 'PARLWIN_SRB_SEITEN', 'PARLWIN_SYNC_HTTP_TIMEOUT', 'PARLWIN_SYNC_HTTP_LOW_SPEED_TIME'] as $name) {
            $this->umgebung[$name] = getenv($name);
        }
        $this->quelle = new StadtratsbeschluesseAdressenTest('testParallelerAbrufGibtAbbruchAusDemFortschrittUnveraendertWeiter');
        (new \ReflectionMethod($this->quelle, 'setUp'))->invoke($this->quelle);
    }

    protected function tearDown(): void
    {
        if ($this->verzeichnis !== '') {
            @unlink($this->verzeichnis . '/abruf.php');
        }
        if ($this->quelle !== null) {
            (new \ReflectionMethod($this->quelle, 'tearDown'))->invoke($this->quelle);
        }
        foreach ($this->umgebung as $name => $wert) {
            putenv($wert === false ? $name : $name . '=' . $wert);
        }
    }

    public static function transportVarianten(): array
    {
        return ['cURL' => [false], 'Stream' => [true]];
    }

    #[DataProvider('transportVarianten')]
    public function testLiveAbrufMeldetEchtenHttp503StattGespeicherterSeite(bool $stream): void
    {
        $port = $this->starteQuelle();
        $url = 'http://127.0.0.1:' . $port . '/politbusiness?fall=503';
        $ergebnis = $this->abrufen($url, $stream);
        self::assertFalse($ergebnis['angenommen'], 'Ein tatsächlich abgewiesener HTTP-Abruf wurde durch gespeichertes HTML ersetzt');
        self::assertStringContainsString('HTTP 503', $ergebnis['meldung']);
        self::assertStringContainsString($url, $ergebnis['meldung']);
    }

    #[DataProvider('transportVarianten')]
    public function testLiveAbrufMeldetEchteLeereHttp200AntwortStattGespeicherterSeite(bool $stream): void
    {
        $port = $this->starteQuelle();
        $url = 'http://127.0.0.1:' . $port . '/politbusiness?fall=leer';
        $ergebnis = $this->abrufen($url, $stream);
        self::assertFalse($ergebnis['angenommen'], 'Eine tatsächlich leere Antwort wurde durch gespeichertes HTML ersetzt');
        self::assertStringContainsString('Leere HTTP-Antwort', $ergebnis['meldung']);
        self::assertStringContainsString('HTTP 200', $ergebnis['meldung']);
        self::assertStringContainsString($url, $ergebnis['meldung']);
    }

    #[DataProvider('transportVarianten')]
    public function testLiveAbrufMeldetEchtenVerbindungsfehlerStattGespeicherterSeite(bool $stream): void
    {
        $this->starteQuelle();
        $frei = stream_socket_server('tcp://127.0.0.1:0');
        self::assertNotFalse($frei);
        $adresse = (string) stream_socket_get_name($frei, false);
        fclose($frei);
        $url = 'http://' . $adresse . '/politbusiness';
        $ergebnis = $this->abrufen($url, $stream);
        self::assertFalse($ergebnis['angenommen'], 'Eine gescheiterte Verbindung wurde durch gespeichertes HTML ersetzt');
        self::assertStringContainsString($url, $ergebnis['meldung']);
        self::assertStringContainsString($stream ? 'Connection refused' : 'cURL-Fehler 7', $ergebnis['meldung']);
    }

    #[DataProvider('transportVarianten')]
    public function testLiveAbrufErhaeltDenInhaltEinerEchtenErfolgreichenHttpAntwort(bool $stream): void
    {
        $port = $this->starteQuelle();
        $ergebnis = $this->abrufen('http://127.0.0.1:' . $port . '/politbusiness?fall=ok', $stream);
        self::assertTrue($ergebnis['angenommen']);
        self::assertSame(hash('sha256', 'Eigene erfolgreiche HTTP-Antwort'), $ergebnis['hash']);
    }

    private function starteQuelle(): int
    {
        $port = (new \ReflectionMethod($this->quelle, 'starteServer'))->invoke($this->quelle);
        $this->verzeichnis = (new \ReflectionProperty($this->quelle, 'verzeichnis'))->getValue($this->quelle);
        file_put_contents($this->verzeichnis . '/router.php', <<<'PHP'
            <?php
            $fall = (string) ($_GET['fall'] ?? '');
            if ($fall === '503') {
                http_response_code(503);
                echo 'Eigener HTTP-Fehler';
            } elseif ($fall !== 'leer') {
                echo 'Eigene erfolgreiche HTTP-Antwort';
            }
            PHP);
        file_put_contents($this->verzeichnis . '/abruf.php', <<<'PHP'
            <?php
            require $argv[2] . '/vendor/autoload.php';
            require $argv[2] . '/tests/Service/ScraperLiveEndpointTest.php';
            $test = new \OCA\ParliamentWinterthur\Tests\Service\ScraperLiveEndpointTest('testLiveGeschaefteEndpoint');
            try {
                $inhalt = (new \ReflectionMethod($test, 'ladeLiveHtml'))->invoke($test, $argv[1]);
                echo json_encode(['angenommen' => true, 'hash' => hash('sha256', $inhalt)]);
            } catch (\PHPUnit\Framework\AssertionFailedError $e) {
                echo json_encode(['angenommen' => false, 'meldung' => $e->getMessage()]);
            }
            PHP);
        return $port;
    }

    private function abrufen(string $url, bool $stream): array
    {
        self::assertTrue(function_exists('curl_init'), 'Der cURL-Kontrollpfad muss im tatsächlichen Testimage vorhanden sein');
        $befehl = [PHP_BINARY];
        if ($stream) {
            $befehl[] = '-d';
            $befehl[] = 'disable_functions=curl_init';
        }
        array_push($befehl, $this->verzeichnis . '/abruf.php', $url, dirname(__DIR__, 2));
        $prozess = proc_open($befehl, [0 => ['file', '/dev/null', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $rohre);
        self::assertIsResource($prozess);
        $ausgabe = stream_get_contents($rohre[1]);
        $fehler = stream_get_contents($rohre[2]);
        fclose($rohre[1]);
        fclose($rohre[2]);
        self::assertSame(0, proc_close($prozess), $fehler);
        self::assertSame('', $fehler, 'Der isolierte Abruf erzeugte eine PHP-Laufzeitmeldung');
        $ergebnis = json_decode($ausgabe, true, 512, JSON_THROW_ON_ERROR);
        self::assertIsArray($ergebnis);
        return $ergebnis;
    }
}
