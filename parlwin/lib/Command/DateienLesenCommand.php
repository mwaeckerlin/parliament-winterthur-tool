<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Command;

use OCA\ParliamentWinterthur\Service\DateiTextService;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * OCC-Befehl, der den Text der Dateien im Fraktionsordner für die Suche
 * liest. Der stündliche Auftrag tut dasselbe; der Befehl wartet nicht auf ihn.
 *
 * Verwendung:
 *   php occ parlwin:dateien-lesen
 *   php occ parlwin:dateien-lesen --anzahl=1000
 */
#[AsCommand(name: 'parlwin:dateien-lesen')]
class DateienLesenCommand extends Command
{
    protected static $defaultName = 'parlwin:dateien-lesen';

    public function __construct(private readonly DateiTextService $dateien)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->setDescription('Liest den Text der Dateien im Fraktionsordner für die Suche')
            ->addOption('anzahl', null, InputOption::VALUE_REQUIRED, 'Wie viele geänderte Dateien höchstens gelesen werden', '200');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $anzahl = max(1, (int) $input->getOption('anzahl'));
        $beginn = microtime(true);
        $stand = $this->dateien->aktualisiere($anzahl);
        $output->writeln(sprintf(
            '<info>%d Dateien im Fraktionsordner, %d gelesen, %d entfernt, in %.1f s.</info>',
            $stand['dateien'],
            $stand['gelesen'],
            $stand['entfernt'],
            microtime(true) - $beginn,
        ));
        return Command::SUCCESS;
    }
}
