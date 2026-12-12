<?php

use PHPUnit\Framework\TestCase;

/**
 * Phase 5B tests (Spec §5.4.4):
 * - award_line fallback chain (award_line -> comments.title_award_default -> built-in)
 * - multi-title highest-tier + "more" single-line merge
 * - POST /grimoire/titles/ack under per-user lock (unknown ignored, idempotent, no-store)
 * - GET /grimoire/dungeon/state pending_announcements / pending_announcement
 * - mpu_grimoire_get_admin_title_context() & mpu_resolve_system_prompt() visitor parity with zero blank lines
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoirePhase5bTest extends TestCase {
    private function bootStack(): void {
        if (!function_exists('trailingslashit')) {
            function trailingslashit($value) {
                return rtrim((string) $value, '/\\') . '/';
            }
        }
        if (!function_exists('wp_salt')) {
            function wp_salt($scheme = 'auth') {
                return 'mpu-5b-salt-' . $scheme;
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
                return true;
            }
        }
        if (!function_exists('get_user_meta')) {
            function get_user_meta($user_id, $key = '', $single = false) {
                $uid = (int) $user_id;
                $store = $GLOBALS['_mpu_test_user_meta'][$uid] ?? [];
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
                $GLOBALS['_mpu_test_user_meta'][(int) $user_id][$key] = $value;
                return true;
            }
        }
        if (!function_exists('delete_user_meta')) {
            function delete_user_meta($user_id, $key) {
                unset($GLOBALS['_mpu_test_user_meta'][(int) $user_id][$key]);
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
                return [];
            }
        }

        $GLOBALS['_mpu_test_transients'] = [];
        $GLOBALS['_mpu_test_options'] = [];
        $GLOBALS['_mpu_test_user_meta'] = [];
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $GLOBALS['_mpu_test_current_user_id'] = 1;
        $GLOBALS['_mpu_test_site_posts'] = 0;
        $GLOBALS['_mpu_test_site_comments'] = 0;
        $_SERVER['REMOTE_ADDR'] = '127.0.0.1';

        update_option('mp_ukagaka', [
            'current_personality' => 'Frieren',
            'ai_enabled'          => false,
            'ai_language'         => 'ja',
            'admin_nickname'      => 'ホリック',
        ]);

        require_once MPU_TESTS_ROOT . '/tests/support/rest-chat-harness.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/response-normalizer.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-grimoire.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-dungeon.php';
        require_once MPU_TESTS_ROOT . '/includes/core/grimoire-progress-functions.php';
        require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-grimoire.php';
    }

    public function test_award_line_fallback_chain_and_multi_title_highest_tier_merge(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_titles('Frieren');
        $this->assertIsArray($catalog);

        // 1. Direct award_line from Frieren titles.json.
        $first = $catalog['titles'][0];
        $this->assertSame('first_expedition', $first['id']);
        $this->assertNotEmpty($first['award_line']);
        $this->assertSame($first['award_line'], mpu_grimoire_resolve_title_award_line($first, $catalog));

        // 2. Fallback to comments.title_award_default (%s) when award_line is empty.
        $noDirect = $first;
        $noDirect['award_line'] = '';
        $this->assertSame(
            '『遺跡の旅人』の称号を手に入れたみたいだね。',
            mpu_grimoire_resolve_title_award_line($noDirect, $catalog)
        );

        // 3. Fallback to built-in PHP default when comments.title_award_default is also missing.
        $bareCatalog = $catalog;
        $bareCatalog['comments'] = [];
        $this->assertSame(
            '『遺跡の旅人』の称号を手に入れたみたいだね。',
            mpu_grimoire_resolve_title_award_line($noDirect, $bareCatalog)
        );

        // 4. Single title announcement has no "more" suffix.
        $single = mpu_grimoire_build_title_announcement(['first_expedition'], $catalog);
        $this->assertIsArray($single);
        $this->assertSame(['first_expedition'], $single['title_ids']);
        $this->assertSame('first_expedition', $single['primary_id']);
        $this->assertSame('', $single['more_line']);
        $this->assertSame($first['award_line'], $single['full_line']);

        // 5. Same condition type picks highest min even if titles.json order were reversed.
        $reversedCatalog = $catalog;
        $reversedCatalog['titles'] = array_reverse($catalog['titles']);
        $sameType = mpu_grimoire_build_title_announcement(['chronicler_10', 'chronicler_100'], $reversedCatalog);
        $this->assertSame('chronicler_100', $sameType['primary_id']);
        $this->assertCount(2, $sameType['title_ids']);
        $this->assertStringContainsString('百篇の書記官', $sameType['full_line']);
        $this->assertStringContainsString('ほかにも称号が増えたみたいだね', $sameType['full_line']);

        // 6. Cross-category multiple titles pick latest in titles.json order + append one "more" line.
        $multi = mpu_grimoire_build_title_announcement(
            ['chronicler_10', 'chronicler_100', 'five_year_journey', 'ten_year_journey', 'unknown_id'],
            $catalog
        );
        $this->assertSame('ten_year_journey', $multi['primary_id']);
        $this->assertSame(4, $multi['count']);
        $this->assertSame(['chronicler_10', 'chronicler_100', 'five_year_journey', 'ten_year_journey'], $multi['title_ids']);
        $this->assertStringContainsString('十年の記憶', $multi['full_line']);
        $this->assertStringContainsString('ほかにも称号が増えたみたいだね', $multi['full_line']);

        // 7. Rejects invalid award_line containing HTML angle brackets.
        $raw = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/titles.json'), true);
        $raw['titles'][0]['award_line'] = '<script>alert(1)</script>';
        $this->assertNull(mpu_normalize_personality_titles($raw, 'Frieren'));
    }

    public function test_titles_ack_endpoint_lock_idempotency_and_state_pending_payload(): void {
        $this->bootStack();
        $controller = new MPU_REST_Grimoire();

        // Seed two unlocked pending titles in user_meta.
        mpu_grimoire_save_titles_state(1, 'Frieren', [
            'equipped_title_id'     => '',
            'unlocked'              => [
                'chronicler_10'     => ['unlocked_at' => 1000],
                'five_year_journey' => ['unlocked_at' => 1000],
            ],
            'pending_announcements' => ['chronicler_10', 'five_year_journey'],
        ]);

        // 1. Non-admin & missing nonce rejected with no-store.
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $r401 = $controller->ack_grimoire_titles(new WP_REST_Request(
            ['title_ids' => ['chronicler_10']],
            ['X-WP-Nonce' => 'valid-rest-nonce']
        ));
        $this->assertSame(401, $r401->get_status());
        $this->assertSame('no-store', $r401->headers['Cache-Control'] ?? null);

        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $r403 = $controller->ack_grimoire_titles(new WP_REST_Request(
            ['title_ids' => ['chronicler_10']],
            ['X-WP-Nonce' => 'bad-nonce']
        ));
        $this->assertSame(403, $r403->get_status());

        // 2. GET /dungeon/state exposes pending_announcements + merged pending_announcement.
        $stateRes = $controller->get_dungeon_state(new WP_REST_Request([], ['X-WP-Nonce' => 'valid-rest-nonce']));
        $stateData = $stateRes->get_data()['state'];
        $this->assertCount(2, $stateData['pending_announcements']);
        $this->assertSame('five_year_journey', $stateData['pending_announcement']['primary_id']);
        $this->assertSame(['chronicler_10', 'five_year_journey'], $stateData['pending_announcement']['title_ids']);

        // 3. Holding the per-user lock causes 409 progress_busy without mutating pending_announcements.
        $now = time();
        $held = MPU_Atomic_Lock::acquire('mpu_dng_lock_prog_u1', ['token' => 'ext', 'expires_at' => $now + 60], $now);
        $this->assertNotNull($held);
        try {
            $busy = $controller->ack_grimoire_titles(new WP_REST_Request(
                ['title_ids' => ['chronicler_10']],
                ['X-WP-Nonce' => 'valid-rest-nonce']
            ));
            $this->assertSame(409, $busy->get_status());
            $this->assertSame('progress_busy', $busy->get_data()['code']);
        } finally {
            MPU_Atomic_Lock::release_by_raw('mpu_dng_lock_prog_u1', $held['raw']);
        }

        // 4. Partial ACK removes specified ID, ignores unknown ID, keeps un-acked ID.
        $ack1 = $controller->ack_grimoire_titles(new WP_REST_Request(
            ['title_ids' => ['chronicler_10', 'nonexistent_title']],
            ['X-WP-Nonce' => 'valid-rest-nonce']
        ));
        $this->assertSame(200, $ack1->get_status());
        $this->assertSame('no-store', $ack1->headers['Cache-Control'] ?? null);
        $this->assertSame(['five_year_journey'], $ack1->get_data()['remaining']);

        // 5. Final ACK + idempotent repeat leaves empty pending list and null pending_announcement.
        $ack2 = $controller->ack_grimoire_titles(new WP_REST_Request(
            ['title_ids' => ['five_year_journey']],
            ['X-WP-Nonce' => 'valid-rest-nonce']
        ));
        $this->assertSame(200, $ack2->get_status());
        $this->assertSame([], $ack2->get_data()['remaining']);

        $ackRepeat = $controller->ack_grimoire_titles(new WP_REST_Request(
            ['title_ids' => ['five_year_journey']],
            ['X-WP-Nonce' => 'valid-rest-nonce']
        ));
        $this->assertSame(200, $ackRepeat->get_status());
        $this->assertSame([], $ackRepeat->get_data()['remaining']);

        $stateAfter = $controller->get_dungeon_state(new WP_REST_Request([], ['X-WP-Nonce' => 'valid-rest-nonce']))->get_data()['state'];
        $this->assertSame([], $stateAfter['pending_announcements']);
        $this->assertNull($stateAfter['pending_announcement']);
    }

    public function test_admin_title_context_and_resolve_system_prompt_visitor_parity(): void {
        $this->bootStack();

        // Load core prompt helpers and personality-loader (already required by harness or load cleanly).
        if (!function_exists('mpu_get_admin_profile_prompt_variables')) {
            function mpu_get_admin_profile_prompt_variables($mpu_opt = null, $is_admin_audience = null) {
                $is_admin = null === $is_admin_audience ? mpu_is_admin_audience() : (bool) $is_admin_audience;
                return [
                    'admin_name'     => $is_admin ? 'ホリック' : '管理人',
                    'admin_nickname' => $is_admin ? 'ホリック' : '管理人',
                    'admin_birthday' => '',
                ];
            }
        }
        if (!function_exists('mpu_is_admin_audience')) {
            function mpu_is_admin_audience() {
                return !empty($GLOBALS['_mpu_test_is_user_logged_in']) && !empty($GLOBALS['_mpu_test_current_user_can']);
            }
        }
        if (!function_exists('mpu_render_prompt_template')) {
            function mpu_render_prompt_template($template, $variables) {
                foreach ($variables as $k => $v) {
                    $template = str_replace('{{' . $k . '}}', (string) $v, $template);
                }
                return $template;
            }
        }
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-loader.php';

        // 1. Unequipped admin -> empty string.
        $this->assertSame('', mpu_grimoire_get_admin_title_context(1, 'Frieren', true));

        // 2. Equip first_expedition for admin user 1.
        mpu_grimoire_save_titles_state(1, 'Frieren', [
            'equipped_title_id'     => 'first_expedition',
            'unlocked'              => ['first_expedition' => ['unlocked_at' => 1000]],
            'pending_announcements' => [],
        ]);
        $ctx = mpu_grimoire_get_admin_title_context(1, 'Frieren', true);
        $this->assertStringContainsString('遺跡の旅人', $ctx);
        $this->assertStringContainsString('初めて迷宮の区画を踏破した証', $ctx);
        $this->assertStringContainsString('話題に関係する時だけ', $ctx);

        // 3. Non-admin audience (visitor / cron diary) -> ALWAYS empty string even when user 1 has an equipped title!
        $this->assertSame('', mpu_grimoire_get_admin_title_context(1, 'Frieren', false));

        // 4. Title no longer in titles.json -> empty string.
        mpu_grimoire_save_titles_state(1, 'Frieren', [
            'equipped_title_id'     => 'removed_legacy_title',
            'unlocked'              => ['removed_legacy_title' => ['unlocked_at' => 1000]],
            'pending_announcements' => [],
        ]);
        $this->assertSame('', mpu_grimoire_get_admin_title_context(1, 'Frieren', true));

        // Re-equip valid title for prompt integration test.
        mpu_grimoire_save_titles_state(1, 'Frieren', [
            'equipped_title_id'     => 'first_expedition',
            'unlocked'              => ['first_expedition' => ['unlocked_at' => 1000]],
            'pending_announcements' => [],
        ]);

        $opt = mpu_get_option();

        // 5. Admin system prompt includes expanded title context AND preserves admin_name/admin_nickname.
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $adminPrompt = mpu_resolve_system_prompt('Frieren', $opt, 'フリーレン');
        $this->assertStringContainsString('遺跡の旅人', $adminPrompt);
        $this->assertStringContainsString('初めて迷宮の区画を踏破した証', $adminPrompt);
        $this->assertStringContainsString('ホリック', $adminPrompt);
        $this->assertStringNotContainsString('{{admin_title_context}}', $adminPrompt);

        // 6. Visitor / cron system prompt strips {{admin_title_context}} cleanly with ZERO extra blank lines!
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $visitorPrompt = mpu_resolve_system_prompt('Frieren', $opt, 'フリーレン');
        $this->assertStringNotContainsString('遺跡の旅人', $visitorPrompt);
        $this->assertStringNotContainsString('称号', $visitorPrompt);
        $this->assertStringNotContainsString('{{admin_title_context}}', $visitorPrompt);
        $this->assertStringContainsString("- 管理人の誕生日は**〇**月**〇**日\n\n## 魔法収集の嗜好", $visitorPrompt);
        $this->assertStringNotContainsString("- 管理人の誕生日は**〇**月**〇**日\n\n\n## 魔法収集の嗜好", $visitorPrompt);
    }

    public function test_diary_prompt_strips_admin_title_context_placeholder(): void {
        $this->bootStack();
        if (!function_exists('current_time')) {
            function current_time($type, $gmt = 0) {
                return '2026-12-12 09:00:00';
            }
        }
        if (!function_exists('wp_date')) {
            function wp_date($format, $timestamp = null) {
                return gmdate($format, $timestamp ?? time());
            }
        }
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-loader.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/diary-functions.php';

        // Equip a title for admin user 1 to verify public diary never leaks it either.
        mpu_grimoire_save_titles_state(1, 'Frieren', [
            'equipped_title_id'     => 'first_expedition',
            'unlocked'              => ['first_expedition' => ['unlocked_at' => 1000]],
            'pending_announcements' => [],
        ]);

        // 1. Unauthenticated cron diary run.
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $cronDiary = mpu_get_diary_prompt('Frieren');
        $this->assertIsArray($cronDiary);
        $this->assertStringNotContainsString('{{admin_title_context}}', $cronDiary['prompt']);
        $this->assertStringNotContainsString('遺跡の旅人', $cronDiary['prompt']);
        $this->assertStringContainsString("- 管理人の誕生日は**〇**月**〇**日\n\n## 魔法収集の嗜好", $cronDiary['prompt']);
        $this->assertStringNotContainsString("- 管理人の誕生日は**〇**月**〇**日\n\n\n## 魔法収集の嗜好", $cronDiary['prompt']);

        // 2. Manual admin-triggered diary run must still exclude equipped title and raw placeholder.
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $adminDiary = mpu_get_diary_prompt('Frieren');
        $this->assertStringNotContainsString('{{admin_title_context}}', $adminDiary['prompt']);
        $this->assertStringNotContainsString('遺跡の旅人', $adminDiary['prompt']);
    }
}
