<?php
/**
 * Public aggregate information for the Sealed Grimoire.
 *
 * @package MP_Ukagaka
 * @subpackage REST
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Read-only grimoire reports; never exposes individual visitor records. */
class MPU_REST_Grimoire extends MPU_REST_Base {

	/** Register the public aggregate report. */
	public function register_routes() {
		register_rest_route(
			$this->namespace,
			'/grimoire/pulse',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_pulse' ),
				'permission_callback' => '__return_true',
			)
		);
	}

	/**
	 * Return only counts from public reports or published site content.
	 *
	 * @return WP_REST_Response Aggregate counts, or a rate-limit response.
	 */
	public function get_pulse() {
		$limited = $this->rate_limit( 'grimoire_pulse', 12, 60 );
		if ( null !== $limited ) {
			return $limited;
		}

		$data     = class_exists( 'wp_slimstat' ) ? $this->slimstat_pulse() : $this->site_pulse();
		$response = $this->ok( $data );
		// SlimStat owns its report cache, which can depend on the current viewer.
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Use SlimStat's public live counters, including its own scoped cache.
	 *
	 * @return array Counts, or an unavailable marker when a report fails.
	 */
	protected function slimstat_pulse() {
		$data = array( 'source' => 'slimstat' );
		foreach ( array(
			'online'    => 'users',
			'pages'     => 'pages',
			'countries' => 'countries',
		) as $key => $report ) {
			try {
				$count = $this->normalize_count( do_shortcode( '[slimstat f="live" w="' . $report . '"]' ) );
			} catch ( Throwable $error ) {
				return array( 'source' => 'unavailable' );
			}
			if ( null === $count ) {
				return array( 'source' => 'unavailable' );
			}
			$data[ $key ] = $count;
		}
		return $data;
	}

	/**
	 * Parse a formatted whole count, rejecting errors, HTML and partial numbers.
	 *
	 * @param mixed $value Shortcode result.
	 * @return int|null Nonnegative count, or null for unavailable data.
	 */
	protected function normalize_count( $value ) {
		if ( ! is_string( $value ) ) {
			return null;
		}
		$value = trim( html_entity_decode( $value, ENT_QUOTES, 'UTF-8' ) );
		if ( ! preg_match( '/^(?:[0-9]+|[0-9]{1,3}(?:[,. \x{00A0}\x{202F}][0-9]{3})+)$/u', $value ) ) {
			return null;
		}
		$digits = ltrim( preg_replace( '/[^0-9]/', '', $value ), '0' );
		$max    = (string) PHP_INT_MAX;
		if ( strlen( $digits ) > strlen( $max ) || ( strlen( $digits ) === strlen( $max ) && strcmp( $digits, $max ) > 0 ) ) {
			return null;
		}
		return (int) $digits;
	}

	/**
	 * Cache only identity-independent published site counts for one minute.
	 *
	 * @return array Public counts; -1 days means no unprotected published post.
	 */
	protected function site_pulse() {
		$cache_key = 'mpu_grimoire_site_pulse_v1';
		$data      = get_transient( $cache_key );
		if ( is_array( $data ) ) {
			return $data;
		}

		$posts  = wp_count_posts( 'post' );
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
		$date   = $latest ? strtotime( $latest[0]->post_date_gmt . ' UTC' ) : false;
		$data   = array(
			'source'          => 'site',
			'posts'           => max( 0, (int) ( $posts->publish ?? 0 ) ),
			'comments'        => max(
				0,
				(int) get_comments(
					array(
						'status'      => 'approve',
						'post_status' => 'publish',
						'count'       => true,
					)
				)
			),
			'days_since_post' => false === $date ? -1 : max( 0, (int) floor( ( time() - $date ) / DAY_IN_SECONDS ) ),
		);
		set_transient( $cache_key, $data, MINUTE_IN_SECONDS );
		return $data;
	}
}
