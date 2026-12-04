<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Db\BudgetAntrag;
use OCA\ParliamentWinterthur\Db\BudgetAntragMapper;
use OCA\ParliamentWinterthur\Db\BudgetInvestition;
use OCA\ParliamentWinterthur\Db\BudgetInvestitionMapper;
use OCA\ParliamentWinterthur\Db\BudgetProduktegruppe;
use OCA\ParliamentWinterthur\Db\BudgetJahr;
use OCA\ParliamentWinterthur\Db\BudgetJahrMapper;
use OCA\ParliamentWinterthur\Db\BudgetProduktegruppeMapper;
use OCA\ParliamentWinterthur\Db\Geschaeft;
use OCA\ParliamentWinterthur\Db\GeschaeftMapper;
use OCA\ParliamentWinterthur\Db\SitzungMapper;
use OCA\ParliamentWinterthur\Db\TraktandumMapper;
use OCA\ParliamentWinterthur\Service\BudgetBuchParser;
use OCA\ParliamentWinterthur\Service\BudgetDrehbuchParser;
use OCA\ParliamentWinterthur\Service\BudgetImportService;
use OCA\ParliamentWinterthur\Service\BudgetNovemberbriefParser;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Http\Client\IClient;
use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use PHPUnit\Framework\TestCase;

/**
 * Automatischer Budget-Import (F89): liest über den geplanten Job das neueste
 * verfügbare Budgetjahr ein, sobald dessen Budget-Geschäft (Weisung) vorliegt. Die
 * verfügbaren Jahre kommen aus den Budget-Geschäften; das Buch wird live von der
 * Parlamentswebseite geladen. Parser und HTTP sind hier gestubbt (die Auslöse-Logik
 * wird geprüft, nicht das Parsen — das prüft BudgetBuchParserTest an den echten
 * Büchern).
 */
class BudgetImportServiceTest extends TestCase {
    /**
     * @param string[]|null $weisungsTitel Titel der Budget-Weisungen; ohne Angabe
     *                                     eine einzelne Weisung «Budget 2026 …».
     */
    private function service(
        BudgetJahrMapper $jahre,
        ?array $weisungsTitel = null,
        ?string $seitenHtml = null,
        ?array &$geladeneUrls = null,
        ?\OCP\IConfig $config = null,
        int $jetzt = 100,
        ?callable $transaktion = null,
        ?callable $vorAbruf = null,
    ): BudgetImportService {
        $jahre->method('transaktion')->willReturnCallback($transaktion ?? static fn (callable $aktion) => $aktion());
        $gruppen = $this->createStub(BudgetProduktegruppeMapper::class);
        $gruppen->method('insert')->willReturnArgument(0);
        $investitionen = $this->createStub(BudgetInvestitionMapper::class);
        $investitionen->method('insert')->willReturnArgument(0);
        $antraege = $this->createStub(BudgetAntragMapper::class);
        // Parser gestubbt: eine minimale, gültige Struktur. Sie trägt so viele
        // Produktegruppen, wie der Plausibilitäts-Guard von ladeStruktur verlangt —
        // hier wird die Auslöse-Logik geprüft, nicht das Parsen.
        $gruppenListe = [];
        for ($i = 1; $i <= 25; $i++) {
            $gruppenListe[] = [
                'code' => (string) (100 + $i), 'name' => 'Gruppe ' . $i, 'departement' => 'Finanzen',
                'aufwand' => ['ist' => 0, 'sollVorjahr' => 0, 'soll' => $i === 1 ? 1000 : 0],
                'ertrag' => ['ist' => 0, 'sollVorjahr' => 0, 'soll' => 0],
            ];
        }
        $parser = $this->createStub(BudgetBuchParser::class);
        $parser->method('struktur')->willReturn([
            'produktegruppen' => $gruppenListe,
            'steuerfuss' => 125, 'steuerertrag' => 1000, 'personalsteuer' => 24,
            'totalAufwand' => 2000, 'totalErtrag' => 2100,
            'totalAufwandVorjahr' => 0, 'totalErtragVorjahr' => 0,
            'gesamtergebnis' => 100, 'investitionen' => [],
        ]);
        // Der Test-Bootstrap definiert ITimeFactory als leeres Interface; eine
        // lokale Implementierung liefert das vom Import benötigte getTime().
        $time = new class($jetzt) implements ITimeFactory {
            public function __construct(private readonly int $jetzt) {}
            public function getTime(): int {
                return $this->jetzt;
            }
        };
        // Budget-Geschäfte: ohne eigene Angabe ein Budget 2026 → verfuegbareJahre = [2026].
        $weisungen = [];
        foreach ($weisungsTitel ?? ['Budget 2026 und Festsetzung des Steuerfusses'] as $titel) {
            $w = new Geschaeft();
            $w->setTitel($titel);
            $w->setUrl('https://test.local/budget');
            $weisungen[] = $w;
        }
        $geschaefte = $this->createStub(GeschaeftMapper::class);
        $geschaefte->method('alleBudgetWeisungen')->willReturn($weisungen);
        $geschaefte->method('findeBudgetWeisung')->willReturn($weisungen[0]);
        // HTTP: Geschäft-Seite (HTML mit Teil-A/B-Links) und die Dokument-URLs
        // (PDF-Bytes — ladeDokument prüft den %PDF-Kopf, der Parse selbst ist gestubbt).
        $html = $seitenHtml ?? '<a href="/_doc/a">Teil A</a><a href="/_doc/b">Teil B</a>';
        $client = $this->createStub(IClient::class);
        $client->method('get')->willReturnCallback(
            function (string $url) use ($html, &$geladeneUrls, $vorAbruf): IResponse {
                if ($vorAbruf !== null) $vorAbruf($url);
                if ($geladeneUrls !== null) {
                    $geladeneUrls[] = $url;
                }
                $resp = $this->createStub(IResponse::class);
                $resp->method('getBody')->willReturn(
                    str_contains($url, '/_doc/')
                        ? "%PDF-1.7\n" . str_repeat('x', 64)
                        : $html
                );
                return $resp;
            }
        );
        $clientService = $this->createStub(IClientService::class);
        $clientService->method('newClient')->willReturn($client);
        $traktanden = $this->createStub(TraktandumMapper::class);
        $traktanden->method('findByGeschaeft')->willReturn([]);
        $sitzungen = $this->createStub(SitzungMapper::class);
        $drehbuch = $this->createStub(BudgetDrehbuchParser::class);
        return new BudgetImportService($config ?? $this->createStub(\OCP\IConfig::class), $jahre, $gruppen, $investitionen, $antraege, $parser, $time, $geschaefte, $clientService, $traktanden, $sitzungen, $drehbuch);
    }

    public function testAutomatischerImportEndetNachDemErstenDezemberDesVorjahres(): void {
        $config = $this->createStub(\OCP\IConfig::class);
        $config->method('getAppValue')->willReturn('Europe/Zurich');
        foreach (['2025-12-02 00:00:00', '2026-11-05 12:00:00'] as $datum) {
            $jahre = $this->createMock(BudgetJahrMapper::class);
            $jahre->method('existiert')->willReturn(false);
            $jahre->expects(self::never())->method('insert');
            $geladen = [];
            $jetzt = (new \DateTimeImmutable($datum, new \DateTimeZone('Europe/Zurich')))->getTimestamp();
            self::assertNull($this->service($jahre, null, null, $geladen, $config, $jetzt)->automatischerImport());
            self::assertSame([], $geladen, 'Vergangene Jahre laden keine Quelldokumente automatisch');
        }
    }

    private function reimportController(BudgetImportService $import, array &$bestand): \OCA\ParliamentWinterthur\Controller\BudgetController {
        $service = $this->createStub(\OCA\ParliamentWinterthur\Service\BudgetService::class);
        $service->method('budgetFraktionsdatenLeeren')->willReturnCallback(static function () use (&$bestand): void { $bestand = []; });
        $service->method('ansicht')->willReturn([]);
        return new \OCA\ParliamentWinterthur\Controller\BudgetController(
            $this->createStub(\OCP\IRequest::class), $service, $import,
            $this->createStub(\Psr\Log\LoggerInterface::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\RealtimePublisherService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\EreignisService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\DokumentAblageService::class),
        );
    }

    public function testNeuEinlesenBeiGehaltenemJahresschlossErhaeltAntraegeNotizenUndZahlen(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $jahr->setSteuerfuss(321);
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('findByJahr')->willReturn($jahr);
        $bestand = ['antrag' => ['betrag' => -1234, 'notiz' => 'Bestehende Notiz']];
        $vorher = $bestand;
        $import = $this->service($jahre);
        $sperre = new \OCA\ParliamentWinterthur\Service\SyncLockService(sys_get_temp_dir() . '/parlwin-budget-2026.lock');
        self::assertTrue($sperre->acquire());
        try {
            self::assertSame(500, $this->reimportController($import, $bestand)->reimport(2026)->getStatus());
            self::assertSame($vorher, $bestand);
            self::assertSame(321, (int) $jahr->getSteuerfuss());
        } finally { $sperre->release(); }
    }

    public function testNeuEinlesenBeiQuellfehlerErhaeltAntraegeNotizenUndZahlen(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $jahr->setSteuerfuss(321);
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('findByJahr')->willReturn($jahr);
        $bestand = ['antrag' => ['betrag' => -1234, 'notiz' => 'Bestehende Notiz']];
        $vorher = $bestand;
        $import = $this->service($jahre, null, '<html>Kein Budgetbuch</html>');
        self::assertSame(500, $this->reimportController($import, $bestand)->reimport(2026)->getStatus());
        self::assertSame($vorher, $bestand);
        self::assertSame(321, (int) $jahr->getSteuerfuss());
    }

    public function testNeuEinlesenLoeschtErstInnerhalbDerTransaktionNachGueltigemParse(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $jahr->setSteuerfuss(321);
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('findByJahr')->willReturn($jahr);
        $folge = [];
        $transaktion = static function (callable $aktion) use (&$folge): void {
            $folge[] = 'begin';
            $aktion();
            $folge[] = 'commit';
        };
        $geladen = [];
        $import = $this->service($jahre, null, null, $geladen, null, 100, $transaktion);
        $bestand = ['antrag' => ['notiz' => 'Bestehend']];
        $import->importiereJahr(2026, false, static function () use (&$bestand, &$folge, &$geladen): void {
            self::assertNotEmpty($geladen);
            self::assertSame(['begin'], $folge);
            $probe = new \OCA\ParliamentWinterthur\Service\SyncLockService(sys_get_temp_dir() . '/parlwin-budget-2026.lock');
            self::assertFalse($probe->acquire(), 'Die gesamte Änderung muss dieselbe Jahressperre halten');
            $folge[] = 'leeren';
            $bestand = [];
        });
        self::assertSame([], $bestand);
        self::assertSame(['begin', 'leeren', 'commit'], $folge);
        self::assertSame(125, (int) $jahr->getSteuerfuss());
    }

    public function testAutomatischerImportIstAmErstenDezemberNochMoeglich(): void {
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturn(false);
        $jahre->method('findByJahr')->willThrowException(new DoesNotExistException('neu'));
        $jahre->method('insert')->willReturnArgument(0);
        $config = $this->createStub(\OCP\IConfig::class);
        $config->method('getAppValue')->willReturn('Europe/Zurich');
        $geladen = [];
        $jetzt = (new \DateTimeImmutable('2025-12-01 23:59:59', new \DateTimeZone('Europe/Zurich')))->getTimestamp();
        self::assertTrue($this->service($jahre, null, null, $geladen, $config, $jetzt)->automatischerImport()['importiert']);
        self::assertNotEmpty($geladen);
    }

    public function testNovemberbriefAngebotWartetBisGenau48StundenSeitDemErstenFund(): void {
        foreach ([172799 => false, 172800 => true] as $alter => $erwartet) {
            $jahr = new BudgetJahr();
            $jahr->setJahr(2022);
            $werte = ['budget_novemberbrief_2022' => json_encode([
                'verfuegbar' => true, 'gefundenAm' => 1000, 'geprueftAm' => 1000,
            ], JSON_THROW_ON_ERROR)];
            $dienst = $this->novemberbriefDienst($this->novemberbriefGruppe(), $jahr,
                $this->budgetConfig($werte), 1000 + $alter);
            self::assertSame($erwartet, $dienst->novemberbriefVerfuegbar(2022),
                'Die verfügbare Beilage darf erst nach 48 Stunden angeboten werden');
        }
    }

    public function testNovemberbriefAngebotLiestNurDenGespeichertenStandNachZweiTagen(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturn(true);
        $jahre->method('findByJahr')->willReturn($jahr);
        foreach ([null, ['verfuegbar' => false, 'gefundenAm' => 100], ['verfuegbar' => true, 'gefundenAm' => 101], ['verfuegbar' => true, 'gefundenAm' => 100]] as $stand) {
            $config = $this->createStub(\OCP\IConfig::class);
            $config->method('getAppValue')->willReturn(json_encode($stand));
            $geladen = [];
            $dienst = $this->service($jahre, null, null, $geladen, $config, 172900);
            self::assertSame($stand !== null && $stand['verfuegbar'] && $stand['gefundenAm'] === 100, $dienst->novemberbriefVerfuegbar(2026));
            self::assertSame([], $geladen, 'Das Öffnen des Budgets ruft die Quelle nicht auf');
        }
    }

    private function budgetConfig(array &$werte): \OCP\IConfig {
        $config = $this->createStub(\OCP\IConfig::class);
        $config->method('getAppValue')->willReturnCallback(static function (string $app, string $key, string $default = '') use (&$werte): string {
            return $werte[$key] ?? $default;
        });
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$werte): void {
            $werte[$key] = $value;
        });
        return $config;
    }

    public function testSyncSpeichertDenErstenFundUndBeginntNachVerschwindenNeu(): void {
        $werte = [];
        $config = $this->budgetConfig($werte);
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        foreach ([1000, 2000] as $jetzt) {
            self::assertTrue($this->novemberbriefDienst($gruppe, $jahr, $config, $jetzt)->aktualisiereNovemberbriefStand(2022));
            $stand = json_decode($werte['budget_novemberbrief_2022'], true);
            self::assertSame(1000, $stand['gefundenAm']);
            self::assertSame($jetzt, $stand['geprueftAm']);
        }
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturn(true);
        $jahre->method('findByJahr')->willReturn($jahr);
        $geladen = [];
        self::assertFalse($this->service($jahre, null, null, $geladen, $config, 3000)->aktualisiereNovemberbriefStand(2022));
        self::assertNull(json_decode($werte['budget_novemberbrief_2022'], true)['gefundenAm']);
        self::assertTrue($this->novemberbriefDienst($gruppe, $jahr, $config, 4000)->aktualisiereNovemberbriefStand(2022));
        self::assertSame(4000, json_decode($werte['budget_novemberbrief_2022'], true)['gefundenAm']);
    }

    public function testHintergrundjobZiehtNovemberbriefGenauEinmalNach(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $dienst = $this->novemberbriefDienst($gruppe, $jahr);
        self::assertSame(['jahr' => 2022, 'importiert' => false, 'novemberbrief' => true], $dienst->automatischerImport());
        self::assertSame(['jahr' => 2022, 'importiert' => false, 'novemberbrief' => false], $dienst->automatischerImport());
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
    }

    public function testSynchronisationUebernimmtNovemberbriefEinesAelterenBudgetjahresGenauEinmal(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $dienst = $this->novemberbriefDienst($gruppe, $jahr);
        $uebernommen = [];
        $nachImport = static function (int $nummer) use (&$uebernommen): void { $uebernommen[] = $nummer; };
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport));
        self::assertSame([2022], $uebernommen);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
        self::assertSame(1, (int) $jahr->getNovemberbriefImportiert());
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport));
        self::assertSame([2022], $uebernommen);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
    }

    public function testNovemberbriefPruefungBeachtetAbbruchVorDemSchreiben(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $dienst = $this->novemberbriefDienst($gruppe, $jahr);
        $aufrufe = 0;
        try {
            $dienst->aktualisiereNovemberbriefStaende(static function (array $fortschritt) use (&$aufrufe): void {
                if (++$aufrufe === 2) {
                    throw new \RuntimeException('Synchronisation wurde manuell abgebrochen');
                }
            }, true);
            self::fail('Der Abbruch muss bis zum Aufrufer gelangen');
        } catch (\RuntimeException $e) {
            self::assertSame('Synchronisation wurde manuell abgebrochen', $e->getMessage());
        }
        self::assertSame(2, $aufrufe);
        self::assertSame(-45_622_696, (int) $gruppe->getGlobalkreditSoll());
        self::assertSame(0, (int) $jahr->getNovemberbriefImportiert());
    }

    public function testNovemberbriefFehlerLaesstWeitereJahreWeiterlaufen(): void {
        $liste = [];
        foreach ([2023, 2022] as $nummer) {
            $jahr = new BudgetJahr();
            $jahr->setJahr($nummer);
            $liste[$nummer] = $jahr;
        }
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('alle')->willReturn(array_values($liste));
        $jahre->method('existiert')->willReturn(true);
        $jahre->method('findByJahr')->willReturnCallback(static fn (int $jahr) => $liste[$jahr]);
        $werte = [];
        $config = $this->createStub(\OCP\IConfig::class);
        $config->method('getAppValue')->willReturn('');
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $wert) use (&$werte): void {
            if ($key === 'budget_novemberbrief_2023') {
                throw new \RuntimeException('Stand 2023 konnte nicht gespeichert werden');
            }
            $werte[$key] = $wert;
        });
        $geladen = [];
        $fehler = $this->service($jahre, null, null, $geladen, $config)->aktualisiereNovemberbriefStaende();
        self::assertSame([2023], array_keys($fehler));
        self::assertSame('Stand 2023 konnte nicht gespeichert werden', $fehler[2023]->getMessage());
        self::assertArrayHasKey('budget_novemberbrief_2022', $werte);
        self::assertFalse(json_decode($werte['budget_novemberbrief_2022'], true)['verfuegbar']);
    }

    public function testNovemberbriefHoltFehlgeschlagenenNachlaufOhneDoppelteKorrekturNach(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $werte = [];
        $dienst = $this->novemberbriefDienst($gruppe, $jahr, $this->budgetConfig($werte));
        $versuche = 0;
        $erfolgreich = [];
        $nachImport = static function (int $nummer) use (&$versuche, &$erfolgreich): void {
            if (++$versuche === 1) {
                throw new \RuntimeException('Automatik konnte nicht gespeichert werden');
            }
            $erfolgreich[] = $nummer;
        };
        $fehler = $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport);
        self::assertSame([2022], array_keys($fehler));
        self::assertSame('Automatik konnte nicht gespeichert werden', $fehler[2022]->getMessage());
        self::assertSame('1', $werte['budget_novemberbrief_nachlauf_2022']);
        self::assertSame(1, (int) $jahr->getNovemberbriefImportiert());
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport));
        self::assertSame([2022], $erfolgreich);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2022']);
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport));
        self::assertSame(2, $versuche);
        self::assertSame([2022], $erfolgreich);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
    }

    public function testEchterSyncJobHoltFehlgeschlagenenNovemberbriefNachlaufGenauEinmalNach(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $werte = [];
        $config = $this->budgetConfig($werte);
        $dienst = $this->novemberbriefDienst($gruppe, $jahr, $config);
        $versuche = 0;
        $budget = $this->createStub(\OCA\ParliamentWinterthur\Service\BudgetService::class);
        $budget->method('automatikNeuBerechnen')->willReturnCallback(static function (int $nummer) use (&$versuche, $dienst): void {
            self::assertSame(2022, $nummer);
            try {
                $dienst->importiereJahr($nummer);
                self::fail('Der Hintergrundjob hält während des Nachlaufs keine Jahressperre');
            } catch (\RuntimeException $e) {
                self::assertStringContainsString('wird bereits eingelesen', $e->getMessage());
            }
            if (++$versuche === 1) throw new \RuntimeException('Automatik vorübergehend nicht verfügbar');
        });
        $protokoll = [];
        $ereignisse = $this->createStub(\OCA\ParliamentWinterthur\Service\EreignisService::class);
        $ereignisse->method('protokolliere')->willReturnCallback(static function (string $typ) use (&$protokoll): \OCA\ParliamentWinterthur\Db\Ereignis {
            $protokoll[] = $typ;
            return new \OCA\ParliamentWinterthur\Db\Ereignis();
        });
        $command = $this->createStub(\OCA\ParliamentWinterthur\Command\SyncCommand::class);
        $command->method('run')->willReturn(0);
        $job = new class(
            $this->createStub(ITimeFactory::class), $command, $this->createStub(\Psr\Log\LoggerInterface::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\FraktionsraumService::class), $config,
            $this->createStub(\OCA\ParliamentWinterthur\Service\VorstossImportService::class), $dienst, $budget, $ereignisse,
        ) extends \OCA\ParliamentWinterthur\BackgroundJob\SyncJob {
            protected function istFaellig(): bool { return true; }
        };
        $run = new \ReflectionMethod($job, 'run');
        $run->invoke($job, null);
        self::assertSame(1, (int) $jahr->getNovemberbriefImportiert());
        self::assertSame('1', $werte['budget_novemberbrief_nachlauf_2022'] ?? '0');
        $run->invoke($job, null);
        $run->invoke($job, null);
        self::assertSame(2, $versuche);
        self::assertSame(['fehler', 'budget_import'], $protokoll);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2022']);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
    }

    private function neuerBudgetDienst(array &$werte, ?BudgetJahr &$jahr): BudgetImportService {
        $jahre = $this->createMock(BudgetJahrMapper::class);
        $jahre->method('alle')->willReturnCallback(static function () use (&$jahr): array { return $jahr === null ? [] : [$jahr]; });
        $jahre->method('existiert')->willReturnCallback(static function () use (&$jahr): bool { return $jahr !== null; });
        $jahre->method('findByJahr')->willReturnCallback(static function () use (&$jahr): BudgetJahr {
            if ($jahr === null) throw new DoesNotExistException('Noch nicht importiert');
            return $jahr;
        });
        $jahre->expects(self::once())->method('insert')->willReturnCallback(static function (BudgetJahr $neu) use (&$jahr): BudgetJahr {
            $neu->setId(1);
            return $jahr = $neu;
        });
        $jahre->method('update')->willReturnArgument(0);
        return $this->service($jahre, config: $this->budgetConfig($werte));
    }

    public function testEchterSyncJobHoltBudgetNachlaufOhneNovemberbriefGenauEinmalNach(): void {
        $werte = [];
        $jahr = null;
        $dienst = $this->neuerBudgetDienst($werte, $jahr);
        $versuche = 0;
        $budget = $this->createStub(\OCA\ParliamentWinterthur\Service\BudgetService::class);
        $budget->method('automatikNeuBerechnen')->willReturnCallback(static function (int $nummer) use (&$versuche, $dienst): void {
            self::assertSame(2026, $nummer);
            try {
                $dienst->automatischerImport();
                self::fail('Ein zweiter Caller konnte den laufenden Nachlauf betreten');
            } catch (\RuntimeException $e) {
                self::assertStringContainsString('wird bereits eingelesen', $e->getMessage());
            }
            if (++$versuche === 1) throw new \RuntimeException('Automatik vorübergehend nicht verfügbar');
        });
        $protokoll = [];
        $ereignisse = $this->createStub(\OCA\ParliamentWinterthur\Service\EreignisService::class);
        $ereignisse->method('protokolliere')->willReturnCallback(static function (string $typ, string $bereich, bool $erfolg, string $titel) use (&$protokoll): \OCA\ParliamentWinterthur\Db\Ereignis {
            $protokoll[] = [$typ, $titel];
            return new \OCA\ParliamentWinterthur\Db\Ereignis();
        });
        $command = $this->createStub(\OCA\ParliamentWinterthur\Command\SyncCommand::class);
        $command->method('run')->willReturn(0);
        $job = new class(
            $this->createStub(ITimeFactory::class), $command, $this->createStub(\Psr\Log\LoggerInterface::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\FraktionsraumService::class), $this->budgetConfig($werte),
            $this->createStub(\OCA\ParliamentWinterthur\Service\VorstossImportService::class), $dienst, $budget, $ereignisse,
        ) extends \OCA\ParliamentWinterthur\BackgroundJob\SyncJob {
            protected function istFaellig(): bool { return true; }
        };
        $run = new \ReflectionMethod($job, 'run');
        $run->invoke($job, null);
        self::assertNotNull($jahr);
        self::assertSame(0, (int) $jahr->getNovemberbriefImportiert());
        self::assertSame('budget', $werte['budget_novemberbrief_nachlauf_2026'] ?? '0');
        $run->invoke($job, null);
        $run->invoke($job, null);
        self::assertSame(2, $versuche);
        self::assertSame(['fehler', 'budget_import'], array_column($protokoll, 0));
        self::assertSame('Budget 2026 automatisch eingelesen', $protokoll[1][1]);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2026']);
    }

    public function testSammelpfadHoltBudgetNachlaufOhneNovemberbriefNach(): void {
        $werte = [];
        $jahr = null;
        $dienst = $this->neuerBudgetDienst($werte, $jahr);
        try {
            $dienst->automatischerImport(static function (): void { throw new \RuntimeException('Nachlauf ausgefallen'); });
            self::fail('Der vorbereitete Nachlauffehler wurde verschluckt');
        } catch (\RuntimeException $e) {
            self::assertSame('Nachlauf ausgefallen', $e->getMessage());
        }
        $abgeschlossen = [];
        $nachImport = static function (int $nummer, bool $novemberbrief) use (&$abgeschlossen): void { $abgeschlossen[] = [$nummer, $novemberbrief]; };
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport));
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, $nachImport));
        self::assertSame([[2026, false]], $abgeschlossen);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2026']);
    }

    private function bestandBudgetDienst(BudgetJahr $jahr, \OCP\IConfig $config, ?callable $transaktion = null, ?callable $vorAbruf = null): BudgetImportService {
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('alle')->willReturn([$jahr]);
        $jahre->method('existiert')->willReturn(true);
        $jahre->method('findByJahr')->willReturn($jahr);
        return $this->service($jahre, config: $config, transaktion: $transaktion, vorAbruf: $vorAbruf);
    }

    private function budgetJob(BudgetImportService $dienst, \OCA\ParliamentWinterthur\Service\BudgetService $budget, \OCA\ParliamentWinterthur\Service\EreignisService $ereignisse, \OCP\IConfig $config): \OCA\ParliamentWinterthur\BackgroundJob\SyncJob {
        $command = $this->createStub(\OCA\ParliamentWinterthur\Command\SyncCommand::class);
        $command->method('run')->willReturn(0);
        return new class(
            $this->createStub(ITimeFactory::class), $command, $this->createStub(\Psr\Log\LoggerInterface::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\FraktionsraumService::class), $config,
            $this->createStub(\OCA\ParliamentWinterthur\Service\VorstossImportService::class), $dienst, $budget, $ereignisse,
        ) extends \OCA\ParliamentWinterthur\BackgroundJob\SyncJob {
            protected function istFaellig(): bool { return true; }
        };
    }

    public function testEchterSyncJobBeendetGespeichertenBudgetNachlaufTrotzQuellenausfall(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $werte = ['budget_novemberbrief_nachlauf_2026' => 'budget'];
        $config = $this->budgetConfig($werte);
        $abrufe = 0;
        $dienst = $this->bestandBudgetDienst($jahr, $config, vorAbruf: static function () use (&$abrufe): void {
            $abrufe++;
            throw new \RuntimeException('Parlamentsquelle ausgefallen');
        });
        $budget = $this->createMock(\OCA\ParliamentWinterthur\Service\BudgetService::class);
        $budget->expects(self::once())->method('automatikNeuBerechnen')->with(2026);
        $erfolge = [];
        $ereignisse = $this->createStub(\OCA\ParliamentWinterthur\Service\EreignisService::class);
        $ereignisse->method('protokolliere')->willReturnCallback(static function (string $typ) use (&$erfolge): \OCA\ParliamentWinterthur\Db\Ereignis {
            if ($typ === 'budget_import') $erfolge[] = $typ;
            return new \OCA\ParliamentWinterthur\Db\Ereignis();
        });
        $job = $this->budgetJob($dienst, $budget, $ereignisse, $config);
        (new \ReflectionMethod($job, 'run'))->invoke($job, null);
        self::assertSame(['budget_import'], $erfolge);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2026']);
        self::assertSame(0, $abrufe, 'Der offene Nachlauf benötigt nur die gespeicherten Budgetdaten');
    }

    public function testSammelpfadBeendetGespeichertenBudgetNachlaufTrotzQuellenausfall(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $werte = ['budget_novemberbrief_nachlauf_2026' => 'budget'];
        $dienst = $this->bestandBudgetDienst($jahr, $this->budgetConfig($werte), vorAbruf: static function (): void {
            throw new \RuntimeException('Parlamentsquelle ausgefallen');
        });
        $abgeschlossen = [];
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, static function (int $nummer, bool $nb) use (&$abgeschlossen): void {
            $abgeschlossen[] = [$nummer, $nb];
        }));
        self::assertSame([[2026, false]], $abgeschlossen);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2026']);
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('nachlaufFehler')]
    public function testEchterSyncJobRolltUnvollstaendigenNachlaufSamtProtokollUndConfigCacheZurueck(string $fehlerort): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $db = ['budget_novemberbrief_nachlauf_2026' => 'budget'];
        $cache = $db;
        $protokoll = [];
        $berechnet = 0;
        $inTransaktion = false;
        $fehlversuch = true;
        $config = $this->createStub(\OCP\IConfig::class);
        $config->method('getAppValue')->willReturnCallback(static function (string $app, string $key, string $default = '') use (&$cache): string { return $cache[$key] ?? $default; });
        $config->method('setAppValue')->willReturnCallback(static function (string $app, string $key, string $value) use (&$db, &$cache, &$fehlversuch, $fehlerort): void {
            $db[$key] = $cache[$key] = $value;
            if ($fehlerort === 'config' && $value === '0' && $fehlversuch) {
                $fehlversuch = false;
                throw new \RuntimeException('Konfiguration nach Cacheänderung fehlgeschlagen');
            }
        });
        $transaktion = static function (callable $aktion) use (&$db, &$protokoll, &$berechnet, &$inTransaktion, &$fehlversuch, $fehlerort): void {
            $vorher = [$db, $protokoll, $berechnet];
            $inTransaktion = true;
            try {
                $aktion();
                if ($fehlerort === 'commit' && $fehlversuch) {
                    $fehlversuch = false;
                    throw new \RuntimeException('Commit fehlgeschlagen');
                }
            }
            catch (\Throwable $e) { [$db, $protokoll, $berechnet] = $vorher; throw $e; }
            finally { $inTransaktion = false; }
        };
        $dienst = $this->bestandBudgetDienst($jahr, $config, $transaktion);
        $budget = $this->createStub(\OCA\ParliamentWinterthur\Service\BudgetService::class);
        $budget->method('automatikNeuBerechnen')->willReturnCallback(static function () use (&$berechnet): void { $berechnet++; });
        $mapper = $this->createStub(\OCA\ParliamentWinterthur\Db\EreignisMapper::class);
        $mapper->method('insert')->willReturnCallback(static function (\OCA\ParliamentWinterthur\Db\Ereignis $ereignis) use (&$protokoll): \OCA\ParliamentWinterthur\Db\Ereignis {
            $protokoll[] = $ereignis;
            return $ereignis;
        });
        $mapper->method('loescheAelterAls')->willReturnCallback(static function () use (&$fehlversuch, $fehlerort): void {
            if ($fehlerort === 'protokoll' && $fehlversuch) {
                $fehlversuch = false;
                throw new \RuntimeException('Protokollbereinigung fehlgeschlagen');
            }
        });
        $time = new class implements ITimeFactory { public function getTime(): int { return 100; } };
        // Die Aufbewahrung ist eingestellt, damit jedes Protokollieren die Bereinigung aufruft.
        $aufbewahrung = $this->createStub(\OCP\IConfig::class);
        $aufbewahrung->method('getAppValue')->willReturn('180');
        $ereignisse = new \OCA\ParliamentWinterthur\Service\EreignisService($mapper, $time, $this->createStub(\OCP\IUserSession::class), $aufbewahrung);
        $job = $this->budgetJob($dienst, $budget, $ereignisse, $config);
        $run = new \ReflectionMethod($job, 'run');
        $run->invoke($job, null);
        self::assertSame(0, $berechnet, 'Der fehlgeschlagene Nachlauf hinterlässt keine Teiländerung');
        self::assertSame(['fehler'], array_map(static fn ($e) => $e->getArt(), $protokoll));
        self::assertSame('budget', $db['budget_novemberbrief_nachlauf_2026']);
        self::assertSame('budget', $config->getAppValue('parlwin', 'budget_novemberbrief_nachlauf_2026'));
        $run->invoke($job, null);
        $run->invoke($job, null);
        self::assertSame(1, $berechnet);
        self::assertSame(['fehler', 'budget_import'], array_map(static fn ($e) => $e->getArt(), $protokoll));
        self::assertSame('0', $db['budget_novemberbrief_nachlauf_2026']);
    }

    public static function nachlaufFehler(): array {
        return [['protokoll'], ['config'], ['commit']];
    }

    public function testSammelpfadMeldetAbgeschlossenenNachlaufErstNachCommit(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2026);
        $werte = ['budget_novemberbrief_nachlauf_2026' => 'budget'];
        $inTransaktion = false;
        $dienst = $this->bestandBudgetDienst($jahr, $this->budgetConfig($werte), static function (callable $aktion) use (&$inTransaktion): void {
            $inTransaktion = true;
            try { $aktion(); } finally { $inTransaktion = false; }
        });
        $meldungen = 0;
        self::assertSame([], $dienst->aktualisiereNovemberbriefStaende(null, true, static function () use (&$inTransaktion, &$werte, &$meldungen): \Closure {
            self::assertTrue($inTransaktion, 'Berechnung und Protokoll laufen in derselben Transaktion');
            return static function () use (&$inTransaktion, &$werte, &$meldungen): void {
                self::assertFalse($inTransaktion);
                self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2026']);
                $meldungen++;
            };
        }));
        self::assertSame(1, $meldungen);
    }

    public function testNovemberbriefNachlaufSperrtZweitenCallerUndReimport(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $werte = [];
        $dienst = $this->novemberbriefDienst($gruppe, $jahr, $this->budgetConfig($werte));
        $aussen = 0;
        $innen = 0;
        $fehler = $dienst->aktualisiereNovemberbriefStaende(null, true, function (int $nummer) use ($dienst, &$aussen, &$innen): void {
            $aussen++;
            $zweiter = $dienst->aktualisiereNovemberbriefStaende(null, true, static function () use (&$innen): void { $innen++; });
            self::assertArrayHasKey($nummer, $zweiter);
            self::assertStringContainsString('wird bereits eingelesen', $zweiter[$nummer]->getMessage());
            try {
                $dienst->importiereJahr($nummer);
                self::fail('Ein Reimport konnte zwischen Zahlen und Nachlauf schreiben');
            } catch (\RuntimeException $e) {
                self::assertStringContainsString('wird bereits eingelesen', $e->getMessage());
            }
        });
        self::assertSame([], $fehler);
        self::assertSame(1, $aussen);
        self::assertSame(0, $innen);
        self::assertSame('0', $werte['budget_novemberbrief_nachlauf_2022']);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
    }

    public function testGleichzeitigesEinlesenDesselbenJahresAendertKeineZahlen(): void {
        $jahr = new BudgetJahr();
        $jahr->setJahr(2022);
        $gruppe = $this->novemberbriefGruppe();
        $dienst = $this->novemberbriefDienst($gruppe, $jahr);
        $sperre = new \OCA\ParliamentWinterthur\Service\SyncLockService(sys_get_temp_dir() . '/parlwin-budget-2022.lock');
        self::assertTrue($sperre->acquire());
        try {
            $dienst->importiereNovemberbrief(2022);
            self::fail('Ein zweiter Import muss vor Änderungen scheitern');
        } catch (\RuntimeException $e) {
            self::assertStringContainsString('bereits eingelesen', $e->getMessage());
            self::assertSame(-45_622_696, (int) $gruppe->getGlobalkreditSoll());
            self::assertSame(0, (int) $jahr->getNovemberbriefImportiert());
        } finally {
            $sperre->release();
        }
        $dienst->importiereNovemberbrief(2022);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll());
    }

    public function testNovemberbriefTransaktionUebernimmtAllesOderRolltZurueck(): void {
        foreach ([false, true] as $mitFehler) {
            $db = $this->createMock(\OCP\IDBConnection::class);
            $folge = [];
            $db->expects(self::once())->method('beginTransaction')->willReturnCallback(static function () use (&$folge): void { $folge[] = 'begin'; });
            $db->expects($mitFehler ? self::never() : self::once())->method('commit')->willReturnCallback(static function () use (&$folge): void { $folge[] = 'commit'; });
            $db->expects($mitFehler ? self::once() : self::never())->method('rollBack')->willReturnCallback(static function () use (&$folge): void { $folge[] = 'rollback'; });
            try {
                (new BudgetJahrMapper($db))->transaktion(static function () use (&$folge, $mitFehler): void {
                    $folge[] = 'schreiben';
                    if ($mitFehler) {
                        throw new \RuntimeException('Schreiben fehlgeschlagen');
                    }
                });
                self::assertFalse($mitFehler);
            } catch (\RuntimeException $e) {
                self::assertSame('Schreiben fehlgeschlagen', $e->getMessage());
                self::assertTrue($mitFehler);
            }
            self::assertSame(['begin', 'schreiben', $mitFehler ? 'rollback' : 'commit'], $folge);
        }
    }

    public function testAntraegePdfNutztFraktionUndFremdenOption(): void {
        // Im PDF steht als Antragsteller immer die Fraktion (eigene Anträge), und
        // unterstützte fremde Anträge erscheinen nur auf ausdrückliche Option (F92).
        $g = new BudgetProduktegruppe();
        $g->setCode('121');
        $g->setName('Personalamt');
        $g->setDepartement('Präsidiales');
        $gruppen = $this->createStub(BudgetProduktegruppeMapper::class);
        $gruppen->method('findByJahr')->willReturn([$g]);
        $investitionen = $this->createStub(BudgetInvestitionMapper::class);
        $investitionen->method('findByJahr')->willReturn([]);

        $eigen = new BudgetAntrag();
        $eigen->setId(1);
        $eigen->setJahr(2026);
        $eigen->setBereich('globalbudget');
        $eigen->setZielRef('121');
        $eigen->setHerkunft('eigene');
        $eigen->setHaltung('einreichen');
        $eigen->setAntragsteller('Marc Wäckerlin');
        $eigen->setBetragDelta(-1000);
        $fremd = new BudgetAntrag();
        $fremd->setId(2);
        $fremd->setJahr(2026);
        $fremd->setBereich('globalbudget');
        $fremd->setZielRef('121');
        $fremd->setHerkunft('fremde');
        $fremd->setHaltung('unterstuetzen');
        $fremd->setAntragsteller('BPW/Anna Muster');
        $fremd->setBetragDelta(-500);
        $antraege = $this->createStub(BudgetAntragMapper::class);
        $antraege->method('findByJahr')->willReturn([$eigen, $fremd]);

        $time = new class implements ITimeFactory {
            public function getTime(): int {
                return 100;
            }
        };
        $svc = new BudgetImportService(
            $this->createStub(\OCP\IConfig::class),
            $this->createStub(BudgetJahrMapper::class), $gruppen, $investitionen, $antraege,
            $this->createStub(BudgetBuchParser::class), $time, $this->createStub(GeschaeftMapper::class),
            $this->createStub(IClientService::class), $this->createStub(TraktandumMapper::class),
            $this->createStub(SitzungMapper::class), $this->createStub(BudgetDrehbuchParser::class),
        );
        $steller = static fn (array $d): array => array_map(static fn ($e) => (string) $e['antrag']['antragsteller'], $d['eintraege']);

        // Ohne Option: nur der eigene Antrag, im PDF als Fraktion (nicht «Marc Wäckerlin»).
        self::assertSame(['Unsere Fraktion'], $steller($svc->antraegePdf(2026, null, false, 'Unsere Fraktion')));

        // Mit Option: eigener (Fraktion) und der unterstützte fremde (Name bleibt).
        $mit = $steller($svc->antraegePdf(2026, null, true, 'Unsere Fraktion'));
        self::assertContains('Unsere Fraktion', $mit);
        self::assertContains('BPW/Anna Muster', $mit);
        self::assertCount(2, $mit);

        // Der Fraktionsname wird zurückgegeben — die Druckseite setzt ihn in den Titel
        // «Budgetanträge der <Fraktion>» (F92).
        self::assertSame('Unsere Fraktion', $svc->antraegePdf(2026, null, false, 'Unsere Fraktion')['fraktion']);
    }

    /**
     * Die Druckdaten tragen zu jeder Zielvorgaben-Änderung den Unterabschnitt
     * und den heutigen Soll — dasselbe, was am Bildschirm steht.
     *
     * Die Messgrösse und der neue Wert allein sagen nicht, welche von zwei
     * gleich benannten Vorgaben gemeint ist und was heute gilt.
     */
    public function testAntraegePdfTraegtUnterabschnittUndHeutigenSoll(): void {
        $g = new BudgetProduktegruppe();
        $g->setCode('240');
        $g->setName('Immobilien');
        $g->setDepartement('Finanzen');
        $g->setZielvorgaben((string) json_encode([
            ['zielNummer' => 1, 'zielTitel' => '1 Wirtschaftlichkeit', 'unterTitel' => 'Minimale Nettorendite', 'messgroesse' => 'Wohnliegenschaften (in %)', 'soll' => '1.00', 'werte' => []],
            ['zielNummer' => 1, 'zielTitel' => '1 Wirtschaftlichkeit', 'unterTitel' => 'Durchschnittliche Nettorendite', 'messgroesse' => 'Wohnliegenschaften (in %)', 'soll' => '2.31', 'werte' => []],
        ]));
        $gruppen = $this->createStub(BudgetProduktegruppeMapper::class);
        $gruppen->method('findByJahr')->willReturn([$g]);
        $investitionen = $this->createStub(BudgetInvestitionMapper::class);
        $investitionen->method('findByJahr')->willReturn([]);

        $a = new BudgetAntrag();
        $a->setId(7);
        $a->setJahr(2027);
        $a->setBereich('globalbudget');
        $a->setZielRef('240');
        $a->setHerkunft('eigene');
        $a->setHaltung('einreichen');
        $a->setAntragsteller('Marc Wäckerlin');
        $a->setZielAenderungen((string) json_encode([
            ['zielNummer' => 1, 'unterTitel' => 'Durchschnittliche Nettorendite', 'messgroesse' => 'Wohnliegenschaften (in %)', 'neuerWert' => '4'],
        ]));
        $antraege = $this->createStub(BudgetAntragMapper::class);
        $antraege->method('findByJahr')->willReturn([$a]);

        $time = new class implements ITimeFactory {
            public function getTime(): int {
                return 100;
            }
        };
        $svc = new BudgetImportService(
            $this->createStub(\OCP\IConfig::class),
            $this->createStub(BudgetJahrMapper::class), $gruppen, $investitionen, $antraege,
            $this->createStub(BudgetBuchParser::class), $time, $this->createStub(GeschaeftMapper::class),
            $this->createStub(IClientService::class), $this->createStub(TraktandumMapper::class),
            $this->createStub(SitzungMapper::class), $this->createStub(BudgetDrehbuchParser::class),
        );
        $eintraege = $svc->antraegePdf(2027, null, false, 'Unsere Fraktion')['eintraege'];
        self::assertCount(1, $eintraege);
        $zae = $eintraege[0]['antrag']['zielAenderungen'];
        self::assertSame('Durchschnittliche Nettorendite', $zae[0]['unterTitel']);
        self::assertSame('2.31', $zae[0]['soll'], 'der heutige Soll kommt von der gemeinten Vorgabe');
        self::assertSame('4', $zae[0]['neuerWert']);
    }

    /**
     * Die Druckdaten tragen die Seite im Budgetbuch (F129) und ordnen auch die
     * drei Antragsarten zu, die seit dem 24.10.2026 möglich sind: der Antrag
     * auf ein Departementssekretariat (F136) und der auf einen
     * Verpflichtungskredit mit seinem Betrag oder seinem Bewilligungsorgan
     * (F135, F137). Ohne die Zuordnung stand im Ausdruck und im Excel-Export
     * die interne Kennung «12|3000.1» als Produktegruppe, ohne Departement.
     */
    public function testAntraegePdfTraegtSeiteUndDieNeuenAntragsarten(): void {
        $g = new BudgetProduktegruppe();
        $g->setCode('240');
        $g->setName('Immobilien');
        $g->setDepartement('Finanzen');
        $g->setBuchseite(243);
        $gruppen = $this->createStub(BudgetProduktegruppeMapper::class);
        $gruppen->method('findByJahr')->willReturn([$g]);

        $inv = new BudgetInvestition();
        $inv->setId(12);
        $inv->setJahr(2027);
        $inv->setDepartement('Bau');
        $inv->setProjekt('Schulhaus Neuwiesen');
        $inv->setKonten((string) json_encode([
            ['konto' => '3000.1', 'name' => 'Ausführungskredit', 'betrag' => 263000, 'kredit' => 1200000],
        ]));
        $investitionen = $this->createStub(BudgetInvestitionMapper::class);
        $investitionen->method('findByJahr')->willReturn([$inv]);

        $antraege = [];
        foreach ([
            ['globalbudget', '240', ''],
            ['departementssekretariat', 'Finanzen', ''],
            ['verpflichtungskredit', '12|3000.1', ''],
            ['bewilligungsorgan', '12|3000.1', '#'],
        ] as $i => [$bereich, $ref, $neuerWert]) {
            $a = new BudgetAntrag();
            $a->setId($i + 1);
            $a->setJahr(2027);
            $a->setBereich($bereich);
            $a->setZielRef($ref);
            $a->setHerkunft('eigene');
            $a->setHaltung('einreichen');
            $a->setAntragsteller('Marc Wäckerlin');
            $a->setBetragDelta($neuerWert === '' ? -1000 : 0);
            $a->setNeuerWert($neuerWert);
            $antraege[] = $a;
        }
        $antragMapper = $this->createStub(BudgetAntragMapper::class);
        $antragMapper->method('findByJahr')->willReturn($antraege);

        $time = new class implements ITimeFactory {
            public function getTime(): int {
                return 100;
            }
        };
        $svc = new BudgetImportService(
            $this->createStub(\OCP\IConfig::class),
            $this->createStub(BudgetJahrMapper::class), $gruppen, $investitionen, $antragMapper,
            $this->createStub(BudgetBuchParser::class), $time, $this->createStub(GeschaeftMapper::class),
            $this->createStub(IClientService::class), $this->createStub(TraktandumMapper::class),
            $this->createStub(SitzungMapper::class), $this->createStub(BudgetDrehbuchParser::class),
        );
        $eintraege = $svc->antraegePdf(2027, null, false, 'Unsere Fraktion')['eintraege'];
        $nach = [];
        foreach ($eintraege as $e) {
            $nach[(string) $e['antrag']['bereich']] = $e;
        }

        self::assertSame(243, $nach['globalbudget']['buchseite'], 'die Seite im Budgetbuch fehlt in den Druckdaten');
        self::assertSame('Immobilien', $nach['globalbudget']['produktegruppe']);

        self::assertSame('Finanzen', $nach['departementssekretariat']['departement'], 'der Sekretariatsantrag hat kein Departement');
        self::assertSame('Departementssekretariat', $nach['departementssekretariat']['produktegruppe']);

        foreach (['verpflichtungskredit', 'bewilligungsorgan'] as $bereich) {
            self::assertSame('Bau', $nach[$bereich]['departement'], 'der Kreditantrag steht unter keinem Departement');
            self::assertSame(
                'Schulhaus Neuwiesen · Kredit 3000.1 Ausführungskredit',
                $nach[$bereich]['produktegruppe'],
                'der Kreditantrag nennt Vorhaben und Kredit nicht',
            );
        }
        self::assertSame('#', $nach['bewilligungsorgan']['antrag']['neuerWert']);
    }

    public function testImportiertNeuestesJahrAutomatischWennNochNichtVorhanden(): void {
        $jahre = $this->createMock(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturnCallback(static fn (int $j): bool => false);
        // schreibeStruktur legt das Jahr an (findByJahr wirft zuerst).
        $jahre->method('findByJahr')->willThrowException(new DoesNotExistException('neu'));
        $jahre->method('insert')->willReturnArgument(0);
        $jahre->expects(self::atLeastOnce())->method('update');

        $ergebnis = $this->service($jahre)->automatischerImport();

        self::assertNotNull($ergebnis);
        self::assertSame(2026, $ergebnis['jahr'], 'neuestes verfügbares Jahr');
        self::assertTrue($ergebnis['importiert'], 'wird automatisch eingelesen');
        self::assertFalse($ergebnis['novemberbrief'], 'ohne Novemberbrief-Quelle nichts nachgezogen');
    }

    public function testImportiertNichtsWennJahrBereitsVorhanden(): void {
        $jahre = $this->createMock(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturn(true);
        $jahre->expects(self::never())->method('insert');

        $ergebnis = $this->service($jahre)->automatischerImport();

        self::assertNotNull($ergebnis);
        self::assertSame(2026, $ergebnis['jahr']);
        self::assertFalse($ergebnis['importiert'], 'bereits vorhandenes Jahr wird nicht erneut importiert');
    }

    /**
     * Das Budgetjahr wird aus dem Titel der Weisung gelesen. Die Stadt schreibt
     * ihn seit dem Budget 2020 als «Genehmigung des BudgetS <Jahr>»; davor hiess
     * er «Budget <Jahr>». Wer nur die alte Form liest, findet von sieben
     * Budgetjahren nur drei — genau das zeigte die Auswahl «Vergangenes Budgetjahr
     * importieren» am 2026-08-28 (nur 2017, 2018, 2019).
     */
    public function testLiestDasBudgetjahrAusBeidenTitelformen(): void {
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $dienst = $this->service($jahre, [
            'Budget 2026 und Festsetzung des Steuerfusses / Kenntnisnahme des Finanz- und Aufgabenplans 2026 bis 2029',
            'Genehmigung des Budgets 2025 und Festsetzung des Steuerfusses / Kenntnisnahme des Finanz- und Aufgabenplans 2025 bis 2028',
            'Genehmigung des Budgets 2024 und Festsetzung des Steuerfusses // Kenntnisnahme des Finanz- und Aufgabenplans 2024 bis 2027',
            'Genehmigung des Budgets 2021 und Festsetzung des Steuerfusses; Kenntnisnahme des Finanz- und Aufgabenplans 2022 bis 2024',
            'Budget 2019 und Festsetzung des Steuerfusses',
            'Budget 2017 und Festsetzung des Steuerfusses',
        ]);

        self::assertSame(
            [2026, 2025, 2024, 2021, 2019, 2017],
            $dienst->verfuegbareJahre(),
            'aus jeder Titelform muss das Budgetjahr gelesen werden, neuestes zuerst'
        );
    }

    /**
     * Das Budget 2027 steht seit dem 22.09.2026 auf der Parlamentswebseite. Sein
     * Geschäft «Budget 2027 und Festsetzung des Steuerfusses …» ist das neueste,
     * also liest der geplante Job genau dieses Jahr ein — nicht das schon
     * vorhandene 2026.
     */
    public function testAutomatischerImportNimmtDasBudget2027(): void {
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturn(false);
        $jahre->method('findByJahr')->willThrowException(new DoesNotExistException('neu'));
        $jahre->method('insert')->willReturnArgument(0);

        $ergebnis = $this->service($jahre, [
            'Budget 2027 und Festsetzung des Steuerfusses / Kenntnisnahme des Finanz- und Aufgabenplans 2027 bis 2030',
            'Budget 2026 und Festsetzung des Steuerfusses / Kenntnisnahme des Finanz- und Aufgabenplans 2026 bis 2029',
        ])->automatischerImport();

        self::assertNotNull($ergebnis);
        self::assertSame(2027, $ergebnis['jahr'], 'das neueste verfügbare Budgetjahr');
        self::assertTrue($ergebnis['importiert'], 'Budget 2027 wird automatisch eingelesen');
    }

    /**
     * Die echte Geschäftsseite des Budgets 2027 (Fixture `geschaeft-detail-2990959.html`,
     * geladen am 22.09.2026). Die Stadt beschriftet ihre Beilagen dort anders als in
     * den Vorjahren — «2026.95W - Beilage 2: Teil A (Antrag) - Budget und Finanzplan»
     * statt «… Teil A - Antrag (Budget und Finanzplan)» —, und die Geschäftsnummer
     * nennt mit 2026 ein anderes Jahr als das Budget. Beides darf den Import nicht
     * daran hindern, genau die beiden Bücher zu laden.
     */
    public function testEchteWeisung2027LiefertBeideBuecher(): void {
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('findByJahr')->willThrowException(new DoesNotExistException('neu'));
        $jahre->method('insert')->willReturnArgument(0);
        $geladen = [];
        $dienst = $this->service(
            $jahre,
            ['Budget 2027 und Festsetzung des Steuerfusses / Kenntnisnahme des Finanz- und Aufgabenplans 2027 bis 2030'],
            (string) file_get_contents(\dirname(__DIR__, 1) . '/Fixtures/html/geschaeft-detail-2990959.html'),
            $geladen
        );

        $dienst->importiereJahr(2027);

        $dokumente = array_values(array_filter($geladen, static fn (string $u): bool => str_contains($u, '/_doc/')));
        self::assertSame(
            [
                'https://parlament.winterthur.ch/_doc/7242610',
                'https://parlament.winterthur.ch/_doc/7242604',
            ],
            $dokumente,
            'Teil B und Teil A des Budgets 2027, und sonst keine Beilage'
        );
    }

    /**
     * Die Beilagen einer Weisung sind nicht immer richtig beschriftet: An der
     * Weisung zum Budget 2019 (Geschäft 2018.98) hängt eine Beilage «Budget 2018 —
     * Teil A (Antrag)». Wer einfach den ersten Link mit «Teil A» nimmt, liest für
     * 2019 das Buch von 2018 ein. Ein Link, dessen Beschriftung ein ANDERES
     * Budgetjahr nennt, wird darum übersprungen.
     */
    public function testUeberspringtBeilagenMitFalschemBudgetjahr(): void {
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('findByJahr')->willThrowException(new DoesNotExistException('neu'));
        $jahre->method('insert')->willReturnArgument(0);
        $geladen = [];
        $dienst = $this->service(
            $jahre,
            ['Budget 2019 und Festsetzung des Steuerfusses'],
            '<a href="/_doc/falsch-a">Budget 2018 - Teil A (Antrag)</a>'
            . '<a href="/_doc/richtig-a">Budget 2019 - Teil A (definitive Fassung)</a>'
            . '<a href="/_doc/richtig-b">Budget 2019 - Teil B (definitive Fassung)</a>',
            $geladen
        );

        $dienst->importiereJahr(2019);

        $dokumente = array_values(array_filter($geladen, static fn (string $u): bool => str_contains($u, '/_doc/')));
        self::assertContains('https://parlament.winterthur.ch/_doc/richtig-a', $dokumente, 'Teil A des richtigen Jahres');
        self::assertNotContains(
            'https://parlament.winterthur.ch/_doc/falsch-a',
            $dokumente,
            'Eine Beilage, die ein anderes Budgetjahr nennt, darf nicht geladen werden'
        );
    }

    /**
     * Reimport-Sicherung: liefert der Parse KEINE Produktegruppen (falscher Link,
     * Fehlerseite, geänderte Struktur), scheitert der Import laut UND lässt den
     * bestehenden Bestand unangetastet — die alten Produktegruppen dürfen NICHT
     * gelöscht werden (sonst stünde das Budget ohne Produktegruppen da, und die
     * künstliche Position schluckt das ganze Total). npnp: ohne den Leer-Guard würde
     * `schreibeStruktur` `deleteByJahr` aufrufen und den Bestand vernichten.
     */
    public function testLeererTeilBParseLoeschtNichtsUndScheitertLaut(): void {
        // Parser liefert eine gültige Struktur MIT Totalen, aber OHNE Produktegruppen.
        $parser = $this->createStub(BudgetBuchParser::class);
        $parser->method('struktur')->willReturn([
            'produktegruppen' => [],
            'steuerfuss' => 125, 'steuerertrag' => 1000, 'personalsteuer' => 24,
            'totalAufwand' => 1782300000, 'totalErtrag' => 1896100000,
            'totalAufwandVorjahr' => 0, 'totalErtragVorjahr' => 0,
            'gesamtergebnis' => 113800000, 'investitionen' => [],
        ]);

        $weisung = new Geschaeft();
        $weisung->setTitel('Budget 2026 und Festsetzung des Steuerfusses');
        $weisung->setUrl('https://test.local/budget/2026');
        $geschaefte = $this->createStub(GeschaeftMapper::class);
        $geschaefte->method('findeBudgetWeisung')->willReturn($weisung);

        $client = $this->createStub(IClient::class);
        $client->method('get')->willReturnCallback(function (string $url): IResponse {
            $resp = $this->createStub(IResponse::class);
            $resp->method('getBody')->willReturn(
                str_contains($url, '/_doc/')
                    ? "%PDF-1.7\n" . str_repeat('x', 64)
                    : '<a href="/_doc/a">Teil A</a><a href="/_doc/b">Teil B</a>'
            );
            return $resp;
        });
        $clientService = $this->createStub(IClientService::class);
        $clientService->method('newClient')->willReturn($client);

        // Die Bestandsgarantie: deleteByJahr darf NIE aufgerufen werden.
        $gruppen = $this->createMock(BudgetProduktegruppeMapper::class);
        $gruppen->expects(self::never())->method('deleteByJahr');
        $gruppen->expects(self::never())->method('insert');

        $time = new class implements ITimeFactory {
            public function getTime(): int {
                return 100;
            }
        };
        $service = new BudgetImportService(
            $this->createStub(\OCP\IConfig::class),
            $this->createStub(BudgetJahrMapper::class),
            $gruppen,
            $this->createStub(BudgetInvestitionMapper::class),
            $this->createStub(BudgetAntragMapper::class),
            $parser, $time, $geschaefte, $clientService,
            $this->createStub(TraktandumMapper::class),
            $this->createStub(SitzungMapper::class),
            $this->createStub(BudgetDrehbuchParser::class),
        );

        try {
            $service->importiereJahr(2026);
            self::fail('Import muss bei leerem Teil-B-Parse laut scheitern');
        } catch (\RuntimeException $e) {
            self::assertStringContainsString('keine Produktegruppen', $e->getMessage());
        }
    }

    /**
     * Dieselbe Bestandsgarantie für einen VERSTÜMMELTEN Parse: Die Stadt führt in
     * jedem Jahrgang über 40 Produktegruppen. Kommen nur drei zurück, hat sich am
     * Buchaufbau etwas geändert oder das falsche Dokument wurde geladen — dann darf
     * der bestehende Stand ebenso wenig ersetzt werden wie bei einem leeren Parse.
     */
    public function testVerstuemmelterParseLoeschtNichtsUndScheitertLaut(): void {
        $wenige = [];
        for ($i = 1; $i <= 3; $i++) {
            $wenige[] = [
                'code' => '10' . $i, 'name' => 'Gruppe ' . $i, 'departement' => 'Finanzen',
                'globalkredit' => ['ist' => 1, 'sollVorjahr' => 1, 'soll' => 1, 'plan1' => 0, 'plan2' => 0, 'plan3' => 0],
                'aufwand' => ['ist' => 1, 'sollVorjahr' => 1, 'soll' => 1],
                'ertrag' => ['ist' => 1, 'sollVorjahr' => 1, 'soll' => 1],
                'stellen' => ['ist' => 0, 'sollVorjahr' => 0, 'soll' => 0],
                'produkte' => [], 'zielvorgaben' => [], 'kostenzeilen' => [],
                'auftrag' => '', 'erlaeuterungStellen' => '', 'begruendungAbweichung' => '',
                'begruendungFap' => '', 'massnahmen' => '',
            ];
        }
        $parser = $this->createStub(BudgetBuchParser::class);
        $parser->method('struktur')->willReturn([
            'produktegruppen' => $wenige,
            'steuerfuss' => 125, 'steuerertrag' => 1000, 'personalsteuer' => 24,
            'totalAufwand' => 1782300000, 'totalErtrag' => 1896100000,
            'totalAufwandVorjahr' => 0, 'totalErtragVorjahr' => 0,
            'gesamtergebnis' => 113800000, 'investitionen' => [],
        ]);

        $weisung = new Geschaeft();
        $weisung->setTitel('Budget 2026 und Festsetzung des Steuerfusses');
        $weisung->setUrl('https://test.local/budget/2026');
        $geschaefte = $this->createStub(GeschaeftMapper::class);
        $geschaefte->method('findeBudgetWeisung')->willReturn($weisung);

        $client = $this->createStub(IClient::class);
        $client->method('get')->willReturnCallback(function (string $url): IResponse {
            $resp = $this->createStub(IResponse::class);
            $resp->method('getBody')->willReturn(
                str_contains($url, '/_doc/')
                    ? "%PDF-1.7\n" . str_repeat('x', 64)
                    : '<a href="/_doc/a">Teil A</a><a href="/_doc/b">Teil B</a>'
            );
            return $resp;
        });
        $clientService = $this->createStub(IClientService::class);
        $clientService->method('newClient')->willReturn($client);

        $gruppen = $this->createMock(BudgetProduktegruppeMapper::class);
        $gruppen->expects(self::never())->method('deleteByJahr');
        $gruppen->expects(self::never())->method('insert');

        $time = new class implements ITimeFactory {
            public function getTime(): int {
                return 100;
            }
        };
        $service = new BudgetImportService(
            $this->createStub(\OCP\IConfig::class),
            $this->createStub(BudgetJahrMapper::class),
            $gruppen,
            $this->createStub(BudgetInvestitionMapper::class),
            $this->createStub(BudgetAntragMapper::class),
            $parser, $time, $geschaefte, $clientService,
            $this->createStub(TraktandumMapper::class),
            $this->createStub(SitzungMapper::class),
            $this->createStub(BudgetDrehbuchParser::class),
        );

        try {
            $service->importiereJahr(2026);
            self::fail('Import muss bei einem verstümmelten Parse laut scheitern');
        } catch (\RuntimeException $e) {
            self::assertStringContainsString('3 Produktegruppen', $e->getMessage());
        }
    }

    /**
     * Der Novemberbrief aus der Beilage des Budget-Geschäfts wird als KORREKTUR
     * angewendet: Seine Zahlen sind Änderungen, keine neuen Beträge (F91).
     *
     * Die Werte stammen aus dem Novemberbrief 2022, Beilage «Übersicht der
     * Positionen im Novemberbrief 2022 der Stadt Winterthur»:
     *
     *     Städtische Allgemeinkosten / Erlöse
     *        77'663'200   3 Aufwand     528'000    78'191'200
     *      -123'285'896   4 Ertrag      272'346  -123'013'550
     *       -45'622'696   0 Ergebnis    800'346   -44'822'350
     *
     * Bis zum 31.08.2026 suchte der Import nach neuen Absolutwerten, die keine
     * Quelle liefert: «Novemberbrief einlesen» markierte das Jahr als eingelesen
     * und änderte keine einzige Zahl.
     */
    public function testNovemberbriefAusDerBeilageWirdAlsKorrekturAngewendet(): void {
        $gruppe = $this->novemberbriefGruppe();
        $jahrRow = new BudgetJahr();
        $jahrRow->setJahr(2022);
        $service = $this->novemberbriefDienst($gruppe, $jahrRow);

        self::assertTrue($service->aktualisiereNovemberbriefStand(2022), 'Der Novemberbrief der Beilage wird nicht gefunden');

        $service->importiereNovemberbrief(2022);
        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll(), 'Globalkredit nach dem Novemberbrief');
        self::assertSame(78_191_200, (int) $gruppe->getAufwandSoll(), 'Aufwand nach dem Novemberbrief');
        self::assertSame(123_013_550, (int) $gruppe->getErtragSoll(), 'Ertrag nach dem Novemberbrief');
        self::assertSame(1, (int) $jahrRow->getNovemberbriefImportiert(), 'Das Jahr ist nicht als eingelesen markiert');
    }

    /**
     * Ein zweiter Aufruf addiert die Korrekturen NICHT ein zweites Mal: Die Zahlen
     * des Novemberbriefs sind Änderungen am Entwurf, und ein eingelesenes Jahr
     * trägt sie bereits. Die Oberfläche blendet den Knopf danach aus; die
     * Schnittstelle bleibt aufrufbar, und ein Doppelklick darf das Budget nicht um
     * die doppelte Korrektur verschieben.
     */
    public function testNovemberbriefWirdKeinZweitesMalAddiert(): void {
        $gruppe = $this->novemberbriefGruppe();
        $jahrRow = new BudgetJahr();
        $jahrRow->setJahr(2022);
        $service = $this->novemberbriefDienst($gruppe, $jahrRow);

        $service->importiereNovemberbrief(2022);
        $service->importiereNovemberbrief(2022);

        self::assertSame(-44_822_350, (int) $gruppe->getGlobalkreditSoll(), 'Globalkredit nach dem zweiten Aufruf');
        self::assertSame(78_191_200, (int) $gruppe->getAufwandSoll(), 'Aufwand nach dem zweiten Aufruf');
        self::assertSame(123_013_550, (int) $gruppe->getErtragSoll(), 'Ertrag nach dem zweiten Aufruf');
        self::assertFalse(
            $service->novemberbriefVerfuegbar(2022),
            'Ein eingelesener Novemberbrief wird erneut zum Einlesen angeboten'
        );
    }

    /**
     * Wer das Jahr neu einliest, holt den Budgetentwurf von der Webseite: Die
     * Korrekturen des Novemberbriefs stehen danach nicht mehr in den Zahlen, also
     * gilt das Jahr wieder als nicht eingelesen und die Oberfläche bietet den
     * Novemberbrief erneut an.
     */
    public function testNeuEinlesenDesJahresNimmtDieNovemberbriefMarkeZurueck(): void {
        $jahrRow = new BudgetJahr();
        $jahrRow->setJahr(2026);
        $jahrRow->setNovemberbriefImportiert(1);
        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('findByJahr')->willReturn($jahrRow);
        $jahre->method('update')->willReturnArgument(0);

        $this->service($jahre)->importiereJahr(2026);

        self::assertSame(
            0,
            (int) $jahrRow->getNovemberbriefImportiert(),
            'Nach dem Neu-Einlesen gilt der Novemberbrief weiter als eingelesen, obwohl seine Korrekturen fort sind'
        );
    }

    /** Die Produktegruppe des Novemberbriefs 2022 im Stand des Budgetentwurfs. */
    private function novemberbriefGruppe(): BudgetProduktegruppe {
        $gruppe = new BudgetProduktegruppe();
        $gruppe->setJahr(2022);
        $gruppe->setCode('263');
        $gruppe->setName('Städtische Allgemeinkosten/Erlöse');
        $gruppe->setGlobalkreditSoll(-45_622_696);
        $gruppe->setAufwandSoll(77_663_200);
        $gruppe->setErtragSoll(123_285_896);
        return $gruppe;
    }

    /**
     * Der Dienst für die Novemberbrief-Fälle: Am Budget-Geschäft hängt die Beilage
     * «Novemberbrief», der Parser liefert die Korrekturen der einen Produktegruppe.
     */
    private function novemberbriefDienst(BudgetProduktegruppe $gruppe, BudgetJahr $jahrRow, ?\OCP\IConfig $config = null, int $jetzt = 100): BudgetImportService {
        $gruppen = $this->createStub(BudgetProduktegruppeMapper::class);
        $gruppen->method('findByJahr')->willReturn([$gruppe]);
        $gruppen->method('update')->willReturnArgument(0);

        // Die Beilage «Novemberbrief» hängt am Budget-Geschäft; ihre Beschriftung
        // trägt die Geschäftsnummer des VORJAHRES.
        $weisung = new Geschaeft();
        $weisung->setTitel('Genehmigung des Budgets 2022 und Festsetzung des Steuerfusses');
        $weisung->setUrl('https://test.local/budget');
        $geschaefte = $this->createStub(GeschaeftMapper::class);
        $geschaefte->method('findeBudgetWeisung')->willReturn($weisung);
        $geschaefte->method('alleBudgetWeisungen')->willReturn([$weisung]);
        $client = $this->createStub(IClient::class);
        $client->method('get')->willReturnCallback(
            function (string $url): IResponse {
                $resp = $this->createStub(IResponse::class);
                $resp->method('getBody')->willReturn(
                    str_contains($url, '/_doc/')
                        ? "%PDF-1.7\n" . str_repeat('x', 64)
                        : '<a href="/_doc/nb">2021.81-2 «Novemberbrief»</a>'
                );
                return $resp;
            }
        );
        $clientService = $this->createStub(IClientService::class);
        $clientService->method('newClient')->willReturn($client);

        $novemberbrief = $this->createStub(BudgetNovemberbriefParser::class);
        $novemberbrief->method('parse')->willReturn([
            'produktegruppen' => [[
                // Die Beilage schreibt den Namen mit Leerzeichen um den Schrägstrich.
                'name' => 'Städtische Allgemeinkosten / Erlöse',
                'aufwandNb' => 528_000,
                'ertragNb' => -272_346,
                'nettokostenNb' => 800_346,
            ]],
            'total' => 1_180_705,
        ]);

        $jahre = $this->createStub(BudgetJahrMapper::class);
        $jahre->method('existiert')->willReturn(true);
        $jahre->method('findByJahr')->willReturn($jahrRow);
        $jahre->method('alle')->willReturn([$jahrRow]);
        $jahre->method('update')->willReturnArgument(0);
        $jahre->method('transaktion')->willReturnCallback(static fn (callable $aktion) => $aktion());

        $time = new class($jetzt) implements ITimeFactory {
            public function __construct(private readonly int $jetzt) {}
            public function getTime(): int {
                return $this->jetzt;
            }
        };
        return new BudgetImportService(
            $config ?? $this->createStub(\OCP\IConfig::class),
            $jahre,
            $gruppen,
            $this->createStub(BudgetInvestitionMapper::class),
            $this->createStub(BudgetAntragMapper::class),
            $this->createStub(BudgetBuchParser::class),
            $time,
            $geschaefte,
            $clientService,
            $this->createStub(TraktandumMapper::class),
            $this->createStub(SitzungMapper::class),
            $this->createStub(BudgetDrehbuchParser::class),
            $novemberbrief,
        );
    }
}
