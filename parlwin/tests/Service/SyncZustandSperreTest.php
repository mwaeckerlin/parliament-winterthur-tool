<?php

declare(strict_types=1);

namespace OCA\ParliamentWinterthur\Tests\Service;

use OCA\ParliamentWinterthur\Service\SyncLockService;
use PHPUnit\Framework\TestCase;

final class SyncZustandSperreTest extends TestCase {
    public function testZustandssperreBleibtBeiVerschachteltemZugriffBisZumAeusserenEndeGehalten(): void {
        $pfad = sys_get_temp_dir() . '/parlwin-zustand-' . bin2hex(random_bytes(8));
        $sperre = new SyncLockService($pfad);
        $probe = fopen($pfad . '.zustand', 'c');
        self::assertIsResource($probe);
        try {
            SyncLockService::mitZustand($sperre, function () use ($sperre, $probe): void {
                self::assertFalse(flock($probe, LOCK_EX | LOCK_NB));
                SyncLockService::mitZustand($sperre, static fn () => null);
                self::assertFalse(flock($probe, LOCK_EX | LOCK_NB));
            });
            self::assertTrue(flock($probe, LOCK_EX | LOCK_NB));
            flock($probe, LOCK_UN);
            try {
                SyncLockService::mitZustand($sperre, static function (): void { throw new \RuntimeException('Fixture'); });
                self::fail('Die Ausnahme wurde verschluckt');
            } catch (\RuntimeException $fehler) {
                self::assertSame('Fixture', $fehler->getMessage());
            }
            self::assertTrue(flock($probe, LOCK_EX | LOCK_NB));
            flock($probe, LOCK_UN);
        } finally {
            fclose($probe);
            unlink($pfad . '.zustand');
        }
    }
}
