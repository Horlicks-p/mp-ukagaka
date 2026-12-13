<?php

use PHPUnit\Framework\TestCase;

/**
 * Phase 6A tests (Spec v0.2 §11 & §12):
 * - Elite catalog validation (region rate sum <= 100, rate=0 fixed boss, optional first_clear_spell_id,
 *   no title ID dependency, private lore/prompt_hint stripping, non-elite catalog_hash preservation)
 * - drop_sources random isolation + Qual first clear / revisit / already-owned duplicate compensation
 * - Effective Lv. & rescued immediate termination (extra_steps rejected, short travelogue, no completed_runs)
 * - Admin vs visitor /dungeon/start initial_state snapshot & official settlement + elite_qual title + reset
 * - /grimoire/narrate returns fixed_only BEFORE quota/lease on elite steps in 6A + max_nodes = count(plan)
 * - Admin comment spells_complete ID-set check (Codex B.2) & priority above archive_clear
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoirePhase6aTest extends TestCase {
    private function bootStack(): void {
        if (!function_exists('mpu_load_personality_emoji_config')) {
            function mpu_load_personality_emoji_config($id = null) {
                $manifestPath = MPU_TESTS_ROOT . '/ghost/' . $id . '/manifest.json';
                if (!file_exists($manifestPath)) {
                    return [];
                }
                $manifest = json_decode(file_get_contents($manifestPath), true);
                return $manifest['emoji'] ?? [];
            }
        }
        if (!function_exists('trailingslashit')) {
            function trailingslashit($value) {
                return rtrim((string) $value, '/\\') . '/';
            }
        }
        if (!function_exists('wp_salt')) {
            function wp_salt($scheme = 'auth') {
                return 'mpu-6a-salt-' . $scheme;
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
                return (object) ['publish' => 0];
            }
        }
        if (!function_exists('get_comments')) {
            function get_comments($args = []) {
                return 0;
            }
        }
        if (!function_exists('get_posts')) {
            function get_posts($args = []) {
                return [];
            }
        }
        if (!function_exists('mpu_get_current_provider')) {
            function mpu_get_current_provider($options = null) {
                return is_array($options) ? (string) ($options['llm_provider'] ?? $options['ai_provider'] ?? 'ollama') : 'ollama';
            }
        }
        if (!function_exists('mpu_get_provider_api_key')) {
            function mpu_get_provider_api_key($provider, $options = null) {
                return 'ollama' === $provider ? '' : 'test-key';
            }
        }
        if (!function_exists('mpu_without_llm_tools')) {
            function mpu_without_llm_tools(callable $callback) {
                $GLOBALS['_mpu_test_tools_disabled'] = true;
                try {
                    return $callback();
                } finally {
                    $GLOBALS['_mpu_test_tools_disabled'] = false;
                }
            }
        }
        if (!function_exists('mpu_call_ai_api')) {
            function mpu_call_ai_api($provider, $api_key, $system_prompt, $user_prompt, $language, $mpu_opt = null, $max_tokens = null) {
                $GLOBALS['_mpu_test_llm_calls'][] = [
                    'provider'      => $provider,
                    'system_prompt' => $system_prompt,
                    'user_prompt'   => $user_prompt,
                    'language'      => $language,
                ];
                if (!empty($GLOBALS['_mpu_test_llm_queue'])) {
                    $next = array_shift($GLOBALS['_mpu_test_llm_queue']);
                    return is_callable($next) ? $next() : $next;
                }
                return 'まあ、こんなものかな。';
            }
        }

        $GLOBALS['_mpu_test_transients'] = [];
        $GLOBALS['_mpu_test_options'] = [];
        $GLOBALS['_mpu_test_user_meta'] = [];
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $GLOBALS['_mpu_test_current_user_id'] = 1;
        $_SERVER['REMOTE_ADDR'] = '127.0.0.1';

        update_option('mp_ukagaka', [
            'current_personality'          => 'Frieren',
            'ai_enabled'                   => true,
            'llm_provider'                 => 'ollama',
            'ai_provider'                  => 'ollama',
            'ai_language'                  => 'ja',
            'grimoire_dungeon_enabled'     => true,
            'grimoire_dungeon_llm_enabled' => true,
        ]);

        require_once MPU_TESTS_ROOT . '/tests/support/rest-chat-harness.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/response-normalizer.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-grimoire.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-dungeon.php';
        require_once MPU_TESTS_ROOT . '/includes/core/grimoire-progress-functions.php';
        require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-grimoire.php';
    }

    public function test_elite_catalog_validation_rate_sum_hash_isolation_and_private_stripping(): void {
        $this->bootStack();
        $raw = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/dungeon.json'), true);

        // 1. Public catalog strips lore and prompt_hint; private retains both; hash matches.
        $public = mpu_normalize_personality_dungeon($raw, 'Frieren', false);
        $private = mpu_normalize_personality_dungeon($raw, 'Frieren', true);
        $this->assertNotNull($public);
        $this->assertNotNull($private);
        $this->assertSame($public['catalog_hash'], $private['catalog_hash']);
        $this->assertArrayNotHasKey('lore', $public['elite_enemies'][0]);
        $this->assertArrayNotHasKey('prompt_hint', $public['elite_enemies'][0]);
        $this->assertNotEmpty($private['elite_enemies'][0]['lore']);
        $this->assertArrayHasKey('prompt_hint', $private['elite_enemies'][0]);
        $this->assertSame('smug_nod.png', $public['elite_enemies'][0]['emotion']['victory']);

        // 2. Single rates valid (60 + 50) but region sum > 100 must fail validation (Codex B.1).
        $overSum = $raw;
        $overSum['elite_enemies'][0]['rate'] = 60;
        $second = $raw['elite_enemies'][0];
        $second['id'] = 'qual_clone';
        $second['rate'] = 50;
        $overSum['elite_enemies'][] = $second;
        $this->assertNull(mpu_normalize_personality_dungeon($overSum, 'Frieren', false));

        // 3. rate=0 (fixed boss) + omitted first_clear_spell_id (Solitär style) validate cleanly; T=0 never crashes RNG.
        $fixedOnly = $raw;
        foreach ($fixedOnly['elite_enemies'] as &$fixedElite) {
            $fixedElite['rate'] = 0;
        }
        unset($fixedElite);
        unset($fixedOnly['elite_enemies'][0]['first_clear_spell_id']);
        $normFixed = mpu_normalize_personality_dungeon($fixedOnly, 'Frieren', false);
        $this->assertNotNull($normFixed);
        $this->assertNull($normFixed['elite_enemies'][0]['first_clear_spell_id']);
        for ($s = 0; $s < 20; $s++) {
            $gen = mpu_dungeon_generate_plan($normFixed, 'ruins', $s);
            $this->assertNotNull($gen);
            foreach ($gen['plan'] as $node) {
                $this->assertNotSame('elite', $node['kind'], 'rate=0 enemy must never enter random pool');
            }
        }

        // 4. Non-elite character: omitted drop_sources and explicit ["random"] produce identical hash.
        $nonEliteImplicit = $raw;
        unset($nonEliteImplicit['elite_enemies']);
        // Also remove conditional fixed_elite node b10_mirror_hall since elite_enemies is stripped.
        $nonEliteImplicit['regions'][2]['path'] = array_values(array_filter(
            $nonEliteImplicit['regions'][2]['path'],
            static function ($node) {
                return empty($node['fixed_elite']);
            }
        ));
        $nonEliteImplicit['folk_spells'] = array_values(array_filter($raw['folk_spells'], static function ($sp) {
            return !isset($sp['drop_sources']) || !in_array('elite', (array) $sp['drop_sources'], true);
        }));
        foreach ($nonEliteImplicit['folk_spells'] as &$sp) {
            unset($sp['drop_sources']);
        }
        unset($sp);
        $nonEliteExplicit = $nonEliteImplicit;
        foreach ($nonEliteExplicit['folk_spells'] as &$sp2) {
            $sp2['drop_sources'] = ['random'];
        }
        unset($sp2);
        $catImp = mpu_normalize_personality_dungeon($nonEliteImplicit, 'Frieren', false);
        $catExp = mpu_normalize_personality_dungeon($nonEliteExplicit, 'Frieren', false);
        $this->assertNotNull($catImp);
        $this->assertNotNull($catExp);
        $this->assertSame($catImp['catalog_hash'], $catExp['catalog_hash']);

        // 5. dungeon.json contains zero title references and loads independently of titles.json.
        $this->assertStringNotContainsString('first_clear_title_id', json_encode($raw, JSON_UNESCAPED_UNICODE));
        $this->assertNull(mpu_normalize_personality_titles(['bad' => true], 'Frieren'));
        $this->assertNotNull(mpu_load_personality_dungeon('Frieren', false));

        // 6. Elite reward upper bound (<= 5000) boundary checks for both gold and EXP.
        $atCap = $raw;
        $atCap['elite_enemies'][0]['reward'] = ['gold' => [0, 5000], 'exp' => [0, 5000]];
        $this->assertNotNull(mpu_normalize_personality_dungeon($atCap, 'Frieren', false));

        $overGold = $raw;
        $overGold['elite_enemies'][0]['reward']['gold'] = [0, 5001];
        $this->assertNull(mpu_normalize_personality_dungeon($overGold, 'Frieren', false));

        $overExp = $raw;
        $overExp['elite_enemies'][0]['reward']['exp'] = [0, 5001];
        $this->assertNull(mpu_normalize_personality_dungeon($overExp, 'Frieren', false));

        $negGold = $raw;
        $negGold['elite_enemies'][0]['reward']['gold'] = [-1, 10];
        $this->assertNull(mpu_normalize_personality_dungeon($negGold, 'Frieren', false));
    }

    public function test_official_start_settlement_rescue_victory_title_and_reset(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $this->assertNotNull($catalog);
        $controller = new MPU_REST_Grimoire();

        // 1. Visitor /start signs sanitized exp & defeated_enemies into initial_state without writing user_meta.
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $visRes = $controller->start_dungeon_run(new WP_REST_Request([
            'region_id'        => 'ruins',
            'gold'             => 80,
            'exp'              => 350,
            'owned_spells'     => ['rust_removal', 'bogus_spell'],
            'defeated_enemies' => ['qual', 'bogus_enemy'],
        ], ['X-MPU-Session-Token' => mpu_generate_session_token()]));
        $this->assertSame(200, $visRes->get_status());
        $visData = $visRes->get_data();
        $this->assertFalse($visData['official']);
        $this->assertSame(350, $visData['initial_state']['exp']);
        $this->assertSame(['qual'], $visData['initial_state']['defeated_enemies']);
        $this->assertSame(['rust_removal'], $visData['initial_state']['folk_spells']);
        $this->assertSame([], $GLOBALS['_mpu_test_user_meta']);

        // 2. Admin Lv.1 fights Qual (seed 1) -> rescued immediately, completed_runs=0, short_log mentions Qual, no defeat recorded.
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $now = 1797070000;
        $startRescue = mpu_grimoire_start_official_run(1, $catalog, 'ruins', 1, 7200, $now);
        $this->assertIsArray($startRescue);
        $this->assertSame(0, $startRescue['initial_state']['exp']);
        $this->assertSame([], $startRescue['initial_state']['defeated_enemies']);

        $settledRescue = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $startRescue['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'fight']],
            'rescued',
            $now + 10
        );
        $this->assertIsArray($settledRescue);
        $this->assertSame('rescued', $settledRescue['receipt']['status']);
        $this->assertSame('qual', $settledRescue['receipt']['rescued_by_enemy_id']);
        $this->assertStringContainsString('腐敗の賢老クヴァール', $settledRescue['receipt']['short_log']);
        $this->assertStringContainsString('助けられて帰還した', $settledRescue['receipt']['short_log']);
        $this->assertSame(0, $settledRescue['state']['completed_runs']);
        $this->assertSame([], $settledRescue['state']['defeated_enemies']);

        // 3. Raise admin EXP to 300 (Lv.3), start seed 1 -> fight Qual -> victory + mini_alarm_clock + elite_qual title!
        $prog = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $prog['exp'] = 300;
        mpu_grimoire_save_progress(1, 'Frieren', $prog);

        $startWin = mpu_grimoire_start_official_run(1, $catalog, 'ruins', 1, 7200, $now + 20);
        $this->assertIsArray($startWin);
        $this->assertSame(300, $startWin['initial_state']['exp']);

        $settledWin = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $startWin['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'fight']],
            'retreat',
            $now + 30
        );
        $this->assertIsArray($settledWin);
        $this->assertSame(['qual' => 1], $settledWin['receipt']['defeated_enemies']);
        $this->assertContains('mini_alarm_clock', $settledWin['receipt']['found_spells']);
        $this->assertSame(0, $settledWin['state']['monsters_defeated'], 'Elite defeat must not increment monsters_defeated');
        $this->assertSame(1, $settledWin['state']['defeated_enemies']['qual']['count']);
        $this->assertSame($now + 30, $settledWin['state']['defeated_enemies']['qual']['first_defeated_at']);
        $this->assertContains('elite_qual', $settledWin['state']['unlocked_titles']);
        $this->assertSame('elite_qual', $settledWin['title_announcement']['primary_id']);
        $this->assertStringContainsString('腐敗を討つ者', $settledWin['title_announcement']['full_line']);

        // 4. Duplicate retry of settled run returns cached receipt without incrementing defeat count.
        $retryWin = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $startWin['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'fight']],
            'retreat',
            $now + 40
        );
        $this->assertTrue($retryWin['already_settled']);
        $this->assertSame(1, $retryWin['state']['defeated_enemies']['qual']['count']);

        // 5. Reset clears defeated_enemies and elite_qual title.
        $reset = mpu_grimoire_reset_official_progress(1, 'Frieren', $catalog, $now + 50);
        $this->assertIsArray($reset);
        $this->assertSame([], $reset['defeated_enemies']);
        $titlesAfterReset = mpu_grimoire_get_titles_state(1, 'Frieren');
        $this->assertArrayNotHasKey('elite_qual', $titlesAfterReset['unlocked']);
    }

    public function test_narrate_returns_fixed_only_for_elites_before_quota_and_tracks_plan_length(): void {
        $this->bootStack();
        $private = mpu_load_personality_dungeon('Frieren', true);
        $this->assertNotNull($private);

        // Issue a signed token on seed 1 (Qual at b1_entry) with Lv.3 EXP.
        $issued = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => 300]);
        $this->assertIsArray($issued);
        $controller = new MPU_REST_Grimoire();

        // Phase 6C: Elite avoid MUST stay fixed_only BEFORE quota/lease (0 quota, 0 LLM calls);
        // elite fight (victory) now narrates via LLM and uses 1 quota unit.
        $avoidRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $issued['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'avoid']],
        ], ['X-MPU-Session-Token' => mpu_generate_session_token()]));
        $this->assertSame(200, $avoidRes->get_status());
        $avoidData = $avoidRes->get_data();
        $this->assertSame('', $avoidData['line']);
        $this->assertSame('fixed_only', $avoidData['reason']);
        $quotaBefore = MPU_REST_Grimoire::get_dungeon_site_daily_quota_status(mpu_get_option());
        $this->assertSame(0, $quotaBefore['used'], 'Elite avoid must return fixed_only before incrementing site daily LLM counter');

        $GLOBALS['_mpu_test_llm_queue'] = ['昔と比べて、魔法も随分と変わったものだね。'];
        $fightRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $issued['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], ['X-MPU-Session-Token' => mpu_generate_session_token()]));
        $this->assertSame(200, $fightRes->get_status());
        $fightData = $fightRes->get_data();
        $this->assertSame('ok', $fightData['reason']);
        $this->assertSame('昔と比べて、魔法も随分と変わったものだね。', $fightData['line']);
        $quotaAfter = MPU_REST_Grimoire::get_dungeon_site_daily_quota_status(mpu_get_option());
        $this->assertSame(1, $quotaAfter['used'], 'Elite victory narration should charge 1 site daily LLM call');

        // Verify max_nodes reflects actual plan length (6 vs 7 when conditional fixed_elite b10_mirror_hall is present).
        $gen6 = mpu_dungeon_generate_plan($private, 'archive', 17, ['quiz_answer' => 'opt_a', 'completed_landmarks' => []]);
        $step0Enc = mpu_dungeon_index_encounters($private)[$gen6['plan'][0]['encounter_id']];
        $step0Act = $step0Enc['choices'][0]['id'];

        $ctx6 = mpu_dungeon_resolve_step_for_narration(
            $private,
            'archive',
            17,
            ['gold' => 50, 'exp' => 0, 'completed_landmarks' => []],
            [['node_id' => 'b7_library_hall', 'action' => $step0Act]],
            0,
            'ja',
            ['quiz_answer' => 'opt_a']
        );
        $this->assertIsArray($ctx6);
        $this->assertSame(6, $ctx6['max_nodes']);

        $ctx7 = mpu_dungeon_resolve_step_for_narration(
            $private,
            'archive',
            17,
            ['gold' => 50, 'exp' => 0, 'completed_landmarks' => ['b10_sanctum']],
            [['node_id' => 'b7_library_hall', 'action' => $step0Act]],
            0,
            'ja',
            ['quiz_answer' => 'opt_a']
        );
        $this->assertIsArray($ctx7);
        $this->assertSame(7, $ctx7['max_nodes']);
    }

    public function test_admin_comment_spells_complete_checks_general_ids_not_count_and_outranks_archive_clear(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $titles = mpu_load_personality_titles('Frieren');
        $titles['comments']['elites_complete'] = '強敵を全て倒したね。';

        // Case 1 (Codex B.2): Owns 6 spells (5 general + 1 elite mini_alarm_clock) -> missing rust_removal!
        // Total count is 6 (same as general count), yet MUST NOT trigger spells_complete!
        $progMissingGeneral = mpu_grimoire_default_progress($catalog);
        $progMissingGeneral['total_runs'] = 10;
        $progMissingGeneral['completed_landmarks'] = ['b10_sanctum'];
        $progMissingGeneral['folk_spells'] = [
            'warm_lantern',
            'sweet_grapes',
            'dust_sweep',
            'flower_field',
            'eternal_warm_tea',
            'mini_alarm_clock',
        ];
        $comment1 = mpu_grimoire_pick_admin_comment($titles, $catalog, $progMissingGeneral);
        $this->assertSame($titles['comments']['archive_clear'], $comment1);

        // Case 2: Owns all 6 general spells (no elite defeated yet) + b10_sanctum -> triggers spells_complete (above archive_clear)!
        $progAllGeneral = $progMissingGeneral;
        $progAllGeneral['folk_spells'] = [
            'rust_removal',
            'warm_lantern',
            'sweet_grapes',
            'dust_sweep',
            'flower_field',
            'eternal_warm_tea',
        ];
        $comment2 = mpu_grimoire_pick_admin_comment($titles, $catalog, $progAllGeneral);
        $this->assertSame($titles['comments']['spells_complete'], $comment2);

        // Case 3: Defeats all elites -> triggers elites_complete (highest priority).
        $progAllElites = $progAllGeneral;
        $allDefeated = [];
        foreach ($catalog['elite_enemies'] as $el) {
            $allDefeated[$el['id']] = ['count' => 1, 'first_defeated_at' => 1000];
        }
        $progAllElites['defeated_enemies'] = $allDefeated;
        $comment3 = mpu_grimoire_pick_admin_comment($titles, $catalog, $progAllElites);
        $this->assertSame('強敵を全て倒したね。', $comment3);
    }
}
