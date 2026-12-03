<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Db\GeschaeftDokument;
use OCA\ParliamentWinterthur\Db\GeschaeftDokumentMapper;
use OCA\ParliamentWinterthur\Service\DokumentInhaltParser;
use OCA\ParliamentWinterthur\Service\DokumentOriginalService;
use OCA\ParliamentWinterthur\Service\GeschaeftDokumentService;
use OCA\ParliamentWinterthur\Service\PdfZeilenLeser;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\Http\Client\IClient;
use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use OCP\ITempManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/**
 * Das Original-PDF der amtlichen Dokumente (F121): Jedes geladene Dokument legt
 * seine Datei in den App-Daten ab. Ein Dokument, das schon gelesen ist und noch
 * kein Original hat, bekommt es beim nächsten Lauf; ist die Datei
 * dieselbe wie beim letzten Lesen, wird sie nicht noch einmal zerlegt.
 *
 * @group pdf
 */
class GeschaeftDokumentOriginalTest extends TestCase
{
    /** @var array<string, string> abgelegte Dateien nach Name */
    private array $dateien = [];

    /** @var GeschaeftDokument[] */
    private array $offene = [];

    /** @var GeschaeftDokument[] */
    private array $geschrieben = [];

    private int $zerlegt = 0;

    private bool $ablegenScheitert = false;

    /** Eigener Ordner für die Zwischenablage des Downloads, nach jedem Fall leer. */
    private string $ablage = '';

    protected function setUp(): void
    {
        $this->ablage = sys_get_temp_dir() . '/pwori-' . bin2hex(random_bytes(6));
        mkdir($this->ablage, 0700);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->ablage . '/*') ?: [] as $datei) {
            unlink($datei);
        }
        rmdir($this->ablage);
    }

    private function quelle(): string
    {
        return \dirname(__DIR__, 1) . '/Fixtures/dokumente/vorstoss-2026-15.pdf';
    }

    private function appData(): IAppData
    {
        $ordner = $this->createStub(ISimpleFolder::class);
        $ordner->method('fileExists')->willReturnCallback(fn (string $name): bool => isset($this->dateien[$name]));
        $ordner->method('newFile')->willReturnCallback(function (string $name, $inhalt = null): ISimpleFile {
            if ($this->ablegenScheitert) {
                throw new \RuntimeException('App-Daten nicht beschreibbar');
            }
            $this->dateien[$name] =\is_resource($inhalt) ? (string) stream_get_contents($inhalt) : (string) $inhalt;
            return $this->datei($name);
        });
        $ordner->method('getFile')->willReturnCallback(function (string $name): ISimpleFile {
            if (!isset($this->dateien[$name])) {
                throw new NotFoundException($name);
            }
            return $this->datei($name);
        });
        $appData = $this->createStub(IAppData::class);
        $appData->method('getFolder')->willReturn($ordner);
        $appData->method('newFolder')->willReturn($ordner);
        return $appData;
    }

    private function datei(string $name): ISimpleFile
    {
        $datei = $this->createStub(ISimpleFile::class);
        $datei->method('getName')->willReturn($name);
        $datei->method('getContent')->willReturnCallback(fn (): string => $this->dateien[$name]);
        $datei->method('putContent')->willReturnCallback(function ($inhalt) use ($name): void {
            $this->dateien[$name] = \is_resource($inhalt) ? (string) stream_get_contents($inhalt) : (string) $inhalt;
        });
        return $datei;
    }

    private function dienst(?\Throwable $fehler = null): GeschaeftDokumentService
    {
        $mapper = $this->createStub(GeschaeftDokumentMapper::class);
        $mapper->method('findByExternId')->willReturn(null);
        $mapper->method('findOhneInhalt')->willReturnCallback(fn (int $limit): array => \array_slice($this->offene, 0, $limit));
        $schreiben = function (GeschaeftDokument $d): GeschaeftDokument {
            $this->geschrieben[] = $d;
            return $d;
        };
        $mapper->method('insert')->willReturnCallback($schreiben);
        $mapper->method('update')->willReturnCallback($schreiben);

        $antwort = $this->createStub(IResponse::class);
        $antwort->method('getBody')->willReturn((string) file_get_contents($this->quelle()));
        $client = $this->createStub(IClient::class);
        $client->method('get')->willReturnCallback(function () use ($antwort, $fehler): IResponse {
            if ($fehler !== null) {
                throw $fehler;
            }
            return $antwort;
        });
        $clientService = $this->createStub(IClientService::class);
        $clientService->method('newClient')->willReturn($client);
        $tempManager = $this->createStub(ITempManager::class);
        $tempManager->method('getTemporaryFile')->willReturnCallback(
            fn (string $endung = ''): string => (string) tempnam($this->ablage, 'pwori') . $endung,
        );

        $test = $this;
        return new class (
            $mapper,
            new DokumentInhaltParser(new PdfZeilenLeser()),
            $clientService,
            $tempManager,
            $this->createStub(LoggerInterface::class),
            null,
            new DokumentOriginalService($this->appData()),
            $test,
        ) extends GeschaeftDokumentService {
            public function __construct($mapper, $parser, $clientService, $tempManager, $logger, $sperre, $originale, private readonly GeschaeftDokumentOriginalTest $test)
            {
                parent::__construct($mapper, $parser, $clientService, $tempManager, $logger, $sperre, $originale);
            }

            protected function speicherLimit(): int
            {
                return 0;
            }

            protected function abschnitteAusEigenemProzess(string $pfad): array
            {
                $this->test->zerlegtGezaehlt();
                return parent::abschnitteAusEigenemProzess($pfad);
            }
        };
    }

    public function zerlegtGezaehlt(): void
    {
        ++$this->zerlegt;
    }

    /** Ein Dokument, das ein früherer Lauf aus derselben Datei gelesen hat, ohne Original. */
    private function gelesenOhneOriginal(string $pruefsumme): GeschaeftDokument
    {
        $dokument = new GeschaeftDokument();
        $dokument->setGeschaeftId(42);
        $dokument->setExternId('6821653');
        $dokument->setUrl('https://parlament.winterthur.ch/_doc/6821653');
        $dokument->setMarkdown("# Schriftliche Anfrage\n\nfrüher gelesen");
        $dokument->setGelesenAm('2026-10-01 08:00:00');
        $dokument->setQuelleHash('v2:' . $pruefsumme);
        $dokument->setOriginalHash(null);
        return $dokument;
    }

    public function testEinGelesenesDokumentLegtSeinOriginalAb(): void
    {
        $this->dienst()->aktualisiere(42, [[
            'externId' => '6821653', 'titel' => '2026.15V', 'url' => 'https://parlament.winterthur.ch/_doc/6821653',
            'kategorie' => 'Vorstoss', 'datum' => '2026-03-02',
        ]]);

        $dokument = $this->geschrieben[0];
        self::assertTrue($dokument->hatOriginal(), 'das Dokument hat kein Original');
        self::assertSame(hash_file('sha256', $this->quelle()), $dokument->getOriginalHash());
        self::assertSame((string) file_get_contents($this->quelle()), $this->dateien['6821653.pdf'] ?? null, 'die abgelegte Datei ist nicht das PDF der Quelle');
        self::assertTrue($dokument->jsonSerialize()['hatOriginal']);
    }

    public function testEinGelesenesDokumentOhneOriginalBekommtEsOhneNeuesZerlegen(): void
    {
        $dokument = $this->gelesenOhneOriginal((string) hash_file('sha256', $this->quelle()));
        $this->offene = [$dokument];

        $gelesen = $this->dienst()->leseOffene(10);

        self::assertSame(0, $gelesen, 'dieselbe Datei wird nicht noch einmal gelesen');
        self::assertSame(0, $this->zerlegt, 'das PDF wurde noch einmal zerlegt');
        self::assertSame("# Schriftliche Anfrage\n\nfrüher gelesen", $dokument->getMarkdown());
        self::assertSame('2026-10-01 08:00:00', $dokument->getGelesenAm());
        self::assertTrue($dokument->hatOriginal(), 'das bestehende Dokument hat sein Original nicht bekommen');
        self::assertSame((string) file_get_contents($this->quelle()), $this->dateien['6821653.pdf'] ?? null);
        self::assertSame([$dokument], $this->geschrieben, 'das Original wird nicht am Datensatz vermerkt');
    }

    public function testEineGeaenderteDateiWirdNeuGelesenUndAbgelegt(): void
    {
        $dokument = $this->gelesenOhneOriginal(str_repeat('0', 64));
        $this->offene = [$dokument];

        $gelesen = $this->dienst()->leseOffene(10);

        self::assertSame(1, $gelesen);
        self::assertSame(1, $this->zerlegt);
        self::assertStringContainsString('Renditeobjekte', (string) $dokument->getVolltext(), 'der Volltext für die Suche fehlt');
        self::assertTrue($dokument->hatOriginal());
    }

    public function testEinNichtLadbaresOriginalStehtAlsFehlt(): void
    {
        $dokument = $this->gelesenOhneOriginal((string) hash_file('sha256', $this->quelle()));
        $this->offene = [$dokument];

        $this->dienst(new \RuntimeException('404 Not Found'))->leseOffene(10);

        self::assertFalse($dokument->hatOriginal());
        self::assertSame(GeschaeftDokument::ORIGINAL_FEHLT, $dokument->getOriginalHash());
        self::assertSame([], $this->dateien);
        self::assertFalse($dokument->jsonSerialize()['hatOriginal']);
    }

    public function testOhneAblageWirdDasDokumentTrotzdemFuerDieSucheGelesen(): void
    {
        $this->ablegenScheitert = true;
        $dokument = $this->gelesenOhneOriginal(str_repeat('0', 64));
        $this->offene = [$dokument];

        $gelesen = $this->dienst()->leseOffene(10);

        self::assertSame(1, $gelesen, 'ohne Ablage bleibt das Dokument ungelesen');
        self::assertStringContainsString('Renditeobjekte', (string) $dokument->getVolltext());
        self::assertSame(GeschaeftDokument::ORIGINAL_FEHLT, $dokument->getOriginalHash());
        self::assertSame('', (string) $dokument->getFehler());
    }

    public function testEinVerlorenesOriginalStehtWiederOffen(): void
    {
        $dokument = $this->gelesenOhneOriginal((string) hash_file('sha256', $this->quelle()));
        $dokument->setOriginalHash(str_repeat('b', 64));

        self::assertNull($this->dienst()->original($dokument), 'ein fehlendes Original ergibt null');
        self::assertSame('', $dokument->getOriginalHash());
        self::assertSame([$dokument], $this->geschrieben, 'das Dokument steht nicht wieder offen');
    }

    public function testEinDokumentMitNullAusDerDatenbankHatKeinOriginal(): void
    {
        $dokument = new GeschaeftDokument();
        $dokument->setOriginalHash(null);
        self::assertFalse($dokument->hatOriginal());
        self::assertFalse($dokument->jsonSerialize()['hatOriginal']);
    }
}
