<?php

use PHPUnit\Framework\TestCase;

require_once MPU_TESTS_ROOT . '/includes/integrations/abilities-integration.php';

if (!function_exists('wp_get_abilities')) {
    /** Test double for the core Abilities API: whatever the test puts in the global. */
    function wp_get_abilities() {
        return $GLOBALS['_mpu_test_abilities'] ?? [];
    }
}

/**
 * Single-turn lines (/nextmsg automatic talk, touch reactions) run through
 * mpu_without_llm_tools(), so an admin's abilities are not sent as tools —
 * not even when another filter on mpu_mcp_tools_for_llm adds tools back.
 */
final class LlmToolSuppressionTest extends TestCase {
    private const EXTRA_TOOL = ['type' => 'function', 'function' => ['name' => 'added_by_a_late_filter']];

    protected function setUp(): void {
        $GLOBALS['_mpu_test_current_user_can'] = true; // admin: every ability allowed
        $GLOBALS['_mpu_test_abilities'] = [new class {
            public function get_name() { return 'core/content-query'; }
            public function get_description() { return 'Query content.'; }
            public function get_input_schema() { return ['type' => 'object', 'properties' => []]; }
        }];
        // A filter after the default priority that adds a tool, as a third-party plugin might.
        add_filter('mpu_mcp_tools_for_llm', static function ($tools) {
            $tools[] = self::EXTRA_TOOL;
            return $tools;
        }, 20, 1);
    }

    protected function tearDown(): void {
        unset(
            $GLOBALS['_mpu_test_filters']['mpu_mcp_tools_for_llm'],
            $GLOBALS['_mpu_test_abilities'],
            $GLOBALS['mpu_llm_tools_suppressed']
        );
        $GLOBALS['_mpu_test_current_user_can'] = false;
    }

    private function tool_names(): array {
        return array_map(static function ($tool) {
            return $tool['function']['name'];
        }, mpu_get_mcp_tools_for_llm('openai', ['role' => 'admin']));
    }

    public function test_no_tools_inside_even_with_a_late_filter(): void {
        $this->assertSame(['core__content-query', 'added_by_a_late_filter'], $this->tool_names());

        $inside = mpu_without_llm_tools(function () {
            return $this->tool_names();
        });

        $this->assertSame([], $inside);
        $this->assertSame(['core__content-query', 'added_by_a_late_filter'], $this->tool_names());
    }

    public function test_nested_calls_keep_tools_off_until_the_outer_one_ends(): void {
        $after_inner = mpu_without_llm_tools(function () {
            mpu_without_llm_tools(static function () {
                return null;
            });
            return $this->tool_names();
        });

        $this->assertSame([], $after_inner);
        $this->assertFalse(mpu_llm_tools_suppressed());
    }

    public function test_tools_come_back_when_the_call_throws(): void {
        try {
            mpu_without_llm_tools(static function () {
                throw new RuntimeException('provider blew up');
            });
            $this->fail('The exception should propagate.');
        } catch (RuntimeException $e) {
            $this->assertSame('provider blew up', $e->getMessage());
        }

        $this->assertFalse(mpu_llm_tools_suppressed());
        $this->assertSame(['core__content-query', 'added_by_a_late_filter'], $this->tool_names());
    }

    public function test_the_callback_result_is_returned(): void {
        $this->assertSame('MPU_USE_FALLBACK', mpu_without_llm_tools(static function () {
            return 'MPU_USE_FALLBACK';
        }));
    }
}
