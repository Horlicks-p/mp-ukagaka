<?php
/**
 * Public aggregate information for the Secret Grimoire.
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
		register_rest_route(
			$this->namespace,
			'/grimoire/dungeon/state',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_dungeon_state' ),
				'permission_callback' => array( $this, 'check_admin' ),
				'args'                => array(
					'cur_num' => array(
						'type'    => 'string',
						'default' => '',
					),
				),
			)
		);
		register_rest_route(
			$this->namespace,
			'/grimoire/dungeon/start',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'start_dungeon_run' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'cur_num'             => array(
						'type'    => 'string',
						'default' => '',
					),
					'region_id'           => array(
						'type'     => 'string',
						'required' => true,
					),
					'gold'                => array(
						'type'    => 'integer',
						'minimum' => 0,
						'maximum' => 1000000,
					),
					'exp'                 => array(
						'type'    => 'integer',
						'minimum' => 0,
						'maximum' => 100000000,
					),
					'owned_spells'        => array(
						'type'    => 'array',
						'default' => array(),
					),
					'completed_landmarks' => array(
						'type'    => 'array',
						'default' => array(),
					),
					'defeated_enemies'    => array(
						'type'    => 'array',
						'default' => array(),
					),
				),
			)
		);
		register_rest_route(
			$this->namespace,
			'/grimoire/progress',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'settle_dungeon_progress' ),
				'permission_callback' => array( $this, 'check_admin' ),
				'args'                => array(
					'cur_num'   => array(
						'type'    => 'string',
						'default' => '',
					),
					'run_token' => array(
						'type'     => 'string',
						'required' => true,
					),
					'steps_log' => array(
						'type'     => 'array',
						'required' => true,
					),
					'reason'    => array(
						'type'    => 'string',
						'default' => 'complete',
					),
				),
			)
		);
		register_rest_route(
			$this->namespace,
			'/grimoire/titles/ack',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'ack_grimoire_titles' ),
				'permission_callback' => array( $this, 'check_admin' ),
				'args'                => array(
					'cur_num'   => array(
						'type'    => 'string',
						'default' => '',
					),
					'title_ids' => array(
						'type'     => 'array',
						'required' => true,
					),
				),
			)
		);
		register_rest_route(
			$this->namespace,
			'/grimoire/narrate',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'narrate_dungeon_step' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'run_token'    => array(
						'type'     => 'string',
						'required' => true,
					),
					'step_index'   => array(
						'type'     => 'integer',
						'required' => true,
						'minimum'  => 0,
						'maximum'  => 40,
					),
					'steps_log'    => array(
						'type'     => 'array',
						'required' => true,
					),
					'node_id'      => array(
						'type' => 'string',
					),
					'encounter_id' => array(
						'type' => 'string',
					),
					'outcome_id'   => array(
						'type' => 'string',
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

		$available = null !== $catalog && $this->is_dungeon_enabled( $options );
		$response  = $this->ok(
			array(
				'available'          => $available,
				'personality'        => $personality_id,
				'catalog_hash'       => $available ? $catalog['catalog_hash'] : '',
				'effective_language' => $lang_code,
				'catalog'            => $available ? $catalog : null,
			)
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Return a REST error response with Cache-Control: no-store.
	 *
	 * @param string $code    Machine-readable error code.
	 * @param string $message Error message.
	 * @param int    $status  HTTP status code.
	 * @return WP_REST_Response
	 */
	protected function no_store_error( string $code, string $message, int $status = 400 ): WP_REST_Response {
		$response = new WP_REST_Response(
			array(
				'code'    => $code,
				'message' => $message,
			),
			$status
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Whether dungeon exploration is enabled in plugin options (defaults to true).
	 *
	 * @param array $options Plugin options.
	 * @return bool
	 */
	protected function is_dungeon_enabled( array $options ): bool {
		return ! array_key_exists( 'grimoire_dungeon_enabled', $options ) || ! empty( $options['grimoire_dungeon_enabled'] );
	}

	/**
	 * Whether dungeon LLM narration is enabled and backed by a configured provider + character settings.
	 *
	 * @param array      $options  Plugin options.
	 * @param array|null $grimoire Validated grimoire.json settings.
	 * @return bool
	 */
	protected function is_dungeon_llm_ready( array $options, $grimoire ): bool {
		if ( ! $this->is_dungeon_enabled( $options ) ) {
			return false;
		}
		if ( array_key_exists( 'grimoire_dungeon_llm_enabled', $options ) && empty( $options['grimoire_dungeon_llm_enabled'] ) ) {
			return false;
		}
		if ( empty( $options['ai_enabled'] ) || empty( $grimoire['persona'] ) ) {
			return false;
		}
		if ( ! function_exists( 'mpu_get_current_provider' ) || ! function_exists( 'mpu_get_provider_api_key' ) ) {
			return false;
		}
		$provider = mpu_get_current_provider( $options );
		$api_key  = mpu_get_provider_api_key( $provider, $options );
		return 'ollama' === $provider || ! empty( $api_key );
	}

	/**
	 * Resolve Phase 4B dungeon LLM quota settings from plugin options.
	 *
	 * @param array $options Plugin options.
	 * @return array
	 */
	protected function get_dungeon_quota_config( array $options ): array {
		$daily_runs = isset( $options['grimoire_dungeon_daily_llm_runs'] )
			? (int) $options['grimoire_dungeon_daily_llm_runs']
			: 3;
		$site_daily = isset( $options['grimoire_dungeon_site_daily_llm_cap'] )
			? (int) $options['grimoire_dungeon_site_daily_llm_cap']
			: 100;
		$conc_cap   = isset( $options['grimoire_dungeon_site_concurrency_cap'] )
			? (int) $options['grimoire_dungeon_site_concurrency_cap']
			: 2;
		$admin_free = ! array_key_exists( 'grimoire_dungeon_admin_unlimited', $options )
			|| ! empty( $options['grimoire_dungeon_admin_unlimited'] );
		$timeout    = 8;
		if ( function_exists( 'apply_filters' ) ) {
			$timeout = (int) apply_filters( 'mpu_grimoire_dungeon_llm_timeout', $timeout, $options );
		}

		return array(
			'daily_llm_runs'       => max( 0, min( 20, $daily_runs ) ),
			'admin_unlimited'      => $admin_free,
			'site_daily_llm_cap'   => max( 0, min( 10000, $site_daily ) ),
			'site_concurrency_cap' => max( 1, min( 20, $conc_cap ) ),
			'llm_timeout'          => max( 1, min( 30, $timeout ) ),
		);
	}

	/**
	 * Current date key in WordPress site timezone.
	 *
	 * @return string YYYY-MM-DD
	 */
	protected function dungeon_today_key(): string {
		return function_exists( 'wp_date' ) ? wp_date( 'Y-m-d' ) : gmdate( 'Y-m-d' );
	}

	/**
	 * Return remaining site-wide daily dungeon LLM narrations (for Phase 5A admin card).
	 *
	 * @param array|null $options Optional plugin options.
	 * @return array{cap:int,used:int,remaining:int}
	 */
	public static function get_dungeon_site_daily_quota_status( $options = null ): array {
		$opts   = is_array( $options ) ? $options : ( function_exists( 'mpu_get_option' ) ? mpu_get_option() : array() );
		$cap    = isset( $opts['grimoire_dungeon_site_daily_llm_cap'] )
			? max( 0, min( 10000, (int) $opts['grimoire_dungeon_site_daily_llm_cap'] ) )
			: 100;
		$today  = function_exists( 'wp_date' ) ? wp_date( 'Y-m-d' ) : gmdate( 'Y-m-d' );
		$used   = max( 0, (int) get_transient( 'mpu_dng_siteday_' . $today ) );
		$remain = max( 0, $cap - $used );
		return array(
			'cap'       => $cap,
			'used'      => $used,
			'remaining' => $remain,
		);
	}

	/**
	 * Generate a cryptographically random uint32 seed for a new run.
	 *
	 * @return int Unsigned 32-bit integer.
	 */
	protected function generate_dungeon_seed(): int {
		try {
			$seed = random_int( 0, 0xFFFFFFFF );
		} catch ( Exception $e ) {
			$seed = (int) wp_rand( 0, 0x7FFFFFFF );
		}
		if ( function_exists( 'apply_filters' ) ) {
			$seed = (int) apply_filters( 'mpu_grimoire_dungeon_start_seed', $seed );
		}
		return $seed & 0xFFFFFFFF;
	}

	/**
	 * Whether the request comes from a logged-in administrator with a valid wp_rest nonce.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return bool
	 */
	protected function has_valid_admin_rest_nonce( WP_REST_Request $request ): bool {
		if ( ! is_user_logged_in() || ! current_user_can( 'manage_options' ) ) {
			return false;
		}
		$header_nonce = (string) $request->get_header( 'X-WP-Nonce' );
		$nonce        = trim( '' !== $header_nonce ? $header_nonce : (string) $request->get_param( '_wpnonce' ) );
		if ( '' === $nonce ) {
			return false;
		}
		return function_exists( 'wp_verify_nonce' ) && false !== wp_verify_nonce( $nonce, 'wp_rest' );
	}

	/**
	 * Enforce manage_options and a valid WP REST nonce for admin-only grimoire endpoints.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response|null Error response with no-store, or null when authorized.
	 */
	protected function require_admin_with_nonce( WP_REST_Request $request ): ?WP_REST_Response {
		if ( ! is_user_logged_in() ) {
			return $this->no_store_error( 'rest_not_logged_in', __( '先にログインしてください', 'mp-ukagaka' ), 401 );
		}
		if ( ! current_user_can( 'manage_options' ) ) {
			return $this->no_store_error( 'rest_forbidden', __( '権限が不足しています', 'mp-ukagaka' ), 403 );
		}
		if ( ! $this->has_valid_admin_rest_nonce( $request ) ) {
			return $this->no_store_error( 'rest_cookie_invalid_nonce', __( 'セキュリティ検証に失敗しました。ページを再読み込みしてください。', 'mp-ukagaka' ), 403 );
		}
		return null;
	}

	/**
	 * Return the logged-in administrator's official dungeon state (separate from public catalog).
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response
	 */
	public function get_dungeon_state( WP_REST_Request $request ) {
		$denied = $this->require_admin_with_nonce( $request );
		if ( null !== $denied ) {
			return $denied;
		}
		$limited = $this->rate_limit( 'grimoire_dungeon_state', 30, 60 );
		if ( null !== $limited ) {
			$limited->header( 'Cache-Control', 'no-store' );
			return $limited;
		}

		$options        = mpu_get_option();
		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$catalog        = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null;
		if ( null === $catalog || ! function_exists( 'mpu_grimoire_format_client_state' ) ) {
			return $this->no_store_error( 'dungeon_unavailable', 'Dungeon catalog is unavailable for this personality.', 404 );
		}

		$user_id = get_current_user_id();
		if ( function_exists( 'mpu_grimoire_refresh_user_meta_cache' ) ) {
			mpu_grimoire_refresh_user_meta_cache( $user_id );
		}
		$state    = mpu_grimoire_format_client_state( $user_id, $catalog );
		$response = $this->ok(
			array(
				'available' => true,
				'state'     => $state,
			)
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Issue a run token for visitors (stateless HMAC) or logged-in admins (official snapshot + active_run_id).
	 *
	 * Official admin /start works regardless of whether LLM narration is enabled (Spec §5.2 #3).
	 * Visitor /start never writes visitor records to the database.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response
	 */
	public function start_dungeon_run( WP_REST_Request $request ) {
		$denied = $this->check_session_token( $request );
		if ( null !== $denied ) {
			$denied->header( 'Cache-Control', 'no-store' );
			return $denied;
		}
		$limited = $this->rate_limit( 'grimoire_dungeon_start', 20, 60 );
		if ( null !== $limited ) {
			$limited->header( 'Cache-Control', 'no-store' );
			return $limited;
		}

		$options = mpu_get_option();
		if ( ! $this->is_dungeon_enabled( $options ) ) {
			return $this->no_store_error( 'dungeon_disabled', 'Dungeon exploration is disabled.', 403 );
		}

		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$catalog        = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null;
		if ( null === $catalog ) {
			return $this->no_store_error( 'dungeon_unavailable', 'Dungeon catalog is unavailable for this personality.', 404 );
		}

		$region_id          = (string) $request->get_param( 'region_id' );
		$seed               = $this->generate_dungeon_seed();
		$is_official        = $this->has_valid_admin_rest_nonce( $request ) && function_exists( 'mpu_grimoire_start_official_run' );
		$official_state     = null;
		$quiz               = null;
		$extra_token_claims = array();

		if ( function_exists( 'mpu_dungeon_region_has_quiz_event' )
			&& function_exists( 'mpu_dungeon_generate_site_quiz' )
			&& mpu_dungeon_region_has_quiz_event( $catalog, $region_id ) ) {
			$quiz = mpu_dungeon_generate_site_quiz( $seed );
			if ( null !== $quiz ) {
				$extra_token_claims['quiz_answer'] = $quiz['correct_choice'];
			}
		}

		if ( $is_official ) {
			$issued = mpu_grimoire_start_official_run( get_current_user_id(), $catalog, $region_id, $seed, 2 * HOUR_IN_SECONDS, null, $extra_token_claims );
			if ( is_wp_error( $issued ) ) {
				$status = 'region_locked' === $issued->get_error_code() ? 403 : ( 'progress_busy' === $issued->get_error_code() ? 409 : 400 );
				return $this->no_store_error( $issued->get_error_code(), $issued->get_error_message(), $status );
			}
			$official_state = $issued['state'] ?? null;
		} else {
			$raw_gold      = $request->get_param( 'gold' );
			$raw_exp       = $request->get_param( 'exp' );
			$raw_spells    = $request->get_param( 'owned_spells' );
			$raw_landmarks = $request->get_param( 'completed_landmarks' );
			$raw_defeated  = $request->get_param( 'defeated_enemies' );
			$initial_state = array(
				'gold'                => null !== $raw_gold ? (int) $raw_gold : $catalog['initial_gold'],
				'exp'                 => null !== $raw_exp ? (int) $raw_exp : 0,
				'folk_spells'         => is_array( $raw_spells ) ? $raw_spells : array(),
				'completed_landmarks' => is_array( $raw_landmarks ) ? $raw_landmarks : array(),
				'defeated_enemies'    => is_array( $raw_defeated ) ? $raw_defeated : array(),
			);
			$issued        = mpu_dungeon_issue_run_token( $catalog, $region_id, $seed, $initial_state, 2 * HOUR_IN_SECONDS, null, $extra_token_claims );
			if ( is_wp_error( $issued ) ) {
				return $this->no_store_error( $issued->get_error_code(), $issued->get_error_message(), 400 );
			}
		}

		$raw_lang       = function_exists( 'mpu_resolve_language_code' )
			? mpu_resolve_language_code( $personality_id, $options['ai_language'] ?? '' )
			: 'ja';
		$effective_lang = mpu_dungeon_resolve_effective_language( $catalog, $raw_lang );
		$grimoire       = function_exists( 'mpu_load_personality_grimoire' ) ? mpu_load_personality_grimoire( $personality_id ) : null;

		$payload = array(
			'official'           => $is_official,
			'run_id'             => $issued['run_id'],
			'run_token'          => $issued['run_token'],
			'seed'               => $issued['seed'],
			'region_id'          => $region_id,
			'catalog_hash'       => $catalog['catalog_hash'],
			'effective_language' => $effective_lang,
			'llm_enabled'        => $this->is_dungeon_llm_ready( $options, $grimoire ),
			'expires_at'         => $issued['expires_at'],
			'initial_state'      => $issued['payload']['initial_state'],
		);
		if ( null !== $official_state ) {
			$payload['state'] = $official_state;
		}
		if ( null !== $quiz ) {
			$payload['quiz'] = $quiz;
		}

		$response = $this->ok( $payload );
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Verify, deterministically replay, and settle an official administrator dungeon run (Spec §5.2).
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response
	 */
	public function settle_dungeon_progress( WP_REST_Request $request ) {
		$denied = $this->require_admin_with_nonce( $request );
		if ( null !== $denied ) {
			return $denied;
		}
		$limited = $this->rate_limit( 'grimoire_dungeon_progress', 30, 60 );
		if ( null !== $limited ) {
			$limited->header( 'Cache-Control', 'no-store' );
			return $limited;
		}

		$options        = mpu_get_option();
		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$catalog        = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null;
		if ( null === $catalog || ! function_exists( 'mpu_grimoire_settle_official_run' ) ) {
			return $this->no_store_error( 'dungeon_unavailable', 'Dungeon catalog is unavailable for this personality.', 404 );
		}

		$run_token = (string) $request->get_param( 'run_token' );
		$steps_log = $request->get_param( 'steps_log' );
		$reason    = (string) ( $request->get_param( 'reason' ) ?? 'complete' );
		if ( ! is_array( $steps_log ) ) {
			return $this->no_store_error( 'invalid_step', 'steps_log must be an array.', 400 );
		}

		$result = mpu_grimoire_settle_official_run(
			get_current_user_id(),
			$catalog,
			$run_token,
			$steps_log,
			$reason
		);
		if ( is_wp_error( $result ) ) {
			$err_data = $result->get_error_data();
			$status   = is_array( $err_data ) && isset( $err_data['status'] ) ? (int) $err_data['status'] : 400;
			return $this->no_store_error( $result->get_error_code(), $result->get_error_message(), $status );
		}

		$response = $this->ok( $result );
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Acknowledge announced administrator titles to remove them from pending_announcements (Spec §5.4.2).
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response
	 */
	public function ack_grimoire_titles( WP_REST_Request $request ) {
		$denied = $this->require_admin_with_nonce( $request );
		if ( null !== $denied ) {
			return $denied;
		}
		$limited = $this->rate_limit( 'grimoire_titles_ack', 30, 60 );
		if ( null !== $limited ) {
			$limited->header( 'Cache-Control', 'no-store' );
			return $limited;
		}

		$title_ids = $request->get_param( 'title_ids' );
		if ( ! is_array( $title_ids ) || count( $title_ids ) > 50 ) {
			return $this->no_store_error( 'invalid_title_ids', 'title_ids must be an array.', 400 );
		}
		$clean_ids = array();
		foreach ( $title_ids as $tid ) {
			if ( is_string( $tid ) && '' !== $tid ) {
				$clean_ids[] = $tid;
			}
		}

		if ( ! function_exists( 'mpu_grimoire_ack_title_announcements' ) ) {
			return $this->no_store_error( 'titles_unavailable', 'Title acknowledgment is unavailable.', 404 );
		}

		$options        = mpu_get_option();
		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$remaining      = mpu_grimoire_ack_title_announcements( get_current_user_id(), $personality_id, $clean_ids );
		if ( is_wp_error( $remaining ) ) {
			$err_data = $remaining->get_error_data();
			$status   = is_array( $err_data ) && isset( $err_data['status'] ) ? (int) $err_data['status'] : 400;
			return $this->no_store_error( $remaining->get_error_code(), $remaining->get_error_message(), $status );
		}

		$response = $this->ok(
			array(
				'ok'        => true,
				'remaining' => $remaining,
			)
		);
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Build the system prompt for dungeon narration (Spec §3.4, §4 & Phase 6C §8).
	 *
	 * Combines character persona and optional dungeon.style from grimoire.json with
	 * the shared anti-hallucination output contract, plus targeted guardrails for elite events.
	 *
	 * @param array      $grimoire         Validated grimoire.json settings.
	 * @param string     $language_display Human-readable language name derived from effective_language.
	 * @param array|null $step_ctx         Optional resolved step context for step-specific guardrails.
	 * @return string
	 */
	protected function build_dungeon_system( array $grimoire, string $language_display, ?array $step_ctx = null ): string {
		$rules            = <<<'PROMPT'
迷宮探索で起きた結果に対して、相手に直接話しかける自然な短い感想を返す。
指定の言語で1〜2文、80文字程度以内。表、箇条書き、見出し、コードブロック、感情タグは使わない。
event_factsはサーバーの確定結果。記載されていない金貨・経験値・魔法名・宝箱の中身・登場人物を創作したり、数値を変えたりしない。
未確認の先の階や未知の宝箱の中身は語らない。
PROMPT;
		$elite_guardrails = '';
		if ( is_array( $step_ctx ) && 'elite' === ( $step_ctx['step_kind'] ?? '' ) ) {
			$guard_lines = array();
			if ( 'replica' === ( $step_ctx['elite_kind'] ?? '' ) ) {
				$guard_lines[] = '相手は水鏡の魔法によって現れたフリーレン自身の複製体であり、「残響」や「記憶の残響」とは決して呼ばない。複製体は言葉を発しない。';
			} else {
				$guard_lines[] = '相手は迷宮の古代魔法が再現した「記憶の残響」であり、本人の復活ではない。本人復活や原作の歴史改変のように語らない。';
			}
			if ( 'rescued' === ( $step_ctx['outcome_id'] ?? '' ) ) {
				$guard_lines[] = 'outcomeがrescuedの場面では、敵は倒しておらず、この回の探索はここで終わりとなる。同行者を守るためフリーレンが主導して落ち着いて撤退させた場面であり、フリーレン自身が敗北・苦戦・力負けしたようには決して描かない。';
			} else {
				$guard_lines[] = 'outcomeがvictoryの場面では、同行者の成長や落ち着いた連携を淡々とねぎらう。first_clearがtrueなら初討伐への静かな労いを、falseなら再戦を落ち着いて振り返る一言を添える。';
			}
			$guard_lines[]    = 'この場に居合わせているのは相手（同行者）とフリーレンの二人だけ。loreやscene_hintに出てくる他の人物（フェルン、アイゼン、シュタルクなど）は過去の話であり、今この場にはいない。';
			$guard_lines[]    = 'レベルや経験値などのゲーム数値には一切触れない。';
			$elite_guardrails = implode( "\n", $guard_lines );
		}
		$style = $grimoire['dungeon']['style'] ?? '';
		$parts = array_values(
			array_filter(
				array( $grimoire['persona'] ?? '', $style, $rules, $elite_guardrails ),
				static function ( $item ) {
					return is_string( $item ) && '' !== trim( $item );
				}
			)
		);
		return implode( "\n", $parts ) . "\n言語：" . $language_display;
	}

	/**
	 * Validate and sanitize a dungeon LLM narration line; returns empty string to trigger fallback.
	 *
	 * @param string $raw_text       Raw provider text.
	 * @param string $personality_id Personality ID for tag normalization.
	 * @return string Sanitized short narration, or empty string if output violates contract.
	 */
	protected function sanitize_dungeon_narration( string $raw_text, string $personality_id ): string {
		$text = $raw_text;
		if ( function_exists( 'mpu_normalize_ai_response' ) ) {
			$normalized = mpu_normalize_ai_response( $raw_text, $personality_id, array( 'strip_unknown_tags' => true ) );
			$text       = (string) ( $normalized['display_text'] ?? '' );
		}
		$text = trim( $text );
		if ( '' === $text ) {
			return '';
		}
		// Reject markup, code blocks, markdown headings, tables, or bullet lists.
		if ( false !== strpos( $text, '```' ) || false !== strpbrk( $text, '<>' ) ) {
			return '';
		}
		if ( preg_match( '/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+\.\s+)/mu', $text ) || preg_match( '/\|\s*-{2,}\s*\|/u', $text ) ) {
			return '';
		}
		$text = preg_replace( '/\s*\R+\s*/u', ' ', $text );
		$text = trim( sanitize_text_field( (string) $text ) );
		if ( '' === $text || mb_strlen( $text, 'UTF-8' ) > 240 ) {
			return '';
		}
		return $text;
	}

	/**
	 * Atomically acquire an option-backed lock via the shared MPU_Atomic_Lock SQL CAS helper.
	 *
	 * @param string $option_key Unique option name (prefixed with mpu_dng_lock_).
	 * @param int    $ttl        Lock lifetime in seconds.
	 * @param int    $now        Current UNIX timestamp.
	 * @return string|null Owned raw JSON payload on success (pass back to release), or null if held.
	 */
	protected function acquire_atomic_option_lock( string $option_key, int $ttl, int $now ): ?string {
		try {
			$token = bin2hex( random_bytes( 12 ) );
		} catch ( Exception $e ) {
			$token = md5( uniqid( 'mpu_dl_', true ) );
		}
		$acquired = MPU_Atomic_Lock::acquire(
			$option_key,
			array(
				'token'      => $token,
				'expires_at' => $now + max( 1, $ttl ),
			),
			$now
		);
		return null !== $acquired ? $acquired['raw'] : null;
	}

	/**
	 * Release an option-backed lock atomically via the shared MPU_Atomic_Lock SQL CAS helper.
	 *
	 * @param string $option_key Lock option name.
	 * @param string $owned_raw  Raw JSON payload returned by acquire_atomic_option_lock().
	 * @return void
	 */
	protected function release_atomic_option_lock( string $option_key, string $owned_raw ): void {
		MPU_Atomic_Lock::release_by_raw( $option_key, $owned_raw );
	}

	/**
	 * Acquire a short critical-section mutex protecting daily quota and admission updates.
	 *
	 * Never held across slow external LLM HTTP calls; held only for sub-millisecond state checks.
	 *
	 * @param int $now Current UNIX timestamp.
	 * @return string|null Mutex token, or null if contention persisted beyond brief retry window.
	 */
	protected function acquire_quota_mutex( int $now ): ?string {
		$key = 'mpu_dng_lock_quota';
		for ( $attempt = 0; $attempt < 15; $attempt++ ) {
			$token = $this->acquire_atomic_option_lock( $key, 5, $now );
			if ( null !== $token ) {
				return $token;
			}
			usleep( 10000 );
			$now = time();
		}
		return null;
	}

	/**
	 * Release the short quota critical-section mutex.
	 *
	 * @param string $token Mutex token returned by acquire_quota_mutex().
	 * @return void
	 */
	protected function release_quota_mutex( string $token ): void {
		$this->release_atomic_option_lock( 'mpu_dng_lock_quota', $token );
	}

	/**
	 * Acquire a per-run in-flight lock (max 1 active narration per run_id).
	 *
	 * @param string $run_id     Run identifier.
	 * @param int    $lease_ttl  Expiry seconds (timeout + 5s margin).
	 * @param int    $now        Current UNIX timestamp.
	 * @return string|null Acquired lease token, or null if run already has an active request.
	 */
	protected function acquire_run_inflight_lock( string $run_id, int $lease_ttl, int $now ): ?string {
		return $this->acquire_atomic_option_lock( 'mpu_dng_lock_run_' . md5( $run_id ), $lease_ttl, $now );
	}

	/**
	 * Release a per-run in-flight lock if still owned by $token.
	 *
	 * @param string $run_id Run identifier.
	 * @param string $token  Lease token returned by acquire_run_inflight_lock().
	 * @return void
	 */
	protected function release_run_inflight_lock( string $run_id, string $token ): void {
		$this->release_atomic_option_lock( 'mpu_dng_lock_run_' . md5( $run_id ), $token );
	}

	/**
	 * Acquire a self-healing site-wide concurrency lease using numbered atomic slot options (Spec §4).
	 *
	 * Each slot is an independent wp_options row claimed atomically via add_option().
	 * Expired slots (e.g. from PHP timeout or fatal error) are automatically reclaimed.
	 *
	 * @param int $cap       Max concurrent site-wide dungeon LLM calls.
	 * @param int $lease_ttl Lease duration in seconds (timeout + 5s margin).
	 * @param int $now       Current UNIX timestamp.
	 * @return array{key:string,token:string}|null Acquired slot lease, or null when at capacity.
	 */
	protected function acquire_site_concurrency_lease( int $cap, int $lease_ttl, int $now ): ?array {
		for ( $slot = 0; $slot < $cap; $slot++ ) {
			$key   = 'mpu_dng_lock_slot_' . $slot;
			$token = $this->acquire_atomic_option_lock( $key, $lease_ttl, $now );
			if ( null !== $token ) {
				return array(
					'key'   => $key,
					'token' => $token,
				);
			}
		}
		return null;
	}

	/**
	 * Release a numbered site-wide concurrency slot lease.
	 *
	 * @param array{key:string,token:string} $lease Lease returned by acquire_site_concurrency_lease().
	 * @return void
	 */
	protected function release_site_concurrency_lease( array $lease ): void {
		$this->release_atomic_option_lock( $lease['key'], $lease['token'] );
	}

	/**
	 * Read a cached step narration outcome (covering both successful lines and cached failures).
	 *
	 * @param string $step_cache_id Transient cache key for (run_id, node_id).
	 * @return WP_REST_Response|null Cached response if this step was already attempted.
	 */
	protected function read_cached_step_narration( string $step_cache_id ): ?WP_REST_Response {
		$cached = get_transient( $step_cache_id );
		if ( is_array( $cached ) && array_key_exists( 'line', $cached ) ) {
			$cached_line   = is_string( $cached['line'] ) ? $cached['line'] : '';
			$cached_reason = '' !== $cached_line ? 'cached' : (string) ( $cached['reason'] ?? 'cached_fallback' );
			$res           = $this->ok(
				array(
					'line'   => $cached_line,
					'cached' => true,
					'reason' => $cached_reason,
				)
			);
			$res->header( 'Cache-Control', 'no-store' );
			return $res;
		}
		if ( is_string( $cached ) && '' !== $cached ) {
			$res = $this->ok(
				array(
					'line'   => $cached,
					'cached' => true,
					'reason' => 'cached',
				)
			);
			$res->header( 'Cache-Control', 'no-store' );
			return $res;
		}
		return null;
	}

	/**
	 * Invoke the configured LLM provider with tools disabled and a strict short HTTP timeout.
	 *
	 * @param array  $options        Plugin options.
	 * @param string $system         System prompt.
	 * @param string $user_prompt    Structured JSON event facts.
	 * @param string $effective_lang Effective catalog language code.
	 * @param int    $timeout        Max HTTP timeout in seconds.
	 * @return string|WP_Error
	 */
	protected function call_dungeon_llm( array $options, string $system, string $user_prompt, string $effective_lang, int $timeout ) {
		$provider = mpu_get_current_provider( $options );
		$api_key  = mpu_get_provider_api_key( $provider, $options );
		$cap_fn   = static function ( $args ) use ( $timeout ) {
			if ( is_array( $args ) ) {
				$args['timeout'] = isset( $args['timeout'] ) ? min( (int) $args['timeout'], $timeout ) : $timeout;
			}
			return $args;
		};

		if ( function_exists( 'add_filter' ) ) {
			add_filter( 'http_request_args', $cap_fn, 999 );
		}
		try {
			$invoke = static function () use ( $provider, $api_key, $system, $user_prompt, $effective_lang, $options ) {
				return mpu_call_ai_api( $provider, $api_key, $system, $user_prompt, $effective_lang, $options, 220 );
			};
			if ( function_exists( 'mpu_without_llm_tools' ) ) {
				return mpu_without_llm_tools( $invoke );
			}
			return $invoke();
		} finally {
			if ( function_exists( 'remove_filter' ) ) {
				remove_filter( 'http_request_args', $cap_fn, 999 );
			}
		}
	}

	/**
	 * Generate a short LLM reaction for a verified dungeon step outcome (Spec §4).
	 *
	 * Replays steps_log[0..step_index] with the signed run_token seed, enforces step dedup,
	 * visitor daily run quota, site-wide daily cap, per-run lock, and self-healing site
	 * concurrency lease, and falls back cleanly (line: '') on any limit/timeout/format error.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response
	 */
	public function narrate_dungeon_step( WP_REST_Request $request ) {
		$denied = $this->check_session_token( $request );
		if ( null !== $denied ) {
			$denied->header( 'Cache-Control', 'no-store' );
			return $denied;
		}
		$limited = $this->rate_limit( 'grimoire_dungeon_narrate', 20, 60 );
		if ( null !== $limited ) {
			$limited->header( 'Cache-Control', 'no-store' );
			return $limited;
		}

		$run_token = (string) $request->get_param( 'run_token' );
		$now       = time();
		$payload   = mpu_dungeon_verify_run_token( $run_token, array( 'now' => $now ) );
		if ( is_wp_error( $payload ) ) {
			return $this->no_store_error( $payload->get_error_code(), $payload->get_error_message(), 400 );
		}

		$personality_id  = $payload['personality'];
		$private_catalog = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, true ) : null;
		if ( null === $private_catalog ) {
			return $this->no_store_error( 'dungeon_unavailable', 'Dungeon catalog is unavailable.', 404 );
		}
		if ( ! hash_equals( $private_catalog['catalog_hash'], $payload['catalog_hash'] ) ) {
			return $this->no_store_error( 'catalog_mismatch', 'Dungeon catalog has changed since run start.', 400 );
		}

		$options        = mpu_get_option();
		$raw_lang       = function_exists( 'mpu_resolve_language_code' )
			? mpu_resolve_language_code( $personality_id, $options['ai_language'] ?? '' )
			: 'ja';
		$effective_lang = mpu_dungeon_resolve_effective_language( $private_catalog, $raw_lang );

		$step_index = (int) $request->get_param( 'step_index' );
		$steps_log  = $request->get_param( 'steps_log' );
		if ( ! is_array( $steps_log ) ) {
			return $this->no_store_error( 'invalid_step', 'steps_log must be an array.', 400 );
		}

		$initial_state = is_array( $payload['initial_state'] ?? null ) ? $payload['initial_state'] : array();
		$run_context   = array(
			'quiz_answer' => $payload['quiz_answer'] ?? null,
		);
		$step_ctx      = mpu_dungeon_resolve_step_for_narration(
			$private_catalog,
			$payload['region_id'],
			(int) $payload['seed'],
			$initial_state,
			$steps_log,
			$step_index,
			$effective_lang,
			$run_context
		);
		if ( is_wp_error( $step_ctx ) ) {
			return $this->no_store_error( $step_ctx->get_error_code(), $step_ctx->get_error_message(), 400 );
		}

		// Optional client assertions must match server-replayed outcome exactly.
		foreach ( array( 'node_id', 'encounter_id', 'outcome_id' ) as $check_key ) {
			$claimed = $request->get_param( $check_key );
			if ( null !== $claimed && '' !== $claimed && (string) $claimed !== (string) $step_ctx[ $check_key ] ) {
				return $this->no_store_error( 'step_mismatch', 'Submitted step does not match deterministic replay.', 400 );
			}
		}

		$fallback_response = function ( string $reason ) {
			$res = $this->ok(
				array(
					'line'   => '',
					'cached' => false,
					'reason' => $reason,
				)
			);
			$res->header( 'Cache-Control', 'no-store' );
			return $res;
		};

		// Steps without server prompt_hint (landmarks, empty room, chest skip, elite avoid) always stay fixed
		// and return fixed_only BEFORE acquiring any lock, concurrency lease, or charging quota.
		$is_fixed_elite = 'elite' === ( $step_ctx['step_kind'] ?? '' )
			&& ! in_array( (string) ( $step_ctx['outcome_id'] ?? '' ), array( 'first_victory', 'victory', 'rescued' ), true );
		if ( $is_fixed_elite || '' === trim( (string) $step_ctx['prompt_hint'] ) ) {
			return $fallback_response( 'fixed_only' );
		}

		// 1. Fast-path step narration cache / dedup (re-checked atomically under lock below).
		$run_id        = $payload['run_id'];
		$cache_ttl     = max( 60, (int) $payload['expires_at'] - $now );
		$step_cache_id = 'mpu_dng_narr_' . md5( $run_id . '|' . $step_ctx['node_id'] );
		$cached_res    = $this->read_cached_step_narration( $step_cache_id );
		if ( null !== $cached_res ) {
			return $cached_res;
		}

		// 2. Feature & AI configuration checks.
		$grimoire = function_exists( 'mpu_load_personality_grimoire' ) ? mpu_load_personality_grimoire( $personality_id ) : null;
		if ( ! $this->is_dungeon_llm_ready( $options, $grimoire ) ) {
			return $fallback_response( 'llm_disabled' );
		}

		$quota     = $this->get_dungeon_quota_config( $options );
		$lease_ttl = $quota['llm_timeout'] + 5;

		// 3. Atomic per-run active in-flight lock (max 1 concurrent request per run_id).
		$run_lock = $this->acquire_run_inflight_lock( $run_id, $lease_ttl, $now );
		if ( null === $run_lock ) {
			return $fallback_response( 'run_busy' );
		}

		$site_lease = null;
		try {
			// 4. Atomic critical section: re-check step cache, verify quotas, claim concurrency slot, and commit counters.
			$quota_mutex = $this->acquire_quota_mutex( time() );
			if ( null === $quota_mutex ) {
				return $fallback_response( 'site_busy' );
			}

			$quota_rejection = null;
			try {
				$cached_res = $this->read_cached_step_narration( $step_cache_id );
				if ( null !== $cached_res ) {
					return $cached_res;
				}

				$today       = $this->dungeon_today_key();
				$run_adm_key = 'mpu_dng_runadm_' . md5( $run_id );
				$run_adm     = get_transient( $run_adm_key );
				$is_admitted = is_array( $run_adm ) && ! empty( $run_adm['admitted'] );
				$run_count   = is_array( $run_adm ) ? (int) ( $run_adm['count'] ?? 0 ) : 0;

				if ( $run_count >= (int) $step_ctx['max_nodes'] ) {
					$quota_rejection = 'run_limit';
				} else {
					$site_day_key  = 'mpu_dng_siteday_' . $today;
					$site_day_used = max( 0, (int) get_transient( $site_day_key ) );
					if ( $site_day_used >= $quota['site_daily_llm_cap'] ) {
						$quota_rejection = 'site_daily_cap';
					} else {
						$is_admin_exempt = function_exists( 'current_user_can' ) && current_user_can( 'manage_options' ) && $quota['admin_unlimited'];
						$day_ip_key      = '';
						$admitted_runs   = array();
						if ( ! $is_admitted && ! $is_admin_exempt ) {
							$ip_raw        = function_exists( 'mpu_get_client_ip_strict' ) ? mpu_get_client_ip_strict() : '0.0.0.0';
							$ip_hash       = substr( hash_hmac( 'sha256', $ip_raw, mpu_dungeon_token_secret() ), 0, 16 );
							$day_ip_key    = 'mpu_dng_dayip_' . $today . '_' . $ip_hash;
							$stored_runs   = get_transient( $day_ip_key );
							$admitted_runs = is_array( $stored_runs ) ? array_values( array_unique( array_filter( $stored_runs, 'is_string' ) ) ) : array();
							if ( ! in_array( $run_id, $admitted_runs, true ) && count( $admitted_runs ) >= $quota['daily_llm_runs'] ) {
								$quota_rejection = 'daily_run_quota';
							}
						}

						if ( null === $quota_rejection ) {
							$site_lease = $this->acquire_site_concurrency_lease( $quota['site_concurrency_cap'], $lease_ttl, time() );
							if ( null === $site_lease ) {
								$quota_rejection = 'site_busy';
							} else {
								// Commit daily run admission, site daily counter, and per-run counter atomically inside mutex.
								if ( ! $is_admitted && '' !== $day_ip_key && ! in_array( $run_id, $admitted_runs, true ) ) {
									$admitted_runs[] = $run_id;
									set_transient( $day_ip_key, $admitted_runs, 2 * DAY_IN_SECONDS );
								}
								set_transient(
									$run_adm_key,
									array(
										'admitted' => true,
										'count'    => $run_count + 1,
									),
									$cache_ttl
								);
								set_transient( $site_day_key, $site_day_used + 1, 2 * DAY_IN_SECONDS );
							}
						}
					}
				}
			} finally {
				$this->release_quota_mutex( $quota_mutex );
			}

			if ( null !== $quota_rejection ) {
				return $fallback_response( $quota_rejection );
			}

			// 5. Call LLM outside quota mutex (holding only per-run lock and site concurrency slot).
			$lang_display = function_exists( 'mpu_language_code_to_display' )
				? mpu_language_code_to_display( $effective_lang )
				: '日本語';
			$system       = $this->build_dungeon_system( $grimoire, $lang_display, $step_ctx );
			if ( 'elite' === ( $step_ctx['step_kind'] ?? '' ) ) {
				// Phase 6C (Spec §8): Elite LLM receives ONLY enemy_name, lore, outcome (victory|rescued), first_clear, and scene_hint (never level numbers).
				// Rescued uses a dedicated retreat scene_hint so victory-oriented phrasing (e.g. 「決着」) never misleads the model into claiming victory.
				$elite_outcome = 'rescued' === ( $step_ctx['outcome_id'] ?? '' ) ? 'rescued' : 'victory';
				if ( 'rescued' === $elite_outcome ) {
					$elite_scene_hint = 'replica' === ( $step_ctx['elite_kind'] ?? '' )
						? '相手の厄介な特徴に軽く触れつつ、敵は倒さず無理をせずここで引き上げて出直そうと、相手（同行者）を落ち着いて気遣う。'
						: '記憶の残響の厄介な特徴に軽く触れつつ、敵は倒さず無理をせずここで引き上げて出直そうと、相手（同行者）を落ち着いて気遣う。';
				} else {
					$elite_scene_hint = (string) ( $step_ctx['prompt_hint'] ?? '' );
				}
				$event_facts = array(
					'enemy_name'  => (string) ( $step_ctx['elite_name'] ?? '' ),
					'lore'        => (string) ( $step_ctx['elite_lore'] ?? '' ),
					'outcome'     => $elite_outcome,
					'first_clear' => ! empty( $step_ctx['elite_first_clear'] ),
					'scene_hint'  => $elite_scene_hint,
				);
			} else {
				$event_facts = array(
					'region'           => $step_ctx['region_name'],
					'floor'            => $step_ctx['floor'],
					'room'             => $step_ctx['node_name'],
					'event_summary'    => $step_ctx['narration'],
					'scene_hint'       => $step_ctx['prompt_hint'],
					'gold_change'      => $step_ctx['gold_change'],
					'exp_change'       => $step_ctx['exp_change'],
					'mimic_bite'       => $step_ctx['mimic_bite'],
					'monster_defeated' => $step_ctx['monster_defeated'],
					'dropped_spell'    => $step_ctx['dropped_spell'],
					'duplicate_spell'  => $step_ctx['duplicate_spell'],
					'teleported_out'   => $step_ctx['teleported'],
				);
			}
			$user_prompt = wp_json_encode( array( 'event_facts' => $event_facts ), JSON_UNESCAPED_UNICODE );

			$result = $this->call_dungeon_llm( $options, $system, (string) $user_prompt, $effective_lang, $quota['llm_timeout'] );

			// 6. Cache both successful narrations and failed fallbacks so resending the same step never calls LLM or charges quota twice.
			if ( is_wp_error( $result ) || ! is_string( $result ) ) {
				set_transient(
					$step_cache_id,
					array(
						'line'   => '',
						'reason' => 'provider_error',
					),
					$cache_ttl
				);
				return $fallback_response( 'provider_error' );
			}

			$line = $this->sanitize_dungeon_narration( $result, $personality_id );
			if ( '' === $line ) {
				set_transient(
					$step_cache_id,
					array(
						'line'   => '',
						'reason' => 'invalid_output',
					),
					$cache_ttl
				);
				return $fallback_response( 'invalid_output' );
			}

			set_transient(
				$step_cache_id,
				array(
					'line'   => $line,
					'reason' => 'ok',
				),
				$cache_ttl
			);
			$response = $this->ok(
				array(
					'line'   => $line,
					'cached' => false,
					'reason' => 'ok',
				)
			);
			$response->header( 'Cache-Control', 'no-store' );
			return $response;
		} finally {
			if ( null !== $site_lease ) {
				$this->release_site_concurrency_lease( $site_lease );
			}
			$this->release_run_inflight_lock( $run_id, $run_lock );
		}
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
