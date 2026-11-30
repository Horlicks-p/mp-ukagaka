<?php

use PHPUnit\Framework\TestCase;

final class OllamaToolCallNormalizeTest extends TestCase {
    public function test_empty_arguments_array_becomes_stdclass(): void {
        $message = [
            'role' => 'assistant',
            'tool_calls' => [
                [
                    'function' => [
                        'name' => 'mp-ukagaka__get-bot-blocker-stats',
                        'arguments' => [], // PHP empty array from json_decode of {}
                    ],
                ],
            ],
        ];

        $normalized = mpu_normalize_ollama_assistant_message($message);

        $this->assertInstanceOf(stdClass::class, $normalized['tool_calls'][0]['function']['arguments']);
        // 確認 json_encode 後是 `{}` 而非 `[]`
        $this->assertSame('{}', json_encode($normalized['tool_calls'][0]['function']['arguments']));
    }

    public function test_non_empty_arguments_array_left_untouched(): void {
        $message = [
            'role' => 'assistant',
            'tool_calls' => [
                [
                    'function' => [
                        'name' => 'mp-ukagaka__ban-ip',
                        'arguments' => ['ip_address' => '1.2.3.4'],
                    ],
                ],
            ],
        ];

        $normalized = mpu_normalize_ollama_assistant_message($message);

        $this->assertSame(['ip_address' => '1.2.3.4'], $normalized['tool_calls'][0]['function']['arguments']);
    }

    public function test_string_arguments_left_untouched(): void {
        // 部分 provider / Ollama 版本送 string 形式的 arguments，不該動
        $message = [
            'role' => 'assistant',
            'tool_calls' => [
                [
                    'function' => [
                        'name' => 'mp-ukagaka__ban-ip',
                        'arguments' => '{"ip_address":"1.2.3.4"}',
                    ],
                ],
            ],
        ];

        $normalized = mpu_normalize_ollama_assistant_message($message);

        $this->assertSame('{"ip_address":"1.2.3.4"}', $normalized['tool_calls'][0]['function']['arguments']);
    }

    public function test_tool_call_arguments_decodes_json_string(): void {
        $tool_call = ['function' => ['name' => 'mp-ukagaka__ban-ip', 'arguments' => '{"ip_address":"1.2.3.4"}']];

        $this->assertSame(['ip_address' => '1.2.3.4'], mpu_get_ollama_tool_call_arguments($tool_call));
    }

    public function test_tool_call_arguments_keeps_native_object(): void {
        $tool_call = ['function' => ['name' => 'mp-ukagaka__ban-ip', 'arguments' => ['ip_address' => '1.2.3.4']]];

        $this->assertSame(['ip_address' => '1.2.3.4'], mpu_get_ollama_tool_call_arguments($tool_call));
    }

    public function test_tool_call_arguments_accepts_empty_object(): void {
        // 沒有 arguments 欄位、合法的 {}，以及原生 Ollama {} 被 json_decode 成的 [] 都是無參數呼叫
        $this->assertSame([], mpu_get_ollama_tool_call_arguments(['function' => ['name' => 'a']]));
        $this->assertSame([], mpu_get_ollama_tool_call_arguments(['function' => ['name' => 'a', 'arguments' => '{}']]));
        $this->assertSame([], mpu_get_ollama_tool_call_arguments(['function' => ['name' => 'a', 'arguments' => []]]));
    }

    /**
     * @dataProvider malformed_arguments
     */
    public function test_tool_call_arguments_rejects_non_objects($arguments): void {
        $result = mpu_get_ollama_tool_call_arguments(['function' => ['name' => 'a', 'arguments' => $arguments]]);

        $this->assertInstanceOf(WP_Error::class, $result);
    }

    public function malformed_arguments(): array {
        return [
            'invalid json'      => ['not json'],
            'empty string'      => [''],
            'json scalar'       => ['"scalar"'],
            'json null'         => ['null'],
            'explicit null'     => [null],
            'json list'         => ['["a","b"]'],
            'json empty list'   => ['[]'],
            'native list'       => [['a', 'b']],
            'native scalar'     => [42],
        ];
    }

    public function test_malformed_arguments_are_reported_without_running_the_tool(): void {
        $args = mpu_get_ollama_tool_call_arguments(['function' => ['name' => 'mp-ukagaka__clear-bot-blocker-data', 'arguments' => 'not json']]);

        $result = mpu_execute_ollama_tool_call('mp-ukagaka__clear-bot-blocker-data', $args);

        $this->assertSame(['error' => 'Tool arguments must be a JSON object.'], $result);
    }

    public function test_loop_guard_lets_a_corrected_call_through(): void {
        require_once MPU_TESTS_ROOT . '/includes/llm/tool-loop-guard.php';
        $state = [];

        // 無效的 "[]" 和合法的 "{}" 解碼後都是空陣列；簽章必須不同，否則修正後的呼叫會被當成迴圈
        $bad  = ['function' => ['name' => 'a', 'arguments' => '[]']];
        $good = ['function' => ['name' => 'a', 'arguments' => '{}']];
        $this->assertTrue(mpu_tool_loop_guard_check($state, 'ollama', 0, 'a', mpu_get_ollama_tool_call_guard_args($bad, mpu_get_ollama_tool_call_arguments($bad))));
        $this->assertTrue(mpu_tool_loop_guard_check($state, 'ollama', 1, 'a', mpu_get_ollama_tool_call_guard_args($good, mpu_get_ollama_tool_call_arguments($good))));
    }

    public function test_loop_guard_still_blocks_a_repeated_malformed_call(): void {
        require_once MPU_TESTS_ROOT . '/includes/llm/tool-loop-guard.php';
        $state = [];
        $bad   = ['function' => ['name' => 'a', 'arguments' => 'not json']];
        $guard = mpu_get_ollama_tool_call_guard_args($bad, mpu_get_ollama_tool_call_arguments($bad));

        $this->assertTrue(mpu_tool_loop_guard_check($state, 'ollama', 0, 'a', $guard));
        $this->assertInstanceOf(WP_Error::class, mpu_tool_loop_guard_check($state, 'ollama', 1, 'a', $guard));
    }

    public function test_num_ctx_matches_thinking_state(): void {
        $this->assertSame(8192, mpu_get_ollama_num_ctx(true, true));
        $this->assertSame(4096, mpu_get_ollama_num_ctx(true, false));
        $this->assertNull(mpu_get_ollama_num_ctx(false, false));
    }

    public function test_message_without_tool_calls_passes_through(): void {
        $message = ['role' => 'assistant', 'content' => 'hello'];

        $normalized = mpu_normalize_ollama_assistant_message($message);

        $this->assertSame($message, $normalized);
    }

    public function test_multiple_tool_calls_each_normalized(): void {
        $message = [
            'role' => 'assistant',
            'tool_calls' => [
                ['function' => ['name' => 'a', 'arguments' => []]],
                ['function' => ['name' => 'b', 'arguments' => ['x' => 1]]],
                ['function' => ['name' => 'c', 'arguments' => []]],
            ],
        ];

        $normalized = mpu_normalize_ollama_assistant_message($message);

        $this->assertInstanceOf(stdClass::class, $normalized['tool_calls'][0]['function']['arguments']);
        $this->assertSame(['x' => 1], $normalized['tool_calls'][1]['function']['arguments']);
        $this->assertInstanceOf(stdClass::class, $normalized['tool_calls'][2]['function']['arguments']);
    }
}
