<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Controller;

use OCA\ParliamentWinterthur\AppInfo\Application;
use OCA\ParliamentWinterthur\Service\SitzungSucheService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\DataResponse;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUserSession;

/**
 * Filter und Suche der Ansicht «Sitzungen» über alle Sitzungen.
 */
class SitzungSucheController extends Controller
{
    /** Nummern, durch Kommas getrennt; die Anzahl begrenzt IDS_HOECHSTENS (ein Muster mit {0,4999} übersteigt die Grösse, die PCRE übersetzt). */
    private const IDS_MUSTER = '/^\d{1,10}(?:,\d{1,10})*$/';
    private const IDS_HOECHSTENS = 5000;

    public function __construct(
        IRequest $request,
        private readonly SitzungSucheService $service,
        private readonly IUserSession $userSession,
        private readonly IRootFolder $rootFolder,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    /** Die Traktanden aller Sitzungen in knapper Form. */
    #[NoAdminRequired]
    public function traktanden(): DataResponse
    {
        return new DataResponse($this->service->traktanden());
    }

    /**
     * Die Sitzungen, Traktanden und Geschäfte, die der Server für den Begriff
     * findet. `sitzungen` grenzt auf die Sitzungen ein, die die Ansicht zeigt.
     */
    #[NoAdminRequired]
    public function suche(): DataResponse
    {
        $begriff = trim((string) $this->request->getParam('begriff', ''));
        if (mb_strlen($begriff) > SitzungSucheService::BEGRIFF_HOECHSTENS) {
            return new DataResponse(['fehler' => '«begriff» darf höchstens ' . SitzungSucheService::BEGRIFF_HOECHSTENS . ' Zeichen haben'], Http::STATUS_BAD_REQUEST);
        }
        $roh = $this->request->getParam('sitzungen', null);
        $nurSitzungen = null;
        if ($roh !== null) {
            $roh = trim((string) $roh);
            $ids = $roh === '' ? [] : explode(',', $roh);
            if ($roh !== '' && (!preg_match(self::IDS_MUSTER, $roh) || \count($ids) > self::IDS_HOECHSTENS)) {
                return new DataResponse(['fehler' => '«sitzungen» erwartet höchstens ' . self::IDS_HOECHSTENS . ' Nummern, durch Kommas getrennt'], Http::STATUS_BAD_REQUEST);
            }
            $nurSitzungen = array_map('intval', $ids);
        }
        $benutzer = $this->userSession->getUser();
        $ordner = $benutzer === null ? null : $this->rootFolder->getUserFolder($benutzer->getUID());
        return new DataResponse($this->service->suche($begriff, $ordner, $nurSitzungen));
    }
}
