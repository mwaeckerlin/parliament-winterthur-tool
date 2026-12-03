<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Controller;

use OCA\ParliamentWinterthur\AppInfo\Application;
use OCA\ParliamentWinterthur\Service\DateiTextService;
use OCA\ParliamentWinterthur\Service\SitzungSucheService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;

/**
 * Die Vorstösse, deren Dateien in «Fraktion/40_Vorstösse» den Begriff im
 * Namen oder im Text tragen. Die Dateien eines Vorstosses beginnen mit
 * «V<Nummer>-».
 */
class VorstossSucheController extends Controller
{
    public function __construct(
        IRequest $request,
        private readonly DateiTextService $dateien,
        private readonly IUserSession $userSession,
        private readonly IRootFolder $rootFolder,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    #[NoAdminRequired]
    public function dokumentsuche(): DataResponse
    {
        $ids = [];
        $begriff = trim((string) $this->request->getParam('begriff', ''));
        $laenge = mb_strlen($begriff);
        if ($laenge < SitzungSucheService::BEGRIFF_MINDESTENS || $laenge > SitzungSucheService::BEGRIFF_HOECHSTENS) {
            return new DataResponse([]);
        }
        $benutzer = $this->userSession->getUser();
        $benutzerOrdner = $benutzer === null ? null : $this->rootFolder->getUserFolder($benutzer->getUID());
        $pfade = $this->dateien->nurLesbare($this->dateien->pfadeMitBegriff($begriff, '40_Vorstösse'), $benutzerOrdner);
        foreach ($pfade as $pfad) {
            if (preg_match('#/V(\d+)-[^/]*$#', $pfad, $treffer) === 1) {
                $ids[(int) $treffer[1]] = true;
            }
        }
        return new DataResponse(array_keys($ids));
    }
}
