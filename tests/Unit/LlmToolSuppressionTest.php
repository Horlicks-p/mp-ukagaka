<?php

use PHPUnit\Framework\TestCase;

require_once MPU_TESTS_ROOT . '/includes/integrations/abilities-integration.php';

/**
 * Single-turn lines (/nextmsg automatic talk, touch reactions) run through
 * mpu_without_llm_tools(), so an admin's abilities are not sent as tools.
 */
final class LlmToolSuppressionTest extends TestCase {
    private const TOOLS = [['type' => 'function', 'function' => ['name' => 'core__content-query']]];

    protected function tearDown(): void {
        unset($GLOBALS['_mpu_test_filters']['mpu_mcp_tools_for_llm']);
    }

    private function tools(): array {
        return apply_filters('mpu_mcp_tools_for_llm', self::TOOLS, 'openai', 'admin', []);
    }

    public function test_tools_are_empty_only_during_the_call(): void {
        $seen = mpu_without_llm_tools(function () {
            return $this->tools();
        });

        $this->assertSame([], $seen);
        $this->assertSame(self::TOOLS, $this->tools());
    }

    public function test_the_filter_is_removed_when_the_call_throws(): void {
        try {
            mpu_without_llm_tools(static function () {
                throw new RuntimeException('provider blew up');
            });
            $this->fail('The exception should propagate.');
        } catch (RuntimeException $e) {
            $this->assertSame('provider blew up', $e->getMessage());
        }

        $this->assertSame(self::TOOLS, $this->tools());
    }

    public function test_the_callback_result_is_returned(): void {
        $this->assertSame('MPU_USE_FALLBACK', mpu_without_llm_tools(static function () {
            return 'MPU_USE_FALLBACK';
        }));
    }
}
