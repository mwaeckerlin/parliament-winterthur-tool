<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Templates;

use PHPUnit\Framework\TestCase;

final class ZeitstempelDruckTest extends TestCase {
    private function rendere(string $name, array $daten): string {
        $_ = $daten;
        ob_start();
        try {
            include dirname(__DIR__, 2) . '/templates/' . $name . '.php';
            return (string) ob_get_contents();
        } finally { ob_end_clean(); }
    }

    private function votum(array $zusatz = []): string {
        return $this->rendere('votum_pdf', array_replace([
            'id' => 42, 'nummer' => '2026.42', 'titel' => 'Zeitstempel',
            'aktuellesVotum' => ['text' => 'Wortlaut', 'erstelltAm' => '2026-11-09 16:31:00', 'autorName' => 'Autor'],
            'letzterBeschluss' => ['aktionCode' => 'Unterstützen', 'erstelltAm' => '2026-07-09 16:31:00'],
        ], $zusatz));
    }

    public function testStandUndBeschlussTragenDieUnveraendertenUtcZeitstempel(): void {
        $html = $this->votum();
        self::assertStringContainsString('data-parlwin-zeitpunkt="2026-11-09 16:31:00"', $html);
        self::assertStringContainsString('data-parlwin-zeitpunkt="2026-07-09 16:31:00"', $html);
        self::assertSame(3, substr_count($html, 'data-parlwin-zeitpunkt='));
    }

    public function testDerDruckzeitpunktDesVotumsTraegtEinenExplizitenUtcOffset(): void {
        $html = $this->votum();
        self::assertSame(1, preg_match('/ausgedruckt am <span data-parlwin-zeitpunkt="([^"]+)"/', $html, $treffer));
        self::assertStringEndsWith('+00:00', $treffer[1]);
        self::assertInstanceOf(\DateTimeImmutable::class, \DateTimeImmutable::createFromFormat(DATE_ATOM, $treffer[1]));
    }

    public function testDerDruckzeitpunktDerBudgetantraegeTraegtEinenExplizitenUtcOffset(): void {
        $html = $this->rendere('budget_antraege_pdf', ['jahr' => 2027, 'fraktion' => 'Fraktion', 'eintraege' => []]);
        self::assertSame(1, preg_match('/ausgedruckt am <span data-parlwin-zeitpunkt="([^"]+)"/', $html, $treffer));
        self::assertStringEndsWith('+00:00', $treffer[1]);
        self::assertInstanceOf(\DateTimeImmutable::class, \DateTimeImmutable::createFromFormat(DATE_ATOM, $treffer[1]));
    }

    public function testBeideDruckansichtenLadenDasEigeneScriptMitNonceUndErhaltenDenKnopf(): void {
        foreach ([$this->votum(), $this->rendere('budget_antraege_pdf', ['jahr' => 2027, 'eintraege' => []])] as $html) {
            self::assertStringContainsString('<script nonce="test-nonce" src="/apps/parlwin/js/druck.js"></script>', $html);
            self::assertStringContainsString('id="druck-knopf"', $html);
            self::assertStringContainsString('Als PDF speichern / drucken', $html);
            self::assertStringNotContainsString('onclick=', $html);
        }
    }

    public function testEinZeitstempelKannKeinenAttributOderScriptinhaltEinschleusen(): void {
        $angriff = '"><script>window.__pwZeitAngriff=1</script>';
        $html = $this->votum(['aktuellesVotum' => ['text' => 'Wortlaut', 'erstelltAm' => $angriff]]);
        self::assertStringContainsString('data-parlwin-zeitpunkt="&quot;&gt;&lt;script&gt;window.__pwZeitAngriff=1&lt;/script&gt;"', $html);
        self::assertStringNotContainsString('<script>window.__pwZeitAngriff', $html);
    }
}
