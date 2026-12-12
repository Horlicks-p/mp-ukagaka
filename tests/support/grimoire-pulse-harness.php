<?php
/** WordPress surface for isolated grimoire aggregate contract tests. */

if (!class_exists('WP_REST_Response')) {
class WP_REST_Response {
    public $data;
    public $status;
    public $headers = [];
    public function __construct($data = null, $status = 200) { $this->data = $data; $this->status = $status; }
    public function header($key, $value) { $this->headers[$key] = $value; }
}
}
if (!class_exists('WP_REST_Server')) { class WP_REST_Server { public const READABLE = 'GET'; public const CREATABLE = 'POST'; } }
if (!function_exists('wp_date')) { function wp_date($format) { return gmdate($format); } }
if (!empty($GLOBALS['_mpu_grimoire_slimstat'])) {
    class wp_slimstat {}
}
function register_rest_route($namespace, $route, $args) {
    $GLOBALS['_mpu_grimoire_route'] = [$namespace, $route, $args];
    $GLOBALS['_mpu_grimoire_routes'][] = [$namespace, $route, $args];
}
function do_shortcode($shortcode) {
    $GLOBALS['_mpu_grimoire_calls'][] = $shortcode;
    $value = array_shift($GLOBALS['_mpu_grimoire_results']);
    if ($value === '__throw__') { throw new RuntimeException('broken report'); }
    return $value;
}
function wp_count_posts($type) {
    $GLOBALS['_mpu_grimoire_post_type'] = $type;
    return (object) ['publish' => 312, 'private' => 77, 'draft' => 99];
}
function get_comments($args) {
    $GLOBALS['_mpu_grimoire_comment_args'] = $args;
    return 1450;
}
function get_posts($args) {
    $GLOBALS['_mpu_grimoire_post_args'] = $args;
    return $GLOBALS['_mpu_grimoire_posts'] ?? [];
}
require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-base.php';
require_once MPU_TESTS_ROOT . '/includes/rest/class-mpu-rest-grimoire.php';

class MPU_Test_Grimoire extends MPU_REST_Grimoire {
    public function parse($value) { return $this->normalize_count($value); }
    public function country($value) { return $this->normalize_country($value); }
    protected function rate_limit(string $key, int $max, int $window): ?WP_REST_Response {
        $GLOBALS['_mpu_grimoire_rate'] = [$key, $max, $window];
        return $GLOBALS['_mpu_grimoire_limit'] ?? null;
    }
}
