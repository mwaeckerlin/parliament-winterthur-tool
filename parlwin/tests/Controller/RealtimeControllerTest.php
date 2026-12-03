<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Controller;

use OCA\ParliamentWinterthur\Controller\RealtimeController;
use OCP\App\IAppManager;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

class RealtimeControllerTest extends TestCase {
    public function testAppFreigabeErlaubtAngemeldetenBenutzer(): void {
        $user = $this->createStub(IUser::class);
        $user->method('getUID')->willReturn('fraktion');
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $apps = $this->createMock(IAppManager::class);
        $apps->expects(self::once())->method('isEnabledForUser')->with('parlwin', $user)->willReturn(true);
        $antwort = (new RealtimeController($this->createStub(IRequest::class), $apps, $session))->auth();
        self::assertSame(200, $antwort->getStatus());
        self::assertSame('ok', $antwort->getData()['ocs']['meta']['status']);
        self::assertSame('fraktion', $antwort->getData()['ocs']['data']['id']);
    }

    public function testAppFreigabeVerweigertAusgeschlossenenBenutzer(): void {
        $user = $this->createStub(IUser::class);
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $apps = $this->createMock(IAppManager::class);
        $apps->expects(self::once())->method('isEnabledForUser')->with('parlwin', $user)->willReturn(false);
        $antwort = (new RealtimeController($this->createStub(IRequest::class), $apps, $session))->auth();
        self::assertSame(403, $antwort->getStatus());
        self::assertSame('failure', $antwort->getData()['ocs']['meta']['status']);
        self::assertSame([], $antwort->getData()['ocs']['data']);
    }

    public function testAnonymerBenutzerErhaeltKeineFreigabe(): void {
        $session = $this->createStub(IUserSession::class);
        $session->method('getUser')->willReturn(null);
        $apps = $this->createMock(IAppManager::class);
        $apps->expects(self::never())->method('isEnabledForUser');
        $antwort = (new RealtimeController($this->createStub(IRequest::class), $apps, $session))->auth();
        self::assertSame(401, $antwort->getStatus());
        self::assertSame('failure', $antwort->getData()['ocs']['meta']['status']);
    }
}
