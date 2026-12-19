# MP Ukagaka API Reference

> 📚 Complete Function, Hooks, and REST Endpoints Reference (v2.46.4)

---

## 📑 Table of Contents

1. [PHP Functions](#php-functions)
2. [WordPress Hooks](#wordpress-hooks)
3. [REST Endpoints](#rest-endpoints)
4. [JavaScript Functions](#javascript-functions)
5. [Special Codes](#special-codes)

---

## PHP Functions

### Core Functions (core-functions.php)

#### mpu_default_opt()

Gets the default options.

```php
/**
 * @return array Default options array
 */
function mpu_default_opt()
```

**Example:**

```php
$defaults = mpu_default_opt();
echo $defaults['auto_talk_interval']; // 8
```

---

#### mpu_get_option()

Gets plugin options (cached).

```php
/**
 * @return array Options array
 */
function mpu_get_option()
```

**Example:**

```php
$mpu_opt = mpu_get_option();
if ($mpu_opt['ai_enabled']) {
    // AI is enabled
}
```

---

#### mpu_count_total_msg()

Calculates the total number of dialogue messages across all Ukagakas.

```php
/**
 * @return int Total message count
 */
function mpu_count_total_msg()
```

---

### Utility Functions (utility-functions.php)

#### mpu_array2str()

Converts an array to a string (separated by line breaks).

```php
/**
 * @param array $arr Input array
 * @return string Output string
 */
function mpu_array2str($arr = [])
```

**Example:**

```php
$messages = ['Dialogue 1', 'Dialogue 2', 'Dialogue 3'];
$str = mpu_array2str($messages);
// Result:
// Dialogue 1
//
// Dialogue 2
//
// Dialogue 3
```

---

#### mpu_str2array()

Converts a string to an array, with one entry per non-empty line.

```php
/**
 * @param string $str Input string
 * @return array Output array
 */
function mpu_str2array($str = "")
```

**Example:**

```php
$str = "Dialogue 1\n\nDialogue 2\n\nDialogue 3";
$messages = mpu_str2array($str);
// Result: ['Dialogue 1', 'Dialogue 2', 'Dialogue 3']
```

---

#### mpu_output_filter()

HTML output filter.

```php
/**
 * @param string $str Input string
 * @return string Filtered string
 */
function mpu_output_filter($str)
```

---

#### mpu_js_filter()

JavaScript output filter (escapes quotes and special characters).

```php
/**
 * @param string $str Input string
 * @return string Filtered string
 */
function mpu_js_filter($str)
```

---

#### mpu_secure_file_read()

Safely reads a file.

```php
/**
 * @param string $file_path File path (must be within the dialogs/ directory)
 * @return string|WP_Error File content or error
 */
function mpu_secure_file_read($file_path)
```

**Example:**

```php
$content = mpu_secure_file_read('/path/to/file.txt');
if (is_wp_error($content)) {
    echo $content->get_error_message();
} else {
    echo $content;
}
```

**Possible Errors:**

| Error Code         | Description                    |
| ------------------ | ------------------------------ |
| `file_not_found`   | File not found                 |
| `path_not_allowed` | Path not allowed to be read    |
| `file_too_large`   | File is too large to read      |
| `read_failed`      | Failed to read file            |

---

#### mpu_secure_file_write()

Safely writes to a file.

```php
/**
 * @param string $file_path File path
 * @param string $content File content
 * @return bool|WP_Error Success or error
 */
function mpu_secure_file_write($file_path, $content)
```

**Possible Errors:**

| Error Code         | Description                     |
| ------------------ | ------------------------------- |
| `mkdir_failed`     | Failed to create directory      |
| `path_not_allowed` | Path not allowed to be written  |
| `invalid_filename` | Invalid filename                |
| `write_failed`     | Failed to write to file         |

---

#### mpu_encrypt_api_key()

Encrypts the API Key with AES-256-GCM (`mpu_enc2:`), while keeping read compatibility for legacy `mpu_enc:` / `mpu_obf:` values.

```php
/**
 * @param string $api_key Raw API Key
 * @return string Encrypted string, or an empty string when AUTH_KEY or OpenSSL is unavailable
 */
function mpu_encrypt_api_key($api_key)
```

---

#### mpu_decrypt_api_key()

Decrypts the API Key.

```php
/**
 * @param string $encrypted Encrypted string
 * @return string Decrypted API Key
 */
function mpu_decrypt_api_key($encrypted_key)
```

---

#### mpu_get_client_ip()

Gets the client's real IP address (supports reverse proxies).

```php
/**
 * @return string Client IP address
 */
function mpu_get_client_ip()
```

---

#### mpu_fetch_external_api()

General external API request function (with caching).

```php
/**
 * @param string $cache_key Cache key
 * @param string $url API endpoint URL
 * @param int $cache_duration Cache duration (seconds)
 * @param array $options Additional options
 * @return array|string|null API response data
 */
function mpu_fetch_external_api($cache_key, $url, $cache_duration = MPU_CACHE_DEFAULT, $options = [])
```

---

#### mpu_render_prompt_template()

Renders a prompt template, replacing `{{variable_name}}` with actual values.

```php
/**
 * @param string $template Template string
 * @param array $variables Variable array
 * @return string Replaced string
 */
function mpu_render_prompt_template($template, $variables = [])
```

---

#### mpu_get_current_user_info()

Gets the current WordPress user's information.

```php
/**
 * @return array Current user information array
 */
function mpu_get_current_user_info()
```

---

#### mpu_get_wordpress_info()

Gets WordPress site information (including basic info and statistics).

```php
/**
 * @return array WordPress site information array
 */
function mpu_get_wordpress_info()
```

---

#### mpu_get_provider_api_key()

Gets the decrypted API Key for the specified AI provider.

```php
/**
 * @param string $provider AI provider name (gemini, openai, claude, ollama)
 * @param array|null $mpu_opt Options array
 * @return string Decrypted API Key
 */
function mpu_get_provider_api_key($provider, $mpu_opt = null)
```

---

#### mpu_get_current_provider()

Gets the currently enabled AI provider name.

```php
/**
 * @param array|null $mpu_opt Options array
 * @return string AI provider name
 */
function mpu_get_current_provider($mpu_opt = null)
```

---

### AI Functions (ai-functions.php)

#### mpu_call_ai_api()

Calls an AI API (automatically selects the provider). Supports Gemini, OpenAI, Claude.

```php
/**
 * @param string $provider AI provider ('gemini', 'openai', 'claude', 'ollama')
 * @param string $api_key API Key
 * @param string $system_prompt System prompt (character setting)
 * @param string $user_prompt User prompt
 * @param string $language Language setting ('zh-TW', 'ja', 'en')
 * @param array|null $mpu_opt Plugin options (for getting model name)
 * @param int|null $max_tokens Max tokens (optional)
 * @return string|WP_Error AI response or error
 */
function mpu_call_ai_api(
    $provider,
    $api_key,
    $system_prompt,
    $user_prompt,
    $language,
    $mpu_opt = null,
    $max_tokens = null
)
```

**Example:**

```php
$response = mpu_call_ai_api(
    'gemini',
    $api_key,
    'You are a friendly assistant. Keep responses short.',
    'What is this article about?',
    'en',
    $mpu_opt
);
if (!is_wp_error($response)) {
    echo $response;
}
```

---

#### mpu_get_language_instruction()

Gets the language instruction string.

```php
/**
 * @param string $language Language code (zh-TW, ja, en)
 * @return string Language instruction
 */
function mpu_get_language_instruction($language)
```

**Return Values:**

| Language Code | Return Value |
| -------- | ---------------------------- |
| `zh-TW`  | `請用繁體中文回覆。` |
| `ja`     | `日本語で返答してください。` |
| `en`     | `Please reply in English.` |

---

### API Cache Functions (api-cache.php)

> 💡 **New in v2.5.6**: API caching system. Uses WordPress Transient API to cache AI API responses, reducing duplicate requests and costs.

#### mpu_is_api_cache_enabled()

Checks if API caching is enabled.

```php
/**
 * @return bool
 */
function mpu_is_api_cache_enabled()
```

---

#### mpu_get_api_cache_ttl()

Gets the cache TTL (seconds).

```php
/**
 * @return int Default 3600 seconds (1 hour), range 300-86400 seconds
 */
function mpu_get_api_cache_ttl()
```

---

#### mpu_generate_cache_key()

Generates a cache key.

```php
/**
 * @param string   $provider      Provider
 * @param string   $model         Model name
 * @param string   $language      Language code
 * @param int|null $max_tokens    Max tokens
 * @param string   $system_prompt System prompt
 * @param string   $user_prompt   User prompt
 * @param string   $endpoint      Endpoint for local providers (optional)
 * @return string Cache key
 */
function mpu_generate_cache_key($provider, $model, $language, $max_tokens, $system_prompt, $user_prompt, $endpoint = '')
```

---

#### mpu_get_cached_api_response()

Gets an API response from cache.

```php
/**
 * @param string $cache_key Cache key
 * @return string|false Cached response or false
 */
function mpu_get_cached_api_response($cache_key)
```

---

#### mpu_set_cached_api_response()

Stores an API response into the cache.

```php
/**
 * @param string $cache_key Cache key
 * @param string $response API response
 * @return bool
 */
function mpu_set_cached_api_response($cache_key, $response)
```

---

#### mpu_clear_all_api_cache()

Clears all LLM API caches.

```php
/**
 * @return int Number of cleared caches
 */
function mpu_clear_all_api_cache()
```

---

#### mpu_get_api_cache_stats()

Gets API cache statistics.

```php
/**
 * @return array ['count' => int, 'ttl' => int, 'enabled' => bool]
 */
function mpu_get_api_cache_stats()
```

---

### LLM Functions (llm-functions.php)

> 💡 **Updated in 2.2.0**: LLM functionality upgraded to a **Universal LLM Interface**, supporting Ollama, Gemini, OpenAI, and Claude.

#### mpu_is_remote_endpoint()

Checks if an endpoint is a remote connection.

```php
/**
 * @param string $endpoint Ollama endpoint URL
 * @return bool Is remote connection (true = remote, false = local)
 */
function mpu_is_remote_endpoint($endpoint)
```

**Example:**

```php
$is_remote = mpu_is_remote_endpoint('https://your-domain.com'); // true
$is_local = mpu_is_remote_endpoint('http://localhost:11434');  // false
```

---

#### mpu_get_ollama_timeout()

Gets the appropriate timeout based on endpoint type and operation.

```php
/**
 * @param string $endpoint Ollama endpoint URL
 * @param string $operation_type Operation type: 'check', 'api_call', 'test'
 * @return int Timeout (seconds)
 */
function mpu_get_ollama_timeout($endpoint, $operation_type = 'api_call')
```

**Example:**

```php
$timeout = mpu_get_ollama_timeout('https://your-domain.com', 'api_call'); // 90
$timeout = mpu_get_ollama_timeout('http://localhost:11434', 'check');      // 3
```

---

#### mpu_validate_ollama_endpoint()

Validates and normalizes an Ollama endpoint URL.

```php
/**
 * @param string $endpoint Raw endpoint URL
 * @return string|WP_Error Normalized URL or error
 */
function mpu_validate_ollama_endpoint($endpoint)
```

**Example:**

```php
$validated = mpu_validate_ollama_endpoint('https://your-domain.com');
if (is_wp_error($validated)) {
    echo $validated->get_error_message();
} else {
    echo $validated; // 'https://your-domain.com'
}
```

---

#### mpu_check_ollama_available()

Checks if the Ollama service is available (quick check, cached).

```php
/**
 * @param string $endpoint Ollama endpoint
 * @param string $model Model name
 * @return bool Service availability
 */
function mpu_check_ollama_available($endpoint, $model)
```

**Example:**

```php
if (mpu_check_ollama_available('https://your-domain.com', 'qwen3:8b')) {
    // Service available
}
```

---

#### mpu_generate_llm_dialogue()

Generates random dialogue using LLMs (replaces built-in dialogue). Supports all AI providers (Ollama, Gemini, OpenAI, Claude).

```php
/**
 * @param string $ukagaka_name Character name
 * @param string $last_response Previous AI response (to avoid repetition)
 * @param array $response_history Response history array (for stricter repetition detection)
 * @param int $last_visit_hours Hours since last visit (-1 default means no data)
 * @return string|false Generated dialogue content, false on failure
 */
function mpu_generate_llm_dialogue($ukagaka_name = 'default_1', $last_response = '', $response_history = [], $last_visit_hours = -1)
```

**Example:**

```php
$dialogue = mpu_generate_llm_dialogue('frieren');
if ($dialogue !== false) {
    echo $dialogue;
}

// With repetition detection
$dialogue = mpu_generate_llm_dialogue('frieren', 'Last response', ['Response1', 'Response2']);
```

**Features:**

- Uses optimized XML-structured System Prompt
- Supports anti-repetition mechanism (similarity detection)
- Automatically integrates WordPress info, user info, and visitor info
- Supports 70+ Frieren-style dialogue examples

**Available Filter Hooks (v2.5.7):**

| Filter | Description | Parameters |
| ----------------------- | -------------------------- | --------------------------------------------------------- |
| `mpu_llm_system_prompt` | Modifies System Prompt | `$prompt`, `$ukagaka_name`, `$personality_id`, `$context` |
| `mpu_llm_user_prompt` | Injects extra context before chat instructions | `$prompt`, `$ukagaka_name`, `$personality_id` |

**Usage Example (Security Alert Integration):**

```php
add_filter('mpu_llm_user_prompt', function($prompt, $ukagaka_name, $personality_id) {
    $attack_info = get_transient('mpu_llar_attack_info');
    if ($attack_info) {
        return $prompt . "\n【Security Alert】\n" . $attack_info;
    }
    return $prompt;
}, 10, 3);
```

---

#### mpu_is_llm_replace_dialogue_enabled()

Checks if LLM replacement of built-in dialogue is enabled.

```php
/**
 * @return bool
 */
function mpu_is_llm_replace_dialogue_enabled()
```

---

#### mpu_get_visitor_info_for_llm()

Gets visitor info (for LLM dialogue generation). Integrates Slimstat data, including BOT detection and geolocation.

```php
/**
 * @return array Visitor info array
 */
function mpu_get_visitor_info_for_llm()
```

**Return Value:**

```php
[
    'is_bot' => false,                    // Is BOT
    'browser_type' => 0,                  // Browser type (0=normal, 1=BOT, 2=mobile)
    'browser_name' => 'Chrome',           // Browser name (BOT name)
    'slimstat_enabled' => true,           // Is Slimstat enabled
    'slimstat_country' => 'US',           // Country code
    'slimstat_city' => 'New York',        // City name
]
```

---

#### mpu_get_visitor_status_text()

Gets visitor status text (BOT or geolocation).

```php
/**
 * @param array $visitor_info Visitor info
 * @return string Visitor status description
 */
function mpu_get_visitor_status_text($visitor_info)
```

**Example:**

```php
$visitor_info = mpu_get_visitor_info_for_llm();
$status = mpu_get_visitor_status_text($visitor_info);
// Could return: '🤖 BOT: Googlebot' or 'From US / New York'
```

---

#### mpu_weighted_random_select()

Randomly selects a category from a category array based on weights.

```php
/**
 * @param array $categories Category array (key => value)
 * @param array $weights Weights array (key => weight), higher value = higher chance
 * @return string Selected category key
 */
function mpu_weighted_random_select($categories, $weights)
```

**Usage Example:**

```php
$categories = [
    'greeting' => ['Greeting 1', 'Greeting 2'],
    'casual' => ['Casual 1', 'Casual 2'],
    'tech_observation' => ['Tech 1', 'Tech 2'],
];

$weights = [
    'greeting' => 10,
    'casual' => 10,
    'tech_observation' => 3,  // Lower weight for tech observation
];

$selected = mpu_weighted_random_select($categories, $weights);
// Could return: 'greeting', 'casual' or 'tech_observation'
// tech_observation selection chance is approx 30% of others
```

**Notes:**

- If a category is not set in weights, default is 5
- If total weight is 0, uses uniform random selection (`array_rand()`)
- Higher weight values increase selection chance

---

#### mpu_build_optimized_system_prompt()

Builds an optimized System Prompt (XML structured version).

```php
/**
 * @param array $mpu_opt Plugin options
 * @param array $wp_info WordPress info
 * @param array $user_info User info
 * @param array $visitor_info Visitor info
 * @param string $ukagaka_name Character name
 * @param string $time_context Time context (morning/afternoon/evening/late night)
 * @param string $language Language setting
 * @return string Optimized system prompt
 */
function mpu_build_optimized_system_prompt(
    $mpu_opt,
    $wp_info,
    $user_info,
    $visitor_info,
    $ukagaka_name,
    $time_context,
    $language
)
```

**Returned XML Structure:**

```xml
<character>
Name: {Character Name}
Core Setting: {System Prompt from Admin}
Style Traits: ...
</character>
<knowledge_base>
{Compressed Context Info}
</knowledge_base>
<behavior_rules>
  <must_do>...</must_do>
  <should_do>...</should_do>
  <must_not_do>...</must_not_do>
</behavior_rules>
<response_style_examples>
{70+ Dialogue Examples}
</response_style_examples>
<current_context>
Time: {Time Context}
Language: {Language Setting}
</current_context>
```

---

#### mpu_calculate_text_similarity()

Calculates similarity between two texts (for repetition prevention).

```php
/**
 * @param string $text1 First text
 * @param string $text2 Second text
 * @param bool $text1_normalized Is $text1 already normalized
 * @return float Similarity (0.0-1.0)
 */
function mpu_calculate_text_similarity($text1, $text2, $text1_normalized = false)
```

**Example:**

```php
$similarity = mpu_calculate_text_similarity('Hello there.', 'Hello there.');
// Returns: 1.0 (exact match)

$similarity = mpu_calculate_text_similarity('Hello there.', 'How are you?');
// Returns: 0.0 (completely different)
```

---

### Prompt Category Management (prompt-categories.php)

> 💡 **New in v2.2.0**: Prompt category instruction management module, used for category instructions and dynamic weight configuration during LLM dialogue generation.

#### mpu_get_static_prompt_categories()

Gets static category instructions (uses cache to avoid rebuilds).

```php
/**
 * @param string|null $personality_id Personality ID (optional, defaults to current)
 * @return array Static category instructions array
 */
function mpu_get_static_prompt_categories($personality_id = null)
```

---

#### mpu_add_statistics_prompts()

Adds dynamic statistics category instructions. Generates dialogue instructions based on WordPress statistics.

```php
/**
 * @param array &$categories Category array (passed by reference)
 * @param array $wp_info WordPress info
 * @param string|null $personality_id Personality ID (optional, defaults to current)
 * @return void
 */
function mpu_add_statistics_prompts(&$categories, $wp_info, $personality_id = null)
```

---

#### mpu_build_prompt_categories()

Builds category instructions for User Prompt. This function generates dialogue instructions for different categories, used for the "Replace Built-in Dialogue with LLM" feature.

```php
/**
 * @param array $wp_info WordPress info
 * @param array $visitor_info Visitor info
 * @param string $time_context Time context
 * @param string $theme_name Theme name
 * @param string $theme_version Theme version
 * @param string $theme_author Theme author
 * @return array Category instructions array
 */
function mpu_build_prompt_categories(
    $wp_info,
    $visitor_info,
    $time_context,
    $theme_name,
    $theme_version,
    $theme_author
)
```

**Return Structure:**

```php
[
    'greeting' => ['Casually greet based on greeting examples', ...],
    'casual' => ['Say daily words flatly based on casual examples', ...],
    'time_aware' => ['Express time perception based on time_aware examples', ...],
    // ... 35 categories
]
```

---

#### mpu_get_dynamic_category_weights()

Gets dynamic category weight configuration. Adjusts category weights based on time context and visitor info.

```php
/**
 * @param string $time_context Time context
 * @param array $visitor_info Visitor info
 * @param array $context_vars Context variables (optional)
 * @return array Weights array
 */
function mpu_get_dynamic_category_weights(
    $time_context,
    $visitor_info,
    $context_vars = [],
    $personality_id = null
)
```

**Special Adjustments:**

- Late night: `silence`, `philosophical`, `party_memories` weights increased
- Morning: `daily_life` weight increased (character is weak in mornings)
- BOT Visitors: `bot_detection` category weight significantly increased

---

#### mpu_get_decoration_prompt()

Gets the prompt for decoration click dialogue. Returns corresponding User Prompt instruction when a user clicks a decoration.

```php
/**
 * @param string $decoration_type Decoration type (suitcase, evil_horns, staff, books)
 * @param string|null $personality_id Personality ID (optional, defaults to current)
 * @return string|false Prompt, false if not found
 */
function mpu_get_decoration_prompt($decoration_type, $personality_id = null)
```

**Supported Decoration Types:**

| Type | Description |
| ------------ | -------------------- |
| `suitcase` | Suitcase (Magic Collection Box) |
| `evil_horns` | Evil Horns |
| `staff` | Magic Staff |
| `books` | Grimoire |

---

### Ukagaka Functions (ukagaka-functions.php)

#### mpu_get_shell()

Gets the shell image URL of the specified character.

```php
/**
 * @param string|false $num Character key; false to use current character
 * @param bool $echo Whether to output directly (default false, returns string)
 * @return string Image URL
 */
function mpu_get_shell($num = false, $echo = false)
```

---

#### mpu_get_msg_arr()

Gets the message array structure of the specified character (includes `msgall`, `auto_msg`, `msg`, etc. keys).

```php
/**
 * @param string|false $num Character key (e.g. 'default_1'); false = current character
 * @return array Message array
 */
function mpu_get_msg_arr($num = false)
```

---

#### mpu_msg_code()

Processes special codes in the message array (e.g. `:recentpost[n]:`, `:commenters[n]:`), replacing them with actual HTML.

```php
/**
 * @param array $msglist Message array
 * @return array Processed message array
 */
function mpu_msg_code($msglist = [])
```

---

#### mpu_get_msg_from_file()

Loads dialogue files under the `dialogs/` directory (auto-detects `.txt` / `.json` formats).

```php
/**
 * @param string $filename_base File name (without extension)
 * @return array Dialogue array
 */
function mpu_get_msg_from_file($filename_base)
```

**Example:**

```php
$messages = mpu_get_msg_from_file('frieren');
```

---

### Frontend Functions (frontend-functions.php)

#### mpu_html()

Generates and outputs the Ukagaka HTML.

```php
/**
 * @param string|false $num Character key; false to use current character
 * @return void
 */
function mpu_html($num = false)
```

#### mpu_is_frontend_debug_mode()

Determines whether frontend debug mode is enabled. By default it is enabled only when `WP_DEBUG` is true and the current user has `manage_options`; the result can be overridden by the `mpu_frontend_debug_mode` filter. This function controls both `window.mpuDebugMode` and whether `mpuL10n.logsDebug` is injected.

```php
function mpu_is_frontend_debug_mode()
```

#### mpu_console_log_i18n_builder()

Creates a per-request console log i18n builder. `always()` registers production-visible log strings into `mpuL10n.logs`; `debug()` registers debug-only strings into `mpuL10n.logsDebug`.

```php
$log_i18n = mpu_console_log_i18n_builder();
$log_i18n->always('animeCanvasMissing', __('Canvas element not found.', 'mp-ukagaka'));
$log_i18n->debug('idleDetectionInitialized', __('Idle detection initialized.', 'mp-ukagaka'));
```

---

### Admin Functions (admin-functions.php)

#### mpu_generate_dialog_file()

Writes the message array out to a dialogue file (`.txt` or `.json`).

```php
/**
 * @param string $filename File name (without extension)
 * @param array $msg_array Message array
 * @param string $ext Extension ('txt' or 'json')
 * @return bool Success status
 */
function mpu_generate_dialog_file($filename, $msg_array, $ext)
```

---

## WordPress Hooks

> 📌 Since the v2.9.2 REST refactoring, legacy plugin-level `do_action()` hooks (`mpu_loaded`, `mpu_before_html`, `mpu_after_html`, `mpu_settings_saved`) and legacy `apply_filters()` hooks (`mpu_options`, `mpu_messages`, `mpu_ai_response`, `mpu_ukagaka_html`) have been removed. The public filters currently retained are listed below.

### Filters

#### mpu_llm_system_prompt

Filters the LLM System Prompt (including personality card, WordPress context, behavior rules, etc. in complete XML structure).

Only LLM auto talk (`/nextmsg` → `mpu_generate_llm_dialogue()`) applies this filter. The REST chat, touch and page-aware paths build their prompt through `mpu_resolve_system_prompt()` and do not pass through it. The fourth argument is an information array, not a context string.

```php
add_filter('mpu_llm_system_prompt', function($prompt, $ukagaka_name, $personality_id, $info) {
    // $info = ['wp_info' => [...], 'user_info' => [...], 'visitor_info' => [...],
    //          'time_context' => '...', 'language' => '...']
    return $prompt;
}, 10, 4);
```

---

#### mpu_llm_user_prompt

Filters the User Prompt (injects extra context before chat instructions, e.g. security alerts, event messages).

```php
add_filter('mpu_llm_user_prompt', function($prompt, $ukagaka_name, $personality_id) {
    $attack_info = get_transient('mpu_llar_attack_info');
    if ($attack_info) {
        return $prompt . "\n【Security Alert】\n" . $attack_info;
    }
    return $prompt;
}, 10, 3);
```

---

#### mpu_prompt_categories

Filters the category definitions for LLM auto-talk (Greeting, Casual, Time Aware, Statistics Observation, etc.; the set comes from the personality's prompt files).

```php
add_filter('mpu_prompt_categories', function($categories, $wp_info, $visitor_info, $time_context) {
    return $categories;
}, 10, 4);
```

---

#### mpu_category_weights

Filters the weighted random weights of dialogue categories after time, calendar and cooldown adjustments. Higher value means more easily selected.

```php
add_filter('mpu_category_weights', function($weights, $time_context, $visitor_info, $context_vars) {
    // Increase philosophical thoughts probability during late night
    if ($time_context === '深夜') {
        $weights['philosophical'] = 15;
    }
    return $weights;
}, 10, 4);
```

#### mpu_frontend_debug_mode

Filters frontend debug mode. The default value is `defined('WP_DEBUG') && WP_DEBUG && current_user_can('manage_options')`. Returning `true` injects `window.mpuDebugMode = true` and `mpuL10n.logsDebug`, so it should not be forced on for anonymous visitors.

```php
add_filter('mpu_frontend_debug_mode', function($enabled) {
    return $enabled;
});
```

#### mpu_observation_buffer_ttl

Filters the observation buffer transient TTL. The returned value is clamped between 5 minutes and 2 hours; the default is 1 hour.

```php
add_filter('mpu_observation_buffer_ttl', function($ttl) {
    return 30 * MINUTE_IN_SECONDS;
});
```

#### mpu_observation_post_visibility

Controls whether the observation buffer may write a public post title into LLM prompt context. Returning `false` records the post as `[non-public]`.

```php
add_filter('mpu_observation_post_visibility', function($visible, $post) {
    return $visible;
}, 10, 2);
```

#### mpu_mcp_tools_for_llm

Filters the provider-formatted tool (ability) definitions offered to the LLM. See [Abilities API](ABILITIES_API.md).

```php
add_filter('mpu_mcp_tools_for_llm', function($tools, $provider, $role, $context) {
    return $tools; // $role is the resolved MPU_Input_Role value
}, 10, 4);
```

#### mpu_chat_integrity_mode

Filters the chat-history checksum enforcement mode. Allowed values: `audit` (log only, the default from the `chat_integrity_mode` option), `warn` (log as warning), `block` (reject the request with a `WP_Error` before the LLM call). Any other value falls back to the option.

```php
add_filter('mpu_chat_integrity_mode', function($mode) {
    return 'block';
});
```

#### mpu_chat_lock_ttl

Filters the chat lifecycle lock TTL in seconds (default `60`). The lock prevents concurrent LLM requests for one session.

#### mpu_runtime_state_ttl

Filters the runtime-state transient TTL in seconds (default `5 * MINUTE_IN_SECONDS`).

#### mpu_debug_llm_prompts

Filters whether full LLM prompts and history are written to the debug log. Defaults to `defined('MPU_DEBUG_LLM') && MPU_DEBUG_LLM`; it is deliberately independent of `WP_DEBUG` because prompts contain conversation content and administrator profile data.

#### mpu_debug_llm_prompt_message_limit

Filters how many chat messages are included when prompt logging is on (default `12`).

### Actions

#### mpu_chat_integrity_mismatch

Fires when a chat-history checksum does not match, after the diagnostic dump is written to `logs/checksum-mismatch.log`.

```php
add_action('mpu_chat_integrity_mismatch', function($data) {
    // $data: session_id, expected, actual, mode, decision, source, history_count
});
```

#### mpu_chat_lock_acquired / mpu_chat_lock_conflict / mpu_chat_lock_released

Fire around the chat lifecycle lock.

```php
add_action('mpu_chat_lock_acquired', function($session_id, $payload) {}, 10, 2);
add_action('mpu_chat_lock_conflict', function($session_id, $existing, $context) {}, 10, 3);
add_action('mpu_chat_lock_released', function($session_id, $existing) {}, 10, 2);
```

---

## REST Endpoints

> 💡 **Since v2.9.2**: The plugin's endpoint architecture fully migrated from AJAX to REST API, with unified rate limiting and error handling. Frontend calls require an `X-WP-Nonce` (provided via `mpuRestNonce` through `wp_localize_script`).

### Basic Info

- **Namespace**: `/wp-json/mp-ukagaka/v1`
- **Permissions**: Most endpoints are public (`__return_true`); AI-backed ones additionally require a valid session token from anonymous visitors. `/test-connection/{provider}`, `/clear-cache` and `/memory/extract` are admin-only.
- **Rate Limit**: Counted independently per endpoint, returns HTTP 429 when exceeded.
- **Response Format**: Except for `/chat/user-stream` (SSE), all are JSON. Successful responses are the endpoint's own object, returned as-is (no `{ success, data }` wrapper; a few, such as `/init`, include `success: true` in that object). Failures are `WP_Error` objects (`{ code, message, data: { status } }`); a missing session token returns `403` with `code: "missing_session_token"`.
- **Session Token**: Anonymous visitors should first call `/session-token`, then send the token as the `X-MPU-Session-Token` header or `session_token` parameter for session-bound requests. Logged-in users receive an empty token from `/session-token`; endpoints explicitly marked as requiring a valid session token still require one.

### Character / Settings

| Endpoint | Method | Permission | Parameters (All Optional) | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/init` | GET | Public | `ukagaka_num` | 30/60s | Unified initialization endpoint to get shell, decorations, emojis, touchzones, and settings at once |
| `/settings` | GET | Public | — | 30/60s | Gets frontend settings object (`auto_talk`, `typewriter_speed`, `ai_*`, etc.) |
| `/change` | POST | Public | `mpu_num` | 10/60s | If empty, returns list of available characters; if provided, switches character (and Set-Cookie) |
| `/shell-info` | GET / POST | Public | `ukagaka_num` | 30/60s | Gets appearance info for specified character |
| `/decoration-config` | GET / POST | Public | — | 30/60s | Gets decoration base URL, settings, touchzones, visibility flags |
| `/emoji-config` | GET / POST | Public | `cur_num` | 30/60s | Gets the selected character's emoji base URL, support list, and keyword mapping |
| `/extend` | GET / POST | Public | — | 10/60s | Character extension tag locations (Reserved endpoint) |

### Dialogue

| Endpoint | Method | Permission | Parameters | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/nextmsg` | POST | Public | `cur_num`, `cur_msgnum`, `last_response`, `response_history`, `last_visit_hours`, `session_id`, `history` | 20/60s | Auto-talk rotation: calls AI generation if LLM replace mode is on, else draws from built-in dialogues. Built-in lines return their aligned tag expression without keyword guessing. No ability tools are offered. The reply's `source` is `llm`, `builtin` or `notice` (Ollama not running); when LLM mode is on but a built-in line is returned, `fallback_reason` is `llm_failed`, `duplicate` or `ollama_busy`. |
| `/dialog` | GET / POST | Public | `file` (required), `cur_num` | 30/60s | Reads dialogue under `dialogs/`; returns `{msgall, auto_msg, msg, msg_emojis, next_msg, default_msg}`. `msg_emojis` is an optional aligned array of PNG filenames or `null`. `msgall` is the last index of `msg`, counted after duplicates are dropped and dynamic lines are expanded. |
| `/visitor-info` | GET | Public | — | 30/60s | Returns visitor info such as referrer, search engine, Slimstat country/city, etc. |
| `/decoration-prompts` | GET / POST | Public | `decoration_type` | 20/60s | Gets prompts for decoration click dialogue |
| `/wake-ghost` | POST | Public | `personality_id` or `ukagaka_num` (at least one) | 10/60s | Temporarily wakes up a sleeping character; WP_Error codes: `rest_wake_ghost_missing_param`, `rest_wake_ghost_unavailable` |

### Secret Grimoire

| Endpoint | Method | Permission | Parameters | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/grimoire/opening` | POST | Public + valid session token | `cur_num`, `scene` (0–5) | 6/60s | One short opening line for the grimoire, from the character's `grimoire.json` `persona` and `opening.scenes`. No tools, chat history or site context. Returns `{line}`; `line` is empty when AI is off, the character has no scenes, the provider is not configured or the call fails. |
| `/grimoire/pulse` | GET | Public | — | 12/60s | Mana Sense facts. With Slimstat: `{source: "slimstat", online, visits_7d, top_country_7d}` (`online` = last 30 minutes; `visits_7d` = visits, not unique visitors, today and the six days before; `top_country_7d` = one country name or `null`). Without Slimstat: `{source: "site", posts, comments, days_since_post}` (`-1` = no public post). A failed Slimstat count returns `{source: "unavailable"}`, never zero. Totals only, no visitor records; sent with `Cache-Control: no-store`. |
| `/grimoire/pulse/reading` | POST | Public + valid session token | `cur_num`; `circuits`, `crystal`, `casting` (each `low` / `medium` / `high` / `unknown`, default `unknown`) | 6/60s | The same facts, re-read by the server, plus an AI reading in the character's voice when AI is on and `grimoire.json` has a complete `pulse` block. Accepts no client statistics or free text. No tools or chat history. Returns `{line, report}`; `line` is empty when no reading was generated, and `report` is the `/grimoire/pulse` object. |
| `/grimoire/dungeon/catalog` | GET | Public | `cur_num` | 24/60s | The character's dungeon catalog in the effective language. Returns `{available, personality, catalog_hash, effective_language, catalog}`; `available` is `false` (and `catalog` `null`) when the dungeon is off or the character has no `dungeon.json`. |
| `/grimoire/dungeon/state` | GET | Administrator (`manage_options`) + REST nonce | `cur_num` | 30/60s | The administrator's saved progress for the character: gold, EXP and level, keys, landmarks, folk spells, recent runs, titles, and `pending_announcement` (the merged title award line, or `null`). Error `dungeon_unavailable` (404). `Cache-Control: no-store`. |
| `/grimoire/dungeon/start` | POST | Public + valid session token | `cur_num`, `region_id` (required); visitors also send their local `gold`, `owned_spells`, `completed_landmarks` | 20/60s | Starts a run and returns `{official, run_id, run_token, seed, region_id, catalog_hash, effective_language, llm_enabled, expires_at}`, plus `state` for an administrator (whose starting state is read from the server and ignores the sent values) and `quiz` when the Archive Keeper can ask a question. `run_token` is an HMAC-signed run snapshot. Errors: `dungeon_disabled` (403), `dungeon_unavailable` (404). `Cache-Control: no-store`. |
| `/grimoire/narrate` | POST | Public + valid session token | `run_token`, `step_index`, `steps_log` (required) | 20/60s | One AI line for a confirmed room. The server replays `steps_log` from the token and narrates only facts it computed itself. No tools or chat history. Returns `{line, cached, reason}`; `line` is empty (fixed line shown) when the narration is off, over a quota, failed or rejected. Errors: `catalog_mismatch`, `step_mismatch`, `invalid_step` (400). `Cache-Control: no-store`. |
| `/grimoire/progress` | POST | Administrator (`manage_options`) + REST nonce | `run_token`, `steps_log` (required); `cur_num`, `reason` (default `complete`) | 30/60s | Settles an administrator run: replays it on the server and saves the result under a per-user lock. A run already settled returns `already_settled: true` and does not count twice. Returns `{already_settled, receipt, state, newly_unlocked_titles, title_announcement}`. `progress_busy` (409) is temporary; the browser sends the run again later. `Cache-Control: no-store`. |
| `/grimoire/titles/ack` | POST | Administrator (`manage_options`) + REST nonce | `title_ids` (array, required, up to 50); `cur_num` | 30/60s | Marks title announcements as heard. Only the listed IDs are removed; unknown IDs are ignored, and sending the same IDs again changes nothing. Returns `{ok, remaining}`. `Cache-Control: no-store`. |

### AI Chat

| Endpoint | Method | Permission | Parameters | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/chat/context` | POST | Public + valid session token | `page_title`, `page_content`, `publish_date`, `cur_num`, `session_id`, `history` | 5/60s | Page aware dialogue, triggers AI comments based on current article content; max 500 chars |
| `/chat/greet` | POST | Public + valid session token | `referrer`, `referrer_host`, `search_engine`, `is_direct`, `country`, `city`, `cur_num`, `session_id`, `history` | 10/60s | First-time visitor greeting, customized by source country/search engine |
| `/chat/user` | POST | Public + valid session token | `message` (required), `history`, `page_title`, `page_content`, `cur_num`, `session_id` | 30/60s | Multi-turn interactive chat (non-streaming), supports MCP Tool/Abilities calls; returns the normalized reply `{msg, emoji, emotion_tags, emotion_files, primary_emotion_tag, primary_emotion_file, think}` |
| `/chat/user-stream` | POST | Public + valid session token | Same as `/chat/user` | 30/60s | SSE streaming version, outputs chunk-by-chunk (see the event format below) |
| `/session-token` | GET | Public | — | 10/60s | Issues an IP-bound session token for anonymous visitors; returns `{token}` with no-store cache headers |

The four `/chat/*` endpoints answer as the character the visitor is looking at. They use `cur_num` when it names a configured character, otherwise the character the visitor switched to (the `mpu_ukagaka_<COOKIEHASH>` cookie set by `/change`), otherwise the admin's current character.

### Touch Interactions

| Endpoint | Method | Permission | Parameters | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/touch/decoration` | POST | Public + valid session token | `decoration_type` (required) | 20/60s | AI reaction when clicking decorations; returns `{msg, emoji}` |
| `/touch/zone` | POST | Public + valid session token | `touch_zone` (required) | 20/60s | Petting reaction when clicking character body zones; returns `{msg, emoji, zone}` |
| `/touch/give` | POST | Public + valid session token | `item_id` (required), `message` (optional, sanitized and capped at 500 UTF-8 characters), `history`, `session_id` | 20/60s | Gift / feeding reaction for an item from `ghost/<CharacterID>/items.json`; returns normalized `{msg, emoji, emotion_tags, ...}` fields |

### Observations

| Endpoint | Method | Permission | Parameters | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/observation/push` | POST | Public + valid session token | `type` (`page_view` / `stay_duration`), `content` | 20/60s | Pushes page-view or dwell-time data into the session-scoped observation buffer; returns `{ok}` |

`content` format: `page_view` uses `post:{post_id}`; `stay_duration` uses `post:{post_id}:{seconds}s`. The buffer keeps up to 5 entries, limits content to 200 bytes, and is drained into prompt context on the next AI chat.

### Admin Testing & Management (Admin Only)

| Endpoint | Method | Permission | Parameters | Rate Limit | Description |
| --- | --- | --- | --- | --- | --- |
| `/test-connection/{provider}` | POST | Admin | `provider` (Path param: gemini/openai/claude/ollama/weather), `api_key`, `model`, `endpoint`; weather additionally takes `latitude`, `longitude` | 10/60s | Unified Provider connection test endpoint |
| `/clear-cache` | POST | Admin | — | 10/60s | Clears LLM API response caches |
| `/memory/extract` | POST | Admin | `history` (`role`, `content`, optional `type`) | 1/60s/user | Extracts owner memory from recent chat history and stores it in usermeta; synthetic messages are excluded |

---

### `/chat/user-stream` SSE Event Format

The stream uses `text/event-stream`. Every event is sent through `mpu_sse_send_event()`, which wraps it in the transport-neutral envelope built by `MPU_Session_Event`: the `event:` line carries the event **kind**, and `data:` is an envelope whose `payload` holds the actual fields.

```
event: stream.delta
data: {"eventId":"<uuid>","ts":"2026-10-02T01:37:02+00:00","kind":"stream.delta","payload":{"text":"今日"}}
```

Internal event names are mapped to kinds as follows; names without a mapping are sent as-is.

| Internal name | Wire kind | Payload | When |
| --- | --- | --- | --- |
| `start` | `stream.status` | `{provider, model}` | Stream opened |
| `nonce` | `nonce.refresh` | `{new_token, new_nonce}` | Right after `start`; the frontend replaces `mpuRestNonce` |
| `status` | `stream.status` | `{type: "executing_tool", tool}` or `{type: "thinking_start" \| "thinking_end"}` | Tool call running; `<think>` block opened / closed |
| `delta` | `stream.delta` | `{text}` | Each chunk of the visible reply |
| `emotion` | `emotion` | `{tag, file}` | An inline emotion tag was parsed out of the stream |
| `think_delta` | `think_delta` | `{text}` | Progressive `<think>` text (only when inner monologue is enabled for the context) |
| `think` | `think` | `{text, final: true}` | Final `<think>` text |
| `done` | `stream.done` | `{msg, emoji, emotion_tags, emotion_files, primary_emotion_tag, primary_emotion_file, think}` | Final normalized reply; terminal |
| `error` | `stream.error` | `{message}` | Terminal. The message is always a generic, translated string; the provider's raw error (cURL text, API body) goes only to `mpu_log_error()`. At most one `error` is sent per stream, including when the provider emitted its own. |

The client (`js/ukagaka-chat-sse.js`, `mpuFetchSSE()`) unwraps the envelope, still accepts the bare legacy names, and treats a stream that closes without `stream.done` or `stream.error` as an error (`mpu_sse_incomplete`). If the server answers with `application/json` instead (for example admin slash commands such as `/debug_mcp`, or an early `WP_Error`), the body is handed to the done / error handler directly.

**Raw stream example** (envelope fields abbreviated):

```
event: stream.status
data: {"kind":"stream.status","payload":{"provider":"gemini","model":"gemini-3.5-flash-lite"}}

event: nonce.refresh
data: {"kind":"nonce.refresh","payload":{"new_token":"a1b2c3","new_nonce":"a1b2c3"}}

event: stream.delta
data: {"kind":"stream.delta","payload":{"text":"今日はいい天気"}}

event: stream.delta
data: {"kind":"stream.delta","payload":{"text":"ですね。"}}

event: stream.done
data: {"kind":"stream.done","payload":{"msg":"今日はいい天気ですね。","emoji":"happy.png", ...}}
```

---

### Retained AJAX Endpoints

A few non-chat actions are still executed via `admin-ajax.php`, mainly for internal integrations:

| Action | Handler | Description |
| --- | --- | --- |
| `wp_ajax_mpu_test_diary_generate` | `mpu_ajax_test_diary_generate` | Manually triggers diary generation test from admin (Admin only) |
| `wp_ajax_nopriv_slimtrack` / `wp_ajax_slimtrack` | `mpu_bb_intercept_slimstat` | Bot Blocker intercepts Slimstat tracking (priority 0) |
| `wp_ajax_nopriv_mbb_js_flag` / `wp_ajax_mbb_js_flag` | `mpu_bb_js_flag_handler` | Bot Blocker JS execution flag detection |

> 📌 AJAX actions from older versions (v2.9.x and below) such as `mpu_nextmsg`, `mpu_change`, `mpu_chat_*`, `mpu_test_*_connection`, `mpu_load_dialog`, `mpu_get_visitor_info`, `mpu_wake_ghost`, `mpu_init`, `mpu_get_settings`, `mpu_clear_api_cache`, `mpu_check_spam_event` have all been removed. Please use the corresponding REST endpoints from the table above instead.

## JavaScript Functions

### Core Functions

#### mpu_nextmsg(trigger)

Displays the next message (sequential or random according to the `next_msg` setting; from the LLM when dialogue replacement is on). It does nothing while a message block is held, while chat mode is active, or while a touch / decoration dialog is open.

```javascript
/**
 * @param {string} trigger - "auto" (auto-talk timer), "startup" (first line after load),
 *                           anything else is treated as a manual click
 */
mpu_nextmsg("");
```

---

#### mpu_hidemsg(speed) / mpu_showmsg(speed)

Fades the dialogue box out / in. `speed` is the jQuery fade duration in ms (default `400`); `0` or `""` hides / shows immediately.

```javascript
mpu_hidemsg();
mpu_showmsg(0);
```

---

#### mpu_hiderobot(speed) / mpu_showrobot(speed)

Hides / shows the character, with the same `speed` argument (default `400`).

```javascript
mpu_hiderobot();
mpu_showrobot();
```

---

#### Message blocking

`mpuAcquireMessageBlock(owner)`, `mpuReleaseMessageBlock(owner)` and `mpuHasMessageBlock(owner)` hold and release the block that stops auto talk and the OK button from replacing the current message. Each flow uses its own owner name; `mpuMessageBlocking` is true while any owner remains. `mpuSetMessageBlocking(bool)` is kept for extensions and uses the `legacy` owner. See [Developer Guide → Message Blocking](DEVELOPER_GUIDE.md#message-blocking).

---

#### mpuChange(num)

Opens the character switch menu, or switches directly to the specified character if param provided.

```javascript
/**
 * @param {string} [num] - Target character key; omits to open menu
 */
mpuChange();            // Opens menu
mpuChange("default_2"); // Switches directly
```

---

### Global Variables

Upon frontend loading, data passed via `wp_localize_script` and returned by the `/init` endpoint are written to the following `window` globals:

| Variable | Source | Description |
| --- | --- | --- |
| `window.mpuRestUrl` | `wp_localize_script` | REST base URL (e.g. `/wp-json/mp-ukagaka/v1/`) |
| `window.mpuRestNonce` | `wp_localize_script` | `X-WP-Nonce` used for REST requests |
| `window.mpuDebugMode` | inline script | Frontend debug mode flag; determined by `mpu_is_frontend_debug_mode()` |
| `window.mpuL10n` | `wp_localize_script` | Translated string set for frontend display and console log i18n; `logs` is always injected, `logsDebug` is injected only in debug mode |
| `window.mpuSettings` | `/init` return | Character behavior settings object (see below) |
| `window.mpuInitData` | `/init` return | Complete original init response object |
| `window.mpuPersonalityId` | `/init` return | Current personality ID |
| `window.mpuCanvasManager` | `ukagaka-anime.js` | Canvas animation manager |
| `window.mpuChatHistory` | `ukagaka-chat-history.js` | Multi-turn chat history array (max 40 items) |
| `window.mpuChatModeActive` | `ukagaka-chat-mode.js` | Interactive chat mode flag |
| `window.mpuDecorationsBaseUrl` / `mpuDecorationConfig` / `mpuTouchZones` / `mpuShowDecorations` | `/init` return | Decoration and touchzone related info |
| `window.mpuEmojiBaseUrl` / `mpuSupportedEmojis` / `mpuEmojiMappings` | `/init` return | Emoji system related data |

#### window.mpuSettings

Populated by the `settings` block returned from `/wp-json/mp-ukagaka/v1/init`:

```javascript
window.mpuSettings = {
  auto_talk: true,
  auto_talk_interval: 8,            // seconds
  typewriter_speed: 40,             // ms/character
  ai_enabled: true,
  ai_probability: 10,               // 0-100, AI trigger probability
  ai_trigger_pages: "is_single",    // Page type condition
  ai_text_color: "#000000",
  ai_display_duration: 8,           // seconds
  ai_greet_first_visit: true,
  ollama_replace_dialogue: false,   // Replace built-in dialogue with LLM
  enable_chat_mode: false,          // Enable interactive chat mode
  sleep_mode: {
    enabled: false,
    frequency_multiplier: 1.0
  }
};
```

---

## Special Codes

The following special codes can be used in dialogue content, which are processed server-side by `mpu_msg_code()` before sending to frontend. Supports two formats: `:code[n]:` or `(:code[n]:)` (inside parentheses).

### :recentpost[n]: / :recentposts[n]:

Displays a list of the recent n posts. The singular form lists them line by line, while the plural form (`recentposts`) concatenates them with `<br>`.

```
Recent posts: :recentpost[5]:
```

---

### :randompost[n]: / :randomposts[n]:

Displays a list of n random posts. The singular form lists them line by line, while the plural form concatenates them with `<br>`.

```
Recommended reading: :randompost[3]:
```

---

### :commenters[n]:

Displays the recent n unique commenters (separated by commas).

```
Thanks for commenting: :commenters[5]:
```

---

**📌 Note:** The above are the only codes actually supported by `mpu_msg_code()`. The `:date:`, `:time:`, and `:sitename:` codes mentioned in older docs **are currently not implemented**; if you need such variable replacements, please use `mpu_render_prompt_template()` to process `{{variable}}` placeholders instead.

---

**Document Version: 2.25.0**
