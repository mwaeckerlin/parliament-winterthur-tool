<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Migration;

use Closure;
use Doctrine\DBAL\Types\Types;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Der Text der Dateien im Fraktionsordner, damit die Suche ihren Inhalt
 * findet: je Datei ihr Pfad, ihre Prüfsumme und der gelesene Text.
 */
class Version000063Date20261130140000 extends SimpleMigrationStep
{
    public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
    {
        /** @var ISchemaWrapper $schema */
        $schema = $schemaClosure();
        if (!$schema->hasTable('pw_datei_texte')) {
            $t = $schema->createTable('pw_datei_texte');
            $t->addColumn('id', Types::INTEGER, ['autoincrement' => true, 'notnull' => true]);
            $t->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
            // Pfad unter dem Fraktionsordner, etwa «10_Sitzungen/2026/2026-12-01-Antrag.docx».
            $t->addColumn('pfad', Types::STRING, ['length' => 4000, 'notnull' => false]);
            // ETag von Nextcloud: Er ändert sich mit dem Inhalt der Datei.
            $t->addColumn('etag', Types::STRING, ['length' => 64, 'notnull' => false]);
            $t->addColumn('pruefsumme', Types::STRING, ['length' => 64, 'notnull' => false]);
            $t->addColumn('text', Types::TEXT, ['notnull' => false]);
            $t->addColumn('gelesen_am', Types::STRING, ['length' => 32, 'notnull' => false]);
            $t->addColumn('fehler', Types::STRING, ['length' => 500, 'notnull' => false]);
            $t->setPrimaryKey(['id']);
            $t->addUniqueIndex(['file_id'], 'pw_dtext_file');
        }
        return $schema;
    }
}
