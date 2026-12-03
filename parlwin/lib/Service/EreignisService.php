<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Service;

use OCA\ParliamentWinterthur\AppInfo\Application;
use OCA\ParliamentWinterthur\Db\Ereignis;
use OCA\ParliamentWinterthur\Db\EreignisMapper;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IConfig;
use OCP\IUserSession;

/**
 * Schreibt und liest das Ereignis-Protokoll (F105): jede Synchronisation und jeder
 * Budget-Import wird mit Zeitpunkt, Art, Bereich, Erfolg und Meldung festgehalten —
 * inklusive der Parsing-Probleme (art='fehler'). So ist nachvollziehbar, wann was
 * neu eingelesen oder geändert wurde und wo ein Import scheiterte.
 */
class EreignisService {
    /** Schlüssel der Einstellung und Name der Variable für die Aufbewahrung in Tagen. */
    public const AUFBEWAHRUNG_EINSTELLUNG = 'protokoll_aufbewahrung_tage';
    public const AUFBEWAHRUNG_VARIABLE = 'PARLWIN_PROTOKOLL_AUFBEWAHRUNG_TAGE';

    public function __construct(
        private readonly EreignisMapper $ereignisse,
        private readonly ITimeFactory $time,
        private readonly IUserSession $userSession,
        private readonly IConfig $config,
    ) {
    }

    /**
     * Wie viele Tage das Protokoll Ereignisse aufbewahrt, oder null für
     * unbefristet: Dann wird nichts gelöscht. Die Einstellung der Verwaltung hat
     * Vorrang vor der Variable; ist der Dialog abgeschaltet, gilt nur die Variable.
     */
    public function aufbewahrungTage(): ?int
    {
        if (!EinstellungsQuelle::dialogAus()) {
            $eingestellt = EinstellungsQuelle::positiveZahl(
                $this->config->getAppValue(Application::APP_ID, self::AUFBEWAHRUNG_EINSTELLUNG, ''),
            );
            if ($eingestellt !== null) {
                return $eingestellt;
            }
        }
        return EinstellungsQuelle::positiveZahlAusVariable(self::AUFBEWAHRUNG_VARIABLE);
    }

    /**
     * Hält ein Ereignis fest. `ausgeloestVon` leer → automatisch die aktuelle
     * Nutzer-ID bzw. «auto» im Hintergrundjob.
     */
    public function protokolliere(
        string $art,
        string $bereich,
        bool $erfolg,
        string $titel,
        string $meldung = '',
        string $ausgeloestVon = '',
        ?string $laufId = null,
        ?string $laufPhase = null,
    ): Ereignis {
        $e = new Ereignis();
        $e->setZeitpunkt($this->time->getTime());
        $e->setArt($art);
        $e->setBereich($bereich);
        $e->setErfolg($erfolg ? 1 : 0);
        $e->setTitel(mb_substr($titel, 0, 255));
        $e->setMeldung($meldung !== '' ? $meldung : null);
        $e->setAusgeloestVon($ausgeloestVon !== '' ? $ausgeloestVon : $this->aktuellerNutzer());
        if ($laufId !== null && $laufId !== '') {
            $e->setLaufId($laufId);
            $e->setLaufPhase($laufPhase);
        }
        $gespeichert = $laufId !== null && $laufId !== '' ? $this->ereignisse->insertEinmalig($e) : $this->ereignisse->insert($e);
        $tage = $this->aufbewahrungTage();
        if ($tage !== null) {
            $this->ereignisse->loescheAelterAls($this->time->getTime() - $tage * 86400);
        }
        return $gespeichert;
    }

    public function ersetzeSyncFortschritt(array $vorher, array $nachher): bool {
        return $this->ereignisse->ersetzeSyncFortschritt($vorher, $nachher);
    }

    public function syncStand(): array {
        $stand = $this->ereignisse->syncStand();
        $id = (string) ($stand['lauf']['id'] ?? $stand['fortschritt']['laufId'] ?? '');
        $stand['ereignis'] = $id !== '' ? $this->ereignisse->findByLaufId($id) : null;
        return $stand;
    }

    /**
     * Das Protokoll, neueste zuerst.
     *
     * @return Ereignis[]
     */
    public function liste(int $limit = 200): array {
        return $this->ereignisse->neueste($limit);
    }

    private function aktuellerNutzer(): string {
        $user = $this->userSession->getUser();
        return $user !== null ? $user->getUID() : 'auto';
    }
}
