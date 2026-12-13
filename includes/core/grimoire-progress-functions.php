<?php
/**
 * Secret Grimoire official admin progress, server-replayed settlement, and titles engine (Phase 5A).
 *
 * Visitor exploration remains pure client localStorage; logged-in administrators (manage_options)
 * persist verified progress in user_meta (mpu_grimoire_progress / mpu_grimoire_titles) protected by
 * MPU_Atomic_Lock, single active run locking, revision checking, and token-TTL deduplication.
 *
 * @package MP_Ukagaka
 * @subpackage Core
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'MPU_GRIMOIRE_PROGRESS_META_KEY', 'mpu_grimoire_progress' );
define( 'MPU_GRIMOIRE_TITLES_META_KEY', 'mpu_grimoire_titles' );

/**
 * Return the default per-personality official progress structure.
 *
 * @param array|null $catalog Optional normalized dungeon catalog for initial_gold.
 * @return array
 */
function mpu_grimoire_default_progress( ?array $catalog = null ): array {
	$initial_gold = is_array( $catalog ) && isset( $catalog['initial_gold'] ) ? (int) $catalog['initial_gold'] : 50;
	return array(
		'revision'            => 0,
		'reset_generation'    => 0,
		'active_run_id'       => '',
		'gold'                => max( 0, $initial_gold ),
		'exp'                 => 0,
		'total_runs'          => 0,
		'completed_runs'      => 0,
		'max_floor'           => 1,
		'mimic_bites'         => 0,
		'monsters_defeated'   => 0,
		'folk_spells'         => array(),
		'checkpoint_keys'     => array(),
		'completed_landmarks' => array(),
		'defeated_enemies'    => array(),
		'recent_runs'         => array(),
		'settled_runs'        => array(),
	);
}

/**
 * Sanitize a per-personality official progress record against the current catalog.
 *
 * @param mixed      $raw     Raw progress array from user_meta.
 * @param array|null $catalog Optional normalized dungeon catalog.
 * @return array
 */
function mpu_grimoire_sanitize_progress( $raw, ?array $catalog = null ): array {
	$base = mpu_grimoire_default_progress( $catalog );
	if ( ! is_array( $raw ) ) {
		return $base;
	}

	$valid_spells    = null;
	$valid_keys      = null;
	$valid_landmarks = null;
	$valid_elites    = null;
	if ( is_array( $catalog ) ) {
		$valid_spells = array();
		foreach ( (array) ( $catalog['folk_spells'] ?? array() ) as $spell ) {
			$valid_spells[ $spell['id'] ] = true;
		}
		$valid_keys = array();
		foreach ( (array) ( $catalog['regions'] ?? array() ) as $region ) {
			if ( ! empty( $region['clear_key'] ) ) {
				$valid_keys[ $region['clear_key'] ] = true;
			}
		}
		$valid_landmarks = array();
		foreach ( (array) ( $catalog['landmarks'] ?? array() ) as $lm_id => $_lm ) {
			$valid_landmarks[ $lm_id ] = true;
		}
		$valid_elites = array();
		foreach ( (array) ( $catalog['elite_enemies'] ?? array() ) as $enemy ) {
			$valid_elites[ $enemy['id'] ] = true;
		}
	}

	$unique_ids = static function ( $items, ?array $allow ) {
		if ( ! is_array( $items ) ) {
			return array();
		}
		$seen = array();
		$out  = array();
		foreach ( $items as $item ) {
			if ( ! is_string( $item ) || '' === $item || isset( $seen[ $item ] ) ) {
				continue;
			}
			if ( null !== $allow && ! isset( $allow[ $item ] ) ) {
				continue;
			}
			$seen[ $item ] = true;
			$out[]         = $item;
		}
		return $out;
	};

	$settled = array();
	if ( isset( $raw['settled_runs'] ) && is_array( $raw['settled_runs'] ) ) {
		foreach ( $raw['settled_runs'] as $rid => $entry ) {
			if ( is_string( $rid ) && '' !== $rid && is_array( $entry ) && isset( $entry['expires_at'], $entry['receipt'] ) && is_array( $entry['receipt'] ) ) {
				$settled[ $rid ] = array(
					'expires_at' => (int) $entry['expires_at'],
					'receipt'    => $entry['receipt'],
				);
			}
		}
	}

	$recent = array();
	if ( isset( $raw['recent_runs'] ) && is_array( $raw['recent_runs'] ) ) {
		$recent = array_slice( array_values( array_filter( $raw['recent_runs'], 'is_array' ) ), -10 );
	}

	$defeated_enemies = array();
	if ( isset( $raw['defeated_enemies'] ) && is_array( $raw['defeated_enemies'] ) ) {
		foreach ( $raw['defeated_enemies'] as $eid => $meta ) {
			if ( ! is_string( $eid ) || '' === $eid || ! is_array( $meta ) ) {
				continue;
			}
			if ( null !== $valid_elites && ! isset( $valid_elites[ $eid ] ) ) {
				continue;
			}
			$cnt = max( 0, (int) ( $meta['count'] ?? 0 ) );
			if ( $cnt < 1 ) {
				continue;
			}
			$defeated_enemies[ $eid ] = array(
				'count'             => $cnt,
				'first_defeated_at' => max( 0, (int) ( $meta['first_defeated_at'] ?? 0 ) ),
			);
		}
	}

	return array(
		'revision'            => max( 0, (int) ( $raw['revision'] ?? 0 ) ),
		'reset_generation'    => max( 0, (int) ( $raw['reset_generation'] ?? 0 ) ),
		'active_run_id'       => is_string( $raw['active_run_id'] ?? null ) ? $raw['active_run_id'] : '',
		'gold'                => isset( $raw['gold'] ) ? max( 0, (int) $raw['gold'] ) : $base['gold'],
		'exp'                 => max( 0, (int) ( $raw['exp'] ?? 0 ) ),
		'total_runs'          => max( 0, (int) ( $raw['total_runs'] ?? 0 ) ),
		'completed_runs'      => max( 0, (int) ( $raw['completed_runs'] ?? 0 ) ),
		'max_floor'           => max( 1, (int) ( $raw['max_floor'] ?? 1 ) ),
		'mimic_bites'         => max( 0, (int) ( $raw['mimic_bites'] ?? 0 ) ),
		'monsters_defeated'   => max( 0, (int) ( $raw['monsters_defeated'] ?? 0 ) ),
		'folk_spells'         => $unique_ids( $raw['folk_spells'] ?? array(), $valid_spells ),
		'checkpoint_keys'     => $unique_ids( $raw['checkpoint_keys'] ?? array(), $valid_keys ),
		'completed_landmarks' => $unique_ids( $raw['completed_landmarks'] ?? array(), $valid_landmarks ),
		'defeated_enemies'    => $defeated_enemies,
		'recent_runs'         => $recent,
		'settled_runs'        => $settled,
	);
}

/**
 * Read a user's official progress for a specific personality from user_meta.
 *
 * @param int        $user_id        WordPress user ID.
 * @param string     $personality_id Personality ID.
 * @param array|null $catalog        Optional normalized dungeon catalog.
 * @return array
 */
function mpu_grimoire_get_progress( int $user_id, string $personality_id, ?array $catalog = null ): array {
	if ( $user_id <= 0 ) {
		return mpu_grimoire_default_progress( $catalog );
	}
	$all = get_user_meta( $user_id, MPU_GRIMOIRE_PROGRESS_META_KEY, true );
	$raw = is_array( $all ) && isset( $all['personalities'][ $personality_id ] )
		? $all['personalities'][ $personality_id ]
		: null;
	return mpu_grimoire_sanitize_progress( $raw, $catalog );
}

/**
 * Save a user's official progress for a specific personality into user_meta.
 *
 * Must be called while holding the per-user atomic lock.
 *
 * @param int    $user_id        WordPress user ID.
 * @param string $personality_id Personality ID.
 * @param array  $progress       Sanitized progress array.
 * @return void
 */
function mpu_grimoire_save_progress( int $user_id, string $personality_id, array $progress ): void {
	$all = get_user_meta( $user_id, MPU_GRIMOIRE_PROGRESS_META_KEY, true );
	if ( ! is_array( $all ) ) {
		$all = array(
			'v'             => 1,
			'personalities' => array(),
		);
	}
	if ( ! isset( $all['personalities'] ) || ! is_array( $all['personalities'] ) ) {
		$all['personalities'] = array();
	}
	$all['v']                                = 1;
	$all['personalities'][ $personality_id ] = $progress;
	update_user_meta( $user_id, MPU_GRIMOIRE_PROGRESS_META_KEY, $all );
}

/**
 * Read a user's title state for a specific personality from user_meta.
 *
 * @param int    $user_id        WordPress user ID.
 * @param string $personality_id Personality ID.
 * @return array{equipped_title_id:string,unlocked:array,pending_announcements:array}
 */
function mpu_grimoire_get_titles_state( int $user_id, string $personality_id ): array {
	$empty = array(
		'equipped_title_id'     => '',
		'unlocked'              => array(),
		'pending_announcements' => array(),
	);
	if ( $user_id <= 0 ) {
		return $empty;
	}
	$all = get_user_meta( $user_id, MPU_GRIMOIRE_TITLES_META_KEY, true );
	$raw = is_array( $all ) && isset( $all['personalities'][ $personality_id ] )
		? $all['personalities'][ $personality_id ]
		: null;
	if ( ! is_array( $raw ) ) {
		return $empty;
	}

	$unlocked = array();
	if ( isset( $raw['unlocked'] ) && is_array( $raw['unlocked'] ) ) {
		foreach ( $raw['unlocked'] as $tid => $meta ) {
			if ( is_string( $tid ) && '' !== $tid && is_array( $meta ) ) {
				$unlocked[ $tid ] = array(
					'unlocked_at' => max( 0, (int) ( $meta['unlocked_at'] ?? 0 ) ),
				);
			}
		}
	}

	$pending = array();
	if ( isset( $raw['pending_announcements'] ) && is_array( $raw['pending_announcements'] ) ) {
		foreach ( $raw['pending_announcements'] as $tid ) {
			if ( is_string( $tid ) && isset( $unlocked[ $tid ] ) && ! in_array( $tid, $pending, true ) ) {
				$pending[] = $tid;
			}
		}
	}

	$equipped = is_string( $raw['equipped_title_id'] ?? null ) ? $raw['equipped_title_id'] : '';
	if ( '' !== $equipped && ! isset( $unlocked[ $equipped ] ) ) {
		$equipped = '';
	}

	return array(
		'equipped_title_id'     => $equipped,
		'unlocked'              => $unlocked,
		'pending_announcements' => $pending,
	);
}

/**
 * Save a user's title state for a specific personality into user_meta.
 *
 * @param int    $user_id        WordPress user ID.
 * @param string $personality_id Personality ID.
 * @param array  $titles_state   Normalized title state.
 * @return void
 */
function mpu_grimoire_save_titles_state( int $user_id, string $personality_id, array $titles_state ): void {
	$all = get_user_meta( $user_id, MPU_GRIMOIRE_TITLES_META_KEY, true );
	if ( ! is_array( $all ) ) {
		$all = array(
			'v'             => 1,
			'personalities' => array(),
		);
	}
	if ( ! isset( $all['personalities'] ) || ! is_array( $all['personalities'] ) ) {
		$all['personalities'] = array();
	}
	$all['v']                                = 1;
	$all['personalities'][ $personality_id ] = $titles_state;
	update_user_meta( $user_id, MPU_GRIMOIRE_TITLES_META_KEY, $all );
}

/**
 * Clear the WordPress user_meta object cache for a user so subsequent reads inside a SQL lock
 * observe the latest committed database state instead of request-local stale cache.
 *
 * @param int $user_id WordPress user ID.
 * @return void
 */
function mpu_grimoire_refresh_user_meta_cache( int $user_id ): void {
	if ( $user_id <= 0 ) {
		return;
	}
	if ( function_exists( 'wp_cache_delete' ) ) {
		wp_cache_delete( $user_id, 'user_meta' );
	}
}

/**
 * Acquire the per-user atomic lock protecting shared official progress and titles user_meta rows.
 *
 * Scoped per user_id (rather than user+personality) because all personalities share the same
 * mpu_grimoire_progress and mpu_grimoire_titles user_meta rows. Refreshes the user_meta object
 * cache immediately on acquisition so reads inside the critical section never see stale metadata.
 *
 * Uses MPU_Atomic_Lock with a brief retry window and 10s TTL (never held across LLM calls).
 *
 * @param int $user_id WordPress user ID.
 * @param int $now     Current UNIX timestamp.
 * @return array{key:string,raw:string}|null
 */
function mpu_grimoire_acquire_progress_lock( int $user_id, int $now ): ?array {
	if ( $user_id <= 0 ) {
		return null;
	}
	$key = 'mpu_dng_lock_prog_u' . $user_id;
	for ( $attempt = 0; $attempt < 15; $attempt++ ) {
		try {
			$token = bin2hex( random_bytes( 12 ) );
		} catch ( Exception $e ) {
			$token = md5( uniqid( 'mpu_pl_', true ) );
		}
		$acquired = MPU_Atomic_Lock::acquire(
			$key,
			array(
				'token'      => $token,
				'expires_at' => $now + 10,
			),
			$now
		);
		if ( null !== $acquired ) {
			mpu_grimoire_refresh_user_meta_cache( $user_id );
			return array(
				'key' => $key,
				'raw' => $acquired['raw'],
			);
		}
		usleep( 10000 );
		$now = time();
	}
	return null;
}

/**
 * Release a per-user progress lock acquired via mpu_grimoire_acquire_progress_lock().
 *
 * @param array{key:string,raw:string} $lock Lock handle.
 * @return void
 */
function mpu_grimoire_release_progress_lock( array $lock ): void {
	MPU_Atomic_Lock::release_by_raw( $lock['key'], $lock['raw'] );
}

/**
 * Compute public site achievement metrics (Spec §3.3 & §5.3, zero LLM calls).
 *
 * The site_age_years metric is explicitly defined as full years elapsed since the oldest public post.
 *
 * @param int|null $now Optional current UNIX timestamp for tests.
 * @return array{published_posts:int,approved_comments:int,site_age_years:int}
 */
function mpu_grimoire_get_site_metrics( ?int $now = null ): array {
	$now_ts          = null === $now ? time() : $now;
	$published_posts = 0;
	if ( function_exists( 'wp_count_posts' ) ) {
		$counts          = wp_count_posts( 'post' );
		$published_posts = max( 0, (int) ( $counts->publish ?? 0 ) );
	}

	$approved_comments = 0;
	if ( function_exists( 'get_comments' ) ) {
		$approved_comments = max(
			0,
			(int) get_comments(
				array(
					'status'      => 'approve',
					'post_status' => 'publish',
					'count'       => true,
				)
			)
		);
	}

	$site_age_years = 0;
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
		if ( ! empty( $oldest ) && ! empty( $oldest[0]->post_date_gmt ) ) {
			$oldest_ts = strtotime( $oldest[0]->post_date_gmt . ' UTC' );
			if ( false !== $oldest_ts && $oldest_ts < $now_ts ) {
				$site_age_years = (int) floor( ( $now_ts - $oldest_ts ) / ( 365.25 * DAY_IN_SECONDS ) );
			}
		}
	}

	$metrics = array(
		'published_posts'   => $published_posts,
		'approved_comments' => $approved_comments,
		'site_age_years'    => max( 0, $site_age_years ),
	);

	if ( function_exists( 'apply_filters' ) ) {
		$filtered = apply_filters( 'mpu_grimoire_site_metrics', $metrics );
		if ( is_array( $filtered ) ) {
			return array(
				'published_posts'   => max( 0, (int) ( $filtered['published_posts'] ?? 0 ) ),
				'approved_comments' => max( 0, (int) ( $filtered['approved_comments'] ?? 0 ) ),
				'site_age_years'    => max( 0, (int) ( $filtered['site_age_years'] ?? 0 ) ),
			);
		}
	}

	return $metrics;
}

/**
 * Evaluate whether a single title condition is satisfied.
 *
 * @param array      $condition       Title condition definition from titles.json.
 * @param array      $progress        Official progress record.
 * @param array      $site_metrics    Site metrics from mpu_grimoire_get_site_metrics().
 * @param array|null $dungeon_catalog Optional normalized dungeon catalog for elite checks.
 * @return bool
 */
function mpu_grimoire_title_condition_met( array $condition, array $progress, array $site_metrics, ?array $dungeon_catalog = null ): bool {
	$type = $condition['type'] ?? '';
	switch ( $type ) {
		case 'completed_runs':
			return (int) $progress['completed_runs'] >= (int) $condition['min'];
		case 'folk_spells':
			return count( (array) $progress['folk_spells'] ) >= (int) $condition['min'];
		case 'checkpoint_key':
			return in_array( (string) $condition['key'], (array) $progress['checkpoint_keys'], true );
		case 'completed_landmark':
			return in_array( (string) $condition['landmark'], (array) $progress['completed_landmarks'], true );
		case 'mimic_bites':
			return (int) $progress['mimic_bites'] >= (int) $condition['min'];
		case 'monsters_defeated':
			return (int) $progress['monsters_defeated'] >= (int) $condition['min'];
		case 'gold':
			return (int) $progress['gold'] >= (int) $condition['min'];
		case 'max_floor':
			return (int) $progress['max_floor'] >= (int) $condition['min'];
		case 'level':
			$lvl = mpu_dungeon_level_from_exp( (int) $progress['exp'] );
			return (int) $lvl['level'] >= (int) $condition['min'];
		case 'published_posts':
			return (int) ( $site_metrics['published_posts'] ?? 0 ) >= (int) $condition['min'];
		case 'approved_comments':
			return (int) ( $site_metrics['approved_comments'] ?? 0 ) >= (int) $condition['min'];
		case 'site_age_years':
			return (int) ( $site_metrics['site_age_years'] ?? 0 ) >= (int) $condition['min'];
		case 'enemy_defeated':
			$enemy_key = (string) ( $condition['key'] ?? '' );
			$defeated  = (array) ( $progress['defeated_enemies'] ?? array() );
			return '' !== $enemy_key && ! empty( $defeated[ $enemy_key ]['count'] );
		case 'all_elites_defeated':
			$all_elites = is_array( $dungeon_catalog ) ? (array) ( $dungeon_catalog['elite_enemies'] ?? array() ) : array();
			if ( empty( $all_elites ) ) {
				return false;
			}
			$defeated = (array) ( $progress['defeated_enemies'] ?? array() );
			foreach ( $all_elites as $enemy ) {
				$eid = (string) ( $enemy['id'] ?? '' );
				if ( '' === $eid || empty( $defeated[ $eid ]['count'] ) ) {
					return false;
				}
			}
			return true;
		default:
			return false;
	}
}

/**
 * Evaluate and persist newly unlocked titles for a user+personality (idempotent).
 *
 * When $already_locked is false, acquires the per-user atomic lock before writing titles user_meta
 * and re-reads fresh progress + titles metadata inside the lock to prevent lost updates.
 *
 * @param int        $user_id         WordPress user ID.
 * @param string     $personality_id  Personality ID.
 * @param array      $progress        Current official progress.
 * @param array|null $site_metrics    Optional precomputed site metrics.
 * @param int|null   $now             Optional UNIX timestamp.
 * @param bool       $already_locked  Whether caller already holds the per-user lock.
 * @param array|null $dungeon_catalog Optional normalized dungeon catalog.
 * @return array{state:array,newly_unlocked:array}
 */
function mpu_grimoire_evaluate_titles( int $user_id, string $personality_id, array $progress, ?array $site_metrics = null, ?int $now = null, bool $already_locked = false, ?array $dungeon_catalog = null ): array {
	$titles_catalog = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
	$state          = mpu_grimoire_get_titles_state( $user_id, $personality_id );
	if ( null === $titles_catalog || $user_id <= 0 ) {
		return array(
			'state'          => $state,
			'newly_unlocked' => array(),
		);
	}

	$resolved_dungeon_cat = null !== $dungeon_catalog
		? $dungeon_catalog
		: ( function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null );
	$now_ts               = null === $now ? time() : $now;
	$metrics              = null === $site_metrics ? mpu_grimoire_get_site_metrics( $now_ts ) : $site_metrics;

	$compute_unlocks = static function ( array $base_state, array $base_progress ) use ( $titles_catalog, $metrics, $now_ts, $resolved_dungeon_cat ): array {
		$newly_unlocked = array();
		$changed        = false;
		foreach ( $titles_catalog['titles'] as $title ) {
			$tid = $title['id'];
			if ( isset( $base_state['unlocked'][ $tid ] ) ) {
				continue;
			}
			if ( mpu_grimoire_title_condition_met( $title['condition'], $base_progress, $metrics, $resolved_dungeon_cat ) ) {
				$base_state['unlocked'][ $tid ]        = array( 'unlocked_at' => $now_ts );
				$base_state['pending_announcements'][] = $tid;
				$newly_unlocked[]                      = $title;
				$changed                               = true;
			}
		}
		return array(
			'state'          => $base_state,
			'newly_unlocked' => $newly_unlocked,
			'changed'        => $changed,
		);
	};

	if ( $already_locked ) {
		$eval = $compute_unlocks( $state, $progress );
		if ( $eval['changed'] ) {
			mpu_grimoire_save_titles_state( $user_id, $personality_id, $eval['state'] );
		}
		return array(
			'state'          => $eval['state'],
			'newly_unlocked' => $eval['newly_unlocked'],
		);
	}

	// Fast path: avoid acquiring the SQL lock on read-only views when nothing new unlocks.
	$preview = $compute_unlocks( $state, $progress );
	if ( ! $preview['changed'] ) {
		return array(
			'state'          => $state,
			'newly_unlocked' => array(),
		);
	}

	$lock = mpu_grimoire_acquire_progress_lock( $user_id, $now_ts );
	if ( null === $lock ) {
		return array(
			'state'          => $state,
			'newly_unlocked' => array(),
		);
	}

	try {
		$fresh_state    = mpu_grimoire_get_titles_state( $user_id, $personality_id );
		$dungeon_cat    = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null;
		$fresh_progress = mpu_grimoire_get_progress( $user_id, $personality_id, $dungeon_cat );
		$eval           = $compute_unlocks( $fresh_state, $fresh_progress );
		if ( $eval['changed'] ) {
			mpu_grimoire_save_titles_state( $user_id, $personality_id, $eval['state'] );
		}
		return array(
			'state'          => $eval['state'],
			'newly_unlocked' => $eval['newly_unlocked'],
		);
	} finally {
		mpu_grimoire_release_progress_lock( $lock );
	}
}

/**
 * Equip or unequip an unlocked title for a user+personality under the per-user atomic lock.
 *
 * @param int      $user_id        WordPress user ID.
 * @param string   $personality_id Personality ID.
 * @param string   $title_id       Unlocked title ID, or empty string to unequip.
 * @param int|null $now            Optional UNIX timestamp.
 * @return bool True on success, false if title is not unlocked or lock is busy.
 */
function mpu_grimoire_equip_title( int $user_id, string $personality_id, string $title_id, ?int $now = null ): bool {
	if ( $user_id <= 0 ) {
		return false;
	}
	$now_ts = null === $now ? time() : $now;
	$lock   = mpu_grimoire_acquire_progress_lock( $user_id, $now_ts );
	if ( null === $lock ) {
		return false;
	}
	try {
		$state = mpu_grimoire_get_titles_state( $user_id, $personality_id );
		if ( '' !== $title_id && ! isset( $state['unlocked'][ $title_id ] ) ) {
			return false;
		}
		$state['equipped_title_id'] = $title_id;
		mpu_grimoire_save_titles_state( $user_id, $personality_id, $state );
		return true;
	} finally {
		mpu_grimoire_release_progress_lock( $lock );
	}
}

/**
 * Return the display name of the user's currently equipped title (or empty string).
 *
 * @param int    $user_id        WordPress user ID.
 * @param string $personality_id Personality ID.
 * @return string
 */
function mpu_grimoire_get_equipped_title_name( int $user_id, string $personality_id ): string {
	$state = mpu_grimoire_get_titles_state( $user_id, $personality_id );
	if ( '' === $state['equipped_title_id'] ) {
		return '';
	}
	$titles_catalog = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
	if ( null === $titles_catalog ) {
		return '';
	}
	foreach ( $titles_catalog['titles'] as $title ) {
		if ( $title['id'] === $state['equipped_title_id'] ) {
			return $title['name'];
		}
	}
	return '';
}

/**
 * Resolve the fixed award line for a single title definition (Spec §5.4.2, zero LLM).
 *
 * Fallback chain: title.award_line -> comments.title_award_default (%s) -> built-in default.
 *
 * @param array      $title          Normalized title definition from titles.json.
 * @param array|null $titles_catalog Optional normalized titles catalog.
 * @return string
 */
function mpu_grimoire_resolve_title_award_line( array $title, ?array $titles_catalog = null ): string {
	$direct = isset( $title['award_line'] ) && is_string( $title['award_line'] ) ? trim( $title['award_line'] ) : '';
	if ( '' !== $direct ) {
		return $direct;
	}
	$name    = (string) ( $title['name'] ?? '' );
	$default = isset( $titles_catalog['comments']['title_award_default'] ) && is_string( $titles_catalog['comments']['title_award_default'] )
		? trim( $titles_catalog['comments']['title_award_default'] )
		: '';
	if ( '' !== $default ) {
		return str_replace( '%s', $name, $default );
	}
	return sprintf( '『%s』の称号を手に入れたみたいだね。', $name );
}

/**
 * Merge one or more pending/newly unlocked title IDs into a single fixed announcement payload (Spec §5.4.2).
 *
 * Selection rule:
 * - Within the same condition type (when numeric min exists), choose the highest threshold.
 * - Across condition types, choose the one appearing latest in titles.json order.
 * - When multiple titles are present, append comments.title_award_more (or built-in fallback) once
 *   and return ALL valid title IDs so the client ACKs them together.
 *
 * @param array      $title_ids      Ordered list of candidate title IDs.
 * @param array|null $titles_catalog Normalized titles catalog.
 * @return array{title_ids:array,primary_id:string,primary_name:string,count:int,line:string,more_line:string,full_line:string}|null
 */
function mpu_grimoire_build_title_announcement( array $title_ids, ?array $titles_catalog = null ): ?array {
	if ( null === $titles_catalog || empty( $title_ids ) || empty( $titles_catalog['titles'] ) ) {
		return null;
	}
	$wanted = array();
	foreach ( $title_ids as $tid ) {
		if ( is_string( $tid ) && '' !== $tid ) {
			$wanted[ $tid ] = true;
		}
	}
	if ( empty( $wanted ) ) {
		return null;
	}

	$matched = array();
	foreach ( $titles_catalog['titles'] as $order => $title ) {
		if ( isset( $wanted[ $title['id'] ] ) ) {
			$matched[] = array(
				'order' => (int) $order,
				'title' => $title,
			);
		}
	}
	if ( empty( $matched ) ) {
		return null;
	}

	// 1. Within the same condition type, keep the highest numeric threshold (ties broken by later order).
	$best_by_type = array();
	foreach ( $matched as $entry ) {
		$cond = $entry['title']['condition'] ?? array();
		$type = (string) ( $cond['type'] ?? '' );
		$min  = isset( $cond['min'] ) && is_int( $cond['min'] ) ? $cond['min'] : null;
		if ( null === $min ) {
			$key                  = $type . '#' . $entry['order'];
			$best_by_type[ $key ] = $entry;
			continue;
		}
		if ( ! isset( $best_by_type[ $type ] ) ) {
			$best_by_type[ $type ] = $entry;
			continue;
		}
		$prev_min = (int) ( $best_by_type[ $type ]['title']['condition']['min'] ?? 0 );
		if ( $min > $prev_min || ( $min === $prev_min && $entry['order'] > $best_by_type[ $type ]['order'] ) ) {
			$best_by_type[ $type ] = $entry;
		}
	}

	// 2. Across surviving candidates, pick the one appearing last in titles.json order.
	$primary_entry = null;
	foreach ( $best_by_type as $entry ) {
		if ( null === $primary_entry || $entry['order'] > $primary_entry['order'] ) {
			$primary_entry = $entry;
		}
	}

	$primary_title = $primary_entry['title'];
	$primary_line  = mpu_grimoire_resolve_title_award_line( $primary_title, $titles_catalog );
	$count         = count( $matched );
	$more_line     = '';
	if ( $count > 1 ) {
		$custom_more = isset( $titles_catalog['comments']['title_award_more'] ) && is_string( $titles_catalog['comments']['title_award_more'] )
			? trim( $titles_catalog['comments']['title_award_more'] )
			: '';
		$more_line   = '' !== $custom_more
			? $custom_more
			: '……ほかにも称号が増えたみたいだね。あとで記録を見ておいて。';
	}
	$all_ids = array();
	foreach ( $matched as $entry ) {
		$all_ids[] = $entry['title']['id'];
	}

	return array(
		'title_ids'    => $all_ids,
		'primary_id'   => $primary_title['id'],
		'primary_name' => $primary_title['name'],
		'count'        => $count,
		'line'         => $primary_line,
		'more_line'    => $more_line,
		'full_line'    => '' !== $more_line ? $primary_line . ' ' . $more_line : $primary_line,
	);
}

/**
 * Acknowledge announced titles by removing them from pending_announcements under the per-user lock (Spec §5.4.2).
 *
 * Removes only; unknown IDs are silently ignored and repeated calls are idempotent.
 *
 * @param int      $user_id        WordPress admin user ID.
 * @param string   $personality_id Personality ID.
 * @param array    $title_ids      Title IDs to clear from pending_announcements.
 * @param int|null $now            Optional UNIX timestamp.
 * @return array|WP_Error Remaining pending_announcements IDs, or WP_Error on lock contention.
 */
function mpu_grimoire_ack_title_announcements( int $user_id, string $personality_id, array $title_ids, ?int $now = null ) {
	if ( $user_id <= 0 ) {
		return new WP_Error( 'rest_not_logged_in', 'Administrator login is required.', array( 'status' => 401 ) );
	}
	$remove = array();
	foreach ( $title_ids as $tid ) {
		if ( is_string( $tid ) && '' !== $tid ) {
			$remove[ $tid ] = true;
		}
	}
	$now_ts = null === $now ? time() : $now;
	$lock   = mpu_grimoire_acquire_progress_lock( $user_id, $now_ts );
	if ( null === $lock ) {
		return new WP_Error( 'progress_busy', 'Progress update is currently in progress.', array( 'status' => 409 ) );
	}

	try {
		$state     = mpu_grimoire_get_titles_state( $user_id, $personality_id );
		$before    = $state['pending_announcements'];
		$remaining = array();
		foreach ( $before as $pending_id ) {
			if ( ! isset( $remove[ $pending_id ] ) ) {
				$remaining[] = $pending_id;
			}
		}
		if ( $remaining !== $before ) {
			$state['pending_announcements'] = $remaining;
			mpu_grimoire_save_titles_state( $user_id, $personality_id, $state );
		}
		return $remaining;
	} finally {
		mpu_grimoire_release_progress_lock( $lock );
	}
}

/**
 * Build the expanded {{admin_title_context}} prompt background block for daily chat (Spec §5.4.3).
 *
 * Returns an empty string for non-admin audiences, unequipped titles, or titles no longer in titles.json
 * so the model never sees title rules when no title is active. Zero LLM calls.
 *
 * @param int    $user_id           Current WordPress user ID.
 * @param string $personality_id    Active personality ID.
 * @param bool   $is_admin_audience Result of mpu_is_admin_audience().
 * @return string
 */
function mpu_grimoire_get_admin_title_context( int $user_id, string $personality_id, bool $is_admin_audience ): string {
	if ( ! $is_admin_audience || $user_id <= 0 || '' === $personality_id ) {
		return '';
	}
	$state = mpu_grimoire_get_titles_state( $user_id, $personality_id );
	if ( '' === $state['equipped_title_id'] ) {
		return '';
	}
	$titles_catalog = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
	if ( null === $titles_catalog || empty( $titles_catalog['titles'] ) ) {
		return '';
	}

	$equipped = null;
	foreach ( $titles_catalog['titles'] as $title ) {
		if ( $title['id'] === $state['equipped_title_id'] ) {
			$equipped = $title;
			break;
		}
	}
	if ( null === $equipped ) {
		return '';
	}

	$name = (string) $equipped['name'];
	$desc = (string) ( $equipped['description'] ?? '' );

	$custom_rule = isset( $titles_catalog['comments']['title_context_rule'] ) && is_string( $titles_catalog['comments']['title_context_rule'] )
		? trim( $titles_catalog['comments']['title_context_rule'] )
		: '';
	if ( '' !== $custom_rule ) {
		return str_replace( array( '%1$s', '%2$s' ), array( $name, $desc ), $custom_rule );
	}

	$header = '' !== $desc
		? sprintf( '- 管理人は『%1$s』という称号を持っている（%2$s）。', $name, $desc )
		: sprintf( '- 管理人は『%s』という称号を持っている。', $name );
	return $header . "\n"
		. '  称号は話題に関係する時だけたまに触れる。軽くからかってもよいが、何度も祝ったり、取得の経緯を作り話で補ったりしない。';
}

/**
 * Build a deterministic short travelogue entry from a replayed run ledger (Spec §5.3, zero LLM).
 *
 * @param array $catalog Normalized dungeon catalog.
 * @param array $ledger  Replayed run ledger from mpu_dungeon_replay_run().
 * @return string
 */
function mpu_grimoire_build_short_travelogue( array $catalog, array $ledger ): string {
	$region_name = $ledger['region_id'];
	$key_name    = '';
	foreach ( $catalog['regions'] as $region ) {
		if ( $region['id'] === $ledger['region_id'] ) {
			$region_name = $region['name'];
			$key_name    = $region['clear_key_name'];
			break;
		}
	}

	$spell_names = array();
	foreach ( (array) ( $ledger['found_spells'] ?? array() ) as $spell_id ) {
		foreach ( $catalog['folk_spells'] as $spell ) {
			if ( $spell['id'] === $spell_id ) {
				$spell_names[] = $spell['name'];
				break;
			}
		}
	}

	// The replica is a living copy, not a 残響 (echo) like the demons.
	$elite_labels = array();
	foreach ( (array) ( $catalog['elite_enemies'] ?? array() ) as $enemy ) {
		$elite_labels[ $enemy['id'] ] = 'replica' === ( $enemy['kind'] ?? '' ) ? $enemy['name'] : $enemy['name'] . 'の残響';
	}
	$defeated_names = array();
	foreach ( array_keys( (array) ( $ledger['defeated_enemies'] ?? array() ) ) as $eid ) {
		if ( isset( $elite_labels[ $eid ] ) ) {
			$defeated_names[] = $elite_labels[ $eid ];
		}
	}

	$parts = array();
	if ( 'completed' === $ledger['status'] ) {
		$parts[] = sprintf( '%s（B%dF）を踏破した。', $region_name, (int) $ledger['floor_reached'] );
	} elseif ( 'teleported' === $ledger['status'] ) {
		$parts[] = sprintf( '%sの B%dF で転移の罠にかかり玄関へ戻された。', $region_name, (int) $ledger['floor_reached'] );
	} elseif ( 'rescued' === $ledger['status'] ) {
		$rescued_label = $elite_labels[ (string) ( $ledger['rescued_by_enemy_id'] ?? '' ) ] ?? '強敵';
		$parts[]       = sprintf( '%sの B%dF で%sに阻まれ、フリーレンに助けられて帰還した。', $region_name, (int) $ledger['floor_reached'], $rescued_label );
	} else {
		$parts[] = sprintf( '%sの B%dF から無理せず帰還した。', $region_name, (int) $ledger['floor_reached'] );
	}

	if ( ! empty( $defeated_names ) ) {
		$parts[] = sprintf( '%sを討伐した。', implode( '・', $defeated_names ) );
	}
	if ( ! empty( $ledger['mimic_bites'] ) ) {
		$parts[] = 'ミミックに噛まれた。';
	}
	if ( ! empty( $spell_names ) ) {
		$parts[] = sprintf( '『%s』を見つけた。', implode( '・', $spell_names ) );
	}
	if ( ! empty( $ledger['granted_keys'] ) ) {
		$label   = '' !== $key_name ? $key_name : $ledger['granted_keys'][0];
		$parts[] = sprintf( '『%s』を手に入れた。', $label );
	}

	return implode( '', $parts );
}

/**
 * Pick a deterministic fixed Frieren comment for the admin status card (zero LLM calls).
 *
 * @param array|null $titles_catalog  Validated titles.json catalog.
 * @param array|null $dungeon_catalog Validated dungeon.json catalog.
 * @param array      $progress        Official progress record.
 * @return string
 */
function mpu_grimoire_pick_admin_comment( ?array $titles_catalog, ?array $dungeon_catalog, array $progress ): string {
	$comments = is_array( $titles_catalog['comments'] ?? null ) ? $titles_catalog['comments'] : array();
	$fallback = static function ( string $key, string $fallback_text ) use ( $comments ): string {
		return isset( $comments[ $key ] ) && '' !== $comments[ $key ] ? $comments[ $key ] : $fallback_text;
	};

	if ( (int) $progress['total_runs'] <= 0 ) {
		return $fallback( 'unexplored', 'まだ迷宮へは潜っていないみたいだね。気が向いたら、古びた遺跡から覗いてみようか。' );
	}

	// 1. All elites defeated (when configured in titles.json comments and catalog has elites).
	$all_elites = is_array( $dungeon_catalog ) ? (array) ( $dungeon_catalog['elite_enemies'] ?? array() ) : array();
	if ( ! empty( $all_elites ) && isset( $comments['elites_complete'] ) && '' !== $comments['elites_complete'] ) {
		$defeated_map = (array) ( $progress['defeated_enemies'] ?? array() );
		$all_cleared  = true;
		foreach ( $all_elites as $enemy ) {
			if ( empty( $defeated_map[ $enemy['id'] ]['count'] ) ) {
				$all_cleared = false;
				break;
			}
		}
		if ( $all_cleared ) {
			return $comments['elites_complete'];
		}
	}

	// 2. General folk spells complete (Spec §6.4 & Codex B.2: compare exact ID set excluding elite-only spells).
	$general_spell_ids = array();
	if ( is_array( $dungeon_catalog ) ) {
		foreach ( (array) ( $dungeon_catalog['folk_spells'] ?? array() ) as $spell ) {
			$sources = (array) ( $spell['drop_sources'] ?? array( 'random' ) );
			if ( ! in_array( 'elite', $sources, true ) ) {
				$general_spell_ids[] = (string) $spell['id'];
			}
		}
	}
	if ( ! empty( $general_spell_ids ) ) {
		$owned_lookup = array_flip( array_filter( (array) ( $progress['folk_spells'] ?? array() ), 'is_string' ) );
		$all_general  = true;
		foreach ( $general_spell_ids as $gsid ) {
			if ( ! isset( $owned_lookup[ $gsid ] ) ) {
				$all_general = false;
				break;
			}
		}
		if ( $all_general ) {
			return $fallback( 'spells_complete', 'この区画の民間魔法はひと通り集まったね。こういう無駄な魔法が増えていくのが一番楽しいよ。' );
		}
	}

	// 3. Archive B10 cleared.
	if ( in_array( 'b10_sanctum', (array) ( $progress['completed_landmarks'] ?? array() ), true ) ) {
		return $fallback( 'archive_clear', '最深部の書庫まで辿り着いたね。冷めない紅茶でも淹れて、たまにはゆっくり本を読もうか。' );
	}
	if ( (int) $progress['mimic_bites'] >= 3 ) {
		return $fallback( 'mimic_heavy', '……ミミックに噛まれすぎじゃない？ まあ、私も人のことは言えないけど。' );
	}
	if ( (int) $progress['completed_runs'] >= 3 ) {
		return $fallback( 'veteran', 'ずいぶん迷宮に慣れてきたね。たまには紅茶でも飲みながら記録を見返そうか。' );
	}
	return $fallback( 'default', 'ぼちぼちいいペースで歩いているね。次の寄り道も楽しみにしているよ。' );
}

/**
 * Format the official progress and title state for admin frontend sync (/dungeon/state & /progress).
 *
 * @param int        $user_id      WordPress user ID.
 * @param array      $catalog      Normalized dungeon catalog.
 * @param array|null $progress     Optional preloaded progress array.
 * @param array|null $titles_state Optional preloaded title state.
 * @return array
 */
function mpu_grimoire_format_client_state( int $user_id, array $catalog, ?array $progress = null, ?array $titles_state = null ): array {
	$personality_id = $catalog['personality'];
	$prog           = null === $progress ? mpu_grimoire_get_progress( $user_id, $personality_id, $catalog ) : $progress;
	$titles         = null === $titles_state ? mpu_grimoire_get_titles_state( $user_id, $personality_id ) : $titles_state;
	$titles_catalog = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
	$level_info     = mpu_dungeon_level_from_exp( (int) $prog['exp'] );

	$pending_items = array();
	if ( null !== $titles_catalog && ! empty( $titles['pending_announcements'] ) ) {
		$pending_lookup = array_flip( $titles['pending_announcements'] );
		foreach ( $titles_catalog['titles'] as $title_def ) {
			if ( isset( $pending_lookup[ $title_def['id'] ] ) ) {
				$pending_items[] = array(
					'id'         => $title_def['id'],
					'name'       => $title_def['name'],
					'category'   => $title_def['category'],
					'award_line' => mpu_grimoire_resolve_title_award_line( $title_def, $titles_catalog ),
				);
			}
		}
	}
	$pending_announcement = mpu_grimoire_build_title_announcement( $titles['pending_announcements'], $titles_catalog );

	return array(
		'official'              => true,
		'personality'           => $personality_id,
		'revision'              => $prog['revision'],
		'reset_generation'      => $prog['reset_generation'],
		'active_run_id'         => $prog['active_run_id'],
		'gold'                  => $prog['gold'],
		'exp'                   => $prog['exp'],
		'level'                 => $level_info['level'],
		'exp_into_level'        => $level_info['exp_into_level'],
		'exp_for_next'          => $level_info['exp_for_next'],
		'total_runs'            => $prog['total_runs'],
		'completed_runs'        => $prog['completed_runs'],
		'max_floor'             => $prog['max_floor'],
		'mimic_bites'           => $prog['mimic_bites'],
		'monsters_defeated'     => $prog['monsters_defeated'],
		'folk_spells'           => $prog['folk_spells'],
		'checkpoint_keys'       => $prog['checkpoint_keys'],
		'completed_landmarks'   => $prog['completed_landmarks'],
		'defeated_enemies'      => $prog['defeated_enemies'],
		'recent_runs'           => $prog['recent_runs'],
		'equipped_title_id'     => $titles['equipped_title_id'],
		'equipped_title_name'   => mpu_grimoire_get_equipped_title_name( $user_id, $personality_id ),
		'unlocked_titles'       => array_keys( $titles['unlocked'] ),
		'pending_announcements' => $pending_items,
		'pending_announcement'  => $pending_announcement,
	);
}

/**
 * Start an official administrator run: bind snapshot + user_id + reset_generation + revision into
 * the HMAC run_token and set active_run_id atomically (invalidating any unsettled prior tab run).
 *
 * Works identically whether LLM is enabled or disabled (Spec §5.2 #3).
 *
 * @param int      $user_id            WordPress admin user ID.
 * @param array    $catalog            Normalized dungeon catalog.
 * @param string   $region_id          Target region ID.
 * @param int      $seed               Unsigned 32-bit PRNG seed.
 * @param int      $ttl                Token TTL in seconds (default 2 hours).
 * @param int|null $now                Optional UNIX timestamp for deterministic tests.
 * @param array    $extra_token_claims Optional server-bound claims (e.g. 'quiz_answer').
 * @return array|WP_Error Issued token bundle + initial snapshot, or WP_Error.
 */
function mpu_grimoire_start_official_run( int $user_id, array $catalog, string $region_id, int $seed, int $ttl = 7200, ?int $now = null, array $extra_token_claims = array() ) {
	if ( $user_id <= 0 ) {
		return new WP_Error( 'rest_not_logged_in', 'Administrator login is required.' );
	}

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

	$now_ts         = null === $now ? time() : $now;
	$personality_id = $catalog['personality'];
	$lock           = mpu_grimoire_acquire_progress_lock( $user_id, $now_ts );
	if ( null === $lock ) {
		return new WP_Error( 'progress_busy', 'Progress update is currently in progress.' );
	}

	try {
		$progress = mpu_grimoire_get_progress( $user_id, $personality_id, $catalog );

		if ( ! empty( $region['requires_key'] ) && ! in_array( $region['requires_key'], $progress['checkpoint_keys'], true ) ) {
			return new WP_Error( 'region_locked', 'Required checkpoint key has not been obtained yet.' );
		}

		// Prune expired settled run receipts so settled_runs never grows unbounded.
		$pruned_settled = array();
		foreach ( $progress['settled_runs'] as $rid => $entry ) {
			if ( (int) ( $entry['expires_at'] ?? 0 ) > $now_ts ) {
				$pruned_settled[ $rid ] = $entry;
			}
		}
		$progress['settled_runs'] = $pruned_settled;

		$snapshot = array(
			'gold'                => $progress['gold'],
			'exp'                 => $progress['exp'],
			'folk_spells'         => $progress['folk_spells'],
			'checkpoint_keys'     => $progress['checkpoint_keys'],
			'completed_landmarks' => $progress['completed_landmarks'],
			'defeated_enemies'    => array_keys( $progress['defeated_enemies'] ),
		);

		$token_claims = array(
			'official'         => true,
			'user_id'          => $user_id,
			'reset_generation' => $progress['reset_generation'],
			'revision'         => $progress['revision'],
		);
		if ( isset( $extra_token_claims['quiz_answer'] ) ) {
			$token_claims['quiz_answer'] = $extra_token_claims['quiz_answer'];
		}

		$issued = mpu_dungeon_issue_run_token(
			$catalog,
			$region_id,
			$seed,
			$snapshot,
			$ttl,
			$now_ts,
			$token_claims
		);
		if ( is_wp_error( $issued ) ) {
			return $issued;
		}

		// Single active run per admin+personality: replaces any prior unsettled run_id.
		$progress['active_run_id'] = $issued['run_id'];
		mpu_grimoire_save_progress( $user_id, $personality_id, $progress );

		$issued['official']      = true;
		$issued['initial_state'] = $issued['payload']['initial_state'];
		$issued['state']         = mpu_grimoire_format_client_state( $user_id, $catalog, $progress );
		return $issued;
	} finally {
		mpu_grimoire_release_progress_lock( $lock );
	}
}

/**
 * Verify, replay, and settle an official administrator dungeon run into user_meta (Spec §5.2).
 *
 * Enforces:
 * - Valid non-expired HMAC run_token with official=true, matching user_id, personality, catalog_hash
 * - Matching reset_generation (rejects pre-reset tokens & pending queues)
 * - Priority dedup lookup in settled_runs BEFORE active_run_id / revision check (so a lost-response
 *   retry for settled Run A still returns Run A's receipt even after Run B replaced active_run_id!)
 * - Single active_run_id + optimistic revision check (prevents double-spending across tabs)
 * - Full server-side deterministic replay via mpu_dungeon_replay_run()
 * - Single atomic lock update + automatic title evaluation
 *
 * @param int      $user_id   WordPress admin user ID.
 * @param array    $catalog   Normalized dungeon catalog for the requested personality.
 * @param string   $run_token Signed official run_token.
 * @param array    $steps_log Ordered steps_log submitted by frontend.
 * @param string   $reason    Settlement reason label (complete|trap|retreat|sleep).
 * @param int|null $now       Optional UNIX timestamp for deterministic tests.
 * @return array|WP_Error Receipt + updated state, or WP_Error with HTTP status hint.
 */
function mpu_grimoire_settle_official_run( int $user_id, array $catalog, string $run_token, array $steps_log, string $reason = 'complete', ?int $now = null ) {
	if ( $user_id <= 0 ) {
		return new WP_Error( 'rest_not_logged_in', 'Administrator login is required.', array( 'status' => 401 ) );
	}

	$now_ts  = null === $now ? time() : $now;
	$payload = mpu_dungeon_verify_run_token(
		$run_token,
		array(
			'now'          => $now_ts,
			'personality'  => $catalog['personality'],
			'catalog_hash' => $catalog['catalog_hash'],
		)
	);
	if ( is_wp_error( $payload ) ) {
		return new WP_Error( $payload->get_error_code(), $payload->get_error_message(), array( 'status' => 400 ) );
	}

	if ( empty( $payload['official'] ) || ! isset( $payload['user_id'] ) ) {
		return new WP_Error( 'non_official_token', 'Run token is not an official administrator run token.', array( 'status' => 400 ) );
	}
	if ( (int) $payload['user_id'] !== $user_id ) {
		return new WP_Error( 'token_user_mismatch', 'Run token belongs to a different user account.', array( 'status' => 403 ) );
	}

	$personality_id = $catalog['personality'];
	$lock           = mpu_grimoire_acquire_progress_lock( $user_id, $now_ts );
	if ( null === $lock ) {
		return new WP_Error( 'progress_busy', 'Progress update is currently in progress.', array( 'status' => 409 ) );
	}

	try {
		$progress = mpu_grimoire_get_progress( $user_id, $personality_id, $catalog );
		$run_id   = $payload['run_id'];

		// 1. Reset generation check: invalidates all pre-reset tokens and pending queues.
		if ( (int) ( $payload['reset_generation'] ?? -1 ) !== (int) $progress['reset_generation'] ) {
			return new WP_Error( 'reset_generation_mismatch', 'Adventure progress was reset after this run started.', array( 'status' => 409 ) );
		}

		// 2. Priority dedup check BEFORE active_run_id/revision check (Spec §5.2):
		// If Run A already settled and its response was lost, retrying Run A after Run B started
		// must return Run A's existing receipt rather than failing active_run_id !== A.
		if ( isset( $progress['settled_runs'][ $run_id ] ) && is_array( $progress['settled_runs'][ $run_id ]['receipt'] ?? null ) ) {
			$receipt                    = $progress['settled_runs'][ $run_id ]['receipt'];
			$receipt['already_settled'] = true;
			return array(
				'already_settled'       => true,
				'receipt'               => $receipt,
				'state'                 => mpu_grimoire_format_client_state( $user_id, $catalog, $progress ),
				'newly_unlocked_titles' => array(),
			);
		}

		// 3. Single active run + optimistic revision guard.
		if ( $progress['active_run_id'] !== $run_id ) {
			return new WP_Error( 'run_superseded', 'This run was superseded by a newer official run.', array( 'status' => 409 ) );
		}
		if ( (int) ( $payload['revision'] ?? -1 ) !== (int) $progress['revision'] ) {
			return new WP_Error( 'revision_conflict', 'Adventure progress revision conflict.', array( 'status' => 409 ) );
		}

		// 4. Empty steps_log (retreated before taking any action): release active_run_id without incrementing runs.
		if ( empty( $steps_log ) ) {
			$progress['active_run_id'] = '';
			mpu_grimoire_save_progress( $user_id, $personality_id, $progress );
			$level_info = mpu_dungeon_level_from_exp( $progress['exp'] );
			$receipt    = array(
				'run_id'          => $run_id,
				'region_id'       => $payload['region_id'],
				'status'          => 'retreated',
				'reason'          => sanitize_key( $reason ),
				'has_activity'    => false,
				'already_settled' => false,
				'floor_reached'   => 1,
				'gold'            => $progress['gold'],
				'gold_delta'      => 0,
				'exp'             => $progress['exp'],
				'exp_delta'       => 0,
				'level'           => $level_info['level'],
				'leveled_up'      => false,
				'found_spells'    => array(),
				'granted_keys'    => array(),
				'short_log'       => '',
			);
			return array(
				'already_settled'       => false,
				'receipt'               => $receipt,
				'state'                 => mpu_grimoire_format_client_state( $user_id, $catalog, $progress ),
				'newly_unlocked_titles' => array(),
			);
		}

		// 5. Full server-side deterministic replay from signed initial_state + seed + quiz_answer.
		$initial_state = is_array( $payload['initial_state'] ?? null ) ? $payload['initial_state'] : array();
		$run_context   = array(
			'quiz_answer' => $payload['quiz_answer'] ?? null,
		);
		$ledger        = mpu_dungeon_replay_run(
			$catalog,
			$payload['region_id'],
			(int) $payload['seed'],
			$initial_state,
			$steps_log,
			$run_context
		);
		if ( is_wp_error( $ledger ) ) {
			return new WP_Error( $ledger->get_error_code(), $ledger->get_error_message(), array( 'status' => 400 ) );
		}

		$level_before = mpu_dungeon_level_from_exp( $progress['exp'] )['level'];
		$short_log    = mpu_grimoire_build_short_travelogue( $catalog, $ledger );

		$progress['gold']        = $ledger['gold'];
		$progress['exp']         = $ledger['exp'];
		$progress['total_runs'] += 1;
		if ( 'completed' === $ledger['status'] ) {
			$progress['completed_runs'] += 1;
		}
		$progress['max_floor']           = max( $progress['max_floor'], (int) $ledger['floor_reached'] );
		$progress['mimic_bites']        += (int) $ledger['mimic_bites'];
		$progress['monsters_defeated']  += (int) $ledger['monsters_defeated'];
		$progress['folk_spells']         = $ledger['owned_spells'];
		$progress['checkpoint_keys']     = $ledger['checkpoint_keys'];
		$progress['completed_landmarks'] = $ledger['completed_landmarks'];
		foreach ( (array) ( $ledger['defeated_enemies'] ?? array() ) as $eid => $delta_count ) {
			$delta_int = max( 0, (int) $delta_count );
			if ( $delta_int <= 0 ) {
				continue;
			}
			if ( isset( $progress['defeated_enemies'][ $eid ] ) && is_array( $progress['defeated_enemies'][ $eid ] ) ) {
				$progress['defeated_enemies'][ $eid ]['count'] = (int) $progress['defeated_enemies'][ $eid ]['count'] + $delta_int;
				if ( empty( $progress['defeated_enemies'][ $eid ]['first_defeated_at'] ) ) {
					$progress['defeated_enemies'][ $eid ]['first_defeated_at'] = $now_ts;
				}
			} else {
				$progress['defeated_enemies'][ $eid ] = array(
					'count'             => $delta_int,
					'first_defeated_at' => $now_ts,
				);
			}
		}

		$progress['recent_runs'][] = array(
			'run_id'              => $run_id,
			'region_id'           => $ledger['region_id'],
			'floor_reached'       => $ledger['floor_reached'],
			'status'              => $ledger['status'],
			'gold_delta'          => $ledger['gold_delta'],
			'exp_delta'           => $ledger['exp_delta'],
			'found_spells'        => $ledger['found_spells'],
			'granted_keys'        => $ledger['granted_keys'],
			'mimic_bites'         => $ledger['mimic_bites'],
			'defeated_enemies'    => (array) ( $ledger['defeated_enemies'] ?? array() ),
			'rescued_by_enemy_id' => $ledger['rescued_by_enemy_id'] ?? null,
			'short_log'           => $short_log,
			'finished_at'         => $now_ts,
		);
		if ( count( $progress['recent_runs'] ) > 10 ) {
			$progress['recent_runs'] = array_slice( $progress['recent_runs'], -10 );
		}

		$receipt = array(
			'run_id'              => $run_id,
			'region_id'           => $ledger['region_id'],
			'status'              => $ledger['status'],
			'reason'              => sanitize_key( $reason ),
			'has_activity'        => true,
			'already_settled'     => false,
			'floor_reached'       => $ledger['floor_reached'],
			'gold'                => $ledger['gold'],
			'gold_delta'          => $ledger['gold_delta'],
			'exp'                 => $ledger['exp'],
			'exp_delta'           => $ledger['exp_delta'],
			'level'               => $ledger['level'],
			'leveled_up'          => $ledger['level'] > $level_before,
			'found_spells'        => $ledger['found_spells'],
			'granted_keys'        => $ledger['granted_keys'],
			'defeated_enemies'    => (array) ( $ledger['defeated_enemies'] ?? array() ),
			'rescued_by_enemy_id' => $ledger['rescued_by_enemy_id'] ?? null,
			'short_log'           => $short_log,
		);

		// Keep settled receipt until the originating run_token expires (Spec §5.2).
		$pruned_settled = array();
		foreach ( $progress['settled_runs'] as $rid => $entry ) {
			if ( (int) ( $entry['expires_at'] ?? 0 ) > $now_ts ) {
				$pruned_settled[ $rid ] = $entry;
			}
		}
		$pruned_settled[ $run_id ] = array(
			'expires_at' => (int) $payload['expires_at'],
			'receipt'    => $receipt,
		);
		$progress['settled_runs']  = $pruned_settled;
		$progress['active_run_id'] = '';
		$progress['revision']     += 1;

		mpu_grimoire_save_progress( $user_id, $personality_id, $progress );

		$title_eval         = mpu_grimoire_evaluate_titles( $user_id, $personality_id, $progress, null, $now_ts, true, $catalog );
		$titles_catalog     = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
		$newly_ids          = array_map(
			static function ( array $item ): string {
				return (string) ( $item['id'] ?? '' );
			},
			$title_eval['newly_unlocked']
		);
		$title_announcement = mpu_grimoire_build_title_announcement( $newly_ids, $titles_catalog );

		return array(
			'already_settled'       => false,
			'receipt'               => $receipt,
			'state'                 => mpu_grimoire_format_client_state( $user_id, $catalog, $progress, $title_eval['state'] ),
			'newly_unlocked_titles' => $title_eval['newly_unlocked'],
			'title_announcement'    => $title_announcement,
		);
	} finally {
		mpu_grimoire_release_progress_lock( $lock );
	}
}

/**
 * Reset an administrator's official adventure progress for a personality (Spec §5.2 & §5.3).
 *
 * Increments reset_generation and revision, clears active_run_id and settled_runs so any in-flight
 * tokens or queued browser settlements are permanently rejected, resets dungeon titles, and
 * re-evaluates site achievements.
 *
 * @param int        $user_id        WordPress admin user ID.
 * @param string     $personality_id Personality ID.
 * @param array|null $catalog        Optional normalized dungeon catalog.
 * @param int|null   $now            Optional UNIX timestamp.
 * @return array|WP_Error New reset progress array, or WP_Error.
 */
function mpu_grimoire_reset_official_progress( int $user_id, string $personality_id, ?array $catalog = null, ?int $now = null ) {
	if ( $user_id <= 0 ) {
		return new WP_Error( 'rest_not_logged_in', 'Administrator login is required.' );
	}
	$now_ts = null === $now ? time() : $now;
	$lock   = mpu_grimoire_acquire_progress_lock( $user_id, $now_ts );
	if ( null === $lock ) {
		return new WP_Error( 'progress_busy', 'Progress update is currently in progress.' );
	}

	try {
		$current                   = mpu_grimoire_get_progress( $user_id, $personality_id, $catalog );
		$fresh                     = mpu_grimoire_default_progress( $catalog );
		$fresh['reset_generation'] = (int) $current['reset_generation'] + 1;
		$fresh['revision']         = (int) $current['revision'] + 1;
		$fresh['active_run_id']    = '';
		$fresh['settled_runs']     = array();

		mpu_grimoire_save_progress( $user_id, $personality_id, $fresh );

		// Clear dungeon-category titles while preserving/re-evaluating site achievements.
		$titles_catalog = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
		$titles_state   = mpu_grimoire_get_titles_state( $user_id, $personality_id );
		if ( is_array( $titles_catalog ) ) {
			$dungeon_title_ids = array();
			foreach ( $titles_catalog['titles'] as $title ) {
				if ( 'dungeon' === $title['category'] ) {
					$dungeon_title_ids[ $title['id'] ] = true;
				}
			}
			foreach ( array_keys( $dungeon_title_ids ) as $tid ) {
				unset( $titles_state['unlocked'][ $tid ] );
			}
			$titles_state['pending_announcements'] = array_values(
				array_filter(
					$titles_state['pending_announcements'],
					static function ( $tid ) use ( $dungeon_title_ids ) {
						return ! isset( $dungeon_title_ids[ $tid ] );
					}
				)
			);
			if ( isset( $dungeon_title_ids[ $titles_state['equipped_title_id'] ] ) ) {
				$titles_state['equipped_title_id'] = '';
			}
			mpu_grimoire_save_titles_state( $user_id, $personality_id, $titles_state );
			mpu_grimoire_evaluate_titles( $user_id, $personality_id, $fresh, null, $now_ts, true );
		}

		return $fresh;
	} finally {
		mpu_grimoire_release_progress_lock( $lock );
	}
}
