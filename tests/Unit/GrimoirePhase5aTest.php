<?php

use PHPUnit\Framework\TestCase;

/**
 * Phase 5A tests: official admin user_meta save, single active run lock, lost-response dedup
 * across subsequent runs, LLM-disabled official settlement, expired/reset/user/character/catalog
 * rejection, titles.json + site achievements, and zero-LLM cur_page=10 rendering.
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoirePhase5aTest extends TestCase {
    private function bootStack(array $optionOverrides = []): void {
        if (!function_exists('trailingslashit')) {
            function trailingslashit($value) {
                return rtrim((string) $value, '/\\') . '/';
            }
        }
        if (!function_exists('wp_salt')) {
            function wp_salt($scheme = 'auth') {
                return 'mpu-5a-salt-' . $scheme;
            }
        }
        if (!function_exists('home_url')) {
            function home_url($path = '') {
                return 'https://example.test/' . ltrim((string) $path, '/');
            }
        }
        if (!function_exists('wp_verify_nonce')) {
            function wp_verify_nonce($nonce, $action = -1) {
                return ($nonce === 'valid-rest-nonce' && $action === 'wp_rest') ? 1 : false;
            }
        }
        if (!function_exists('wp_cache_delete')) {
            function wp_cache_delete($key, $group = '') {
                $GLOBALS['_mpu_test_cache_deletes'][] = [$key, $group];
                if ('user_meta' === $group) {
                    unset($GLOBALS['_mpu_test_user_meta_cache'][(int) $key]);
                }
                return true;
            }
        }
        if (!function_exists('get_user_meta')) {
            function get_user_meta($user_id, $key = '', $single = false) {
                $uid = (int) $user_id;
                if (!array_key_exists($uid, $GLOBALS['_mpu_test_user_meta_cache'])) {
                    $GLOBALS['_mpu_test_user_meta_cache'][$uid] = $GLOBALS['_mpu_test_user_meta'][$uid] ?? [];
                }
                $store = $GLOBALS['_mpu_test_user_meta_cache'][$uid];
                if ('' === $key) {
                    return $store;
                }
                if (!array_key_exists($key, $store)) {
                    return $single ? '' : [];
                }
                return $single ? $store[$key] : [$store[$key]];
            }
        }
        if (!function_exists('update_user_meta')) {
            function update_user_meta($user_id, $key, $value) {
                $uid = (int) $user_id;
                $GLOBALS['_mpu_test_user_meta'][$uid][$key] = $value;
                unset($GLOBALS['_mpu_test_user_meta_cache'][$uid]);
                return true;
            }
        }
        if (!function_exists('delete_user_meta')) {
            function delete_user_meta($user_id, $key) {
                $uid = (int) $user_id;
                unset($GLOBALS['_mpu_test_user_meta'][$uid][$key]);
                unset($GLOBALS['_mpu_test_user_meta_cache'][$uid]);
                return true;
            }
        }
        if (!function_exists('wp_count_posts')) {
            function wp_count_posts($type = 'post') {
                return (object) ['publish' => (int) ($GLOBALS['_mpu_test_site_posts'] ?? 0)];
            }
        }
        if (!function_exists('get_comments')) {
            function get_comments($args = []) {
                return (int) ($GLOBALS['_mpu_test_site_comments'] ?? 0);
            }
        }
        if (!function_exists('get_posts')) {
            function get_posts($args = []) {
                if (empty($GLOBALS['_mpu_test_oldest_post_gmt'])) {
                    return [];
                }
                return [(object) ['post_date_gmt' => $GLOBALS['_mpu_test_oldest_post_gmt']]];
            }
        }
        if (!function_exists('admin_url')) {
            function admin_url($path = '') {
                return 'https://example.test/wp-admin/' . ltrim((string) $path, '/');
            }
        }
        if (!function_exists('esc_html')) {
            function esc_html($text) {
                return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8');
            }
        }
        if (!function_exists('esc_attr')) {
            function esc_attr($text) {
                return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8');
            }
        }
        if (!function_exists('esc_url')) {
            function esc_url($url) {
                return (string) $url;
            }
        }
        if (!function_exists('esc_js')) {
            function esc_js($text) {
                return addslashes((string) $text);
            }
        }
        if (!function_exists('esc_html_e')) {
            function esc_html_e($text, $domain = 'default') {
                echo esc_html($text);
            }
        }
        if (!function_exists('esc_html__')) {
            function esc_html__($text, $domain = 'default') {
                return esc_html($text);
            }
        }
        if (!function_exists('number_format_i18n')) {
            function number_format_i18n($number) {
                return number_format((float) $number);
            }
        }
        if (!function_exists('wp_nonce_field')) {
            function wp_nonce_field($action = -1, $name = '_wpnonce') {
                echo '<input type="hidden" name="' . esc_attr($name) . '" value="test-nonce" />';
            }
        }
        if (!function_exists('selected')) {
            function selected($selected, $current = true) {
                if ((string) $selected === (string) $current) {
                    echo 'selected="selected"';
                }
            }
        }
        if (!function_exists('checked')) {
            function checked($checked, $current = true) {
                if ((bool) $checked === (bool) $current) {
                    echo 'checked="checked"';
                }
            }
        }

        $GLOBALS['_mpu_test_transients'] = [];
        $GLOBALS['_mpu_test_options'] = [];
        $GLOBALS['_mpu_test_user_meta'] = [];
        $GLOBALS['_mpu_test_user_meta_cache'] = [];
        $GLOBALS['_mpu_test_cache_deletes'] = [];
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $GLOBALS['_mpu_test_current_user_id'] = 1;
        $GLOBALS['_mpu_test_site_posts'] = 15;
        $GLOBALS['_mpu_test_site_comments'] = 60;
        $GLOBALS['_mpu_test_oldest_post_gmt'] = gmdate('Y-m-d H:i:s', time() - (int) (6 * 365.25 * DAY_IN_SECONDS));
        $_SERVER['REMOTE_ADDR'] = '127.0.0.1';

        update_option('mp_ukagaka', array_merge([
            'current_personality'                   => 'Frieren',
            'ai_enabled'                            => false,
            'grimoire_dungeon_enabled'              => true,
            'grimoire_dungeon_llm_enabled'          => false,
            'grimoire_dungeon_daily_llm_runs'       => 3,
            'grimoire_dungeon_admin_unlimited'      => true,
            'grimoire_dungeon_site_daily_llm_cap'   => 100,
            'grimoire_dungeon_site_concurrency_cap' => 2,
        ], $optionOverrides));

        require_once MPU_TESTS_ROOT . '/tests/support/rest-chat-harness.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/response-normalizer.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-grimoire.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-dungeon.php';
        require_once MPU_TESTS_ROOT . '/includes/core/grimoire-progress-functions.php';
        require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-grimoire.php';
    }

    private function adminHeaders(): array {
        return [
            'X-WP-Nonce'          => 'valid-rest-nonce',
            'X-MPU-Session-Token' => mpu_generate_session_token(),
        ];
    }

    private function startOfficial(MPU_REST_Grimoire $controller, int $seed = 2): array {
        $filter = static function () use ($seed) {
            return $seed;
        };
        add_filter('mpu_grimoire_dungeon_start_seed', $filter, 10, 1);
        try {
            $res = $controller->start_dungeon_run(new WP_REST_Request(
                ['region_id' => 'ruins'],
                $this->adminHeaders(),
                '/mp-ukagaka/v1/grimoire/dungeon/start'
            ));
        } finally {
            remove_filter('mpu_grimoire_dungeon_start_seed', $filter, 10);
        }
        $this->assertSame(200, $res->get_status());
        $this->assertSame('no-store', $res->headers['Cache-Control'] ?? null);
        return $res->get_data();
    }

    private function fullClearStepsSeed2(): array {
        return [
            ['node_id' => 'b1_entry', 'action' => 'rest'],
            ['node_id' => 'b1_alcove', 'action' => 'observe'],
            ['node_id' => 'b2_hall', 'action' => 'step_back'],
            ['node_id' => 'b2_stairs', 'action' => 'open'],
            ['node_id' => 'b3_camp', 'action' => 'complete'],
        ];
    }

    public function test_non_admin_and_missing_nonce_are_rejected_with_no_store(): void {
        $this->bootStack();
        $controller = new MPU_REST_Grimoire();

        // Logged out -> 401.
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $r1 = $controller->get_dungeon_state(new WP_REST_Request([], ['X-WP-Nonce' => 'valid-rest-nonce']));
        $this->assertSame(401, $r1->get_status());
        $this->assertSame('no-store', $r1->headers['Cache-Control'] ?? null);

        // Logged in subscriber (not manage_options) -> 403.
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $r2 = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => 'x.y',
            'steps_log' => [],
        ], ['X-WP-Nonce' => 'valid-rest-nonce']));
        $this->assertSame(403, $r2->get_status());
        $this->assertSame('no-store', $r2->headers['Cache-Control'] ?? null);

        // Logged in admin without valid WP REST nonce -> 403.
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $r3 = $controller->get_dungeon_state(new WP_REST_Request());
        $this->assertSame(403, $r3->get_status());
        $r4 = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => 'x.y',
            'steps_log' => [],
        ], ['X-WP-Nonce' => 'wrong-nonce']));
        $this->assertSame(403, $r4->get_status());
    }

    public function test_official_start_and_settle_work_with_llm_disabled_and_retry_survives_next_run(): void {
        $this->bootStack(['ai_enabled' => false, 'grimoire_dungeon_llm_enabled' => false]);
        $controller = new MPU_REST_Grimoire();

        // 1. Official /start succeeds even with LLM completely disabled.
        $runA = $this->startOfficial($controller, 2);
        $this->assertTrue($runA['official']);
        $this->assertFalse($runA['llm_enabled']);

        // 2. Settle Run A via /progress (full clear seed 2).
        $settleReqA = new WP_REST_Request([
            'run_token' => $runA['run_token'],
            'steps_log' => $this->fullClearStepsSeed2(),
            'reason'    => 'complete',
        ], $this->adminHeaders(), '/mp-ukagaka/v1/grimoire/progress');
        $resA = $controller->settle_dungeon_progress($settleReqA);
        $dataA = $resA->get_data();

        $this->assertSame(200, $resA->get_status());
        $this->assertSame('no-store', $resA->headers['Cache-Control'] ?? null);
        $this->assertFalse($dataA['already_settled']);
        $this->assertSame('completed', $dataA['receipt']['status']);
        $this->assertSame(1, $dataA['state']['completed_runs']);
        $this->assertSame(1, $dataA['state']['total_runs']);
        $this->assertContains('corridor_pass', $dataA['state']['checkpoint_keys']);
        $this->assertContains('b3_camp', $dataA['state']['completed_landmarks']);
        $this->assertNotEmpty($dataA['receipt']['short_log']);
        // Titles unlocked: first_expedition (completed_runs >= 1) + ruins_pioneer + site titles.
        $this->assertContains('first_expedition', $dataA['state']['unlocked_titles']);
        $this->assertContains('ruins_pioneer', $dataA['state']['unlocked_titles']);
        $this->assertContains('chronicler_10', $dataA['state']['unlocked_titles']);
        $this->assertContains('hearth_keeper', $dataA['state']['unlocked_titles']);
        $this->assertContains('five_year_journey', $dataA['state']['unlocked_titles']);

        // 3. Open Run B (active_run_id changes to B and revision is 1).
        $runB = $this->startOfficial($controller, 5);
        $this->assertNotSame($runA['run_id'], $runB['run_id']);

        // 4. Lost-response retry for Run A STILL returns Run A's receipt (NOT rejected by active_run_id === B!).
        $retryA = $controller->settle_dungeon_progress($settleReqA);
        $retryData = $retryA->get_data();
        $this->assertSame(200, $retryA->get_status());
        $this->assertTrue($retryData['already_settled']);
        $this->assertSame($dataA['receipt']['gold'], $retryData['receipt']['gold']);
        $this->assertSame(1, $retryData['state']['completed_runs'], 'Retry must not double-count completion');
    }

    public function test_dual_tab_new_run_supersedes_unsettled_run_and_prevents_double_spend(): void {
        $this->bootStack();
        $controller = new MPU_REST_Grimoire();

        // Tab 1 starts Run A (gold = 50, active_run_id = A).
        $runA = $this->startOfficial($controller, 5);
        // Tab 2 starts Run B BEFORE Tab 1 settles (active_run_id becomes B).
        $runB = $this->startOfficial($controller, 5);

        // Tab 1 tries to settle Run A (appraise -20G) -> rejected 409 run_superseded!
        $resA = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $runA['run_token'],
            'steps_log' => [['node_id' => 'b1_entry', 'action' => 'appraise']],
        ], $this->adminHeaders()));
        $this->assertSame(409, $resA->get_status());
        $this->assertSame('run_superseded', $resA->get_data()['code']);

        // Tab 2 settles Run B cleanly -> succeeds once (gold = 30).
        $resB = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $runB['run_token'],
            'steps_log' => [['node_id' => 'b1_entry', 'action' => 'appraise']],
        ], $this->adminHeaders()));
        $this->assertSame(200, $resB->get_status());
        $this->assertSame(30, $resB->get_data()['state']['gold']);
        $this->assertSame(1, $resB->get_data()['state']['total_runs']);
        // Retreated run with 0 completed_runs must NOT unlock first_expedition (Spec §3.3).
        $this->assertNotContains('first_expedition', $resB->get_data()['state']['unlocked_titles']);
    }

    public function test_reset_expired_account_switch_character_switch_and_catalog_hash_rejections(): void {
        $this->bootStack();
        $controller = new MPU_REST_Grimoire();
        $catalog = mpu_load_personality_dungeon('Frieren', false);

        // 1. Reset invalidates pre-reset token (reset_generation mismatch -> 409).
        $preReset = $this->startOfficial($controller, 2);
        $resetProg = mpu_grimoire_reset_official_progress(1, 'Frieren', $catalog);
        $this->assertIsArray($resetProg);
        $this->assertSame(1, $resetProg['reset_generation']);

        $resReset = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $preReset['run_token'],
            'steps_log' => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $this->adminHeaders()));
        $this->assertSame(409, $resReset->get_status());
        $this->assertSame('reset_generation_mismatch', $resReset->get_data()['code']);

        // 2. Expired token -> 400 expired_run_token.
        $freshRun = $this->startOfficial($controller, 2);
        $expiredResult = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $freshRun['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'rest']],
            'retreat',
            $freshRun['expires_at'] + 10
        );
        $this->assertInstanceOf(WP_Error::class, $expiredResult);
        $this->assertSame('expired_run_token', $expiredResult->get_error_code());

        // 3. Account switch (different user_id) -> 403 token_user_mismatch.
        $wrongUser = mpu_grimoire_settle_official_run(
            999,
            $catalog,
            $freshRun['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'rest']]
        );
        $this->assertInstanceOf(WP_Error::class, $wrongUser);
        $this->assertSame('token_user_mismatch', $wrongUser->get_error_code());

        // 4. Character switch (catalog for another personality) -> invalid_run_token.
        $otherCharCatalog = $catalog;
        $otherCharCatalog['personality'] = 'Asuna';
        $wrongChar = mpu_grimoire_settle_official_run(
            1,
            $otherCharCatalog,
            $freshRun['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'rest']]
        );
        $this->assertInstanceOf(WP_Error::class, $wrongChar);
        $this->assertSame('invalid_run_token', $wrongChar->get_error_code());

        // 5. catalog_hash changed -> catalog_mismatch.
        $changedCatalog = $catalog;
        $changedCatalog['catalog_hash'] = 'ffffffffffffffff';
        $wrongHash = mpu_grimoire_settle_official_run(
            1,
            $changedCatalog,
            $freshRun['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'rest']]
        );
        $this->assertInstanceOf(WP_Error::class, $wrongHash);
        $this->assertSame('catalog_mismatch', $wrongHash->get_error_code());
    }

    public function test_titles_equip_and_admin_panel_renders_four_sections_without_llm(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $titles = mpu_load_personality_titles('Frieren');
        $this->assertIsArray($titles);
        $this->assertGreaterThanOrEqual(10, count($titles['titles']));

        // Locked title cannot be equipped; unlocked site title can be equipped.
        $progress = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        mpu_grimoire_evaluate_titles(1, 'Frieren', $progress);
        $this->assertFalse(mpu_grimoire_equip_title(1, 'Frieren', 'first_expedition'));
        $this->assertTrue(mpu_grimoire_equip_title(1, 'Frieren', 'five_year_journey'));
        $this->assertSame('五年の旅路', mpu_grimoire_get_equipped_title_name(1, 'Frieren'));

        // Render cur_page=10 admin panel and verify all 4 sections + quota status render cleanly.
        $base_name = 'mp-ukagaka/options.php';
        ob_start();
        require MPU_TESTS_ROOT . '/options/options-page-grimoire.php';
        $html = ob_get_clean();

        $this->assertStringContainsString('冒險者狀態卡', $html);
        $this->assertStringContainsString('民間魔法圖鑑', $html);
        $this->assertStringContainsString('稱號牆', $html);
        $this->assertStringContainsString('最近 10 輪短旅記', $html);
        $this->assertStringContainsString('迷宮探索設定與重置', $html);
        $this->assertStringContainsString('100 / 100', $html);
        $this->assertStringContainsString('五年の旅路', $html);
    }

    public function test_lock_refreshes_stale_user_meta_cache_so_old_settlement_cannot_overwrite_reset(): void {
        $this->bootStack();
        $controller = new MPU_REST_Grimoire();
        $catalog = mpu_load_personality_dungeon('Frieren', false);

        // Start Run A at reset_generation=0 and warm request-local user_meta cache.
        $runA = $this->startOfficial($controller, 2);
        $cached = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $this->assertSame(0, $cached['reset_generation']);
        $this->assertArrayHasKey(1, $GLOBALS['_mpu_test_user_meta_cache']);

        // Simulate another concurrent PHP process resetting user_meta directly in DB to generation=2
        // without invalidating this request's stale object cache.
        $GLOBALS['_mpu_test_user_meta'][1][MPU_GRIMOIRE_PROGRESS_META_KEY]['personalities']['Frieren']['reset_generation'] = 2;
        $GLOBALS['_mpu_test_user_meta'][1][MPU_GRIMOIRE_PROGRESS_META_KEY]['personalities']['Frieren']['revision'] = 5;
        $GLOBALS['_mpu_test_user_meta'][1][MPU_GRIMOIRE_PROGRESS_META_KEY]['personalities']['Frieren']['active_run_id'] = '';

        // Stale cache still holds generation=0 before settlement acquires the lock.
        $this->assertSame(0, $GLOBALS['_mpu_test_user_meta_cache'][1][MPU_GRIMOIRE_PROGRESS_META_KEY]['personalities']['Frieren']['reset_generation']);

        $res = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $runA['run_token'],
            'steps_log' => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $this->adminHeaders()));

        $this->assertSame(409, $res->get_status());
        $this->assertSame('reset_generation_mismatch', $res->get_data()['code']);
        // DB generation must remain 2 (never overwritten back to 0/1).
        $this->assertSame(2, $GLOBALS['_mpu_test_user_meta'][1][MPU_GRIMOIRE_PROGRESS_META_KEY]['personalities']['Frieren']['reset_generation']);
        $this->assertContains([1, 'user_meta'], $GLOBALS['_mpu_test_cache_deletes']);
    }

    public function test_per_user_lock_serializes_multi_personality_progress_and_titles_writes(): void {
        $this->bootStack();
        $frierenCatalog = mpu_load_personality_dungeon('Frieren', false);
        $asunaCatalog = $frierenCatalog;
        $asunaCatalog['personality'] = 'Asuna';

        // Seed unlocked title for Frieren first.
        $initial = mpu_grimoire_get_progress(1, 'Frieren', $frierenCatalog);
        mpu_grimoire_evaluate_titles(1, 'Frieren', $initial);
        $this->assertTrue(mpu_grimoire_equip_title(1, 'Frieren', 'five_year_journey'));

        // Hold the shared per-user lock for user 1.
        $now = time();
        $held = MPU_Atomic_Lock::acquire(
            'mpu_dng_lock_prog_u1',
            ['token' => 'external-holder', 'expires_at' => $now + 60],
            $now
        );
        $this->assertNotNull($held);

        try {
            // Another personality for the SAME user must be blocked by the per-user lock.
            $asunaStart = mpu_grimoire_start_official_run(1, $asunaCatalog, 'ruins', 2, 7200, $now);
            $this->assertInstanceOf(WP_Error::class, $asunaStart);
            $this->assertSame('progress_busy', $asunaStart->get_error_code());

            // Equipping a title or resetting progress on Frieren must also respect the same per-user lock.
            $this->assertFalse(mpu_grimoire_equip_title(1, 'Frieren', 'chronicler_10', $now));
            $this->assertSame('five_year_journey', mpu_grimoire_get_titles_state(1, 'Frieren')['equipped_title_id']);
            $busyReset = mpu_grimoire_reset_official_progress(1, 'Frieren', $frierenCatalog, $now);
            $this->assertInstanceOf(WP_Error::class, $busyReset);
            $this->assertSame('progress_busy', $busyReset->get_error_code());
        } finally {
            MPU_Atomic_Lock::release_by_raw('mpu_dng_lock_prog_u1', $held['raw']);
        }

        // Once released, both personalities persist cleanly in the shared user_meta without clobbering each other.
        $fRun = mpu_grimoire_start_official_run(1, $frierenCatalog, 'ruins', 2, 7200, $now);
        $aRun = mpu_grimoire_start_official_run(1, $asunaCatalog, 'ruins', 5, 7200, $now);
        $this->assertIsArray($fRun);
        $this->assertIsArray($aRun);
        $stored = $GLOBALS['_mpu_test_user_meta'][1][MPU_GRIMOIRE_PROGRESS_META_KEY]['personalities'];
        $this->assertSame($fRun['run_id'], $stored['Frieren']['active_run_id']);
        $this->assertSame($aRun['run_id'], $stored['Asuna']['active_run_id']);
        $this->assertTrue(mpu_grimoire_equip_title(1, 'Frieren', 'chronicler_10', $now));
        $this->assertSame('chronicler_10', mpu_grimoire_get_titles_state(1, 'Frieren')['equipped_title_id']);
    }

    public function test_phase_4c_three_region_key_chain_site_quiz_and_b10_title_unlock(): void {
        $this->bootStack();
        $controller = new MPU_REST_Grimoire();
        $fixture = json_decode(file_get_contents(MPU_TESTS_ROOT . '/tests/fixtures/dungeon-replay-vectors.json'), true);

        // Helper to start any official region with a deterministic seed.
        $startRegion = function (string $regionId, int $seed) use ($controller): WP_REST_Response {
            $filter = static function () use ($seed) {
                return $seed;
            };
            add_filter('mpu_grimoire_dungeon_start_seed', $filter, 10, 1);
            try {
                return $controller->start_dungeon_run(new WP_REST_Request(
                    ['region_id' => $regionId],
                    $this->adminHeaders(),
                    '/mp-ukagaka/v1/grimoire/dungeon/start'
                ));
            } finally {
                remove_filter('mpu_grimoire_dungeon_start_seed', $filter, 10);
            }
        };

        // 1. Locked regions cannot be started before acquiring their prerequisite key.
        $lockedCorridor = $startRegion('corridor', 11);
        $this->assertSame(403, $lockedCorridor->get_status());
        $this->assertSame('region_locked', $lockedCorridor->get_data()['code']);

        // 2. Clear B1-B3 (ruins) -> obtains corridor_pass.
        $runRuins = $startRegion('ruins', 2)->get_data();
        $resRuins = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $runRuins['run_token'],
            'steps_log' => $this->fullClearStepsSeed2(),
            'reason'    => 'complete',
        ], $this->adminHeaders()));
        $this->assertSame(200, $resRuins->get_status());
        $this->assertContains('corridor_pass', $resRuins->get_data()['state']['checkpoint_keys']);

        // 3. Clear B4-B6 (corridor) -> obtains archive_key + unlocks corridor_walker title.
        $corridorVec = null;
        foreach ($fixture['replay_scenarios'] as $sc) {
            if ('corridor_b4_b6_clear_with_lantern_spell' === $sc['name']) {
                $corridorVec = $sc;
                break;
            }
        }
        $this->assertNotNull($corridorVec);
        $corridorSteps = $corridorVec['steps_log'];
        // Without warm_lantern in this run, use feel_way at b4_lantern_room.
        $corridorSteps[1] = ['node_id' => 'b4_lantern_room', 'action' => 'feel_way'];

        $runCorridor = $startRegion('corridor', 11)->get_data();
        $this->assertArrayNotHasKey('quiz', $runCorridor);
        $resCorridor = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $runCorridor['run_token'],
            'steps_log' => $corridorSteps,
            'reason'    => 'complete',
        ], $this->adminHeaders()));
        $this->assertSame(200, $resCorridor->get_status());
        $this->assertContains('archive_key', $resCorridor->get_data()['state']['checkpoint_keys']);
        $this->assertContains('corridor_walker', $resCorridor->get_data()['state']['unlocked_titles']);

        // 4. Start B7-B10 (archive) with public posts -> /start attaches dynamic site quiz & signs quiz_answer.
        $runArchiveRes = $startRegion('archive', 17);
        $this->assertSame(200, $runArchiveRes->get_status());
        $runArchive = $runArchiveRes->get_data();
        $this->assertIsArray($runArchive['quiz'] ?? null);
        $this->assertCount(2, $runArchive['quiz']['choices']);
        $correctChoice = $runArchive['quiz']['correct_choice'];

        // Build archive steps using the signed quiz's correct answer + 2 ineffective guardian attacks + read_together.
        $archiveVec = null;
        foreach ($fixture['replay_scenarios'] as $sc) {
            if ('archive_b7_b10_quiz_correct_and_noncombat_ending' === $sc['name']) {
                $archiveVec = $sc;
                break;
            }
        }
        $archiveSteps = $archiveVec['steps_log'];
        $archiveSteps[1] = ['node_id' => 'b7_keeper_desk', 'action' => $correctChoice];

        // Verify /narrate rejects attack_guardian sub-step as non_narratable_step while accepting quiz step.
        $privateCat = mpu_load_personality_dungeon('Frieren', true);
        $payload = mpu_dungeon_verify_run_token($runArchive['run_token']);
        $this->assertSame($correctChoice, $payload['quiz_answer']);
        $quizNarCtx = mpu_dungeon_resolve_step_for_narration(
            $privateCat,
            'archive',
            17,
            $payload['initial_state'],
            array_slice($archiveSteps, 0, 2),
            1,
            'ja',
            ['quiz_answer' => $payload['quiz_answer']]
        );
        $this->assertIsArray($quizNarCtx);
        $this->assertSame('quiz_correct', $quizNarCtx['outcome_id']);

        $attackNarErr = mpu_dungeon_resolve_step_for_narration(
            $privateCat,
            'archive',
            17,
            $payload['initial_state'],
            array_slice($archiveSteps, 0, 6),
            5,
            'ja',
            ['quiz_answer' => $payload['quiz_answer']]
        );
        $this->assertInstanceOf(WP_Error::class, $attackNarErr);
        $this->assertSame('non_narratable_step', $attackNarErr->get_error_code());

        // Settle archive run -> grants eternal_warm_tea, completes b10_sanctum, unlocks deepest_reader title.
        $resArchive = $controller->settle_dungeon_progress(new WP_REST_Request([
            'run_token' => $runArchive['run_token'],
            'steps_log' => $archiveSteps,
            'reason'    => 'complete',
        ], $this->adminHeaders()));
        $this->assertSame(200, $resArchive->get_status());
        $archiveState = $resArchive->get_data()['state'];
        $this->assertContains('eternal_warm_tea', $archiveState['folk_spells']);
        $this->assertContains('b10_sanctum', $archiveState['completed_landmarks']);
        $this->assertContains('deepest_reader', $archiveState['unlocked_titles']);
        $this->assertSame(10, $archiveState['max_floor']);

        // 5. Start archive with ZERO public posts -> /start omits quiz and falls back cleanly to normal encounter!
        $GLOBALS['_mpu_test_site_posts'] = 0;
        $GLOBALS['_mpu_test_oldest_post_gmt'] = '';
        $runNoPostsRes = $startRegion('archive', 17);
        $this->assertSame(200, $runNoPostsRes->get_status());
        $runNoPosts = $runNoPostsRes->get_data();
        $this->assertArrayNotHasKey('quiz', $runNoPosts);
        $noPostsPayload = mpu_dungeon_verify_run_token($runNoPosts['run_token']);
        $this->assertArrayNotHasKey('quiz_answer', $noPostsPayload);
    }
}
