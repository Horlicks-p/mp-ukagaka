<?php

use PHPUnit\Framework\TestCase;

/**
 * Phase 4B tests: stateless HMAC run tokens, /dungeon/start, /narrate replay verification,
 * quotas, self-healing concurrency leases, tool suppression, timeout cap, and output validation.
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoireDungeonPhase4bTest extends TestCase {
    private function bootRestStack(array $optionOverrides = []): void {
        if (!function_exists('trailingslashit')) {
            function trailingslashit($value) {
                return rtrim((string) $value, '/\\') . '/';
            }
        }
        if (!function_exists('wp_salt')) {
            function wp_salt($scheme = 'auth') {
                return 'mpu-phpunit-salt-' . $scheme;
            }
        }
        if (!function_exists('home_url')) {
            function home_url($path = '') {
                return 'https://example.test/' . ltrim((string) $path, '/');
            }
        }
        if (!function_exists('mpu_get_current_provider')) {
            function mpu_get_current_provider($options = null) {
                if (is_array($options)) {
                    return (string) ($options['llm_provider'] ?? $options['ai_provider'] ?? 'ollama');
                }
                return 'ollama';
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
                    'system'         => $system_prompt,
                    'prompt'         => $user_prompt,
                    'language'       => $language,
                    'max_tokens'     => $max_tokens,
                    'tools_disabled' => !empty($GLOBALS['_mpu_test_tools_disabled']),
                    'http_timeout'   => $http_args['timeout'] ?? null,
                ];
                if (!empty($GLOBALS['_mpu_test_llm_queue'])) {
                    $next = array_shift($GLOBALS['_mpu_test_llm_queue']);
                    return is_callable($next) ? $next() : $next;
                }
                return 'まあ、こんなものかな。先へ進もう。';
            }
        }

        $GLOBALS['_mpu_test_transients'] = [];
        $GLOBALS['_mpu_test_llm_calls'] = [];
        $GLOBALS['_mpu_test_llm_queue'] = [];
        $GLOBALS['_mpu_test_tools_disabled'] = false;
        $GLOBALS['_mpu_test_is_user_logged_in'] = false;
        $GLOBALS['_mpu_test_current_user_can'] = false;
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
        require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-grimoire.php';
    }

    private function validSessionHeaders(): array {
        $token = mpu_generate_session_token();
        return ['X-MPU-Session-Token' => $token];
    }

    private function startRun(MPU_REST_Grimoire $controller, array $headers, int $seed = 2, array $extra = []): array {
        $seedFilter = static function () use ($seed) {
            return $seed;
        };
        add_filter('mpu_grimoire_dungeon_start_seed', $seedFilter, 10, 1);
        try {
            $req = new WP_REST_Request(
                array_merge(['region_id' => 'ruins', 'gold' => 50, 'owned_spells' => []], $extra),
                $headers,
                '/mp-ukagaka/v1/grimoire/dungeon/start'
            );
            $res = $controller->start_dungeon_run($req);
        } finally {
            remove_filter('mpu_grimoire_dungeon_start_seed', $seedFilter, 10);
        }
        $this->assertSame(200, $res->get_status());
        $this->assertSame('no-store', $res->headers['Cache-Control'] ?? null);
        return $res->get_data();
    }

    public function test_grimoire_json_loads_optional_dungeon_style(): void {
        $this->bootRestStack();
        $grimoire = mpu_load_personality_grimoire('Frieren');
        $this->assertIsArray($grimoire);
        $this->assertArrayHasKey('dungeon', $grimoire);
        $this->assertNotEmpty($grimoire['dungeon']['style']);
    }

    public function test_start_endpoint_is_stateless_requires_session_and_validates_token(): void {
        $this->bootRestStack();
        $controller = new MPU_REST_Grimoire();

        // Missing session token -> 403 no-store.
        $denied = $controller->start_dungeon_run(new WP_REST_Request(['region_id' => 'ruins']));
        $this->assertSame(403, $denied->get_status());
        $this->assertSame('no-store', $denied->headers['Cache-Control'] ?? null);

        $headers = $this->validSessionHeaders();
        $transientsBefore = array_keys($GLOBALS['_mpu_test_transients']);

        $started = $this->startRun($controller, $headers, 42);
        $this->assertSame(42, $started['seed']);
        $this->assertSame('ruins', $started['region_id']);
        $this->assertSame('ja', $started['effective_language']);
        $this->assertTrue($started['llm_enabled']);
        $this->assertNotEmpty($started['run_token']);

        // Only rate-limit transient may be added; no run record stored in DB/transients for visitor /start.
        $newKeys = array_diff(array_keys($GLOBALS['_mpu_test_transients']), $transientsBefore);
        foreach ($newKeys as $key) {
            $this->assertStringNotContainsString($started['run_id'], $key, 'Visitor /start must remain stateless');
        }

        // Token verification accepts valid token, rejects tampered signature and expired timestamp.
        $verified = mpu_dungeon_verify_run_token($started['run_token']);
        $this->assertIsArray($verified);
        $this->assertSame(42, $verified['seed']);

        $tampered = $started['run_token'] . 'x';
        $this->assertInstanceOf(WP_Error::class, mpu_dungeon_verify_run_token($tampered));

        $expired = mpu_dungeon_verify_run_token($started['run_token'], ['now' => $started['expires_at'] + 1]);
        $this->assertInstanceOf(WP_Error::class, $expired);
        $this->assertSame('expired_run_token', $expired->get_error_code());

        $mismatch = mpu_dungeon_verify_run_token($started['run_token'], ['catalog_hash' => '0000000000000000']);
        $this->assertInstanceOf(WP_Error::class, $mismatch);
        $this->assertSame('catalog_mismatch', $mismatch->get_error_code());
    }

    public function test_narrate_replays_verifies_disables_tools_caps_timeout_and_caches_step(): void {
        $this->bootRestStack();
        $controller = new MPU_REST_Grimoire();
        $headers = $this->validSessionHeaders();
        $started = $this->startRun($controller, $headers, 2);

        // Seed 2 step 0: b1_entry -> warm_alcove -> rest.
        $GLOBALS['_mpu_test_llm_queue'] = ['少し休めたよ。ちょうどいい寄り道だったね。'];
        $req = new WP_REST_Request(
            [
                'run_token'    => $started['run_token'],
                'step_index'   => 0,
                'steps_log'    => [['node_id' => 'b1_entry', 'action' => 'rest']],
                'node_id'      => 'b1_entry',
                'encounter_id' => 'warm_alcove',
                'outcome_id'   => 'rested',
            ],
            $headers,
            '/mp-ukagaka/v1/grimoire/narrate'
        );
        $res = $controller->narrate_dungeon_step($req);
        $data = $res->get_data();

        $this->assertSame(200, $res->get_status());
        $this->assertSame('no-store', $res->headers['Cache-Control'] ?? null);
        $this->assertSame('ok', $data['reason']);
        $this->assertFalse($data['cached']);
        $this->assertSame('少し休めたよ。ちょうどいい寄り道だったね。', $data['line']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);

        $call = $GLOBALS['_mpu_test_llm_calls'][0];
        $this->assertTrue($call['tools_disabled'], 'LLM tools must be disabled for dungeon narration');
        $this->assertSame(8, $call['http_timeout'], 'HTTP timeout must be capped to 8 seconds');
        $this->assertSame('ja', $call['language']);
        $this->assertStringContainsString('古い迷宮を静かに歩きながら', $call['system']);
        $promptData = json_decode($call['prompt'], true);
        $this->assertArrayHasKey('event_facts', $promptData);
        $this->assertSame(1, $promptData['event_facts']['floor']);
        $this->assertNotEmpty($promptData['event_facts']['scene_hint']);

        // Repeating the same (run_id, node_id) returns cached line without re-calling LLM or charging site quota.
        $quotaBefore = MPU_REST_Grimoire::get_dungeon_site_daily_quota_status();
        $resRetry = $controller->narrate_dungeon_step($req);
        $retryData = $resRetry->get_data();
        $this->assertSame(200, $resRetry->get_status());
        $this->assertTrue($retryData['cached']);
        $this->assertSame('cached', $retryData['reason']);
        $this->assertSame($data['line'], $retryData['line']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);
        $this->assertSame($quotaBefore['used'], MPU_REST_Grimoire::get_dungeon_site_daily_quota_status()['used']);
    }

    public function test_narrate_rejects_bad_token_step_mismatch_appraisal_and_keeps_landmarks_fixed(): void {
        $this->bootRestStack();
        $controller = new MPU_REST_Grimoire();
        $headers = $this->validSessionHeaders();

        // Invalid token -> 400.
        $badTok = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => 'not.valid',
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));
        $this->assertSame(400, $badTok->get_status());

        // Seed 5 starts with mimic_chest at b1_entry.
        $started = $this->startRun($controller, $headers, 5);

        // Appraisal sub-step -> 400 non_narratable_step.
        $appraiseRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $started['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'appraise']],
        ], $headers));
        $this->assertSame(400, $appraiseRes->get_status());

        // Claimed outcome_id mismatch -> 400 step_mismatch.
        $mismatchRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $started['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'open']],
            'outcome_id' => 'forged_outcome',
        ], $headers));
        $this->assertSame(400, $mismatchRes->get_status());

        // Appraisal followed by open (step_index = 1, steps_log length = 2) replays and narrates cleanly.
        $GLOBALS['_mpu_test_llm_queue'] = ['鑑定してから開けたんだね。結果はどうだった？'];
        $afterAppraiseRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $started['run_token'],
            'step_index' => 1,
            'steps_log'  => [
                ['node_id' => 'b1_entry', 'action' => 'appraise'],
                ['node_id' => 'b1_entry', 'action' => 'open'],
            ],
        ], $headers));
        $this->assertSame(200, $afterAppraiseRes->get_status());
        $this->assertSame('ok', $afterAppraiseRes->get_data()['reason']);
        $this->assertSame('鑑定してから開けたんだね。結果はどうだった？', $afterAppraiseRes->get_data()['line']);

        // Chest skip has no prompt_hint -> 200 fixed_only, 0 LLM calls.
        $startedSkip = $this->startRun($controller, $headers, 5);
        $skipRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $startedSkip['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'skip']],
        ], $headers));
        $this->assertSame(200, $skipRes->get_status());
        $this->assertSame('fixed_only', $skipRes->get_data()['reason']);
        $this->assertSame('', $skipRes->get_data()['line']);

        // Landmark (b3_camp on seed 2) -> 200 fixed_only, 0 additional LLM calls.
        $started2 = $this->startRun($controller, $headers, 2);
        $landmarkRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $started2['run_token'],
            'step_index' => 4,
            'steps_log'  => [
                ['node_id' => 'b1_entry', 'action' => 'rest'],
                ['node_id' => 'b1_alcove', 'action' => 'observe'],
                ['node_id' => 'b2_hall', 'action' => 'zoltraak'],
                ['node_id' => 'b2_stairs', 'action' => 'open'],
                ['node_id' => 'b3_camp', 'action' => 'complete'],
            ],
        ], $headers));
        $this->assertSame(200, $landmarkRes->get_status());
        $this->assertSame('fixed_only', $landmarkRes->get_data()['reason']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);
    }

    public function test_visitor_daily_run_quota_admin_exemption_and_site_daily_cap(): void {
        $this->bootRestStack(['grimoire_dungeon_site_daily_llm_cap' => 4]);
        $controller = new MPU_REST_Grimoire();
        $headers = $this->validSessionHeaders();

        // Visitor plays 3 runs -> all 3 admitted; 4th run hits daily_run_quota.
        for ($i = 1; $i <= 3; $i++) {
            $run = $this->startRun($controller, $headers, 2);
            $res = $controller->narrate_dungeon_step(new WP_REST_Request([
                'run_token'  => $run['run_token'],
                'step_index' => 0,
                'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
            ], $headers));
            $this->assertSame('ok', $res->get_data()['reason'], "Run {$i} should succeed");
        }
        $run4 = $this->startRun($controller, $headers, 2);
        $res4 = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $run4['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));
        $this->assertSame('daily_run_quota', $res4->get_data()['reason']);
        $this->assertSame('', $res4->get_data()['line']);
        $this->assertCount(3, $GLOBALS['_mpu_test_llm_calls']);

        // Logged-in admin bypasses personal daily run quota when admin_unlimited=true.
        $GLOBALS['_mpu_test_is_user_logged_in'] = true;
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $resAdmin = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $run4['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));
        $this->assertSame('ok', $resAdmin->get_data()['reason']);
        $this->assertCount(4, $GLOBALS['_mpu_test_llm_calls']);

        // Site-wide daily cap (4) STILL applies to admin.
        $run5 = $this->startRun($controller, $headers, 2);
        $resCap = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $run5['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));
        $this->assertSame('site_daily_cap', $resCap->get_data()['reason']);
        $this->assertSame(0, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status()['remaining']);
    }

    public function test_site_concurrency_lease_expiry_and_provider_error_or_bad_output_fallback(): void {
        $this->bootRestStack(['grimoire_dungeon_daily_llm_runs' => 10]);
        $controller = new MPU_REST_Grimoire();
        $headers = $this->validSessionHeaders();
        $run = $this->startRun($controller, $headers, 2);

        // Active atomic per-run in-flight lock -> run_busy (no LLM call).
        add_option('mpu_dng_lock_run_' . md5($run['run_id']), [
            'token'      => 'active_lock',
            'expires_at' => time() + 30,
        ], '', 'no');
        $runBusyRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $run['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));
        $this->assertSame('run_busy', $runBusyRes->get_data()['reason']);
        $this->assertCount(0, $GLOBALS['_mpu_test_llm_calls']);
        delete_option('mpu_dng_lock_run_' . md5($run['run_id']));

        // Two active numbered atomic site slot options -> site_busy (no LLM call).
        add_option('mpu_dng_lock_slot_0', ['token' => 'slot_a', 'expires_at' => time() + 30], '', 'no');
        add_option('mpu_dng_lock_slot_1', ['token' => 'slot_b', 'expires_at' => time() + 30], '', 'no');
        $busyRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $run['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));
        $this->assertSame('site_busy', $busyRes->get_data()['reason']);
        $this->assertCount(0, $GLOBALS['_mpu_test_llm_calls']);

        // Expired slot options auto-reclaim (self-healing after fatal/timeout).
        update_option('mpu_dng_lock_slot_0', ['token' => 'stale_a', 'expires_at' => time() - 5]);
        update_option('mpu_dng_lock_slot_1', ['token' => 'stale_b', 'expires_at' => time() - 1]);

        // Provider error / timeout falls back, releases slot lock cleanly, AND caches failure so retries do not re-call LLM or re-charge quota.
        $GLOBALS['_mpu_test_llm_queue'] = [new WP_Error('http_request_failed', 'cURL error 28: timed out')];
        $errReq = new WP_REST_Request([
            'run_token'  => $run['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers);
        $errRes = $controller->narrate_dungeon_step($errReq);
        $this->assertSame('provider_error', $errRes->get_data()['reason']);
        $this->assertFalse($errRes->get_data()['cached']);
        $this->assertSame('', $errRes->get_data()['line']);
        $this->assertFalse(get_option('mpu_dng_lock_slot_0'), 'Site slot lock must be released in finally');
        $this->assertFalse(get_option('mpu_dng_lock_run_' . md5($run['run_id'])), 'Per-run lock must be released in finally');

        // Resending the same failed step returns cached failure without calling LLM or incrementing site daily count.
        $quotaAfterFirstFail = MPU_REST_Grimoire::get_dungeon_site_daily_quota_status()['used'];
        $errRetry = $controller->narrate_dungeon_step($errReq);
        $this->assertTrue($errRetry->get_data()['cached']);
        $this->assertSame('provider_error', $errRetry->get_data()['reason']);
        $this->assertSame('', $errRetry->get_data()['line']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls'], 'Failed step resend must not call LLM again');
        $this->assertSame($quotaAfterFirstFail, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status()['used'], 'Failed step resend must not charge quota again');

        // Malformed markdown/HTML outputs are rejected, fall back cleanly, and are cached against resend.
        $badOutputs = [
            "# 見出し\n- 箇条書き",
            "```text\ncode\n```",
            "<b>HTML</b>",
        ];
        foreach ($badOutputs as $badText) {
            $badRun = $this->startRun($controller, $headers, 2);
            $GLOBALS['_mpu_test_llm_queue'] = [$badText];
            $badReq = new WP_REST_Request([
                'run_token'  => $badRun['run_token'],
                'step_index' => 0,
                'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
            ], $headers);
            $badOutRes = $controller->narrate_dungeon_step($badReq);
            $this->assertSame('invalid_output', $badOutRes->get_data()['reason']);
            $this->assertFalse($badOutRes->get_data()['cached']);
            $this->assertSame('', $badOutRes->get_data()['line']);

            $callsBeforeRetry = count($GLOBALS['_mpu_test_llm_calls']);
            $badRetry = $controller->narrate_dungeon_step($badReq);
            $this->assertTrue($badRetry->get_data()['cached']);
            $this->assertSame('invalid_output', $badRetry->get_data()['reason']);
            $this->assertCount($callsBeforeRetry, $GLOBALS['_mpu_test_llm_calls']);
        }
    }

    public function test_interleaved_concurrent_requests_respect_slot_cap_and_daily_cap_atomically(): void {
        $this->bootRestStack([
            'grimoire_dungeon_site_concurrency_cap' => 1,
            'grimoire_dungeon_site_daily_llm_cap'   => 1,
            'grimoire_dungeon_daily_llm_runs'       => 5,
        ]);
        $controller = new MPU_REST_Grimoire();
        $headers = $this->validSessionHeaders();
        $runA = $this->startRun($controller, $headers, 2);
        $runB = $this->startRun($controller, $headers, 2);

        $nestedResponse = null;
        $GLOBALS['_mpu_test_llm_queue'] = [
            function () use ($controller, $headers, $runB, &$nestedResponse) {
                // While runA holds slot_0 and already consumed the single daily cap unit,
                // runB arrives concurrently and must be rejected atomically without calling LLM.
                $nestedResponse = $controller->narrate_dungeon_step(new WP_REST_Request([
                    'run_token'  => $runB['run_token'],
                    'step_index' => 0,
                    'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
                ], $headers));
                return '静かな窪みだね。';
            },
        ];

        $outerRes = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $runA['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers));

        $this->assertSame('ok', $outerRes->get_data()['reason']);
        $this->assertNotNull($nestedResponse);
        $this->assertSame('site_daily_cap', $nestedResponse->get_data()['reason']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);
        $this->assertSame(1, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status()['used']);
    }

    public function test_interleaved_concurrent_requests_respect_slot_cap_with_ample_daily_cap(): void {
        $this->bootRestStack([
            'grimoire_dungeon_site_concurrency_cap' => 1,
            'grimoire_dungeon_site_daily_llm_cap'   => 10,
            'grimoire_dungeon_daily_llm_runs'       => 5,
        ]);
        $controller = new MPU_REST_Grimoire();
        $headers2 = $this->validSessionHeaders();
        $runC = $this->startRun($controller, $headers2, 2);
        $runD = $this->startRun($controller, $headers2, 2);
        $slotNested = null;
        $GLOBALS['_mpu_test_llm_queue'] = [
            function () use ($controller, $headers2, $runD, &$slotNested) {
                $slotNested = $controller->narrate_dungeon_step(new WP_REST_Request([
                    'run_token'  => $runD['run_token'],
                    'step_index' => 0,
                    'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
                ], $headers2));
                return '少し休んでいこうか。';
            },
        ];

        $resC = $controller->narrate_dungeon_step(new WP_REST_Request([
            'run_token'  => $runC['run_token'],
            'step_index' => 0,
            'steps_log'  => [['node_id' => 'b1_entry', 'action' => 'rest']],
        ], $headers2));
        $this->assertSame('ok', $resC->get_data()['reason']);
        $this->assertNotNull($slotNested);
        $this->assertSame('site_busy', $slotNested->get_data()['reason']);
        $this->assertCount(1, $GLOBALS['_mpu_test_llm_calls']);
        $this->assertSame(1, MPU_REST_Grimoire::get_dungeon_site_daily_quota_status()['used']);
    }

    public function test_expired_lock_reclamation_and_delayed_release_are_cas_atomic(): void {
        $this->bootRestStack();

        // Install an in-memory SQL-emulating $wpdb to exercise the real INSERT IGNORE / CAS UPDATE / conditional DELETE path.
        $sqlLog = [];
        $GLOBALS['wpdb'] = new class($sqlLog) {
            public $options = 'wp_options';
            public $rows = [];
            public $log;

            public function __construct(&$log) {
                $this->log = &$log;
            }

            public function prepare($query, ...$args) {
                return ['sql' => $query, 'args' => $args];
            }

            public function get_var($prepared) {
                $this->log[] = $prepared['sql'];
                $key = $prepared['args'][0];
                return $this->rows[$key] ?? null;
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

        $lockKey = 'mpu_dng_lock_slot_0';
        $GLOBALS['wpdb']->rows[$lockKey] = wp_json_encode([
            'token'      => 'expired_owner',
            'expires_at' => 900,
        ]);

        // Interleave 1 (Codex probe): Caller A reads expired lock, Caller B reclaims first via CAS UPDATE,
        // then Caller A attempts CAS UPDATE with the stale snapshot -> A MUST fail and MUST NOT delete/overwrite B.
        $bWinner = null;
        $controllerB = new class extends MPU_REST_Grimoire {
            public function acquireLock(string $key, int $ttl, int $now): ?string {
                return $this->acquire_atomic_option_lock($key, $ttl, $now);
            }
            public function releaseLock(string $key, string $owned): void {
                $this->release_atomic_option_lock($key, $owned);
            }
        };
        $controllerA = new class($controllerB, $bWinner) extends MPU_REST_Grimoire {
            private $peer;
            private $peerResult;
            private $triggered = false;

            public function __construct($peer, &$peerResult) {
                $this->peer = $peer;
                $this->peerResult = &$peerResult;
            }

            public function acquireLock(string $key, int $ttl, int $now): ?string {
                return $this->acquire_atomic_option_lock($key, $ttl, $now);
            }

            public function releaseLock(string $key, string $owned): void {
                $this->release_atomic_option_lock($key, $owned);
            }

            protected function read_lock_option_raw(string $option_key): ?string {
                $raw = parent::read_lock_option_raw($option_key);
                if (!$this->triggered) {
                    $this->triggered = true;
                    // While A holds the stale expired snapshot, B swoops in and reclaims the lock.
                    $this->peerResult = $this->peer->acquireLock($option_key, 30, 1000);
                }
                return $raw;
            }
        };

        $aResult = $controllerA->acquireLock($lockKey, 30, 1000);
        $this->assertNotNull($bWinner, 'Caller B should reclaim the expired lock via CAS UPDATE');
        $this->assertNull($aResult, 'Caller A with stale expired snapshot must NOT steal Caller B lock');
        $this->assertSame($bWinner, $GLOBALS['wpdb']->rows[$lockKey], 'Stored lock must remain Caller B payload');

        // Interleave 2 (Delayed release): B expires at t=1030; C takes over at t=1040; B runs delayed release -> C stays intact.
        $cWinner = $controllerB->acquireLock($lockKey, 30, 1040);
        $this->assertNotNull($cWinner, 'Caller C should reclaim after B expired');
        $this->assertNotSame($bWinner, $cWinner);

        $controllerB->releaseLock($lockKey, $bWinner);
        $this->assertSame($cWinner, $GLOBALS['wpdb']->rows[$lockKey], 'Delayed release by B must NOT delete C lock');

        // Legitimate release by C removes the row cleanly.
        $controllerB->releaseLock($lockKey, $cWinner);
        $this->assertArrayNotHasKey($lockKey, $GLOBALS['wpdb']->rows);

        // Verify real INSERT IGNORE, CAS UPDATE, and conditional DELETE queries were exercised.
        $joinedSql = implode("\n", $sqlLog);
        $this->assertStringContainsString('INSERT IGNORE INTO wp_options', $joinedSql);
        $this->assertStringContainsString('UPDATE wp_options SET option_value = %s WHERE option_name = %s AND option_value = %s', $joinedSql);
        $this->assertStringContainsString('DELETE FROM wp_options WHERE option_name = %s AND option_value = %s', $joinedSql);
    }
}
