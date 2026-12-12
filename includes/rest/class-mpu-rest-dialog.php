<?php

/**
 * REST Controller: Dialog & Conversation Handlers
 *
 * 取代 rest-core.php 的對話/流程端點。
 * 路由 URL、HTTP method、permission、rate limit key、response 結構
 * 及 WP_Error code 均與舊 procedural 實作一致。
 *
 * 端點：
 *   POST     /mp-ukagaka/v1/nextmsg
 *   GET,POST /mp-ukagaka/v1/dialog
 *   GET      /mp-ukagaka/v1/visitor-info
 *   GET,POST /mp-ukagaka/v1/decoration-prompts
 *   POST     /mp-ukagaka/v1/wake-ghost
 *
 * 特殊 WP_Error codes（前端可能依賴）：
 *   rest_wake_ghost_missing_param  — /wake-ghost 缺少參數
 *   rest_wake_ghost_unavailable    — /wake-ghost 無法喚醒
 *   rest_error                     — 其餘通用錯誤
 *
 * @package MP_Ukagaka
 * @subpackage REST
 */

if (!defined('ABSPATH')) {
    exit();
}

class MPU_REST_Dialog extends MPU_REST_Base {

    /**
     * 向 WordPress 註冊所有 Dialog 端點。
     * 由 bootstrap.php 集中掛載到 rest_api_init。
     */
    public function register_routes() {
        register_rest_route($this->namespace, '/nextmsg', [
            'methods'             => WP_REST_Server::CREATABLE,
            'callback'            => [$this, 'nextmsg'],
            'permission_callback' => '__return_true',
        ]);

        register_rest_route($this->namespace, '/dialog', [
            'methods'             => WP_REST_Server::READABLE . ',' . WP_REST_Server::CREATABLE,
            'callback'            => [$this, 'load_dialog'],
            'permission_callback' => '__return_true',
        ]);

        register_rest_route($this->namespace, '/visitor-info', [
            'methods'             => WP_REST_Server::READABLE,
            'callback'            => [$this, 'get_visitor_info'],
            'permission_callback' => '__return_true',
        ]);

        register_rest_route($this->namespace, '/decoration-prompts', [
            'methods'             => WP_REST_Server::READABLE . ',' . WP_REST_Server::CREATABLE,
            'callback'            => [$this, 'get_decoration_prompts'],
            'permission_callback' => '__return_true',
        ]);

        register_rest_route($this->namespace, '/wake-ghost', [
            'methods'             => WP_REST_Server::CREATABLE,
            'callback'            => [$this, 'wake_ghost'],
            'permission_callback' => '__return_true',
        ]);

		register_rest_route(
			$this->namespace,
			'/grimoire/opening',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'grimoire_opening' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'cur_num' => array(
						'type'      => 'string',
						'maxLength' => 128,
					),
					'scene'   => array(
						'type'    => 'integer',
						'minimum' => 0,
						'maximum' => 5,
					),
				),
			)
		);
    }

	/**
	 * Generate the opening line for the grimoire menu from the personality's grimoire.json.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return WP_REST_Response
	 */
	public function grimoire_opening( WP_REST_Request $request ) {
		$denied = $this->check_session_token( $request );
		if ( null !== $denied ) {
			return $denied;
		}

		$options        = mpu_get_option();
		$cur_num        = mpu_resolve_request_ukagaka_num( $request->get_param( 'cur_num' ), $options );
		$personality_id = mpu_resolve_personality_id( $cur_num );
		$grimoire       = function_exists( 'mpu_load_personality_grimoire' ) ? mpu_load_personality_grimoire( $personality_id ) : null;
		if ( empty( $options['ai_enabled'] ) || empty( $grimoire['opening']['scenes'] ) ) {
			return $this->ok( array( 'line' => '' ) );
		}

		$provider = mpu_get_current_provider( $options );
		$api_key  = mpu_get_provider_api_key( $provider, $options );
		if ( 'ollama' !== $provider && empty( $api_key ) ) {
			return $this->ok( array( 'line' => '' ) );
		}
		$limited = $this->rate_limit( 'grimoire_opening', 6, 60 );
		if ( null !== $limited ) {
			return $limited;
		}

		// A compact scene prompt avoids including normal chat, visitor, or site context.
		// Character voice and the scene pool come from the ghost; output rules belong to this endpoint.
		$language = mpu_resolve_language( $personality_id, $options['ai_language'] ?? '' );
		$system   = $grimoire['persona'] . "\n"
			. '「封印の魔導書を開く魔法」を使った直後の一言だけを、指定の言語で返す。'
			. '短い一文、全角16文字か英語32文字程度。括弧、改行、書式、感情タグ、選択肢、合言葉を出力しない。'
			. "\n言語：" . $language;
		$scenes   = $grimoire['opening']['scenes'];
		$scene    = $request->get_param( 'scene' );
		$prompt   = null !== $scene && isset( $scenes[ (int) $scene ] ) ? $scenes[ (int) $scene ] : $scenes[ wp_rand( 0, count( $scenes ) - 1 ) ];
		$result   = mpu_without_llm_tools(
			static function () use ( $provider, $api_key, $system, $prompt, $options ) {
				return mpu_call_ai_api( $provider, $api_key, $system, $prompt, $options['ai_language'] ?? '', $options, 512 );
			}
		);
		if ( is_wp_error( $result ) ) {
			return $this->ok( array( 'line' => '' ) );
		}

		$normalized = mpu_normalize_ai_response( $result, $personality_id, array( 'strip_unknown_tags' => true ) );
		$line       = sanitize_text_field( $normalized['display_text'] );
		if ( false !== stripos( $line, '/frieren' ) ) {
			$line = '';
		}
		return $this->ok( array( 'line' => mb_substr( $line, 0, 48, 'UTF-8' ) ) );
	}

    // =========================================================================
    // POST /nextmsg — Rate limit: 20 次 / 60 秒
    // =========================================================================

    // phpcs:disable Generic.Formatting.MultipleStatementAlignment, Generic.WhiteSpace.DisallowSpaceIndent, PEAR.Functions.FunctionCallSignature, Universal.Arrays.DisallowShortArraySyntax, Universal.Operators.DisallowShortTernary, WordPress.Arrays.ArrayKeySpacingRestrictions, WordPress.WhiteSpace.OperatorSpacing -- Legacy controller style.
    /**
     * Return the next automatic dialogue line.
     *
     * @param WP_REST_Request $request REST request.
     * @return WP_REST_Response|WP_Error
     */
    public function nextmsg(WP_REST_Request $request) {
        $rl = $this->rate_limit('nextmsg', 20, 60);
        if ($rl !== null) return $rl;

        $mpu_opt = mpu_get_option();

        $requested_cur_num = $request->get_param('cur_num');
        $has_cur_num       = is_string($requested_cur_num) && '' !== $requested_cur_num;
        $cur_num           = $requested_cur_num;
        if (!$has_cur_num) {
            $cur_num = $mpu_opt['cur_ukagaka'] ?? 'default_1';
        }

        $cur_msgnum     = intval($request->get_param('cur_msgnum') ?: 0);
        $is_llm_enabled = mpu_is_llm_replace_dialogue_enabled();
        $use_fallback   = false;
        $is_builtin     = false;
        $built_in_emoji = null;
        $fallback_reason = null;

        if ($is_llm_enabled) {
            $last_response = sanitize_text_field($request->get_param('last_response') ?: '');

            $response_history = [];
            $history_param    = $request->get_param('response_history');
            if (!empty($history_param)) {
                $decoded_history = MPU_Chat_History_Service::decode_param($history_param);
                if (null !== $decoded_history) {
                    $response_history = array_slice($decoded_history, -10);
                    $response_history = array_map('sanitize_text_field', $response_history);
                }
            }

            $last_visit_hours = intval($request->get_param('last_visit_hours') ?? -1);

            // 管理人の起動時の第一声だけが再訪あいさつの予約を取る（複数タブでも一つだけ）.
            $dialog_options = [];
            if ('startup' === $request->get_param('trigger')
                && function_exists('mpu_return_greeting_claim')
                && mpu_is_admin_audience()) {
                $return_claim = mpu_return_greeting_claim(get_current_user_id());
                if (null !== $return_claim) {
                    $dialog_options['return_greeting'] = $return_claim;
                }
            }

            // 自発会話は一回きりの台詞なので abilities は渡さない（管理人だと全 ability が付き、
            // 他プラグインやコアの schema 一つで呼び出し全体が失敗しうる）.
            $llm_msg = mpu_without_llm_tools(
                static function () use ( $cur_num, $last_response, $response_history, $last_visit_hours, $dialog_options ) {
                    return mpu_generate_llm_dialogue( $cur_num, $last_response, $response_history, $last_visit_hours, $dialog_options );
                }
            );
            $use_fallback = ($llm_msg === 'MPU_USE_FALLBACK' || $llm_msg === 'MPU_OLLAMA_BUSY');

            if ($llm_msg !== false && $llm_msg !== 'MPU_OLLAMA_NOT_AVAILABLE' && !$use_fallback) {
                $msg    = $llm_msg;
                $msgnum = 0;

                if (function_exists('mpu_record_conversation')) {
                    mpu_record_conversation('auto_talk');
                }
            } elseif ($use_fallback || $llm_msg === false) {
                $msg_array = mpu_get_msg_arr($has_cur_num ? $cur_num : false);
                $msgs      = $msg_array['msg'] ?? [];
                $emojis    = $msg_array['msg_emojis'] ?? [];
                $total     = count($msgs);
                $is_builtin = true;

                // LLM の代わりに内蔵台詞を返す理由。応答の fallback_reason でブラウザからも見える.
                if ( 'MPU_USE_FALLBACK' === $llm_msg ) {
                    $fallback_reason = 'duplicate';
                } elseif ( 'MPU_OLLAMA_BUSY' === $llm_msg ) {
                    $fallback_reason = 'ollama_busy';
                } else {
                    $fallback_reason = 'llm_failed';
                }

                if ($total > 0) {
                    $msgnum        = wp_rand(0, $total - 1);
                    $msg           = $msgs[$msgnum];
                    $built_in_emoji = $emojis[$msgnum] ?? null;
                    if (defined('WP_DEBUG') && WP_DEBUG) {
                        $reason = $llm_msg === 'MPU_USE_FALLBACK' ? '重複検知' : ($llm_msg === 'MPU_OLLAMA_BUSY' ? 'Ollama 混雑' : '生成失敗');
                        if (function_exists('mpu_debug_log')) {
                            mpu_debug_log('MP Ukagaka - ' . $reason . '、内蔵ダイアログを使用します');
                        } else {
                            error_log('MP Ukagaka - ' . $reason . '、内蔵ダイアログを使用します');
                        }
                    }
                } else {
                    $msg    = __('ダイアログ内容がありません', 'mp-ukagaka');
                    $msgnum = 0;
                }
            } else {
                $msg    = __('ローカルの Ollama が起動していません。Ollama サービスが起動しているか確認してください。', 'mp-ukagaka');
                $msgnum = 0;
                $fallback_reason = 'ollama_unavailable';
                if (defined('WP_DEBUG') && WP_DEBUG) {
                    if (function_exists('mpu_debug_log')) {
                        mpu_debug_log('MP Ukagaka - LLM 生成失敗、エラーメッセージを返します。llm_msg = ' . ($llm_msg === false ? 'false' : $llm_msg));
                    } else {
                        error_log('MP Ukagaka - LLM 生成失敗、エラーメッセージを返します。llm_msg = ' . ($llm_msg === false ? 'false' : $llm_msg));
                    }
                }
            }
        } else {
            $msg_array = mpu_get_msg_arr($has_cur_num ? $cur_num : false);
            $msgs      = $msg_array['msg'] ?? [];
            $emojis    = $msg_array['msg_emojis'] ?? [];
            $total     = count($msgs);
            $is_builtin = true;

            if (($mpu_opt['next_msg'] ?? 0) == 0) {
                $next = $cur_msgnum + 1;
                if (isset($msgs[$next])) {
                    $msg            = $msgs[$next];
                    $msgnum         = $next;
                    $built_in_emoji = $emojis[$next] ?? null;
                } else {
                    $msg            = $msgs[0] ?? __('ダイアログ内容がありません', 'mp-ukagaka');
                    $msgnum         = 0;
                    $built_in_emoji = $emojis[0] ?? null;
                }
            } else {
                if ($total > 0) {
                    $msgnum         = wp_rand(0, $total - 1);
                    $msg            = $msgs[$msgnum];
                    $built_in_emoji = $emojis[$msgnum] ?? null;
                } else {
                    $msg    = __('ダイアログ内容がありません', 'mp-ukagaka');
                    $msgnum = 0;
                }
            }
        }

        if ($is_builtin) {
            $normalized = mpu_normalize_builtin_dialog_for_rest($msg, $built_in_emoji);
        } else {
            $personality_id = function_exists('mpu_resolve_personality_id')
                ? mpu_resolve_personality_id($cur_num)
                : null;
            $normalized = mpu_normalize_ai_response_for_rest(
                $msg,
                $personality_id,
                array(
                    'context'            => 'chat',
                    'strip_unknown_tags' => true,
                )
            );
        }
        $max_length = 500;
        if (function_exists('mpu_get_personality_max_response_length')) {
            $max_length = mpu_get_personality_max_response_length(null, $cur_num);
        }
        $normalized = mpu_normalize_ai_response_apply_display_limit($normalized, $max_length);
        $msg        = $normalized['display_text'];

        // [Fix] LLM 自發對話也會 push 到前端 mpuChatHistory，但後端未寫 checksum，
        // 導致下一輪 chat/user verify 400。僅在 LLM 成功回應時寫入。
        if ($is_llm_enabled && !$is_builtin && !$use_fallback && isset($msg) && $msg !== '' &&
            $msg !== __('ローカルの Ollama が起動していません。Ollama サービスが起動しているか確認してください。', 'mp-ukagaka')) {
            $chat_session_id_param = $request->get_param('session_id') ?: $request->get_param('chat_session_id');
            $chat_session_id = mpu_chat_integrity_normalize_session_id($chat_session_id_param);

            if (!empty($chat_session_id) && !connection_aborted()) {
                // phpcs:disable Squiz.Commenting.InlineComment.InvalidEndChar -- 日本語コメントは全角句点で終わる
                // 共用 normalizer を使う（chat/user verify と完全に同じ正規化）。
                // 手書きの allowlist は give など新しい type を漏らしやすく、store 側で
                // give→chat に誤分類すると、verify 側（give を正しく除外）と checksum が
                // ずれて mismatch を生む。ALLOWED_MSG_TYPES を単一の真実源に統一する。
                // phpcs:enable Squiz.Commenting.InlineComment.InvalidEndChar
                $prior_history   = MPU_Chat_History_Service::parse_history_from_request($request);
                $prior_history[] = ['role' => 'assistant', 'content' => sanitize_textarea_field($msg), 'type' => 'auto_talk'];
                mpu_chat_integrity_store_history(
                    $chat_session_id,
                    mpu_chat_integrity_slice_for_store($prior_history, 10)
                );
            }
        }

        $response           = mpu_normalize_ai_response_rest_fields($normalized);
        $response['msgnum'] = $msgnum;

        // この台詞の出どころ：llm（生成）、builtin（内蔵台詞）、notice（Ollama 未起動の案内）.
        // LLM 有効時に生成できなかったときは fallback_reason に理由を付ける.
        if ( 'ollama_unavailable' === $fallback_reason ) {
            $response['source'] = 'notice';
        } else {
            $response['source'] = $is_builtin ? 'builtin' : 'llm';
        }
        if ( null !== $fallback_reason ) {
            $response['fallback_reason'] = $fallback_reason;
        }

        return $this->ok([
            'msg'    => $msg,
            'msgnum' => $msgnum,
        ] + $response);
    }


    // =========================================================================
    // GET,POST /dialog — Rate limit: 30 次 / 60 秒
    // =========================================================================

    public function load_dialog(WP_REST_Request $request) {
        $rl = $this->rate_limit('load_dialog', 30, 60);
        if ($rl !== null) return $rl;

        $mpu_opt    = mpu_get_option();
        $file_param = $request->get_param('file');
        $file       = !empty($file_param) ? basename(sanitize_text_field($file_param)) : '';
        $cur_num    = sanitize_text_field($request->get_param('cur_num') ?: '');

        if ($file === '' || !preg_match('/^[a-zA-Z0-9_\-]+\.(json|txt)$/', $file)) {
            return $this->fail('rest_error', __('不明なエラーが発生しました。ログを確認してください', 'mp-ukagaka'), 400);
        }

        $file_path = mpu_get_dialogs_dir() . '/' . $file;
        $content   = mpu_secure_file_read($file_path);

        if (is_wp_error($content)) {
            return $this->fail('rest_error', __('不明なエラーが発生しました。ログを確認してください', 'mp-ukagaka'), 400);
        }

        $ext = pathinfo($file, PATHINFO_EXTENSION);
        if ($ext === 'json') {
            $json = json_decode($content, true);
            if (json_last_error() !== JSON_ERROR_NONE) {
                return $this->fail('rest_error', __('不明なエラーが発生しました。ログを確認してください', 'mp-ukagaka'), 400);
            }
            if (empty($json['messages']) || !is_array($json['messages']) || count($json['messages']) === 0) {
                return $this->fail('rest_error', __('不明なエラーが発生しました。ログを確認してください', 'mp-ukagaka'), 400);
            }
            $msg_array = $json['messages'];
        } else {
            $msg_array = mpu_str2array($content);
            if (empty($msg_array) || !is_array($msg_array) || count($msg_array) === 0) {
                return $this->fail('rest_error', __('不明なエラーが発生しました。ログを確認してください', 'mp-ukagaka'), 400);
            }
        }

        $personality_id = function_exists('mpu_resolve_personality_id')
            ? mpu_resolve_personality_id($cur_num, false)
            : null;
        $built = mpu_build_builtin_dialog_messages($msg_array, $personality_id);

        $arr = [
            // msgall: last index of msg after duplicates are dropped and dynamic lines expanded.
            'msgall'      => max(0, count($built['msg']) - 1),
            'auto_msg'    => $mpu_opt['auto_msg'] ?? '',
            'msg'         => $built['msg'],
            'msg_emojis'  => $built['msg_emojis'],
			'stories'     => null !== $personality_id ? mpu_load_personality_stories( $personality_id ) : null,
            'next_msg'    => intval($mpu_opt['next_msg'] ?? 0),
            'default_msg' => intval($mpu_opt['default_msg'] ?? 0),
        ];

        $auto_msg_array  = mpu_msg_code([$arr['auto_msg']]);
        $arr['auto_msg'] = implode(' ', $auto_msg_array);

        return $this->ok($arr);
    }

    // =========================================================================
    // GET /visitor-info — Rate limit: 30 次 / 60 秒
    // =========================================================================

    public function get_visitor_info(WP_REST_Request $request) {
        // phpcs:enable Generic.Formatting.MultipleStatementAlignment, Generic.WhiteSpace.DisallowSpaceIndent, PEAR.Functions.FunctionCallSignature, Universal.Arrays.DisallowShortArraySyntax, Universal.Operators.DisallowShortTernary, WordPress.Arrays.ArrayKeySpacingRestrictions, WordPress.WhiteSpace.OperatorSpacing
        $rl = $this->rate_limit('get_visitor_info', 30, 60);
        if ($rl !== null) return $rl;

        $referrer = isset($_SERVER['HTTP_REFERER']) ? esc_url_raw($_SERVER['HTTP_REFERER']) : '';
        // 安全敏感：本端點以 IP 反查 Slimstat 既有紀錄（country/city/referer），
        // 必須用 strict 版，避免攻擊者用偽造 forwarded header 探詢任意 IP 的隱私資料
        $ip       = function_exists('mpu_get_client_ip_strict')
            ? mpu_get_client_ip_strict()
            : mpu_get_client_ip();

        $visitor_info = [
            'referrer'         => $referrer,
            'is_direct'        => empty($referrer),
            'slimstat_enabled' => false,
        ];

        if (class_exists('wp_slimstat')) {
            $visitor_info['slimstat_enabled'] = true;
            global $wpdb;
            $slimstat_table = $wpdb->prefix . 'slim_stats';
            $table_exists   = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $slimstat_table));

            if ($table_exists == $slimstat_table) {
                $query  = $wpdb->prepare("SELECT referer, country, city FROM {$slimstat_table} WHERE ip = %s ORDER BY dt DESC LIMIT 1", $ip);
                $result = $wpdb->get_row($query, OBJECT);

                if (!empty($result)) {
                    if (!empty($result->referer)) {
                        $visitor_info['referrer'] = esc_url_raw($result->referer);
                    }
                    if (!empty($result->country)) $visitor_info['slimstat_country'] = sanitize_text_field($result->country);
                    if (!empty($result->city))    $visitor_info['slimstat_city']    = sanitize_text_field($result->city);
                }
            }
        }

        if (!empty($visitor_info['referrer'])) {
            $parsed_url                      = parse_url($visitor_info['referrer']);
            $visitor_info['referrer_host']   = isset($parsed_url['host']) ? $parsed_url['host'] : '';
            $visitor_info['referrer_path']   = isset($parsed_url['path']) ? $parsed_url['path'] : '';

            $search_engines      = ['google', 'bing', 'yahoo', 'baidu', 'yandex', 'duckduckgo', 'naver'];
            $referrer_host_lower = strtolower($visitor_info['referrer_host']);
            foreach ($search_engines as $engine) {
                if (strpos($referrer_host_lower, $engine) !== false) {
                    $visitor_info['search_engine'] = $engine;
                    break;
                }
            }
        }

        return $this->ok($visitor_info);
    }

    // =========================================================================
    // GET,POST /decoration-prompts — Rate limit: 20 次 / 60 秒
    // WP_Error code: rest_error（安全性驗證失敗時使用）
    // =========================================================================

    public function get_decoration_prompts(WP_REST_Request $request) {
        $rl = $this->rate_limit('get_decoration_prompts', 20, 60);
        if ($rl !== null) return $rl;

        $personality_id  = function_exists('mpu_get_current_personality_id') ? mpu_get_current_personality_id() : null;
        $decoration_types = mpu_get_available_decoration_types($personality_id);

        $decoration_type = sanitize_text_field($request->get_param('decoration_type') ?: '');
        $prompts         = [];

        if ($decoration_type) {
            $prompt = mpu_get_decoration_prompt($decoration_type, $personality_id);
            if ($prompt !== false) {
                $prompts[$decoration_type] = $prompt;
            } else {
                return $this->fail('rest_error', __('セキュリティ検証に失敗しました', 'mp-ukagaka'), 400);
            }
        } else {
            foreach ($decoration_types as $type) {
                $prompt = mpu_get_decoration_prompt($type, $personality_id);
                if ($prompt !== false) {
                    $prompts[$type] = $prompt;
                }
            }
        }

        return $this->ok(['prompts' => $prompts]);
    }

    // =========================================================================
    // POST /wake-ghost — Rate limit: 10 次 / 60 秒
    // 特殊 WP_Error codes: rest_wake_ghost_missing_param, rest_wake_ghost_unavailable
    // =========================================================================

    /**
     * Detect which sleep phase is active before the wake marker is written.
     *
     * @param string $personality_id Personality ID.
     * @return string|null nap, deep_sleep, oversleep, or null.
     */
    private function get_wake_sleep_phase(string $personality_id): ?string {
        if (!function_exists('mpu_get_sleep_settings')) {
            return null;
        }

        $sleep_settings = mpu_get_sleep_settings($personality_id);
        if (empty($sleep_settings)) {
            return null;
        }

		// 午休（白天小睡）優先判斷：行為類似深眠（刷新繼續睡、不記 IP），
		// 但叫醒反應用專屬的 nap 提示.
		if ( function_exists( 'mpu_is_nap_time' ) && mpu_is_nap_time( $personality_id ) ) {
			return 'nap';
		}

        $current_mod = (int) wp_date('G') * 60 + (int) wp_date('i');
        $start_mod = function_exists('mpu_get_daily_deep_sleep_start_mod')
            ? (int) mpu_get_daily_deep_sleep_start_mod($personality_id)
            : 0;
        $end_mod = function_exists('mpu_sleep_hour_to_boundary_mod')
            ? mpu_sleep_hour_to_boundary_mod($sleep_settings['deep_sleep_end'] ?? 6)
            : max(0, min(1439, (int) ($sleep_settings['deep_sleep_end'] ?? 6) * 60));

        $in_deep_sleep = $start_mod < $end_mod
            ? ($current_mod >= $start_mod && $current_mod < $end_mod)
            : ($current_mod >= $start_mod || $current_mod < $end_mod);

        if ($in_deep_sleep) {
            return 'deep_sleep';
        }

        if (empty($sleep_settings['oversleep_enabled'])) {
            return null;
        }

        $oversleep_end_mod = function_exists('mpu_get_daily_oversleep_end_mod')
            ? (int) mpu_get_daily_oversleep_end_mod($personality_id)
            : $end_mod;

        if ($oversleep_end_mod <= $end_mod) {
            return null;
        }

        return ($current_mod >= $end_mod && $current_mod < $oversleep_end_mod)
            ? 'oversleep'
            : null;
    }

    /**
     * Generate the first line after a visitor wakes the character.
     *
     * @param string      $personality_id Personality ID.
     * @param string      $ukagaka_num    Current ukagaka key.
     * @param string|null $sleep_phase    nap, deep_sleep, or oversleep.
     * @return array{text:string, emoji:?string} Reaction text ('' when unavailable) and its emoji.
     */
    private function generate_wake_reaction(string $personality_id, string $ukagaka_num, ?string $sleep_phase): array {
		$empty = array(
			'text'  => '',
			'emoji' => null,
		);

        if (
            empty($sleep_phase) ||
            !function_exists('mpu_pick_wake_reaction_prompt') ||
            !function_exists('mpu_call_ai_api') ||
            !function_exists('mpu_build_optimized_system_prompt')
        ) {
            return $empty;
        }

        $reaction_prompt = mpu_pick_wake_reaction_prompt($personality_id, $sleep_phase);
        if ($reaction_prompt === false) {
            return $empty;
        }

        $mpu_opt = mpu_get_option();
        $provider = function_exists('mpu_get_current_provider')
            ? mpu_get_current_provider($mpu_opt)
            : ($mpu_opt['llm_provider'] ?? ($mpu_opt['ai_provider'] ?? 'gemini'));
        $language = $mpu_opt['ai_language'] ?? 'ja';

        if (empty($ukagaka_num)) {
            $ukagaka_num = $mpu_opt['cur_ukagaka'] ?? 'default_1';
        }

        $wp_info = function_exists('mpu_get_wordpress_info') ? mpu_get_wordpress_info() : [];
        $user_info = function_exists('mpu_get_current_user_info') ? mpu_get_current_user_info() : [];
        $visitor_info = function_exists('mpu_get_visitor_info_for_llm') ? mpu_get_visitor_info_for_llm() : [];
        $time_context = function_exists('mpu_get_time_context') ? mpu_get_time_context($personality_id) : '';

        $system_prompt = mpu_build_optimized_system_prompt(
            $mpu_opt,
            $wp_info,
            $user_info,
            $visitor_info,
            $ukagaka_num,
            $time_context,
            $language,
            $personality_id
        );

		if ( 'oversleep' === $sleep_phase ) {
			$phase_label = '二度寝';
		} elseif ( 'nap' === $sleep_phase ) {
			$phase_label = '昼寝';
		} else {
			$phase_label = '深い眠り';
		}
        $user_prompt = "【現在の状況】\n";
        $user_prompt .= "あなたは{$phase_label}の途中で、訪問者に起こされました。\n";
        $user_prompt .= "これは通常会話ではなく、起こされた直後の最初の一言です。\n\n";
        $user_prompt .= "【反応指示】\n{$reaction_prompt}\n\n";
        $user_prompt .= "【出力ルール】\n";
        $user_prompt .= "- 返答は一言だけ。\n";
        $user_prompt .= "- 30文字以内。\n";
        $user_prompt .= "- 説明文、括弧書き、前置きは禁止。\n";
        $user_prompt .= "- 訪問者の入力文を待たず、起こされた直後として自然に反応する。";

        $max_tokens = 120;
        if ($provider === 'ollama') {
            $endpoint = $mpu_opt['ollama_endpoint'] ?? 'http://localhost:11434';
            $model = $mpu_opt['ollama_model'] ?? 'qwen3:8b';
            if (function_exists('mpu_is_ollama_busy') && mpu_is_ollama_busy($endpoint, $model)) {
                return $empty;
            }
            if (function_exists('mpu_set_ollama_busy')) {
                mpu_set_ollama_busy($endpoint, $model, 30);
            }
            try {
                $result = mpu_call_ai_api($provider, '', $system_prompt, $user_prompt, $language, $mpu_opt, $max_tokens);
            } finally {
                if (function_exists('mpu_release_ollama_lock')) {
                    mpu_release_ollama_lock($endpoint, $model);
                }
            }
        } else {
            $api_key = function_exists('mpu_get_provider_api_key') ? mpu_get_provider_api_key($provider, $mpu_opt) : '';
            $result = mpu_call_ai_api($provider, $api_key, $system_prompt, $user_prompt, $language, $mpu_opt, $max_tokens);
        }

        if (is_wp_error($result)) {
            if (function_exists('mpu_debug_log')) {
                mpu_debug_log('wake_reaction LLM call failed: ' . $result->get_error_message());
            }
            return $empty;
        }

        if (!is_string($result) || trim($result) === '') {
            return $empty;
        }

		$emoji = null;
		if ( function_exists( 'mpu_normalize_ai_response_for_rest' ) ) {
			// Emotion tag first, then the keyword scorer, as for other REST dialogue.
			$normalized = mpu_normalize_ai_response_for_rest(
				$result,
				$personality_id,
				array(
					'context'            => 'chat',
					'strip_unknown_tags' => true,
				)
			);
			$result     = $normalized['display_text'];
			$emoji      = $normalized['emoji'];
		} elseif ( function_exists( 'mpu_filter_thinking_content' ) ) {
			$result = mpu_filter_thinking_content( $result );
		}

		return array(
			'text'  => trim( wp_strip_all_tags( $result ) ),
			'emoji' => $emoji,
		);
	}

	/**
	 * Emoji to show with a wake reaction: the one detected from the reaction,
	 * otherwise the character's wake_reaction_emoji from sleep_mode.json.
	 *
	 * @param string      $personality_id Personality ID.
	 * @param string|null $detected       Emoji detected from the generated reaction.
	 * @return string|null
	 */
	private function wake_reaction_emoji( string $personality_id, ?string $detected ): ?string {
		if ( ! empty( $detected ) ) {
			return $detected;
		}

		return function_exists( 'mpu_get_wake_reaction_emoji' )
			? mpu_get_wake_reaction_emoji( $personality_id )
			: null;
	}

    public function wake_ghost(WP_REST_Request $request) {
        $rl = $this->rate_limit('wake_ghost', 10, 60);
        if ($rl !== null) return $rl;

        $runtime_session_token = $this->runtime_session_token($request);
        $this->set_runtime_state($runtime_session_token, 'waking');

        try {
            $personality_id = sanitize_text_field($request->get_param('personality_id') ?: '');

            if (empty($personality_id)) {
                $ukagaka_num = sanitize_text_field($request->get_param('ukagaka_num') ?: '');
                if (!empty($ukagaka_num) && function_exists('mpu_get_personality_id_from_ukagaka_name')) {
                    $personality_id = mpu_get_personality_id_from_ukagaka_name($ukagaka_num);
                }
            }

            if (empty($personality_id)) {
                return new WP_Error(
                    'rest_wake_ghost_missing_param',
                    __('キャラクター ID パラメーター（personality_id / ukagaka_num）が不足しています', 'mp-ukagaka'),
                    ['status' => 400]
                );
            }

            $ukagaka_num = sanitize_text_field($request->get_param('ukagaka_num') ?: '');
            $sleep_phase = $this->get_wake_sleep_phase($personality_id);

            if (function_exists('mpu_mark_ip_as_woken')) {
                $result = mpu_mark_ip_as_woken($personality_id);

                if (!$result) {
                    $is_deep_sleep = false;
					// 午休與深眠同樣是「可臨時叫醒、刷新後繼續睡」的狀態.
					if ( function_exists( 'mpu_is_nap_time' ) && mpu_is_nap_time( $personality_id ) ) {
						$is_deep_sleep = true;
                    } elseif (function_exists('mpu_get_sleep_settings')) {
                        $sleep_settings = mpu_get_sleep_settings($personality_id);
                        $current_mod    = (int) wp_date('G') * 60 + (int) wp_date('i');
                        $d_start_mod    = mpu_get_daily_deep_sleep_start_mod($personality_id);
                        $d_end_mod      = mpu_sleep_hour_to_boundary_mod($sleep_settings['deep_sleep_end']);

                        if ($d_start_mod < $d_end_mod) {
                            $is_deep_sleep = ($current_mod >= $d_start_mod && $current_mod < $d_end_mod);
                        } else {
                            $is_deep_sleep = ($current_mod >= $d_start_mod || $current_mod < $d_end_mod);
                        }
                    }

					if ( $is_deep_sleep ) {
						$temporary_message = 'nap' === $sleep_phase
							? __( 'キャラクターが一時的に起こされました（昼寝中。ページを更新すると再び眠ります）', 'mp-ukagaka' )
							: __( 'キャラクターが一時的に起こされました（深い眠り中。ページを更新すると再び眠ります）', 'mp-ukagaka' );

                        $wake_reaction = $this->generate_wake_reaction($personality_id, $ukagaka_num, $sleep_phase);
                        if (class_exists('MPU_Observation_Buffer')) {
                            $token = $request->get_header('X-MPU-Session-Token') ?: (string) $request->get_param('session_token');
                            MPU_Observation_Buffer::push('lifecycle_event', 'wake_from_sleep', $token);
                        }

                        return $this->ok([
                            'success'        => true,
                            'message'        => $temporary_message,
                            'personality_id' => $personality_id,
                            'is_temporary'   => true,
                            'sleep_phase'    => $sleep_phase,
                            'wake_reaction'  => $wake_reaction['text'],
							'emoji'          => $this->wake_reaction_emoji( $personality_id, $wake_reaction['emoji'] ),
                        ]);
                    }

                    return new WP_Error(
                        'rest_wake_ghost_unavailable',
                        __('現在キャラクターを起こすことができません（二度寝時間外か、機能が無効の可能性があります）', 'mp-ukagaka'),
                        [
                            'status'         => 400,
                            'personality_id' => $personality_id,
                            'current_time'   => wp_date('H:i:s'),
                        ]
                    );
                }
            }

            $wake_reaction = $this->generate_wake_reaction($personality_id, $ukagaka_num, $sleep_phase);
            if (class_exists('MPU_Observation_Buffer')) {
                $token = $request->get_header('X-MPU-Session-Token') ?: (string) $request->get_param('session_token');
				$event = in_array( $sleep_phase, array( 'deep_sleep', 'nap' ), true ) ? 'wake_from_sleep' : 'wake';
                MPU_Observation_Buffer::push('lifecycle_event', $event, $token);
            }

            return $this->ok([
                'success'        => true,
                'message'        => __('キャラクターが起こされました', 'mp-ukagaka'),
                'personality_id' => $personality_id,
                'is_temporary'   => $sleep_phase !== null,
                'sleep_phase'    => $sleep_phase,
                'wake_reaction'  => $wake_reaction['text'],
				'emoji'          => null !== $sleep_phase
					? $this->wake_reaction_emoji( $personality_id, $wake_reaction['emoji'] )
					: null,
            ]);
        } finally {
            $this->set_runtime_state($runtime_session_token, 'idle');
        }
    }
}
