<?php
/**
 * Admin return greeting.
 *
 * Records when a logged-in admin last visited the front end and, after a gap
 * of a day or more, reserves one return greeting for the next startup line.
 * The reservation is held on the server so that only one tab gets it when the
 * admin opens several at once.
 *
 * @package MP_Ukagaka
 * @subpackage Core
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** User meta: Unix time of the admin's last front-end page view. */
const MPU_RETURN_GREETING_LAST_VISIT_META = 'mpu_last_front_visit';

/** User meta: reserved greeting, "bucket|days|reserved_at". */
const MPU_RETURN_GREETING_PENDING_META = 'mpu_return_greeting_pending';

/** Page views closer together than this do not rewrite the last-visit time. */
const MPU_RETURN_GREETING_WRITE_INTERVAL = 300;

/**
 * A reservation no startup line has claimed by then is dropped.
 *
 * Long enough to outlast the night-time sleep mode: a visit during sleep sends
 * no startup line, so the greeting waits for the first opening after waking.
 */
const MPU_RETURN_GREETING_PENDING_TTL = 12 * HOUR_IN_SECONDS;

/**
 * Absence buckets, longest first: minimum whole days => bucket key.
 *
 * The keys name the arrays under "greeting_return" in a ghost's dynamics.json.
 *
 * @return array<int, string>
 */
function mpu_return_greeting_buckets() {
	return array(
		90 => '90d',
		30 => '30d',
		7  => '7d',
		3  => '3d',
		1  => '1d',
	);
}

/**
 * Map whole days away to a bucket key. Under a day has no return greeting.
 *
 * @param int $days Whole days since the last visit.
 * @return string|null
 */
function mpu_return_greeting_bucket_for_days( $days ) {
	foreach ( mpu_return_greeting_buckets() as $min_days => $bucket ) {
		if ( (int) $days >= $min_days ) {
			return $bucket;
		}
	}
	return null;
}

/**
 * Record a front-end visit and reserve a greeting after a long enough gap.
 *
 * The last-visit time is replaced with a compare-and-swap on the old value, so
 * when several tabs load together only the first one reserves the greeting.
 *
 * @param int      $user_id User ID.
 * @param int|null $now     Current Unix time (for tests).
 * @return string|null The reserved bucket, or null.
 */
function mpu_return_greeting_record_visit( $user_id, $now = null ) {
	$user_id = (int) $user_id;
	if ( $user_id <= 0 ) {
		return null;
	}
	$now  = null === $now ? time() : (int) $now;
	$last = (int) get_user_meta( $user_id, MPU_RETURN_GREETING_LAST_VISIT_META, true );

	if ( $last <= 0 ) {
		update_user_meta( $user_id, MPU_RETURN_GREETING_LAST_VISIT_META, (string) $now );
		return null;
	}
	if ( $now - $last < MPU_RETURN_GREETING_WRITE_INTERVAL ) {
		return null;
	}
	if ( ! update_user_meta( $user_id, MPU_RETURN_GREETING_LAST_VISIT_META, (string) $now, (string) $last ) ) {
		return null; // Another request replaced it first.
	}

	$days   = (int) floor( ( $now - $last ) / DAY_IN_SECONDS );
	$bucket = mpu_return_greeting_bucket_for_days( $days );
	if ( null !== $bucket ) {
		update_user_meta( $user_id, MPU_RETURN_GREETING_PENDING_META, $bucket . '|' . $days . '|' . $now );
	}
	return $bucket;
}

/**
 * Claim the reserved greeting. Only one request can take it.
 *
 * @param int      $user_id User ID.
 * @param int|null $now     Current Unix time (for tests).
 * @return array{bucket: string, days: int}|null
 */
function mpu_return_greeting_claim( $user_id, $now = null ) {
	$user_id = (int) $user_id;
	if ( $user_id <= 0 ) {
		return null;
	}
	$pending = get_user_meta( $user_id, MPU_RETURN_GREETING_PENDING_META, true );
	if ( ! is_string( $pending ) || '' === $pending ) {
		return null;
	}
	if ( ! delete_user_meta( $user_id, MPU_RETURN_GREETING_PENDING_META, $pending ) ) {
		return null; // Another tab claimed it.
	}

	$parts = explode( '|', $pending );
	if ( 3 !== count( $parts ) ) {
		return null;
	}
	list( $bucket, $days, $reserved_at ) = $parts;

	$now = null === $now ? time() : (int) $now;
	if ( $now - (int) $reserved_at > MPU_RETURN_GREETING_PENDING_TTL ) {
		return null;
	}
	if ( ! in_array( $bucket, mpu_return_greeting_buckets(), true ) ) {
		return null;
	}
	return array(
		'bucket' => $bucket,
		'days'   => (int) $days,
	);
}

/**
 * Whether the current admin has a reserved greeting waiting, without claiming it.
 *
 * The front end uses this to hold page-aware talk until the startup line has
 * taken the greeting.
 *
 * @param int|null $now Current Unix time (for tests).
 * @return bool
 */
function mpu_return_greeting_has_pending( $now = null ) {
	if ( ! function_exists( 'mpu_is_admin_audience' ) || ! mpu_is_admin_audience() ) {
		return false;
	}
	$pending = get_user_meta( get_current_user_id(), MPU_RETURN_GREETING_PENDING_META, true );
	if ( ! is_string( $pending ) || '' === $pending ) {
		return false;
	}
	$parts = explode( '|', $pending );
	$now   = null === $now ? time() : (int) $now;
	return 3 === count( $parts ) && $now - (int) $parts[2] <= MPU_RETURN_GREETING_PENDING_TTL;
}

/**
 * Hook: record the admin's front-end page views.
 *
 * @return void
 */
function mpu_return_greeting_track_front_visit() {
	if ( is_admin() || wp_doing_ajax() || is_feed() || is_robots() || is_trackback() ) {
		return;
	}
	if ( ! function_exists( 'mpu_is_admin_audience' ) || ! mpu_is_admin_audience() ) {
		return;
	}
	mpu_return_greeting_record_visit( get_current_user_id() );
}
add_action( 'template_redirect', 'mpu_return_greeting_track_front_visit' );

/**
 * Build the startup stage direction for a claimed return greeting.
 *
 * Reads "greeting_return" from the ghost's dynamics.json. A ghost without the
 * bucket gets no return greeting and the startup line is chosen as usual.
 *
 * @param array       $claim          Result of mpu_return_greeting_claim().
 * @param string|null $personality_id Personality ID.
 * @return string|null
 */
function mpu_return_greeting_instruction( array $claim, $personality_id = null ) {
	if ( ! function_exists( 'mpu_load_personality_dynamic_prompts' ) ) {
		return null;
	}
	return mpu_return_greeting_pick_instruction( mpu_load_personality_dynamic_prompts( $personality_id ), $claim );
}

/**
 * Pick a stage direction for the claimed bucket from a ghost's dynamics.
 *
 * @param array $dynamic Decoded dynamics.json.
 * @param array $claim   Result of mpu_return_greeting_claim().
 * @return string|null
 */
function mpu_return_greeting_pick_instruction( array $dynamic, array $claim ) {
	$directions = $dynamic['greeting_return'][ $claim['bucket'] ] ?? null;
	if ( ! is_array( $directions ) || empty( $directions ) ) {
		return null;
	}
	$days      = (int) $claim['days'];
	$direction = str_replace( '{days_since_visit}', (string) $days, (string) $directions[ array_rand( $directions ) ] );
	return sprintf( '管理人が%d日ぶりにサイトへ戻ってきた。これはその出迎えの第一声。', $days ) . $direction;
}
