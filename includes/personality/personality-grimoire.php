<?php
/**
 * Sealed Grimoire prompt loading and validation.
 *
 * @package MP_Ukagaka
 * @subpackage Personality
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Load the grimoire prompts a personality ships in grimoire.json.
 *
 * @param string $personality_id Resolved personality ID.
 * @return array|null Validated prompts, or null when the personality has none.
 */
function mpu_load_personality_grimoire( $personality_id ) {
	if ( ! is_string( $personality_id ) || '' === $personality_id || mpu_sanitize_personality_id( $personality_id ) !== $personality_id ) {
		return null;
	}
	$root = realpath( mpu_get_personalities_dir() );
	$path = realpath( mpu_get_personalities_dir() . '/' . $personality_id . '/grimoire.json' );
	if ( false === $root || false === $path || ! mpu_is_path_within_allowed_dir( $path, $root ) ) {
		return null;
	}
	return mpu_normalize_personality_grimoire( mpu_load_json_file( $path ) );
}

/**
 * Keep only a usable opening prompt: a system prompt and at least one scene.
 *
 * @param mixed $data Decoded JSON.
 * @return array|null Array with 'opening' => array( 'system' => string, 'scenes' => string[] ).
 */
function mpu_normalize_personality_grimoire( $data ) {
	if ( ! is_array( $data ) || 1 !== ( $data['format_version'] ?? null ) || ! is_array( $data['opening'] ?? null ) ) {
		return null;
	}
	$system = $data['opening']['system'] ?? null;
	if ( ! is_string( $system ) || '' === trim( $system ) ) {
		return null;
	}
	$scenes = array();
	foreach ( (array) ( $data['opening']['scenes'] ?? array() ) as $scene ) {
		if ( is_string( $scene ) && '' !== trim( $scene ) ) {
			$scenes[] = trim( $scene );
		}
	}
	if ( ! $scenes ) {
		return null;
	}
	return array(
		'opening' => array(
			'system' => trim( $system ),
			'scenes' => $scenes,
		),
	);
}
