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
		register_rest_route(
			$this->namespace,
			'/grimoire/pulse/reading',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'read_pulse' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'cur_num'  => array(
						'type'    => 'string',
						'default' => '',
					),
					'circuits' => $this->trait_schema(),
					'crystal'  => $this->trait_schema(),
					'casting'  => $this->trait_schema(),
				),
			)
		);
		register_rest_route(
			$this->namespace,
			'/grimoire/dungeon/catalog',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_dungeon_catalog' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'cur_num' => array(
						'type'    => 'string',
						'default' => '',
					),
				),
			)
		);
	}

	/**
	 * Only coarse, predefined device traits may enter the narration prompt.
	 *
	 * @return array REST argument schema.
	 */
	protected function trait_schema() {
		return array(
			'type'    => 'string',
			'enum'    => array( 'low', 'medium', 'high', 'unknown' ),
			'default' => 'unknown',
		);
	}

	/**
	 * Combine character settings with this endpoint's shared data contract.
	 *
	 * @param array  $grimoire Validated character settings.
	 * @param string $language Resolved response language.
	 * @return string System prompt for any character that provides these settings.
	 */
	protected function build_pulse_system( array $grimoire, string $language ): string {
		$rules = <<<'PROMPT'
魔力感知で得た観測を、相手に直接話しかける自然な短い台詞にする。
指定の言語で3〜5文。表、箇条書き、見出し、感情タグは使わない。最後に魔力について短い感想を添える。
observationsはサーバーの確定データ。数値を変えたり足したりしない。0は0と伝え、欠けた情報は推測しない。
source=slimstatのonlineは最近30分の旅人の活動数。「今この瞬間の正確な人数」と断言せず、最近30分ほどの気配として話す。
visits_7dは今日を含む七日間の来訪回数。不重複の人数ではなく、七日間で何回の来訪があったかとして伝える。
top_country_7dは同じ七日間の上位国。観測された国を変えず指定言語で紹介し、nullなら出身地はまだ読めないと言う。
source=siteならposts=公開された記録の冊数、comments=残された言葉の数、days_since_post=最新の記録からの日数（-1は記録なし）だけを語り、旅人数や国名は創作しない。
device_traitsは遊びの粗い印象であり実測値ではない。unknownの特性は省く。名称には語彙設定の同じキーの表現を使う。
circuitsは余裕の印象（low=控えめ、medium=安定、high=余裕がある）。
crystalは容量の印象（low=小ぶり、medium=程よい、high=広々）。
castingは展開の軽さ（low=ゆっくり、medium=落ち着いている、high=軽やか）。
核心数、CPU、RAM、GB、秒数など現実の機器用語や、存在しない具体的数値は出さない。
PROMPT;
		return $grimoire['persona'] . "\n" . $grimoire['pulse']['style'] . "\n" . $rules
			. "\n語彙設定：" . wp_json_encode( $grimoire['pulse']['vocabulary'], JSON_UNESCAPED_UNICODE )
			. "\n言語：" . $language;
	}

	/**
	 * Narrate server-owned observations without chat history or LLM tools.
	 *
	 * @param WP_REST_Request $request REST request with coarse device traits.
	 * @return WP_REST_Response Session error, rate limit, or optional narration.
	 */
	public function read_pulse( WP_REST_Request $request ) {
		$denied = $this->check_session_token( $request );
		if ( null !== $denied ) {
			return $denied;
		}
		$limited = $this->rate_limit( 'grimoire_pulse_reading', 6, 60 );
		if ( null !== $limited ) {
			return $limited;
		}
		$data           = $this->collect_pulse();
		$line           = '';
		$options        = mpu_get_option();
		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$grimoire       = mpu_load_personality_grimoire( $personality_id );
		if ( ! empty( $options['ai_enabled'] ) && ! empty( $grimoire['pulse'] ) && 'unavailable' !== $data['source'] ) {
			$provider = mpu_get_current_provider( $options );
			$api_key  = mpu_get_provider_api_key( $provider, $options );
			if ( 'ollama' === $provider || ! empty( $api_key ) ) {
				$traits = array();
				foreach ( array( 'circuits', 'crystal', 'casting' ) as $key ) {
					$value          = $request->get_param( $key );
					$traits[ $key ] = in_array( $value, $this->trait_schema()['enum'], true ) ? $value : 'unknown';
				}
				$system = $this->build_pulse_system( $grimoire, mpu_resolve_language( $personality_id, $options['ai_language'] ?? '' ) );
				$prompt = wp_json_encode(
					array(
						'observations'  => $data,
						'device_traits' => $traits,
					),
					JSON_UNESCAPED_UNICODE
				);
				$result = mpu_without_llm_tools(
					static function () use ( $provider, $api_key, $system, $prompt, $options ) {
						return mpu_call_ai_api( $provider, $api_key, $system, $prompt, $options['ai_language'] ?? '', $options, 768 );
					}
				);
				if ( ! is_wp_error( $result ) ) {
					$normalized = mpu_normalize_ai_response( $result, $personality_id, array( 'strip_unknown_tags' => true ) );
					$line       = mb_substr( sanitize_textarea_field( $normalized['display_text'] ), 0, 600, 'UTF-8' );
				}
			}
		}
		$response = $this->ok(
			array(
				'line'   => $line,
				'report' => $data,
			)
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Return the public dungeon catalog for the current personality, without server-only prompt hints.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response Public catalog payload, or rate-limit response.
	 */
	public function get_dungeon_catalog( WP_REST_Request $request ) {
		$limited = $this->rate_limit( 'grimoire_dungeon_catalog', 24, 60 );
		if ( null !== $limited ) {
			return $limited;
		}

		$options        = mpu_get_option();
		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$catalog        = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null;
		$raw_lang       = function_exists( 'mpu_resolve_language_code' )
			? mpu_resolve_language_code( $personality_id, $options['ai_language'] ?? '' )
			: 'ja';
		$lang_code      = null !== $catalog && function_exists( 'mpu_dungeon_resolve_effective_language' )
			? mpu_dungeon_resolve_effective_language( $catalog, $raw_lang )
			: ( function_exists( 'mpu_dungeon_normalize_language_code' ) ? mpu_dungeon_normalize_language_code( $raw_lang ) : 'ja' );

		$response = $this->ok(
			array(
				'available'          => null !== $catalog,
				'personality'        => $personality_id,
				'catalog_hash'       => null !== $catalog ? $catalog['catalog_hash'] : '',
				'effective_language' => $lang_code,
				'catalog'            => $catalog,
			)
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Return public counts and the single top-country label, or site observations.
	 *
	 * @return WP_REST_Response Aggregate counts, or a rate-limit response.
	 */
	public function get_pulse() {
		$limited = $this->rate_limit( 'grimoire_pulse', 12, 60 );
		if ( null !== $limited ) {
			return $limited;
		}

		$data     = $this->collect_pulse();
		$response = $this->ok( $data );
		// SlimStat owns its report cache, which can depend on the current viewer.
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Collect fresh observations within the current viewer's reporting scope.
	 *
	 * @return array Aggregate observations.
	 */
	protected function collect_pulse() {
		return class_exists( 'wp_slimstat' ) ? $this->slimstat_pulse() : $this->site_pulse();
	}

	/**
	 * Use SlimStat's public live counters, including its own scoped cache.
	 *
	 * @return array Counts, or an unavailable marker when a report fails.
	 */
	protected function slimstat_pulse() {
		// Same calendar window as SlimStat's "last_7_days": today and six prior days.
		$filters = 'strtotime equals ' . wp_date( 'Y-m-d' ) . '&&&interval equals -7';
		try {
			$online = $this->normalize_count( do_shortcode( '[slimstat f="live" w="users"]' ) );
			$visits = $this->normalize_count( do_shortcode( '[slimstat f="count" w="visit_id"]' . $filters . '[/slimstat]' ) );
		} catch ( Throwable $error ) {
			return array( 'source' => 'unavailable' );
		}
		if ( null === $online || null === $visits ) {
			return array( 'source' => 'unavailable' );
		}
		// The top country is a garnish: an unreadable report leaves the counts intact.
		try {
			$country = $this->normalize_country( do_shortcode( '[slimstat f="top" w="country"]' . $filters . '&&&limit_results equals 1&&&country is_not_equal_to xx[/slimstat]' ) );
		} catch ( Throwable $error ) {
			$country = false;
		}
		$country = false === $country ? null : $country;
		return array(
			'source'         => 'slimstat',
			'online'         => $online,
			'visits_7d'      => $visits,
			'top_country_7d' => $country,
		);
	}

	/**
	 * Extract the one public country label, never return report markup or a list.
	 *
	 * @param mixed $html SlimStat's top-country shortcode output.
	 * @return string|null|false Country label, no observations, or report failure.
	 */
	protected function normalize_country( $html ) {
		if ( ! is_string( $html ) || false !== strpos( $html, '<!--' ) ) {
			return false;
		}
		if ( '' === trim( $html ) ) {
			return null;
		}
		if ( ! preg_match( '/<span\s+class=([\'"])col-country\1\s*>([^<]*)<\/span>/u', $html, $match ) ) {
			return false;
		}
		$country = trim( html_entity_decode( $match[2], ENT_QUOTES, 'UTF-8' ) );
		if ( '' === $country ) {
			return null;
		}
		if ( mb_strlen( $country, 'UTF-8' ) > 80 || preg_match( '/[<>\r\n]/u', $country ) ) {
			return false;
		}
		return sanitize_text_field( $country );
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
