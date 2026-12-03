<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Controller;

use OCA\ParliamentWinterthur\AppInfo\Application;
use OCA\ParliamentWinterthur\Command\SyncCommand;
use OCA\ParliamentWinterthur\Db\FraktionMapper;
use OCA\ParliamentWinterthur\Db\Mitglied;
use OCA\ParliamentWinterthur\Service\EinstellungsQuelle;
use OCA\ParliamentWinterthur\Service\FraktionsarbeitService;
use OCA\ParliamentWinterthur\Service\FraktionsraumService;
use OCA\ParliamentWinterthur\Service\MitgliedService;
use OCA\ParliamentWinterthur\Service\RealtimePublisherService;
use OCA\ParliamentWinterthur\Service\SyncLockService;
use OCA\ParliamentWinterthur\Service\SyncProcessService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Http\Attribute\AuthorizedAdminSetting;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserManager;
use OCP\IUserSession;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\NullOutput;

/**
 * REST-Controller für Einstellungen und manuelle Synchronisation.
 */
class SettingsController extends Controller
{
    private const SYNC_PROGRESS_KEY = 'sync_progress';
    private const SYNC_CANCEL_REQUESTED_KEY = SyncCommand::SYNC_CANCEL_REQUESTED_KEY;
    private const SYNC_WORKER_PID_KEY = SyncCommand::SYNC_WORKER_PID_KEY;
    private const SYNC_STALE_SECONDS = 900;
    private const SYNC_QUEUE_GRACE_SECONDS = 10;
    private const SYNC_CANCEL_GRACE_MS = 900;
    private const SYNC_CANCEL_TERM_WAIT_MS = 250;
    private const SYNC_CANCEL_KILL_WAIT_MS = 450;
    private const SYNC_CANCEL_STEP_MS = 50;
    private string $letzterCreateUserFehler = '';
    private const SYNC_SECTION_META = [
        'mitglieder' => ['label' => 'Mitglieder', 'db' => 'pw_mitglieder'],
        'fraktionen' => ['label' => 'Fraktionen', 'db' => 'pw_fraktionen'],
        'kommissionen' => ['label' => 'Kommissionen', 'db' => 'pw_kommissionen'],
        'geschaefte' => ['label' => 'Geschäfte', 'db' => 'pw_geschaefte (+ pw_geschaeft_ereignisse)'],
        'sitzungen' => ['label' => 'Sitzungen', 'db' => 'pw_sitzungen (+ pw_traktanden)'],
        'stadtratsbeschluesse' => ['label' => 'Stadtratsbeschlüsse', 'db' => 'pw_stadtratsbeschluesse'],
    ];

    /** Erlaubte Einstellungsschlüssel und ihre Standardwerte */
    private const EINSTELLUNGEN = [
        'fraktion' => '',
        'nextcloud_gruppe' => '',
        'absender_email' => '',
        'absender_name' => 'Parlament Winterthur Tool',
        // Tage, die das Protokoll Ereignisse aufbewahrt; leer heisst unbefristet.
        'protokoll_aufbewahrung_tage' => '',
    ];

    public function __construct(
        IRequest $request,
        private readonly IConfig $config,
        private readonly MitgliedService $mitgliedService,
        private readonly FraktionsarbeitService $fraktionsarbeitService,
        private readonly RealtimePublisherService $realtimePublisher,
        private readonly SyncLockService $syncLockService,
        private readonly SyncProcessService $syncProcessService,
        private readonly FraktionMapper $fraktionMapper,
        private readonly IGroupManager $groupManager,
        private readonly IUserManager $userManager,
        private readonly FraktionsraumService $fraktionsraumService,
        private readonly SyncCommand $syncCommand,
        private readonly \OCA\ParliamentWinterthur\Service\EreignisService $ereignisse,
        private readonly ?IUserSession $userSession = null,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    /**
     * Gibt alle Einstellungen zurück.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function get(): DataResponse
    {
        $daten = [];
        foreach (self::EINSTELLUNGEN as $schluessel => $standard) {
            $daten[$schluessel] = $this->config->getAppValue(Application::APP_ID, $schluessel, $standard);
        }
        $daten['letzte_synchronisation'] = $this->config->getAppValue(Application::APP_ID, 'letzte_synchronisation', '');
        $daten['einstellungen_gesperrt'] = EinstellungsQuelle::dialogAus();
        $daten['protokoll_aufbewahrung_tage_wirksam'] = $this->ereignisse->aufbewahrungTage();
        $daten['fraktionssitzung'] = $this->fraktionsarbeitService->fraktionssitzungKontext();
        $daten['optionen'] = [
            'fraktionen' => $this->fraktionsOptionen(),
        ];
        return new DataResponse($daten);
    }

    /**
     * Speichert Einstellungen.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function set(): DataResponse
    {
        if (EinstellungsQuelle::dialogAus()) {
            return new DataResponse([
                'fehler' => 'Die Einstellungen sind abgeschaltet (' . EinstellungsQuelle::AUS_VARIABLE . '); es gelten nur die Umgebungsvariablen.',
            ], Http::STATUS_FORBIDDEN);
        }
        $fraktionsOptionen = $this->fraktionsOptionen();
        $sentinel = new \stdClass();
        $zuSpeichern = [];
        foreach (self::EINSTELLUNGEN as $schluessel => $standard) {
            $raw = $this->request->getParam($schluessel, $sentinel);
            if ($raw === $sentinel) {
                continue;
            }
            $wert = trim((string) $raw);
            if ($schluessel === 'fraktion' && $wert !== '' && !$this->istGueltigeFraktion($wert, $fraktionsOptionen)) {
                return new DataResponse([
                    'fehler' => 'Bitte eine vorhandene Fraktion aus der Liste wählen.',
                ], Http::STATUS_BAD_REQUEST);
            }
            if ($schluessel === 'protokoll_aufbewahrung_tage' && $wert !== '' && EinstellungsQuelle::positiveZahl($wert) === null) {
                return new DataResponse([
                    'fehler' => 'Die Aufbewahrung des Protokolls braucht eine ganze Zahl von Tagen ab 1; leer heisst unbefristet.',
                ], Http::STATUS_BAD_REQUEST);
            }
            $zuSpeichern[$schluessel] = $wert;
        }
        foreach ($zuSpeichern as $schluessel => $wert) {
            $this->config->setAppValue(Application::APP_ID, $schluessel, (string) $wert);
        }

        $this->realtimePublisher->publish('settings.updated');
        // Fraktions-Infrastruktur sicherstellen wenn Konfiguration komplett.
        try { $this->fraktionsraumService->sicherstellen(); } catch (\Throwable) { /* non-fatal */ }
        return $this->get();
    }

    /**
     * Liefert Mitglieder der gewählten Fraktion inkl. Mapping auf lokale User.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function fraktionMitglieder(): DataResponse
    {
        $fraktion = trim((string) $this->request->getParam(
            'fraktion',
            $this->config->getAppValue(Application::APP_ID, 'fraktion', '')
        ));

        if ($fraktion === '') {
            return new DataResponse([
                'fraktion' => '',
                'mitglieder' => [],
                'summary' => [
                    'anzahl' => 0,
                    'mitLokalemUser' => 0,
                ],
            ]);
        }

        return new DataResponse($this->baueFraktionsMitgliederPayload($fraktion));
    }

    /**
     * Speichert die Zuordnung der Benutzernamen zu den Fraktionsmitgliedern.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function saveFraktionMitgliederMapping(): DataResponse
    {
        $fraktion = trim((string) $this->request->getParam('fraktion', ''));
        if ($fraktion === '') {
            return new DataResponse(['fehler' => 'Fraktion ist erforderlich.'], Http::STATUS_BAD_REQUEST);
        }

        $mappings = $this->leseMappingsAusRequest();
        $aktualisiert = 0;
        $warnungen = [];

        foreach ($mappings as $mapping) {
            $mitgliedId = (int) $mapping['mitgliedId'];
            $rohUsername = (string) $mapping['username'];
            try {
                $mitglied = $this->mitgliedService->eins($mitgliedId);
            } catch (DoesNotExistException) {
                $warnungen[] = sprintf('Mitglied mit ID %d wurde nicht gefunden.', $mitgliedId);
                continue;
            }

            if (!$this->gehoertMitgliedZuFraktion($mitglied, $fraktion)) {
                continue;
            }

            $username = $this->normalisiereUsername($rohUsername, $mitglied);
            $this->mitgliedService->setzeNextcloudUid($mitgliedId, $username);
            $aktualisiert++;
        }

        $payload = $this->baueFraktionsMitgliederPayload($fraktion);
        $payload['aktualisiert'] = $aktualisiert;
        $payload['warnungen'] = $warnungen;
        return new DataResponse($payload);
    }

    /**
     * Legt ausgewählte Fraktionsmitglieder als Nextcloud-Benutzer an (falls nötig)
     * und weist sie der gewählten Nextcloud-Gruppe zu.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function provisionFraktionMitglieder(): DataResponse
    {
        $fraktion = trim((string) $this->request->getParam('fraktion', ''));
        $gruppeName = trim((string) $this->request->getParam(
            'nextcloud_gruppe',
            $this->config->getAppValue(Application::APP_ID, 'nextcloud_gruppe', '')
        ));

        if ($fraktion === '') {
            return new DataResponse(['fehler' => 'Fraktion ist erforderlich.'], Http::STATUS_BAD_REQUEST);
        }
        if ($gruppeName === '') {
            return new DataResponse(['fehler' => 'Nextcloud-Gruppe ist erforderlich.'], Http::STATUS_BAD_REQUEST);
        }

        $auswahlIds = $this->leseAuswahlIdsAusRequest();
        $orphanUids = $this->leseOrphanUidsAusRequest();
        if ($auswahlIds === [] && $orphanUids === []) {
            return new DataResponse(['fehler' => 'Bitte mindestens einen Eintrag auswählen.'], Http::STATUS_BAD_REQUEST);
        }

        $mappingsById = [];
        foreach ($this->leseMappingsAusRequest() as $mapping) {
            $mappingsById[(int) $mapping['mitgliedId']] = (string) $mapping['username'];
        }

        $gruppe = $this->ladeOderErzeugeGruppe($gruppeName);
        if ($gruppe === null) {
            return new DataResponse(['fehler' => 'Nextcloud-Gruppe konnte nicht geladen werden.'], Http::STATUS_INTERNAL_SERVER_ERROR);
        }

        $statistik = [
            'ausgewaehlt' => count($auswahlIds),
            'angelegt' => 0,
            'abgeglichen' => 0,
            'deaktiviert' => 0,
            'zurGruppeHinzugefuegt' => 0,
            'warnungen' => [],
        ];

        foreach ($auswahlIds as $mitgliedId) {
            try {
                $mitglied = $this->mitgliedService->eins($mitgliedId);
            } catch (DoesNotExistException) {
                $statistik['warnungen'][] = sprintf('Mitglied mit ID %d wurde nicht gefunden.', $mitgliedId);
                continue;
            }

            if (!$this->gehoertMitgliedZuFraktion($mitglied, $fraktion)) {
                $statistik['warnungen'][] = sprintf(
                    'Mitglied "%s" (ID %d) gehört nicht zur Fraktion "%s" und wurde übersprungen.',
                    trim((string) $mitglied->getName()) !== '' ? $mitglied->getName() : '?',
                    $mitgliedId,
                    $fraktion
                );
                continue;
            }

            $manuelleZuweisung = trim((string) ($mappingsById[$mitgliedId] ?? ''));
            $vorschlag = $manuelleZuweisung !== ''
                ? $this->normalisiereUsername($manuelleZuweisung, $mitglied)
                : $this->vorschlagUsernameFuerMitglied($mitglied);

            $match = $this->findeLokalenUserFuerMitglied($mitglied, $vorschlag);
            $user = $match['user'];

            if ($user instanceof IUser) {
                // Fall 2: existiert lokal → abgleichen ohne Mail
                $this->mitgliedService->setzeNextcloudUid($mitgliedId, $user->getUID());
                $this->setzeUserProfilfelder($user, $mitglied);
                if (method_exists($user, 'setEnabled') && !$user->isEnabled()) {
                    try {
                        $user->setEnabled(true);
                    } catch (\Throwable $e) {
                        $statistik['warnungen'][] = sprintf(
                            'User "%s" konnte nicht aktiviert werden: %s',
                            $user->getUID(),
                            $e->getMessage()
                        );
                    }
                }
                if ($this->fuegeUserZuGruppeHinzu($gruppe, $user)) {
                    $statistik['zurGruppeHinzugefuegt']++;
                }
                $statistik['abgeglichen']++;
                continue;
            }

            // Fall 1: User existiert nirgends → neu anlegen + Willkommensmail
            $this->mitgliedService->setzeNextcloudUid($mitgliedId, $vorschlag);
            $this->letzterCreateUserFehler = '';
            $user = $this->erstelleNextcloudUser($vorschlag, $mitglied);
            if ($user === null) {
                $statistik['warnungen'][] = sprintf(
                    'User "%s" konnte nicht angelegt werden%s.',
                    $vorschlag,
                    $this->letzterCreateUserFehler !== ''
                    ? ': ' . $this->letzterCreateUserFehler
                    : ''
                );
                continue;
            }
            $statistik['angelegt']++;
            if ($this->fuegeUserZuGruppeHinzu($gruppe, $user)) {
                $statistik['zurGruppeHinzugefuegt']++;
            }
        }

        // Fall 3: verwaiste lokale Benutzer → aus Gruppe entfernen + deaktivieren, keine Mail
        foreach ($orphanUids as $uid) {
            $user = $this->userManager->get($uid);
            if (!$user instanceof IUser) {
                $statistik['warnungen'][] = sprintf('Verwaister User "%s" wurde nicht gefunden.', $uid);
                continue;
            }
            if ($this->entferneUserAusGruppe($gruppe, $user)) {
                // entfernt
            }
            if (method_exists($user, 'setEnabled')) {
                try {
                    $user->setEnabled(false);
                    $statistik['deaktiviert']++;
                } catch (\Throwable $e) {
                    $statistik['warnungen'][] = sprintf(
                        'User "%s" konnte nicht deaktiviert werden: %s',
                        $uid,
                        $e->getMessage()
                    );
                }
            }
        }

        $payload = $this->baueFraktionsMitgliederPayload($fraktion);
        $payload['provision'] = $statistik;

        $this->realtimePublisher->publish('settings.members.provisioned', [
            'fraktion' => $fraktion,
            'gruppe' => $gruppeName,
            'anzahl' => $statistik['ausgewaehlt'],
        ]);

        return new DataResponse($payload);
    }

    /**
     * Löst eine manuelle Synchronisation aus.
     * Nur für Administratoren.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function run(): DataResponse
    {
        $vorbereitung = SyncLockService::mitZustand($this->syncLockService, fn () => $this->runGeschuetzt());
        if ($vorbereitung instanceof DataResponse) return $vorbereitung;
        $status = $vorbereitung;
        try {
            if (!$this->starteSyncImHintergrund((string) $status['laufId'])) {
                throw new \RuntimeException('Konnte Sync-Worker nicht starten');
            }
            return new DataResponse([
                'erfolg' => true,
                'asynchron' => true,
                'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
            ], Http::STATUS_ACCEPTED);
        } catch (\Throwable $e) {
            return SyncLockService::mitZustand($this->syncLockService, function () use ($status, $e): DataResponse {
                $stand = $this->ereignisse->syncStand();
                $lauf = $stand['lauf'] ?? [];
                if (($lauf['id'] ?? $status['laufId']) !== $status['laufId']) {
                    return new DataResponse(['fehler' => 'Synchronisation fehlgeschlagen: ' . $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
                }
                $aktuell = $stand['fortschritt'] ?? [];
                $ende = $stand['ereignis'] ?? null;
                if ($ende instanceof \OCA\ParliamentWinterthur\Db\Ereignis
                    && $ende->getLaufId() === $status['laufId']
                    && in_array($ende->getLaufPhase(), ['abgeschlossen', 'abgebrochen', 'fehler'], true)) {
                    $this->uebernehmeProtokolliertesLaufende($aktuell !== [] ? $aktuell : $status, $ende);
                    return new DataResponse(['fehler' => 'Synchronisation fehlgeschlagen: ' . $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
                }
                if (($aktuell['laufId'] ?? '') === $status['laufId'] && ($aktuell['running'] ?? true) === false
                    && in_array($aktuell['phase'] ?? '', ['abgeschlossen', 'abgebrochen', 'fehler'], true)) {
                    return new DataResponse(['fehler' => 'Synchronisation fehlgeschlagen: ' . $e->getMessage()], Http::STATUS_INTERNAL_SERVER_ERROR);
                }
                $status['running'] = false;
                $status['finishedAt'] = (new \DateTimeImmutable())->format(DATE_ATOM);
                $status['updatedAt'] = $status['finishedAt'];
                $status['error'] = 'Synchronisation fehlgeschlagen: ' . $e->getMessage();
                $status['elapsed'] = '00:00:00';
                $status['phase'] = 'fehler';
                $status['phaseLabel'] = 'Fehler';
                $status['current'] = [
                    'scope' => 'fehler',
                    'label' => 'Fehler',
                    'db' => '-',
                    'processed' => 0,
                    'total' => 0,
                    'cursor' => '',
                ];
                $status['eta'] = '--:--:--';
                $this->setSyncProgress($status);

                return new DataResponse(
                    ['fehler' => 'Synchronisation fehlgeschlagen: ' . $e->getMessage()],
                    Http::STATUS_INTERNAL_SERVER_ERROR
                );
            });
        }
    }

    private function runGeschuetzt(): DataResponse|array
    {
        $vorherigerStatus = $this->getSyncProgress();
        $warStaleAbbruch = false;

        if ($this->syncLockService->isLocked() || $this->istWorkerProzessLebendig()) {
            return new DataResponse([
                'erfolg' => true,
                'asynchron' => true,
                'bereits_laufend' => true,
                'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
            ], Http::STATUS_ACCEPTED);
        }

        if (($vorherigerStatus['running'] ?? false) === true) {
            $phase = (string) ($vorherigerStatus['phase'] ?? '');
            $syncAktiv = $this->syncLockService->isLocked() || $this->istWorkerProzessLebendig();
            if (!$syncAktiv) {
                if ($phase === 'queued' && $this->istQueueStartFrisch($vorherigerStatus)) {
                    return new DataResponse([
                        'erfolg' => true,
                        'asynchron' => true,
                        'bereits_laufend' => true,
                        'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
                    ], Http::STATUS_ACCEPTED);
                }
                $vorherigerStatus = $this->markiereSyncAlsAbgebrochen($vorherigerStatus, 'Synchronisationsprozess nicht mehr aktiv');
                $warStaleAbbruch = true;
            } elseif (!$this->istSyncStatusVeraltet($vorherigerStatus)) {
                return new DataResponse([
                    'erfolg' => true,
                    'asynchron' => true,
                    'bereits_laufend' => true,
                    'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
                ], Http::STATUS_ACCEPTED);
            } else {
                $vorherigerStatus = $this->markiereSyncAlsAbgebrochen($vorherigerStatus, 'Vorheriger Lauf ohne Heartbeat beendet');
                $warStaleAbbruch = true;
            }
        }

        $resumeCursors = [];
        $phase = (string) ($vorherigerStatus['phase'] ?? '');
        if ($warStaleAbbruch || $phase === 'fehler' || $phase === 'abgebrochen') {
            $resumeCursors = $this->ermittleResumeCursors($vorherigerStatus);
        }
        $hatResume = false;
        foreach ($resumeCursors as $cursor) {
            if ($cursor !== '') {
                $hatResume = true;
                break;
            }
        }

        $jetztIso = (new \DateTimeImmutable())->format(DATE_ATOM);
        $laufId = bin2hex(random_bytes(16));
        $this->config->setAppValue(Application::APP_ID, 'sync_lauf', json_encode([
            'id' => $laufId, 'source' => 'admin-ui', 'ausgeloestVon' => (string) $this->userSession?->getUser()?->getUID(),
        ], JSON_THROW_ON_ERROR));
        $this->setCancelRequested(false);
        $status = [
            'running' => true,
            'phase' => 'queued',
            'laufId' => $laufId,
            'phaseLabel' => $hatResume ? 'Synchronisation wird fortgesetzt' : 'Synchronisation gestartet',
            'startedAt' => $jetztIso,
            'finishedAt' => null,
            'updatedAt' => $jetztIso,
            'elapsed' => '00:00:00',
            'eta' => '--:--:--',
            'error' => null,
            'source' => 'admin-ui',
            'current' => [
                'scope' => 'queued',
                'label' => 'Wartet auf Worker',
                'db' => '-',
                'processed' => 0,
                'total' => 0,
                'cursor' => '',
            ],
            'sections' => $this->initialisiereSections($resumeCursors),
        ];
        $this->setSyncProgress($status);

        return $status;
    }

    /**
     * Fordert den Abbruch einer laufenden Synchronisation an.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function cancelSync(): DataResponse
    {
        $vorbereitung = SyncLockService::mitZustand($this->syncLockService, fn () => $this->bereiteAbbruchVor());
        if ($vorbereitung instanceof DataResponse) return $vorbereitung;
        [$status, $lauf, $workerPid] = $vorbereitung;
        $stopResult = $this->syncProcessService->ensureStopped(
            $workerPid,
            fn(): bool => $this->syncLockService->isLocked() && ($workerPid === null || $this->getCurrentWorkerPid() === $workerPid),
            self::SYNC_CANCEL_GRACE_MS,
            self::SYNC_CANCEL_TERM_WAIT_MS,
            self::SYNC_CANCEL_KILL_WAIT_MS,
            self::SYNC_CANCEL_STEP_MS,
        );

        return SyncLockService::mitZustand($this->syncLockService,
            fn () => $this->beendeAbbruch($status, $lauf, $workerPid, $stopResult));
    }

    private function bereiteAbbruchVor(): DataResponse|array
    {
        $stand = $this->ereignisse->syncStand();
        $status = ($stand['fortschritt'] ?? []) ?: $this->getSyncProgress();
        $lauf = $stand['lauf'] ?? [];
        if (($stand['ereignis'] ?? null) instanceof \OCA\ParliamentWinterthur\Db\Ereignis) {
            // Die neue Prozessnummer kann schon stehen, bevor der neue Worker
            // seine Laufkennung geschrieben hat. Der vorige Abschluss beendet ihn nicht.
            if (isset($lauf['pid']) && $this->getCurrentWorkerPid() !== null && $this->syncLockService->isLocked()
                && (int) $lauf['pid'] !== (int) $this->getCurrentWorkerPid()) {
                $this->setCancelRequested(true);
                return new DataResponse(['erfolg' => true, 'abbruch_angefragt' => true, 'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s')]);
            }
            if (!$this->istWorkerProzessLebendig()) {
                $this->setCancelRequested(false);
                $this->setCurrentWorkerPid(null);
            }
            $this->uebernehmeProtokolliertesLaufende($status, $stand['ereignis']);
            return $this->antwortLaufBeendet($stand['ereignis']);
        }
        // Ob eine Synchronisation läuft, sagen die Sperre und der Worker, nicht der
        // Fortschritt: Er ist eine Notiz, die ein hart beendeter Lauf stehen lässt.
        // Ein solcher Eintrag hielt sich selbst am Leben — der Abbruch räumte nur
        // Signal und Prozessnummer auf, der Fortschritt behauptete weiter «läuft»,
        // und die Oberfläche zeigte für immer eine laufende Synchronisation.
        $laeuft = $this->syncLockService->isLocked() || $this->istWorkerProzessLebendig();

        if (!$laeuft) {
            $this->setCancelRequested(false);
            $this->setCurrentWorkerPid(null);
            if (($status['running'] ?? false) === true) {
                $wartend = ($status['phase'] ?? '') === 'queued';
                $status = $this->markiereSyncAlsAbgebrochen(
                    $status,
                    'Die Synchronisation ist beendet; ihr Fortschritt war stehengeblieben'
                );
                $id = (string) ($lauf['id'] ?? $status['laufId'] ?? '');
                if ($wartend && $id !== '') {
                    $quelle = (string) ($lauf['source'] ?? 'admin-ui');
                    $this->ereignisse->protokolliere('sync', '', false,
                        ($quelle === 'background-job' ? 'Automatische Synchronisation ' : 'Synchronisation ') . 'abgebrochen',
                        'Synchronisation wurde vor dem Prozessstart abgebrochen', (string) ($lauf['ausgeloestVon'] ?? ''), $id, 'abgebrochen');
                    $this->realtimePublisher->publish('sync.cancelled', [
                        'quelle' => 'admin-ui', 'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
                        'forced' => false, 'signalled' => false, 'geschaeftIds' => [],
                    ]);
                }
            }
            return new DataResponse([
                'erfolg' => true,
                'bereits_beendet' => true,
                'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
            ]);
        }

        $status['running'] = true;
        $status['phase'] = 'abbruch_angefragt';
        $status['phaseLabel'] = 'Abbruch angefragt';
        $status['updatedAt'] = (new \DateTimeImmutable())->format(DATE_ATOM);
        $status['error'] = null;
        if (!isset($status['current']) || !is_array($status['current'])) {
            $status['current'] = [
                'scope' => 'running',
                'label' => 'Synchronisation läuft',
                'db' => '-',
                'processed' => 0,
                'total' => 0,
                'cursor' => '',
            ];
        }
        $this->setSyncProgress($status);
        $this->setCancelRequested(true);
        $this->realtimePublisher->publish('sync.cancel.requested', [
            'quelle' => 'admin-ui',
            'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
        ]);

        $workerPid = $this->getCurrentWorkerPid();
        if (isset($lauf['pid']) && $workerPid !== null && (int) $lauf['pid'] !== $workerPid) {
            return new DataResponse(['erfolg' => true, 'abbruch_angefragt' => true, 'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s')]);
        }
        return [$status, $lauf, $workerPid];
    }

    private function beendeAbbruch(array $status, array $lauf, ?int $workerPid, array $stopResult): DataResponse
    {
        $jetzt = $this->ereignisse->syncStand();
        $gleicherLauf = ($lauf['id'] ?? '') === ($jetzt['lauf']['id'] ?? '');
        if (!$gleicherLauf) {
            return $this->antwortLaufBeendet(null, $stopResult);
        }
        if (($jetzt['fortschritt'] ?? []) !== []) $status = $jetzt['fortschritt'];
        if (($jetzt['ereignis'] ?? null) instanceof \OCA\ParliamentWinterthur\Db\Ereignis) {
            if (($stopResult['signalled'] ?? false) || !$this->istWorkerProzessLebendig()) {
                $this->setCancelRequested(false);
                $this->setCurrentWorkerPid(null);
            }
            $this->uebernehmeProtokolliertesLaufende($status, $jetzt['ereignis']);
            return $this->antwortLaufBeendet($jetzt['ereignis'], $stopResult);
        }
        if (($status['running'] ?? true) === false && in_array($status['phase'] ?? '', ['abgeschlossen', 'fehler'], true)) {
            return $this->antwortLaufBeendet(null, $stopResult);
        }

        if (($stopResult['stopped'] ?? false) === true) {
            // Das Signal und die Prozessnummer bleiben stehen, solange der Worker
            // lebt: Zwischen dem Start seines Prozesses und dem Greifen seiner
            // Sperre vergehen ein bis zwei Sekunden, und in diesem Fenster meldet
            // der Stopp «beendet», weil keine Sperre gehalten wird. Wer hier
            // aufräumt, nimmt dem startenden Lauf sein Abbruch-Signal weg, und die
            // Synchronisation läuft zu Ende, während die Oberfläche «abgebrochen»
            // meldet. Der Lauf räumt beides selbst auf, wenn er endet. Wurde er
            // dagegen hart beendet (signalled), räumt hier auf, wer ihn beendet
            // hat: Nach einem KILL läuft sein eigenes Aufräumen nicht mehr, und
            // eine stehengebliebene Prozessnummer meldet für immer «läuft».
            if ((bool) ($stopResult['signalled'] ?? false) || !$this->istWorkerProzessLebendig()) {
                $this->setCancelRequested(false);
                $this->setCurrentWorkerPid(null);
            } else {
                return new DataResponse([
                    'erfolg' => true,
                    'abbruch_angefragt' => true,
                    'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
                ]);
            }
            $status = $this->markiereSyncAlsAbgebrochen(
                $status,
                (($stopResult['forced'] ?? false) === true)
                ? 'Synchronisation wurde manuell abgebrochen (hart beendet)'
                : 'Synchronisation wurde manuell abgebrochen'
            );
            $id = (string) ($lauf['id'] ?? $status['laufId'] ?? '');
            if ($id === '') $id = hash('sha256', (string) ($status['startedAt'] ?? '') . ':' . (string) ($status['pid'] ?? ''));
            $quelle = (string) ($lauf['source'] ?? $status['source'] ?? 'admin-ui');
            $eintrag = $this->ereignisse->protokolliere('sync', '', false,
                ($quelle === 'background-job' ? 'Automatische Synchronisation ' : 'Synchronisation ') . 'abgebrochen',
                (string) $status['error'], (string) ($lauf['ausgeloestVon'] ?? $this->userSession?->getUser()?->getUID() ?? ''), $id, 'abgebrochen');
            $this->uebernehmeProtokolliertesLaufende($status, $eintrag);
            if ($eintrag->getLaufPhase() !== null && $eintrag->getLaufPhase() !== 'abgebrochen') {
                return $this->antwortLaufBeendet($eintrag, $stopResult);
            }
            $this->realtimePublisher->publish('sync.cancelled', [
                'quelle' => 'admin-ui',
                'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
                'forced' => (bool) ($stopResult['forced'] ?? false),
                'signalled' => (bool) ($stopResult['signalled'] ?? false),
                // Ein Lauf, der sich selbst beendet, nennt seine Geschäfte im eigenen `sync.cancelled`; nach einem Signal kennt sie niemand.
                'geschaeftIds' => ($stopResult['signalled'] ?? false) ? null : [],
            ]);

            return new DataResponse([
                'erfolg' => true,
                'abgebrochen' => true,
                'forced' => (bool) ($stopResult['forced'] ?? false),
                'signalled' => (bool) ($stopResult['signalled'] ?? false),
                'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
            ]);
        }

        return new DataResponse([
            'erfolg' => true,
            'abbruch_angefragt' => true,
            'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s'),
        ], Http::STATUS_ACCEPTED);
    }

    /**
     * Liefert den aktuellen Fortschritt des manuellen Synchronisationslaufs.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function syncStatus(): DataResponse
    {
        return SyncLockService::mitZustand($this->syncLockService, fn () => $this->syncStatusGeschuetzt());
    }

    private function syncStatusGeschuetzt(): DataResponse
    {
        $status = $this->getSyncProgress();
        $lockAktiv = $this->syncLockService->isLocked();
        $workerLebt = $this->istWorkerProzessLebendig();
        $syncAktiv = $lockAktiv || $workerLebt;

        $workerPid = $this->getCurrentWorkerPid();
        $gleicherLauf = isset($status['pid'])
            && ($workerPid === null || (int) $status['pid'] === $workerPid);
        if (($status['running'] ?? false) !== true && $syncAktiv && !$gleicherLauf) {
            $status['running'] = true;
            $status['phase'] = 'running';
            $status['phaseLabel'] = 'Synchronisation läuft';
            $status['source'] = (string) ($status['source'] ?? 'unbekannt');
            $status['current'] = [
                'scope' => 'running',
                'label' => 'Synchronisation läuft',
                'db' => '-',
                'processed' => 0,
                'total' => 0,
                'cursor' => '',
            ];
            $status['updatedAt'] = (new \DateTimeImmutable())->format(DATE_ATOM);
        }
        if (($status['running'] ?? false) === true) {
            $phase = (string) ($status['phase'] ?? '');
            if (!$syncAktiv) {
                if (
                    $phase === 'queued'
                    && $this->istQueueStartFrisch($status)
                ) {
                    // Worker kann kurz nach Start noch nicht sichtbar sein.
                } else {
                    $status = $this->markiereSyncAlsAbgebrochen(
                        $status,
                        $phase === 'abbruch_angefragt'
                        ? 'Synchronisation wurde manuell abgebrochen'
                        : 'Synchronisationsprozess nicht mehr aktiv'
                    );
                    $this->setCancelRequested(false);
                    $this->setCurrentWorkerPid(null);
                }
            } elseif ($this->istSyncStatusVeraltet($status)) {
                $status = $this->markiereSyncAlsAbgebrochen($status, 'Kein Heartbeat innerhalb des zulässigen Zeitfensters');
                $this->setCancelRequested(false);
                $this->setCurrentWorkerPid(null);
            }
            $startedAt = \DateTimeImmutable::createFromFormat(DATE_ATOM, (string) ($status['startedAt'] ?? ''));
            if ($startedAt instanceof \DateTimeImmutable) {
                $status['elapsed'] = $this->formatiereDauer(max(0, time() - $startedAt->getTimestamp()));
            }
        }
        return new DataResponse($status);
    }

    /**
     * Aktiviert/deaktiviert den Fraktionssitzungsmodus.
     *
     * Zugriff: Fraktionspräsidium (inkl. aktiver Stellvertretung).
     */
    #[NoAdminRequired]
    public function setFraktionssitzung(): DataResponse
    {
        $aktiv = (bool) $this->request->getParam('aktiv', false);

        try {
            $this->fraktionsarbeitService->setzeFraktionssitzungModus($aktiv);
            $kontext = $this->fraktionsarbeitService->fraktionssitzungKontext();
            $this->realtimePublisher->publish('fraktionssitzung.updated', $kontext);
            return new DataResponse($kontext);
        } catch (\RuntimeException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_FORBIDDEN);
        }
    }

    /**
     * Liefert den aktuellen Fraktionssitzungs-Kontext (lesend).
     */
    #[NoAdminRequired]
    public function getFraktionssitzung(): DataResponse
    {
        return new DataResponse($this->fraktionsarbeitService->fraktionssitzungKontext());
    }

    /**
     * Setzt den Protokollführer im Fraktionssitzungsmodus.
     *
     * Zugriff: Fraktionspräsidium (inkl. aktiver Stellvertretung).
     */
    #[NoAdminRequired]
    public function setProtokollfuehrer(): DataResponse
    {
        $uid = trim((string) $this->request->getParam('uid', ''));
        $name = trim((string) $this->request->getParam('name', ''));
        if ($uid === '') {
            return new DataResponse(['fehler' => 'uid ist erforderlich'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $this->fraktionsarbeitService->setzeProtokollfuehrer($uid, $name);
            $kontext = $this->fraktionsarbeitService->fraktionssitzungKontext();
            $this->realtimePublisher->publish('fraktion.roles.updated', $kontext);
            return new DataResponse($kontext);
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
        } catch (\RuntimeException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_FORBIDDEN);
        }
    }

    /**
     * Setzt den Fraktionspräsidenten.
     *
     * Zugriff: Fraktions-Gruppen-Admin.
     */
    #[NoAdminRequired]
    public function setFraktionspraesident(): DataResponse
    {
        $uid = trim((string) $this->request->getParam('uid', ''));
        $name = trim((string) $this->request->getParam('name', ''));
        if ($uid === '') {
            return new DataResponse(['fehler' => 'uid ist erforderlich'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $this->fraktionsarbeitService->setzeFraktionspraesident($uid, $name);
            $kontext = $this->fraktionsarbeitService->fraktionssitzungKontext();
            $this->realtimePublisher->publish('fraktion.roles.updated', $kontext);
            return new DataResponse($kontext);
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
        } catch (\RuntimeException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_FORBIDDEN);
        }
    }

    /**
     * Ergänzt eine zeitlich befristete Stellvertretung des Fraktionspräsidiums.
     *
     * Zugriff: Fraktionspräsidium (inkl. aktiver Stellvertretung).
     */
    #[NoAdminRequired]
    public function addPraesidiumStellvertretung(): DataResponse
    {
        $uid = trim((string) $this->request->getParam('uid', ''));
        $name = trim((string) $this->request->getParam('name', ''));
        $von = trim((string) $this->request->getParam('gueltig_von', ''));
        $bis = trim((string) $this->request->getParam('gueltig_bis', ''));
        if ($uid === '') {
            return new DataResponse(['fehler' => 'uid ist erforderlich'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $this->fraktionsarbeitService->setzePraesidiumStellvertretung($uid, $name, $von, $bis);
            $kontext = $this->fraktionsarbeitService->fraktionssitzungKontext();
            $this->realtimePublisher->publish('fraktion.roles.updated', $kontext);
            return new DataResponse($kontext);
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
        } catch (\RuntimeException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_FORBIDDEN);
        }
    }

    /**
     * Ergänzt eine zeitlich befristete Stellvertretung für die Protokollführung.
     *
     * Zugriff: Protokollführung oder Fraktionspräsidium.
     */
    #[NoAdminRequired]
    public function addProtokollfuehrerStellvertretung(): DataResponse
    {
        $uid = trim((string) $this->request->getParam('uid', ''));
        $name = trim((string) $this->request->getParam('name', ''));
        $von = trim((string) $this->request->getParam('gueltig_von', ''));
        $bis = trim((string) $this->request->getParam('gueltig_bis', ''));
        if ($uid === '') {
            return new DataResponse(['fehler' => 'uid ist erforderlich'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $this->fraktionsarbeitService->setzeProtokollfuehrerStellvertretung($uid, $name, $von, $bis);
            $kontext = $this->fraktionsarbeitService->fraktionssitzungKontext();
            $this->realtimePublisher->publish('fraktion.roles.updated', $kontext);
            return new DataResponse($kontext);
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
        } catch (\RuntimeException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_FORBIDDEN);
        }
    }

    /**
     * Markiert ein Fraktionsmitglied als Kommissionsmitglied (optional befristet).
     *
     * Zugriff: Fraktionspräsidium.
     */
    #[NoAdminRequired]
    public function addKommissionsmitglied(): DataResponse
    {
        $uid = trim((string) $this->request->getParam('uid', ''));
        $name = trim((string) $this->request->getParam('name', ''));
        $von = trim((string) $this->request->getParam('gueltig_von', ''));
        $bis = trim((string) $this->request->getParam('gueltig_bis', ''));
        if ($uid === '') {
            return new DataResponse(['fehler' => 'uid ist erforderlich'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $this->fraktionsarbeitService->setzeKommissionsmitglied($uid, $name, $von, $bis);
            $kontext = $this->fraktionsarbeitService->fraktionssitzungKontext();
            $this->realtimePublisher->publish('fraktion.roles.updated', $kontext);
            return new DataResponse($kontext);
        } catch (\InvalidArgumentException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
        } catch (\RuntimeException $e) {
            return new DataResponse(['fehler' => $e->getMessage()], Http::STATUS_FORBIDDEN);
        }
    }

    /**
     * @return string[]
     */
    private function fraktionsOptionen(): array
    {
        $optionen = [];
        foreach ($this->fraktionMapper->findAll() as $fraktion) {
            if ($fraktion->getAktiv() !== true) {
                continue;
            }
            $name = trim((string) $fraktion->getName());
            if ($name === '') {
                continue;
            }
            $optionen[] = $name;
        }
        $optionen = array_values(array_unique($optionen));
        natcasesort($optionen);
        return array_values($optionen);
    }

    /**
     * @param string[] $optionen
     */
    private function istGueltigeFraktion(string $fraktion, array $optionen): bool
    {
        foreach ($optionen as $option) {
            if (strcasecmp($option, $fraktion) === 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * @return array{fraktion: string, mitglieder: array<int, array<string, mixed>>, verwaiste: array<int, array<string, mixed>>, summary: array{anzahl: int, mitLokalemUser: int, verwaiste: int}}
     */
    private function baueFraktionsMitgliederPayload(string $fraktion): array
    {
        $gruppeName = trim($this->config->getAppValue(Application::APP_ID, 'nextcloud_gruppe', ''));
        $mitglieder = $this->mitgliedService->aktiveDerFraktion($fraktion);
        $eintraege = [];
        $mitLokalemUser = 0;
        $matchedUids = [];

        foreach ($mitglieder as $mitglied) {
            $eintrag = $this->baueFraktionsMitgliedEintrag($mitglied);
            if (($eintrag['lokalerUserExistiert'] ?? false) === true) {
                $mitLokalemUser++;
                $matchedUids[strtolower((string) $eintrag['lokaleUid'])] = true;
            }
            $eintraege[] = $eintrag;
        }

        $verwaiste = $gruppeName !== ''
            ? $this->findeVerwaisteGruppenmitglieder($gruppeName, $matchedUids)
            : [];

        return [
            'fraktion' => $fraktion,
            'mitglieder' => $eintraege,
            'verwaiste' => $verwaiste,
            'summary' => [
                'anzahl' => count($eintraege),
                'mitLokalemUser' => $mitLokalemUser,
                'verwaiste' => count($verwaiste),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function baueFraktionsMitgliedEintrag(Mitglied $mitglied): array
    {
        $vorschlag = $this->vorschlagUsernameFuerMitglied($mitglied);
        $gespeichert = trim((string) $mitglied->getNextcloudUid());
        $username = $gespeichert !== '' ? $this->normalisiereUsername($gespeichert, $mitglied) : $vorschlag;

        $match = $this->findeLokalenUserFuerMitglied($mitglied, $username);
        $user = $match['user'] ?? null;
        $gruppen = $user instanceof IUser ? $this->gruppenIdsFuerUser($user) : [];

        $effektiverUsername = $user instanceof IUser ? $user->getUID() : $username;

        return [
            'id' => $mitglied->getId(),
            'externId' => $mitglied->getExternId(),
            'vorname' => $mitglied->getVorname(),
            'name' => $mitglied->getName(),
            'displayName' => $mitglied->getVollerName(),
            'email' => $mitglied->getEmail(),
            'username' => $effektiverUsername,
            'vorschlagUsername' => $vorschlag,
            'lokalerUserExistiert' => $user instanceof IUser,
            'lokaleUid' => $user instanceof IUser ? $user->getUID() : '',
            'lokaleMatchStrategie' => $match['strategie'] ?? null,
            'lokaleDisplayName' => $user instanceof IUser ? (string) $user->getDisplayName() : '',
            'lokaleEmail' => $user instanceof IUser ? (string) $user->getEMailAddress() : '',
            'lokalerUserAktiv' => $user instanceof IUser ? $user->isEnabled() : false,
            'lokaleGruppen' => $gruppen,
        ];
    }

    /**
     * Sucht einen passenden lokalen Nextcloud-Benutzer für ein Mitglied via drei Strategien:
     * 1. Gespeicherte/normalisierte UID stimmt überein.
     * 2. E-Mail-Adresse stimmt überein.
     * 3. Anzeigename stimmt überein.
     *
     * @return array{user: IUser|null, strategie: ?string}
     */
    private function findeLokalenUserFuerMitglied(Mitglied $mitglied, string $username): array
    {
        if ($username !== '') {
            $user = $this->userManager->get($username);
            if ($user instanceof IUser) {
                return ['user' => $user, 'strategie' => 'uid'];
            }
        }

        $email = trim((string) $mitglied->getEmail());
        if ($email !== '' && method_exists($this->userManager, 'getByEmail')) {
            try {
                $treffer = $this->userManager->getByEmail($email);
                if (is_array($treffer)) {
                    foreach ($treffer as $user) {
                        if ($user instanceof IUser) {
                            return ['user' => $user, 'strategie' => 'email'];
                        }
                    }
                }
            } catch (\Throwable) {
            }
        }

        $displayName = trim((string) $mitglied->getVollerName());
        if ($displayName !== '' && method_exists($this->userManager, 'searchDisplayName')) {
            try {
                $treffer = $this->userManager->searchDisplayName($displayName);
                if (is_array($treffer)) {
                    $needle = mb_strtolower($displayName, 'UTF-8');
                    foreach ($treffer as $user) {
                        if (!$user instanceof IUser) {
                            continue;
                        }
                        $kandidat = mb_strtolower(trim((string) $user->getDisplayName()), 'UTF-8');
                        if ($kandidat === $needle) {
                            return ['user' => $user, 'strategie' => 'displayName'];
                        }
                    }
                }
            } catch (\Throwable) {
            }
        }

        return ['user' => null, 'strategie' => null];
    }

    /**
     * Lokale User in der konfigurierten Fraktions-Gruppe, denen kein Mitglied
     * der aktuellen Fraktion zugeordnet ist. Solche User sollen beim Abgleich
     * deaktiviert und aus der Gruppe entfernt werden.
     *
     * @param array<string, true> $matchedUidsLower
     * @return array<int, array<string, mixed>>
     */
    private function findeVerwaisteGruppenmitglieder(string $gruppeName, array $matchedUidsLower): array
    {
        $gruppe = $this->groupManager->get($gruppeName);
        if (!is_object($gruppe) || !method_exists($gruppe, 'getUsers')) {
            return [];
        }
        try {
            $users = $gruppe->getUsers();
        } catch (\Throwable) {
            return [];
        }
        if (!is_array($users)) {
            return [];
        }

        $verwaiste = [];
        foreach ($users as $user) {
            if (!$user instanceof IUser) {
                continue;
            }
            $uid = $user->getUID();
            if (isset($matchedUidsLower[strtolower($uid)])) {
                continue;
            }
            $verwaiste[] = [
                'uid' => $uid,
                'displayName' => (string) $user->getDisplayName(),
                'email' => (string) $user->getEMailAddress(),
                'aktiv' => $user->isEnabled(),
                'lokaleGruppen' => $this->gruppenIdsFuerUser($user),
            ];
        }
        return $verwaiste;
    }

    /**
     * @return array<int, array{mitgliedId: int, username: string}>
     */
    private function leseMappingsAusRequest(): array
    {
        $raw = $this->request->getParam('mappings', []);
        if (!is_array($raw)) {
            return [];
        }

        $result = [];
        foreach ($raw as $mapping) {
            if (!is_array($mapping)) {
                continue;
            }
            $mitgliedId = (int) ($mapping['mitgliedId'] ?? $mapping['id'] ?? 0);
            if ($mitgliedId <= 0) {
                continue;
            }
            $result[] = [
                'mitgliedId' => $mitgliedId,
                'username' => trim((string) ($mapping['username'] ?? '')),
            ];
        }
        return $result;
    }

    /**
     * @return int[]
     */
    private function leseAuswahlIdsAusRequest(): array
    {
        $raw = $this->request->getParam('mitglied_ids', []);
        if (!is_array($raw)) {
            return [];
        }
        $result = [];
        foreach ($raw as $id) {
            $parsed = (int) $id;
            if ($parsed > 0) {
                $result[] = $parsed;
            }
        }
        return array_values(array_unique($result));
    }

    /**
     * @return string[]
     */
    private function leseOrphanUidsAusRequest(): array
    {
        $raw = $this->request->getParam('orphan_uids', []);
        if (!is_array($raw)) {
            return [];
        }
        $result = [];
        foreach ($raw as $uid) {
            $clean = trim((string) $uid);
            if ($clean !== '') {
                $result[] = $clean;
            }
        }
        return array_values(array_unique($result));
    }

    private function gehoertMitgliedZuFraktion(Mitglied $mitglied, string $fraktion): bool
    {
        return $this->mitgliedService->gehoertZurFraktion($mitglied, $fraktion);
    }

    private function vorschlagUsernameFuerMitglied(Mitglied $mitglied): string
    {
        $basis = trim($mitglied->getVorname() . '-' . $mitglied->getName());
        if ($basis === '') {
            $basis = trim($mitglied->getExternId());
        }
        if ($basis === '') {
            $basis = 'mitglied-' . (string) $mitglied->getId();
        }
        return $this->normalisiereUsername($basis, $mitglied);
    }

    private function normalisiereUsername(string $username, Mitglied $mitglied): string
    {
        $wert = trim($username);
        if ($wert === '') {
            $wert = trim($mitglied->getVorname() . '-' . $mitglied->getName());
        }
        if ($wert === '') {
            $wert = trim($mitglied->getExternId());
        }
        if ($wert === '') {
            $wert = 'mitglied-' . (string) $mitglied->getId();
        }

        $wert = function_exists('mb_strtolower') ? mb_strtolower($wert, 'UTF-8') : strtolower($wert);
        $umlautMap = [
            'ä' => 'ae',
            'ö' => 'oe',
            'ü' => 'ue',
            'ß' => 'ss',
            'à' => 'a',
            'á' => 'a',
            'â' => 'a',
            'ã' => 'a',
            'å' => 'a',
            'è' => 'e',
            'é' => 'e',
            'ê' => 'e',
            'ë' => 'e',
            'ì' => 'i',
            'í' => 'i',
            'î' => 'i',
            'ï' => 'i',
            'ò' => 'o',
            'ó' => 'o',
            'ô' => 'o',
            'õ' => 'o',
            'ù' => 'u',
            'ú' => 'u',
            'û' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
        ];
        $wert = strtr($wert, $umlautMap);
        $wert = (string) preg_replace('/\s+/u', '-', $wert);
        $wert = (string) preg_replace('/[^a-z0-9._-]+/', '-', $wert);
        $wert = (string) preg_replace('/-+/', '-', $wert);
        $wert = trim($wert, '-._');
        if ($wert === '') {
            $wert = 'mitglied-' . (string) $mitglied->getId();
        }
        return function_exists('mb_substr') ? mb_substr($wert, 0, 64, 'UTF-8') : substr($wert, 0, 64);
    }

    private function ladeOderErzeugeGruppe(string $gruppeName): ?object
    {
        try {
            if (!$this->groupManager->groupExists($gruppeName)) {
                $this->groupManager->createGroup($gruppeName);
            }
            $gruppe = $this->groupManager->get($gruppeName);
            return is_object($gruppe) ? $gruppe : null;
        } catch (\Throwable) {
            return null;
        }
    }

    private function erstelleNextcloudUser(string $username, Mitglied $mitglied): ?IUser
    {
        if (!method_exists($this->userManager, 'createUser')) {
            return null;
        }

        $password = $this->generiereInitialPasswort();
        try {
            /** @var mixed $created */
            $created = $this->userManager->createUser($username, $password);
        } catch (\Throwable $e) {
            $this->letzterCreateUserFehler = $e->getMessage();
            return null;
        }

        if ($created instanceof IUser) {
            $user = $created;
        } else {
            $user = $this->userManager->get($username);
        }

        if (!$user instanceof IUser) {
            return null;
        }

        $this->setzeUserProfilfelder($user, $mitglied);
        $this->sendeWillkommensMail($user);
        return $user;
    }

    /**
     * Sendet die Standard-Nextcloud-Willkommensmail mit einem Passwort-Setz-Link,
     * sodass der neue Benutzer sein eigenes Passwort vergeben kann.
     */
    private function sendeWillkommensMail(IUser $user): void
    {
        $email = trim((string) $user->getEMailAddress());
        if ($email === '') {
            return;
        }
        $helperClass = '\\OCA\\Settings\\Mailer\\NewUserMailHelper';
        if (!class_exists($helperClass)) {
            return;
        }
        try {
            /** @var object $helper */
            $helper = \OCP\Server::get($helperClass);
            $template = $helper->generateTemplate($user, true);
            $helper->sendMail($user, $template);
        } catch (\Throwable $e) {
            $this->letzterCreateUserFehler = 'Willkommensmail konnte nicht gesendet werden: ' . $e->getMessage();
        }
    }

    private function setzeUserProfilfelder(IUser $user, Mitglied $mitglied): void
    {
        $displayName = trim($mitglied->getVollerName());
        if ($displayName !== '' && method_exists($user, 'setDisplayName')) {
            try {
                $user->setDisplayName($displayName);
            } catch (\Throwable) {
            }
        }

        $email = trim($mitglied->getEmail());
        if ($email !== '') {
            if (method_exists($user, 'setEMailAddress')) {
                try {
                    $user->setEMailAddress($email);
                } catch (\Throwable) {
                }
            } elseif (method_exists($user, 'setEmailAddress')) {
                try {
                    $user->setEmailAddress($email);
                } catch (\Throwable) {
                }
            }
        }

        if (method_exists($user, 'setQuota')) {
            try {
                $user->setQuota('default');
            } catch (\Throwable) {
            }
        }

        try {
            $this->config->setUserValue($user->getUID(), 'core', 'lang', 'de');
            $this->config->setUserValue($user->getUID(), 'core', 'locale', 'de_CH');
        } catch (\Throwable) {
        }
    }

    private function generiereInitialPasswort(): string
    {
        try {
            return bin2hex(random_bytes(24));
        } catch (\Throwable) {
            return hash('sha256', (string) microtime(true) . (string) mt_rand());
        }
    }

    private function fuegeUserZuGruppeHinzu(object $gruppe, IUser $user): bool
    {
        if (!method_exists($gruppe, 'addUser')) {
            return false;
        }
        if (method_exists($gruppe, 'inGroup')) {
            try {
                if ($gruppe->inGroup($user)) {
                    return false;
                }
            } catch (\Throwable) {
            }
        }
        try {
            $gruppe->addUser($user);
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    private function entferneUserAusGruppe(object $gruppe, IUser $user): bool
    {
        if (!method_exists($gruppe, 'removeUser')) {
            return false;
        }
        if (method_exists($gruppe, 'inGroup')) {
            try {
                if (!$gruppe->inGroup($user)) {
                    return false;
                }
            } catch (\Throwable) {
            }
        }
        try {
            $gruppe->removeUser($user);
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * @return string[]
     */
    private function gruppenIdsFuerUser(IUser $user): array
    {
        $gruppen = [];
        if (method_exists($this->groupManager, 'getUserGroupIds')) {
            try {
                $raw = $this->groupManager->getUserGroupIds($user);
                if (is_array($raw)) {
                    $gruppen = $raw;
                }
            } catch (\Throwable) {
            }
        } elseif (method_exists($this->groupManager, 'getUserGroups')) {
            try {
                $raw = $this->groupManager->getUserGroups($user);
                if (is_array($raw)) {
                    foreach ($raw as $gruppe) {
                        if (is_object($gruppe) && method_exists($gruppe, 'getGID')) {
                            $gruppen[] = (string) $gruppe->getGID();
                        }
                    }
                }
            } catch (\Throwable) {
            }
        }

        $gruppen = array_values(array_filter(array_map('trim', $gruppen), static fn(string $value): bool => $value !== ''));
        $gruppen = array_values(array_unique($gruppen));
        natcasesort($gruppen);
        return array_values($gruppen);
    }

    private function antwortLaufBeendet(?\OCA\ParliamentWinterthur\Db\Ereignis $eintrag = null, array $stopp = []): DataResponse {
        $daten = ['erfolg' => true, 'bereits_beendet' => true, 'zeitpunkt' => (new \DateTime())->format('Y-m-d H:i:s')];
        if ($eintrag?->getLaufPhase() === 'abgebrochen') $daten['abgebrochen'] = true;
        if ($stopp !== []) {
            $daten['forced'] = (bool) ($stopp['forced'] ?? false);
            $daten['signalled'] = (bool) ($stopp['signalled'] ?? false);
        }
        return new DataResponse($daten);
    }

    private function uebernehmeProtokolliertesLaufende(array $status, \OCA\ParliamentWinterthur\Db\Ereignis $eintrag): void {
        $phase = (string) $eintrag->getLaufPhase();
        if (!in_array($phase, ['abgebrochen', 'abgeschlossen', 'fehler'], true)) return;
        if (($status['phase'] ?? '') === $phase && ($status['running'] ?? true) === false) return;
        $vorher = $status;
        $status['running'] = false;
        $status['phase'] = $phase;
        $status['phaseLabel'] = match ($phase) {
            'abgebrochen' => 'Synchronisation abgebrochen', 'abgeschlossen' => 'Synchronisation abgeschlossen',
            default => 'Synchronisation fehlgeschlagen',
        };
        $status['error'] = $phase === 'abgeschlossen' ? null : (string) $eintrag->getMeldung();
        $status['finishedAt'] = (new \DateTimeImmutable())->setTimestamp((int) $eintrag->getZeitpunkt())->format(DATE_ATOM);
        $status['updatedAt'] = $status['finishedAt'];
        $this->ereignisse->ersetzeSyncFortschritt($vorher, $status);
    }

    /** @return array<string, mixed> */
    private function getSyncProgress(): array
    {
        $frisch = $this->ereignisse->syncStand()['fortschritt'] ?? [];
        $raw = $frisch !== [] ? json_encode($frisch, JSON_THROW_ON_ERROR)
            : trim((string) $this->config->getAppValue(Application::APP_ID, self::SYNC_PROGRESS_KEY, ''));
        if ($raw === '') {
            return [
                'running' => false,
                'phase' => 'idle',
                'phaseLabel' => 'Keine laufende Synchronisation',
                'startedAt' => null,
                'finishedAt' => null,
                'updatedAt' => null,
                'elapsed' => '00:00:00',
                'eta' => '--:--:--',
                'error' => null,
                'source' => null,
                'current' => [
                    'scope' => 'idle',
                    'label' => 'Keine laufende Synchronisation',
                    'db' => '-',
                    'processed' => 0,
                    'total' => 0,
                    'cursor' => '',
                ],
                'sections' => $this->initialisiereSections(),
            ];
        }

        $parsed = json_decode($raw, true);
        if (!is_array($parsed)) {
            return [];
        }
        if (!isset($parsed['sections']) || !is_array($parsed['sections'])) {
            $parsed['sections'] = $this->initialisiereSections();
        } else {
            $parsed['sections'] = $this->normalisiereSections($parsed['sections']);
        }
        return $parsed;
    }

    /**
     * @param array<string, mixed> $status
     */
    private function setSyncProgress(array $status): void
    {
        $json = json_encode($status, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            return;
        }
        $this->config->setAppValue(Application::APP_ID, self::SYNC_PROGRESS_KEY, $json);
    }

    private function starteSyncImHintergrund(string $laufId): bool
    {
        // Die Synchronisation MUSS in einem eigenständigen Prozess laufen: Ein im
        // Arbeitsprozess von FPM weiterlaufender Abgleich (fastcgi_finish_request und
        // Shutdown-Handler) gilt für PHP-FPM als *idle*, obwohl er noch arbeitet. Beim
        // Abräumen überzähliger wartender Arbeitsprozesse (pm=dynamic,
        // pm.max_spare_servers) beendet FPM ihn mitten im Lauf — der Abgleich bricht
        // dann ohne Meldung ab («Synchronisationsprozess nicht mehr aktiv»). Der
        // occ-Prozess wird von init übernommen und ist von der Verwaltung der
        // Arbeitsprozesse in FPM unabhängig; seine Ausgaben gehen über php://fd/{1,2}
        // trotzdem in die Logs von Docker. Dass es nur einen gibt, garantiert der
        // SyncLockService.
        if ($this->starteSyncUeberOccProzess($laufId)) {
            return true;
        }

        error_log(
            '[parlwin] sync-worker: eigenständiger Prozess nicht startbar (proc_open gesperrt?) — '
            . 'Rückfall auf den FPM-Worker; lange Synchronisationen können dort von PHP-FPM abgebrochen werden'
        );

        return $this->starteSyncImFpmWorker($laufId);
    }

    /**
     * Notnagel, falls kein eigener Prozess gestartet werden kann (z.B. proc_open gesperrt).
     * Unzuverlässig für lange Läufe — siehe starteSyncImHintergrund().
     */
    private function starteSyncImFpmWorker(string $laufId): bool
    {
        @ignore_user_abort(true);
        @set_time_limit(0);

        try {
            register_shutdown_function(function () use ($laufId): void {
                if (session_status() === PHP_SESSION_ACTIVE) {
                    @session_write_close();
                }
                if (function_exists('fastcgi_finish_request')) {
                    @fastcgi_finish_request();
                }
                @ignore_user_abort(true);
                @set_time_limit(0);
                $pid = getmypid() ?: 0;
                error_log('[parlwin] sync-worker gestartet (FPM-Worker PID=' . $pid . ', Quelle=admin-ui)');
                try {
                    $this->fuehreSynchronisationAus($laufId);
                    error_log('[parlwin] sync-worker beendet (FPM-Worker PID=' . $pid . ')');
                } catch (\Throwable $e) {
                    error_log('[parlwin] sync-worker Fehler (PID=' . $pid . '): ' . $e->getMessage());
                }
            });
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    private function starteSyncUeberOccProzess(string $laufId): bool
    {
        if (!$this->funktionVerfuegbar('proc_open')) {
            return false;
        }

        $occPfad = $this->ermittleOccPfad();
        if ($occPfad === '') {
            return false;
        }

        $phpBinary = $this->ermittlePhpCliBinary();
        if ($phpBinary === '') {
            return false;
        }

        // Array-Form von proc_open umgeht jede Shell (in diesem Container fehlt /bin/sh).
        // stdout/stderr werden via php://fd/{1,2} an die fd1/fd2 des FPM-Workers gebunden;
        // FPM ist mit `catch_workers_output=yes` konfiguriert, sodass die Sync-Ausgaben in
        // `docker logs` sichtbar werden. Stdin geht nach /dev/null. Sobald proc_open
        // zurückkehrt, lassen wir das Process-Handle bewusst fallen (kein proc_close),
        // damit der Sync-Prozess nach Beenden des FPM-Workers von init (PID 1) adoptiert
        // wird und im Hintergrund weiterläuft.
        $kommando = $this->syncKommando($phpBinary, $occPfad, $laufId);
        $stdoutResource = @fopen('php://fd/1', 'w');
        $stderrResource = @fopen('php://fd/2', 'w');
        $descriptors = [
            0 => ['file', '/dev/null', 'r'],
            1 => is_resource($stdoutResource) ? $stdoutResource : ['file', '/dev/null', 'a'],
            2 => is_resource($stderrResource) ? $stderrResource : ['file', '/dev/null', 'a'],
        ];
        $pipes = [];

        $handle = @proc_open($kommando, $descriptors, $pipes, '/tmp', null);
        if (!is_resource($handle)) {
            if (is_resource($stdoutResource)) {
                @fclose($stdoutResource);
            }
            if (is_resource($stderrResource)) {
                @fclose($stderrResource);
            }
            return false;
        }

        foreach ($pipes as $pipe) {
            if (is_resource($pipe)) {
                @fclose($pipe);
            }
        }
        if (is_resource($stdoutResource)) {
            @fclose($stdoutResource);
        }
        if (is_resource($stderrResource)) {
            @fclose($stderrResource);
        }

        $status = @proc_get_status($handle);
        $pid = is_array($status) ? (int) ($status['pid'] ?? 0) : 0;
        if ($pid > 1) {
            SyncLockService::mitZustand($this->syncLockService, function () use ($pid, $laufId): void {
                $stand = $this->ereignisse->syncStand();
                if (($stand['lauf']['id'] ?? '') === $laufId && ($stand['ereignis'] ?? null) === null
                    && ($stand['fortschritt']['running'] ?? false) === true) {
                    $this->setCurrentWorkerPid($pid);
                }
            });
        }

        // Detach: Handle bewusst nicht via proc_close abwarten.
        unset($handle);

        return $pid > 1;
    }

    /**
     * Der Aufruf von `occ parlwin:sync` für eine Synchronisation aus der
     * Verwaltung, mit der Benutzer-ID für das Protokoll.
     *
     * @return list<string>
     */
    private function syncKommando(string $phpBinary, string $occPfad, string $laufId = ''): array
    {
        $kommando = [
            $phpBinary,
            '-d',
            'max_execution_time=0',
            $occPfad,
            'parlwin:sync',
            '--update-progress',
            '--source=admin-ui',
            '--no-ansi',
            '--no-interaction',
        ];
        if ($laufId !== '') $kommando[] = '--lauf-id=' . $laufId;
        $uid = (string) $this->userSession?->getUser()?->getUID();
        if ($uid !== '') {
            $kommando[] = '--ausgeloest-von=' . $uid;
        }
        return $kommando;
    }

    /**
     * Liefert einen schreibbaren Pfad, der auf den Container-Stdout (fd=1) bzw. -Stderr (fd=2)
     * verweist, sodass `docker logs` die Ausgaben des detached Sync-Prozesses einsammelt.
     * Wir bevorzugen /proc/1/fd/<n>; existiert das nicht, fallen wir auf /dev/stdout bzw.
     * /dev/stderr zurück und im Notfall auf /dev/null.
     */
    private function ermittleContainerLogZiel(int $fd): string
    {
        $kandidaten = [
            '/proc/1/fd/' . $fd,
            $fd === 1 ? '/dev/stdout' : '/dev/stderr',
            '/proc/self/fd/' . $fd,
        ];
        foreach ($kandidaten as $pfad) {
            if (@file_exists($pfad) && @is_writable($pfad)) {
                return $pfad;
            }
        }
        return '/dev/null';
    }

    private function ermittlePhpCliBinary(): string
    {
        // In einem PHP-FPM-Worker ist PHP_BINARY oft das FPM-Binary (z.B. /usr/sbin/php-fpm),
        // welches OCC-Argumente nicht interpretieren kann. Wir bevorzugen daher das CLI-Binary.
        $kandidaten = [];
        if (PHP_SAPI === 'cli' && PHP_BINARY !== '' && @is_executable(PHP_BINARY)) {
            $kandidaten[] = PHP_BINARY;
        }
        $kandidaten[] = '/usr/bin/php';
        $kandidaten[] = '/usr/local/bin/php';
        if (defined('PHP_BINDIR') && PHP_BINDIR !== '') {
            $kandidaten[] = rtrim(PHP_BINDIR, '/') . '/php';
        }
        // PHP_BINARY zuletzt als Fallback, falls nichts anderes verfügbar.
        if (PHP_BINARY !== '') {
            $kandidaten[] = PHP_BINARY;
        }
        foreach ($kandidaten as $kandidat) {
            if ($kandidat === '' || !@is_file($kandidat) || !@is_executable($kandidat)) {
                continue;
            }
            // FPM/CGI-Binaries explizit aussortieren.
            $basis = basename($kandidat);
            if (str_contains($basis, 'fpm') || str_contains($basis, 'cgi')) {
                continue;
            }
            return $kandidat;
        }
        return '';
    }

    private function ermittleOccPfad(): string
    {
        if (class_exists('\\OC') && isset(\OC::$SERVERROOT) && is_string(\OC::$SERVERROOT)) {
            $kandidat = rtrim(\OC::$SERVERROOT, '/') . '/occ';
            if (is_file($kandidat)) {
                return $kandidat;
            }
        }

        foreach (['/app/occ', '/var/www/html/occ'] as $kandidat) {
            if (is_file($kandidat)) {
                return $kandidat;
            }
        }

        return '';
    }

    private function funktionVerfuegbar(string $name): bool
    {
        if (!function_exists($name)) {
            return false;
        }
        $disabled = array_filter(array_map('trim', explode(',', (string) ini_get('disable_functions'))));
        return !in_array($name, $disabled, true);
    }

    /**
     * Der Ausweichweg ohne eigenen Prozess: derselbe Lauf wie `occ parlwin:sync`,
     * im Arbeitsprozess von FPM.
     */
    private function fuehreSynchronisationAus(string $laufId = ''): void
    {
        $argumente = ['--update-progress' => true, '--source' => 'admin-ui'];
        if ($laufId !== '') $argumente['--lauf-id'] = $laufId;
        $uid = (string) $this->userSession?->getUser()?->getUID();
        if ($uid !== '') {
            $argumente['--ausgeloest-von'] = $uid;
        }
        $input = new ArrayInput($argumente);
        $input->setInteractive(false);
        $this->syncCommand->run($input, new NullOutput());
    }

    /**
     * @param array<string, string> $resumeCursors
     * @return array<string, array<string, mixed>>
     */
    private function initialisiereSections(array $resumeCursors = []): array
    {
        $sections = [];
        foreach (self::SYNC_SECTION_META as $scope => $meta) {
            $sections[$scope] = [
                'label' => $meta['label'],
                'db' => $meta['db'],
                'processed' => 0,
                'total' => 0,
                'cursor' => (string) ($resumeCursors[$scope] ?? ''),
            ];
        }
        return $sections;
    }

    /**
     * @param array<string, mixed> $sections
     * @return array<string, array<string, mixed>>
     */
    private function normalisiereSections(array $sections): array
    {
        $normalisiert = $this->initialisiereSections();
        foreach ($sections as $scope => $werte) {
            if (!is_array($werte) || !isset($normalisiert[$scope])) {
                continue;
            }
            $normalisiert[$scope]['processed'] = max(0, (int) ($werte['processed'] ?? 0));
            $normalisiert[$scope]['total'] = max(0, (int) ($werte['total'] ?? 0));
            $normalisiert[$scope]['cursor'] = trim((string) ($werte['cursor'] ?? $normalisiert[$scope]['cursor']));
            $fehler = trim((string) ($werte['fehler'] ?? ''));
            if ($fehler !== '') {
                $normalisiert[$scope]['fehler'] = $fehler;
            }
        }
        return $normalisiert;
    }

    /**
     * @param array<string, mixed> $status
     */
    private function istSyncStatusVeraltet(array $status): bool
    {
        if (($status['running'] ?? false) !== true) {
            return false;
        }

        $heartbeat = (string) ($status['updatedAt'] ?? $status['startedAt'] ?? '');
        if ($heartbeat === '') {
            return false;
        }
        $heartbeatAt = \DateTimeImmutable::createFromFormat(DATE_ATOM, $heartbeat);
        if (!$heartbeatAt instanceof \DateTimeImmutable) {
            return false;
        }

        return (time() - $heartbeatAt->getTimestamp()) > self::SYNC_STALE_SECONDS;
    }

    /**
     * @param array<string, mixed> $status
     * @return array<string, mixed>
     */
    private function markiereSyncAlsAbgebrochen(array $status, string $grund): array
    {
        $status['running'] = false;
        $status['phase'] = 'abgebrochen';
        $status['phaseLabel'] = 'Synchronisation abgebrochen';
        $status['error'] = $grund;
        $status['finishedAt'] = (new \DateTimeImmutable())->format(DATE_ATOM);
        $status['updatedAt'] = $status['finishedAt'];
        $status['eta'] = '--:--:--';
        $status['current'] = [
            'scope' => 'abgebrochen',
            'label' => 'Abgebrochen',
            'db' => '-',
            'processed' => 0,
            'total' => 0,
            'cursor' => '',
        ];
        $this->setSyncProgress($status);
        return $status;
    }

    /**
     * @param array<string, mixed> $status
     * @return array<string, string>
     */
    private function ermittleResumeCursors(array $status): array
    {
        $result = [];
        $sections = $status['sections'] ?? [];
        if (!is_array($sections)) {
            return $result;
        }
        foreach ($sections as $scope => $section) {
            if (!is_array($section) || !isset(self::SYNC_SECTION_META[$scope])) {
                continue;
            }
            $cursor = trim((string) ($section['cursor'] ?? ''));
            $processed = max(0, (int) ($section['processed'] ?? 0));
            $total = max(0, (int) ($section['total'] ?? 0));
            if ($cursor === '' || $processed <= 0 || ($total > 0 && $processed >= $total)) {
                continue;
            }
            $result[$scope] = $cursor;
        }
        return $result;
    }

    private function formatiereDauer(int $sekunden): string
    {
        $sekunden = max(0, $sekunden);
        $h = intdiv($sekunden, 3600);
        $m = intdiv($sekunden % 3600, 60);
        $s = $sekunden % 60;
        return sprintf('%02d:%02d:%02d', $h, $m, $s);
    }

    /**
     * Der laufende Sync fragt hier, ob er aufhören soll. Gelesen wird die Datei des
     * Sperrdienstes, nicht die App-Konfiguration: Nextcloud hält deren Werte pro
     * Aufruf im Speicher, und der Sync ist EIN Aufruf, der Abbruch kommt aus einem
     * zweiten — der Sync sah bis zu seinem Ende den Stand von seinem Beginn und
     * lief trotz Abbruch weiter. Die Konfiguration wird weiter mitgeschrieben; sie
     * überlebt einen Neustart des Containers, die Datei nicht.
     */
    private function isCancelRequested(): bool
    {
        return $this->syncLockService->abbruchAngefordert()
            || trim($this->config->getAppValue(Application::APP_ID, self::SYNC_CANCEL_REQUESTED_KEY, '0')) === '1';
    }

    private function setCancelRequested(bool $requested): void
    {
        if ($requested) {
            $this->syncLockService->abbruchAnfordern();
        } else {
            $this->syncLockService->abbruchAufheben();
        }
        $this->config->setAppValue(
            Application::APP_ID,
            self::SYNC_CANCEL_REQUESTED_KEY,
            $requested ? '1' : '0'
        );
    }

    /**
     * Gelesen wird zuerst die Datei neben der Sperre: Der abbrechende Aufruf muss
     * den Prozess des laufenden Syncs beenden können, und über die App-Konfiguration
     * kam dessen Nummer nicht zuverlässig an — Nextcloud hält deren Werte pro Aufruf
     * im Speicher. Ohne die richtige Nummer traf der harte Stopp niemanden, und der
     * Sync lief weiter, bis er von selbst fertig war.
     */
    private function getCurrentWorkerPid(): ?int
    {
        $ausDatei = $this->syncLockService->pidLesen();
        if ($ausDatei !== null) {
            return $ausDatei;
        }
        $raw = trim((string) $this->config->getAppValue(Application::APP_ID, self::SYNC_WORKER_PID_KEY, ''));
        if ($raw === '') {
            return null;
        }
        $pid = (int) $raw;
        return $pid > 1 ? $pid : null;
    }

    /**
     * Prüft, ob der zuletzt gespeicherte Worker-Prozess noch läuft.
     * Wir bevorzugen `posix_kill($pid, 0)`, fallen sonst auf `/proc/<pid>` zurück.
     */
    private function istWorkerProzessLebendig(): bool
    {
        $pid = $this->getCurrentWorkerPid();
        if ($pid === null) {
            return false;
        }
        if (function_exists('posix_kill')) {
            if (@posix_kill($pid, 0)) {
                return true;
            }
            // ESRCH oder EPERM: bei EPERM lebt der Prozess noch (gehört nur jemand anderem).
            if (function_exists('posix_get_last_error') && posix_get_last_error() === 1 /* EPERM */) {
                return true;
            }
        }
        if (@is_dir('/proc/' . $pid)) {
            return true;
        }
        return false;
    }

    private function setCurrentWorkerPid(?int $pid): void
    {
        $this->syncLockService->pidSetzen($pid);
        $this->config->setAppValue(
            Application::APP_ID,
            self::SYNC_WORKER_PID_KEY,
            ($pid !== null && $pid > 1) ? (string) $pid : ''
        );
    }

    /**
     * @param array<string, mixed> $status
     */
    private function istQueueStartFrisch(array $status): bool
    {
        if (((string) ($status['phase'] ?? '')) !== 'queued') {
            return false;
        }
        $startedRaw = (string) ($status['startedAt'] ?? '');
        if ($startedRaw === '') {
            return false;
        }
        $startedAt = \DateTimeImmutable::createFromFormat(DATE_ATOM, $startedRaw);
        if (!$startedAt instanceof \DateTimeImmutable) {
            return false;
        }
        return (time() - $startedAt->getTimestamp()) <= self::SYNC_QUEUE_GRACE_SECONDS;
    }

    /**
     * Gibt alle Status-Kürzel-Mappings zurück.
     * Format: [{suche: "...", kuerzel: "..."}]
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function getStatusKuerzel(): DataResponse
    {
        $raw = $this->config->getAppValue(Application::APP_ID, 'status_kuerzel', '[]');
        return new DataResponse(self::normalisiereStatusKuerzel(json_decode($raw, true)));
    }

    /**
     * Speichert alle Status-Kürzel-Mappings (komplette Liste ersetzen).
     * Body: { "status_kuerzel": [ { "suche": "...", "kuerzel": "..." }, ... ] }
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function setStatusKuerzel(): DataResponse
    {
        $body = $this->request->getParam('status_kuerzel', []);
        if (!is_array($body)) {
            return new DataResponse(['fehler' => 'Ungültiges Format'], Http::STATUS_BAD_REQUEST);
        }
        $bereinigt = self::normalisiereStatusKuerzel($body);
        $this->config->setAppValue(Application::APP_ID, 'status_kuerzel', json_encode($bereinigt));
        return new DataResponse($bereinigt);
    }

    /**
     * Die Typen, die beim Anlegen eines eigenen Geschäfts zur Auswahl stehen.
     * Ohne Konfiguration bleibt es beim bisherigen Standardtyp.
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function getEigeneTypen(): DataResponse
    {
        return new DataResponse($this->eigeneTypen());
    }

    /**
     * Speichert die Typenliste (komplette Liste ersetzen).
     * Body: { "eigene_typen": ["Motion", "Postulat", …] }
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function setEigeneTypen(): DataResponse
    {
        $roh = $this->request->getParam('eigene_typen', []);
        if (!is_array($roh)) {
            return new DataResponse(['fehler' => 'Ungültiges Format'], Http::STATUS_BAD_REQUEST);
        }
        $bereinigt = self::normalisiereTypen($roh);
        $this->config->setAppValue(Application::APP_ID, 'eigene_typen', (string) json_encode($bereinigt));
        return new DataResponse($bereinigt);
    }

    /**
     * Zuordnung Departement → zuständige (Sach-)Kommission für den Budget-Filter
     * (F76). Format: [{departement: "...", kommission: "..."}].
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function getBudgetKommissionZuordnung(): DataResponse
    {
        $raw = $this->config->getAppValue(Application::APP_ID, 'budget_kommission_zuordnung', '[]');
        return new DataResponse(self::normalisiereBudgetKommission(json_decode($raw, true)));
    }

    /**
     * Speichert die Departement→Kommission-Zuordnung (komplette Liste ersetzen).
     * Body: { "budget_kommission_zuordnung": [ { "departement": "...", "kommission": "..." }, … ] }
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function setBudgetKommissionZuordnung(): DataResponse
    {
        $body = $this->request->getParam('budget_kommission_zuordnung', []);
        if (!is_array($body)) {
            return new DataResponse(['fehler' => 'Ungültiges Format'], Http::STATUS_BAD_REQUEST);
        }
        $bereinigt = self::normalisiereBudgetKommission($body);
        $this->config->setAppValue(Application::APP_ID, 'budget_kommission_zuordnung', (string) json_encode($bereinigt));
        return new DataResponse($bereinigt);
    }

    /**
     * Normalisiert die Departement→Kommission-Zuordnung: nur Einträge mit
     * nicht-leerem Departement und Kommission, je Departement der letzte Eintrag.
     *
     * @param mixed $roh
     * @return list<array{departement: string, kommission: string}>
     */
    private static function normalisiereBudgetKommission($roh): array
    {
        if (!is_array($roh)) {
            return [];
        }
        $nachDept = [];
        foreach ($roh as $eintrag) {
            if (!is_array($eintrag)) {
                continue;
            }
            $departement = trim((string) ($eintrag['departement'] ?? ''));
            $kommission = trim((string) ($eintrag['kommission'] ?? ''));
            if ($departement === '' || $kommission === '') {
                continue;
            }
            $nachDept[$departement] = ['departement' => $departement, 'kommission' => $kommission];
        }
        return array_values($nachDept);
    }

    /**
     * Der wirksame Typen-Katalog: der gepflegte, sonst der bisherige Standard.
     *
     * @return list<string>
     */
    private function eigeneTypen(): array
    {
        $bereinigt = self::normalisiereTypen(
            json_decode($this->config->getAppValue(Application::APP_ID, 'eigene_typen', '[]'), true)
        );

        return $bereinigt === [] ? ['Eigenes Geschäft'] : $bereinigt;
    }

    /**
     * Bringt eine Typenliste in Form: ohne Leereinträge, ohne Doppelte,
     * Reihenfolge der Eingabe bleibt erhalten.
     *
     * @return list<string>
     */
    private static function normalisiereTypen(mixed $roh): array
    {
        if (!is_array($roh)) {
            return [];
        }
        $typen = [];
        foreach ($roh as $eintrag) {
            if (is_array($eintrag)) {
                continue;
            }
            $typ = trim((string) $eintrag);
            if ($typ !== '' && !in_array($typ, $typen, true)) {
                $typen[] = $typ;
            }
        }

        return $typen;
    }

    /**
     * Gibt den Zeitplan der automatischen Synchronisation zurück.
     * Format: [{tage: [1..7], zeit: "HH:MM"}] (1 = Montag … 7 = Sonntag).
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function getSyncZeitplan(): DataResponse
    {
        $raw = $this->config->getAppValue(Application::APP_ID, 'sync_zeitplan', '[]');
        // Ohne gespeicherten Zeitplan die beiden Standard-Einträge zeigen
        // (alle Wochentage, 10:00 und 18:00) — der Admin kann sie bearbeiten.
        return new DataResponse(\OCA\ParliamentWinterthur\Service\SyncZeitplan::mitStandard($raw));
    }

    /**
     * Speichert den Zeitplan der automatischen Synchronisation (komplette
     * Liste ersetzen). Body: { "sync_zeitplan": [ { "tage": [1,3], "zeit": "06:30" }, ... ] }
     */
    #[AuthorizedAdminSetting(settings: \OCA\ParliamentWinterthur\Settings\AdminSettings::class)]
    public function setSyncZeitplan(): DataResponse
    {
        $body = $this->request->getParam('sync_zeitplan', []);
        if (!is_array($body)) {
            return new DataResponse(['fehler' => 'Ungültiges Format'], Http::STATUS_BAD_REQUEST);
        }
        $bereinigt = \OCA\ParliamentWinterthur\Service\SyncZeitplan::parse((string) json_encode($body));
        $this->config->setAppValue(Application::APP_ID, 'sync_zeitplan', (string) json_encode($bereinigt));
        return new DataResponse($bereinigt);
    }

    /**
     * Bringt beliebige gespeicherte/empfangene Status-Kürzel-Daten in das
     * kanonische Format: eine Liste von {suche, kuerzel}.
     *
     * Akzeptiert sowohl die aktuelle Listenform als auch die alte Map-Form
     * ({Suchtext: Kürzel}) und verwirft ungültige Einträge.
     *
     * @return list<array{suche: string, kuerzel: string}>
     */
    private static function normalisiereStatusKuerzel(mixed $daten): array
    {
        if (!is_array($daten)) {
            return [];
        }
        $result = [];
        foreach ($daten as $key => $value) {
            if (is_array($value)) {
                // Listenform: {suche, kuerzel}
                $suche = trim((string) ($value['suche'] ?? ''));
                $kuerzel = trim((string) ($value['kuerzel'] ?? ''));
            } else {
                // Alte Map-Form: Suchtext => Kürzel
                $suche = trim((string) $key);
                $kuerzel = trim((string) $value);
            }
            if ($suche !== '' && $kuerzel !== '') {
                $result[] = ['suche' => $suche, 'kuerzel' => $kuerzel];
            }
        }
        return $result;
    }
}
