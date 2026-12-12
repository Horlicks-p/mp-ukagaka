<?php

use PHPUnit\Framework\TestCase;

/**
 * Tests the shared MPU_Atomic_Lock SQL CAS helper and its integration with MPU_Chat_Lock.
 */
final class AtomicLockTest extends TestCase {
    private $previousWpdb;

    protected function setUp(): void {
        $this->previousWpdb = $GLOBALS['wpdb'] ?? null;
        unset($GLOBALS['wpdb']);
        $GLOBALS['_mpu_test_options'] = [];
        $GLOBALS['_mpu_test_filters'] = [];
        $GLOBALS['_mpu_test_action_log'] = [];
    }

    protected function tearDown(): void {
        if (null === $this->previousWpdb) {
            unset($GLOBALS['wpdb']);
        } else {
            $GLOBALS['wpdb'] = $this->previousWpdb;
        }
    }

    private function installMockWpdb(?callable $onGetVar = null): object {
        $mock = new class($onGetVar) {
            public $options = 'wp_options';
            public $rows = [];
            public $log = [];
            private $onGetVar;

            public function __construct(?callable $onGetVar) {
                $this->onGetVar = $onGetVar;
            }

            public function prepare($query, ...$args) {
                return ['sql' => $query, 'args' => $args];
            }

            public function get_var($prepared) {
                $this->log[] = $prepared['sql'];
                $key = $prepared['args'][0];
                $val = $this->rows[$key] ?? null;
                if (null !== $this->onGetVar) {
                    $cb = $this->onGetVar;
                    $this->onGetVar = null;
                    $cb($key, $val);
                }
                return $val;
            }

            public function query($prepared) {
                $sql = $prepared['sql'];
                $args = $prepared['args'];
                $this->log[] = $sql;
                if (0 === strpos($sql, 'INSERT IGNORE INTO')) {
                    [$key, $val] = $args;
                    if (array_key_exists($key, $this->rows)) {
                        return 0;
                    }
                    $this->rows[$key] = $val;
                    return 1;
                }
                if (0 === strpos($sql, 'UPDATE ')) {
                    [$newVal, $key, $expectedVal] = $args;
                    if (!array_key_exists($key, $this->rows) || $this->rows[$key] !== $expectedVal) {
                        return 0;
                    }
                    $this->rows[$key] = $newVal;
                    return 1;
                }
                if (0 === strpos($sql, 'DELETE FROM ')) {
                    [$key, $expectedVal] = $args;
                    if (!array_key_exists($key, $this->rows) || $this->rows[$key] !== $expectedVal) {
                        return 0;
                    }
                    unset($this->rows[$key]);
                    return 1;
                }
                return 0;
            }
        };
        $GLOBALS['wpdb'] = $mock;
        return $mock;
    }

    public function test_insert_ignore_conflict_and_cas_reclaim(): void {
        $wpdb = $this->installMockWpdb();
        $key = 'mpu_test_lock_1';

        $a = MPU_Atomic_Lock::acquire($key, ['token' => 'tok-a', 'expires_at' => 1060], 1000);
        $this->assertIsArray($a);

        $conflict = null;
        $b = MPU_Atomic_Lock::acquire($key, ['token' => 'tok-b', 'expires_at' => 1060], 1000, $conflict);
        $this->assertNull($b);
        $this->assertSame('tok-a', $conflict['token']);

        // After expiry at t=1061, B reclaims via CAS UPDATE.
        $bReclaim = MPU_Atomic_Lock::acquire($key, ['token' => 'tok-b', 'expires_at' => 1120], 1061);
        $this->assertIsArray($bReclaim);
        $this->assertSame($bReclaim['raw'], $wpdb->rows[$key]);

        // Delayed release by A cannot delete B's lock.
        $this->assertFalse(MPU_Atomic_Lock::release_by_raw($key, $a['raw']));
        $this->assertSame($bReclaim['raw'], $wpdb->rows[$key]);

        // Release by B deletes cleanly.
        $this->assertTrue(MPU_Atomic_Lock::release_by_raw($key, $bReclaim['raw']));
        $this->assertArrayNotHasKey($key, $wpdb->rows);
    }

    public function test_chat_lock_uses_shared_cas_for_expired_reclaim_and_delayed_release(): void {
        $session = 'cas-session-1';
        $key = MPU_Chat_Lock::option_key($session);
        $bWinner = null;

        // Interleave during expired reclamation: when A reads the expired lock row, B reclaims first.
        $wpdb = $this->installMockWpdb(function () use ($session, &$bWinner) {
            $bWinner = MPU_Chat_Lock::acquire($session, ['route' => 'peer']);
        });
        $wpdb->rows[$key] = wp_json_encode([
            'token'       => 'expired-tok',
            'session_id'  => $session,
            'acquired_at' => time() - 200,
            'expires_at'  => time() - 100,
            'context'     => [],
        ]);

        $aResult = MPU_Chat_Lock::acquire($session, ['route' => 'stale-reclaimer']);
        $this->assertIsArray($bWinner, 'Peer B should win the CAS UPDATE');
        $this->assertInstanceOf(WP_Error::class, $aResult, 'Stale reclaimer A must fail with mpu_chat_lock_busy');
        $this->assertSame('mpu_chat_lock_busy', $aResult->get_error_code());

        $storedAfterRace = json_decode($wpdb->rows[$key], true);
        $this->assertSame($bWinner['token'], $storedAfterRace['token']);

        // Interleave during release_by_token: A reads its own token, then another owner replaces the row
        // before A executes conditional DELETE -> A must NOT delete the new owner's row.
        $newOwnerRaw = wp_json_encode([
            'token'       => 'new-owner-tok',
            'session_id'  => $session,
            'acquired_at' => time(),
            'expires_at'  => time() + 60,
            'context'     => ['route' => 'new-owner'],
        ]);
        $wpdb2 = $this->installMockWpdb(function ($lockKey) use (&$wpdb2, $newOwnerRaw) {
            $wpdb2->rows[$lockKey] = $newOwnerRaw;
        });
        $wpdb2->rows[$key] = wp_json_encode([
            'token'       => 'old-owner-tok',
            'session_id'  => $session,
            'acquired_at' => time() - 120,
            'expires_at'  => time() - 60,
            'context'     => [],
        ]);

        $this->assertFalse(MPU_Chat_Lock::release($session, 'old-owner-tok'));
        $this->assertSame($newOwnerRaw, $wpdb2->rows[$key], 'Delayed token release must NOT delete new owner lock');
        $this->assertTrue(MPU_Chat_Lock::release($session, 'new-owner-tok'));
        $this->assertArrayNotHasKey($key, $wpdb2->rows);
    }

    public function test_is_locked_conditional_prune_does_not_delete_fresh_owner(): void {
        $key = 'mpu_test_is_locked';
        $freshRaw = wp_json_encode(['token' => 'fresh', 'expires_at' => 2000]);
        $wpdb = $this->installMockWpdb(function ($lockKey) use (&$wpdb, $freshRaw) {
            // Between reading expired row and pruning it, a fresh owner claims the lock.
            $wpdb->rows[$lockKey] = $freshRaw;
        });
        $wpdb->rows[$key] = wp_json_encode(['token' => 'expired', 'expires_at' => 900]);

        $this->assertFalse(MPU_Atomic_Lock::is_locked($key, 1000));
        $this->assertSame($freshRaw, $wpdb->rows[$key], 'Expired prune inside is_locked must NOT delete fresh owner');
        $this->assertTrue(MPU_Atomic_Lock::is_locked($key, 1000));
    }
}
