<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Service;

/**
 * Woher ein Wert der Einstellungen kommt: aus dem Dialog der Verwaltung oder aus
 * einer Umgebungsvariable. Der Dialog hat Vorrang. Ist er über
 * `PARLWIN_EINSTELLUNGEN_AUS` abgeschaltet, gelten nur die Variablen.
 */
final class EinstellungsQuelle
{
    public const AUS_VARIABLE = 'PARLWIN_EINSTELLUNGEN_AUS';

    /** Ist der Einstellungsdialog über die Variable abgeschaltet? */
    public static function dialogAus(): bool
    {
        $wert = getenv(self::AUS_VARIABLE);
        return \is_string($wert) && \in_array(strtolower(trim($wert)), ['1', 'true', 'ja', 'yes', 'on'], true);
    }

    /**
     * Eine positive ganze Zahl aus dem Text, oder null für «nicht gesetzt».
     * Leer, 0 und alles, was keine positive ganze Zahl ist, gelten als nicht
     * gesetzt, ebenso eine Zahl mit mehr als sechs Stellen: Sie liefe beim
     * Umrechnen von Tagen in Sekunden über den Zahlenbereich hinaus.
     */
    public static function positiveZahl(?string $text): ?int
    {
        $text = trim((string) $text);
        if ($text === '' || \strlen($text) > 6 || !ctype_digit($text) || (int) $text < 1) {
            return null;
        }
        return (int) $text;
    }

    /** Eine positive ganze Zahl aus einer Umgebungsvariable, oder null. */
    public static function positiveZahlAusVariable(string $variable): ?int
    {
        $wert = getenv($variable);
        return self::positiveZahl(\is_string($wert) ? $wert : null);
    }
}
