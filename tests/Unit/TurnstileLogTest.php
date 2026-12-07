<?php

use PHPUnit\Framework\TestCase;

require_once MPU_TESTS_ROOT . '/includes/integrations/turnstile-integration.php';

final class TurnstileLogTest extends TestCase {
    private const NOW = 1_800_000_000;

    protected function setUp(): void {
        $GLOBALS['_mpu_test_options'] = [];
        $GLOBALS['_mpu_test_transients'] = [];
    }

    public function test_blocks_are_counted_per_hour(): void {
        mpu_turnstile_log_record(self::NOW);
        mpu_turnstile_log_record(self::NOW + 60);
        mpu_turnstile_log_record(self::NOW + HOUR_IN_SECONDS);

        $log = mpu_turnstile_log_get(self::NOW + HOUR_IN_SECONDS);
        $this->assertSame([2, 1], array_values($log));
        $this->assertSame(mpu_turnstile_log_hour_key(self::NOW), array_key_first($log));
    }

    public function test_hours_past_retention_are_dropped(): void {
        mpu_turnstile_log_record(self::NOW);
        $later = self::NOW + (MPU_TURNSTILE_LOG_RETENTION_DAYS + 1) * DAY_IN_SECONDS;

        $this->assertSame([], mpu_turnstile_log_get($later));
        mpu_turnstile_log_record($later);
        $this->assertSame([mpu_turnstile_log_hour_key($later) => 1], get_option(MPU_TURNSTILE_LOG_OPTION));
    }

    public function test_block_event_writes_the_admin_record(): void {
        mpu_record_turnstile_event();

        $this->assertNotFalse(get_transient('mpu_turnstile_block_event'));
        $this->assertSame(1, array_sum(mpu_turnstile_log_get()));
    }
}
