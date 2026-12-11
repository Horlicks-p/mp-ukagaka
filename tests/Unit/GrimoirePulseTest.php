<?php

use PHPUnit\Framework\TestCase;

/**
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoirePulseTest extends TestCase {
    private function load(bool $slimstat = false): MPU_Test_Grimoire {
        $GLOBALS['_mpu_grimoire_slimstat'] = $slimstat;
        require_once MPU_TESTS_ROOT . '/tests/support/grimoire-pulse-harness.php';
        return new MPU_Test_Grimoire();
    }

    public function test_public_route_and_rate_limit_precede_data_access(): void {
        $controller = $this->load();
        $controller->register_routes();
        [$namespace, $route, $args] = $GLOBALS['_mpu_grimoire_route'];
        $this->assertSame('mp-ukagaka/v1', $namespace);
        $this->assertSame('/grimoire/pulse', $route);
        $this->assertSame('GET', $args['methods']);
        $this->assertSame('__return_true', $args['permission_callback']);
        $GLOBALS['_mpu_grimoire_limit'] = new WP_REST_Response(['code' => 'limited'], 429);
        $this->assertSame($GLOBALS['_mpu_grimoire_limit'], $controller->get_pulse());
        $this->assertSame(['grimoire_pulse', 12, 60], $GLOBALS['_mpu_grimoire_rate']);
        $this->assertArrayNotHasKey('_mpu_grimoire_post_args', $GLOBALS);
    }

    public function test_site_report_excludes_private_counts_and_caches_for_one_minute(): void {
        $controller = $this->load();
        $GLOBALS['_mpu_grimoire_posts'] = [(object) ['post_date_gmt' => gmdate('Y-m-d H:i:s', time() - 2 * DAY_IN_SECONDS - 300)]];
        $response = $controller->get_pulse();
        $this->assertSame(['source' => 'site', 'posts' => 312, 'comments' => 1450, 'days_since_post' => 2], $response->data);
        $this->assertSame('publish', $GLOBALS['_mpu_grimoire_post_args']['post_status']);
        $this->assertFalse($GLOBALS['_mpu_grimoire_post_args']['has_password']);
        $this->assertSame(['status' => 'approve', 'post_status' => 'publish', 'count' => true], $GLOBALS['_mpu_grimoire_comment_args']);
        $this->assertSame(60, $GLOBALS['_mpu_test_transient_expirations']['mpu_grimoire_site_pulse_v1']);
        $this->assertSame('no-store', $response->headers['Cache-Control']);
        $GLOBALS['_mpu_grimoire_posts'] = [];
        $this->assertSame($response->data, $controller->get_pulse()->data);
    }

    public function test_site_without_posts_has_explicit_no_post_sentinel(): void {
        $this->assertSame(-1, $this->load()->get_pulse()->data['days_since_post']);
    }

    public function test_live_report_only_returns_three_integers_and_is_not_globally_cached(): void {
        $controller = $this->load(true);
        $GLOBALS['_mpu_grimoire_results'] = ['1,234', '2', '0', '9', '8', '7'];
        $this->assertSame(['source' => 'slimstat', 'online' => 1234, 'pages' => 2, 'countries' => 0], $controller->get_pulse()->data);
        $this->assertSame(['source' => 'slimstat', 'online' => 9, 'pages' => 8, 'countries' => 7], $controller->get_pulse()->data);
        $this->assertSame([
            '[slimstat f="live" w="users"]', '[slimstat f="live" w="pages"]', '[slimstat f="live" w="countries"]',
            '[slimstat f="live" w="users"]', '[slimstat f="live" w="pages"]', '[slimstat f="live" w="countries"]',
        ], $GLOBALS['_mpu_grimoire_calls']);
        $this->assertSame([], $GLOBALS['_mpu_test_transients']);
    }

    /** @dataProvider reportErrors */
    public function test_failed_report_does_not_masquerade_as_zero($value): void {
        $controller = $this->load(true);
        $GLOBALS['_mpu_grimoire_results'] = ['3', $value];
        $this->assertSame(['source' => 'unavailable'], $controller->get_pulse()->data);
    }

    public static function reportErrors(): array {
        return [['<!-- SlimStat error -->'], ['<b>3</b>'], [''], ['[slimstat f="live" w="pages"]'], ['__throw__']];
    }

    /** @dataProvider formattedCounts */
    public function test_count_parser_preserves_zero_and_rejects_malformed_or_overflowing_counts($input, $expected): void {
        $this->assertSame($expected, $this->load()->parse($input));
    }

    public static function formattedCounts(): array {
        return [
            ['0', 0], [' 123 ', 123], ['1,234,567', 1234567], ['1.234', 1234], ["1\u{00a0}234", 1234],
            ['1&nbsp;234', 1234], ['1&#8239;234', 1234], [strval(PHP_INT_MAX), PHP_INT_MAX],
            [strval(PHP_INT_MAX) . '0', null], ['-1', null], ['1.2', null], ['3 people', null],
            ['12,34', null], ['<script>5</script>', null], [[], null], [null, null],
        ];
    }
}
