<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Controller\PageController;
use OCA\ParliamentWinterthur\Service\EinstellungsQuelle;
use PHPUnit\Framework\TestCase;

/**
 * Positive ganze Zahlen aus dem Text und aus Umgebungsvariablen (F108) und die
 * Grenze der von selbst aufgeklappten Sitzungen (F36), die so eingestellt wird.
 */
class EinstellungsQuelleTest extends TestCase
{
    protected function tearDown(): void
    {
        putenv(PageController::SITZUNGEN_AUTOMATISCH_OFFEN_VARIABLE);
    }

    public function testEinePositiveZahlWirdGelesen(): void
    {
        self::assertSame(90, EinstellungsQuelle::positiveZahl('90'));
        self::assertSame(12, EinstellungsQuelle::positiveZahl(' 12 '));
        self::assertSame(999999, EinstellungsQuelle::positiveZahl('999999'));
    }

    public function testAllesAndereGiltAlsNichtGesetzt(): void
    {
        foreach ([null, '', ' ', '0', '-5', 'abc', '1.5', '1e3', '1000000', '99999999999999999999'] as $text) {
            self::assertNull(EinstellungsQuelle::positiveZahl($text), var_export($text, true));
        }
    }

    public function testDieGrenzeDerAufgeklapptenSitzungenKommtAusDerVariable(): void
    {
        self::assertSame(25, PageController::SITZUNGEN_AUTOMATISCH_OFFEN_STANDARD, 'hohe Standardgrenze');
        self::assertNull(EinstellungsQuelle::positiveZahlAusVariable(PageController::SITZUNGEN_AUTOMATISCH_OFFEN_VARIABLE), 'ohne Variable gilt der Standard');
        putenv(PageController::SITZUNGEN_AUTOMATISCH_OFFEN_VARIABLE . '=40');
        self::assertSame(40, EinstellungsQuelle::positiveZahlAusVariable(PageController::SITZUNGEN_AUTOMATISCH_OFFEN_VARIABLE));
        putenv(PageController::SITZUNGEN_AUTOMATISCH_OFFEN_VARIABLE . '=viele');
        self::assertNull(EinstellungsQuelle::positiveZahlAusVariable(PageController::SITZUNGEN_AUTOMATISCH_OFFEN_VARIABLE), 'ein ungültiger Wert fällt auf den Standard zurück');
    }
}
