<?php

use PHPUnit\Framework\TestCase;

require_once dirname(__DIR__, 2) . '/includes/personality/personality-grimoire.php';

final class GrimoireOpeningPromptTest extends TestCase {
    public function test_frieren_ships_a_valid_opening_prompt(): void {
        $raw = json_decode(file_get_contents(dirname(__DIR__, 2) . '/ghost/Frieren/grimoire.json'), true);
        $grimoire = mpu_normalize_personality_grimoire($raw);

        $this->assertNotNull($grimoire);
        $this->assertStringContainsString('封印の魔導書', $grimoire['opening']['system']);
        $this->assertCount(6, $grimoire['opening']['scenes']);
    }

    public function test_blank_scenes_are_dropped_and_text_trimmed(): void {
        $grimoire = mpu_normalize_personality_grimoire([
            'format_version' => 1,
            'opening' => ['system' => ' prompt ', 'scenes' => [' one ', '', '  ', 3, 'two']],
        ]);

        $this->assertSame('prompt', $grimoire['opening']['system']);
        $this->assertSame(['one', 'two'], $grimoire['opening']['scenes']);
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
            'wrong version' => [['format_version' => 2, 'opening' => ['system' => 'a', 'scenes' => ['b']]]],
            'no opening' => [['format_version' => 1]],
            'blank system' => [['format_version' => 1, 'opening' => ['system' => ' ', 'scenes' => ['b']]]],
            'no scenes' => [['format_version' => 1, 'opening' => ['system' => 'a', 'scenes' => []]]],
            'only blank scenes' => [['format_version' => 1, 'opening' => ['system' => 'a', 'scenes' => ['', ' ']]]],
        ];
    }
}
