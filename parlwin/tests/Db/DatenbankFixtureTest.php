<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Db;

use PHPUnit\Framework\TestCase;

final class DatenbankFixtureTest extends TestCase
{
    public function testLesendeFixtureErfuelltDasAktuelleDatenbankInterfaceImEchtenPhpProzess(): void
    {
        $tests = dirname(__DIR__);
        $programm = 'require ' . var_export($tests . '/bootstrap.php', true) . ';'
            . 'require ' . var_export($tests . '/Fakes/AufzeichnendeDatenbank.php', true) . ';'
            . '$db = new \\OCA\\ParliamentWinterthur\\Tests\\Fakes\\AufzeichnendeDatenbank();'
            . '$db->tabellen["quelle"] = [["id" => 7]];'
            . 'echo json_encode($db->getQueryBuilder()->select("id")->from("quelle")->executeQuery()->fetchAll());';
        $prozess = proc_open([PHP_BINARY, '-r', $programm], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $kanaele);
        self::assertIsResource($prozess);
        $ausgabe = stream_get_contents($kanaele[1]);
        $fehler = stream_get_contents($kanaele[2]);
        fclose($kanaele[1]);
        fclose($kanaele[2]);
        self::assertSame(0, proc_close($prozess), $fehler);
        self::assertSame([['id' => 7]], json_decode($ausgabe, true, 512, JSON_THROW_ON_ERROR));
    }
}
