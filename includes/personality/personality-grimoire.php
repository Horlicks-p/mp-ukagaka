<?php
/**
 * Sealed Grimoire character settings loading and validation.
 *
 * @package MP_Ukagaka
 * @subpackage Personality
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Load the character settings a personality ships in grimoire.json.
 *
 * @param string $personality_id Resolved personality ID.
 * @return array|null Validated settings, or null when the personality has none.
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
 * Validate voice, optional scene pool and optional narration vocabulary.
 *
 * @param mixed $data Decoded JSON.
 * @return array|null Character settings with at least one usable feature.
 */
function mpu_normalize_personality_grimoire( $data ) {
	if ( ! is_array( $data ) || 2 !== ( $data['format_version'] ?? null ) || ! is_string( $data['persona'] ?? null ) ) {
		return null;
	}
	$persona = trim( $data['persona'] );
	if ( '' === $persona ) {
		return null;
	}
	$grimoire = array( 'persona' => $persona );
	$scenes   = array();
	foreach ( (array) ( $data['opening']['scenes'] ?? array() ) as $scene ) {
		if ( is_string( $scene ) && '' !== trim( $scene ) ) {
			$scenes[] = trim( $scene );
		}
	}
	if ( $scenes ) {
		$grimoire['opening'] = array( 'scenes' => $scenes );
	}
	$style = $data['pulse']['style'] ?? null;
	if ( is_string( $style ) && '' !== trim( $style ) ) {
		$vocabulary = array();
		foreach ( array( 'circuits', 'crystal', 'casting' ) as $key ) {
			$term = $data['pulse']['vocabulary'][ $key ] ?? null;
			if ( is_string( $term ) && '' !== trim( $term ) ) {
				$vocabulary[ $key ] = trim( $term );
			}
		}
		if ( 3 === count( $vocabulary ) ) {
			$grimoire['pulse'] = array(
				'style'      => trim( $style ),
				'vocabulary' => $vocabulary,
			);
		}
	}
	$dungeon_style = $data['dungeon']['style'] ?? null;
	if ( is_string( $dungeon_style ) && '' !== trim( $dungeon_style ) ) {
		$grimoire['dungeon'] = array(
			'style' => trim( $dungeon_style ),
		);
	}
	return count( $grimoire ) > 1 ? $grimoire : null;
}
