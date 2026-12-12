<?php
/**
 * Shared atomic option-backed CAS lock primitive.
 *
 * Uses direct conditional SQL on wp_options (INSERT IGNORE, CAS UPDATE, and
 * conditional DELETE) so parallel PHP workers never race on WordPress
 * add_option()'s check-then-upsert or unconditional delete_option() windows.
 *
 * Used by both MPU_Chat_Lock and Sealed Grimoire dungeon locks/quotas.
 *
 * @package MP_Ukagaka
 * @subpackage Core
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Atomic Compare-And-Swap (CAS) lock helper backed by wp_options.
 */
class MPU_Atomic_Lock {

	/**
	 * Whether a usable $wpdb options table is available for atomic SQL queries.
	 *
	 * @return bool
	 */
	public static function has_wpdb_options(): bool {
		global $wpdb;
		return isset( $wpdb )
			&& is_object( $wpdb )
			&& ! empty( $wpdb->options )
			&& method_exists( $wpdb, 'prepare' )
			&& method_exists( $wpdb, 'query' )
			&& method_exists( $wpdb, 'get_var' );
	}

	/**
	 * Flush WordPress option caches after a direct SQL lock mutation.
	 *
	 * Lock rows are written with autoload = 'no', so they never live in the
	 * alloptions cache; only the single-key and notoptions entries are cleared.
	 *
	 * @param string $option_key Lock option name.
	 * @return void
	 */
	public static function flush_cache( string $option_key ): void {
		if ( function_exists( 'wp_cache_delete' ) ) {
			wp_cache_delete( $option_key, 'options' );
			wp_cache_delete( 'notoptions', 'options' );
		}
	}

	/**
	 * Read the raw stored option value directly from wp_options (bypassing stale caches).
	 *
	 * Returns a raw string in $wpdb mode, or the stored raw value (string or legacy array)
	 * in standalone PHPUnit tests without $wpdb.
	 *
	 * @param string $option_key Lock option name.
	 * @return mixed Raw stored value, or null when absent.
	 */
	public static function read_raw( string $option_key ) {
		if ( self::has_wpdb_options() ) {
			global $wpdb;
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Atomic CAS lock read requires fresh wp_options value.
			$val = $wpdb->get_var(
				$wpdb->prepare(
					"SELECT option_value FROM {$wpdb->options} WHERE option_name = %s LIMIT 1",
					$option_key
				)
			);
			return null === $val ? null : (string) $val;
		}

		$val = get_option( $option_key, null );
		if ( null === $val || false === $val ) {
			return null;
		}
		return $val;
	}

	/**
	 * Decode a raw stored lock payload (JSON string, legacy PHP array, or serialized string).
	 *
	 * @param mixed $raw Raw stored value from read_raw().
	 * @return array|null Decoded associative array, or null if malformed.
	 */
	public static function decode_payload( $raw ): ?array {
		if ( is_array( $raw ) ) {
			return $raw;
		}
		if ( ! is_string( $raw ) || '' === $raw ) {
			return null;
		}
		$decoded = json_decode( $raw, true );
		if ( is_array( $decoded ) ) {
			return $decoded;
		}
		if ( function_exists( 'maybe_unserialize' ) ) {
			$unserialized = maybe_unserialize( $raw );
			if ( is_array( $unserialized ) ) {
				return $unserialized;
			}
		}
		return null;
	}

	/**
	 * Atomically insert a lock row only when absent (INSERT IGNORE, rows_affected === 1).
	 *
	 * @param string $option_key Lock option name.
	 * @param string $raw_value  JSON-encoded lock payload.
	 * @return bool True only if this caller inserted the row.
	 */
	public static function insert_if_absent( string $option_key, string $raw_value ): bool {
		if ( self::has_wpdb_options() ) {
			global $wpdb;
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Atomic INSERT IGNORE lock acquisition on wp_options.
			$rows = $wpdb->query(
				$wpdb->prepare(
					"INSERT IGNORE INTO {$wpdb->options} (option_name, option_value, autoload) VALUES (%s, %s, %s)",
					$option_key,
					$raw_value,
					'no'
				)
			);
			if ( 1 === (int) $rows ) {
				self::flush_cache( $option_key );
				return true;
			}
			return false;
		}
		return (bool) add_option( $option_key, $raw_value, '', 'no' );
	}

	/**
	 * Atomically replace a lock row only if its current stored value equals $expected_raw (CAS UPDATE).
	 *
	 * @param string $option_key   Lock option name.
	 * @param mixed  $expected_raw Exact previous raw value returned by read_raw().
	 * @param string $new_raw      New JSON-encoded lock payload.
	 * @return bool True only if the row matched $expected_raw and was replaced.
	 */
	public static function cas_replace_raw( string $option_key, $expected_raw, string $new_raw ): bool {
		if ( self::has_wpdb_options() ) {
			if ( ! is_string( $expected_raw ) ) {
				return false;
			}
			global $wpdb;
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Atomic CAS UPDATE for expired lock reclamation.
			$rows = $wpdb->query(
				$wpdb->prepare(
					"UPDATE {$wpdb->options} SET option_value = %s WHERE option_name = %s AND option_value = %s",
					$new_raw,
					$option_key,
					$expected_raw
				)
			);
			if ( 1 === (int) $rows ) {
				self::flush_cache( $option_key );
				return true;
			}
			return false;
		}

		$current = self::read_raw( $option_key );
		if ( null === $current || ! self::raw_values_equal( $expected_raw, $current ) ) {
			return false;
		}
		update_option( $option_key, $new_raw, false );
		return true;
	}

	/**
	 * Atomically delete a lock row only if its current stored value equals $expected_raw (conditional DELETE).
	 *
	 * Prevents a delayed owner from deleting a lock reclaimed by a newer owner.
	 *
	 * @param string $option_key   Lock option name.
	 * @param mixed  $expected_raw Exact raw value owned by this caller.
	 * @return bool True only if the owned row was deleted.
	 */
	public static function cas_delete_raw( string $option_key, $expected_raw ): bool {
		if ( self::has_wpdb_options() ) {
			if ( ! is_string( $expected_raw ) ) {
				return false;
			}
			global $wpdb;
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Atomic conditional DELETE for lock release.
			$rows = $wpdb->query(
				$wpdb->prepare(
					"DELETE FROM {$wpdb->options} WHERE option_name = %s AND option_value = %s",
					$option_key,
					$expected_raw
				)
			);
			if ( 1 === (int) $rows ) {
				self::flush_cache( $option_key );
				return true;
			}
			return false;
		}

		$current = self::read_raw( $option_key );
		if ( null === $current || ! self::raw_values_equal( $expected_raw, $current ) ) {
			return false;
		}
		return (bool) delete_option( $option_key );
	}

	/**
	 * Compare two raw values (strings via hash_equals; legacy test arrays via strict equality).
	 *
	 * @param mixed $expected Expected raw value.
	 * @param mixed $actual   Current raw value.
	 * @return bool
	 */
	protected static function raw_values_equal( $expected, $actual ): bool {
		if ( is_string( $expected ) && is_string( $actual ) ) {
			return hash_equals( $expected, $actual );
		}
		return $expected === $actual;
	}

	/**
	 * Whether a decoded lock payload is expired or malformed at $now.
	 *
	 * @param array|null $payload Decoded payload.
	 * @param int        $now     Current UNIX timestamp.
	 * @return bool
	 */
	public static function is_expired_payload( ?array $payload, int $now ): bool {
		if ( ! is_array( $payload ) || ! isset( $payload['expires_at'] ) ) {
			return true;
		}
		return (int) $payload['expires_at'] <= $now;
	}

	/**
	 * Atomically acquire an option-backed lock using INSERT IGNORE and CAS UPDATE reclamation.
	 *
	 * @param string     $option_key       Unique option name.
	 * @param array      $payload          Lock payload (must include 'token' and 'expires_at').
	 * @param int|null   $now              Current UNIX timestamp (defaults to time()).
	 * @param array|null $conflict_payload Output parameter populated with existing payload on conflict.
	 * @return array{raw:string,payload:array}|null Acquired lock handle on success, or null on conflict.
	 */
	public static function acquire( string $option_key, array $payload, ?int $now = null, &$conflict_payload = null ): ?array {
		$conflict_payload = null;
		$now_ts           = null === $now ? time() : $now;
		$raw_payload      = (string) wp_json_encode( $payload );

		if ( self::insert_if_absent( $option_key, $raw_payload ) ) {
			return array(
				'raw'     => $raw_payload,
				'payload' => $payload,
			);
		}

		$raw_existing = self::read_raw( $option_key );
		if ( null === $raw_existing ) {
			// Option disappeared between INSERT IGNORE and SELECT; retry atomic insert once.
			if ( self::insert_if_absent( $option_key, $raw_payload ) ) {
				return array(
					'raw'     => $raw_payload,
					'payload' => $payload,
				);
			}
			$raw_existing = self::read_raw( $option_key );
		}

		if ( null === $raw_existing ) {
			return null;
		}

		$decoded = self::decode_payload( $raw_existing );
		if ( self::is_expired_payload( $decoded, $now_ts ) ) {
			if ( self::cas_replace_raw( $option_key, $raw_existing, $raw_payload ) ) {
				return array(
					'raw'     => $raw_payload,
					'payload' => $payload,
				);
			}
			$latest           = self::read_raw( $option_key );
			$conflict_payload = null !== $latest ? self::decode_payload( $latest ) : null;
			return null;
		}

		$conflict_payload = $decoded;
		return null;
	}

	/**
	 * Release a lock atomically using the exact raw payload returned by acquire().
	 *
	 * @param string $option_key Lock option name.
	 * @param string $owned_raw  Raw JSON payload from acquire()['raw'].
	 * @return bool True only if the owned row was deleted.
	 */
	public static function release_by_raw( string $option_key, string $owned_raw ): bool {
		return self::cas_delete_raw( $option_key, $owned_raw );
	}

	/**
	 * Release a lock atomically when the caller only holds the ownership token.
	 *
	 * Verifies token equality on the freshly read raw row and deletes conditionally by exact
	 * raw option_value so a delayed release can never delete a lock reclaimed by a new owner.
	 *
	 * @param string     $option_key       Lock option name.
	 * @param string     $token            Ownership token.
	 * @param array|null $released_payload Output parameter populated with the released payload.
	 * @return bool True only if the token-matched row was deleted.
	 */
	public static function release_by_token( string $option_key, string $token, &$released_payload = null ): bool {
		$released_payload = null;
		if ( '' === $token ) {
			return false;
		}

		$raw = self::read_raw( $option_key );
		if ( null === $raw ) {
			return false;
		}

		$existing = self::decode_payload( $raw );
		if ( ! is_array( $existing ) || ! isset( $existing['token'] ) || ! hash_equals( (string) $existing['token'], $token ) ) {
			return false;
		}

		if ( self::cas_delete_raw( $option_key, $raw ) ) {
			$released_payload = $existing;
			return true;
		}

		return false;
	}

	/**
	 * Check whether a lock is currently active, conditionally pruning it if expired.
	 *
	 * @param string   $option_key Lock option name.
	 * @param int|null $now        Current UNIX timestamp (defaults to time()).
	 * @return bool
	 */
	public static function is_locked( string $option_key, ?int $now = null ): bool {
		$now_ts = null === $now ? time() : $now;
		$raw    = self::read_raw( $option_key );
		if ( null === $raw ) {
			return false;
		}

		$existing = self::decode_payload( $raw );
		if ( self::is_expired_payload( $existing, $now_ts ) ) {
			self::cas_delete_raw( $option_key, $raw );
			return false;
		}

		return true;
	}
}
