<?php

use PHPUnit\Framework\TestCase;

/**
 * Phase 6C tests (Spec v0.2 §8, §11, §12 & Appendix B.4):
 * - All 11 elites carry private lore + prompt_hint stripped from public catalog (same catalog_hash)
 * - Elite avoid stays fixed_only BEFORE quota/concurrency lease (0 LLM calls, 0 quota)
 * - Elite victory (first clear + revisit) and rescued invoke LLM with ONLY enemy_name, lore, outcome, first_clear, scene_hint (no level numbers)
 * - Guardrails: demon_echo = 記憶の残響 (not resurrection); replica = 複製体 (never 残響); rescued = Frieren-led safe retreat (never defeat/struggle)
 * - Graceful degradation on llm_disabled, quota cap, timeout/WP_Error, malformed output + per-step dedup caching
 * - Official rescued run settled via /progress before /narrate still narrates cleanly
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoirePhase6cTest extends TestCase {
    private function bootStack(array $optionOverrides = []): void {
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
                return 'mpu-6c-salt-' . $scheme;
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
                $http_args = apply_filters('http_request_args', ['timeout' => 90], 'http://127.0.0.1:11434/api/chat');
                $GLOBALS['_mpu_test_llm_calls'][] = [
                    'provider'       => $provider,
                    'system_prompt'  => $system_prompt,
                    'user_prompt'    => $user_prompt,
                    'language'       => $language,
                    'tools_disabled' => !empty($GLOBALS['_mpu_test_tools_disabled']),
                    'http_timeout'   => $http_args['timeout'] ?? null,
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
        $GLOBALS['_mpu_test_llm_calls'] = [];
        $GLOBALS['_mpu_test_llm_queue'] = [];
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
        $GLOBALS['_mpu_test_current_user_id'] = 0;
        $_SERVER['REMOTE_ADDR'] = '127.0.0.1';

        update_option('mp_ukagaka', array_merge([
            'current_personality'                   => 'Frieren',
            'ai_enabled'                            => true,
            'llm_provider'                          => 'ollama',
            'ai_provider'                           => 'ollama',
            'ai_language'                           => 'ja',
            'grimoire_dungeon_enabled'              => true,
            'grimoire_dungeon_llm_enabled'          => true,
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

    private function expForLevel(int $level): int {
        return 50 * $level * ($level - 1);
    }

    private function sessionHeaders(): array {
        return ['X-MPU-Session-Token' => mpu_generate_session_token()];
    }

    public function test_all_eleven_elites_have_private_lore_and_prompt_hint_stripped_from_public(): void {
        $this->bootStack();

        $public = mpu_load_personality_dungeon('Frieren', false);
        $private = mpu_load_personality_dungeon('Frieren', true);
        $this->assertNotNull($public);
        $this->assertNotNull($private);
        $this->assertSame($public['catalog_hash'], $private['catalog_hash']);
        $this->assertCount(11, $public['elite_enemies']);
        $this->assertCount(11, $private['elite_enemies']);

        foreach ($public['elite_enemies'] as $pubElite) {
            $this->assertArrayNotHasKey('lore', $pubElite, "Public catalog leaked lore for {$pubElite['id']}");
            $this->assertArrayNotHasKey('prompt_hint', $pubElite, "Public catalog leaked prompt_hint for {$pubElite['id']}");
        }
        foreach ($private['elite_enemies'] as $privElite) {
            $this->assertNotEmpty(trim((string) ($privElite['lore'] ?? '')), "Missing private lore for {$privElite['id']}");
            $this->assertNotEmpty(trim((string) ($privElite['prompt_hint'] ?? '')), "Missing private prompt_hint for {$privElite['id']}");
            $this->assertLessThanOrEqual(400, mb_strlen($privElite['prompt_hint'], 'UTF-8'));
            $this->assertStringNotContainsString('封印の魔導書', $privElite['lore'] . $privElite['prompt_hint']);
            if ('lugner' === $privElite['id']) {
                $this->assertStringContainsString('かつてフェルンが速射で倒した相手だった', $privElite['prompt_hint']);
            }
        }
    }

    public function test_elite_avoid_returns_fixed_only_before_quota_and_concurrency_lease(): void {
        // Set site daily cap = 0 and concurrency cap = 0 to prove avoid returns fixed_only BEFORE checking quotas or leases.
        $this->bootStack([
            'grimoire_dungeon_site_daily_llm_cap'   => 0,
            'grimoire_dungeon_site_concurrency_cap' => 0,
            'grimoire_dungeon_daily_llm_runs'       => 0,
        ]);
        $private = mpu_load_personality_dungeon('Frieren', true);
        $controller = new MPU_REST_Grimoire();

        // 1. demon_echo (Qual, ruins seed 1) avoid -> fixed_only, 0 LLM calls, 0 quota.
        $qualToken = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => 0]);
        $qualRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $qualToken['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'avoid']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $qualRes->get_status());
        $this->assertSame('fixed_only', $qualRes->get_data()['reason']);
        $this->assertSame('', $qualRes->get_data()['line']);

        // 2. replica (frieren_replica, archive seed 0 revisit) avoid -> fixed_only, 0 LLM calls, 0 quota.
        $repToken = mpu_dungeon_issue_run_token(
            $private,
            'archive',
            0,
            [
                'gold'                => 250,
                'exp'                 => $this->expForLevel(10),
                'checkpoint_keys'     => ['corridor_pass', 'archive_key'],
                'completed_landmarks' => ['b3_camp', 'b6_sealed_door', 'b10_sanctum'],
            ],
            7200,
            null,
            ['quiz_answer' => 'opt_a']
        );
        $repRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $repToken['run_token'],
            'step_index' => 5,
            'steps_log'  => [
                ['node_id' => 'b7_library_hall', 'action' => 'read_carefully'],
                ['node_id' => 'b7_keeper_desk', 'action' => 'opt_a'],
                ['node_id' => 'b8_forbidden_shelf', 'action' => 'slip_past'],
                ['node_id' => 'b9_ancient_chamber', 'action' => 'skip'],
                ['node_id' => 'b9_tea_terrace', 'action' => 'skip'],
                ['node_id' => 'b10_mirror_hall', 'action' => 'avoid'],
            ],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $repRes->get_status());
        $this->assertSame('fixed_only', $repRes->get_data()['reason']);
        $this->assertSame('', $repRes->get_data()['line']);

        $this->assertCount(0, $GLOBALS['_mpu_test_llm_calls']);
        $this->assertSame(0, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status(mpu_get_option())['used']);
    }

    public function test_demon_echo_victory_first_clear_revisit_and_rescued_facts_and_guardrails(): void {
        $this->bootStack();
        $private = mpu_load_personality_dungeon('Frieren', true);
        $controller = new MPU_REST_Grimoire();

        // 1. First victory vs Qual (ruins seed 1, Lv.3, not yet defeated).
        $tokFirst = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => $this->expForLevel(3), 'defeated_enemies' => []]);
        $GLOBALS['_mpu_test_llm_queue'] = ['記憶の残響とはいえ、ゾルトラークを落ち着いて捌けたね。'];
        $resFirst = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'    => $tokFirst['run_token'],
            'step_index'   => 0,
            'steps_log'    => [['node_id' => 'b1_entry', 'action' => 'fight']],
            'node_id'      => 'b1_entry',
            'encounter_id' => 'qual',
            'outcome_id'   => 'first_victory',
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resFirst->get_status());
        $this->assertSame('ok', $resFirst->get_data()['reason']);
        $this->assertSame('記憶の残響とはいえ、ゾルトラークを落ち着いて捌けたね。', $resFirst->get_data()['line']);

        // Inspect exact payload sent to LLM: ONLY enemy_name, lore, outcome, first_clear, scene_hint (ZERO level/gold/exp/floor!).
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);
        $callFirst = $GLOBALS['_mpu_test_llm_calls'][0];
        $payloadFirst = json_decode($callFirst['user_prompt'], true);
        $this->assertSame(['event_facts'], array_keys($payloadFirst));
        $factsFirst = $payloadFirst['event_facts'];
        $this->assertSame(['enemy_name', 'lore', 'outcome', 'first_clear', 'scene_hint'], array_keys($factsFirst));
        $this->assertSame('腐敗の賢老クヴァール', $factsFirst['enemy_name']);
        $this->assertStringContainsString('ゾルトラーク', $factsFirst['lore']);
        $this->assertSame('victory', $factsFirst['outcome']);
        $this->assertTrue($factsFirst['first_clear']);
        $this->assertNotEmpty($factsFirst['scene_hint']);
        $this->assertStringNotContainsString('required_level', $callFirst['user_prompt']);
        $this->assertStringNotContainsString('effective_level', $callFirst['user_prompt']);
        $this->assertStringNotContainsString('Lv.', $callFirst['user_prompt']);

        // Verify demon_echo system prompt guardrails (including two-person presence rule).
        $this->assertStringContainsString('記憶の残響', $callFirst['system_prompt']);
        $this->assertStringContainsString('本人の復活ではない', $callFirst['system_prompt']);
        $this->assertStringContainsString('この場に居合わせているのは相手（同行者）とフリーレンの二人だけ', $callFirst['system_prompt']);
        $this->assertStringContainsString('レベルや経験値などのゲーム数値には一切触れない', $callFirst['system_prompt']);
        $this->assertStringNotContainsString('フリーレン自身の複製体', $callFirst['system_prompt']);

        // Resending same step returns cached narration without a second LLM call.
        $resCached = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokFirst['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resCached->get_status());
        $this->assertTrue($resCached->get_data()['cached']);
        $this->assertSame('cached', $resCached->get_data()['reason']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);

        // 2. Revisit victory vs Qual (already defeated) -> first_clear === false.
        $tokRevisit = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => $this->expForLevel(5), 'defeated_enemies' => ['qual']]);
        $GLOBALS['_mpu_test_llm_queue'] = ['二度目ともなると慣れたものだね。'];
        $resRevisit = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokRevisit['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resRevisit->get_status());
        $this->assertSame('ok', $resRevisit->get_data()['reason']);
        $factsRevisit = json_decode($GLOBALS['_mpu_test_llm_calls'][1]['user_prompt'], true)['event_facts'];
        $this->assertSame('victory', $factsRevisit['outcome']);
        $this->assertFalse($factsRevisit['first_clear']);

        // 3. Rescued vs Qual (Lv.1 < Lv.3) -> outcome === rescued, first_clear === false, rescued retreat guardrail active.
        $tokRescue = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => 0, 'defeated_enemies' => []]);
        $GLOBALS['_mpu_test_llm_queue'] = ['ここは私が引き受けるよ。無理せず一度戻ろう。'];
        $resRescue = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'    => $tokRescue['run_token'],
            'step_index'   => 0,
            'steps_log'    => [['node_id' => 'b1_entry', 'action' => 'fight']],
            'node_id'      => 'b1_entry',
            'encounter_id' => 'qual',
            'outcome_id'   => 'rescued',
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resRescue->get_status());
        $this->assertSame('ok', $resRescue->get_data()['reason']);
        $callRescue = $GLOBALS['_mpu_test_llm_calls'][2];
        $factsRescue = json_decode($callRescue['user_prompt'], true)['event_facts'];
        $this->assertSame(['enemy_name', 'lore', 'outcome', 'first_clear', 'scene_hint'], array_keys($factsRescue));
        $this->assertSame('rescued', $factsRescue['outcome']);
        $this->assertFalse($factsRescue['first_clear']);
        $this->assertStringContainsString('引き上げて出直そう', $factsRescue['scene_hint']);
        $this->assertStringNotContainsString('決着', $factsRescue['scene_hint']);
        $this->assertStringContainsString('記憶の残響', $callRescue['system_prompt']);
        $this->assertStringContainsString('敵は倒しておらず', $callRescue['system_prompt']);
        $this->assertStringContainsString('この回の探索はここで終わり', $callRescue['system_prompt']);
        $this->assertStringContainsString('この場に居合わせているのは相手（同行者）とフリーレンの二人だけ', $callRescue['system_prompt']);
        $this->assertStringContainsString('フリーレンが主導して落ち着いて撤退させた', $callRescue['system_prompt']);
        $this->assertStringContainsString('敗北・苦戦', $callRescue['system_prompt']);
    }

    public function test_frieren_replica_narrates_with_replica_guardrails_and_forbids_echo_term(): void {
        $this->bootStack();
        $private = mpu_load_personality_dungeon('Frieren', true);
        $controller = new MPU_REST_Grimoire();

        $stepsToReplica = [
            ['node_id' => 'b7_library_hall', 'action' => 'read_carefully'],
            ['node_id' => 'b7_keeper_desk', 'action' => 'opt_a'],
            ['node_id' => 'b8_forbidden_shelf', 'action' => 'slip_past'],
            ['node_id' => 'b9_ancient_chamber', 'action' => 'skip'],
            ['node_id' => 'b9_tea_terrace', 'action' => 'skip'],
            ['node_id' => 'b10_mirror_hall', 'action' => 'fight'],
        ];

        // 1. Victory vs frieren_replica (Lv.15, first clear).
        $tokWin = mpu_dungeon_issue_run_token(
            $private,
            'archive',
            0,
            [
                'gold'                => 300,
                'exp'                 => $this->expForLevel(15),
                'checkpoint_keys'     => ['corridor_pass', 'archive_key'],
                'completed_landmarks' => ['b3_camp', 'b6_sealed_door', 'b10_sanctum'],
                'defeated_enemies'    => [],
            ],
            7200,
            null,
            ['quiz_answer' => 'opt_a']
        );
        $GLOBALS['_mpu_test_llm_queue'] = ['二人で向き合えば、私の複製体だって越えられるんだね。'];
        $resWin = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'    => $tokWin['run_token'],
            'step_index'   => 5,
            'steps_log'    => $stepsToReplica,
            'node_id'      => 'b10_mirror_hall',
            'encounter_id' => 'frieren_replica',
            'outcome_id'   => 'first_victory',
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resWin->get_status());
        $this->assertSame('ok', $resWin->get_data()['reason']);

        $callWin = $GLOBALS['_mpu_test_llm_calls'][0];
        $factsWin = json_decode($callWin['user_prompt'], true)['event_facts'];
        $this->assertSame(['enemy_name', 'lore', 'outcome', 'first_clear', 'scene_hint'], array_keys($factsWin));
        $this->assertSame('フリーレンの複製体', $factsWin['enemy_name']);
        $this->assertSame('victory', $factsWin['outcome']);
        $this->assertTrue($factsWin['first_clear']);
        $this->assertStringContainsString('複製体', $factsWin['lore']);
        $this->assertStringContainsString('フリーレン自身の複製体', $callWin['system_prompt']);
        $this->assertStringContainsString('「残響」や「記憶の残響」とは決して呼ばない', $callWin['system_prompt']);
        $this->assertStringNotContainsString('古代魔法が再現した「記憶の残響」であり', $callWin['system_prompt']);

        // 2. Rescued vs frieren_replica (Lv.14) AFTER official /progress settlement has already completed.
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $GLOBALS['_mpu_test_current_user_id'] = 1;
        $now = time();
        $prog = mpu_grimoire_get_progress(1, 'Frieren', $private);
        $prog['exp'] = $this->expForLevel(14);
        $prog['checkpoint_keys'] = ['corridor_pass', 'archive_key'];
        $prog['completed_landmarks'] = ['b3_camp', 'b6_sealed_door', 'b10_sanctum'];
        mpu_grimoire_save_progress(1, 'Frieren', $prog);

        $officialStart = mpu_grimoire_start_official_run(1, $private, 'archive', 0, 7200, $now, ['quiz_answer' => 'opt_a']);
        $this->assertIsArray($officialStart);
        $settled = mpu_grimoire_settle_official_run(1, $private, $officialStart['run_token'], $stepsToReplica, 'rescued', $now);
        $this->assertIsArray($settled);
        $this->assertSame('rescued', $settled['receipt']['status']);

        $GLOBALS['_mpu_test_llm_queue'] = ['自分の複製体はさすがに厄介だね。ここは私に任せて一度戻ろう。'];
        $resRescue = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'    => $officialStart['run_token'],
            'step_index'   => 5,
            'steps_log'    => $stepsToReplica,
            'node_id'      => 'b10_mirror_hall',
            'encounter_id' => 'frieren_replica',
            'outcome_id'   => 'rescued',
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resRescue->get_status());
        $this->assertSame('ok', $resRescue->get_data()['reason']);
        $callRescue = $GLOBALS['_mpu_test_llm_calls'][1];
        $factsRescue = json_decode($callRescue['user_prompt'], true)['event_facts'];
        $this->assertSame('rescued', $factsRescue['outcome']);
        $this->assertFalse($factsRescue['first_clear']);
        $this->assertStringContainsString('引き上げて出直そう', $factsRescue['scene_hint']);
        $this->assertStringNotContainsString('残響', $factsRescue['scene_hint']);
        $this->assertStringContainsString('フリーレン自身の複製体', $callRescue['system_prompt']);
        $this->assertStringContainsString('「残響」や「記憶の残響」とは決して呼ばない', $callRescue['system_prompt']);
        $this->assertStringContainsString('敵は倒しておらず', $callRescue['system_prompt']);
        $this->assertStringContainsString('この回の探索はここで終わり', $callRescue['system_prompt']);
        $this->assertStringContainsString('フリーレンが主導して落ち着いて撤退させた', $callRescue['system_prompt']);
    }

    public function test_elite_llm_disabled_returns_llm_disabled(): void {
        $this->bootStack(['grimoire_dungeon_llm_enabled' => false]);
        $private = mpu_load_personality_dungeon('Frieren', true);
        $controller = new MPU_REST_Grimoire();
        $tok1 = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => $this->expForLevel(3)]);
        $resDisabled = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tok1['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resDisabled->get_status());
        $this->assertSame('llm_disabled', $resDisabled->get_data()['reason']);
        $this->assertSame('', $resDisabled->get_data()['line']);
        $this->assertCount(0, $GLOBALS['_mpu_test_llm_calls']);
    }

    public function test_elite_llm_quota_provider_error_and_invalid_output_degrade_gracefully(): void {
        // 1. Site daily cap reached (cap=3: 1 ok, 1 provider_error, 1 invalid_output, 4th hits site_daily_cap).
        $this->bootStack(['grimoire_dungeon_site_daily_llm_cap' => 3]);
        $private = mpu_load_personality_dungeon('Frieren', true);
        $controller = new MPU_REST_Grimoire();

        // Provider timeout / WP_Error -> provider_error, cached on retry (no double call/quota).
        $tokErr = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => $this->expForLevel(3)]);
        $GLOBALS['_mpu_test_llm_queue'] = [new WP_Error('http_request_failed', 'Operation timed out')];
        $resErr = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokErr['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resErr->get_status());
        $this->assertSame('provider_error', $resErr->get_data()['reason']);
        $this->assertSame('', $resErr->get_data()['line']);

        $resErrRetry = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokErr['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resErrRetry->get_status());
        $this->assertTrue($resErrRetry->get_data()['cached']);
        $this->assertSame('provider_error', $resErrRetry->get_data()['reason']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);

        // Malformed Markdown/HTML output -> invalid_output, cached on retry.
        $tokBad = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => 0]);
        $GLOBALS['_mpu_test_llm_queue'] = ["# 強敵討伐\n- 不正な箇条書き"];
        $resBad = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokBad['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resBad->get_status());
        $this->assertSame('invalid_output', $resBad->get_data()['reason']);
        $this->assertSame('', $resBad->get_data()['line']);

        $resBadRetry = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokBad['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertTrue($resBadRetry->get_data()['cached']);
        $this->assertSame('invalid_output', $resBadRetry->get_data()['reason']);
        $this->assertCount(2, $GLOBALS['_mpu_test_llm_calls']);

        // 3rd call fills site daily cap (3/3), 4th hits site_daily_cap with 0 additional LLM calls.
        $tokOk = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => $this->expForLevel(3)]);
        $GLOBALS['_mpu_test_llm_queue'] = ['これが三回目の生成だよ。'];
        $resOk = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokOk['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame('ok', $resOk->get_data()['reason']);
        $this->assertCount(3, $GLOBALS['_mpu_test_llm_calls']);

        $tokCap = mpu_dungeon_issue_run_token($private, 'ruins', 1, ['gold' => 50, 'exp' => $this->expForLevel(3)]);
        $resCap = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $tokCap['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'fight']],
        ], $this->sessionHeaders()));
        $this->assertSame(200, $resCap->get_status());
        $this->assertSame('site_daily_cap', $resCap->get_data()['reason']);
        $this->assertSame('', $resCap->get_data()['line']);
        $this->assertCount(3, $GLOBALS['_mpu_test_llm_calls']);
    }
}
