<?php

use PHPUnit\Framework\TestCase;

require_once dirname(__DIR__, 2) . '/includes/personality/personality-grimoire.php';

final class GrimoireOpeningPromptTest extends TestCase {
    public function test_frieren_ships_character_settings_and_a_real_scene_pool(): void {
        $raw = json_decode(file_get_contents(dirname(__DIR__, 2) . '/ghost/Frieren/grimoire.json'), true);
        $grimoire = mpu_normalize_personality_grimoire($raw);

        $this->assertNotNull($grimoire);
        $this->assertStringContainsString('フリーレン', $grimoire['persona']);
        $this->assertCount(6, $grimoire['opening']['scenes']);
        $this->assertArrayNotHasKey('system', $raw['opening']);
        $this->assertArrayNotHasKey('system', $raw['pulse']);
        $this->assertSame('魔力回路', $grimoire['pulse']['vocabulary']['circuits']);
    }

    public function test_blank_scenes_are_dropped_and_text_trimmed(): void {
        $grimoire = mpu_normalize_personality_grimoire([
            'format_version' => 2,
            'persona' => ' voice ',
            'opening' => ['scenes' => [' one ', '', '  ', 3, 'two']],
        ]);

        $this->assertSame('voice', $grimoire['persona']);
        $this->assertSame(['one', 'two'], $grimoire['opening']['scenes']);
    }

    public function test_another_character_can_define_its_own_vocabulary_without_an_opening_pool(): void {
        $grimoire = mpu_normalize_personality_grimoire([
            'format_version' => 2,
            'persona' => ' A traveling machine. ',
            'pulse' => [
                'style' => ' Report briefly. ',
                'vocabulary' => ['circuits' => ' thought furnace ', 'crystal' => 'archive', 'casting' => 'activation'],
            ],
        ]);
        $this->assertSame('A traveling machine.', $grimoire['persona']);
        $this->assertSame('Report briefly.', $grimoire['pulse']['style']);
        $this->assertSame('thought furnace', $grimoire['pulse']['vocabulary']['circuits']);
        $this->assertArrayNotHasKey('opening', $grimoire);
    }

    public function test_invalid_pulse_settings_do_not_disable_a_valid_opening(): void {
        $grimoire = mpu_normalize_personality_grimoire([
            'format_version' => 2,
            'persona' => 'voice',
            'opening' => ['scenes' => ['one']],
            'pulse' => ['style' => 'style', 'vocabulary' => ['circuits' => ['not', 'a label'], 'crystal' => 'archive', 'casting' => 'activation']],
        ]);
        $this->assertSame(['one'], $grimoire['opening']['scenes']);
        $this->assertArrayNotHasKey('pulse', $grimoire);
    }

    /**
     * @dataProvider invalidGrimoires
     */
    public function test_unusable_data_yields_null($data): void {
        $this->assertNull(mpu_normalize_personality_grimoire($data));
    }

    public static function invalidGrimoires(): array {
        return [
            'not an array' => ['grimoire'],
            'wrong version' => [['format_version' => 3, 'persona' => 'voice', 'opening' => ['scenes' => ['one']]]],
            'old system format' => [['format_version' => 1, 'opening' => ['system' => ['rule'], 'scenes' => ['one']]]],
            'no features' => [['format_version' => 2, 'persona' => 'voice']],
            'blank persona' => [['format_version' => 2, 'persona' => ' ', 'opening' => ['scenes' => ['one']]]],
            'persona is not a pool' => [['format_version' => 2, 'persona' => ['voice'], 'opening' => ['scenes' => ['one']]]],
            'no scenes' => [['format_version' => 2, 'persona' => 'voice', 'opening' => ['scenes' => []]]],
            'only blank scenes' => [['format_version' => 2, 'persona' => 'voice', 'opening' => ['scenes' => ['', ' ']]]],
        ];
    }
}
