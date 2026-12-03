<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Db\EreignisMapper;
use OCA\ParliamentWinterthur\Service\EinstellungsQuelle;
use OCA\ParliamentWinterthur\Service\EreignisService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IConfig;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

/**
 * Ereignis-Protokoll (F105): protokolliert Synchronisationen und Budget-Importe
 * (inkl. Parsing-Fehler) mit Zeitpunkt, Art, Bereich, Erfolg und Meldung; die Liste
 * kommt neueste zuerst, und alte Einträge werden beim Schreiben aufgeräumt.
 */
class EreignisServiceTest extends TestCase {
    private function zeit(int $jetzt): ITimeFactory {
        return new class($jetzt) implements ITimeFactory {
            public function __construct(private readonly int $jetzt) {
            }

            public function getTime(): int {
                return $this->jetzt;
            }
        };
    }

    public function testProtokolliertMitAllenFeldern(): void {
        /** @var list<Ereignis> $gespeichert */
        $gespeichert = [];
        $mapper = $this->createStub(EreignisMapper::class);
        $mapper->method('insert')->willReturnCallback(static function (Ereignis $e) use (&$gespeichert): Ereignis {
            $gespeichert[] = $e;
            return $e;
        });
        // Ohne angemeldeten Nutzer wird «auto» eingetragen.
        $userSession = $this->createStub(IUserSession::class);
        $userSession->method('getUser')->willReturn(null);

        $service = new EreignisService($mapper, $this->zeit(1000), $userSession, $this->konfiguration());
        $service->protokolliere('fehler', 'budget', false, 'Budget 2026 einlesen fehlgeschlagen', 'Teil B lieferte keine Produktegruppen');

        self::assertCount(1, $gespeichert);
        $e = $gespeichert[0];
        self::assertSame(1000, $e->getZeitpunkt());
        self::assertSame('fehler', $e->getArt());
        self::assertSame('budget', $e->getBereich());
        self::assertSame(0, $e->getErfolg(), 'Fehler → erfolg 0');
        self::assertSame('Budget 2026 einlesen fehlgeschlagen', $e->getTitel());
        self::assertSame('Teil B lieferte keine Produktegruppen', $e->getMeldung());
        self::assertSame('auto', $e->getAusgeloestVon(), 'ohne Nutzer → auto');
    }

    public function testAusgeloestVonExplizitUeberschreibtNutzer(): void {
        $mapper = $this->createStub(EreignisMapper::class);
        $mapper->method('insert')->willReturnArgument(0);
        $userSession = $this->createStub(IUserSession::class);

        $service = new EreignisService($mapper, $this->zeit(1000), $userSession, $this->konfiguration());
        $e = $service->protokolliere('budget_import', 'budget', true, 'Budget 2026 automatisch eingelesen', '', 'auto');

        self::assertSame('auto', $e->getAusgeloestVon());
        self::assertSame(1, $e->getErfolg());
    }

    public function testListeKommtNeuesteZuerstUndRaeumtAlteWeg(): void {
        $alt = new Ereignis();
        $alt->setZeitpunkt(100);
        $neu = new Ereignis();
        $neu->setZeitpunkt(200);
        $geloeschtAb = null;
        $mapper = $this->createMock(EreignisMapper::class);
        $mapper->method('insert')->willReturnArgument(0);
        $mapper->method('neueste')->willReturn([$neu, $alt]);
        $mapper->expects(self::once())->method('loescheAelterAls')
            ->willReturnCallback(static function (int $ts) use (&$geloeschtAb): void {
                $geloeschtAb = $ts;
            });
        $userSession = $this->createStub(IUserSession::class);

        // Zeit 200 Tage (in Sekunden), eingestellte Aufbewahrung 180 Tage → gelöscht wird alles vor (jetzt − 180 Tage).
        $jetzt = 200 * 86400;
        $service = new EreignisService($mapper, $this->zeit($jetzt), $userSession, $this->konfiguration('180'));
        $service->protokolliere('sync', '', true, 'Synchronisation abgeschlossen', '3 neu, 1 geändert');
        self::assertSame($jetzt - 180 * 86400, $geloeschtAb, 'räumt Ereignisse älter als 180 Tage weg');

        $liste = $service->liste();
        self::assertSame([$neu, $alt], $liste, 'neueste zuerst');
    }

    /** Das Protokoll hält die Ereignisse in einer Liste; Löschen entfernt die älteren. */
    private function speicherMapper(array &$ereignisse): EreignisMapper {
        $mapper = $this->createStub(EreignisMapper::class);
        $mapper->method('insert')->willReturnCallback(static function (Ereignis $e) use (&$ereignisse): Ereignis {
            $ereignisse[] = $e;
            return $e;
        });
        $mapper->method('loescheAelterAls')->willReturnCallback(static function (int $grenze) use (&$ereignisse): void {
            $ereignisse = array_values(array_filter($ereignisse, static fn (Ereignis $e): bool => $e->getZeitpunkt() >= $grenze));
        });
        return $mapper;
    }

    private function altesEreignis(int $zeitpunkt): Ereignis {
        $e = new Ereignis();
        $e->setZeitpunkt($zeitpunkt);
        return $e;
    }

    public function testOhneEinstellungBleibtEinEreignisVon181TagenErhalten(): void {
        $jetzt = 400 * 86400;
        $ereignisse = [$this->altesEreignis($jetzt - 181 * 86400)];
        $service = new EreignisService($this->speicherMapper($ereignisse), $this->zeit($jetzt), $this->createStub(IUserSession::class), $this->konfiguration());
        $service->protokolliere('sync', '', true, 'Synchronisation abgeschlossen');
        self::assertCount(2, $ereignisse, 'unbefristet: nichts wird gelöscht');
        self::assertNull($service->aufbewahrungTage());
    }

    public function testEineEingestellteZahlLoeschtAelteresUndBehaeltJuengeres(): void {
        $jetzt = 400 * 86400;
        $ereignisse = [$this->altesEreignis($jetzt - 181 * 86400), $this->altesEreignis($jetzt - 179 * 86400)];
        $service = new EreignisService($this->speicherMapper($ereignisse), $this->zeit($jetzt), $this->createStub(IUserSession::class), $this->konfiguration('180'));
        $service->protokolliere('sync', '', true, 'Synchronisation abgeschlossen');
        self::assertSame([$jetzt - 179 * 86400, $jetzt], array_map(static fn (Ereignis $e): int => $e->getZeitpunkt(), $ereignisse));
        self::assertSame(180, $service->aufbewahrungTage());
    }

    public function testLeereNullUndUngueltigeEinstellungenSindUnbefristet(): void {
        // «99999999999999999999» liefe beim Umrechnen von Tagen in Sekunden über den Zahlenbereich hinaus.
        foreach (['', '0', '-5', 'abc', '1.5', ' ', '1000000', '99999999999999999999'] as $wert) {
            $service = new EreignisService($this->createStub(EreignisMapper::class), $this->zeit(1), $this->createStub(IUserSession::class), $this->konfiguration($wert));
            self::assertNull($service->aufbewahrungTage(), "«{$wert}» ist unbefristet");
        }
    }

    public function testDieVariableGiltOhneEinstellungUndDieEinstellungHatVorrang(): void {
        putenv(EreignisService::AUFBEWAHRUNG_VARIABLE . '=90');
        $ohne = new EreignisService($this->createStub(EreignisMapper::class), $this->zeit(1), $this->createStub(IUserSession::class), $this->konfiguration());
        self::assertSame(90, $ohne->aufbewahrungTage(), 'ohne Einstellung gilt die Variable');
        $mit = new EreignisService($this->createStub(EreignisMapper::class), $this->zeit(1), $this->createStub(IUserSession::class), $this->konfiguration('30'));
        self::assertSame(30, $mit->aufbewahrungTage(), 'die Einstellung hat Vorrang');
    }

    public function testBeiAbgeschaltetemDialogGiltNurDieVariable(): void {
        putenv(EinstellungsQuelle::AUS_VARIABLE . '=1');
        $ohneVariable = new EreignisService($this->createStub(EreignisMapper::class), $this->zeit(1), $this->createStub(IUserSession::class), $this->konfiguration('30'));
        self::assertNull($ohneVariable->aufbewahrungTage(), 'die Einstellung gilt nicht, und ohne Variable ist es unbefristet');
        putenv(EreignisService::AUFBEWAHRUNG_VARIABLE . '=90');
        self::assertSame(90, $ohneVariable->aufbewahrungTage());
    }

    protected function tearDown(): void {
        putenv(EreignisService::AUFBEWAHRUNG_VARIABLE);
        putenv(EinstellungsQuelle::AUS_VARIABLE);
    }

    private function konfiguration(string $aufbewahrung = ''): IConfig {
        $config = $this->createStub(IConfig::class);
        $config->method('getAppValue')->willReturnCallback(
            static fn (string $app, string $schluessel, string $standard = ''): string => $schluessel === EreignisService::AUFBEWAHRUNG_EINSTELLUNG ? $aufbewahrung : $standard,
        );
        return $config;
    }
}
