<?php

use PHPUnit\Framework\TestCase;

// In-memory user meta with the compare-and-swap behaviour of the real
// functions: update with a previous value and delete with a value only
// succeed while the stored value still matches.
if (!function_exists('get_user_meta')) {
    function get_user_meta($user_id, $key = '', $single = false) {
        return $GLOBALS['_mpu_test_user_meta'][(int) $user_id][$key] ?? '';
    }
}
if (!function_exists('update_user_meta')) {
    function update_user_meta($user_id, $key, $value, $prev_value = '') {
        $meta = &$GLOBALS['_mpu_test_user_meta'];
        $exists = isset($meta[(int) $user_id][$key]);
        if ('' !== $prev_value && $exists && (string) $meta[(int) $user_id][$key] !== (string) $prev_value) {
            return false;
        }
        $meta[(int) $user_id][$key] = (string) $value;
        return true;
    }
}
if (!function_exists('delete_user_meta')) {
    function delete_user_meta($user_id, $key, $value = '') {
        $meta = &$GLOBALS['_mpu_test_user_meta'];
        if (!isset($meta[(int) $user_id][$key])) {
            return false;
        }
        if ('' !== $value && (string) $meta[(int) $user_id][$key] !== (string) $value) {
            return false;
        }
        unset($meta[(int) $user_id][$key]);
        return true;
    }
}
if (!defined('DAY_IN_SECONDS')) {
    define('DAY_IN_SECONDS', 86400);
}

require_once MPU_TESTS_ROOT . '/includes/core/return-greeting-functions.php';

final class ReturnGreetingTest extends TestCase {
    private const USER = 7;
    private const NOW  = 1_800_000_000;

    protected function setUp(): void {
        $GLOBALS['_mpu_test_user_meta'] = [];
    }

    private function lastVisit(int $seconds_ago): void {
        $GLOBALS['_mpu_test_user_meta'][self::USER][MPU_RETURN_GREETING_LAST_VISIT_META] = (string) (self::NOW - $seconds_ago);
    }

    public function test_bucket_thresholds(): void {
        $this->assertNull(mpu_return_greeting_bucket_for_days(0));
        $this->assertSame('1d', mpu_return_greeting_bucket_for_days(1));
        $this->assertSame('1d', mpu_return_greeting_bucket_for_days(2));
        $this->assertSame('3d', mpu_return_greeting_bucket_for_days(3));
        $this->assertSame('7d', mpu_return_greeting_bucket_for_days(29));
        $this->assertSame('30d', mpu_return_greeting_bucket_for_days(30));
        $this->assertSame('90d', mpu_return_greeting_bucket_for_days(400));
    }

    public function test_first_visit_only_records_time(): void {
        $this->assertNull(mpu_return_greeting_record_visit(self::USER, self::NOW));
        $this->assertSame((string) self::NOW, get_user_meta(self::USER, MPU_RETURN_GREETING_LAST_VISIT_META, true));
        $this->assertNull(mpu_return_greeting_claim(self::USER, self::NOW));
    }

    public function test_same_day_return_has_no_greeting(): void {
        $this->lastVisit(20 * 3600);
        $this->assertNull(mpu_return_greeting_record_visit(self::USER, self::NOW));
        $this->assertSame((string) self::NOW, get_user_meta(self::USER, MPU_RETURN_GREETING_LAST_VISIT_META, true));
        $this->assertNull(mpu_return_greeting_claim(self::USER, self::NOW));
    }

    public function test_return_after_a_week_is_claimed_once(): void {
        $this->lastVisit(8 * DAY_IN_SECONDS);
        $this->assertSame('7d', mpu_return_greeting_record_visit(self::USER, self::NOW));

        // A second tab loading right after sees the fresh visit time.
        $this->assertNull(mpu_return_greeting_record_visit(self::USER, self::NOW + 1));

        $this->assertSame(['bucket' => '7d', 'days' => 8], mpu_return_greeting_claim(self::USER, self::NOW + 5));
        $this->assertNull(mpu_return_greeting_claim(self::USER, self::NOW + 6));
    }

    public function test_stale_reservation_is_dropped(): void {
        $this->lastVisit(40 * DAY_IN_SECONDS);
        $this->assertSame('30d', mpu_return_greeting_record_visit(self::USER, self::NOW));
        $this->assertNull(mpu_return_greeting_claim(self::USER, self::NOW + MPU_RETURN_GREETING_PENDING_TTL + 1));
        $this->assertSame('', get_user_meta(self::USER, MPU_RETURN_GREETING_PENDING_META, true));
    }

    public function test_concurrent_visit_loses_compare_and_swap(): void {
        $this->lastVisit(5 * DAY_IN_SECONDS);
        // Another request replaced the visit time between our read and write.
        $stale = (string) (self::NOW - 5 * DAY_IN_SECONDS);
        $this->assertTrue(update_user_meta(self::USER, MPU_RETURN_GREETING_LAST_VISIT_META, (string) self::NOW, $stale));
        $this->assertFalse(update_user_meta(self::USER, MPU_RETURN_GREETING_LAST_VISIT_META, (string) (self::NOW + 1), $stale));
    }

    public function test_instruction_uses_ghost_bucket_and_days(): void {
        $dynamic = [
            'greeting_return' => ['3d' => ['{days_since_visit}日分の不在に軽く触れる']],
        ];
        $text = mpu_return_greeting_pick_instruction($dynamic, ['bucket' => '3d', 'days' => 4]);
        $this->assertStringContainsString('4日ぶり', $text);
        $this->assertStringContainsString('4日分の不在', $text);
    }

    public function test_ghost_without_bucket_has_no_instruction(): void {
        $dynamic = ['greeting_return' => ['3d' => ['x']]];
        $this->assertNull(mpu_return_greeting_pick_instruction($dynamic, ['bucket' => '90d', 'days' => 120]));
    }
    public function test_pending_flag_is_only_for_the_admin_and_does_not_claim(): void {
        $GLOBALS['_mpu_test_current_user_id'] = self::USER;
        $this->lastVisit(4 * DAY_IN_SECONDS);
        mpu_return_greeting_record_visit(self::USER, self::NOW);

        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $this->assertFalse(mpu_return_greeting_has_pending(self::NOW));

        $GLOBALS['_mpu_test_current_user_can'] = true;
        $this->assertTrue(mpu_return_greeting_has_pending(self::NOW));
        $this->assertTrue(mpu_return_greeting_has_pending(self::NOW), 'peeking leaves it in place');
        $this->assertFalse(mpu_return_greeting_has_pending(self::NOW + MPU_RETURN_GREETING_PENDING_TTL + 1));

        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $GLOBALS['_mpu_test_current_user_id'] = 0;
    }
    public function test_reservation_made_during_sleep_survives_until_morning(): void {
        // 02:00: the page loads in sleep mode, so no startup line claims the greeting.
        $this->lastVisit(8 * DAY_IN_SECONDS);
        $this->assertSame('7d', mpu_return_greeting_record_visit(self::USER, self::NOW));

        // 09:00: the next visit is under a day after the night one and must not
        // drop the reservation; the first opening after waking claims it.
        $morning = self::NOW + 7 * HOUR_IN_SECONDS;
        $this->assertNull(mpu_return_greeting_record_visit(self::USER, $morning));
        $this->assertSame(['bucket' => '7d', 'days' => 8], mpu_return_greeting_claim(self::USER, $morning));
    }
}
