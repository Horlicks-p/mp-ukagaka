<?php
/**
 * Site-wide security broadcast slot.
 *
 * Turnstile, Akismet, Bot Blocker, bot and AI crawler reactions share one
 * slot so that only one of them is spoken per cooldown, across all visitors.
 * The slot is a single wp_options row written with plain SQL: INSERT IGNORE
 * claims it atomically (add_option() falls back to ON DUPLICATE KEY UPDATE,
 * so two requests can both "win"), and reads bypass the options cache so a
 * parallel request's write is seen at once.
 *
 * The row holds "token|expires_at". While a reaction is being generated it
 * expires after LOCK_TTL; once a reaction is spoken it is rewritten to expire
 * after COOLDOWN; if generation fails it is deleted.
 *
 * @package MP_Ukagaka
 * @subpackage Integrations
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Shared cooldown for security reactions.
 */
class MPU_Security_Broadcast {

	const OPTION   = 'mpu_security_broadcast_slot';
	const LOCK_TTL = 180;
	const COOLDOWN = 1800;

	/**
	 * Slot value this request holds, or null.
	 *
	 * @var string|null
	 */
	private static $held = null;

	/**
	 * Whether another request is generating or a reaction was spoken recently.
	 *
	 * @param int|null $now Current Unix time (for tests).
	 * @return bool
	 */
	public static function is_quiet( $now = null ) {
		if ( null !== self::$held ) {
			return false;
		}
		$value = self::read();
		return null !== $value && ! self::expired( $value, $now );
	}

	/**
	 * Take the slot for this request. Repeated calls reuse the held slot.
	 *
	 * @param int|null $now Current Unix time (for tests).
	 * @return bool
	 */
	public static function take( $now = null ) {
		if ( null !== self::$held ) {
			return true;
		}
		$now   = null === $now ? time() : (int) $now;
		$value = self::new_token() . '|' . ( $now + self::LOCK_TTL );
		if ( self::insert( $value ) ) {
			self::$held = $value;
			return true;
		}

		$current = self::read();
		if ( null !== $current && ! self::expired( $current, $now ) ) {
			return false;
		}
		if ( null !== $current ) {
			self::delete( $current ); // Only removes it if nobody replaced it meanwhile.
		}
		if ( self::insert( $value ) ) {
			self::$held = $value;
			return true;
		}
		return false;
	}

	/**
	 * A reaction was spoken: keep the slot for the cooldown.
	 *
	 * @param int|null $now Current Unix time (for tests).
	 * @return void
	 */
	public static function commit( $now = null ) {
		if ( null === self::$held ) {
			return;
		}
		$now   = null === $now ? time() : (int) $now;
		$token = strtok( self::$held, '|' );
		self::replace( self::$held, $token . '|' . ( $now + self::COOLDOWN ) );
		self::$held = null;
	}

	/**
	 * Nothing was spoken: give the slot back.
	 *
	 * @return void
	 */
	public static function release() {
		if ( null === self::$held ) {
			return;
		}
		self::delete( self::$held );
		self::$held = null;
	}

	/**
	 * Whether a slot value has expired.
	 *
	 * @param string   $value Slot value.
	 * @param int|null $now   Current Unix time.
	 * @return bool
	 */
	private static function expired( $value, $now = null ) {
		$now   = null === $now ? time() : (int) $now;
		$parts = explode( '|', (string) $value );
		return ! isset( $parts[1] ) || (int) $parts[1] <= $now;
	}

	/**
	 * Random token for the slot owner.
	 *
	 * @return string
	 */
	private static function new_token() {
		return function_exists( 'wp_generate_uuid4' ) ? wp_generate_uuid4() : bin2hex( random_bytes( 16 ) );
	}

	/**
	 * Insert the row only if it does not exist.
	 *
	 * @param string $value Slot value.
	 * @return bool
	 */
	private static function insert( $value ) {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Atomic claim; the options API cannot express INSERT IGNORE.
		$rows = $wpdb->query(
			$wpdb->prepare(
				"INSERT IGNORE INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, %s, 'no')",
				self::OPTION,
				$value
			)
		);
		return 1 === (int) $rows;
	}

	/**
	 * Read the row, bypassing the options cache.
	 *
	 * @return string|null
	 */
	private static function read() {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Must see other requests' writes, not this request's cache.
		$value = $wpdb->get_var(
			$wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", self::OPTION )
		);
		return null === $value ? null : (string) $value;
	}

	/**
	 * Replace the row only if it still holds the expected value.
	 *
	 * @param string $expected Current value.
	 * @param string $value    New value.
	 * @return bool
	 */
	private static function replace( $expected, $value ) {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Compare-and-swap on the slot row.
		return 1 === (int) $wpdb->update(
			$wpdb->options,
			array( 'option_value' => $value ),
			array(
				'option_name'  => self::OPTION,
				'option_value' => $expected,
			)
		);
	}

	/**
	 * Delete the row only if it still holds the expected value.
	 *
	 * @param string $expected Current value.
	 * @return bool
	 */
	private static function delete( $expected ) {
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Compare-and-delete on the slot row.
		return 1 === (int) $wpdb->delete(
			$wpdb->options,
			array(
				'option_name'  => self::OPTION,
				'option_value' => $expected,
			)
		);
	}
}
