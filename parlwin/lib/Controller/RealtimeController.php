<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Controller;

use OCA\ParliamentWinterthur\AppInfo\Application;
use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use OCP\IUserSession;

/** Prüft beim WebSocket-Verbindungsaufbau dieselbe App-Freigabe wie Nextcloud. */
class RealtimeController extends Controller {
    public function __construct(
        IRequest $request,
        private readonly IAppManager $appManager,
        private readonly IUserSession $userSession,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function auth(): DataResponse {
        $user = $this->userSession->getUser();
        if ($user === null) {
            return $this->antwort(Http::STATUS_UNAUTHORIZED, 'Anmeldung erforderlich');
        }
        if (!$this->appManager->isEnabledForUser(Application::APP_ID, $user)) {
            return $this->antwort(Http::STATUS_FORBIDDEN, 'Die App ist für diesen Benutzer nicht freigegeben');
        }
        return $this->antwort(Http::STATUS_OK, 'OK', ['id' => $user->getUID()]);
    }

    private function antwort(int $status, string $meldung, array $daten = []): DataResponse {
        return new DataResponse(['ocs' => [
            'meta' => ['status' => $status === Http::STATUS_OK ? 'ok' : 'failure', 'statuscode' => $status, 'message' => $meldung],
            'data' => $daten,
        ]], $status);
    }
}
