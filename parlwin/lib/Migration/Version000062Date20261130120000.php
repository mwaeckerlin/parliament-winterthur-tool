<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Migration;

use Closure;
use Doctrine\DBAL\Types\Types;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Die Prüfsumme des gespeicherten Original-PDF eines amtlichen Dokuments
 * (F121). Leer heisst: Das Original liegt noch nicht vor, und der nächste
 * Lauf holt es.
 */
class Version000062Date20261130120000 extends SimpleMigrationStep
{
    public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
    {
        /** @var ISchemaWrapper $schema */
        $schema = $schemaClosure();
        if (!$schema->hasTable('pw_geschaeft_dokumente')) {
            return $schema;
        }
        $tabelle = $schema->getTable('pw_geschaeft_dokumente');
        if (!$tabelle->hasColumn('original_hash')) {
            $tabelle->addColumn('original_hash', Types::STRING, ['notnull' => false, 'length' => 80]);
        }
        return $schema;
    }
}
