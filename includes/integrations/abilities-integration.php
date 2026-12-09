<?php

/**
 * Abilities API Integration
 * 
 * Bridges MP Ukagaka with the WordPress Abilities API (Core or Plugin) to enable tool use for AI characters.
 * 
 * @package MP_Ukagaka
 * @subpackage Integrations
 */

if (!defined('ABSPATH')) {
    exit();
}

/**
 * Check if Abilities API is available
 * 
 * @return bool
 */
function mpu_is_mcp_active()
{
    // We now rely on the Core Abilities API
    return function_exists('wp_get_abilities');
}

/**
 * Get available Abilities formatted for LLM (OpenAI/Gemini/Claude format)
 * 
 * @param string $provider 'openai', 'gemini', 'claude', etc.
 * @param array  $context  Optional input role context.
 * @return array Tool definitions
 */
function mpu_get_mcp_tools_for_llm($provider = 'openai', array $context = [])
{
	// Inside mpu_without_llm_tools() no tool is offered, whatever any filter would add.
	if ( mpu_llm_tools_suppressed() ) {
		return array();
	}

    if (!mpu_is_mcp_active()) {
        return [];
    }

    // Resolve input role before exposing tool definitions to the LLM.
    if (empty($context) && function_exists('mpu_get_request_input_context')) {
        $context = mpu_get_request_input_context();
    }

    $role = class_exists('MPU_Input_Role')
        ? MPU_Input_Role::resolve($context)
        : (current_user_can('manage_options') ? 'admin' : 'visitor');

    // Get all registered abilities from Core
    $abilities = wp_get_abilities();
    $formatted_tools = [];

    foreach ($abilities as $ability) {
        $original_name = $ability->get_name();
        if (class_exists('MPU_Input_Role') && !MPU_Input_Role::can_use_ability($original_name, $role)) {
            continue;
        }

        // Sanitize name: replace / with __ to satisfy OpenAI/Gemini regex ^[a-zA-Z0-9_-]+$
        $name = str_replace('/', '__', $original_name);
        
        $description = $ability->get_description();
        $input_schema = $ability->get_input_schema();

        // Normalize for LLM: convert union types like ['object','null'] → 'object'
        if (!empty($input_schema)) {
            $input_schema = mpu_normalize_schema_for_llm($input_schema);
        }

        // Ensure input_schema is an object for JSON encoding if empty
        if (empty($input_schema)) {
            $input_schema = new stdClass();
        }

        // Format for OpenAI / Ollama
        if ($provider === 'openai' || $provider === 'ollama') {
            $formatted_tools[] = [
                'type' => 'function',
                'function' => [
                    'name' => $name,
                    'description' => $description,
                    'parameters' => $input_schema,
                ]
            ];
        }
    // Format for Gemini
        elseif ($provider === 'gemini') {
            // Remove additionalProperties from schema for Gemini
            $clean_schema = mpu_remove_additional_properties($input_schema);
            
            // 修正：如果是空陣列，強制轉為空物件，否則 json_encode 會變成 []
            // 即使前面已經檢查過 empty($input_schema)，但 mpu_remove_additional_properties 可能會把
            // 原本有內容 (只含 additionalProperties) 的 schema 變成空陣列，因此需二次檢查。
            if (empty($clean_schema)) {
                $clean_schema = new stdClass();
            }

            // Gemini expects "name", "description", "parameters" at top level
            $formatted_tools[] = [
                'name' => $name,
                'description' => $description,
                'parameters' => $clean_schema,
            ];
        }
        // Format for Claude
        elseif ($provider === 'claude') {
            // Ensure input_schema is valid and has 'type'
            if (empty($input_schema)) {
                $input_schema = [
                    'type' => 'object',
                    'properties' => new stdClass(),
                ];
            } elseif (is_array($input_schema) && !isset($input_schema['type'])) {
                 $input_schema['type'] = 'object';
            } elseif (is_object($input_schema) && !isset($input_schema->type)) {
                 $input_schema->type = 'object';
            }

            $formatted_tools[] = [
                'name' => $name,
                'description' => $description,
                'input_schema' => $input_schema,
            ];
        }
    }

	/**
	 * Filter the tool definitions exposed to the LLM for this call.
	 *
	 * The role whitelist decides who may use a tool; 這個 filter 決定「這一次要不要給」。
	 * 送禮／觸摸這類單回合演出用不到工具，卻會因為管理員身分而拿到全部 tool 定義，
	 * 白白增加 token 並讓模型有機會回 tool_use，而那條路徑沒有 tool loop 的善後處理。
	 * 回傳空陣列即等同這一次呼叫不開放 abilities.
	 *
	 * @param array  $formatted_tools Provider-formatted tool definitions.
	 * @param string $provider        Provider slug.
	 * @param string $role            Resolved MPU_Input_Role value.
	 * @param array  $context         Input role context.
	 */
	return apply_filters( 'mpu_mcp_tools_for_llm', $formatted_tools, $provider, $role, $context );
}

/**
 * Run an LLM call with no tool definitions attached.
 *
 * Single-turn lines (touch reactions, automatic talk) need no abilities. An
 * admin viewer would otherwise get every ability as a tool, which costs tokens
 * and lets one broken third-party schema fail the whole call.
 *
 * While the call runs, mpu_get_mcp_tools_for_llm() returns an empty list before
 * the mpu_mcp_tools_for_llm filter, so no filter at any priority can add tools back.
 * Calls may nest.
 *
 * @param callable $callback The call to make.
 * @return mixed What $callback returns.
 */
function mpu_without_llm_tools( callable $callback ) {
	$GLOBALS['mpu_llm_tools_suppressed'] = mpu_llm_tools_suppression_depth() + 1;
	try {
		return $callback();
	} finally {
		$GLOBALS['mpu_llm_tools_suppressed'] = max( 0, mpu_llm_tools_suppression_depth() - 1 );
	}
}

/**
 * How many mpu_without_llm_tools() calls are running.
 *
 * @return int
 */
function mpu_llm_tools_suppression_depth() {
	return isset( $GLOBALS['mpu_llm_tools_suppressed'] ) ? (int) $GLOBALS['mpu_llm_tools_suppressed'] : 0;
}

/**
 * Whether the current LLM call runs inside mpu_without_llm_tools().
 *
 * @return bool
 */
function mpu_llm_tools_suppressed() {
	return mpu_llm_tools_suppression_depth() > 0;
}

/**
 * Schema keywords whose value maps names to subschemas.
 *
 * The keys of these maps are property or definition names, not keywords: a
 * property may be called "type" or "additionalProperties" (core/content-query
 * has where.properties.type), so the schema walkers must not read them as keywords.
 *
 * @return string[]
 */
function mpu_schema_map_keywords() {
	return array( 'properties', 'patternProperties', 'definitions', '$defs' );
}

/**
 * Whether a "type" value is a union: a list of JSON Schema type names.
 *
 * @param mixed $type Value found under "type".
 * @return bool
 */
function mpu_is_schema_type_list( $type ) {
	if ( ! is_array( $type ) || empty( $type ) || array_values( $type ) !== $type ) {
		return false;
	}
	$names = array( 'string', 'number', 'integer', 'boolean', 'object', 'array', 'null' );
	foreach ( $type as $name ) {
		if ( ! is_string( $name ) || ! in_array( $name, $names, true ) ) {
			return false;
		}
	}
	return true;
}

/**
 * Normalize JSON Schema for LLM compatibility.
 * LLM providers require `type` to be a plain string; JSON Schema union types
 * like ['object', 'null'] are not accepted. This picks the first non-null type.
 *
 * @param array|object $schema
 * @param bool         $is_map Whether $schema is a name => subschema map (internal).
 * @return array|object
 */
function mpu_normalize_schema_for_llm( $schema, $is_map = false ) {
	$was_object = is_object( $schema );
	if ( $was_object ) {
		$schema = (array) $schema;
	}

	if ( ! is_array( $schema ) ) {
		return $schema;
	}

	// A union type is a list of JSON Schema type names; anything else under "type" is not one.
	if ( ! $is_map && isset( $schema['type'] ) && mpu_is_schema_type_list( $schema['type'] ) ) {
		$non_null       = array_values( array_diff( $schema['type'], array( 'null' ) ) );
		$schema['type'] = ! empty( $non_null ) ? $non_null[0] : 'object';
	}

	foreach ( $schema as $key => $value ) {
		if ( is_array( $value ) || is_object( $value ) ) {
			$child_is_map   = ! $is_map && in_array( $key, mpu_schema_map_keywords(), true );
			$schema[ $key ] = mpu_normalize_schema_for_llm( $value, $child_is_map );
		}
	}

	return $was_object ? (object) $schema : $schema;
}

/**
 * Remove 'additionalProperties' from schema recursively
 *
 * @param array|object $schema
 * @param bool         $is_map Whether $schema is a name => subschema map (internal).
 * @return array|object
 */
function mpu_remove_additional_properties( $schema, $is_map = false ) {
	if ( is_object( $schema ) ) {
		$schema = (array) $schema;
	}

	if ( ! is_array( $schema ) ) {
		return $schema;
	}

	// In a properties map this key is a property name; keep it.
	if ( ! $is_map && isset( $schema['additionalProperties'] ) ) {
		unset( $schema['additionalProperties'] );
	}

	foreach ( $schema as $key => $value ) {
		if ( is_array( $value ) || is_object( $value ) ) {
			$child_is_map   = ! $is_map && in_array( $key, mpu_schema_map_keywords(), true );
			$schema[ $key ] = mpu_remove_additional_properties( $value, $child_is_map );
		}
	}

	return $schema;
}

/**
 * Execute an Ability
 * 
 * @param string $tool_name
 * @param array $arguments
 * @param array $context Optional input role context.
 * @return mixed Result of the tool execution
 */
function mpu_execute_mcp_tool($tool_name, $arguments, array $context = [])
{
    if (!mpu_is_mcp_active()) {
        return new WP_Error('mcp_inactive', 'Abilities API is not active.');
    }

    // Resolve input role before executing tool calls.
    if (empty($context) && function_exists('mpu_get_request_input_context')) {
        $context = mpu_get_request_input_context();
    }

    // Sanitize name: convert __ back to /
    $lookup_name = $tool_name;
    if (strpos($tool_name, '__') !== false) {
        $lookup_name = str_replace('__', '/', $tool_name);
    }

    if (class_exists('MPU_Input_Role')) {
        $role = MPU_Input_Role::resolve($context);
        if (!MPU_Input_Role::can_use_ability($lookup_name, $role)) {
            return new WP_Error('permission_denied', 'This role is not allowed to use the requested tool.');
        }
    } elseif (!current_user_can('manage_options')) {
        return new WP_Error('permission_denied', 'Only administrators are allowed to use tools.');
    }

    // Try to get ability directly
    $ability = wp_get_ability($lookup_name);
    
    // Fallback: try original if lookup failed (maybe it really has __ ?)
    if (!$ability && $lookup_name !== $tool_name) {
        $ability = wp_get_ability($tool_name);
    }
    
    if (!$ability) {
        return new WP_Error('tool_not_found', "Ability '{$tool_name}' not found.");
    }

    try {
        // Execute using the Core API's execute method which handles validation and perms
        $result = $ability->execute($arguments);
        return $result;
    } catch (Exception $e) {
        return new WP_Error('execution_failed', $e->getMessage());
    }
}

/**
 * Initialize MCP Tools Manager
 */
/**
 * Initialize MCP Tools Manager
 */
function mpu_init_mcp_tools()
{
    static $initialized = false;
    if ($initialized) {
        return;
    }

    require_once plugin_dir_path(__FILE__) . '../mcp-tools/manager.php';
    if (class_exists('\MP_Ukagaka\McpTools\Manager')) {
        \MP_Ukagaka\McpTools\Manager::init();
        $initialized = true;
    }
}

if (did_action('plugins_loaded')) {
    mpu_init_mcp_tools();
} else {
    add_action('plugins_loaded', 'mpu_init_mcp_tools');
}


