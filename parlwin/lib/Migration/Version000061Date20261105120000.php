<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Migration;

use Closure;
use Doctrine\DBAL\Types\Types;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/** Worker und Abbruchaufruf speichern dasselbe Laufende genau einmal. */
class Version000061Date20261105120000 extends SimpleMigrationStep {
    public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
        $schema = $schemaClosure();
        $tabelle = $schema->getTable('pw_ereignis');
        if (!$tabelle->hasColumn('lauf_id')) {
            $tabelle->addColumn('lauf_id', Types::STRING, ['length' => 64, 'notnull' => false]);
        }
        if (!$tabelle->hasColumn('lauf_phase')) {
            $tabelle->addColumn('lauf_phase', Types::STRING, ['length' => 32, 'notnull' => false]);
        }
        if (!$tabelle->hasIndex('pw_ereignis_lauf')) {
            $tabelle->addUniqueIndex(['lauf_id'], 'pw_ereignis_lauf');
        }
        return $schema;
    }
}
