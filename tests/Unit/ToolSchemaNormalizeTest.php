<?php

use PHPUnit\Framework\TestCase;

require_once MPU_TESTS_ROOT . '/includes/integrations/abilities-integration.php';

/**
 * Ability input schemas are sent to the providers as tool parameters. A property may be
 * named like a schema keyword: WordPress 7.2's core/content-query has where.properties.type.
 * Reading that property as the "type" keyword turned its subschema into the string "string",
 * and OpenAI rejected the whole request ("'string' is not of type 'object', 'boolean'").
 */
final class ToolSchemaNormalizeTest extends TestCase {
    /** The shape of core/content-query's "where" (WordPress 7.2), trimmed. */
    private function content_query_schema(): array {
        return [
            'type'                 => 'object',
            'additionalProperties' => false,
            'required'             => ['where'],
            'properties'           => [
                'where' => [
                    'type'                 => 'object',
                    'additionalProperties' => false,
                    'required'             => ['type'],
                    'properties'           => [
                        'type' => [
                            'type'        => 'string',
                            'enum'        => ['post', 'page'],
                            'description' => 'Post type.',
                        ],
                        'parent' => [
                            'type'    => ['integer', 'null'],
                            'minimum' => 0,
                        ],
                    ],
                ],
            ],
        ];
    }

    public function test_property_named_type_keeps_its_subschema(): void {
        $schema = mpu_normalize_schema_for_llm($this->content_query_schema());
        $type   = $schema['properties']['where']['properties']['type'];

        $this->assertIsArray($type);
        $this->assertSame('string', $type['type']);
        $this->assertSame(['post', 'page'], $type['enum']);
    }

    public function test_union_types_are_still_collapsed(): void {
        $schema = mpu_normalize_schema_for_llm($this->content_query_schema());

        $this->assertSame('integer', $schema['properties']['where']['properties']['parent']['type']);
        $this->assertSame(['type' => 'object'], mpu_normalize_schema_for_llm(['type' => ['null']]));
    }

    public function test_a_list_of_non_type_names_is_not_a_union(): void {
        $schema = ['type' => ['post', 'page']];

        $this->assertSame($schema, mpu_normalize_schema_for_llm($schema));
        $this->assertFalse(mpu_is_schema_type_list([['type' => 'string']]));
        $this->assertFalse(mpu_is_schema_type_list([]));
        $this->assertTrue(mpu_is_schema_type_list(['string', 'null']));
    }

    public function test_object_schemas_stay_objects(): void {
        $schema = json_decode(json_encode($this->content_query_schema()));
        $result = mpu_normalize_schema_for_llm($schema);

        $this->assertIsObject($result);
        $this->assertIsObject($result->properties->where->properties->type);
        $this->assertSame('string', $result->properties->where->properties->type->type);
    }

    public function test_gemini_cleanup_keeps_a_property_named_additional_properties(): void {
        $schema = [
            'type'                 => 'object',
            'additionalProperties' => false,
            'properties'           => [
                'additionalProperties' => ['type' => 'boolean'],
                'nested'               => [
                    'type'                 => 'object',
                    'additionalProperties' => ['type' => 'string'],
                ],
            ],
        ];

        $result = mpu_remove_additional_properties($schema);

        $this->assertArrayNotHasKey('additionalProperties', array_diff_key($result, ['properties' => true]));
        $this->assertSame(['type' => 'boolean'], $result['properties']['additionalProperties']);
        $this->assertSame(['type' => 'object'], $result['properties']['nested']);
    }
}
