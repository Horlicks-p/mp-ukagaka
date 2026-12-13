<?php
/**
 * Secret Grimoire dungeon catalog loader and deterministic replay engine.
 *
 * @package MP_Ukagaka
 * @subpackage Personality
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! defined( 'MPU_DUNGEON_ELITE_SALT' ) ) {
	define( 'MPU_DUNGEON_ELITE_SALT', 0x7E4B2D91 );
}

/**
 * Load and validate a personality's dungeon.json catalog.
 *
 * @param string $personality_id  Resolved personality ID.
 * @param bool   $include_private Whether to keep server-only fields such as prompt_hint.
 * @return array|null Validated catalog, or null when unavailable or invalid.
 */
function mpu_load_personality_dungeon( $personality_id, $include_private = false ) {
	if ( ! is_string( $personality_id ) || '' === $personality_id || mpu_sanitize_personality_id( $personality_id ) !== $personality_id ) {
		return null;
	}
	$root = realpath( mpu_get_personalities_dir() );
	$path = realpath( mpu_get_personalities_dir() . '/' . $personality_id . '/dungeon.json' );
	if ( false === $root || false === $path || ! mpu_is_path_within_allowed_dir( $path, $root ) ) {
		return null;
	}
	return mpu_normalize_personality_dungeon( mpu_load_json_file( $path ), $personality_id, (bool) $include_private );
}

/**
 * Normalize a language code from mpu_resolve_language_code() into a catalog lookup key.
 *
 * @param string $code Raw language code.
 * @return string Normalized key such as ja, zh_TW, or en.
 */
function mpu_dungeon_normalize_language_code( $code ) {
	if ( ! is_string( $code ) || '' === trim( $code ) ) {
		return 'ja';
	}
	$clean = str_replace( '-', '_', trim( $code ) );
	$lower = strtolower( $clean );
	if ( 0 === strpos( $lower, 'zh_tw' ) || 0 === strpos( $lower, 'zh_hant' ) ) {
		return 'zh_TW';
	}
	if ( 0 === strpos( $lower, 'zh' ) ) {
		return 'zh_CN';
	}
	if ( 0 === strpos( $lower, 'ja' ) ) {
		return 'ja';
	}
	if ( 0 === strpos( $lower, 'en' ) ) {
		return 'en';
	}
	return $clean;
}

/**
 * Resolve the effective language actually supported across a normalized dungeon catalog.
 *
 * Uses the normalized requested language only when present across all core localized text
 * maps (empty room, landmarks, fixed events, and encounters), otherwise falls back to 'ja'
 * (which is guaranteed by catalog normalization).
 *
 * @param array  $catalog        Normalized dungeon catalog.
 * @param string $requested_code Raw or normalized site/personality language code.
 * @return string Effective catalog language key.
 */
function mpu_dungeon_resolve_effective_language( array $catalog, $requested_code ) {
	$normalized = mpu_dungeon_normalize_language_code( $requested_code );
	if ( 'ja' === $normalized ) {
		return 'ja';
	}
	$maps = array();
	if ( isset( $catalog['empty_room']['narration'] ) && is_array( $catalog['empty_room']['narration'] ) ) {
		$maps[] = $catalog['empty_room']['narration'];
		$maps[] = $catalog['empty_room']['intro_fallback'] ?? array();
	}
	foreach ( (array) ( $catalog['landmarks'] ?? array() ) as $landmark ) {
		if ( is_array( $landmark['narration'] ?? null ) ) {
			$maps[] = $landmark['narration'];
		}
	}
	foreach ( (array) ( $catalog['fixed_events'] ?? array() ) as $event ) {
		if ( is_array( $event['narration'] ?? null ) ) {
			$maps[] = $event['narration'];
		}
	}
	foreach ( (array) ( $catalog['quiz_events'] ?? array() ) as $quiz_event ) {
		if ( is_array( $quiz_event['narration'] ?? null ) ) {
			$maps[] = $quiz_event['narration'];
		}
	}
	foreach ( (array) ( $catalog['encounters'] ?? array() ) as $enc ) {
		if ( is_array( $enc['narration'] ?? null ) ) {
			$maps[] = $enc['narration'];
		}
	}
	if ( empty( $maps ) ) {
		return 'ja';
	}
	foreach ( $maps as $map ) {
		if ( ! is_array( $map ) || ! isset( $map[ $normalized ] ) ) {
			return 'ja';
		}
	}
	return $normalized;
}

/**
 * Validate an identifier slug used inside dungeon.json.
 *
 * @param mixed $id Candidate ID.
 * @return bool
 */
function mpu_dungeon_valid_id( $id ) {
	return is_string( $id ) && 1 === preg_match( '/^[a-z][a-z0-9_-]{0,63}$/D', $id );
}

/**
 * Validate a [min, max] bounded integer range.
 *
 * @param mixed $range     Candidate range.
 * @param int   $min_bound Inclusive lower bound (default 0).
 * @param int   $max_bound Inclusive upper bound (default 100000).
 * @return array|null
 */
function mpu_dungeon_normalize_range( $range, $min_bound = 0, $max_bound = 100000 ) {
	if ( ! is_array( $range ) || 2 !== count( $range ) || array_values( $range ) !== $range ) {
		return null;
	}
	if ( ! is_int( $range[0] ) || ! is_int( $range[1] ) || $range[0] < $min_bound || $range[1] < $range[0] || $range[1] > $max_bound ) {
		return null;
	}
	return array( $range[0], $range[1] );
}

/**
 * Validate a localized single-string map (e.g. { "ja": "..." }).
 *
 * @param mixed $map Candidate localized string map.
 * @param int   $max_len Maximum character length.
 * @return array|null
 */
function mpu_dungeon_normalize_text_map( $map, $max_len = 240 ) {
	if ( ! is_array( $map ) || empty( $map ) ) {
		return null;
	}
	$result = array();
	foreach ( $map as $lang => $text ) {
		if ( ! is_string( $lang ) || '' === trim( $lang ) || ! is_string( $text ) ) {
			return null;
		}
		$trimmed = trim( $text );
		if ( '' === $trimmed || mb_strlen( $trimmed, 'UTF-8' ) > $max_len || false !== strpbrk( $trimmed, '<>' ) ) {
			return null;
		}
		$result[ mpu_dungeon_normalize_language_code( $lang ) ] = $trimmed;
	}
	return isset( $result['ja'] ) ? $result : null;
}

/**
 * Validate a localized string-pool map (e.g. { "ja": ["...", "..."] }).
 *
 * @param mixed $map Candidate localized pool map.
 * @param int   $max_len Maximum character length per line.
 * @return array|null
 */
function mpu_dungeon_normalize_pool_map( $map, $max_len = 240 ) {
	if ( ! is_array( $map ) || empty( $map ) ) {
		return null;
	}
	$result = array();
	foreach ( $map as $lang => $lines ) {
		if ( ! is_string( $lang ) || '' === trim( $lang ) || ! is_array( $lines ) || array_values( $lines ) !== $lines ) {
			return null;
		}
		$clean_lines = array();
		foreach ( $lines as $line ) {
			if ( ! is_string( $line ) ) {
				return null;
			}
			$trimmed = trim( $line );
			if ( '' === $trimmed || mb_strlen( $trimmed, 'UTF-8' ) > $max_len || false !== strpbrk( $trimmed, '<>' ) ) {
				return null;
			}
			$clean_lines[] = $trimmed;
		}
		if ( empty( $clean_lines ) ) {
			return null;
		}
		$result[ mpu_dungeon_normalize_language_code( $lang ) ] = $clean_lines;
	}
	return isset( $result['ja'] ) ? $result : null;
}

/**
 * Resolve an emotion key against the personality's manifest whitelist.
 *
 * @param mixed  $raw_emotion    Candidate emotion key.
 * @param array  $supported_tags Supported tags from mpu_normalize_get_supported_tags().
 * @param string $personality_id Personality ID for debug logging.
 * @return string|null Validated emoji filename (e.g. scared.png), or null.
 */
function mpu_dungeon_resolve_emoji( $raw_emotion, array $supported_tags, $personality_id ) {
	if ( null === $raw_emotion || '' === $raw_emotion ) {
		return null;
	}
	if ( ! is_string( $raw_emotion ) ) {
		return null;
	}
	$resolved = mpu_normalize_resolve_emotion_tag( $raw_emotion, $supported_tags );
	if ( null === $resolved ) {
		if ( function_exists( 'mpu_debug_log' ) ) {
			mpu_debug_log( sprintf( 'Dungeon catalog (%s): dropped unsupported emotion "%s".', $personality_id, $raw_emotion ) );
		}
		return null;
	}
	return $resolved . '.png';
}

/**
 * Normalize a single outcome definition.
 *
 * @param mixed  $raw             Raw outcome array.
 * @param array  $supported_tags  Supported emotion tags.
 * @param string $personality_id  Personality ID.
 * @param bool   $include_private Whether to keep prompt_hint.
 * @param bool   $require_weight  Whether positive integer weight is required.
 * @param bool   $require_kind    Whether chest kind (mimic|treasure) is required.
 * @return array|null
 */
function mpu_dungeon_normalize_outcome( $raw, array $supported_tags, $personality_id, $include_private, $require_weight = true, $require_kind = false ) {
	if ( ! is_array( $raw ) || ! mpu_dungeon_valid_id( $raw['id'] ?? null ) ) {
		return null;
	}
	$gold      = mpu_dungeon_normalize_range( $raw['gold'] ?? null );
	$exp       = mpu_dungeon_normalize_range( $raw['exp'] ?? null );
	$narration = mpu_dungeon_normalize_text_map( $raw['narration'] ?? null );
	$fallback  = mpu_dungeon_normalize_pool_map( $raw['fallback'] ?? null );
	if ( null === $gold || null === $exp || null === $narration || null === $fallback ) {
		return null;
	}
	$outcome = array(
		'id'               => $raw['id'],
		'gold'             => $gold,
		'exp'              => $exp,
		'mimic_bite'       => ! empty( $raw['mimic_bite'] ),
		'monster_defeated' => ! empty( $raw['monster_defeated'] ),
		'drop_folk_spell'  => ! empty( $raw['drop_folk_spell'] ),
		'teleport_out'     => ! empty( $raw['teleport_out'] ),
		'emoji'            => mpu_dungeon_resolve_emoji( $raw['emotion'] ?? null, $supported_tags, $personality_id ),
		'narration'        => $narration,
		'fallback'         => $fallback,
	);
	if ( $require_weight ) {
		if ( ! isset( $raw['weight'] ) || ! is_int( $raw['weight'] ) || $raw['weight'] < 1 ) {
			return null;
		}
		$outcome['weight'] = $raw['weight'];
	}
	if ( $require_kind ) {
		if ( ! in_array( $raw['kind'] ?? null, array( 'mimic', 'treasure' ), true ) ) {
			return null;
		}
		$outcome['kind'] = $raw['kind'];
	}
	if ( isset( $raw['grant_key'] ) ) {
		if ( ! mpu_dungeon_valid_id( $raw['grant_key'] ) ) {
			return null;
		}
		$outcome['grant_key'] = $raw['grant_key'];
	}
	if ( isset( $raw['grant_spell'] ) ) {
		if ( ! mpu_dungeon_valid_id( $raw['grant_spell'] ) ) {
			return null;
		}
		$outcome['grant_spell'] = $raw['grant_spell'];
	}
	if ( isset( $raw['duplicate_fallback'] ) ) {
		$dup = mpu_dungeon_normalize_pool_map( $raw['duplicate_fallback'] );
		if ( null === $dup ) {
			return null;
		}
		$outcome['duplicate_fallback'] = $dup;
	}
	if ( $include_private && isset( $raw['prompt_hint'] ) && is_string( $raw['prompt_hint'] ) && '' !== trim( $raw['prompt_hint'] ) ) {
		$outcome['prompt_hint'] = trim( $raw['prompt_hint'] );
	}
	return $outcome;
}

/**
 * Normalize an array of choice definitions for an encounter or fixed event.
 *
 * @param mixed  $raw_choices     Raw choices list.
 * @param array  $supported_tags  Supported emotion tags.
 * @param string $personality_id  Personality ID.
 * @param bool   $include_private Whether to keep prompt_hint.
 * @param array  $valid_spell_ids Map of declared folk_spells IDs => true.
 * @return array|null
 */
function mpu_dungeon_normalize_choices( $raw_choices, array $supported_tags, $personality_id, $include_private, array $valid_spell_ids = array() ) {
	if ( ! is_array( $raw_choices ) || empty( $raw_choices ) || array_values( $raw_choices ) !== $raw_choices ) {
		return null;
	}
	$choices = array();
	$seen    = array();
	foreach ( $raw_choices as $raw_choice ) {
		if ( ! is_array( $raw_choice ) || ! mpu_dungeon_valid_id( $raw_choice['id'] ?? null ) || isset( $seen[ $raw_choice['id'] ] ) ) {
			return null;
		}
		$label = mpu_dungeon_normalize_text_map( $raw_choice['label'] ?? null, 40 );
		if ( null === $label || ! isset( $raw_choice['outcomes'] ) || ! is_array( $raw_choice['outcomes'] ) || empty( $raw_choice['outcomes'] ) || array_values( $raw_choice['outcomes'] ) !== $raw_choice['outcomes'] ) {
			return null;
		}
		$outcomes     = array();
		$outcome_seen = array();
		foreach ( $raw_choice['outcomes'] as $raw_outcome ) {
			$outcome = mpu_dungeon_normalize_outcome( $raw_outcome, $supported_tags, $personality_id, $include_private, true, false );
			if ( null === $outcome || isset( $outcome_seen[ $outcome['id'] ] ) ) {
				return null;
			}
			$outcome_seen[ $outcome['id'] ] = true;
			$outcomes[]                     = $outcome;
		}
		$choice = array(
			'id'       => $raw_choice['id'],
			'label'    => $label,
			'outcomes' => $outcomes,
		);
		if ( isset( $raw_choice['requires_spell'] ) ) {
			if ( ! mpu_dungeon_valid_id( $raw_choice['requires_spell'] ) || ! isset( $valid_spell_ids[ $raw_choice['requires_spell'] ] ) ) {
				return null;
			}
			$choice['requires_spell'] = $raw_choice['requires_spell'];
		}
		if ( isset( $raw_choice['replaces_choice'] ) ) {
			if ( ! mpu_dungeon_valid_id( $raw_choice['replaces_choice'] ) ) {
				return null;
			}
			$choice['replaces_choice'] = $raw_choice['replaces_choice'];
		}
		$seen[ $choice['id'] ] = true;
		$choices[]             = $choice;
	}
	foreach ( $choices as $choice ) {
		if ( isset( $choice['replaces_choice'] ) && ( ! isset( $seen[ $choice['replaces_choice'] ] ) || $choice['replaces_choice'] === $choice['id'] ) ) {
			return null;
		}
	}
	return $choices;
}

/**
 * Compute a deterministic hash over rule-affecting catalog fields only.
 *
 * Text phrasing and display_version are excluded so copy tweaks never invalidate
 * replayable rules, while weight, range, path, or spell changes update the hash.
 *
 * @param array $catalog Normalized catalog.
 * @return string 16-character lowercase hex digest.
 */
function mpu_dungeon_compute_catalog_hash( array $catalog ) {
	$has_elite_features = ! empty( $catalog['elite_enemies'] );
	if ( ! $has_elite_features ) {
		foreach ( $catalog['folk_spells'] as $spell ) {
			if ( array( 'random' ) !== ( $spell['drop_sources'] ?? array( 'random' ) ) ) {
				$has_elite_features = true;
				break;
			}
		}
	}
	if ( ! $has_elite_features ) {
		foreach ( $catalog['regions'] as $region ) {
			foreach ( (array) ( $region['path'] ?? array() ) as $node ) {
				if ( isset( $node['fixed_elite'] ) ) {
					$has_elite_features = true;
					break 2;
				}
			}
		}
	}

	$rules_regions = array();
	foreach ( $catalog['regions'] as $region ) {
		$path = array();
		foreach ( $region['path'] as $node ) {
			$path_entry = array(
				'id'              => $node['id'],
				'floor'           => $node['floor'],
				'allow_encounter' => $node['allow_encounter'],
				'fixed_event'     => $node['fixed_event'] ?? null,
				'quiz_event'      => $node['quiz_event'] ?? null,
				'landmark'        => $node['landmark'] ?? null,
			);
			if ( $has_elite_features && isset( $node['fixed_elite'] ) ) {
				$path_entry['fixed_elite']       = $node['fixed_elite'];
				$path_entry['requires_landmark'] = $node['requires_landmark'] ?? null;
			}
			$path[] = $path_entry;
		}
		$rules_regions[] = array(
			'id'           => $region['id'],
			'start_floor'  => $region['start_floor'],
			'end_floor'    => $region['end_floor'],
			'requires_key' => $region['requires_key'],
			'clear_key'    => $region['clear_key'],
			'ready'        => $region['ready'],
			'path'         => $path,
		);
	}

	$extract_outcome = static function ( array $o ) {
		return array(
			'id'               => $o['id'],
			'kind'             => $o['kind'] ?? null,
			'weight'           => $o['weight'] ?? null,
			'gold'             => $o['gold'],
			'exp'              => $o['exp'],
			'mimic_bite'       => $o['mimic_bite'],
			'monster_defeated' => $o['monster_defeated'],
			'drop_folk_spell'  => $o['drop_folk_spell'],
			'teleport_out'     => $o['teleport_out'],
			'grant_key'        => $o['grant_key'] ?? null,
			'grant_spell'      => $o['grant_spell'] ?? null,
		);
	};

	$rules_fixed = array();
	foreach ( $catalog['fixed_events'] as $id => $event ) {
		$choices = array();
		foreach ( $event['choices'] as $choice ) {
			$choices[] = array(
				'id'              => $choice['id'],
				'requires_spell'  => $choice['requires_spell'] ?? null,
				'replaces_choice' => $choice['replaces_choice'] ?? null,
				'outcomes'        => array_map( $extract_outcome, $choice['outcomes'] ),
			);
		}
		$rules_fixed[ $id ] = $choices;
	}

	$rules_landmarks = array();
	foreach ( $catalog['landmarks'] as $id => $landmark ) {
		$lm_rules = array(
			'first_clear' => $extract_outcome( $landmark['first_clear'] ),
			'revisit'     => $extract_outcome( $landmark['revisit'] ),
		);
		if ( isset( $landmark['guardian_encounter'] ) && is_array( $landmark['guardian_encounter'] ) ) {
			$lm_rules['guardian_encounter'] = array(
				'max_ineffective_attempts' => $landmark['guardian_encounter']['max_ineffective_attempts'],
				'ineffective_action_id'    => $landmark['guardian_encounter']['ineffective_action']['id'],
				'peaceful_action_id'       => $landmark['guardian_encounter']['peaceful_action']['id'],
			);
		}
		$rules_landmarks[ $id ] = $lm_rules;
	}

	$rules_quizzes = array();
	foreach ( (array) ( $catalog['quiz_events'] ?? array() ) as $id => $quiz_event ) {
		$rules_quizzes[ $id ] = array(
			'correct_outcome' => $extract_outcome( $quiz_event['correct_outcome'] ),
			'wrong_outcome'   => $extract_outcome( $quiz_event['wrong_outcome'] ),
		);
	}

	$rules_encounters = array();
	foreach ( $catalog['encounters'] as $enc ) {
		$entry = array(
			'id'        => $enc['id'],
			'type'      => $enc['type'],
			'min_floor' => $enc['min_floor'],
			'max_floor' => $enc['max_floor'],
			'weight'    => $enc['weight'],
		);
		if ( 'chest' === $enc['type'] ) {
			$entry['skip_outcome']   = $extract_outcome( $enc['skip_outcome'] );
			$entry['chest_outcomes'] = array_map( $extract_outcome, $enc['chest_outcomes'] );
		} else {
			$choices = array();
			foreach ( $enc['choices'] as $choice ) {
				$choices[] = array(
					'id'              => $choice['id'],
					'requires_spell'  => $choice['requires_spell'] ?? null,
					'replaces_choice' => $choice['replaces_choice'] ?? null,
					'outcomes'        => array_map( $extract_outcome, $choice['outcomes'] ),
				);
			}
			$entry['choices'] = $choices;
		}
		$rules_encounters[] = $entry;
	}

	$rules_spells = array();
	foreach ( $catalog['folk_spells'] as $spell ) {
		$spell_rule = array(
			'id'        => $spell['id'],
			'min_floor' => $spell['min_floor'],
		);
		if ( $has_elite_features ) {
			$spell_rule['drop_sources'] = $spell['drop_sources'] ?? array( 'random' );
		}
		$rules_spells[] = $spell_rule;
	}

	$canonical = array(
		'format_version'       => $catalog['format_version'],
		'initial_gold'         => $catalog['initial_gold'],
		'appraisal_cost'       => $catalog['appraisal_cost'],
		'duplicate_spell_gold' => $catalog['duplicate_spell_gold'],
		'folk_spells'          => $rules_spells,
		'regions'              => $rules_regions,
		'empty_room'           => $extract_outcome( $catalog['empty_room']['outcome'] ),
		'fixed_events'         => $rules_fixed,
		'quiz_events'          => $rules_quizzes,
		'landmarks'            => $rules_landmarks,
		'encounters'           => $rules_encounters,
	);

	if ( $has_elite_features ) {
		$rules_elites = array();
		foreach ( (array) ( $catalog['elite_enemies'] ?? array() ) as $elite ) {
			$rules_elites[] = array(
				'id'                   => $elite['id'],
				'kind'                 => $elite['kind'],
				'regions'              => $elite['regions'],
				'required_level'       => $elite['required_level'],
				'rate'                 => $elite['rate'],
				'first_clear_spell_id' => $elite['first_clear_spell_id'] ?? null,
				'reward'               => $elite['reward'],
			);
		}
		$canonical['elite_rules_version'] = 1;
		$canonical['elite_enemies']       = $rules_elites;
	}

	return substr( hash( 'sha256', wp_json_encode( $canonical, JSON_UNESCAPED_UNICODE ) ), 0, 16 );
}

/**
 * Validate and normalize decoded dungeon.json data.
 *
 * @param mixed  $data            Decoded JSON array.
 * @param string $personality_id  Personality owning the emoji catalog.
 * @param bool   $include_private Whether to keep server-only prompt_hint fields.
 * @return array|null Normalized catalog, or null if invalid.
 */
function mpu_normalize_personality_dungeon( $data, $personality_id, $include_private = false ) {
	if ( ! is_array( $data ) || 1 !== ( $data['format_version'] ?? null ) ) {
		return null;
	}
	foreach ( array( 'initial_gold', 'appraisal_cost', 'duplicate_spell_gold' ) as $int_key ) {
		if ( ! isset( $data[ $int_key ] ) || ! is_int( $data[ $int_key ] ) || $data[ $int_key ] < 0 || $data[ $int_key ] > 10000 ) {
			return null;
		}
	}

	$supported_tags = mpu_normalize_get_supported_tags( $personality_id );

	// Slots (optional controlled vocabulary pools).
	$slots = array();
	if ( isset( $data['slots'] ) ) {
		if ( ! is_array( $data['slots'] ) ) {
			return null;
		}
		foreach ( $data['slots'] as $slot_key => $values ) {
			if ( ! mpu_dungeon_valid_id( $slot_key ) || ! is_array( $values ) || empty( $values ) || array_values( $values ) !== $values ) {
				return null;
			}
			$clean = array();
			foreach ( $values as $v ) {
				if ( ! is_string( $v ) || '' === trim( $v ) || false !== strpbrk( $v, '<>' ) ) {
					return null;
				}
				$clean[] = trim( $v );
			}
			$slots[ $slot_key ] = $clean;
		}
	}

	// Folk spells.
	if ( ! isset( $data['folk_spells'] ) || ! is_array( $data['folk_spells'] ) || array_values( $data['folk_spells'] ) !== $data['folk_spells'] ) {
		return null;
	}
	$folk_spells        = array();
	$spell_ids          = array();
	$valid_drop_sources = array( 'random', 'elite', 'landmark' );
	foreach ( $data['folk_spells'] as $raw_spell ) {
		if ( ! is_array( $raw_spell ) || ! mpu_dungeon_valid_id( $raw_spell['id'] ?? null ) || isset( $spell_ids[ $raw_spell['id'] ] ) ) {
			return null;
		}
		if ( ! is_string( $raw_spell['name'] ?? null ) || '' === trim( $raw_spell['name'] ) || ! is_int( $raw_spell['min_floor'] ?? null ) || $raw_spell['min_floor'] < 1 ) {
			return null;
		}
		$rarity = $raw_spell['rarity'] ?? 'common';
		if ( ! in_array( $rarity, array( 'common', 'uncommon', 'rare' ), true ) ) {
			return null;
		}
		$drop_sources = array( 'random' );
		if ( array_key_exists( 'drop_sources', $raw_spell ) && null !== $raw_spell['drop_sources'] ) {
			if ( ! is_array( $raw_spell['drop_sources'] ) || empty( $raw_spell['drop_sources'] ) || array_values( $raw_spell['drop_sources'] ) !== $raw_spell['drop_sources'] ) {
				return null;
			}
			$clean_sources = array();
			foreach ( $raw_spell['drop_sources'] as $src ) {
				if ( ! is_string( $src ) || ! in_array( $src, $valid_drop_sources, true ) ) {
					return null;
				}
				if ( ! in_array( $src, $clean_sources, true ) ) {
					$clean_sources[] = $src;
				}
			}
			$drop_sources = $clean_sources;
		}
		$spell_ids[ $raw_spell['id'] ] = true;
		$folk_spells[]                 = array(
			'id'           => $raw_spell['id'],
			'name'         => sanitize_text_field( $raw_spell['name'] ),
			'rarity'       => $rarity,
			'min_floor'    => $raw_spell['min_floor'],
			'drop_sources' => $drop_sources,
			'note'         => is_string( $raw_spell['note'] ?? null ) ? sanitize_text_field( $raw_spell['note'] ) : '',
		);
	}

	// Empty room fallback.
	if ( ! isset( $data['empty_room'] ) || ! is_array( $data['empty_room'] ) ) {
		return null;
	}
	$empty_narration = mpu_dungeon_normalize_text_map( $data['empty_room']['narration'] ?? null );
	$empty_intro     = mpu_dungeon_normalize_pool_map( $data['empty_room']['intro_fallback'] ?? null );
	$empty_revisit   = isset( $data['empty_room']['revisit_fallback'] ) ? mpu_dungeon_normalize_pool_map( $data['empty_room']['revisit_fallback'] ) : $empty_intro;
	$empty_label     = mpu_dungeon_normalize_text_map( $data['empty_room']['choice_label'] ?? null, 40 );
	$empty_outcome   = mpu_dungeon_normalize_outcome( $data['empty_room']['outcome'] ?? null, $supported_tags, $personality_id, $include_private, false, false );
	if ( null === $empty_narration || null === $empty_intro || null === $empty_revisit || null === $empty_label || null === $empty_outcome ) {
		return null;
	}
	$empty_room = array(
		'id'               => 'empty_room',
		'narration'        => $empty_narration,
		'intro_fallback'   => $empty_intro,
		'revisit_fallback' => $empty_revisit,
		'choice_label'     => $empty_label,
		'outcome'          => $empty_outcome,
	);

	// Fixed events.
	$fixed_events = array();
	if ( isset( $data['fixed_events'] ) ) {
		if ( ! is_array( $data['fixed_events'] ) ) {
			return null;
		}
		foreach ( $data['fixed_events'] as $event_id => $raw_event ) {
			if ( ! mpu_dungeon_valid_id( $event_id ) || ! is_array( $raw_event ) ) {
				return null;
			}
			$narration = mpu_dungeon_normalize_text_map( $raw_event['narration'] ?? null );
			$intro     = mpu_dungeon_normalize_pool_map( $raw_event['intro_fallback'] ?? null );
			$revisit   = isset( $raw_event['revisit_fallback'] ) ? mpu_dungeon_normalize_pool_map( $raw_event['revisit_fallback'] ) : $intro;
			$choices   = mpu_dungeon_normalize_choices( $raw_event['choices'] ?? null, $supported_tags, $personality_id, $include_private, $spell_ids );
			if ( null === $narration || null === $intro || null === $revisit || null === $choices ) {
				return null;
			}
			$fixed_events[ $event_id ] = array(
				'id'               => $event_id,
				'narration'        => $narration,
				'intro_fallback'   => $intro,
				'revisit_fallback' => $revisit,
				'choices'          => $choices,
			);
		}
	}

	// Optional quiz events (Phase 4C Library Keeper).
	$quiz_events = array();
	if ( isset( $data['quiz_events'] ) ) {
		if ( ! is_array( $data['quiz_events'] ) ) {
			return null;
		}
		foreach ( $data['quiz_events'] as $quiz_id => $raw_quiz ) {
			if ( ! mpu_dungeon_valid_id( $quiz_id ) || ! is_array( $raw_quiz ) ) {
				return null;
			}
			$narration = mpu_dungeon_normalize_text_map( $raw_quiz['narration'] ?? null );
			$intro     = mpu_dungeon_normalize_pool_map( $raw_quiz['intro_fallback'] ?? null );
			$correct   = mpu_dungeon_normalize_outcome( $raw_quiz['correct_outcome'] ?? null, $supported_tags, $personality_id, $include_private, false, false );
			$wrong     = mpu_dungeon_normalize_outcome( $raw_quiz['wrong_outcome'] ?? null, $supported_tags, $personality_id, $include_private, false, false );
			if ( null === $narration || null === $intro || null === $correct || null === $wrong ) {
				return null;
			}
			$quiz_events[ $quiz_id ] = array(
				'id'              => $quiz_id,
				'narration'       => $narration,
				'intro_fallback'  => $intro,
				'correct_outcome' => $correct,
				'wrong_outcome'   => $wrong,
			);
		}
	}

	// Landmarks.
	if ( ! isset( $data['landmarks'] ) || ! is_array( $data['landmarks'] ) || empty( $data['landmarks'] ) ) {
		return null;
	}
	$landmarks = array();
	foreach ( $data['landmarks'] as $landmark_id => $raw_landmark ) {
		if ( ! mpu_dungeon_valid_id( $landmark_id ) || ! is_array( $raw_landmark ) ) {
			return null;
		}
		$narration    = mpu_dungeon_normalize_text_map( $raw_landmark['narration'] ?? null );
		$choice_label = mpu_dungeon_normalize_text_map( $raw_landmark['choice_label'] ?? null, 40 );
		$first_clear  = mpu_dungeon_normalize_outcome( $raw_landmark['first_clear'] ?? null, $supported_tags, $personality_id, $include_private, false, false );
		$revisit      = mpu_dungeon_normalize_outcome( $raw_landmark['revisit'] ?? null, $supported_tags, $personality_id, $include_private, false, false );
		if ( null === $narration || null === $choice_label || null === $first_clear || null === $revisit ) {
			return null;
		}
		$landmark_item = array(
			'id'           => $landmark_id,
			'narration'    => $narration,
			'choice_label' => $choice_label,
			'first_clear'  => $first_clear,
			'revisit'      => $revisit,
		);
		if ( isset( $raw_landmark['guardian_encounter'] ) ) {
			$raw_guard = $raw_landmark['guardian_encounter'];
			if ( ! is_array( $raw_guard ) ) {
				return null;
			}
			$max_attempts = $raw_guard['max_ineffective_attempts'] ?? null;
			$guard_intro  = mpu_dungeon_normalize_pool_map( $raw_guard['intro_fallback'] ?? null );
			$raw_ineff    = $raw_guard['ineffective_action'] ?? null;
			$raw_peace    = $raw_guard['peaceful_action'] ?? null;
			if ( ! is_int( $max_attempts ) || $max_attempts < 1 || $max_attempts > 5 || null === $guard_intro || ! is_array( $raw_ineff ) || ! is_array( $raw_peace ) ) {
				return null;
			}
			$ineff_id    = $raw_ineff['id'] ?? null;
			$peace_id    = $raw_peace['id'] ?? null;
			$ineff_label = mpu_dungeon_normalize_text_map( $raw_ineff['label'] ?? null, 40 );
			$peace_label = mpu_dungeon_normalize_text_map( $raw_peace['label'] ?? null, 40 );
			$ineff_narr  = mpu_dungeon_normalize_text_map( $raw_ineff['narration'] ?? null );
			$ineff_fb    = mpu_dungeon_normalize_pool_map( $raw_ineff['fallback'] ?? null );
			$ineff_hint  = mpu_dungeon_normalize_pool_map( $raw_ineff['hint_fallback'] ?? null );
			if ( ! mpu_dungeon_valid_id( $ineff_id ) || ! mpu_dungeon_valid_id( $peace_id ) || $ineff_id === $peace_id || 'complete' === $ineff_id || 'complete' === $peace_id ) {
				return null;
			}
			if ( null === $ineff_label || null === $peace_label || null === $ineff_narr || null === $ineff_fb || null === $ineff_hint ) {
				return null;
			}
			$ineff_emoji                         = mpu_dungeon_resolve_emoji( $raw_ineff['emotion'] ?? null, $supported_tags, $personality_id );
			$landmark_item['guardian_encounter'] = array(
				'max_ineffective_attempts' => $max_attempts,
				'intro_fallback'           => $guard_intro,
				'ineffective_action'       => array(
					'id'            => $ineff_id,
					'label'         => $ineff_label,
					'emoji'         => $ineff_emoji,
					'narration'     => $ineff_narr,
					'fallback'      => $ineff_fb,
					'hint_fallback' => $ineff_hint,
				),
				'peaceful_action'          => array(
					'id'    => $peace_id,
					'label' => $peace_label,
				),
			);
		}
		$landmarks[ $landmark_id ] = $landmark_item;
	}

	// Regions and paths.
	if ( ! isset( $data['regions'] ) || ! is_array( $data['regions'] ) || empty( $data['regions'] ) || array_values( $data['regions'] ) !== $data['regions'] ) {
		return null;
	}
	$regions     = array();
	$region_seen = array();
	foreach ( $data['regions'] as $raw_region ) {
		if ( ! is_array( $raw_region ) || ! mpu_dungeon_valid_id( $raw_region['id'] ?? null ) || isset( $region_seen[ $raw_region['id'] ] ) ) {
			return null;
		}
		if ( ! is_string( $raw_region['name'] ?? null ) || '' === trim( $raw_region['name'] ) ) {
			return null;
		}
		if ( ! is_int( $raw_region['start_floor'] ?? null ) || ! is_int( $raw_region['end_floor'] ?? null ) || $raw_region['start_floor'] < 1 || $raw_region['end_floor'] < $raw_region['start_floor'] ) {
			return null;
		}
		$requires_key = $raw_region['requires_key'] ?? null;
		if ( null !== $requires_key && ! mpu_dungeon_valid_id( $requires_key ) ) {
			return null;
		}
		$clear_key = $raw_region['clear_key'] ?? null;
		if ( null !== $clear_key && ! mpu_dungeon_valid_id( $clear_key ) ) {
			return null;
		}
		$ready = ! empty( $raw_region['ready'] );
		$path  = array();
		if ( $ready ) {
			if ( ! isset( $raw_region['path'] ) || ! is_array( $raw_region['path'] ) || empty( $raw_region['path'] ) || array_values( $raw_region['path'] ) !== $raw_region['path'] ) {
				return null;
			}
			$node_seen = array();
			foreach ( $raw_region['path'] as $raw_node ) {
				if ( ! is_array( $raw_node ) || ! mpu_dungeon_valid_id( $raw_node['id'] ?? null ) || isset( $node_seen[ $raw_node['id'] ] ) ) {
					return null;
				}
				if ( ! is_int( $raw_node['floor'] ?? null ) || $raw_node['floor'] < $raw_region['start_floor'] || $raw_node['floor'] > $raw_region['end_floor'] ) {
					return null;
				}
				if ( ! is_string( $raw_node['name'] ?? null ) || '' === trim( $raw_node['name'] ) || ! is_bool( $raw_node['allow_encounter'] ?? null ) ) {
					return null;
				}
				$node = array(
					'id'              => $raw_node['id'],
					'floor'           => $raw_node['floor'],
					'name'            => sanitize_text_field( $raw_node['name'] ),
					'allow_encounter' => $raw_node['allow_encounter'],
				);
				if ( isset( $raw_node['fixed_event'] ) ) {
					if ( $node['allow_encounter'] || ! isset( $fixed_events[ $raw_node['fixed_event'] ] ) ) {
						return null;
					}
					$node['fixed_event'] = $raw_node['fixed_event'];
				}
				if ( isset( $raw_node['quiz_event'] ) ) {
					if ( $node['allow_encounter'] || isset( $node['fixed_event'] ) || ! isset( $quiz_events[ $raw_node['quiz_event'] ] ) ) {
						return null;
					}
					$node['quiz_event'] = $raw_node['quiz_event'];
				}
				if ( isset( $raw_node['landmark'] ) ) {
					if ( $node['allow_encounter'] || isset( $node['fixed_event'] ) || isset( $node['quiz_event'] ) || ! isset( $landmarks[ $raw_node['landmark'] ] ) ) {
						return null;
					}
					$node['landmark'] = $raw_node['landmark'];
				}
				if ( isset( $raw_node['fixed_elite'] ) ) {
					if ( $node['allow_encounter'] || isset( $node['fixed_event'] ) || isset( $node['quiz_event'] ) || isset( $node['landmark'] ) || ! mpu_dungeon_valid_id( $raw_node['fixed_elite'] ) ) {
						return null;
					}
					$node['fixed_elite'] = $raw_node['fixed_elite'];
					if ( isset( $raw_node['requires_landmark'] ) && null !== $raw_node['requires_landmark'] ) {
						if ( ! isset( $landmarks[ $raw_node['requires_landmark'] ] ) ) {
							return null;
						}
						$node['requires_landmark'] = $raw_node['requires_landmark'];
					}
				}
				$node_seen[ $node['id'] ] = true;
				$path[]                   = $node;
			}
		}
		$region_seen[ $raw_region['id'] ] = true;
		$regions[]                        = array(
			'id'             => $raw_region['id'],
			'name'           => sanitize_text_field( $raw_region['name'] ),
			'start_floor'    => $raw_region['start_floor'],
			'end_floor'      => $raw_region['end_floor'],
			'requires_key'   => $requires_key,
			'clear_key'      => $clear_key,
			'clear_key_name' => is_string( $raw_region['clear_key_name'] ?? null ) ? sanitize_text_field( $raw_region['clear_key_name'] ) : '',
			'ready'          => $ready,
			'path'           => $path,
		);
	}

	// Encounters.
	if ( ! isset( $data['encounters'] ) || ! is_array( $data['encounters'] ) || empty( $data['encounters'] ) || array_values( $data['encounters'] ) !== $data['encounters'] ) {
		return null;
	}
	$encounters = array();
	$enc_seen   = array();
	$valid_type = array( 'chest', 'monster', 'spell', 'oddity', 'trap', 'rest' );
	foreach ( $data['encounters'] as $raw_enc ) {
		if ( ! is_array( $raw_enc ) || ! mpu_dungeon_valid_id( $raw_enc['id'] ?? null ) || isset( $enc_seen[ $raw_enc['id'] ] ) ) {
			return null;
		}
		if ( ! in_array( $raw_enc['type'] ?? null, $valid_type, true ) ) {
			return null;
		}
		if ( ! is_int( $raw_enc['min_floor'] ?? null ) || ! is_int( $raw_enc['max_floor'] ?? null ) || $raw_enc['min_floor'] < 1 || $raw_enc['max_floor'] < $raw_enc['min_floor'] ) {
			return null;
		}
		if ( ! is_int( $raw_enc['weight'] ?? null ) || $raw_enc['weight'] < 1 ) {
			return null;
		}
		$narration = mpu_dungeon_normalize_text_map( $raw_enc['narration'] ?? null );
		$intro     = mpu_dungeon_normalize_pool_map( $raw_enc['intro_fallback'] ?? null );
		if ( null === $narration || null === $intro ) {
			return null;
		}
		$enc = array(
			'id'             => $raw_enc['id'],
			'type'           => $raw_enc['type'],
			'min_floor'      => $raw_enc['min_floor'],
			'max_floor'      => $raw_enc['max_floor'],
			'weight'         => $raw_enc['weight'],
			'narration'      => $narration,
			'intro_fallback' => $intro,
		);
		if ( 'chest' === $enc['type'] ) {
			$mimic_clue    = mpu_dungeon_normalize_pool_map( $raw_enc['appraisal']['mimic_clue'] ?? null );
			$treasure_clue = mpu_dungeon_normalize_pool_map( $raw_enc['appraisal']['treasure_clue'] ?? null );
			$skip_outcome  = mpu_dungeon_normalize_outcome( $raw_enc['skip_outcome'] ?? null, $supported_tags, $personality_id, $include_private, false, false );
			if ( null === $mimic_clue || null === $treasure_clue || null === $skip_outcome ) {
				return null;
			}
			if ( ! isset( $raw_enc['chest_outcomes'] ) || ! is_array( $raw_enc['chest_outcomes'] ) || empty( $raw_enc['chest_outcomes'] ) || array_values( $raw_enc['chest_outcomes'] ) !== $raw_enc['chest_outcomes'] ) {
				return null;
			}
			$chest_outcomes = array();
			$co_seen        = array();
			foreach ( $raw_enc['chest_outcomes'] as $raw_co ) {
				$co = mpu_dungeon_normalize_outcome( $raw_co, $supported_tags, $personality_id, $include_private, true, true );
				if ( null === $co || isset( $co_seen[ $co['id'] ] ) ) {
					return null;
				}
				$co_seen[ $co['id'] ] = true;
				$chest_outcomes[]     = $co;
			}
			$enc['appraisal']      = array(
				'mimic_clue'    => $mimic_clue,
				'treasure_clue' => $treasure_clue,
			);
			$enc['skip_outcome']   = $skip_outcome;
			$enc['chest_outcomes'] = $chest_outcomes;
		} else {
			$choices = mpu_dungeon_normalize_choices( $raw_enc['choices'] ?? null, $supported_tags, $personality_id, $include_private, $spell_ids );
			if ( null === $choices ) {
				return null;
			}
			$enc['choices'] = $choices;
		}
		$enc_seen[ $enc['id'] ] = true;
		$encounters[]           = $enc;
	}

	// Cross-reference check: every requires_key and grant_key must match a declared region clear_key.
	$declared_clear_keys = array();
	foreach ( $regions as $region ) {
		if ( null !== $region['clear_key'] ) {
			$declared_clear_keys[ $region['clear_key'] ] = true;
		}
	}
	foreach ( $regions as $region ) {
		if ( null !== $region['requires_key'] && ! isset( $declared_clear_keys[ $region['requires_key'] ] ) ) {
			return null;
		}
	}
	$all_outcomes = array( $empty_room['outcome'] );
	foreach ( $landmarks as $landmark ) {
		$all_outcomes[] = $landmark['first_clear'];
		$all_outcomes[] = $landmark['revisit'];
	}
	foreach ( $fixed_events as $event ) {
		foreach ( $event['choices'] as $choice ) {
			foreach ( $choice['outcomes'] as $outcome ) {
				$all_outcomes[] = $outcome;
			}
		}
	}
	foreach ( $quiz_events as $quiz_event ) {
		$all_outcomes[] = $quiz_event['correct_outcome'];
		$all_outcomes[] = $quiz_event['wrong_outcome'];
	}
	foreach ( $encounters as $enc ) {
		if ( 'chest' === $enc['type'] ) {
			$all_outcomes[] = $enc['skip_outcome'];
			foreach ( $enc['chest_outcomes'] as $co ) {
				$all_outcomes[] = $co;
			}
		} else {
			foreach ( $enc['choices'] as $choice ) {
				foreach ( $choice['outcomes'] as $outcome ) {
					$all_outcomes[] = $outcome;
				}
			}
		}
	}
	foreach ( $all_outcomes as $outcome ) {
		if ( isset( $outcome['grant_key'] ) && ! isset( $declared_clear_keys[ $outcome['grant_key'] ] ) ) {
			return null;
		}
		if ( isset( $outcome['grant_spell'] ) && ! isset( $spell_ids[ $outcome['grant_spell'] ] ) ) {
			return null;
		}
	}

	// Optional elite enemies catalog (Phase 6).
	$elite_enemies   = array();
	$elite_seen      = array();
	$region_rate_sum = array();
	if ( array_key_exists( 'elite_enemies', $data ) && null !== $data['elite_enemies'] ) {
		if ( ! is_array( $data['elite_enemies'] ) || array_values( $data['elite_enemies'] ) !== $data['elite_enemies'] ) {
			return null;
		}
		foreach ( $data['elite_enemies'] as $raw_elite ) {
			if ( ! is_array( $raw_elite ) || ! mpu_dungeon_valid_id( $raw_elite['id'] ?? null ) || isset( $elite_seen[ $raw_elite['id'] ] ) ) {
				return null;
			}
			$elite_name = is_string( $raw_elite['name'] ?? null ) ? trim( $raw_elite['name'] ) : '';
			if ( '' === $elite_name || false !== strpbrk( $elite_name, '<>' ) || mb_strlen( $elite_name, 'UTF-8' ) > 80 ) {
				return null;
			}
			$elite_kind = $raw_elite['kind'] ?? '';
			if ( ! in_array( $elite_kind, array( 'demon_echo', 'replica' ), true ) ) {
				return null;
			}
			$raw_regions = $raw_elite['regions'] ?? null;
			if ( ! is_array( $raw_regions ) || empty( $raw_regions ) || array_values( $raw_regions ) !== $raw_regions ) {
				return null;
			}
			$elite_regions = array();
			foreach ( $raw_regions as $rid ) {
				if ( ! is_string( $rid ) || ! isset( $region_seen[ $rid ] ) ) {
					return null;
				}
				if ( ! in_array( $rid, $elite_regions, true ) ) {
					$elite_regions[] = $rid;
				}
			}
			$req_lv = $raw_elite['required_level'] ?? null;
			$rate   = $raw_elite['rate'] ?? null;
			if ( ! is_int( $req_lv ) || $req_lv < 1 || $req_lv > 99 || ! is_int( $rate ) || $rate < 0 || $rate > 100 ) {
				return null;
			}
			$first_clear_spell_id = null;
			if ( array_key_exists( 'first_clear_spell_id', $raw_elite ) && null !== $raw_elite['first_clear_spell_id'] && '' !== $raw_elite['first_clear_spell_id'] ) {
				if ( ! is_string( $raw_elite['first_clear_spell_id'] ) || ! isset( $spell_ids[ $raw_elite['first_clear_spell_id'] ] ) ) {
					return null;
				}
				$first_clear_spell_id = $raw_elite['first_clear_spell_id'];
			}
			$raw_reward = $raw_elite['reward'] ?? null;
			if ( ! is_array( $raw_reward ) ) {
				return null;
			}
			$reward_gold = mpu_dungeon_normalize_range( $raw_reward['gold'] ?? null, 0, 5000 );
			$reward_exp  = mpu_dungeon_normalize_range( $raw_reward['exp'] ?? null, 0, 5000 );
			if ( null === $reward_gold || null === $reward_exp ) {
				return null;
			}
			$intro_fb    = mpu_dungeon_normalize_pool_map( $raw_elite['intro_fallback'] ?? null );
			$victory_fb  = mpu_dungeon_normalize_pool_map( $raw_elite['victory_fallback'] ?? null );
			$rescued_fb  = mpu_dungeon_normalize_pool_map( $raw_elite['rescued_fallback'] ?? null );
			$avoid_fb    = mpu_dungeon_normalize_pool_map( $raw_elite['avoid_fallback'] ?? null );
			$reenc_fb    = isset( $raw_elite['reencounter_fallback'] ) ? mpu_dungeon_normalize_pool_map( $raw_elite['reencounter_fallback'] ) : $intro_fb;
			$underlv_fb  = isset( $raw_elite['underlevel_fallback'] ) ? mpu_dungeon_normalize_pool_map( $raw_elite['underlevel_fallback'] ) : $intro_fb;
			$firstvic_fb = isset( $raw_elite['first_victory_fallback'] ) ? mpu_dungeon_normalize_pool_map( $raw_elite['first_victory_fallback'] ) : $victory_fb;
			if ( null === $intro_fb || null === $victory_fb || null === $rescued_fb || null === $avoid_fb || null === $reenc_fb || null === $underlv_fb || null === $firstvic_fb ) {
				return null;
			}

			$raw_emotions   = is_array( $raw_elite['emotion'] ?? null ) ? $raw_elite['emotion'] : array();
			$elite_emotions = array(
				'intro'   => mpu_dungeon_resolve_emoji( $raw_emotions['intro'] ?? 'thinking', $supported_tags, $personality_id ),
				'victory' => mpu_dungeon_resolve_emoji( $raw_emotions['victory'] ?? 'smug_nod', $supported_tags, $personality_id ),
				'rescued' => mpu_dungeon_resolve_emoji( $raw_emotions['rescued'] ?? 'sigh', $supported_tags, $personality_id ),
				'avoid'   => mpu_dungeon_resolve_emoji( $raw_emotions['avoid'] ?? 'talking', $supported_tags, $personality_id ),
			);

			$lore        = '';
			$prompt_hint = '';
			if ( array_key_exists( 'lore', $raw_elite ) && null !== $raw_elite['lore'] ) {
				if ( ! is_string( $raw_elite['lore'] ) || false !== strpbrk( $raw_elite['lore'], '<>' ) || mb_strlen( trim( $raw_elite['lore'] ), 'UTF-8' ) > 500 ) {
					return null;
				}
				$lore = sanitize_text_field( trim( $raw_elite['lore'] ) );
			}
			if ( array_key_exists( 'prompt_hint', $raw_elite ) && null !== $raw_elite['prompt_hint'] ) {
				if ( ! is_string( $raw_elite['prompt_hint'] ) || false !== strpbrk( $raw_elite['prompt_hint'], '<>' ) || mb_strlen( trim( $raw_elite['prompt_hint'] ), 'UTF-8' ) > 400 ) {
					return null;
				}
				$prompt_hint = sanitize_text_field( trim( $raw_elite['prompt_hint'] ) );
			}

			if ( $rate > 0 ) {
				foreach ( $elite_regions as $rid ) {
					$region_rate_sum[ $rid ] = ( $region_rate_sum[ $rid ] ?? 0 ) + $rate;
					if ( $region_rate_sum[ $rid ] > 100 ) {
						return null;
					}
				}
			}

			$entry = array(
				'id'                     => $raw_elite['id'],
				'name'                   => sanitize_text_field( $elite_name ),
				'kind'                   => $elite_kind,
				'regions'                => $elite_regions,
				'required_level'         => $req_lv,
				'rate'                   => $rate,
				'first_clear_spell_id'   => $first_clear_spell_id,
				'reward'                 => array(
					'gold' => $reward_gold,
					'exp'  => $reward_exp,
				),
				'intro_fallback'         => $intro_fb,
				'reencounter_fallback'   => $reenc_fb,
				'underlevel_fallback'    => $underlv_fb,
				'first_victory_fallback' => $firstvic_fb,
				'victory_fallback'       => $victory_fb,
				'rescued_fallback'       => $rescued_fb,
				'avoid_fallback'         => $avoid_fb,
				'emotion'                => $elite_emotions,
			);
			if ( $include_private ) {
				$entry['lore']        = $lore;
				$entry['prompt_hint'] = $prompt_hint;
			}
			$elite_seen[ $entry['id'] ] = true;
			$elite_enemies[]            = $entry;
		}
	}

	// Cross-reference check: fixed_elite path nodes must reference a valid elite_enemies ID.
	foreach ( $regions as $region ) {
		foreach ( $region['path'] as $node ) {
			if ( isset( $node['fixed_elite'] ) && ! isset( $elite_seen[ $node['fixed_elite'] ] ) ) {
				return null;
			}
		}
	}

	$catalog = array(
		'format_version'       => 1,
		'display_version'      => is_string( $data['display_version'] ?? null ) ? sanitize_text_field( $data['display_version'] ) : '1',
		'personality'          => $personality_id,
		'initial_gold'         => $data['initial_gold'],
		'appraisal_cost'       => $data['appraisal_cost'],
		'duplicate_spell_gold' => $data['duplicate_spell_gold'],
		'slots'                => $slots,
		'folk_spells'          => $folk_spells,
		'regions'              => $regions,
		'empty_room'           => $empty_room,
		'fixed_events'         => $fixed_events,
		'quiz_events'          => $quiz_events,
		'landmarks'            => $landmarks,
		'encounters'           => $encounters,
		'elite_enemies'        => $elite_enemies,
	);

	$catalog['catalog_hash'] = mpu_dungeon_compute_catalog_hash( $catalog );
	return $catalog;
}

/**
 * 32-bit unsigned integer multiplication matching JavaScript Math.imul() >>> 0.
 *
 * @param int $a First 32-bit operand.
 * @param int $b Second 32-bit operand.
 * @return int Unsigned 32-bit product.
 */
function mpu_dungeon_imul32( $a, $b ) {
	$a   = (int) $a & 0xFFFFFFFF;
	$b   = (int) $b & 0xFFFFFFFF;
	$ah  = ( $a >> 16 ) & 0xFFFF;
	$al  = $a & 0xFFFF;
	$bh  = ( $b >> 16 ) & 0xFFFF;
	$bl  = $b & 0xFFFF;
	$low = $al * $bl;
	$mid = ( ( $ah * $bl ) + ( $al * $bh ) ) & 0xFFFF;
	return ( $low + ( $mid << 16 ) ) & 0xFFFFFFFF;
}

/**
 * Create a deterministic 32-bit mulberry32 PRNG matching the frontend JS implementation.
 *
 * @param int $seed Unsigned 32-bit seed.
 * @return callable Zero-argument closure returning the next uint32 integer.
 */
function mpu_dungeon_create_rng( $seed ) {
	$state = (int) $seed & 0xFFFFFFFF;
	return static function () use ( &$state ) {
		$state = ( $state + 0x6D2B79F5 ) & 0xFFFFFFFF;
		$t     = mpu_dungeon_imul32( $state ^ ( ( $state >> 15 ) & 0x1FFFF ), $state | 1 );
		$u     = mpu_dungeon_imul32( $t ^ ( ( $t >> 7 ) & 0x01FFFFFF ), $t | 61 );
		$t     = ( ( ( $t + $u ) & 0xFFFFFFFF ) ^ $t ) & 0xFFFFFFFF;
		return ( $t ^ ( ( $t >> 14 ) & 0x3FFFF ) ) & 0xFFFFFFFF;
	};
}

/**
 * Deterministic integer-weighted selection using nextUint32() % totalWeight.
 *
 * @param array    $items Items containing positive integer 'weight'.
 * @param callable $rng   mulberry32 uint32 generator.
 * @return array|null Selected item.
 */
function mpu_dungeon_weighted_pick( array $items, callable $rng ) {
	$total = 0;
	foreach ( $items as $item ) {
		$total += (int) $item['weight'];
	}
	if ( $total <= 0 ) {
		return null;
	}
	$roll   = $rng() % $total;
	$cursor = 0;
	foreach ( $items as $item ) {
		$cursor += (int) $item['weight'];
		if ( $roll < $cursor ) {
			return $item;
		}
	}
	return $items[ count( $items ) - 1 ];
}

/**
 * Map a uint32 roll into an inclusive [min, max] integer range.
 *
 * @param array $range [min, max] integers.
 * @param int   $roll  Unsigned 32-bit integer from rng().
 * @return int
 */
function mpu_dungeon_roll_range( array $range, $roll ) {
	$min  = (int) $range[0];
	$max  = (int) $range[1];
	$span = $max - $min + 1;
	return $span <= 1 ? $min : $min + ( $roll % $span );
}

/**
 * Compute adventurer level from total EXP using 100 * level per level.
 *
 * @param int $exp Total cumulative EXP.
 * @return array Level metadata { level, exp_into_level, exp_for_next }.
 */
function mpu_dungeon_level_from_exp( $exp ) {
	$remaining = max( 0, (int) $exp );
	$level     = 1;
	while ( $remaining >= 100 * $level ) {
		$remaining -= 100 * $level;
		++$level;
	}
	return array(
		'level'          => $level,
		'exp_into_level' => $remaining,
		'exp_for_next'   => 100 * $level,
	);
}

/**
 * Generate the deterministic run plan for a region and seed (Spec §3.2).
 *
 * @param array  $catalog     Normalized dungeon catalog.
 * @param string $region_id   Region ID.
 * @param int    $seed        Unsigned 32-bit seed.
 * @param array  $run_context Optional run-bound context (e.g. 'quiz_answer' => 'opt_a'|'opt_b'|null).
 * @return array|null Plan structure including the advanced gameplay RNG closure.
 */
function mpu_dungeon_generate_plan( array $catalog, $region_id, $seed, array $run_context = array() ) {
	$region = null;
	foreach ( $catalog['regions'] as $candidate ) {
		if ( $candidate['id'] === $region_id && ! empty( $candidate['ready'] ) ) {
			$region = $candidate;
			break;
		}
	}
	if ( null === $region ) {
		return null;
	}

	$quiz_available          = in_array( $run_context['quiz_answer'] ?? null, array( 'opt_a', 'opt_b' ), true );
	$completed_landmarks_map = array();
	foreach ( (array) ( $run_context['completed_landmarks'] ?? array() ) as $lm_id ) {
		if ( is_string( $lm_id ) && '' !== $lm_id ) {
			$completed_landmarks_map[ $lm_id ] = true;
		}
	}
	$rng = mpu_dungeon_create_rng( $seed );

	$chests_for_floor = static function ( $floor ) use ( $catalog ) {
		$out = array();
		foreach ( $catalog['encounters'] as $enc ) {
			if ( 'chest' === $enc['type'] && $enc['min_floor'] <= $floor && $enc['max_floor'] >= $floor ) {
				$out[] = $enc;
			}
		}
		return $out;
	};

	$encounters_for_floor = static function ( $floor, array $used_ids ) use ( $catalog ) {
		$out = array();
		foreach ( $catalog['encounters'] as $enc ) {
			if ( ! isset( $used_ids[ $enc['id'] ] ) && $enc['min_floor'] <= $floor && $enc['max_floor'] >= $floor ) {
				$out[] = $enc;
			}
		}
		return $out;
	};

	// Step 1: Take the first 3 allow_encounter: true nodes and reserve a guaranteed chest.
	$encounter_nodes = array();
	foreach ( $region['path'] as $node ) {
		if ( ! empty( $node['allow_encounter'] ) ) {
			$encounter_nodes[] = $node;
		}
	}
	$candidates = array();
	foreach ( array_slice( $encounter_nodes, 0, 3 ) as $node ) {
		if ( ! empty( $chests_for_floor( $node['floor'] ) ) ) {
			$candidates[] = $node;
		}
	}

	$guaranteed_node_id = null;
	$reserved_chest     = null;
	$used_ids           = array();

	if ( ! empty( $candidates ) ) {
		$guaranteed_node    = $candidates[ $rng() % count( $candidates ) ];
		$guaranteed_node_id = $guaranteed_node['id'];
		$reserved_chest     = mpu_dungeon_weighted_pick( $chests_for_floor( $guaranteed_node['floor'] ), $rng );
		if ( null !== $reserved_chest ) {
			$used_ids[ $reserved_chest['id'] ] = true;
		}
	}

	// Step 2: Walk region.path in original order and attach encounters / chest states.
	$plan             = array();
	$elite_slot_index = array();
	foreach ( $region['path'] as $node ) {
		if ( isset( $node['fixed_elite'] ) ) {
			$req_lm = $node['requires_landmark'] ?? null;
			if ( null !== $req_lm && ! isset( $completed_landmarks_map[ $req_lm ] ) ) {
				continue;
			}
			$plan[] = array(
				'node_id'   => $node['id'],
				'floor'     => $node['floor'],
				'name'      => $node['name'],
				'kind'      => 'elite',
				'enemy_id'  => $node['fixed_elite'],
				'base_kind' => null,
				'is_fixed'  => true,
			);
			continue;
		}
		if ( isset( $node['landmark'] ) ) {
			$plan[] = array(
				'node_id'     => $node['id'],
				'floor'       => $node['floor'],
				'name'        => $node['name'],
				'kind'        => 'landmark',
				'landmark_id' => $node['landmark'],
			);
			continue;
		}
		if ( isset( $node['fixed_event'] ) ) {
			$plan[] = array(
				'node_id'  => $node['id'],
				'floor'    => $node['floor'],
				'name'     => $node['name'],
				'kind'     => 'fixed_event',
				'event_id' => $node['fixed_event'],
			);
			continue;
		}
		if ( isset( $node['quiz_event'] ) ) {
			if ( $quiz_available && isset( $catalog['quiz_events'][ $node['quiz_event'] ] ) ) {
				$plan[] = array(
					'node_id'  => $node['id'],
					'floor'    => $node['floor'],
					'name'     => $node['name'],
					'kind'     => 'quiz',
					'event_id' => $node['quiz_event'],
				);
				continue;
			}
			// Spec §1.5: When site post data is insufficient, fall back to a normal encounter draw.
		} elseif ( empty( $node['allow_encounter'] ) ) {
			$plan[] = array(
				'node_id' => $node['id'],
				'floor'   => $node['floor'],
				'name'    => $node['name'],
				'kind'    => 'empty_room',
			);
			continue;
		}

		$encounter = null;
		if ( null !== $guaranteed_node_id && $node['id'] === $guaranteed_node_id && null !== $reserved_chest ) {
			$encounter = $reserved_chest;
		} else {
			$pool = $encounters_for_floor( $node['floor'], $used_ids );
			if ( ! empty( $pool ) ) {
				$encounter = mpu_dungeon_weighted_pick( $pool, $rng );
				if ( null !== $encounter ) {
					$used_ids[ $encounter['id'] ] = true;
				}
			}
		}

		if ( null === $encounter ) {
			$slot_idx = count( $plan );
			$plan[]   = array(
				'node_id' => $node['id'],
				'floor'   => $node['floor'],
				'name'    => $node['name'],
				'kind'    => 'empty_room',
			);
			if ( ! empty( $node['allow_encounter'] ) && $node['id'] !== $guaranteed_node_id ) {
				$elite_slot_index[] = $slot_idx;
			}
			continue;
		}

		if ( 'chest' === $encounter['type'] ) {
			$chest_outcome = mpu_dungeon_weighted_pick( $encounter['chest_outcomes'], $rng );
			$slot_idx      = count( $plan );
			$plan[]        = array(
				'node_id'          => $node['id'],
				'floor'            => $node['floor'],
				'name'             => $node['name'],
				'kind'             => 'chest',
				'encounter_id'     => $encounter['id'],
				'chest_outcome_id' => $chest_outcome['id'],
				'chest_kind'       => $chest_outcome['kind'],
			);
			if ( ! empty( $node['allow_encounter'] ) && $node['id'] !== $guaranteed_node_id ) {
				$elite_slot_index[] = $slot_idx;
			}
		} else {
			$slot_idx = count( $plan );
			$plan[]   = array(
				'node_id'      => $node['id'],
				'floor'        => $node['floor'],
				'name'         => $node['name'],
				'kind'         => 'encounter',
				'encounter_id' => $encounter['id'],
			);
			if ( ! empty( $node['allow_encounter'] ) && $node['id'] !== $guaranteed_node_id ) {
				$elite_slot_index[] = $slot_idx;
			}
		}
	}

	// Step 3 (Phase 6 Spec §7.1): Independent derived eliteRng overlay; always draws 3 values.
	$elite_enemies = (array) ( $catalog['elite_enemies'] ?? array() );
	if ( ! empty( $elite_enemies ) ) {
		$elite_rng = mpu_dungeon_create_rng( ( (int) $seed ^ MPU_DUNGEON_ELITE_SALT ) & 0xFFFFFFFF );
		$r1        = $elite_rng();
		$r2        = $elite_rng();
		$r3        = $elite_rng();

		$region_elites = array();
		$total_rate    = 0;
		foreach ( $elite_enemies as $enemy ) {
			if ( (int) $enemy['rate'] > 0 && in_array( $region_id, $enemy['regions'], true ) ) {
				$region_elites[] = array(
					'enemy'  => $enemy,
					'weight' => (int) $enemy['rate'],
				);
				$total_rate     += (int) $enemy['rate'];
			}
		}

		if ( $total_rate > 0 && ! empty( $elite_slot_index ) && ( $r1 % 100 ) < $total_rate ) {
			$picked_entry = mpu_dungeon_weighted_pick(
				$region_elites,
				static function () use ( $r2 ) {
					return $r2;
				}
			);
			if ( null !== $picked_entry ) {
				$target_idx          = $elite_slot_index[ $r3 % count( $elite_slot_index ) ];
				$orig                = $plan[ $target_idx ];
				$plan[ $target_idx ] = array(
					'node_id'   => $orig['node_id'],
					'floor'     => $orig['floor'],
					'name'      => $orig['name'],
					'kind'      => 'elite',
					'enemy_id'  => $picked_entry['enemy']['id'],
					'base_kind' => $orig['kind'],
					'is_fixed'  => false,
				);
			}
		}
	}

	return array(
		'region'             => $region,
		'plan'               => $plan,
		'rng'                => $rng,
		'guaranteed_node_id' => $guaranteed_node_id,
		'reserved_chest_id'  => null === $reserved_chest ? null : $reserved_chest['id'],
	);
}

/**
 * Index elite enemies by ID for quick lookup.
 *
 * @param array $catalog Normalized catalog.
 * @return array<string, array>
 */
function mpu_dungeon_index_elites( array $catalog ) {
	$map = array();
	foreach ( (array) ( $catalog['elite_enemies'] ?? array() ) as $enemy ) {
		$map[ $enemy['id'] ] = $enemy;
	}
	return $map;
}

/**
 * Index encounters by ID for quick lookup.
 *
 * @param array $catalog Normalized catalog.
 * @return array<string, array>
 */
function mpu_dungeon_index_encounters( array $catalog ) {
	$map = array();
	foreach ( $catalog['encounters'] as $enc ) {
		$map[ $enc['id'] ] = $enc;
	}
	return $map;
}

/**
 * Filter available choices for a fixed event or encounter given owned folk_spells.
 *
 * @param array $choices      Raw choice list.
 * @param array $owned_spells Map of spell_id => true.
 * @return array Active choices (at most 2 in standard layout).
 */
function mpu_dungeon_visible_choices( array $choices, array $owned_spells ) {
	$replaced = array();
	foreach ( $choices as $choice ) {
		if ( isset( $choice['requires_spell'], $choice['replaces_choice'] ) && isset( $owned_spells[ $choice['requires_spell'] ] ) ) {
			$replaced[ $choice['replaces_choice'] ] = true;
		}
	}
	$visible = array();
	foreach ( $choices as $choice ) {
		if ( isset( $choice['requires_spell'] ) && ! isset( $owned_spells[ $choice['requires_spell'] ] ) ) {
			continue;
		}
		if ( isset( $replaced[ $choice['id'] ] ) ) {
			continue;
		}
		$visible[] = $choice;
	}
	return $visible;
}

/**
 * Replay a run deterministically from seed and steps_log (Spec §3.2).
 *
 * @param array  $catalog       Normalized dungeon catalog.
 * @param string $region_id     Region ID.
 * @param int    $seed          Unsigned 32-bit seed.
 * @param array  $initial_state Initial adventurer snapshot (gold, exp, folk_spells, checkpoint_keys, completed_landmarks).
 * @param array  $steps_log     Ordered array of { node_id, action }.
 * @param array  $run_context   Optional run-bound context (e.g. 'quiz_answer' => 'opt_a'|'opt_b'|null).
 * @return array|WP_Error Final replay ledger, or WP_Error on illegal action.
 */
function mpu_dungeon_replay_run( array $catalog, $region_id, $seed, array $initial_state, array $steps_log, array $run_context = array() ) {
	if ( ! isset( $run_context['completed_landmarks'] ) ) {
		$run_context['completed_landmarks'] = array_values(
			array_filter( (array) ( $initial_state['completed_landmarks'] ?? array() ), 'is_string' )
		);
	}
	$generated = mpu_dungeon_generate_plan( $catalog, $region_id, $seed, $run_context );
	if ( null === $generated ) {
		return new WP_Error( 'invalid_region', 'Invalid or unavailable dungeon region.' );
	}

	$quiz_answer = in_array( $run_context['quiz_answer'] ?? null, array( 'opt_a', 'opt_b' ), true )
		? $run_context['quiz_answer']
		: null;
	$plan        = $generated['plan'];
	$rng         = $generated['rng'];
	$encounters  = mpu_dungeon_index_encounters( $catalog );
	$elites      = mpu_dungeon_index_elites( $catalog );

	$gold         = max( 0, (int) ( $initial_state['gold'] ?? $catalog['initial_gold'] ) );
	$exp          = max( 0, (int) ( $initial_state['exp'] ?? 0 ) );
	$owned_spells = array();
	foreach ( (array) ( $initial_state['folk_spells'] ?? array() ) as $sid ) {
		if ( is_string( $sid ) ) {
			$owned_spells[ $sid ] = true;
		}
	}
	$owned_keys = array();
	foreach ( (array) ( $initial_state['checkpoint_keys'] ?? array() ) as $kid ) {
		if ( is_string( $kid ) ) {
			$owned_keys[ $kid ] = true;
		}
	}
	$completed_landmarks = array();
	foreach ( (array) ( $initial_state['completed_landmarks'] ?? array() ) as $lid ) {
		if ( is_string( $lid ) ) {
			$completed_landmarks[ $lid ] = true;
		}
	}
	$defeated_enemies = array();
	foreach ( (array) ( $initial_state['defeated_enemies'] ?? array() ) as $eid ) {
		if ( is_string( $eid ) && isset( $elites[ $eid ] ) ) {
			$defeated_enemies[ $eid ] = true;
		}
	}

	$gold_delta            = 0;
	$exp_delta             = 0;
	$mimic_bites           = 0;
	$monsters_defeated     = 0;
	$found_spells          = array();
	$granted_keys          = array();
	$new_landmarks         = array();
	$defeated_deltas       = array();
	$first_defeated_ids    = array();
	$rescued_by_enemy_id   = null;
	$rescued_by_enemy_name = '';
	$floor_reached         = (int) $generated['region']['start_floor'];
	$status                = 'retreated';
	$resolved_steps        = array();

	$index             = 0;
	$appraised         = false;
	$guardian_attempts = 0;
	$plan_count        = count( $plan );
	$teleported        = false;
	$rescued           = false;

	foreach ( $steps_log as $entry ) {
		if ( $teleported || $rescued || $index >= $plan_count ) {
			return new WP_Error( 'extra_steps', 'Run already ended before all steps were replayed.' );
		}
		if ( ! is_array( $entry ) || ! is_string( $entry['node_id'] ?? null ) || ! is_string( $entry['action'] ?? null ) ) {
			return new WP_Error( 'malformed_step', 'Invalid step log entry.' );
		}
		$step = $plan[ $index ];
		if ( $entry['node_id'] !== $step['node_id'] ) {
			return new WP_Error( 'node_mismatch', 'Step node_id does not match plan order.' );
		}
		$action = $entry['action'];
		if ( $step['floor'] > $floor_reached ) {
			$floor_reached = (int) $step['floor'];
		}

		// Sub-step: chest appraisal does not consume settlement RNG and does not advance node.
		if ( 'chest' === $step['kind'] && 'appraise' === $action ) {
			if ( $appraised || $gold < $catalog['appraisal_cost'] ) {
				return new WP_Error( 'invalid_appraisal', 'Cannot appraise this chest.' );
			}
			$gold            -= $catalog['appraisal_cost'];
			$gold_delta      -= $catalog['appraisal_cost'];
			$appraised        = true;
			$resolved_steps[] = array(
				'node_id'     => $step['node_id'],
				'action'      => 'appraise',
				'gold_change' => -$catalog['appraisal_cost'],
				'chest_kind'  => $step['chest_kind'],
			);
			continue;
		}

		// Sub-step: ineffective guardian attack on a non-combat ending landmark (strictly bounded, 0 settlement RNG).
		if ( 'landmark' === $step['kind'] ) {
			$landmark_def = $catalog['landmarks'][ $step['landmark_id'] ];
			$guardian_def = $landmark_def['guardian_encounter'] ?? null;
			$is_first_lm  = ! isset( $completed_landmarks[ $step['landmark_id'] ] );
			if ( $is_first_lm && is_array( $guardian_def ) && $action === $guardian_def['ineffective_action']['id'] ) {
				if ( $guardian_attempts >= (int) $guardian_def['max_ineffective_attempts'] ) {
					return new WP_Error( 'invalid_landmark_action', 'Guardian attack limit reached.' );
				}
				++$guardian_attempts;
				$resolved_steps[] = array(
					'node_id'     => $step['node_id'],
					'action'      => $action,
					'sub_step'    => true,
					'attempt'     => $guardian_attempts,
					'show_hint'   => $guardian_attempts >= (int) $guardian_def['max_ineffective_attempts'],
					'gold_change' => 0,
					'exp_change'  => 0,
				);
				continue;
			}
		}

		// Elite encounter resolution (Phase 6 Spec §5 & §7.2).
		if ( 'elite' === $step['kind'] ) {
			if ( ! in_array( $action, array( 'fight', 'avoid' ), true ) ) {
				return new WP_Error( 'invalid_elite_action', 'Invalid elite encounter action.' );
			}
			$enemy = $elites[ $step['enemy_id'] ] ?? null;
			if ( null === $enemy ) {
				return new WP_Error( 'missing_outcome', 'Elite enemy definition missing.' );
			}

			// Align gameplayRng with overwritten node: encounter consumed 1 outcome draw + 3 settle draws.
			if ( empty( $step['is_fixed'] ) && 'encounter' === ( $step['base_kind'] ?? '' ) ) {
				$rng();
			}
			$gold_roll  = $rng();
			$exp_roll   = $rng();
			$spell_roll = $rng();
			unset( $spell_roll ); // Fixed grant_spell on first clear; roll is consumed for RNG alignment.

			$effective_level = mpu_dungeon_level_from_exp( $exp )['level'];

			if ( 'avoid' === $action ) {
				$resolved_steps[]  = array(
					'node_id'          => $step['node_id'],
					'action'           => 'avoid',
					'outcome_id'       => 'avoid',
					'enemy_id'         => $enemy['id'],
					'effective_level'  => $effective_level,
					'required_level'   => (int) $enemy['required_level'],
					'first_clear'      => false,
					'gold_change'      => 0,
					'exp_change'       => 0,
					'mimic_bite'       => false,
					'monster_defeated' => false,
					'dropped_spell'    => null,
					'duplicate_spell'  => false,
					'granted_key'      => null,
					'teleported'       => false,
					'rescued'          => false,
				);
				$appraised         = false;
				$guardian_attempts = 0;
				++$index;
				if ( $index >= $plan_count ) {
					$status = 'completed';
				}
				continue;
			}

			// Action === 'fight': evaluate against effective level BEFORE this encounter.
			if ( $effective_level < (int) $enemy['required_level'] ) {
				$rescued               = true;
				$status                = 'rescued';
				$rescued_by_enemy_id   = $enemy['id'];
				$rescued_by_enemy_name = $enemy['name'];
				$resolved_steps[]      = array(
					'node_id'          => $step['node_id'],
					'action'           => 'fight',
					'outcome_id'       => 'rescued',
					'enemy_id'         => $enemy['id'],
					'effective_level'  => $effective_level,
					'required_level'   => (int) $enemy['required_level'],
					'first_clear'      => false,
					'gold_change'      => 0,
					'exp_change'       => 0,
					'mimic_bite'       => false,
					'monster_defeated' => false,
					'dropped_spell'    => null,
					'duplicate_spell'  => false,
					'granted_key'      => null,
					'teleported'       => false,
					'rescued'          => true,
				);
				$appraised             = false;
				$guardian_attempts     = 0;
				++$index;
				continue;
			}

			// Victory!
			$is_first_clear  = ! isset( $defeated_enemies[ $enemy['id'] ] );
			$gold_gain       = mpu_dungeon_roll_range( $enemy['reward']['gold'], $gold_roll );
			$exp_gain        = mpu_dungeon_roll_range( $enemy['reward']['exp'], $exp_roll );
			$dropped_spell   = null;
			$duplicate_spell = false;

			if ( $is_first_clear ) {
				$defeated_enemies[ $enemy['id'] ] = true;
				$first_defeated_ids[]             = $enemy['id'];
				$first_spell_id                   = $enemy['first_clear_spell_id'] ?? null;
				if ( is_string( $first_spell_id ) && '' !== $first_spell_id ) {
					if ( ! isset( $owned_spells[ $first_spell_id ] ) ) {
						$dropped_spell                  = $first_spell_id;
						$owned_spells[ $dropped_spell ] = true;
						$found_spells[]                 = $dropped_spell;
					} else {
						$duplicate_spell = true;
						$gold_gain      += (int) $catalog['duplicate_spell_gold'];
					}
				}
			}
			$defeated_deltas[ $enemy['id'] ] = ( $defeated_deltas[ $enemy['id'] ] ?? 0 ) + 1;

			$gold        = max( 0, $gold + $gold_gain );
			$gold_delta += $gold_gain;
			$exp        += $exp_gain;
			$exp_delta  += $exp_gain;

			$resolved_steps[]  = array(
				'node_id'          => $step['node_id'],
				'action'           => 'fight',
				'outcome_id'       => $is_first_clear ? 'first_victory' : 'victory',
				'enemy_id'         => $enemy['id'],
				'effective_level'  => $effective_level,
				'required_level'   => (int) $enemy['required_level'],
				'first_clear'      => $is_first_clear,
				'gold_change'      => $gold_gain,
				'exp_change'       => $exp_gain,
				'mimic_bite'       => false,
				'monster_defeated' => false,
				'dropped_spell'    => $dropped_spell,
				'duplicate_spell'  => $duplicate_spell,
				'granted_key'      => null,
				'teleported'       => false,
				'rescued'          => false,
			);
			$appraised         = false;
			$guardian_attempts = 0;
			++$index;
			if ( $index >= $plan_count ) {
				$status = 'completed';
			}
			continue;
		}

		// Node-ending resolution.
		$outcome = null;
		if ( 'chest' === $step['kind'] ) {
			$enc = $encounters[ $step['encounter_id'] ];
			if ( 'open' === $action ) {
				foreach ( $enc['chest_outcomes'] as $co ) {
					if ( $co['id'] === $step['chest_outcome_id'] ) {
						$outcome = $co;
						break;
					}
				}
			} elseif ( 'skip' === $action ) {
				$outcome = $enc['skip_outcome'];
			} else {
				return new WP_Error( 'invalid_chest_action', 'Invalid chest action.' );
			}
		} elseif ( 'encounter' === $step['kind'] || 'fixed_event' === $step['kind'] ) {
			$source  = 'encounter' === $step['kind']
				? $encounters[ $step['encounter_id'] ]
				: $catalog['fixed_events'][ $step['event_id'] ];
			$visible = mpu_dungeon_visible_choices( $source['choices'], $owned_spells );
			$picked  = null;
			foreach ( $visible as $ch ) {
				if ( $ch['id'] === $action ) {
					$picked = $ch;
					break;
				}
			}
			if ( null === $picked ) {
				return new WP_Error( 'invalid_choice', 'Choice is not available for this node.' );
			}
			// Choice-based nodes always consume 1 outcome draw before the 3 fixed settlement draws (Spec §3.2).
			$outcome = mpu_dungeon_weighted_pick( $picked['outcomes'], $rng );
		} elseif ( 'landmark' === $step['kind'] ) {
			$landmark = $catalog['landmarks'][ $step['landmark_id'] ];
			$guardian = $landmark['guardian_encounter'] ?? null;
			$is_first = ! isset( $completed_landmarks[ $step['landmark_id'] ] );
			if ( $is_first && is_array( $guardian ) ) {
				if ( $action !== $guardian['peaceful_action']['id'] ) {
					return new WP_Error( 'invalid_landmark_action', 'Invalid landmark action.' );
				}
				$outcome = $landmark['first_clear'];
			} else {
				if ( 'complete' !== $action ) {
					return new WP_Error( 'invalid_landmark_action', 'Invalid landmark action.' );
				}
				$outcome = $is_first ? $landmark['first_clear'] : $landmark['revisit'];
			}
			if ( $is_first ) {
				$completed_landmarks[ $step['landmark_id'] ] = true;
				$new_landmarks[]                             = $step['landmark_id'];
			}
		} elseif ( 'quiz' === $step['kind'] ) {
			if ( null === $quiz_answer || ! in_array( $action, array( 'opt_a', 'opt_b' ), true ) ) {
				return new WP_Error( 'invalid_quiz_action', 'Invalid quiz answer.' );
			}
			$quiz_def = $catalog['quiz_events'][ $step['event_id'] ] ?? null;
			if ( null === $quiz_def ) {
				return new WP_Error( 'missing_outcome', 'Quiz event definition missing.' );
			}
			$outcome = ( $action === $quiz_answer ) ? $quiz_def['correct_outcome'] : $quiz_def['wrong_outcome'];
		} elseif ( 'empty_room' === $step['kind'] ) {
			if ( 'proceed' !== $action ) {
				return new WP_Error( 'invalid_empty_action', 'Invalid empty room action.' );
			}
			$outcome = $catalog['empty_room']['outcome'];
		}

		if ( null === $outcome ) {
			return new WP_Error( 'missing_outcome', 'Could not resolve outcome.' );
		}

		// Always consume EXACTLY 3 gameplayRng values for every node resolution (Spec §3.2).
		$gold_roll  = $rng();
		$exp_roll   = $rng();
		$spell_roll = $rng();

		$gold_gain       = mpu_dungeon_roll_range( $outcome['gold'], $gold_roll );
		$exp_gain        = mpu_dungeon_roll_range( $outcome['exp'], $exp_roll );
		$dropped_spell   = null;
		$duplicate_spell = false;

		if ( ! empty( $outcome['drop_folk_spell'] ) ) {
			$eligible_spells = array();
			$unowned_spells  = array();
			foreach ( $catalog['folk_spells'] as $spell ) {
				$sources = $spell['drop_sources'] ?? array( 'random' );
				if ( ! in_array( 'random', $sources, true ) ) {
					continue;
				}
				if ( $spell['min_floor'] <= $step['floor'] ) {
					$eligible_spells[] = $spell;
					if ( ! isset( $owned_spells[ $spell['id'] ] ) ) {
						$unowned_spells[] = $spell;
					}
				}
			}
			if ( ! empty( $unowned_spells ) ) {
				$picked_spell                   = $unowned_spells[ $spell_roll % count( $unowned_spells ) ];
				$dropped_spell                  = $picked_spell['id'];
				$owned_spells[ $dropped_spell ] = true;
				$found_spells[]                 = $dropped_spell;
			} elseif ( ! empty( $eligible_spells ) ) {
				$duplicate_spell = true;
				$gold_gain      += (int) $catalog['duplicate_spell_gold'];
			}
		}
		if ( isset( $outcome['grant_spell'] ) && '' !== $outcome['grant_spell'] && ! isset( $owned_spells[ $outcome['grant_spell'] ] ) ) {
			$dropped_spell                  = $outcome['grant_spell'];
			$owned_spells[ $dropped_spell ] = true;
			$found_spells[]                 = $dropped_spell;
		}

		$gold        = max( 0, $gold + $gold_gain );
		$gold_delta += $gold_gain;
		$exp        += $exp_gain;
		$exp_delta  += $exp_gain;
		if ( ! empty( $outcome['mimic_bite'] ) ) {
			++$mimic_bites;
		}
		if ( ! empty( $outcome['monster_defeated'] ) ) {
			++$monsters_defeated;
		}
		$granted_key = null;
		if ( isset( $outcome['grant_key'] ) && ! isset( $owned_keys[ $outcome['grant_key'] ] ) ) {
			$granted_key                = $outcome['grant_key'];
			$owned_keys[ $granted_key ] = true;
			$granted_keys[]             = $granted_key;
		}

		$resolved_steps[] = array(
			'node_id'          => $step['node_id'],
			'action'           => $action,
			'outcome_id'       => $outcome['id'],
			'gold_change'      => $gold_gain,
			'exp_change'       => $exp_gain,
			'mimic_bite'       => ! empty( $outcome['mimic_bite'] ),
			'monster_defeated' => ! empty( $outcome['monster_defeated'] ),
			'dropped_spell'    => $dropped_spell,
			'duplicate_spell'  => $duplicate_spell,
			'granted_key'      => $granted_key,
			'teleported'       => ! empty( $outcome['teleport_out'] ),
		);

		$appraised         = false;
		$guardian_attempts = 0;
		++$index;

		if ( ! empty( $outcome['teleport_out'] ) ) {
			$teleported = true;
			$status     = 'teleported';
		} elseif ( $index >= $plan_count ) {
			$status = 'completed';
		}
	}

	$level_info = mpu_dungeon_level_from_exp( $exp );

	return array(
		'region_id'             => $region_id,
		'catalog_hash'          => $catalog['catalog_hash'],
		'guaranteed_node_id'    => $generated['guaranteed_node_id'],
		'reserved_chest_id'     => $generated['reserved_chest_id'],
		'plan'                  => $plan,
		'status'                => $status,
		'floor_reached'         => $floor_reached,
		'gold'                  => $gold,
		'gold_delta'            => $gold_delta,
		'exp'                   => $exp,
		'exp_delta'             => $exp_delta,
		'level'                 => $level_info['level'],
		'exp_into_level'        => $level_info['exp_into_level'],
		'exp_for_next'          => $level_info['exp_for_next'],
		'mimic_bites'           => $mimic_bites,
		'monsters_defeated'     => $monsters_defeated,
		'found_spells'          => $found_spells,
		'owned_spells'          => array_keys( $owned_spells ),
		'granted_keys'          => $granted_keys,
		'checkpoint_keys'       => array_keys( $owned_keys ),
		'completed_landmarks'   => array_keys( $completed_landmarks ),
		'new_landmarks'         => $new_landmarks,
		'defeated_enemies'      => $defeated_deltas,
		'first_defeated_ids'    => $first_defeated_ids,
		'defeated_enemy_ids'    => array_keys( $defeated_enemies ),
		'rescued_by_enemy_id'   => $rescued_by_enemy_id,
		'rescued_by_enemy_name' => $rescued_by_enemy_name,
		'steps'                 => $resolved_steps,
	);
}

/**
 * URL-safe base64 encode helper without padding.
 *
 * @param string $raw Raw bytes.
 * @return string
 */
function mpu_dungeon_base64url_encode( $raw ) {
	// phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- URL-safe payload encoding for HMAC-signed run tokens.
	return rtrim( strtr( base64_encode( (string) $raw ), '+/', '-_' ), '=' );
}

/**
 * URL-safe base64 decode helper.
 *
 * @param string $encoded Encoded token segment.
 * @return string|false Decoded bytes or false on invalid input.
 */
function mpu_dungeon_base64url_decode( $encoded ) {
	if ( ! is_string( $encoded ) || '' === $encoded || 1 !== preg_match( '/^[A-Za-z0-9_-]+$/D', $encoded ) ) {
		return false;
	}
	$remainder = strlen( $encoded ) % 4;
	if ( 1 === $remainder ) {
		return false;
	}
	if ( $remainder > 0 ) {
		$encoded .= str_repeat( '=', 4 - $remainder );
	}
	// phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- URL-safe payload decoding for HMAC-signed run tokens.
	return base64_decode( strtr( $encoded, '-_', '+/' ), true );
}

/**
 * Return a short stable site identifier bound into stateless run tokens.
 *
 * @return string 16-char lowercase hex identifier.
 */
function mpu_dungeon_site_identifier() {
	$url = function_exists( 'home_url' ) ? home_url( '/' ) : ( function_exists( 'site_url' ) ? site_url( '/' ) : 'http://localhost/' );
	return substr( hash( 'sha256', rtrim( strtolower( (string) $url ), '/' ) ), 0, 16 );
}

/**
 * Return the server-only HMAC signing secret for dungeon run tokens.
 *
 * @return string
 */
function mpu_dungeon_token_secret() {
	$salt = function_exists( 'wp_salt' ) ? wp_salt( 'auth' ) : 'mpu-fallback-test-salt';
	return $salt . '|mpu_grimoire_dungeon_v1';
}

/**
 * Sanitize initial state hints against a catalog for embedding in a signed run token.
 *
 * Supports both Phase 4B visitor hints (gold, folk_spells) and Phase 5A official
 * admin snapshots (exp, checkpoint_keys, completed_landmarks).
 *
 * @param array $catalog       Normalized dungeon catalog.
 * @param array $initial_state Candidate initial state.
 * @return array Sanitized initial state safe to embed in a signed run token.
 */
function mpu_dungeon_sanitize_token_initial_state( array $catalog, array $initial_state = array() ) {
	$gold = $catalog['initial_gold'];
	if ( isset( $initial_state['gold'] ) && is_numeric( $initial_state['gold'] ) ) {
		$gold = max( 0, min( 1000000, (int) $initial_state['gold'] ) );
	}
	$exp = 0;
	if ( isset( $initial_state['exp'] ) && is_numeric( $initial_state['exp'] ) ) {
		$exp = max( 0, min( 100000000, (int) $initial_state['exp'] ) );
	}

	$valid_spells = array();
	foreach ( $catalog['folk_spells'] as $spell ) {
		$valid_spells[ $spell['id'] ] = true;
	}
	$owned_spells = array();
	$seen         = array();
	foreach ( (array) ( $initial_state['folk_spells'] ?? array() ) as $spell_id ) {
		if ( is_string( $spell_id ) && isset( $valid_spells[ $spell_id ] ) && ! isset( $seen[ $spell_id ] ) ) {
			$seen[ $spell_id ] = true;
			$owned_spells[]    = $spell_id;
		}
	}

	$valid_keys = array();
	foreach ( $catalog['regions'] as $region ) {
		if ( ! empty( $region['clear_key'] ) ) {
			$valid_keys[ $region['clear_key'] ] = true;
		}
	}
	$owned_keys = array();
	$seen_keys  = array();
	foreach ( (array) ( $initial_state['checkpoint_keys'] ?? array() ) as $key_id ) {
		if ( is_string( $key_id ) && isset( $valid_keys[ $key_id ] ) && ! isset( $seen_keys[ $key_id ] ) ) {
			$seen_keys[ $key_id ] = true;
			$owned_keys[]         = $key_id;
		}
	}

	$valid_landmarks = array();
	foreach ( (array) ( $catalog['landmarks'] ?? array() ) as $lm_id => $_lm ) {
		$valid_landmarks[ $lm_id ] = true;
	}
	$done_landmarks = array();
	$seen_landmarks = array();
	foreach ( (array) ( $initial_state['completed_landmarks'] ?? array() ) as $lm_id ) {
		if ( is_string( $lm_id ) && isset( $valid_landmarks[ $lm_id ] ) && ! isset( $seen_landmarks[ $lm_id ] ) ) {
			$seen_landmarks[ $lm_id ] = true;
			$done_landmarks[]         = $lm_id;
		}
	}

	$valid_elites = array();
	foreach ( (array) ( $catalog['elite_enemies'] ?? array() ) as $enemy ) {
		$valid_elites[ $enemy['id'] ] = true;
	}
	$defeated_ids      = array();
	$seen_defeated_ids = array();
	foreach ( (array) ( $initial_state['defeated_enemies'] ?? array() ) as $eid ) {
		if ( is_string( $eid ) && isset( $valid_elites[ $eid ] ) && ! isset( $seen_defeated_ids[ $eid ] ) ) {
			$seen_defeated_ids[ $eid ] = true;
			$defeated_ids[]            = $eid;
		}
	}

	return array(
		'gold'                => $gold,
		'exp'                 => $exp,
		'folk_spells'         => $owned_spells,
		'checkpoint_keys'     => $owned_keys,
		'completed_landmarks' => $done_landmarks,
		'defeated_enemies'    => $defeated_ids,
	);
}

/**
 * Issue a stateless HMAC-signed run token (Spec §4 & §5.2).
 *
 * @param array  $catalog       Normalized dungeon catalog.
 * @param string $region_id     Target region ID (must be ready).
 * @param int    $seed          Unsigned 32-bit PRNG seed.
 * @param array  $initial_state Sanitized initial state.
 * @param int    $ttl           Token TTL in seconds (default 2 hours).
 * @param int    $now           Optional current UNIX timestamp for deterministic tests.
 * @param array  $extra_claims  Optional server-only official claims ('official', 'user_id', 'reset_generation', 'revision').
 * @return array|WP_Error Token bundle ('run_id', 'run_token', 'seed', 'expires_at', 'payload') or WP_Error.
 */
function mpu_dungeon_issue_run_token( array $catalog, $region_id, $seed, array $initial_state = array(), $ttl = 7200, $now = null, array $extra_claims = array() ) {
	$region = null;
	foreach ( $catalog['regions'] as $candidate ) {
		if ( $candidate['id'] === $region_id && ! empty( $candidate['ready'] ) ) {
			$region = $candidate;
			break;
		}
	}
	if ( null === $region ) {
		return new WP_Error( 'invalid_region', 'Region is not available.' );
	}

	$now_ts = null === $now ? time() : (int) $now;
	$ttl_s  = max( 60, min( 86400, (int) $ttl ) );
	$seed_u = (int) $seed & 0xFFFFFFFF;
	try {
		$run_id = bin2hex( random_bytes( 12 ) );
	} catch ( Exception $e ) {
		$run_id = substr( hash( 'sha256', uniqid( 'mpu_dng_', true ) . wp_rand() ), 0, 24 );
	}

	$payload = array(
		'v'             => 1,
		'run_id'        => $run_id,
		'site'          => mpu_dungeon_site_identifier(),
		'personality'   => $catalog['personality'],
		'region_id'     => $region_id,
		'catalog_hash'  => $catalog['catalog_hash'],
		'seed'          => $seed_u,
		'initial_state' => mpu_dungeon_sanitize_token_initial_state( $catalog, $initial_state ),
		'issued_at'     => $now_ts,
		'expires_at'    => $now_ts + $ttl_s,
	);
	if ( ! empty( $extra_claims['official'] ) ) {
		$payload['official']         = true;
		$payload['user_id']          = max( 0, (int) ( $extra_claims['user_id'] ?? 0 ) );
		$payload['reset_generation'] = max( 0, (int) ( $extra_claims['reset_generation'] ?? 0 ) );
		$payload['revision']         = max( 0, (int) ( $extra_claims['revision'] ?? 0 ) );
	}
	if ( isset( $extra_claims['quiz_answer'] ) && in_array( $extra_claims['quiz_answer'], array( 'opt_a', 'opt_b' ), true ) ) {
		$payload['quiz_answer'] = $extra_claims['quiz_answer'];
	}

	$encoded_payload = mpu_dungeon_base64url_encode( wp_json_encode( $payload, JSON_UNESCAPED_UNICODE ) );
	$signature       = mpu_dungeon_base64url_encode( hash_hmac( 'sha256', $encoded_payload, mpu_dungeon_token_secret(), true ) );

	return array(
		'run_id'     => $run_id,
		'run_token'  => $encoded_payload . '.' . $signature,
		'seed'       => $seed_u,
		'expires_at' => $payload['expires_at'],
		'payload'    => $payload,
	);
}

/**
 * Verify a stateless HMAC run token and return its decoded payload.
 *
 * @param mixed $token Raw token string.
 * @param array $args  Optional checks: 'now' (int), 'personality' (string), 'catalog_hash' (string).
 * @return array|WP_Error Decoded payload on success, or WP_Error on failure.
 */
function mpu_dungeon_verify_run_token( $token, array $args = array() ) {
	if ( ! is_string( $token ) || '' === $token || strlen( $token ) > 4096 ) {
		return new WP_Error( 'invalid_run_token', 'Malformed run token.' );
	}
	$parts = explode( '.', $token );
	if ( 2 !== count( $parts ) ) {
		return new WP_Error( 'invalid_run_token', 'Malformed run token.' );
	}
	list( $encoded_payload, $encoded_sig ) = $parts;
	$expected_sig                          = mpu_dungeon_base64url_encode( hash_hmac( 'sha256', $encoded_payload, mpu_dungeon_token_secret(), true ) );
	if ( ! hash_equals( $expected_sig, $encoded_sig ) ) {
		return new WP_Error( 'invalid_run_token', 'Invalid run token signature.' );
	}

	$raw_json = mpu_dungeon_base64url_decode( $encoded_payload );
	if ( false === $raw_json ) {
		return new WP_Error( 'invalid_run_token', 'Unable to decode run token.' );
	}
	$payload = json_decode( $raw_json, true );
	if ( ! is_array( $payload ) || 1 !== ( $payload['v'] ?? null ) ) {
		return new WP_Error( 'invalid_run_token', 'Unsupported run token payload.' );
	}
	if ( ! is_string( $payload['run_id'] ?? null ) || 1 !== preg_match( '/^[0-9a-f]{16,64}$/D', $payload['run_id'] ) ) {
		return new WP_Error( 'invalid_run_token', 'Invalid run_id in token.' );
	}
	if ( ! is_string( $payload['site'] ?? null ) || ! hash_equals( mpu_dungeon_site_identifier(), $payload['site'] ) ) {
		return new WP_Error( 'invalid_run_token', 'Run token site mismatch.' );
	}
	if ( ! is_string( $payload['personality'] ?? null ) || '' === $payload['personality'] || ! mpu_dungeon_valid_id( $payload['region_id'] ?? null ) ) {
		return new WP_Error( 'invalid_run_token', 'Invalid personality or region in token.' );
	}
	if ( ! is_string( $payload['catalog_hash'] ?? null ) || 1 !== preg_match( '/^[0-9a-f]{16}$/D', $payload['catalog_hash'] ) ) {
		return new WP_Error( 'invalid_run_token', 'Invalid catalog hash in token.' );
	}
	if ( ! is_int( $payload['seed'] ?? null ) || $payload['seed'] < 0 || $payload['seed'] > 0xFFFFFFFF ) {
		return new WP_Error( 'invalid_run_token', 'Invalid seed in token.' );
	}
	if ( ! is_int( $payload['issued_at'] ?? null ) || ! is_int( $payload['expires_at'] ?? null ) ) {
		return new WP_Error( 'invalid_run_token', 'Invalid timestamps in token.' );
	}

	$now = isset( $args['now'] ) ? (int) $args['now'] : time();
	if ( $payload['expires_at'] <= $now ) {
		return new WP_Error( 'expired_run_token', 'Run token has expired.' );
	}
	if ( $payload['issued_at'] > $now + 60 ) {
		return new WP_Error( 'invalid_run_token', 'Run token issued in the future.' );
	}
	if ( isset( $args['personality'] ) && $payload['personality'] !== $args['personality'] ) {
		return new WP_Error( 'invalid_run_token', 'Run token personality mismatch.' );
	}
	if ( isset( $args['catalog_hash'] ) && ! hash_equals( (string) $args['catalog_hash'], $payload['catalog_hash'] ) ) {
		return new WP_Error( 'catalog_mismatch', 'Dungeon catalog has changed since run start.' );
	}

	return $payload;
}

/**
 * Check whether a ready region contains any quiz_event node.
 *
 * @param array  $catalog   Normalized dungeon catalog.
 * @param string $region_id Target region ID.
 * @return bool
 */
function mpu_dungeon_region_has_quiz_event( array $catalog, string $region_id ): bool {
	foreach ( (array) ( $catalog['regions'] ?? array() ) as $region ) {
		if ( ( $region['id'] ?? '' ) !== $region_id || empty( $region['ready'] ) ) {
			continue;
		}
		foreach ( (array) ( $region['path'] ?? array() ) as $node ) {
			if ( ! empty( $node['quiz_event'] ) ) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Extract the site-local year and month of a WordPress post.
 *
 * Prefers WordPress's stored site-local `post_date` so cross-month / cross-year boundary posts
 * match what the site displays (e.g. Asia/Taipei 2025-01-01 01:00 -> year 2025, month 1, even
 * though post_date_gmt is 2024-12-31 17:00). Falls back to converting `post_date_gmt` into
 * `wp_timezone()` when `post_date` is unavailable.
 *
 * @param object|null $post WordPress post object.
 * @return array{year:int,month:int}|null
 */
function mpu_dungeon_extract_post_local_year_month( $post ): ?array {
	if ( ! is_object( $post ) ) {
		return null;
	}
	if ( ! empty( $post->post_date ) && is_string( $post->post_date ) ) {
		if ( 1 === preg_match( '/^(\d{4})-(\d{2})-\d{2}\b/', trim( $post->post_date ), $matches ) ) {
			$year  = (int) $matches[1];
			$month = (int) $matches[2];
			if ( $year > 0 && $month >= 1 && $month <= 12 ) {
				return array(
					'year'  => $year,
					'month' => $month,
				);
			}
		}
	}
	if ( ! empty( $post->post_date_gmt ) && is_string( $post->post_date_gmt ) && '0000-00-00 00:00:00' !== trim( $post->post_date_gmt ) ) {
		try {
			$dt = new DateTimeImmutable( trim( $post->post_date_gmt ), new DateTimeZone( 'UTC' ) );
			if ( function_exists( 'wp_timezone' ) ) {
				$dt = $dt->setTimezone( wp_timezone() );
			}
			return array(
				'year'  => (int) $dt->format( 'Y' ),
				'month' => (int) $dt->format( 'n' ),
			);
		} catch ( Exception $e ) {
			return null;
		}
	}
	return null;
}

/**
 * Collect strictly public, non-password post facts for the Library Keeper quiz (Spec §1.5).
 *
 * Reads ONLY published posts with no password (`post_status = publish`, `has_password = false`).
 * Never reads drafts, private posts, trashed posts, or password-protected posts.
 *
 * @return array{oldest_year:int|null,latest_month:int|null,public_post_count:int}
 */
function mpu_dungeon_collect_public_quiz_facts(): array {
	$facts = array(
		'oldest_year'       => null,
		'latest_month'      => null,
		'public_post_count' => 0,
	);

	if ( function_exists( 'get_posts' ) ) {
		$oldest = get_posts(
			array(
				'post_type'    => 'post',
				'post_status'  => 'publish',
				'has_password' => false,
				'numberposts'  => 1,
				'orderby'      => 'date',
				'order'        => 'ASC',
			)
		);
		if ( ! empty( $oldest ) ) {
			$oldest_ym = mpu_dungeon_extract_post_local_year_month( $oldest[0] );
			if ( null !== $oldest_ym ) {
				$facts['oldest_year'] = $oldest_ym['year'];
			}
		}

		$latest = get_posts(
			array(
				'post_type'    => 'post',
				'post_status'  => 'publish',
				'has_password' => false,
				'numberposts'  => 1,
				'orderby'      => 'date',
				'order'        => 'DESC',
			)
		);
		if ( ! empty( $latest ) ) {
			$latest_ym = mpu_dungeon_extract_post_local_year_month( $latest[0] );
			if ( null !== $latest_ym ) {
				$facts['latest_month'] = $latest_ym['month'];
			}
		}
	}

	if ( class_exists( 'WP_Query' ) ) {
		$count_query                = new WP_Query(
			array(
				'post_type'              => 'post',
				'post_status'            => 'publish',
				'has_password'           => false,
				'posts_per_page'         => 1,
				'fields'                 => 'ids',
				'no_found_rows'          => false,
				'update_post_meta_cache' => false,
				'update_post_term_cache' => false,
			)
		);
		$facts['public_post_count'] = max( 0, (int) $count_query->found_posts );
	} elseif ( function_exists( 'wp_count_posts' ) ) {
		$counts                     = wp_count_posts( 'post' );
		$facts['public_post_count'] = max( 0, (int) ( $counts->publish ?? 0 ) );
	}

	if ( function_exists( 'apply_filters' ) ) {
		$filtered = apply_filters( 'mpu_grimoire_dungeon_public_quiz_facts', $facts );
		if ( is_array( $filtered ) ) {
			return array(
				'oldest_year'       => isset( $filtered['oldest_year'] ) && is_int( $filtered['oldest_year'] ) ? $filtered['oldest_year'] : null,
				'latest_month'      => isset( $filtered['latest_month'] ) && is_int( $filtered['latest_month'] ) ? $filtered['latest_month'] : null,
				'public_post_count' => max( 0, (int) ( $filtered['public_post_count'] ?? 0 ) ),
			);
		}
	}

	return $facts;
}

/**
 * Generate a deterministic 2-choice Library Keeper site quiz from public posts (Spec §1.5).
 *
 * Returns null when site post data is insufficient or options collide, signaling both client
 * and server to fall back cleanly to a normal encounter draw.
 *
 * @param int        $seed  Unsigned 32-bit run seed.
 * @param array|null $facts Optional precomputed facts for deterministic tests.
 * @param int|null   $now   Optional current UNIX timestamp for current-year clamping.
 * @return array{id:string,question:string,choices:array,correct_choice:string}|null
 */
function mpu_dungeon_generate_site_quiz( int $seed, ?array $facts = null, ?int $now = null ): ?array {
	$source       = null === $facts ? mpu_dungeon_collect_public_quiz_facts() : $facts;
	$now_ts       = null === $now ? time() : $now;
	$current_year = function_exists( 'wp_date' ) ? (int) wp_date( 'Y', $now_ts ) : (int) gmdate( 'Y', $now_ts );
	$quiz_rng     = mpu_dungeon_create_rng( ( $seed ^ 0x5A3C9E17 ) & 0xFFFFFFFF );
	$candidates   = array();

	$oldest_year = $source['oldest_year'] ?? null;
	if ( is_int( $oldest_year ) && $oldest_year >= 1995 && $oldest_year <= $current_year ) {
		$offset     = ( 0 === ( $quiz_rng() % 2 ) ) ? -2 : 2;
		$distractor = $oldest_year + $offset;
		if ( $distractor > $current_year || $distractor < 1995 ) {
			$distractor = $oldest_year - $offset;
		}
		if ( $distractor === $oldest_year || $distractor > $current_year || $distractor < 1995 ) {
			$distractor = ( $oldest_year > 1995 ) ? $oldest_year - 1 : $oldest_year + 1;
		}
		if ( $distractor !== $oldest_year ) {
			$candidates[] = array(
				'id'         => 'oldest_year',
				'question'   => '「この書庫で一番古い記録が残されたのは何年？」',
				'correct'    => $oldest_year . '年',
				'distractor' => $distractor . '年',
			);
		}
	}

	$latest_month = $source['latest_month'] ?? null;
	if ( is_int( $latest_month ) && $latest_month >= 1 && $latest_month <= 12 ) {
		$shift      = 2 + ( $quiz_rng() % 5 );
		$distractor = ( ( $latest_month - 1 + $shift ) % 12 ) + 1;
		if ( $distractor !== $latest_month ) {
			$candidates[] = array(
				'id'         => 'latest_month',
				'question'   => '「この書庫に一番新しく綴られた記録は何月のもの？」',
				'correct'    => $latest_month . '月',
				'distractor' => $distractor . '月',
			);
		}
	}

	$post_count = (int) ( $source['public_post_count'] ?? 0 );
	if ( $post_count >= 3 ) {
		$delta      = max( 2, (int) round( $post_count * 0.25 ) );
		$distractor = ( 0 === ( $quiz_rng() % 2 ) && $post_count > $delta )
			? $post_count - $delta
			: $post_count + $delta;
		if ( $distractor !== $post_count && $distractor > 0 ) {
			$candidates[] = array(
				'id'         => 'public_post_count',
				'question'   => '「この書庫に収められている公開記録は全部でいくつ？」',
				'correct'    => $post_count . '篇',
				'distractor' => $distractor . '篇',
			);
		}
	}

	if ( empty( $candidates ) ) {
		return null;
	}

	$picked = $candidates[ $quiz_rng() % count( $candidates ) ];
	if ( '' === $picked['correct'] || '' === $picked['distractor'] || $picked['correct'] === $picked['distractor'] ) {
		return null;
	}

	$correct_first = ( 0 === ( $quiz_rng() % 2 ) );
	$choices       = $correct_first
		? array(
			array(
				'id'    => 'opt_a',
				'label' => $picked['correct'],
			),
			array(
				'id'    => 'opt_b',
				'label' => $picked['distractor'],
			),
		)
		: array(
			array(
				'id'    => 'opt_a',
				'label' => $picked['distractor'],
			),
			array(
				'id'    => 'opt_b',
				'label' => $picked['correct'],
			),
		);

	return array(
		'id'             => $picked['id'],
		'question'       => $picked['question'],
		'choices'        => $choices,
		'correct_choice' => $correct_first ? 'opt_a' : 'opt_b',
	);
}

/**
 * Deterministically replay steps_log[0..step_index] and return server-authoritative facts
 * for Phase 4B LLM narration, using the private catalog (with prompt_hint).
 *
 * @param array  $private_catalog Normalized catalog loaded with $include_private = true.
 * @param string $region_id       Region ID from verified run_token.
 * @param int    $seed            Seed from verified run_token.
 * @param array  $initial_state   Initial state from verified run_token.
 * @param array  $steps_log       Client-submitted steps_log[0..step_index].
 * @param int    $step_index      0-based index of the resolved step to narrate.
 * @param string $effective_lang  Effective catalog language key.
 * @param array  $run_context     Optional run-bound context (e.g. 'quiz_answer').
 * @return array|WP_Error Verified step narration context, or WP_Error on invalid replay.
 */
function mpu_dungeon_resolve_step_for_narration( array $private_catalog, $region_id, $seed, array $initial_state, array $steps_log, $step_index, $effective_lang = 'ja', array $run_context = array() ) {
	if ( ! is_int( $step_index ) || $step_index < 0 || array_values( $steps_log ) !== $steps_log ) {
		return new WP_Error( 'invalid_step', 'Invalid step index or steps_log.' );
	}
	if ( count( $steps_log ) !== $step_index + 1 ) {
		return new WP_Error( 'invalid_step', 'steps_log length must equal step_index + 1.' );
	}

	$region = null;
	foreach ( $private_catalog['regions'] as $candidate ) {
		if ( $candidate['id'] === $region_id && ! empty( $candidate['ready'] ) ) {
			$region = $candidate;
			break;
		}
	}
	if ( null === $region ) {
		return new WP_Error( 'invalid_region', 'Region is not available.' );
	}
	if ( count( $steps_log ) > count( $region['path'] ) * 2 + 4 ) {
		return new WP_Error( 'invalid_step', 'Too many steps in steps_log.' );
	}

	$ledger = mpu_dungeon_replay_run( $private_catalog, $region_id, $seed, $initial_state, $steps_log, $run_context );
	if ( is_wp_error( $ledger ) ) {
		return $ledger;
	}
	if ( ! isset( $ledger['steps'][ $step_index ] ) ) {
		return new WP_Error( 'invalid_step', 'Target step was not resolved.' );
	}

	$record = $ledger['steps'][ $step_index ];
	if ( 'appraise' === $record['action'] || ! empty( $record['sub_step'] ) ) {
		return new WP_Error( 'non_narratable_step', 'Sub-steps do not use LLM narration.' );
	}

	$plan_step = null;
	foreach ( $ledger['plan'] as $candidate_step ) {
		if ( $candidate_step['node_id'] === $record['node_id'] ) {
			$plan_step = $candidate_step;
			break;
		}
	}
	if ( null === $plan_step ) {
		return new WP_Error( 'invalid_step', 'Unable to locate replayed node.' );
	}

	$encounters = array();
	foreach ( $private_catalog['encounters'] as $enc ) {
		$encounters[ $enc['id'] ] = $enc;
	}

	$outcome      = null;
	$encounter_id = 'empty_room';
	$elite_meta   = null;
	if ( 'chest' === $plan_step['kind'] ) {
		$encounter_id = $plan_step['encounter_id'];
		$enc          = $encounters[ $encounter_id ] ?? null;
		if ( null !== $enc ) {
			if ( 'skip' === $record['action'] ) {
				$outcome = $enc['skip_outcome'];
			} else {
				foreach ( $enc['chest_outcomes'] as $co ) {
					if ( $co['id'] === $record['outcome_id'] ) {
						$outcome = $co;
						break;
					}
				}
			}
		}
	} elseif ( 'encounter' === $plan_step['kind'] || 'fixed_event' === $plan_step['kind'] ) {
		$encounter_id = 'encounter' === $plan_step['kind'] ? $plan_step['encounter_id'] : $plan_step['event_id'];
		$source       = 'encounter' === $plan_step['kind']
			? ( $encounters[ $encounter_id ] ?? null )
			: ( $private_catalog['fixed_events'][ $encounter_id ] ?? null );
		if ( null !== $source ) {
			foreach ( $source['choices'] as $choice ) {
				if ( $choice['id'] === $record['action'] ) {
					foreach ( $choice['outcomes'] as $candidate_outcome ) {
						if ( $candidate_outcome['id'] === $record['outcome_id'] ) {
							$outcome = $candidate_outcome;
							break 2;
						}
					}
				}
			}
		}
	} elseif ( 'landmark' === $plan_step['kind'] ) {
		$encounter_id = $plan_step['landmark_id'];
		$landmark     = $private_catalog['landmarks'][ $encounter_id ] ?? null;
		if ( null !== $landmark ) {
			$outcome = $landmark['first_clear']['id'] === $record['outcome_id'] ? $landmark['first_clear'] : $landmark['revisit'];
		}
	} elseif ( 'quiz' === $plan_step['kind'] ) {
		$encounter_id = $plan_step['event_id'];
		$quiz_def     = $private_catalog['quiz_events'][ $encounter_id ] ?? null;
		if ( null !== $quiz_def ) {
			$outcome = $quiz_def['correct_outcome']['id'] === $record['outcome_id']
				? $quiz_def['correct_outcome']
				: $quiz_def['wrong_outcome'];
		}
	} elseif ( 'empty_room' === $plan_step['kind'] ) {
		$encounter_id = 'empty_room';
		$outcome      = $private_catalog['empty_room']['outcome'];
	} elseif ( 'elite' === $plan_step['kind'] ) {
		$encounter_id = $plan_step['enemy_id'];
		$elites_map   = mpu_dungeon_index_elites( $private_catalog );
		$enemy_def    = $elites_map[ $encounter_id ] ?? null;
		if ( null === $enemy_def ) {
			return new WP_Error( 'missing_outcome', 'Could not resolve elite definition.' );
		}
		// Phase 6C (Spec §8 & §11): victory and rescued use LLM narration with server-side lore/guardrails;
		// avoid stays fixed-only (empty prompt_hint) so /narrate returns fixed_only BEFORE quota/lease.
		$elite_outcome_id = (string) $record['outcome_id'];
		$is_narratable    = in_array( $elite_outcome_id, array( 'first_victory', 'victory', 'rescued' ), true );
		$elite_hint       = $is_narratable ? trim( (string) ( $enemy_def['prompt_hint'] ?? '' ) ) : '';
		$elite_meta       = array(
			'name'        => $enemy_def['name'],
			'kind'        => $enemy_def['kind'],
			'lore'        => (string) ( $enemy_def['lore'] ?? '' ),
			'first_clear' => ! empty( $record['first_clear'] ),
		);
		$outcome          = array(
			'id'          => $elite_outcome_id,
			'prompt_hint' => $elite_hint,
			'narration'   => array( 'ja' => $enemy_def['name'] ),
		);
	}

	if ( null === $outcome ) {
		return new WP_Error( 'missing_outcome', 'Could not resolve outcome definition.' );
	}

	$dropped_spell_name = null;
	if ( ! empty( $record['dropped_spell'] ) ) {
		foreach ( $private_catalog['folk_spells'] as $spell ) {
			if ( $spell['id'] === $record['dropped_spell'] ) {
				$dropped_spell_name = $spell['name'];
				break;
			}
		}
	}

	$narration_map = $outcome['narration'] ?? array();
	$narration     = $narration_map[ $effective_lang ] ?? ( $narration_map['ja'] ?? '' );

	$step_ctx = array(
		'node_id'          => $plan_step['node_id'],
		'floor'            => $plan_step['floor'],
		'node_name'        => $plan_step['name'],
		'region_id'        => $region['id'],
		'region_name'      => $region['name'],
		'max_nodes'        => count( $ledger['plan'] ),
		'step_kind'        => $plan_step['kind'],
		'encounter_id'     => $encounter_id,
		'action'           => $record['action'],
		'outcome_id'       => $record['outcome_id'],
		'prompt_hint'      => $outcome['prompt_hint'] ?? '',
		'narration'        => $narration,
		'gold_change'      => $record['gold_change'],
		'exp_change'       => $record['exp_change'],
		'mimic_bite'       => ! empty( $record['mimic_bite'] ),
		'monster_defeated' => ! empty( $record['monster_defeated'] ),
		'dropped_spell'    => $dropped_spell_name,
		'duplicate_spell'  => ! empty( $record['duplicate_spell'] ),
		'teleported'       => ! empty( $record['teleported'] ),
		'rescued'          => ! empty( $record['rescued'] ),
	);
	if ( is_array( $elite_meta ) ) {
		$step_ctx['elite_name']        = $elite_meta['name'];
		$step_ctx['elite_kind']        = $elite_meta['kind'];
		$step_ctx['elite_lore']        = $elite_meta['lore'];
		$step_ctx['elite_first_clear'] = $elite_meta['first_clear'];
	}
	return $step_ctx;
}

/**
 * Load and validate a personality's titles.json catalog (Spec §3.3 & §5.3).
 *
 * @param string $personality_id Resolved personality ID.
 * @return array|null Validated titles catalog, or null when unavailable or invalid.
 */
function mpu_load_personality_titles( $personality_id ) {
	if ( ! is_string( $personality_id ) || '' === $personality_id || mpu_sanitize_personality_id( $personality_id ) !== $personality_id ) {
		return null;
	}
	$root = realpath( mpu_get_personalities_dir() );
	$path = realpath( mpu_get_personalities_dir() . '/' . $personality_id . '/titles.json' );
	if ( false === $root || false === $path || ! mpu_is_path_within_allowed_dir( $path, $root ) ) {
		return null;
	}
	return mpu_normalize_personality_titles( mpu_load_json_file( $path ), $personality_id );
}

/**
 * Validate and normalize decoded titles.json data.
 *
 * @param mixed  $data           Decoded JSON array.
 * @param string $personality_id Owning personality ID.
 * @return array|null Normalized titles catalog, or null on invalid structure.
 */
function mpu_normalize_personality_titles( $data, $personality_id ) {
	if ( ! is_array( $data ) || 1 !== ( $data['format_version'] ?? null ) ) {
		return null;
	}
	if ( ! isset( $data['titles'] ) || ! is_array( $data['titles'] ) || array_values( $data['titles'] ) !== $data['titles'] ) {
		return null;
	}

	$valid_types = array(
		'completed_runs',
		'folk_spells',
		'checkpoint_key',
		'completed_landmark',
		'mimic_bites',
		'monsters_defeated',
		'gold',
		'level',
		'max_floor',
		'published_posts',
		'approved_comments',
		'site_age_years',
		'enemy_defeated',
		'all_elites_defeated',
	);
	$titles      = array();
	$seen        = array();

	foreach ( $data['titles'] as $raw_title ) {
		if ( ! is_array( $raw_title ) || ! mpu_dungeon_valid_id( $raw_title['id'] ?? null ) || isset( $seen[ $raw_title['id'] ] ) ) {
			return null;
		}
		$name        = is_string( $raw_title['name'] ?? null ) ? trim( $raw_title['name'] ) : '';
		$category    = $raw_title['category'] ?? '';
		$description = is_string( $raw_title['description'] ?? null ) ? trim( $raw_title['description'] ) : '';
		$hint        = is_string( $raw_title['hint'] ?? null ) ? trim( $raw_title['hint'] ) : '';
		$award_line  = '';
		if ( array_key_exists( 'award_line', $raw_title ) && null !== $raw_title['award_line'] ) {
			if ( ! is_string( $raw_title['award_line'] ) ) {
				return null;
			}
			$award_line = trim( $raw_title['award_line'] );
			if ( false !== strpbrk( $award_line, '<>' ) || mb_strlen( $award_line, 'UTF-8' ) > 240 ) {
				return null;
			}
		}
		if ( '' === $name || false !== strpbrk( $name, '<>' ) || ! in_array( $category, array( 'dungeon', 'site' ), true ) ) {
			return null;
		}
		if ( false !== strpbrk( $description, '<>' ) || false !== strpbrk( $hint, '<>' ) ) {
			return null;
		}

		$raw_cond = $raw_title['condition'] ?? null;
		if ( ! is_array( $raw_cond ) || ! in_array( $raw_cond['type'] ?? null, $valid_types, true ) ) {
			return null;
		}
		$cond = array( 'type' => $raw_cond['type'] );
		if ( 'checkpoint_key' === $cond['type'] || 'enemy_defeated' === $cond['type'] ) {
			if ( ! mpu_dungeon_valid_id( $raw_cond['key'] ?? null ) ) {
				return null;
			}
			$cond['key'] = $raw_cond['key'];
		} elseif ( 'completed_landmark' === $cond['type'] ) {
			if ( ! mpu_dungeon_valid_id( $raw_cond['landmark'] ?? null ) ) {
				return null;
			}
			$cond['landmark'] = $raw_cond['landmark'];
		} elseif ( 'all_elites_defeated' === $cond['type'] ) {
			// Requires every elite enemy declared in the personality's dungeon catalog.
			$cond['type'] = 'all_elites_defeated';
		} else {
			if ( ! isset( $raw_cond['min'] ) || ! is_int( $raw_cond['min'] ) || $raw_cond['min'] < 1 ) {
				return null;
			}
			$cond['min'] = $raw_cond['min'];
		}

		$seen[ $raw_title['id'] ] = true;
		$titles[]                 = array(
			'id'          => $raw_title['id'],
			'name'        => sanitize_text_field( $name ),
			'category'    => $category,
			'condition'   => $cond,
			'description' => sanitize_text_field( $description ),
			'hint'        => sanitize_text_field( $hint ),
			'award_line'  => '' !== $award_line ? sanitize_text_field( $award_line ) : '',
		);
	}

	$comments = array();
	if ( isset( $data['comments'] ) && is_array( $data['comments'] ) ) {
		foreach ( $data['comments'] as $ckey => $cval ) {
			if ( mpu_dungeon_valid_id( $ckey ) && is_string( $cval ) ) {
				$trimmed_comment = trim( $cval );
				if ( '' !== $trimmed_comment && false === strpbrk( $trimmed_comment, '<>' ) && mb_strlen( $trimmed_comment, 'UTF-8' ) <= 240 ) {
					$comments[ $ckey ] = sanitize_text_field( $trimmed_comment );
				}
			}
		}
	}

	return array(
		'format_version' => 1,
		'personality'    => $personality_id,
		'titles'         => $titles,
		'comments'       => $comments,
	);
}
