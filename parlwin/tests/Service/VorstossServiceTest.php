<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Db\GeschaeftAktion;
use OCA\ParliamentWinterthur\Db\GeschaeftAktionMapper;
use OCA\ParliamentWinterthur\Db\NotizRevisionMapper;
use OCA\ParliamentWinterthur\Db\Vorstoss;
use OCA\ParliamentWinterthur\Db\VorstossMapper;
use OCA\ParliamentWinterthur\Service\GeschaeftService;
use OCA\ParliamentWinterthur\Service\NotizService;
use OCA\ParliamentWinterthur\Service\VorstossService;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

class VorstossServiceTest extends TestCase
{
    private function verlaufDienst(array &$bestand): VorstossService {
        $sicherung = [];
        $db = $this->createStub(\OCP\IDBConnection::class);
        $db->method('beginTransaction')->willReturnCallback(static function () use (&$bestand, &$sicherung): void { $sicherung = unserialize(serialize($bestand)); });
        $db->method('rollBack')->willReturnCallback(static function () use (&$bestand, &$sicherung): void { $bestand = $sicherung; });
        $mapper = new class($db, $bestand) extends VorstossMapper {
            private array $bestand;
            public function __construct(\OCP\IDBConnection $db, array &$bestand) { parent::__construct($db); $this->bestand =& $bestand; }
            public function find(int $id): Vorstoss { return clone $this->bestand['vorstoss']; }
            public function update($entity) {
                if ($this->bestand['writeFehler'] ?? false) throw new \RuntimeException('Vorstoss konnte nicht gespeichert werden');
                $this->bestand['vorstoss'] = clone $entity;
                return $entity;
            }
        };
        $aktionen = $this->createStub(GeschaeftAktionMapper::class);
        $aktionen->method('insert')->willReturnCallback(static function (GeschaeftAktion $aktion) use (&$bestand): GeschaeftAktion {
            $aktion->setId(count($bestand['aktionen']) + 1);
            $bestand['aktionen'][] = $aktion;
            if ($bestand['aktionsFehler'] ?? false) throw new \RuntimeException('Verlauf konnte nicht gespeichert werden');
            return $aktion;
        });
        $aktionen->method('findNotizenFuerObjekte')->willReturnCallback(static function (string $typ, array $ids, string $kategorie = 'notiz') use (&$bestand): array {
            return array_values(array_filter($bestand['aktionen'], static fn (GeschaeftAktion $a): bool =>
                $a->getObjektTyp() === $typ && in_array((int) $a->getGeschaeftId(), $ids, true) && $a->getAktionTyp() === $kategorie));
        });
        $geschaefte = $this->createStub(GeschaeftService::class);
        $geschaefte->method('eins')->willReturnCallback(static function () use (&$bestand): \OCA\ParliamentWinterthur\Db\Geschaeft {
            $g = new \OCA\ParliamentWinterthur\Db\Geschaeft();
            $g->setPrioritaet($bestand['geschaeftPrioritaet'] ?? '');
            return $g;
        });
        $geschaefte->method('aktualisiereInterneFelder')->willReturnCallback(static function (int $id, array $felder) use (&$bestand): \OCA\ParliamentWinterthur\Db\Geschaeft {
            if ($bestand['geschaeftWriteFehler'] ?? false) throw new \RuntimeException('Geschäft konnte nicht gespeichert werden');
            $bestand['geschaeftPrioritaet'] = $felder['prioritaet'];
            $g = new \OCA\ParliamentWinterthur\Db\Geschaeft();
            $g->setPrioritaet($felder['prioritaet']);
            return $g;
        });
        $user = $this->createStub(IUser::class);
        $user->method('getUID')->willReturn('verlaufnutzer');
        $user->method('getDisplayName')->willReturn('Verlaufnutzer');
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $geschaeftMapper = $this->createStub(\OCA\ParliamentWinterthur\Db\GeschaeftMapper::class);
        $geschaeftMapper->method('find')->willReturn(new \OCA\ParliamentWinterthur\Db\Geschaeft());
        $revisionen = $this->createStub(NotizRevisionMapper::class);
        $fraktionsarbeit = new \OCA\ParliamentWinterthur\Service\FraktionsarbeitService(
            $geschaeftMapper, $aktionen, $this->createStub(\OCA\ParliamentWinterthur\Db\GeschaeftZustaendigkeitMapper::class),
            $this->createStub(\OCA\ParliamentWinterthur\Db\FraktionsrolleMapper::class), $this->createStub(\OCA\ParliamentWinterthur\Db\MitgliedMapper::class),
            $this->createStub(\OCA\ParliamentWinterthur\Db\KommissionMapper::class), $this->createStub(\OCA\ParliamentWinterthur\Db\GeschaeftEreignisMapper::class),
            $this->createStub(\OCP\IConfig::class), $session, $this->createStub(\OCP\IGroupManager::class), $revisionen,
        );
        return new VorstossService($mapper, $geschaefte, new NotizService($aktionen, $revisionen, $session), $fraktionsarbeit);
    }

    private function verlaufBestand(): array {
        $v = new Vorstoss();
        $v->setId(7);
        $v->setTitel('Alter Titel');
        $v->setHerkunft('eigene');
        $v->setStatus('neu');
        return ['vorstoss' => $v, 'aktionen' => []];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('vorstossFelder')]
    public function testJedeVorstossFeldAenderungStehtMitAutorUndWertenImVerlauf(string $feld, mixed $wert, string $bezeichnung, string $angezeigt): void {
        $bestand = $this->verlaufBestand();
        $alterWert = $bestand['vorstoss']->jsonSerialize()[$feld];
        $alterText = is_array($alterWert) ? implode(', ', array_column($alterWert, 'name')) : (string) $alterWert;
        $dienst = $this->verlaufDienst($bestand);
        $dienst->aktualisiere(7, [$feld => $wert]);
        self::assertCount(1, $bestand['aktionen']);
        $aktion = $bestand['aktionen'][0];
        self::assertSame('vorstoss', $aktion->getObjektTyp());
        self::assertSame('', $aktion->getObjektSchluessel());
        self::assertSame(7, $aktion->getGeschaeftId());
        self::assertSame('aenderung', $aktion->getAktionTyp());
        self::assertSame('angaben_geaendert', $aktion->getAktionCode());
        self::assertSame('Angaben geändert', $aktion->getTitel());
        self::assertSame($bezeichnung . ': «' . ($alterText === '' ? '—' : $alterText) . '» → «' . $angezeigt . '»', $aktion->getText());
        self::assertSame('verlaufnutzer', $aktion->getAutorUid());
        self::assertSame('Verlaufnutzer', $aktion->getAutorName());
        self::assertNotEmpty($aktion->getErstelltAm());
        $dienst->aktualisiere(7, [$feld => $wert]);
        self::assertCount(1, $bestand['aktionen'], 'Unveränderte normalisierte Werte erzeugen keine weitere Spur');
        $daten = $dienst->mitNotizen([$bestand['vorstoss']]);
        self::assertSame('aenderung', $daten[0]['aktionen'][0]['aktionTyp']);
    }

    public static function vorstossFelder(): array {
        return [
            ['titel', '  Neuer Titel  ', 'Titel', 'Neuer Titel'], ['art', 'Motion', 'Art', 'Motion'],
            ['herkunft', 'fremde', 'Herkunft', 'fremde'], ['status', 'bereit', 'Status', 'bereit'],
            ['prioritaet', 'hoch', 'Priorität', 'hoch'], ['beschluss', 'unterstuetzen', 'Beschluss', 'unterstuetzen'],
            ['zustaendigkeit', [['key' => 'zust', 'name' => 'Zuständiger']], 'Zuständigkeit', 'Zuständiger'],
            ['herkunftFraktion', 'Testfraktion', 'Herkunft (fremde Fraktion)', 'Testfraktion'],
            ['ansprechpartner', [['key' => 'kontakt', 'name' => 'Kontakt']], 'Ansprechpartner', 'Kontakt'],
            ['inhalt', '<p>Neuer Inhalt</p>', 'Inhalt', '<p>Neuer Inhalt</p>'], ['dokument', 'Rede.pdf', 'Dokument', 'Rede.pdf'],
        ];
    }

    public function testFehlgeschlagenerVorstossWriteSchreibtKeineErfolgsspur(): void {
        $bestand = $this->verlaufBestand();
        $bestand['writeFehler'] = true;
        try { $this->verlaufDienst($bestand)->aktualisiere(7, ['titel' => 'Neu']); self::fail('Schreibfehler verschluckt'); }
        catch (\RuntimeException $e) { self::assertSame('Vorstoss konnte nicht gespeichert werden', $e->getMessage()); }
        self::assertSame('Alter Titel', $bestand['vorstoss']->getTitel());
        self::assertSame([], $bestand['aktionen']);
    }

    public function testUnveraenderteNormalisierteVorstossFelderErzeugenKeinenWeiterenEintrag(): void {
        $bestand = $this->verlaufBestand();
        $this->verlaufDienst($bestand)->aktualisiere(7, ['titel' => '  Alter Titel  ', 'herkunft' => 'ungueltig', 'status' => 'ungueltig']);
        self::assertSame('Alter Titel', $bestand['vorstoss']->getTitel());
        self::assertSame([], $bestand['aktionen']);
    }

    public function testLoeschenEinesVorstossesBleibtAlsAenderungNachvollziehbar(): void {
        $bestand = $this->verlaufBestand();
        $dienst = $this->verlaufDienst($bestand);
        $dienst->loesche(7);
        self::assertTrue($bestand['vorstoss']->getGeloescht());
        self::assertCount(1, $bestand['aktionen']);
        self::assertSame('vorstoss', $bestand['aktionen'][0]->getObjektTyp());
        self::assertSame('Gelöscht: «nein» → «ja»', $bestand['aktionen'][0]->getText());
        $dienst->loesche(7);
        self::assertCount(1, $bestand['aktionen']);
    }

    public function testGescheiterteVerknuepfungsHistorieRolltAuchDieGeschaeftsPrioritaetZurueck(): void {
        $bestand = $this->verlaufBestand();
        $bestand['vorstoss']->setPrioritaet('hoch');
        $bestand['geschaeftPrioritaet'] = 'tief';
        $bestand['aktionsFehler'] = true;
        try { $this->verlaufDienst($bestand)->verknuepfen(7, 42); self::fail('Verlaufsfehler verschluckt'); }
        catch (\RuntimeException $e) { self::assertSame('Verlauf konnte nicht gespeichert werden', $e->getMessage()); }
        self::assertSame(0, $bestand['vorstoss']->getGeschaeftId());
        self::assertSame('neu', $bestand['vorstoss']->getStatus());
        self::assertSame('tief', $bestand['geschaeftPrioritaet']);
        self::assertSame([], $bestand['aktionen']);
    }

    public function testGescheiterteVorstossHistorieRolltDieFeldAenderungZurueck(): void {
        $bestand = $this->verlaufBestand();
        $bestand['aktionsFehler'] = true;
        try { $this->verlaufDienst($bestand)->aktualisiere(7, ['titel' => 'Neu']); self::fail('Verlaufsfehler verschluckt'); }
        catch (\RuntimeException $e) { self::assertSame('Verlauf konnte nicht gespeichert werden', $e->getMessage()); }
        self::assertSame('Alter Titel', $bestand['vorstoss']->getTitel());
        self::assertSame([], $bestand['aktionen']);
    }

    public function testVerknuepfungProtokolliertStatusGeschaeftUndTatsaechlichGeaendertePrioritaet(): void {
        $bestand = $this->verlaufBestand();
        $bestand['vorstoss']->setPrioritaet('hoch');
        $bestand['geschaeftPrioritaet'] = 'tief';
        $dienst = $this->verlaufDienst($bestand);
        $dienst->verknuepfen(7, 42);
        self::assertCount(2, $bestand['aktionen']);
        $vorstossAktion = array_values(array_filter($bestand['aktionen'], static fn ($a) => $a->getObjektTyp() === 'vorstoss'))[0];
        $geschaeftAktion = array_values(array_filter($bestand['aktionen'], static fn ($a) => $a->getObjektTyp() === 'geschaeft'))[0];
        self::assertStringContainsString('Status: «neu» → «erledigt»', $vorstossAktion->getText());
        self::assertStringContainsString('Geschäft: «0» → «42»', $vorstossAktion->getText());
        self::assertSame(42, $geschaeftAktion->getGeschaeftId());
        self::assertSame('Priorität: «tief» → «hoch»', $geschaeftAktion->getText());
        $dienst->verknuepfen(7, 42);
        self::assertCount(2, $bestand['aktionen']);
    }

    public function testGescheiterteGeschaeftsPrioritaetErhaeltVerknuepfungOhneFalschePrioritaetsSpur(): void {
        $bestand = $this->verlaufBestand();
        $bestand['vorstoss']->setPrioritaet('hoch');
        $bestand['geschaeftPrioritaet'] = 'tief';
        $bestand['geschaeftWriteFehler'] = true;
        $this->verlaufDienst($bestand)->verknuepfen(7, 42);
        self::assertSame(42, $bestand['vorstoss']->getGeschaeftId());
        self::assertSame('tief', $bestand['geschaeftPrioritaet']);
        self::assertCount(1, $bestand['aktionen']);
        self::assertSame('vorstoss', $bestand['aktionen'][0]->getObjektTyp());
    }

    public function testVorstossVerlaufErhaeltNotizenUndTrenntObjektarten(): void {
        $bestand = $this->verlaufBestand();
        foreach ([['vorstoss', 7, 'notiz'], ['geschaeft', 7, 'aenderung'], ['vorstoss', 8, 'aenderung']] as [$typ, $id, $kategorie]) {
            $a = new GeschaeftAktion();
            $a->setId(count($bestand['aktionen']) + 1);
            $a->setObjektTyp($typ);
            $a->setGeschaeftId($id);
            $a->setAktionTyp($kategorie);
            $a->setText('Bestehende Notiz');
            $bestand['aktionen'][] = $a;
        }
        $dienst = $this->verlaufDienst($bestand);
        $dienst->aktualisiere(7, ['titel' => 'Neu']);
        $daten = $dienst->mitNotizen([$bestand['vorstoss']]);
        self::assertCount(2, $daten[0]['aktionen']);
        self::assertEqualsCanonicalizing(['notiz', 'aenderung'], array_column($daten[0]['aktionen'], 'aktionTyp'));
    }

    private function service(
        VorstossMapper $mapper,
        ?GeschaeftService $geschaeftService = null,
        ?NotizService $notizService = null,
    ): VorstossService {
        $mapper->method('transaktion')->willReturnCallback(static fn (callable $aktion) => $aktion());
        return new VorstossService(
            $mapper,
            $geschaeftService ?? $this->createStub(GeschaeftService::class),
            $notizService ?? $this->createStub(NotizService::class),
            $this->createStub(\OCA\ParliamentWinterthur\Service\FraktionsarbeitService::class),
        );
    }

    public function testErstelleUebernimmtFelderUndSetztZeit(): void
    {
        $mapper = $this->createStub(VorstossMapper::class);
        $mapper->method('insert')->willReturnArgument(0);

        $vorstoss = $this->service($mapper)->erstelle([
            'titel' => '  Mein Vorstoss  ',
            'herkunft' => 'fremde',
            'status' => 'bereit',
            'zustaendigkeit' => [['key' => 'mueller', 'name' => 'Anna Müller']],
            'herkunftFraktion' => 'MPW',
            'ansprechpartner' => [['key' => 'meier', 'name' => 'Bob Meier']],
        ]);

        $this->assertSame('Mein Vorstoss', $vorstoss->getTitel());
        $this->assertSame('fremde', $vorstoss->getHerkunft());
        $this->assertSame('bereit', $vorstoss->getStatus());
        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $vorstoss->getErstelltAm());

        // Zuständigkeit ist jetzt eine Liste; die neuen Felder für fremde Vorstösse
        // erscheinen in der API-Ausgabe.
        $json = $vorstoss->jsonSerialize();
        $this->assertSame([['key' => 'mueller', 'name' => 'Anna Müller']], $json['zustaendigkeit']);
        $this->assertSame('MPW', $json['herkunftFraktion']);
        $this->assertSame([['key' => 'meier', 'name' => 'Bob Meier']], $json['ansprechpartner']);
    }

    /**
     * Regression: Der QBMapper schreibt beim INSERT nur die «dirty» Felder.
     * Beim minimalen Anlegen (nur Titel, neuer Erstellen-Dialog) blieben alle
     * übrigen Spalten weg — NOT-NULL-Spalten ohne DB-Default brachen den
     * INSERT (HTTP 500, im e2e-API-Smoke gefangen; die gemockten Tests sahen
     * es nicht). erstelle() muss deshalb IMMER alle Felder explizit setzen.
     */
    public function testErstelleMitNurTitelSetztAlleSpaltenDirty(): void
    {
        $mapper = $this->createStub(VorstossMapper::class);
        $mapper->method('insert')->willReturnArgument(0);

        $vorstoss = $this->service($mapper)->erstelle(['titel' => 'Nur Titel']);

        $dirty = array_keys($vorstoss->getUpdatedFields());
        foreach ([
            'titel', 'art', 'herkunft', 'status', 'prioritaet', 'beschluss',
            'zustaendigkeit', 'herkunftFraktion', 'ansprechpartner', 'inhalt',
            'dokument', 'notizen', 'geschaeftId', 'geloescht',
            'erstelltAm', 'aktualisiertAm',
        ] as $feld) {
            $this->assertContains($feld, $dirty, "Feld {$feld} fehlt im INSERT");
        }
        $this->assertSame('Nur Titel', $vorstoss->getTitel());
        $this->assertSame('eigene', $vorstoss->getHerkunft());
        $this->assertSame('neu', $vorstoss->getStatus());
        $this->assertSame('[]', $vorstoss->getNotizen());
    }

    public function testErstelleNormalisiertUngueltigeWerte(): void
    {
        $mapper = $this->createStub(VorstossMapper::class);
        $mapper->method('insert')->willReturnArgument(0);

        $vorstoss = $this->service($mapper)->erstelle([
            'titel' => 'X',
            'herkunft' => 'quatsch',
            'status' => 'unsinn',
        ]);

        $this->assertSame('eigene', $vorstoss->getHerkunft());
        $this->assertSame('neu', $vorstoss->getStatus());
    }

    public function testLoescheSetztGeloeschtUndAktualisiert(): void
    {
        $vorstoss = new Vorstoss();
        $vorstoss->setId(1);

        $mapper = $this->createMock(VorstossMapper::class);
        $mapper->method('find')->willReturn($vorstoss);
        $mapper->expects($this->once())
            ->method('update')
            ->with($this->callback(static fn (Vorstoss $v): bool => $v->getGeloescht() === true))
            ->willReturnArgument(0);

        $this->service($mapper)->loesche(1);
    }

    /**
     * Notizen laufen über den GETEILTEN NotizService (kein eigener Vorstoss-Code):
     * notizHinzufuegen delegiert mit objektTyp «vorstoss» und liefert die
     * erzeugte Notiz-Aktion zurück — dieselbe Struktur wie beim Geschäft.
     */
    public function testNotizHinzufuegenDelegiertAnGeteiltenNotizService(): void
    {
        $vorstoss = new Vorstoss();
        $vorstoss->setId(7);
        $mapper = $this->createStub(VorstossMapper::class);
        $mapper->method('find')->willReturn($vorstoss);

        $aktionMapper = $this->createStub(GeschaeftAktionMapper::class);
        $aktionMapper->method('insert')->willReturnCallback(static function (GeschaeftAktion $a): GeschaeftAktion {
            $a->setId(55);
            return $a;
        });
        $user = $this->createStub(IUser::class);
        $user->method('getUID')->willReturn('amueller');
        $user->method('getDisplayName')->willReturn('Anna Müller');
        $userSession = $this->createStub(IUserSession::class);
        $userSession->method('getUser')->willReturn($user);
        $notizService = new NotizService($aktionMapper, $this->createStub(NotizRevisionMapper::class), $userSession);

        $result = $this->service($mapper, null, $notizService)->notizHinzufuegen(7, 'Meine Notiz');

        $this->assertSame('notiz', $result['aktionTyp']);
        $this->assertSame('Meine Notiz', $result['text']);
        $this->assertSame('Anna Müller', $result['autorName']);
        $this->assertSame(55, $result['id']);
    }

    public function testVerknuepfenSetztGeschaeftSchliesstAbUndUebernimmtPrio(): void
    {
        $vorstoss = new Vorstoss();
        $vorstoss->setPrioritaet('hoch');
        $mapper = $this->createStub(VorstossMapper::class);
        $mapper->method('find')->willReturn($vorstoss);
        $mapper->method('update')->willReturnArgument(0);

        $geschaeftService = $this->createMock(GeschaeftService::class);
        $geschaeftService->expects($this->once())
            ->method('aktualisiereInterneFelder')
            ->with(42, ['prioritaet' => 'hoch']);

        $result = $this->service($mapper, $geschaeftService)->verknuepfen(1, 42);
        $this->assertSame(42, $result->getGeschaeftId());
        $this->assertSame('erledigt', $result->getStatus());
    }
}
