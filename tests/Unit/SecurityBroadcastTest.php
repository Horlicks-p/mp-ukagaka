<?php

use PHPUnit\Framework\TestCase;

/**
 * Just enough of wpdb for the slot row: INSERT IGNORE, SELECT by name, and
 * UPDATE / DELETE that match on name and value.
 */
final class MPU_Test_Slot_Wpdb {
    public $options = 'wp_options';
    public array $rows = [];

    public function prepare($query, ...$args) {
        return ['sql' => $query, 'args' => $args];
    }

    public function query($prepared) {
        [$name, $value] = $prepared['args'];
        if (array_key_exists($name, $this->rows)) {
            return 0;
        }
        $this->rows[$name] = $value;
        return 1;
    }

    public function get_var($prepared) {
        return $this->rows[$prepared['args'][0]] ?? null;
    }

    public function update($table, array $data, array $where) {
        if (($this->rows[$where['option_name']] ?? null) !== $where['option_value']) {
            return 0;
        }
        $this->rows[$where['option_name']] = $data['option_value'];
        return 1;
    }

    public function delete($table, array $where) {
        if (($this->rows[$where['option_name']] ?? null) !== $where['option_value']) {
            return 0;
        }
        unset($this->rows[$where['option_name']]);
        return 1;
    }
}

require_once MPU_TESTS_ROOT . '/includes/integrations/class-mpu-security-broadcast.php';

final class SecurityBroadcastTest extends TestCase {
    private const NOW = 1_800_000_000;
    private $savedWpdb;

    protected function setUp(): void {
        $this->savedWpdb = $GLOBALS['wpdb'] ?? null;
        $GLOBALS['wpdb'] = new MPU_Test_Slot_Wpdb();
        $this->newRequest();
    }

    protected function tearDown(): void {
        $this->newRequest();
        $GLOBALS['wpdb'] = $this->savedWpdb;
    }

    /** Forget the slot this "request" holds, as a fresh PHP request would. */
    private function newRequest(): void {
        $held = new ReflectionProperty(MPU_Security_Broadcast::class, 'held');
        if (PHP_VERSION_ID < 80100) { $held->setAccessible(true); }
        $held->setValue(null, null);
    }

    public function test_parallel_request_cannot_take_slot_while_reaction_is_generated(): void {
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW));
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW), 'the holder reuses its slot');

        $this->newRequest();
        $this->assertTrue(MPU_Security_Broadcast::is_quiet(self::NOW + 1));
        $this->assertFalse(MPU_Security_Broadcast::take(self::NOW + 1));
    }

    public function test_spoken_reaction_keeps_slot_for_cooldown(): void {
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW));
        MPU_Security_Broadcast::commit(self::NOW + 10);

        $this->newRequest();
        $this->assertFalse(MPU_Security_Broadcast::take(self::NOW + 10 + MPU_Security_Broadcast::COOLDOWN - 1));
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW + 10 + MPU_Security_Broadcast::COOLDOWN + 1));
    }

    public function test_failed_generation_gives_slot_back(): void {
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW));
        MPU_Security_Broadcast::release();

        $this->newRequest();
        $this->assertFalse(MPU_Security_Broadcast::is_quiet(self::NOW + 1));
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW + 1));
    }

    public function test_abandoned_lock_expires(): void {
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW));

        $this->newRequest(); // The first request died without committing or releasing.
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW + MPU_Security_Broadcast::LOCK_TTL + 1));
    }

    public function test_late_commit_does_not_overwrite_a_newer_holder(): void {
        $this->assertTrue(MPU_Security_Broadcast::take(self::NOW));
        $first = new ReflectionProperty(MPU_Security_Broadcast::class, 'held');
        if (PHP_VERSION_ID < 80100) { $first->setAccessible(true); }
        $firstSlot = $first->getValue();

        $this->newRequest();
        $later = self::NOW + MPU_Security_Broadcast::LOCK_TTL + 1;
        $this->assertTrue(MPU_Security_Broadcast::take($later));
        $secondSlot = $GLOBALS['wpdb']->rows[MPU_Security_Broadcast::OPTION];

        $this->newRequest();
        $first->setValue(null, $firstSlot);
        MPU_Security_Broadcast::commit($later + 5);
        $this->assertSame($secondSlot, $GLOBALS['wpdb']->rows[MPU_Security_Broadcast::OPTION]);
    }
}
