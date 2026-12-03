<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Db\FraktionsrolleMapper;
use OCA\ParliamentWinterthur\Db\Geschaeft;
use OCA\ParliamentWinterthur\Db\GeschaeftAktion;
use OCA\ParliamentWinterthur\Db\GeschaeftAktionMapper;
use OCA\ParliamentWinterthur\Db\GeschaeftEreignisMapper;
use OCA\ParliamentWinterthur\Db\GeschaeftMapper;
use OCA\ParliamentWinterthur\Db\GeschaeftZustaendigkeit;
use OCA\ParliamentWinterthur\Db\GeschaeftZustaendigkeitMapper;
use OCA\ParliamentWinterthur\Db\KommissionMapper;
use OCA\ParliamentWinterthur\Db\Mitglied;
use OCA\ParliamentWinterthur\Db\MitgliedMapper;
use OCA\ParliamentWinterthur\Db\NotizRevisionMapper;
use OCA\ParliamentWinterthur\Service\FraktionsarbeitService;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

/**
 * Ein Votum schreibt nur die für das Geschäft zuständige Person (F6, F26):
 * das aktive Votum und das nachträglich hinzugefügte, historische.
 */
class VotumSchreibrechtTest extends TestCase
{
    /** @var list<GeschaeftAktion> */
    private array $eingefuegt = [];

    /**
     * @param string $zustaendigExternId Mitglied, das für das Geschäft zuständig ist
     */
    private function service(string $zustaendigExternId): FraktionsarbeitService
    {
        $this->eingefuegt = [];
        $geschaeftMapper = $this->createStub(GeschaeftMapper::class);
        $geschaeftMapper->method('find')->willReturn(new Geschaeft());

        $aktionMapper = $this->createStub(GeschaeftAktionMapper::class);
        $aktionMapper->method('insert')->willReturnCallback(function (GeschaeftAktion $a): GeschaeftAktion {
            $this->eingefuegt[] = $a;
            return $a;
        });
        $aktionMapper->method('findAktuellesVotum')->willReturn(null);

        $zustaendig = new GeschaeftZustaendigkeit();
        $zustaendig->setMitgliedExternId($zustaendigExternId);
        $zustaendigkeitMapper = $this->createStub(GeschaeftZustaendigkeitMapper::class);
        $zustaendigkeitMapper->method('findAktiveByGeschaeft')->willReturn([$zustaendig]);

        // Der angemeldete Benutzer «anna» ist das Mitglied mit der externen ID «m1».
        $mitglied = new Mitglied();
        $mitglied->setExternId('m1');
        $mitgliedMapper = $this->createStub(MitgliedMapper::class);
        $mitgliedMapper->method('findByNextcloudUid')->willReturn($mitglied);

        $user = $this->createStub(IUser::class);
        $user->method('getUID')->willReturn('anna');
        $userSession = $this->createStub(IUserSession::class);
        $userSession->method('getUser')->willReturn($user);

        return new FraktionsarbeitService(
            $geschaeftMapper,
            $aktionMapper,
            $zustaendigkeitMapper,
            $this->createStub(FraktionsrolleMapper::class),
            $mitgliedMapper,
            $this->createStub(KommissionMapper::class),
            $this->createStub(GeschaeftEreignisMapper::class),
            $this->createStub(IConfig::class),
            $userSession,
            $this->createStub(IGroupManager::class),
            $this->createStub(NotizRevisionMapper::class),
        );
    }

    public function testEinHistorischesVotumSchreibtDieZustaendigePerson(): void
    {
        $antwort = $this->service('m1')->votumHinzufuegen(7, 'Wortlaut');
        self::assertCount(1, $this->eingefuegt);
        self::assertSame('votum', $this->eingefuegt[0]->getAktionTyp());
        self::assertSame('Wortlaut', $antwort['text']);
    }

    public function testEinHistorischesVotumSchreibtNichtWerNichtZustaendigIst(): void
    {
        $service = $this->service('m2');
        try {
            $service->votumHinzufuegen(7, 'Fremder Wortlaut');
            self::fail('Eine nicht zuständige Person darf kein Votum hinzufügen');
        } catch (\RuntimeException $e) {
            self::assertStringContainsString('zuständige Person', $e->getMessage());
        }
        self::assertSame([], $this->eingefuegt, 'es entsteht kein Eintrag');
    }

    public function testDasAktiveVotumSchreibtDieZustaendigePerson(): void
    {
        $antwort = $this->service('m1')->votumAktualisieren(7, 'Neuer Wortlaut');
        self::assertCount(1, $this->eingefuegt);
        self::assertSame('Neuer Wortlaut', $antwort['text']);
    }

    public function testDasVotumArchivierenDarfNurDieZustaendigePerson(): void
    {
        $service = $this->service('m2');
        try {
            $service->votumArchivieren(7);
            self::fail('Eine nicht zuständige Person darf kein Votum archivieren');
        } catch (\RuntimeException $e) {
            self::assertStringContainsString('zuständige Person', $e->getMessage());
        }
        self::assertSame([], $this->eingefuegt);
        // Die zuständige Person erreicht die Prüfung; ohne aktives Votum ist nichts zu archivieren.
        self::assertNull($this->service('m1')->votumArchivieren(7));
    }

    public function testDasAktiveVotumBleibtFuerNichtZustaendigeGesperrt(): void
    {
        $service = $this->service('m2');
        $this->expectException(\RuntimeException::class);
        try {
            $service->votumAktualisieren(7, 'Fremder Wortlaut');
        } finally {
            self::assertSame([], $this->eingefuegt);
        }
    }
}
