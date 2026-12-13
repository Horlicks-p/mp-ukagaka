<?php

use PHPUnit\Framework\TestCase;

/**
 * Phase 6B tests (Spec v0.2 §3, §4, §6, §11 & §12):
 * - Full 11 elites, 16 folk spells (6 general + 10 elite), 3 nameless demon encounters, 32 titles + elites_complete comment
 * - Per-region elite isolation, Solitär across all 3 regions without first_clear_spell_id, frieren_replica never in random pool
 * - Nameless demons increment monsters_defeated, never appear on B10, max 1 per run
 * - B10 first visit (6 steps, unchanged co-reading ending) vs revisit & pre-Phase 6 legacy save (7 steps with b10_mirror_hall)
 * - Same-run dual elite victory (revolte + frieren_replica), 11/11 all_elites_defeated title priority & elites_complete admin comment
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoirePhase6bTest extends TestCase {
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
                return 'mpu-6b-salt-' . $scheme;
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

    private function expForLevel(int $level): int {
        return 50 * $level * ($level - 1);
    }

    public function test_phase_6b_catalog_completeness_spells_elites_demons_and_titles(): void {
        $this->bootStack();

        $public = mpu_load_personality_dungeon('Frieren', false);
        $private = mpu_load_personality_dungeon('Frieren', true);
        $titles = mpu_load_personality_titles('Frieren');

        $this->assertNotNull($public);
        $this->assertNotNull($private);
        $this->assertNotNull($titles);
        $this->assertSame($public['catalog_hash'], $private['catalog_hash']);

        // 16 folk spells: 5 random + 1 landmark + 10 elite.
        $this->assertCount(16, $public['folk_spells']);
        $generalIds = [];
        $eliteSpellIds = [];
        foreach ($public['folk_spells'] as $sp) {
            $sources = $sp['drop_sources'] ?? ['random'];
            if (in_array('elite', $sources, true)) {
                $eliteSpellIds[] = $sp['id'];
            } else {
                $generalIds[] = $sp['id'];
            }
        }
        $this->assertCount(6, $generalIds);
        $this->assertCount(10, $eliteSpellIds);

        // 11 elites with exact regional rate sums (14 / 54 / 42) and frieren_replica rate=0.
        $this->assertCount(11, $public['elite_enemies']);
        $regionSums = ['ruins' => 0, 'corridor' => 0, 'archive' => 0];
        $elitesById = [];
        foreach ($public['elite_enemies'] as $el) {
            $elitesById[$el['id']] = $el;
            foreach ($el['regions'] as $rid) {
                $regionSums[$rid] += (int) $el['rate'];
            }
        }
        $this->assertSame(['ruins' => 14, 'corridor' => 54, 'archive' => 42], $regionSums);
        $this->assertNull($elitesById['solitaire']['first_clear_spell_id']);
        $this->assertSame(0, $elitesById['frieren_replica']['rate']);
        $this->assertSame('replica', $elitesById['frieren_replica']['kind']);

        // Archive path contains conditional b10_mirror_hall immediately before b10_sanctum.
        $archiveRegion = null;
        foreach ($public['regions'] as $region) {
            if ('archive' === $region['id']) {
                $archiveRegion = $region;
                break;
            }
        }
        $this->assertNotNull($archiveRegion);
        $this->assertCount(7, $archiveRegion['path']);
        $this->assertSame('b10_mirror_hall', $archiveRegion['path'][5]['id']);
        $this->assertSame('frieren_replica', $archiveRegion['path'][5]['fixed_elite']);
        $this->assertSame('b10_sanctum', $archiveRegion['path'][5]['requires_landmark']);
        $this->assertSame('b10_sanctum', $archiveRegion['path'][6]['id']);

        // 3 nameless demon encounters.
        $encIndex = mpu_dungeon_index_encounters($public);
        foreach (['nameless_demon_ruins', 'nameless_demon_corridor', 'nameless_demon_archive'] as $demonId) {
            $this->assertArrayHasKey($demonId, $encIndex);
            $this->assertSame('monster', $encIndex[$demonId]['type']);
        }

        // 32 titles, elite_all_cleared last, maintainer award lines & elites_complete comment.
        $this->assertCount(32, $titles['titles']);
        $lastTitle = $titles['titles'][count($titles['titles']) - 1];
        $this->assertSame('elite_all_cleared', $lastTitle['id']);
        $this->assertSame('all_elites_defeated', $lastTitle['condition']['type']);
        $this->assertSame('勇者ヒンメルの再来', $lastTitle['name']);
        $this->assertSame(
            '……ヒンメルが生きていたら、きっと君と一緒に冒険したがっただろうね。',
            $lastTitle['award_line']
        );

        $solitaireTitle = null;
        foreach ($titles['titles'] as $t) {
            if (!empty($t['award_line'])) {
                $this->assertLessThanOrEqual(240, mb_strlen($t['award_line'], 'UTF-8'));
                $this->assertStringNotContainsString('<', $t['award_line']);
                $this->assertStringNotContainsString('>', $t['award_line']);
            }
            if ('elite_solitaire' === $t['id']) {
                $solitaireTitle = $t;
            }
        }
        $this->assertNotNull($solitaireTitle);
        $this->assertSame('魔族の天災', $solitaireTitle['name']);
        $this->assertSame(
            '『魔族の天災』か。……そのうち私よりも魔族に恐れられるようになるかもね。',
            $solitaireTitle['award_line']
        );
        $this->assertNotEmpty($titles['comments']['elites_complete'] ?? '');
    }

    public function test_phase_6b_regional_isolation_solitaire_and_nameless_demons(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $this->assertNotNull($catalog);

        $allowed = [
            'ruins'    => ['qual', 'solitaire'],
            'corridor' => ['draht', 'linie', 'lugner', 'aura', 'solitaire'],
            'archive'  => ['yun', 'hemon', 'zolida', 'revolte', 'solitaire'],
        ];

        foreach ($allowed as $regionId => $allowedIds) {
            $seen = [];
            for ($seed = 0; $seed < 400; $seed++) {
                $ctx = ('archive' === $regionId) ? ['quiz_answer' => 'opt_a'] : [];
                $gen = mpu_dungeon_generate_plan($catalog, $regionId, $seed, $ctx);
                $this->assertNotNull($gen);

                $randomElites = 0;
                $demons = 0;
                foreach ($gen['plan'] as $step) {
                    if ('elite' === $step['kind'] && empty($step['is_fixed'])) {
                        $randomElites++;
                        $this->assertContains($step['enemy_id'], $allowedIds, "Unexpected {$step['enemy_id']} in {$regionId}");
                        $this->assertNotSame('frieren_replica', $step['enemy_id']);
                        $seen[$step['enemy_id']] = true;
                    }
                    if (!empty($step['encounter_id']) && 0 === strpos($step['encounter_id'], 'nameless_demon_')) {
                        $demons++;
                        $this->assertLessThanOrEqual(9, (int) $step['floor']);
                    }
                }
                $this->assertLessThanOrEqual(1, $randomElites);
                $this->assertLessThanOrEqual(1, $demons);
            }
            $this->assertArrayHasKey('solitaire', $seen, "Solitär must appear in {$regionId}");
        }

        // Nameless demon zoltraak increments monsters_defeated; slip_past does not.
        $killRes = mpu_dungeon_replay_run(
            $catalog,
            'ruins',
            51,
            ['gold' => 50, 'exp' => 0],
            [['node_id' => 'b1_entry', 'action' => 'zoltraak']]
        );
        $this->assertIsArray($killRes);
        $this->assertSame(1, $killRes['monsters_defeated']);

        $passRes = mpu_dungeon_replay_run(
            $catalog,
            'ruins',
            51,
            ['gold' => 50, 'exp' => 0],
            [['node_id' => 'b1_entry', 'action' => 'slip_past']]
        );
        $this->assertIsArray($passRes);
        $this->assertSame(0, $passRes['monsters_defeated']);
    }

    public function test_phase_6b_solitaire_first_clear_has_no_spell_and_unlocks_title(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $this->assertNotNull($catalog);
        $now = 1797080000;

        $prog = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $prog['exp'] = $this->expForLevel(12);
        mpu_grimoire_save_progress(1, 'Frieren', $prog);

        $started = mpu_grimoire_start_official_run(1, $catalog, 'ruins', 11, 7200, $now);
        $this->assertIsArray($started);

        $settled = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $started['run_token'],
            [['node_id' => 'b1_entry', 'action' => 'fight']],
            'retreat',
            $now + 10
        );
        $this->assertIsArray($settled);
        $this->assertSame(['solitaire' => 1], $settled['receipt']['defeated_enemies']);
        $this->assertSame([], $settled['receipt']['found_spells']);
        $this->assertGreaterThanOrEqual(40, $settled['receipt']['gold_delta']);
        $this->assertLessThanOrEqual(60, $settled['receipt']['gold_delta']);
        $this->assertGreaterThanOrEqual(50, $settled['receipt']['exp_delta']);
        $this->assertLessThanOrEqual(70, $settled['receipt']['exp_delta']);
        $this->assertSame(0, $settled['state']['monsters_defeated']);
        $this->assertContains('elite_solitaire', $settled['state']['unlocked_titles']);
        $this->assertSame('elite_solitaire', $settled['title_announcement']['primary_id']);
        $this->assertStringContainsString('『魔族の天災』か。', $settled['title_announcement']['full_line']);
    }

    public function test_phase_6b_b10_first_visit_vs_revisit_and_pre_phase6_legacy_save(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $private = mpu_load_personality_dungeon('Frieren', true);
        $this->assertNotNull($catalog);
        $this->assertNotNull($private);
        $now = time();

        // 1. First visit (no b10_sanctum): 6 steps, peaceful ending grants eternal_warm_tea, never injects replica mid-run.
        $progFirst = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $progFirst['exp'] = $this->expForLevel(10);
        $progFirst['checkpoint_keys'] = ['corridor_pass', 'archive_key'];
        $progFirst['completed_landmarks'] = ['b3_camp', 'b6_sealed_door'];
        mpu_grimoire_save_progress(1, 'Frieren', $progFirst);

        $startFirst = mpu_grimoire_start_official_run(1, $catalog, 'archive', 0, 7200, $now, ['quiz_answer' => 'opt_a']);
        $this->assertIsArray($startFirst);
        $firstRes = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $startFirst['run_token'],
            [
                ['node_id' => 'b7_library_hall', 'action' => 'read_carefully'],
                ['node_id' => 'b7_keeper_desk', 'action' => 'opt_a'],
                ['node_id' => 'b8_forbidden_shelf', 'action' => 'slip_past'],
                ['node_id' => 'b9_ancient_chamber', 'action' => 'skip'],
                ['node_id' => 'b9_tea_terrace', 'action' => 'skip'],
                ['node_id' => 'b10_sanctum', 'action' => 'read_together'],
            ],
            'complete',
            $now + 10
        );
        $this->assertIsArray($firstRes);
        $this->assertSame('completed', $firstRes['receipt']['status']);
        $this->assertContains('eternal_warm_tea', $firstRes['receipt']['found_spells']);
        $this->assertContains('b10_sanctum', $firstRes['state']['completed_landmarks']);

        // 2. Simulate a pre-Phase 6 legacy save (b10_sanctum cleared, NO defeated_enemies key in user_meta).
        $GLOBALS['_mpu_test_user_meta'][1][MPU_GRIMOIRE_PROGRESS_META_KEY] = [
            'v'             => 1,
            'personalities' => [
                'Frieren' => [
                    'gold'                => 250,
                    'exp'                 => $this->expForLevel(14),
                    'total_runs'          => 8,
                    'completed_runs'      => 6,
                    'max_floor'           => 10,
                    'mimic_bites'         => 1,
                    'monsters_defeated'   => 12,
                    'folk_spells'         => ['rust_removal', 'warm_lantern', 'eternal_warm_tea'],
                    'checkpoint_keys'     => ['corridor_pass', 'archive_key'],
                    'completed_landmarks' => ['b3_camp', 'b6_sealed_door', 'b10_sanctum'],
                    'recent_runs'         => [],
                    'revision'            => 10,
                    'reset_generation'    => 1,
                    'active_run_id'       => '',
                    'settled_runs'        => [],
                ],
            ],
        ];
        $loadedLegacy = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $this->assertSame([], $loadedLegacy['defeated_enemies']);

        // Revisit with Lv.14 -> 7-step plan, fighting frieren_replica triggers rescued & preserves b10_sanctum.
        $startRev = mpu_grimoire_start_official_run(1, $catalog, 'archive', 0, 7200, $now, ['quiz_answer' => 'opt_a']);
        $this->assertIsArray($startRev);
        $stepsToReplica = [
            ['node_id' => 'b7_library_hall', 'action' => 'read_carefully'],
            ['node_id' => 'b7_keeper_desk', 'action' => 'opt_a'],
            ['node_id' => 'b8_forbidden_shelf', 'action' => 'slip_past'],
            ['node_id' => 'b9_ancient_chamber', 'action' => 'skip'],
            ['node_id' => 'b9_tea_terrace', 'action' => 'skip'],
            ['node_id' => 'b10_mirror_hall', 'action' => 'fight'],
        ];

        // Phase 6C: /narrate on b10_mirror_hall avoid stays fixed_only with 0 LLM quota used;
        // fight (rescued) now invokes LLM with replica + rescued guardrails and zero level numbers.
        $controller = new MPU_REST_Grimoire();
        $stepsAvoidReplica = $stepsToReplica;
        $stepsAvoidReplica[5] = ['node_id' => 'b10_mirror_hall', 'action' => 'avoid'];
        $avoidNarRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $startRev['run_token'],
            'step_index' => 5,
            'steps_log'  => $stepsAvoidReplica,
        ], ['X-MPU-Session-Token' => mpu_generate_session_token()]));
        $this->assertSame(200, $avoidNarRes->get_status());
        $this->assertSame('fixed_only', $avoidNarRes->get_data()['reason']);
        $this->assertSame(0, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status(mpu_get_option())['used']);

        $GLOBALS['_mpu_test_llm_queue'] = ['ここは私に任せて、また今度挑戦しようか。'];
        $narRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $startRev['run_token'],
            'step_index' => 5,
            'steps_log'  => $stepsToReplica,
        ], ['X-MPU-Session-Token' => mpu_generate_session_token()]));
        $this->assertSame(200, $narRes->get_status());
        $this->assertSame('ok', $narRes->get_data()['reason']);
        $this->assertSame('ここは私に任せて、また今度挑戦しようか。', $narRes->get_data()['line']);
        $this->assertSame(1, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status(mpu_get_option())['used']);

        $rescueRes = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $startRev['run_token'],
            $stepsToReplica,
            'rescued',
            $now + 30
        );
        $this->assertIsArray($rescueRes);
        $this->assertSame('rescued', $rescueRes['receipt']['status']);
        $this->assertSame('frieren_replica', $rescueRes['receipt']['rescued_by_enemy_id']);
        $this->assertStringContainsString('フリーレンの複製体', $rescueRes['receipt']['short_log']);
        $this->assertContains('b10_sanctum', $rescueRes['state']['completed_landmarks']);
        $this->assertSame(6, $rescueRes['state']['completed_runs'], 'Rescued run must not increment completed_runs');
    }

    public function test_phase_6b_dual_elite_run_unlocks_all_elites_title_and_elites_complete_comment(): void {
        $this->bootStack();
        $catalog = mpu_load_personality_dungeon('Frieren', false);
        $titles = mpu_load_personality_titles('Frieren');
        $this->assertNotNull($catalog);
        $this->assertNotNull($titles);
        $now = 1797100000;

        // Pre-populate 9 of 11 elites (missing revolte and frieren_replica) + all 6 general spells.
        $nineElites = [];
        foreach ($catalog['elite_enemies'] as $el) {
            if ('revolte' === $el['id'] || 'frieren_replica' === $el['id']) {
                continue;
            }
            $nineElites[$el['id']] = ['count' => 1, 'first_defeated_at' => $now - 500];
        }
        $prog = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $prog['total_runs'] = 10;
        $prog['completed_runs'] = 8;
        $prog['exp'] = $this->expForLevel(15);
        $prog['checkpoint_keys'] = ['corridor_pass', 'archive_key'];
        $prog['completed_landmarks'] = ['b3_camp', 'b6_sealed_door', 'b10_sanctum'];
        $prog['folk_spells'] = ['rust_removal', 'warm_lantern', 'sweet_grapes', 'dust_sweep', 'flower_field', 'eternal_warm_tea'];
        $prog['defeated_enemies'] = $nineElites;
        mpu_grimoire_save_progress(1, 'Frieren', $prog);

        // With 10/11 elites (still missing frieren_replica), all_elites_defeated must NOT unlock and comment stays spells_complete.
        $tenProg = $prog;
        $tenProg['defeated_enemies']['revolte'] = ['count' => 1, 'first_defeated_at' => $now - 100];
        $this->assertSame(
            $titles['comments']['spells_complete'],
            mpu_grimoire_pick_admin_comment($titles, $catalog, $tenProg)
        );
        $allElitesTitleDef = $titles['titles'][count($titles['titles']) - 1];
        $this->assertFalse(
            mpu_grimoire_title_condition_met($allElitesTitleDef['condition'], $tenProg, [], $catalog),
            '10/11 elites (missing frieren_replica) must not satisfy all_elites_defeated'
        );

        // Pre-unlock existing titles so only the 3 new titles (revolte, frieren_replica, all_cleared) trigger in this run.
        mpu_grimoire_evaluate_titles(1, 'Frieren', $prog, [], $now - 100, false, $catalog);

        // Archive seed 17 with Lv.15: fights BOTH revolte (b9_tea_terrace) and frieren_replica (b10_mirror_hall)!
        $started = mpu_grimoire_start_official_run(1, $catalog, 'archive', 17, 7200, $now, ['quiz_answer' => 'opt_a']);
        $this->assertIsArray($started);

        $settled = mpu_grimoire_settle_official_run(
            1,
            $catalog,
            $started['run_token'],
            [
                ['node_id' => 'b7_library_hall', 'action' => 'detour'],
                ['node_id' => 'b7_keeper_desk', 'action' => 'opt_a'],
                ['node_id' => 'b8_forbidden_shelf', 'action' => 'skip'],
                ['node_id' => 'b9_ancient_chamber', 'action' => 'brew_tea'],
                ['node_id' => 'b9_tea_terrace', 'action' => 'fight'],
                ['node_id' => 'b10_mirror_hall', 'action' => 'fight'],
                ['node_id' => 'b10_sanctum', 'action' => 'complete'],
            ],
            'complete',
            $now + 20
        );
        $this->assertIsArray($settled);
        $this->assertSame('completed', $settled['receipt']['status']);
        $this->assertSame(['revolte' => 1, 'frieren_replica' => 1], $settled['receipt']['defeated_enemies']);
        $this->assertContains('mini_seal_signature', $settled['receipt']['found_spells']);
        $this->assertContains('mini_body_swap', $settled['receipt']['found_spells']);
        $this->assertCount(11, $settled['state']['defeated_enemies']);
        // Demons are 残響 (echoes); the replica is a living copy and must not be called one.
        $this->assertStringContainsString('神技のレヴォルテの残響・フリーレンの複製体を討伐した。', $settled['receipt']['short_log']);
        $rescuedLedger = ['region_id' => 'archive', 'status' => 'rescued', 'floor_reached' => 10, 'rescued_by_enemy_id' => 'frieren_replica'];
        $this->assertStringContainsString('でフリーレンの複製体に阻まれ、', mpu_grimoire_build_short_travelogue($catalog, $rescuedLedger));
        $rescuedLedger['rescued_by_enemy_id'] = 'solitaire';
        $this->assertStringContainsString('で無名の大魔族ソリテールの残響に阻まれ、', mpu_grimoire_build_short_travelogue($catalog, $rescuedLedger));

        // Unlocked all 3 titles, and merged announcement prioritizes elite_all_cleared (last in titles.json)!
        $this->assertContains('elite_revolte', $settled['state']['unlocked_titles']);
        $this->assertContains('elite_frieren_replica', $settled['state']['unlocked_titles']);
        $this->assertContains('elite_all_cleared', $settled['state']['unlocked_titles']);
        $this->assertSame('elite_all_cleared', $settled['title_announcement']['primary_id']);
        $this->assertGreaterThanOrEqual(3, $settled['title_announcement']['count']);
        $this->assertContains('elite_revolte', $settled['title_announcement']['title_ids']);
        $this->assertContains('elite_frieren_replica', $settled['title_announcement']['title_ids']);
        $this->assertContains('elite_all_cleared', $settled['title_announcement']['title_ids']);
        $this->assertNotEmpty($settled['title_announcement']['more_line']);
        $this->assertStringContainsString(
            '……ヒンメルが生きていたら、きっと君と一緒に冒険したがっただろうね。',
            $settled['title_announcement']['full_line']
        );

        // Admin comment now upgrades to elites_complete (highest priority above spells_complete & archive_clear).
        $finalProg = mpu_grimoire_get_progress(1, 'Frieren', $catalog);
        $this->assertSame(
            $titles['comments']['elites_complete'],
            mpu_grimoire_pick_admin_comment($titles, $catalog, $finalProg)
        );
    }
}
