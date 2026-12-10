<?php

use PHPUnit\Framework\TestCase;

/**
 * Exercise both OpenAI chat transports with the real tool filter and tool loop.
 *
 * @runTestsInSeparateProcesses
 * @preserveGlobalState disabled
 */
final class OpenAIChatToolIsolationTest extends TestCase {
    private $log_file;
    private $previous_error_log;
    private $events = [];

    protected function setUp(): void {
        $GLOBALS['_mpu_test_current_user_can'] = true;
        $GLOBALS['_mpu_openai_chat_fixture'] = ['replies' => [], 'requests' => [], 'tool_calls' => []];
        $this->log_file = tempnam(sys_get_temp_dir(), 'mpu-openai-tools-');
        $this->previous_error_log = ini_set('error_log', $this->log_file);

        if (!defined('MPU_MAX_TOOL_TURNS')) {
            define('MPU_MAX_TOOL_TURNS', 3);
        }
        if (!function_exists('is_wp_error')) {
            function is_wp_error($value) { return $value instanceof WP_Error; }
        }
        if (!function_exists('wp_get_abilities')) {
            function wp_get_abilities() { return []; }
        }
        function wp_get_ability($name) {
            return new class($name) {
                private $name;
                public function __construct($name) { $this->name = $name; }
                public function execute($arguments) {
                    $GLOBALS['_mpu_openai_chat_fixture']['tool_calls'][] = [$this->name, $arguments];
                    return ['result' => 'ok'];
                }
            };
        }
        function mpu_test_openai_chat_reply($args) {
            $fixture = &$GLOBALS['_mpu_openai_chat_fixture'];
            $fixture['requests'][] = json_decode($args['body'], true);
            if (empty($fixture['replies'])) {
                throw new LogicException('Unexpected OpenAI request');
            }
            return array_shift($fixture['replies']);
        }
        function wp_remote_post($url, $args) { return mpu_test_openai_chat_reply($args); }
        function wp_remote_retrieve_response_code($response) { return $response['status']; }
        function wp_remote_retrieve_body($response) { return $response['body']; }
        function mpu_stream_api_request($url, $args, $on_chunk) {
            $reply = mpu_test_openai_chat_reply($args);
            foreach ($reply['chunks'] as $chunk) {
                $on_chunk('data: ' . json_encode(['choices' => [$chunk]]) . "\n\n");
            }
            if ($reply['status'] !== 200) {
                return new WP_Error('http_error', 'OpenAI returned an error', ['status' => $reply['status'], 'body' => $reply['body']]);
            }
            return true;
        }

        require_once MPU_TESTS_ROOT . '/includes/llm/tool-loop-guard.php';
        require_once MPU_TESTS_ROOT . '/includes/integrations/abilities-integration.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/providers/interface-mpu-ai-provider.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/providers/class-mpu-ai-provider-base.php';
        require_once MPU_TESTS_ROOT . '/includes/llm/providers/class-mpu-ai-provider-openai.php';
    }

    protected function tearDown(): void {
        ini_set('error_log', (string) $this->previous_error_log);
        if ($this->log_file) {
            unlink($this->log_file);
        }
    }

    public function transports(): array {
        return ['JSON' => [false], 'SSE' => [true]];
    }

    /** @dataProvider transports */
    public function test_skips_malformed_subschema_and_keeps_good_tools(bool $stream): void {
        $broken = ['type' => 'object', 'properties' => ['where' => ['properties' => ['type' => 'PROMPT_SENTINEL']]]];
        $ok = ['type' => 'object', 'properties' => ['where' => [
            'type' => 'object', 'properties' => ['type' => ['type' => 'string', 'enum' => ['post', 'page']], 'allowed' => false],
        ]]];
        $result = $this->chat($stream, [
            $this->tool('broken', $broken), $this->tool('good', $ok),
            ['type' => 'function', 'function' => ['name' => 'no_parameters']],
        ], [$this->text_reply()]);

        $this->assert_success($stream, $result);
        $requests = $this->requests();
        $this->assertCount(1, $requests);
        $this->assertSame(['good', 'no_parameters'], $this->tool_names($requests[0]));
        $this->assertSame($ok, $requests[0]['tools'][0]['function']['parameters']);
        $log = file_get_contents($this->log_file);
        $this->assertStringContainsString('name=broken, reason=invalid_parameters', $log);
        $this->assertStringNotContainsString('PROMPT_SENTINEL', $log);
    }

    /** @dataProvider transports */
    public function test_removes_only_the_index_openai_rejects_and_runs_the_remaining_tool(bool $stream): void {
        $result = $this->chat($stream, [
            $this->tool('removed_locally', 'bad'), $this->tool('good'), $this->tool('rejected'), $this->tool('other'),
        ], [$this->schema_error(1), $this->call_tool('good'), $this->text_reply()]);

        $this->assert_success($stream, $result);
        $requests = $this->requests();
        $this->assertCount(3, $requests);
        $this->assertSame(['good', 'rejected', 'other'], $this->tool_names($requests[0]));
        $this->assertSame(['good', 'other'], $this->tool_names($requests[1]));
        $this->assertSame(['good', 'other'], $this->tool_names($requests[2]));
        $this->assertSame($requests[0]['messages'], $requests[1]['messages']);
        $this->assertSame([['good', []]], $GLOBALS['_mpu_openai_chat_fixture']['tool_calls']);
        $log = file_get_contents($this->log_file);
        $this->assertStringContainsString('index=1, name=rejected, reason=provider_schema_rejection', $log);
        $this->assertStringNotContainsString('RESPONSE_SENTINEL', $log);
    }

    /** @dataProvider transports */
    public function test_removing_the_last_tool_also_omits_tool_choice(bool $stream): void {
        $result = $this->chat($stream, [$this->tool('rejected')], [$this->schema_error(0), $this->text_reply()]);

        $this->assert_success($stream, $result);
        $requests = $this->requests();
        $this->assertCount(2, $requests);
        $this->assertArrayNotHasKey('tools', $requests[1]);
        $this->assertArrayNotHasKey('tool_choice', $requests[1]);
    }

    /** @dataProvider transports */
    public function test_a_second_schema_error_is_returned_without_another_retry(bool $stream): void {
        $result = $this->chat($stream, [$this->tool('one'), $this->tool('two')], [$this->schema_error(0), $this->schema_error(0)]);

        $this->assertInstanceOf(WP_Error::class, $result);
        $this->assertCount(2, $this->requests());
        $this->assertSame(['two'], $this->tool_names($this->requests()[1]));
    }

    public function unisolatable_errors(): array {
        $cases = [];
        foreach ($this->transports() as $transport => [$stream]) {
            $cases[$transport . ' missing index'] = [$stream, null, 400, 'invalid_function_parameters'];
            $cases[$transport . ' out of range'] = [$stream, 4, 400, 'invalid_function_parameters'];
            $cases[$transport . ' wrong code'] = [$stream, 0, 400, 'invalid_request'];
            $cases[$transport . ' rate limit'] = [$stream, 0, 429, 'invalid_function_parameters'];
        }
        return $cases;
    }

    /** @dataProvider unisolatable_errors */
    public function test_does_not_guess_which_tool_to_remove(bool $stream, ?int $index, int $status, string $code): void {
        $result = $this->chat($stream, [$this->tool('good')], [$this->schema_error($index, $status, $code)]);
        $this->assertInstanceOf(WP_Error::class, $result);
        $this->assertCount(1, $this->requests());
    }

    /** @dataProvider transports */
    public function test_never_retries_a_later_turn_after_executing_a_tool(bool $stream): void {
        $result = $this->chat($stream, [$this->tool('one'), $this->tool('two')], [$this->call_tool('one'), $this->schema_error(1)]);

        $this->assertInstanceOf(WP_Error::class, $result);
        $this->assertCount(2, $this->requests());
        $this->assertSame([['one', []]], $GLOBALS['_mpu_openai_chat_fixture']['tool_calls']);
    }

    public function test_stream_does_not_retry_after_emitting_content(): void {
        $error = $this->schema_error(0);
        $error['chunks'] = [['delta' => ['content' => 'partial']]];
        $result = $this->chat(true, [$this->tool('good')], [$error]);

        $this->assertInstanceOf(WP_Error::class, $result);
        $this->assertCount(1, $this->requests());
        $this->assertSame([['delta', ['text' => 'partial']]], $this->events);
    }

    public function test_stream_does_not_retry_or_execute_a_buffered_tool_after_an_error(): void {
        $error = $this->schema_error(0);
        $error['chunks'] = [['delta' => ['tool_calls' => [['index' => 0, 'id' => 'call_1', 'function' => ['name' => 'good']]]]]];
        $result = $this->chat(true, [$this->tool('good')], [$error]);

        $this->assertInstanceOf(WP_Error::class, $result);
        $this->assertCount(1, $this->requests());
        $this->assertSame([], $GLOBALS['_mpu_openai_chat_fixture']['tool_calls']);
        $this->assertSame([], $this->events);
    }

    private function chat(bool $stream, array $tools, array $replies) {
        add_filter('mpu_mcp_tools_for_llm', static function () use ($tools) { return $tools; }, 20);
        $GLOBALS['_mpu_openai_chat_fixture']['replies'] = $replies;
        $provider = new MPU_AI_Provider_OpenAI();
        $args = ['api_key' => 'test-key', 'messages' => [['role' => 'user', 'content' => 'Test request']]];
        if (!$stream) {
            return $provider->generate_chat($args);
        }
        return $provider->generate_chat_stream($args, function ($event, $data) {
            $this->events[] = [$event, $data];
        });
    }

    private function requests(): array {
        return $GLOBALS['_mpu_openai_chat_fixture']['requests'];
    }

    private function assert_success(bool $stream, $result): void {
        if ($stream) {
            $this->assertNull($result);
            $this->assertSame(['delta', ['text' => 'Done']], end($this->events));
        } else {
            $this->assertSame('Done', $result);
        }
    }

    private function tool_names(array $request): array {
        return array_column(array_column($request['tools'], 'function'), 'name');
    }

    private function tool(string $name, $parameters = null): array {
        return ['type' => 'function', 'function' => ['name' => $name, 'parameters' => $parameters ?? ['type' => 'object']]];
    }

    private function schema_error(?int $index, int $status = 400, string $code = 'invalid_function_parameters'): array {
        return ['status' => $status, 'chunks' => [], 'body' => json_encode(['error' => [
            'code' => $code, 'type' => 'invalid_request_error', 'message' => 'Invalid schema RESPONSE_SENTINEL',
            'param' => $index === null ? null : "tools[$index].function.parameters",
        ]])];
    }

    private function text_reply(): array {
        return [
            'status' => 200,
            'chunks' => [['delta' => ['content' => 'Done'], 'finish_reason' => 'stop']],
            'body' => json_encode(['choices' => [['message' => ['role' => 'assistant', 'content' => 'Done']]]]),
        ];
    }

    private function call_tool(string $name): array {
        $call = ['id' => 'call_1', 'type' => 'function', 'function' => ['name' => $name, 'arguments' => '{}']];
        return [
            'status' => 200,
            'chunks' => [['delta' => ['tool_calls' => [['index' => 0] + $call]], 'finish_reason' => 'tool_calls']],
            'body' => json_encode(['choices' => [['message' => ['role' => 'assistant', 'tool_calls' => [$call]]]]]),
        ];
    }
}
