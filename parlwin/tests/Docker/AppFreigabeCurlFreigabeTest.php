<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Docker;

use PHPUnit\Framework\TestCase;

class AppFreigabeCurlFreigabeTest extends TestCase
{
    public function testAppFreigabeGibtNativenCurlHandleOhneDeprecationFrei(): void
    {
        $datei = dirname(__DIR__, 3) . '/tests/e2e/run-compose-e2e.sh';
        $quelle = file_get_contents($datei);
        self::assertIsString($quelle);
        $anfang = strpos($quelle, '  ws_app_http_warten() {');
        self::assertNotFalse($anfang, 'Der tatsächliche HTTP-Helfer muss gelesen werden.');
        $helfer = substr($quelle, $anfang);
        self::assertSame(1, preg_match('/const php = String\.raw`\n(.*?)\n`/s', $helfer, $php));
        self::assertSame(
            1,
            preg_match('/\$error = curl_error\(\$handle\);(?<freigabe>.*?)\+\+\$attempt;/s', $php[1], $schritt),
            'Der Freigabeschritt muss aus dem tatsächlich ausgeführten PHP-Heredoc stammen.',
        );

        $handle = curl_init();
        self::assertInstanceOf(\CurlHandle::class, $handle);
        $referenz = \WeakReference::create($handle);
        set_error_handler(
            static function (int $stufe, string $meldung, string $datei, int $zeile): never {
                throw new \ErrorException($meldung, 0, $stufe, $datei, $zeile);
            },
            E_DEPRECATED,
        );
        try {
            eval($schritt['freigabe']);
            self::assertNull($referenz->get(), 'Der tatsächliche Freigabeschritt muss den nativen CurlHandle freigeben.');
        } finally {
            unset($handle);
            restore_error_handler();
        }
    }
}
