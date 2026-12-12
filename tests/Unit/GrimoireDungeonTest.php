<?php

use PHPUnit\Framework\TestCase;

/**
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class GrimoireDungeonTest extends TestCase {
    private function loadDependencies(): void {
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
        require_once MPU_TESTS_ROOT . '/includes/llm/response-normalizer.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-dungeon.php';
    }

    private function loadFrierenCatalog(bool $includePrivate = false): array {
        $this->loadDependencies();
        $raw = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/dungeon.json'), true);
        $catalog = mpu_normalize_personality_dungeon($raw, 'Frieren', $includePrivate);
        $this->assertNotNull($catalog);
        return $catalog;
    }

    public function test_frieren_catalog_validates_strips_prompt_hints_and_hashes_rules_only(): void {
        $public = $this->loadFrierenCatalog(false);
        $private = $this->loadFrierenCatalog(true);

        $this->assertSame('Frieren', $public['personality']);
        $this->assertSame(16, strlen($public['catalog_hash']));
        $this->assertSame($public['catalog_hash'], $private['catalog_hash']);

        // Public catalog must never expose server-only prompt_hint.
        $this->assertStringNotContainsString('prompt_hint', json_encode($public, JSON_UNESCAPED_UNICODE));
        $this->assertStringContainsString('prompt_hint', json_encode($private, JSON_UNESCAPED_UNICODE));

        // Emotion keys must be normalized to validated .png filenames from real ghost/Frieren/manifest.json.
        $chest = $public['encounters'][0];
        $this->assertSame('scared.png', $chest['chest_outcomes'][0]['emoji']);
        $this->assertSame('good_mood.png', $chest['chest_outcomes'][1]['emoji']);

        // Copy / display_version changes must not alter catalog_hash, while rule changes must.
        $rawCopy = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/dungeon.json'), true);
        $rawCopy['display_version'] = '2099.01.01';
        $rawCopy['encounters'][0]['intro_fallback']['ja'][0] = '別のフレーバー台詞。';
        $rehashedCopy = mpu_normalize_personality_dungeon($rawCopy, 'Frieren', false);
        $this->assertSame($public['catalog_hash'], $rehashedCopy['catalog_hash']);

        $rawRule = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/dungeon.json'), true);
        $rawRule['encounters'][0]['chest_outcomes'][0]['weight'] = 79;
        $rehashedRule = mpu_normalize_personality_dungeon($rawRule, 'Frieren', false);
        $this->assertNotSame($public['catalog_hash'], $rehashedRule['catalog_hash']);
    }

    public function test_unknown_emotion_is_dropped_via_manifest_whitelist(): void {
        $this->loadDependencies();
        $raw = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/dungeon.json'), true);
        $raw['encounters'][0]['chest_outcomes'][0]['emotion'] = 'nonexistent_emotion_xyz';
        $catalog = mpu_normalize_personality_dungeon($raw, 'Frieren', false);
        $this->assertNotNull($catalog);
        $this->assertNull($catalog['encounters'][0]['chest_outcomes'][0]['emoji']);
    }

    public function test_invalid_catalog_variants_return_null(): void {
        $this->loadDependencies();
        $raw = json_decode(file_get_contents(MPU_TESTS_ROOT . '/ghost/Frieren/dungeon.json'), true);

        $badVersion = $raw;
        $badVersion['format_version'] = 2;
        $this->assertNull(mpu_normalize_personality_dungeon($badVersion, 'Frieren', false));

        $badWeight = $raw;
        $badWeight['encounters'][0]['weight'] = 0;
        $this->assertNull(mpu_normalize_personality_dungeon($badWeight, 'Frieren', false));

        $badRange = $raw;
        $badRange['encounters'][0]['chest_outcomes'][0]['exp'] = [30, 10];
        $this->assertNull(mpu_normalize_personality_dungeon($badRange, 'Frieren', false));

        $fixedAndEncounter = $raw;
        $fixedAndEncounter['regions'][0]['path'][1]['allow_encounter'] = true;
        $this->assertNull(mpu_normalize_personality_dungeon($fixedAndEncounter, 'Frieren', false));

        // Cross-reference checks: requires_spell, replaces_choice, grant_key, requires_key.
        $badRequiresSpell = $raw;
        $badRequiresSpell['fixed_events']['rusty_statue']['choices'][2]['requires_spell'] = 'nonexistent_spell';
        $this->assertNull(mpu_normalize_personality_dungeon($badRequiresSpell, 'Frieren', false));

        $badReplacesChoice = $raw;
        $badReplacesChoice['fixed_events']['rusty_statue']['choices'][2]['replaces_choice'] = 'nonexistent_choice';
        $this->assertNull(mpu_normalize_personality_dungeon($badReplacesChoice, 'Frieren', false));

        $selfReplacesChoice = $raw;
        $selfReplacesChoice['fixed_events']['rusty_statue']['choices'][2]['replaces_choice'] = 'clean_rust';
        $this->assertNull(mpu_normalize_personality_dungeon($selfReplacesChoice, 'Frieren', false));

        $badGrantKey = $raw;
        $badGrantKey['landmarks']['b3_camp']['first_clear']['grant_key'] = 'undeclared_key';
        $this->assertNull(mpu_normalize_personality_dungeon($badGrantKey, 'Frieren', false));

        $badRequiresKey = $raw;
        $badRequiresKey['regions'][1]['requires_key'] = 'undeclared_key';
        $this->assertNull(mpu_normalize_personality_dungeon($badRequiresKey, 'Frieren', false));
    }

    public function test_language_code_normalization(): void {
        $this->loadDependencies();
        $this->assertSame('ja', mpu_dungeon_normalize_language_code('ja'));
        $this->assertSame('ja', mpu_dungeon_normalize_language_code('ja-JP'));
        $this->assertSame('zh_TW', mpu_dungeon_normalize_language_code('zh-TW'));
        $this->assertSame('zh_TW', mpu_dungeon_normalize_language_code('zh_Hant'));
        $this->assertSame('en', mpu_dungeon_normalize_language_code('en-US'));
        $this->assertSame('ja', mpu_dungeon_normalize_language_code(''));

        // Effective language resolves to actual catalog-supported language across core maps, falling back to ja.
        $catalog = $this->loadFrierenCatalog(false);
        $this->assertSame('ja', mpu_dungeon_resolve_effective_language($catalog, 'zh-TW'));
        $this->assertSame('ja', mpu_dungeon_resolve_effective_language($catalog, 'en-US'));
        // Partial translation (only empty_room) must still fall back to ja.
        $catalog['empty_room']['narration']['zh_TW'] = '安靜的走廊。';
        $this->assertSame('ja', mpu_dungeon_resolve_effective_language($catalog, 'zh-TW'));
        // Full translation across all core maps resolves to zh_TW.
        $catalog['empty_room']['intro_fallback']['zh_TW'] = ['安靜的房間。'];
        foreach ($catalog['landmarks'] as $id => $lm) {
            $catalog['landmarks'][$id]['narration']['zh_TW'] = '地標。';
        }
        foreach ($catalog['fixed_events'] as $id => $ev) {
            $catalog['fixed_events'][$id]['narration']['zh_TW'] = '事件。';
        }
        foreach ($catalog['encounters'] as $idx => $enc) {
            $catalog['encounters'][$idx]['narration']['zh_TW'] = '遭遇。';
        }
        $this->assertSame('zh_TW', mpu_dungeon_resolve_effective_language($catalog, 'zh-TW'));
    }

    public function test_cross_language_prng_and_replay_vectors_match_js_bit_for_bit(): void {
        $catalog = $this->loadFrierenCatalog(false);
        $fixture = json_decode(file_get_contents(MPU_TESTS_ROOT . '/tests/fixtures/dungeon-replay-vectors.json'), true);
        $this->assertIsArray($fixture);

        foreach ($fixture['prng_vectors'] as $vec) {
            $rng = mpu_dungeon_create_rng($vec['seed']);
            $actual = [];
            for ($i = 0; $i < count($vec['outputs']); $i++) {
                $actual[] = $rng();
            }
            $this->assertSame($vec['outputs'], $actual, 'PRNG mismatch for seed ' . $vec['seed']);
        }

        foreach ($fixture['replay_scenarios'] as $scenario) {
            $actual = mpu_dungeon_replay_run(
                $catalog,
                $scenario['region_id'],
                $scenario['seed'],
                $scenario['initial_state'],
                $scenario['steps_log']
            );
            $this->assertIsArray($actual, 'Scenario failed: ' . $scenario['name']);
            $expected = $scenario['expected'];
            unset($expected['catalog_hash'], $actual['catalog_hash']);
            $this->assertSame($expected, $actual, 'Replay mismatch in scenario: ' . $scenario['name']);
        }
    }

    public function test_replay_rejects_illegal_actions_and_double_appraisal(): void {
        $catalog = $this->loadFrierenCatalog(false);

        $doubleAppraise = mpu_dungeon_replay_run(
            $catalog,
            'ruins',
            5,
            ['gold' => 50, 'exp' => 0],
            [
                ['node_id' => 'b1_entry', 'action' => 'appraise'],
                ['node_id' => 'b1_entry', 'action' => 'appraise'],
            ]
        );
        $this->assertInstanceOf(WP_Error::class, $doubleAppraise);
        $this->assertSame('invalid_appraisal', $doubleAppraise->get_error_code());

        $noGold = mpu_dungeon_replay_run(
            $catalog,
            'ruins',
            5,
            ['gold' => 10, 'exp' => 0],
            [['node_id' => 'b1_entry', 'action' => 'appraise']]
        );
        $this->assertInstanceOf(WP_Error::class, $noGold);
        $this->assertSame('invalid_appraisal', $noGold->get_error_code());

        $noSpell = mpu_dungeon_replay_run(
            $catalog,
            'ruins',
            5,
            ['gold' => 50, 'exp' => 0, 'folk_spells' => []],
            [
                ['node_id' => 'b1_entry', 'action' => 'skip'],
                ['node_id' => 'b1_alcove', 'action' => 'clean_rust'],
            ]
        );
        $this->assertInstanceOf(WP_Error::class, $noSpell);
        $this->assertSame('invalid_choice', $noSpell->get_error_code());
    }

    public function test_level_curve_matches_spec(): void {
        $this->loadDependencies();
        $this->assertSame(['level' => 1, 'exp_into_level' => 0, 'exp_for_next' => 100], mpu_dungeon_level_from_exp(0));
        $this->assertSame(['level' => 2, 'exp_into_level' => 0, 'exp_for_next' => 200], mpu_dungeon_level_from_exp(100));
        $this->assertSame(['level' => 4, 'exp_into_level' => 20, 'exp_for_next' => 400], mpu_dungeon_level_from_exp(620));
    }

    public function test_rest_catalog_endpoint_returns_public_catalog_with_no_store(): void {
        if (!function_exists('trailingslashit')) {
            function trailingslashit($value) { return rtrim($value, '/\\') . '/'; }
        }
        require_once MPU_TESTS_ROOT . '/tests/support/rest-chat-harness.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/response-normalizer.php';
        require_once MPU_TESTS_ROOT . '/includes/personality/personality-dungeon.php';
        require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-grimoire.php';
        update_option('mp_ukagaka', ['current_personality' => 'Frieren', 'ai_language' => 'zh-TW']);

        $controller = new MPU_REST_Grimoire();
        $response = $controller->get_dungeon_catalog(new WP_REST_Request());
        $data = $response->get_data();

        $this->assertSame(200, $response->get_status());
        $this->assertTrue($data['available']);
        $this->assertSame('Frieren', $data['personality']);
        $this->assertSame(16, strlen($data['catalog_hash']));
        // Frieren catalog only defines ja text maps, so effective_language must resolve to ja.
        $this->assertSame('ja', $data['effective_language']);
        $this->assertStringNotContainsString('prompt_hint', json_encode($data, JSON_UNESCAPED_UNICODE));
        $this->assertSame('no-store', $response->headers['Cache-Control'] ?? null);
    }
}
