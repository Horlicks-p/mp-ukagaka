<?php

/**
 * 前端功能：HTML 生成、資源載入
 *
 * @package MP_Ukagaka
 * @subpackage Frontend
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit();
}

/**
 * 獲取初始對話訊息
 *
 * 支援從 personality 系統載入睡眠對話（如果該人格啟用了睡眠模式）
 *
 * @param string|null $ukagaka_name 偽春菜名稱，用於確定當前人格
 * @return string 初始對話訊息
 */
/**
 * 取得初始訊息字串。
 *
 * @param string|null $ukagaka_name 角色名稱.
 * @param bool        $is_system    [out] by-ref：回傳訊息是否為 system placeholder
 *     （思考中／何を話せばいいかな 等）。睡眠對話為 false（應播放角色動畫），
 *     placeholder 為 true（應跳過動畫）。供前端 §16.3-A 標記式判定使用.
 * @return string
 */
function mpu_get_initial_message( $ukagaka_name = null, &$is_system = null ) {
	// 預設視為 system placeholder（正常時段兩個 return 分支皆為 placeholder）.
	$is_system = true;
	// 睡眠時間帶：嘗試從 personality 系統載入睡眠對話
	// 獲取當前人格 ID（提前解析，供後續使用）
	$personality_id = null;
	if ( $ukagaka_name !== null && function_exists( 'mpu_get_personality_id_from_ukagaka_name' ) ) {
		$personality_id = mpu_get_personality_id_from_ukagaka_name( $ukagaka_name );
	} else {
		$personality_id = function_exists( 'mpu_get_current_personality_id' )
			? mpu_get_current_personality_id()
			: null;
	}

	// ★ 傳入 personality_id 以正確判斷該角色的睡眠狀態
	if ( function_exists( 'mpu_is_deep_sleep_time' ) && mpu_is_deep_sleep_time( $personality_id ) ) {

		// 嘗試從 personality 系統載入睡眠模式配置
		if ( $personality_id !== null && function_exists( 'mpu_load_personality_sleep_mode' ) ) {
			$sleep_config = mpu_load_personality_sleep_mode( $personality_id );

			// 檢查是否啟用睡眠模式
			if ( ! empty( $sleep_config['enabled'] ) ) {
				$sleeping_messages = array();

				// 合併所有類別的睡眠消息
				if ( ! empty( $sleep_config['basic'] ) ) {
					$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['basic'] );
				}
				if ( ! empty( $sleep_config['food_dreams'] ) ) {
					$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['food_dreams'] );
				}
				if ( ! empty( $sleep_config['mimic_dreams'] ) ) {
					$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['mimic_dreams'] );
				}
				if ( ! empty( $sleep_config['magic_dreams'] ) ) {
					$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['magic_dreams'] );
				}
				if ( ! empty( $sleep_config['journey_dreams'] ) ) {
					$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['journey_dreams'] );
				}

				// 如果檢測到 BOT，添加 BOT 相關夢話
				$visitor_info    = function_exists( 'mpu_get_visitor_info_for_llm' ) ? mpu_get_visitor_info_for_llm() : array();
				$is_bot_detected = ! empty( $visitor_info['is_bot'] ) && $visitor_info['is_bot'] === true;

				// 檢查過去 30 分鐘內是否有 BOT 訪問（即使當前訪問者不是 BOT）
				if ( ! $is_bot_detected && function_exists( 'mpu_check_recent_bot_visit' ) ) {
					$recent_bot = mpu_check_recent_bot_visit( 1800 ); // 30 分鐘
					if ( $recent_bot !== false ) {
						$is_bot_detected = true;
					}
				}

				if ( $is_bot_detected && ! empty( $sleep_config['bot_dreams'] ) ) {
					// 將 BOT 相關夢話加入選項池（增加被選中的機率）
					$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['bot_dreams'], $sleep_config['bot_dreams'] );
				}

				// 條件觸發：低溫時加入 cold_complaints（氣溫 ≤ 15°C）
				if ( ! empty( $sleep_config['cold_complaints'] ) ) {
					$weather      = function_exists( 'mpu_get_weather_forecast' )
						? mpu_get_weather_forecast()
						: null;
					$current_temp = $weather['current']['temperature'] ?? null;
					if ( $current_temp !== null && $current_temp <= 15 ) {
						$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['cold_complaints'] );
					}
				}

				// 條件觸發：賴床時加入 lazy_protests
				if ( ! empty( $sleep_config['lazy_protests'] ) ) {
					$current_mod        = (int) wp_date( 'G' ) * 60 + (int) wp_date( 'i' );
					$sleep_settings     = function_exists( 'mpu_get_sleep_settings' )
						? mpu_get_sleep_settings( $personality_id )
						: array();
					$deep_sleep_end_mod = function_exists( 'mpu_sleep_hour_to_boundary_mod' )
						? mpu_sleep_hour_to_boundary_mod( $sleep_settings['deep_sleep_end'] ?? 6 )
						: max( 0, min( 1439, (int) ( $sleep_settings['deep_sleep_end'] ?? 6 ) * 60 ) );
					$oversleep_end_mod  = function_exists( 'mpu_get_daily_oversleep_end_mod' )
						? mpu_get_daily_oversleep_end_mod( $personality_id )
						: $deep_sleep_end_mod;
					// 在賴床時間範圍內（deep_sleep_end <= current_mod < oversleep_end_mod）
					if ( $current_mod >= $deep_sleep_end_mod && $current_mod < $oversleep_end_mod ) {
						$sleeping_messages = array_merge( $sleeping_messages, $sleep_config['lazy_protests'] );
					}
				}

				// 如果有睡眠消息，隨機選擇一條
				if ( ! empty( $sleeping_messages ) ) {
					$selected_message = $sleeping_messages[ array_rand( $sleeping_messages ) ];
					// 睡眠對話是角色台詞而非 placeholder：應播放角色動畫.
					$is_system = false;
					return $selected_message . '<!-- mpu-sleep -->';
				}
			}
		}
	}

	// 正常時段：根據 LLM 模式顯示不同訊息
	if ( function_exists( 'mpu_is_llm_replace_dialogue_enabled' ) && mpu_is_llm_replace_dialogue_enabled() ) {
		return __( 'えっと…何を話せばいいかな…', 'mp-ukagaka' );
	}

	return __( '（思考中…）', 'mp-ukagaka' );
}

/**
 * 決定是否顯示與如何插入
 */
add_action(
	'wp',
	function () {
		$opt = mpu_get_option();
		if ( mpu_is_show_page() ) {
			mpu_common_msg();
			if ( ! empty( $opt['insert_html'] ) && intval( $opt['insert_html'] ) === 1 ) {
				add_action( 'wp_footer', 'mpu_echo_html' );
			} else {
				// 使用輸出緩衝來在 </body> 前插入 HTML
				ob_start( 'mpu_ob_callback' );
				register_shutdown_function( 'mpu_shutdown_callback' );
			}
		}
	}
);

/**
 * 判斷是否顯示偽春菜
 */
function mpu_is_show_page() {
	$mpu_opt = mpu_get_option();

	// 增加對 AJAX 的檢查，避免在 AJAX 請求中載入
	if (
		is_admin() ||
		is_feed() ||
		( defined( 'DOING_AJAX' ) && DOING_AJAX ) ||
		wp_is_mobile()
	) {
		return false;
	}

	// 檢查登入/註冊頁面
	$pagenow = $GLOBALS['pagenow'] ?? '';
	if ( in_array( $pagenow, array( 'wp-login.php', 'wp-register.php' ), true ) ) {
		return false;
	}

	$url = isset( $_SERVER['HTTP_HOST'], $_SERVER['REQUEST_URI'] )
		? 'http' .
		( is_ssl() ? 's' : '' ) .
		'://' .
		$_SERVER['HTTP_HOST'] .
		$_SERVER['REQUEST_URI']
		: '';

	if ( empty( $url ) ) {
		return true;
	}

	$arr = mpu_str2array( $mpu_opt['no_page'] ?? '' );

	foreach ( $arr as $value ) {
		if ( substr( $value, -3 ) === '(*)' ) {
			$needle = substr( $value, 0, -3 );
			if ( $needle !== '' && strpos( $url, $needle ) !== false ) {
				return false;
			}
		} elseif ( $value === $url ) {
			return false;
		}
	}

	return true;
}

function mpu_ob_callback( $buffer ) {
	$html = mpu_html();
	// 僅替換第一次出現的 </body> 標籤
	return preg_replace( '/<\/body>/i', $html . "\n</body>", $buffer, 1 );
}

function mpu_shutdown_callback() {
	if ( function_exists( 'ob_get_level' ) && ob_get_level() > 0 ) {
		@ob_end_flush();
	}
}

/**
 * 取得 dock 三顆按鈕的 inline SVG 圖示。
 *
 * 幾何直接描自它取代的 images/{menu,top,hide,change}.png，45px 下與點陣圖等價。
 * 四個顏色走 CSS 自訂屬性而非寫死，這樣同一份圖形就能同時涵蓋 idle 與 hover，
 * 不必再為每個狀態各準備一張圖。
 *
 * 半徑與線寬取自原圖的徑向 alpha 剖面（取半高寬），不是目測：粗環落在 r=12.0..16.7、
 * 外環 r=18.75..21.05，兩者之間 r=16.6..18.4 是間隙。原圖在該間隙烘了一圈很淡的
 * 暗色，近白的環正是靠它才讀得出來；向量描邊沒有這種暈，所以得明畫出來，否則環會
 * 在淺色頁面上整個消失。
 *
 * 圓心固定 22.5，那是 top/hide/change.png（hover）量到的值；menu.png（idle）的圓
 * 實際落在 23.5，兩張原圖本來就差 1px，所以那 1px 由 CSS 只在 idle 位移，不寫進
 * 這裡的幾何。同理，menu.png 左側那道陰影也交給 CSS 的 drop-shadow，因為 hover
 * 的三張圖都沒有它。
 *
 * @param string $icon 圖示代號：gotop、hide、change.
 * @return string
 */
function mpu_get_dock_icon_svg( $icon ) {
	// 外環 / 間隙暗暈 / 粗環 / 圓盤，由外而內疊，圓心 (22.5, 22.5).
	$shell = '<circle cx="22.5" cy="22.5" r="19.9" fill="none" stroke="var(--mpu-internal-dock-ring)" stroke-width="2.3"/>'
		. '<circle cx="22.5" cy="22.5" r="17.5" fill="none" stroke="var(--mpu-internal-dock-halo)" stroke-width="1.8"/>'
		. '<circle cx="22.5" cy="22.5" r="14.35" fill="none" stroke="var(--mpu-internal-dock-ring)" stroke-width="4.7"/>'
		. '<circle cx="22.5" cy="22.5" r="12.8" fill="var(--mpu-internal-dock-disc)"/>';

	$glyphs = array(
		// 45 度等腰三角形：頂點 (22.5, 18.5)、底邊 y=25.
		'gotop'  => '<path d="M22.5 19.4 27.8 24.1H17.2Z" fill="var(--mpu-internal-dock-glyph)"'
			. ' stroke="var(--mpu-internal-dock-glyph)" stroke-width="1.8"/>',
		// 門框，箭頭由右緣穿出.
		'hide'   => '<g fill="none" stroke="var(--mpu-internal-dock-glyph)">'
			. '<rect x="18.5" y="17.5" width="9" height="12" rx="1.4" stroke-width="1.4"/>'
			. '<path d="M22.5 23h5.7" stroke-width="2"/>'
			. '<path d="m26.4 20.6 2.4 2.4-2.4 2.4" stroke-width="1.4"/>'
			. '</g>',
		// 螺絲起子（右上刀口、左下粗手把）交叉扳手（左上開口爪、右下圓環端）.
		'change' => '<g fill="none" stroke="var(--mpu-internal-dock-glyph)">'
			. '<path d="M28.6 16.9 22 23.5" stroke-width="1.4"/>'
			. '<path d="M22.4 23.1 16.9 28.6" stroke-width="2.8"/>'
			. '<path d="M18.24 16.62A1.4 1.4 0 1 1 16.62 18.24" stroke-width="1.5"/>'
			. '<path d="m19.6 19.6 6.6 6.6" stroke-width="1.5"/>'
			. '<circle cx="27.5" cy="28" r="1.9" stroke-width="1.2"/>'
			. '</g>',
	);

	if ( ! isset( $glyphs[ $icon ] ) ) {
		return '';
	}

	return sprintf(
		'<svg class="mpu-dock-icon mpu-dock-icon--%1$s" viewBox="0 0 45 45" width="45" height="45"'
			. ' aria-hidden="true" focusable="false" stroke-linecap="round" stroke-linejoin="round">%2$s%3$s</svg>',
		esc_attr( $icon ),
		$shell,
		$glyphs[ $icon ]
	);
}

/**
 * 組出 dock 單顆按鈕：裝飾用的 SVG 圖示 + 螢幕閱讀器可讀的真實文字。
 *
 * @param string $icon  圖示代號，同時也是 li 的 class.
 * @param string $attrs 放進 <a> 的額外屬性（已自行處理逸出）.
 * @param string $title title 屬性文字.
 * @param string $label 按鈕標籤文字.
 * @return string
 */
function mpu_get_dock_button( $icon, $attrs, $title, $label ) {
	return sprintf(
		'<li class="%1$s"><a href="#" title="%2$s" %3$s>%4$s<span class="mpu-sr-only">%5$s</span></a></li>',
		esc_attr( $icon ),
		esc_attr( $title ),
		$attrs,
		mpu_get_dock_icon_svg( $icon ),
		esc_html( $label )
	);
}

/**
 * 生成 HTML
 */
function mpu_html( $num = false ) {
	$mpu_opt = mpu_get_option();

	if ( $num === false && isset( $_COOKIE[ 'mpu_ukagaka_' . COOKIEHASH ] ) ) {
		$cookie_num = sanitize_text_field(
			$_COOKIE[ 'mpu_ukagaka_' . COOKIEHASH ]
		);
		if ( ! empty( $mpu_opt['ukagakas'][ $cookie_num ] ) ) {
			$num = $cookie_num;
		}
	}
	$ukagaka_num =
		$num === false ? $mpu_opt['cur_ukagaka'] ?? 'default_1' : $num;
	$ukagaka     = mpu_get_ukagaka( $ukagaka_num );
	$ukagaka_num = $ukagaka_num ?? 'default_1'; // 確保有值

	if ( empty( $ukagaka ) ) {
		return '';
	}

	// Pixel icons for the dialog buttons: an RPG page cursor (▼, next / send) and a
	// close mark (×, hide / leave chat). The width/height attributes keep them
	// small when the stylesheet is off (no_style). The cursor's fill is
	// currentColor so hover can recolour it; the stylesheet sets the outline from
	// the dialogue theme (the fill attribute is the no_style fallback).
	$ok_icon     = '<svg width="12" height="7" viewBox="0 0 12 7" aria-hidden="true" focusable="false"><path class="mpu-dialog-ok-outline" fill="#3d2d20" d="M0 0h12v1H0zM0 1h1v1H0zM11 1h1v1h-1zM1 2h1v1H1zM10 2h1v1h-1zM2 3h1v1H2zM9 3h1v1H9zM3 4h1v1H3zM8 4h1v1H8zM4 5h1v1H4zM7 5h1v1H7zM5 6h2v1H5z"/><path fill="currentColor" d="M1 1h10v1H1zM2 2h8v1H2zM3 3h6v1H3zM4 4h4v1H4zM5 5h2v1H5z"/></svg>';
	$cancel_icon = '<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 0h2v1h-2zM6 0h2v1h-2zM1 1h2v1h-2zM5 1h2v1h-2zM2 2h4v1h-4zM3 3h2v1h-2zM3 4h2v1h-2zM2 5h4v1h-4zM1 6h2v1h-2zM5 6h2v1h-2zM0 7h2v1h-2zM6 7h2v1h-2z"/></svg>';

	$html = '';

	$ext             = $mpu_opt['external_file_format'] ?? 'txt';
	$dialog_filename = $ukagaka['dialog_filename'] ?? $ukagaka_num;
	$data_file       = 'dialogs/' . $dialog_filename . '.' . $ext;
	$initial_message = mpu_get_initial_message( $ukagaka_num, $initial_msg_is_system );

	$html .=
		'
<div id="mp_ukagaka" data-mpu-dialog-theme="' . esc_attr( mpu_get_dialog_theme( $mpu_opt ) ) . '">
    <div id="ukagaka_shell">
        <div id="ukagaka">
            <div id="ukagaka_think" class="mpu-think-bubble" hidden></div>
            <div id="ukagaka_msgbox"' . ( $initial_msg_is_system ? ' style="display:none;"' : '' ) . '>
                <div class="ukagaka-msgbox-top"><span class="mpu-dialog-name">' . esc_html( $ukagaka['name'] ?? '' ) . '</span></div>
                <div id="ukagaka_msg" data-initial-msg="' .
		esc_attr( $initial_message ) .
		'"' . ( $initial_msg_is_system ? ' data-initial-msg-system="1"' : '' ) . '></div>
                <div id="ukagaka_chat_input" style="display:none;">
                    <input type="text" id="mpu_user_input" placeholder="' . esc_attr__( 'メッセージを入力...', 'mp-ukagaka' ) . '" maxlength="500" />
                </div>
                <div id="ukagaka_msgnum" style="display:none;">0</div>
                <div id="ukagaka_msglist" style="display:none;" data-file="' .
		esc_attr( $data_file ) .
		'" data-load-external="true"></div>
                <div class="ukagaka-msgbox-border">
                    <a id="mpu_cancel_btn" class="mpu-dialog-btn mpu-dialog-cancel" href="javascript:void(0);" aria-label="' . esc_attr__( 'キャンセル', 'mp-ukagaka' ) . '" title="' . esc_attr__( 'キャンセル', 'mp-ukagaka' ) . '">' . $cancel_icon . '</a>
                    <a id="mpu_ok_btn" class="mpu-dialog-btn mpu-dialog-ok" href="javascript:void(0);" aria-label="' . esc_attr__( '次へ', 'mp-ukagaka' ) . '" title="' . esc_attr__( '次へ', 'mp-ukagaka' ) . '">' . $ok_icon . '</a>
                </div>
            </div>
            <div id="ukagaka_img"><canvas id="cur_ukagaka" data-title="' .
		esc_attr( mpu_output_filter( $ukagaka['name'] ) ) .
		'" data-alt="' .
		esc_attr( mpu_output_filter( $ukagaka['name'] ) ) .
		'" data-shell="' .
		esc_attr( mpu_get_shell( $ukagaka_num, false ) ) .
		'"></canvas></div>
            <div id="ukagaka_num" style="display:none;">' .
		$ukagaka_num .
		'</div>
        </div>
        <div class="mpu-clear"></div>
        <div id="ukagaka-dock">
            <ul>
                ' .
		mpu_get_dock_button( 'gotop', 'id="toTop" data-spa-ignore', '転移', __( 'トップへ戻る ▼', 'mp-ukagaka' ) ) .
		'
                ' .
		mpu_get_dock_button( 'hide', 'id="remove"', 'ログアウト？', __( 'キャラを隠す ▼', 'mp-ukagaka' ) ) .
		'
                ' .
		mpu_get_dock_button( 'change', 'id="mpu_chat_toggle"', 'チャット', __( 'チャット', 'mp-ukagaka' ) ) .
		'
            </ul>
        </div>
    </div>
</div>';

	// 移除舊的 JS 設置邏輯，改在 mpu_head 統一處理
	$html .= "\n";

	return $html;
}

function mpu_echo_html() {
	echo mpu_html();
}

/**
 * 前端資源載入
 */
function mpu_enqueue_frontend_assets() {
	if ( ! mpu_is_show_page() ) {
		return;
	}

	$mpu_opt = mpu_get_option();

	// 載入 CSS
	$main_file = defined( 'MPU_MAIN_FILE' ) ? MPU_MAIN_FILE : dirname( dirname( __DIR__ ) ) . '/mp-ukagaka.php';
	if ( empty( $mpu_opt['no_style'] ) ) {
		wp_enqueue_style(
			'mpu-style',
			plugins_url( 'css/mpu_style.css', $main_file ),
			array(),
			MPU_VERSION
		);
	} else {
		// 使用自訂樣式：如果有設定自訂樣式連結，在 wp_head 輸出
		if ( ! empty( $mpu_opt['custom_style_link'] ) ) {
			add_action(
				'wp_head',
				function () use ( $mpu_opt ) {
					// 直接輸出已由 wp_kses 過濾的 link 標籤
					echo $mpu_opt['custom_style_link'] . "\n";
				},
				5
			);
		}
	}
	wp_enqueue_style( 'mpu-secret-menu', plugins_url( 'css/mpu_secret_menu.css', $main_file ), array(), MPU_VERSION );

	// 載入 JavaScript

	// 判斷是否使用 bundled 版本（生產模式）
	// SCRIPT_DEBUG = true 時使用獨立檔案（開發模式）
	$use_bundle  = ! ( defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG );
	$bundle_file = plugin_dir_path( $main_file ) . 'js/dist/ukagaka-bundle.min.js';

	// 如果 bundle 不存在，強制使用獨立檔案
	if ( $use_bundle && ! file_exists( $bundle_file ) ) {
		$use_bundle = false;
	}

	if ( $use_bundle ) {
		// === 生產模式：載入合併壓縮後的 bundle ===
		wp_enqueue_script(
			'mpu-bundle',
			plugins_url( 'js/dist/ukagaka-bundle.min.js', $main_file ),
			array( 'jquery' ),
			MPU_VERSION,
			true
		);

		// Bundle 已包含：base, core, anime, emoji, chat, features, cookie
		// 設定 alias 供後續依賴使用
		$base_handle  = 'mpu-bundle';
		$core_handle  = 'mpu-bundle';
		$anime_handle = 'mpu-bundle';
		$chat_handle  = 'mpu-bundle';
	} else {
		// === 開發模式：載入獨立檔案（便於調試）===

		// 1. 基礎層（配置、工具、AJAX）
		wp_enqueue_script(
			'mpu-base',
			plugins_url( 'js/ukagaka-base.js', $main_file ),
			array( 'jquery' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-core',
			plugins_url( 'js/ukagaka-core.js', $main_file ),
			array( 'mpu-base' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-story-talk',
			plugins_url( 'js/ukagaka-story-talk.js', $main_file ),
			array( 'mpu-core' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-secret-timer',
			plugins_url( 'js/ukagaka-secret-timer.js', $main_file ),
			array( 'mpu-story-talk' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-secret-dungeon',
			plugins_url( 'js/ukagaka-secret-dungeon.js', $main_file ),
			array( 'mpu-secret-timer' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-secret-menu',
			plugins_url( 'js/ukagaka-secret-menu.js', $main_file ),
			array( 'mpu-secret-dungeon' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-anime',
			plugins_url( 'js/ukagaka-anime.js', $main_file ),
			array( 'jquery', 'mpu-core', 'mpu-story-talk' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-context',
			plugins_url( 'js/ukagaka-context.js', $main_file ),
			array( 'mpu-core' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-dialog',
			plugins_url( 'js/ukagaka-dialog.js', $main_file ),
			array( 'mpu-core' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-greeting',
			plugins_url( 'js/ukagaka-greeting.js', $main_file ),
			array( 'mpu-core', 'mpu-chat-send' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-history',
			plugins_url( 'js/ukagaka-chat-history.js', $main_file ),
			array( 'mpu-core' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-mode',
			plugins_url( 'js/ukagaka-chat-mode.js', $main_file ),
			array( 'mpu-core', 'mpu-anime', 'mpu-chat-history', 'mpu-secret-menu' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-format',
			plugins_url( 'js/ukagaka-chat-format.js', $main_file ),
			array( 'mpu-core', 'mpu-chat-mode' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-sse',
			plugins_url( 'js/ukagaka-chat-sse.js', $main_file ),
			array( 'mpu-core', 'mpu-chat-format' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-send',
			plugins_url( 'js/ukagaka-chat-send.js', $main_file ),
			array( 'mpu-core', 'mpu-anime', 'mpu-chat-history', 'mpu-chat-format', 'mpu-chat-mode', 'mpu-chat-sse' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-events',
			plugins_url( 'js/ukagaka-chat-events.js', $main_file ),
			array( 'mpu-chat-send' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-chat-wake',
			plugins_url( 'js/ukagaka-chat-wake.js', $main_file ),
			array( 'mpu-chat-events' ),
			MPU_VERSION,
			true
		);

		// 載入表情配置載入器
		wp_enqueue_script(
			'mpu-emoji-config',
			plugins_url( 'js/ukagaka-emoji.js', $main_file ),
			array( 'mpu-core' ),
			MPU_VERSION,
			true
		);

		wp_enqueue_script(
			'mpu-features',
			plugins_url( 'js/ukagaka-features.js', $main_file ),
			array( 'mpu-core', 'mpu-anime', 'mpu-chat-send', 'mpu-context', 'mpu-dialog', 'mpu-greeting' ),
			MPU_VERSION,
			true
		);

		$base_handle  = 'mpu-base';
		$core_handle  = 'mpu-core';
		$anime_handle = 'mpu-anime';
		$chat_handle  = 'mpu-chat-history';
	}

	// 動態載入人格專屬腳本（從 manifest.json 讀取）
	// 支援 "script" (字串) 或 "scripts" (陣列) 兩種格式
	$personality_script_handle      = 'mpu-personality';
	$last_personality_script_handle = $personality_script_handle;
	if ( function_exists( 'mpu_load_personality_manifest' ) ) {
		$manifest       = mpu_load_personality_manifest();
		$personality_id = function_exists( 'mpu_get_current_personality_id' )
			? mpu_get_current_personality_id()
			: 'Frieren';

		// 統一處理：將 script 或 scripts 轉換為陣列
		$scripts_to_load = array();
		if ( ! empty( $manifest['scripts'] ) && is_array( $manifest['scripts'] ) ) {
			// 新格式：scripts 陣列
			$scripts_to_load = $manifest['scripts'];
		} elseif ( ! empty( $manifest['script'] ) ) {
			// 舊格式：單一 script 字串（向後相容）
			$scripts_to_load = array( $manifest['script'] );
		}

		$personality_bundle_file = plugin_dir_path( $main_file ) . 'ghost/' . $personality_id . '/dist/frieren-bundle.min.js';
		$use_personality_bundle  = ! ( defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG )
			&& 'Frieren' === $personality_id
			&& file_exists( $personality_bundle_file );

		// 載入所有腳本（排除 *-emoji.js，因為有獨立載入機制）
		$script_index = 0;
		if ( $use_personality_bundle ) {
			wp_enqueue_script(
				$personality_script_handle,
				plugins_url( 'ghost/' . $personality_id . '/dist/frieren-bundle.min.js', $main_file ),
				array_values( array_unique( array( $anime_handle, $chat_handle ) ) ),
				MPU_VERSION,
				true
			);
			$last_personality_script_handle = $personality_script_handle;
		} else {
			foreach ( $scripts_to_load as $script_file ) {
				// 跳過 emoji 腳本（由獨立機制處理）
				if ( preg_match( '/-emoji\.js$/i', $script_file ) ) {
					continue;
				}

				$handle      = 0 === $script_index ? $personality_script_handle : "mpu-personality-{$script_index}";
				$script_url  = plugins_url( 'ghost/' . $personality_id . '/' . $script_file, $main_file );
				$script_deps = 0 === $script_index
					? array_values( array_unique( array( $anime_handle, $chat_handle ) ) )
					: array( $last_personality_script_handle );
				wp_enqueue_script(
					$handle,
					$script_url,
					$script_deps,
					MPU_VERSION,
					true
				);
				$last_personality_script_handle = $handle;
				++$script_index;
			}
		}

		if ( function_exists( 'mpu_load_personality_items' ) ) {
			$item_catalog = mpu_load_personality_items( $personality_id );
			$item_display = array();
			foreach ( $item_catalog['items'] ?? array() as $item ) {
				$item_display[] = array(
					'id'       => $item['id'],
					'kind'     => $item['kind'],
					'name'     => $item['name'],
					'image'    => $item['image'],
					'favorite' => (bool) $item['favorite'],
				);
			}

			wp_localize_script(
				$personality_script_handle,
				'mpuPersonalityItems',
				array(
					'items'         => $item_display,
					'itemsBaseUrl'  => plugins_url( 'ghost/' . $personality_id . '/items/', $main_file ),
					'pickerLabel'   => __( 'ギフトを選ぶ', 'mp-ukagaka' ),
					'closeLabel'    => __( 'ギフト一覧を閉じる', 'mp-ukagaka' ),
					'previousLabel' => __( '前のアイテム', 'mp-ukagaka' ),
					'nextLabel'     => __( '次のアイテム', 'mp-ukagaka' ),
				)
			);
		}
	}

	// 動態載入角色專屬表情腳本（支援任何有 emojis/ 資料夾的角色）
	$personality_id = function_exists( 'mpu_get_current_personality_id' )
		? mpu_get_current_personality_id()
		: 'Frieren';

	// 使用新的動態表情檢測系統
	if ( function_exists( 'mpu_personality_has_emoji' ) && mpu_personality_has_emoji( $personality_id ) ) {
		$emoji_script_url = mpu_get_personality_emoji_script_url( $personality_id );
		$emoji_base_url   = mpu_get_personality_emoji_url( $personality_id );
		$emoji_config     = mpu_load_personality_emoji_config( $personality_id );

		if ( $emoji_script_url && $emoji_base_url ) {
			$emoji_deps = $use_bundle
				? array( 'mpu-bundle', $last_personality_script_handle )
				: array( 'mpu-core', 'mpu-anime', 'mpu-emoji-config', $last_personality_script_handle );

			wp_enqueue_script(
				'mpu-emoji',
				$emoji_script_url,
				$emoji_deps,
				MPU_VERSION,
				true
			);

			// 表情配置改為 AJAX 延遲載入（避免在網頁原始碼中暴露關鍵字和圖片路徑）
			// 前端會透過 mpu_get_emoji_config AJAX 動態獲取表情配置
		}
	}

	// 傳遞可翻譯字串給 JavaScript（國際化支援）
	// 獲取日記標題前綴（從 dynamics.json）
	$diary_title_prefix = '';
	if ( function_exists( 'mpu_load_personality_dynamic_prompts' ) ) {
		$personality_id     = function_exists( 'mpu_get_current_personality_id' )
			? mpu_get_current_personality_id()
			: null;
		$dynamic_prompts    = mpu_load_personality_dynamic_prompts( $personality_id );
		$diary_title_prefix = $dynamic_prompts['diary_title_prefix'] ?? '';
	}

	// 根據模式選擇正確的 script handle
	// 修正：掛載到更基礎的 handle (mpu-core)，確保 chat 模組等依賴它的腳本能讀取到 mpuL10n
	$l10n_handle = $use_bundle ? 'mpu-bundle' : 'mpu-core';

	$log_i18n = function_exists( 'mpu_console_log_i18n_builder' )
		? mpu_console_log_i18n_builder()
		: null;

	if ( $log_i18n ) {
		/* translators: console log. Character drawing canvas DOM element is missing. */
		$log_i18n->always( 'animeCanvasElementMissing', __( 'Canvas 要素が存在しません', 'mp-ukagaka' ) );
		/* translators: console log. CanvasRenderingContext2D could not be acquired. */
		$log_i18n->always( 'animeCanvasContextUnavailable', __( 'Canvas コンテキストを取得できません', 'mp-ukagaka' ) );
		/* translators: console log. Frieren-specific manager is missing, so generic mode is used. */
		$log_i18n->always( 'animeFrierenManagerMissing', __( 'フリーレンマネージャーが読み込まれていないため、汎用モードを使用します', 'mp-ukagaka' ) );
		/* translators: console log. %s is the image URL that failed to load. */
		$log_i18n->always( 'animeImageLoadFailed', __( '画像の読み込みに失敗しました：%s', 'mp-ukagaka' ) );
		/* translators: console log. %s is the frame image URL that failed to load. */
		$log_i18n->always( 'animeFrameImageLoadFailed', __( 'フレーム画像の読み込みに失敗しました：%s', 'mp-ukagaka' ) );
		/* translators: console log. %s is the server-provided decoration config error, or an unknown-error fallback. */
		$log_i18n->always( 'frierenDecorationConfigLoadFailed', __( '装飾設定を読み込めませんでした：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. Used when decoration config loading fails without a server-provided error message. */
		$log_i18n->always( 'frierenDecorationConfigLoadFailedUnknown', __( '装飾設定を読み込めませんでした：不明なエラー', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. %s is the jQuery AJAX error value for loading decoration config. */
		$log_i18n->always( 'frierenDecorationConfigAjaxFailed', __( 'AJAX による装飾設定の読み込みに失敗しました：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. Required front-end runtime dependencies for decoration config loading are unavailable. */
		$log_i18n->always( 'frierenDecorationConfigRuntimeUnavailable', __( 'jQuery または mpuurl が利用できないため、装飾設定を読み込めません', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. The decoration_config structure is not in the expected format. */
		$log_i18n->always( 'frierenDecorationConfigInvalid', __( '装飾設定が無効です', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. shellInfo contains the character image URL and display settings. */
		$log_i18n->always( 'frierenShellInfoInvalid', __( 'フリーレンモード：shellInfo が無効です', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. Canvas manager is missing before Frieren images are loaded. */
		$log_i18n->always( 'frierenImageCanvasManagerMissing', __( '画像読み込み前に Canvas マネージャーが初期化されていません', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. %s is the Frieren image URL that failed to load. */
		$log_i18n->always( 'frierenImageLoadFailed', __( 'フリーレン画像の読み込みに失敗しました：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. %s is the reason shell/Frieren/assets.json (the SVG frame list) could not be loaded. */
		$log_i18n->always( 'frierenAssetManifestLoadFailed', __( 'フリーレンの表示資産マニフェストを読み込めません：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. %s is the animation sequence (idle, sleep, book_flip or wake) that could not be loaded. */
		$log_i18n->always( 'frierenSequenceLoadFailed', __( 'フリーレンのアニメーション序列を読み込めません：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. Canvas manager is missing before drawing Frieren. */
		$log_i18n->always( 'frierenDrawCanvasManagerMissing', __( '描画前に Canvas マネージャーが初期化されていません', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. %s is the decoration type for which pixel-hit Canvas creation failed. */
		$log_i18n->always( 'frierenPixelCanvasCreateFailed', __( 'ピクセル判定用 Canvas を作成できません：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. %1$s is the decoration type, %2$s is the exception message. */
		$log_i18n->always( 'frierenPixelDataUnavailable', __( 'ピクセルデータを取得できません（クロスオリジンの可能性があります）：タイプ=%1$s、メッセージ=%2$s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. The request error object is logged as an additional console argument. */
		$log_i18n->always( 'frierenTouchZoneDialogRequestFailed', __( 'タッチ領域の会話リクエストに失敗しました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. The decoration dialog request error object is logged as an additional console argument. */
		$log_i18n->always( 'frierenDecorationDialogRequestFailed', __( '装飾品会話リクエストに失敗しました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: console log. jQuery.cookie initialization failed, so cookie-dependent features may not work. */
		$log_i18n->always( 'jqueryCookieInitFailed', __( 'jQuery.cookie を初期化できません。一部の機能が正常に動作しない可能性があります', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk startup exits because auto-talk is disabled. */
		$log_i18n->debug( 'autoTalkDisabledExit', __( 'startAutoTalk: mpuAutoTalk が false のため終了します', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk is not started while chat mode is active. */
		$log_i18n->debug( 'autoTalkSkippedDuringChatMode', __( 'startAutoTalk: 会話モード中のため自動会話を開始しません', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk is skipped during decoration or touch dialog. */
		$log_i18n->debug( 'autoTalkSkippedDuringInteractionDialog', __( 'startAutoTalk: 装飾品またはタッチ会話中のため自動会話を開始しません', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk is disabled while the character is asleep and not awakened. */
		$log_i18n->debug( 'autoTalkSkippedUnawokenSleepMode', __( '🌙 睡眠モードでまだ目を覚ましていないため、自動会話を開始せず OK ボタンのみ受け付けます', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the adjusted interval in ms, %2$s is the original interval in ms. */
		$log_i18n->debug( 'autoTalkSleepModeIntervalAdjusted', __( '🌙 睡眠モードが有効です（00:00〜06:00）。間隔を %1$s ms に調整しました（元: %2$s ms）', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the timer interval in ms, %2$s is the auto-talk enabled flag. */
		$log_i18n->debug( 'autoTalkTimerSet', __( 'startAutoTalk: タイマーを設定しました。間隔=%1$s ms、mpuAutoTalk=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the auto-talk flag, %2$s is the LLM replacement flag. */
		$log_i18n->debug( 'autoTalkTimerTriggered', __( '自動会話タイマーが作動しました。mpuAutoTalk=%1$s、mpuOllamaReplaceDialogue=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the idle duration in seconds. */
		$log_i18n->debug( 'autoTalkSkippedUserIdle', __( 'ユーザーが無操作状態です（%s 秒）。今回の自動会話をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. A story is playing, so the auto-talk tick skips event checks and dialogue. */
		$log_i18n->debug( 'autoTalkSkippedStoryPlaying', __( 'ストーリー再生中のため、自動会話の確認をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is previous state, %2$s is new state, %3$s is the new interval in ms. */
		$log_i18n->debug( 'autoTalkSleepModeStateChanged', __( '睡眠モード状態が変化しました（%1$s → %2$s）。自動会話を再起動します（新しい間隔: %3$s ms）', 'mp-ukagaka' ) );
		/* translators: debug console log. A scheduled auto-talk tick is skipped while asleep and not awakened. */
		$log_i18n->debug( 'autoTalkTickSkippedUnawokenSleepMode', __( '🌙 睡眠モードでまだ目を覚ましていないため、今回の自動会話をスキップし OK ボタンのみ受け付けます', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the detected bot name. */
		$log_i18n->debug( 'autoTalkBotAlertDetected', __( '🛡️ Bot Alert: Bot の侵入を検出しました。Bot 名: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the Turnstile block count. */
		$log_i18n->debug( 'autoTalkTurnstileDefenseDetected', __( '🛡️ Turnstile 結界防御: 結界衝突イベントを検出しました。ブロック回数: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the bot blocker block count. */
		$log_i18n->debug( 'autoTalkBotBlockerDetected', __( '🛡️ Moelog Bot Blocker: 防御魔法のブロックイベントを検出しました。ブロック数: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the crawler name, %2$s is the company name. */
		$log_i18n->debug( 'autoTalkAiCrawlerDetected', __( '🤖 AI Crawler: AI クローラーの訪問を検出しました。crawler=%1$s、company=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the visitor pulse type. */
		$log_i18n->debug( 'autoTalkVisitorPulseDetected', __( '🌍 Visitor Pulse: 訪問者パルス信号を検出しました。pulse_type=%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the spam block count. */
		$log_i18n->debug( 'autoTalkAkismetSpamDetected', __( '🛡️ Akismet スパム連携: スパムコメントイベントを検出しました。ブロック数: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the unclassified action name. */
		$log_i18n->debug( 'autoTalkUnclassifiedSecurityEvent', __( '🛡️ Auto-talk イベント（未分類 action）: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. No security event was detected. */
		$log_i18n->debug( 'securityCheckNoEvent', __( '🛡️ Turnstile/Akismet/BotBlocker/Bot Check: イベントはありません', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the caught error value. */
		$log_i18n->debug( 'securityCheckFailed', __( 'Security Check: セキュリティチェックに失敗しました: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. The Ollama request queue has no pending item. */
		$log_i18n->debug( 'ollamaQueueEmpty', __( 'mpu_processOllamaQueue: キューは空です', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the trigger, %2$s is the remaining queue length. */
		$log_i18n->debug( 'ollamaQueueProcessingRequest', __( 'mpu_processOllamaQueue: キュー内のリクエストを処理します。trigger=%1$s、残りキュー長=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Values describe the next-message trigger and mode flags. */
		$log_i18n->debug( 'nextMessageCalled', __( 'mpu_nextmsg が呼び出されました。trigger=%1$s、isAuto=%2$s、isStartup=%3$s、isManual=%4$s、mpuOllamaReplaceDialogue=%5$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Next message is skipped because message blocking is active. */
		$log_i18n->debug( 'nextMessageSkippedMessageBlocking', __( 'mpu_nextmsg: メッセージ表示がブロックされています（mpuMessageBlocking=true）。スキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk next message is skipped during chat mode. */
		$log_i18n->debug( 'nextMessageSkippedChatMode', __( 'mpu_nextmsg: 会話モード中のため自動会話をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. An auto-talk reply arrived after chat mode began; it is stored in history but not shown. */
		$log_i18n->debug( 'nextMessageLlmResponseRecordedDuringChat', __( 'mpu_nextmsg: 会話モード中に届いた自発会話を、表示せずに会話履歴へ記録しました', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk next message is skipped during decoration or touch dialog. */
		$log_i18n->debug( 'nextMessageSkippedInteractionDialog', __( 'mpu_nextmsg: 装飾品またはタッチ会話中のため自動会話をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Next message exits because auto-talk is disabled. */
		$log_i18n->debug( 'nextMessageAutoTalkDisabledExit', __( 'mpu_nextmsg: 自動会話が無効のため終了します', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the trigger that was skipped. */
		$log_i18n->debug( 'nextMessageSkippedUnawokenSleepMode', __( '🌙 睡眠モードでまだ目を覚ましていないため、%s トリガーの会話をスキップし OK ボタンのみ受け付けます', 'mp-ukagaka' ) );
		/* translators: debug console log. Startup or auto next message is skipped while page-aware AI is active. */
		$log_i18n->debug( 'nextMessageSkippedPageAwareInProgress', __( 'mpu_nextmsg: ページ感知 AI が進行中のため、自動/起動会話をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Startup is skipped because page-aware AI is scheduled. */
		$log_i18n->debug( 'nextMessageSkippedScheduledPageAwareStartup', __( 'mpu_nextmsg: ページ感知が予約済みのため、BOT 会話の上書きを避けるため startup をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Startup or auto next message is skipped while greeting is active. */
		$log_i18n->debug( 'nextMessageSkippedGreetingInProgress', __( 'mpu_nextmsg: 初回訪問者への挨拶中のため、自動/起動会話をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-triggered request is skipped because Ollama is busy. */
		$log_i18n->debug( 'nextMessageAutoSkippedOllamaBusy', __( 'mpu_nextmsg: Ollama がリクエストを処理中のため、自動トリガーのリクエストをスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Request is queued because Ollama is busy. */
		$log_i18n->debug( 'nextMessageQueuedOllamaBusy', __( 'mpu_nextmsg: Ollama がリクエストを処理中のため、このリクエストをキューに追加します', 'mp-ukagaka' ) );
		/* translators: debug console log. Request is skipped because the queue is full. */
		$log_i18n->debug( 'nextMessageSkippedQueueFull', __( 'mpu_nextmsg: キューが満杯のため、このリクエストをスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Next message will be generated by the LLM. */
		$log_i18n->debug( 'nextMessageUsingLlm', __( 'mpu_nextmsg: LLM を使用して会話を生成します', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the REST endpoint URL. */
		$log_i18n->debug( 'nextMessageSendingLlmPost', __( 'mpu_nextmsg: LLM POST リクエストを送信します: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the raw LLM response object. */
		$log_i18n->debug( 'nextMessageLlmResponse', __( 'mpu_nextmsg: LLM 応答 = %s', 'mp-ukagaka' ) );
		/* translators: debug console log. LLM response display is skipped while page-aware AI is active. */
		$log_i18n->debug( 'nextMessageLlmResponseSkippedPageAwareInProgress', __( 'mpu_nextmsg: ページ感知 AI が進行中のため、LLM 応答の表示をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the current chat history length. */
		$log_i18n->debug( 'nextMessageSpontaneousAddedToHistory', __( 'mpu_nextmsg: 自発会話を会話履歴に追加しました。現在の履歴長: %s', 'mp-ukagaka' ) );
		/* translators: debug console log. Chat history was saved. */
		$log_i18n->debug( 'nextMessageHistorySaved', __( 'mpu_nextmsg: 会話履歴を保存しました', 'mp-ukagaka' ) );
		/* translators: debug console log. Chat history cannot be saved because the save function is unavailable. */
		$log_i18n->debug( 'nextMessageSaveHistoryMissing', __( 'mpu_nextmsg: mpu_saveChatHistory 関数が存在しないため、会話履歴を保存できません', 'mp-ukagaka' ) );
		/* translators: debug console log. Chat history is unavailable or not an array. */
		$log_i18n->debug( 'nextMessageHistoryUnavailable', __( 'mpu_nextmsg: window.mpuChatHistory が未初期化、または配列ではないため、会話履歴に追加できません', 'mp-ukagaka' ) );
		/* translators: debug console log. Auto-talk timer waits for typewriter completion after LLM response. */
		$log_i18n->debug( 'nextMessageLlmCompleteWaitingForTypewriter', __( 'mpu_nextmsg: LLM 応答が完了しました。タイピング完了後に自動会話タイマーを開始します', 'mp-ukagaka' ) );
		/* translators: debug console log. Typewriter completed and auto-talk timer starts. */
		$log_i18n->debug( 'nextMessageTypewriterCompleteStartingAutoTalk', __( 'mpu_nextmsg: タイピングが完了しました。自動会話タイマーを開始します', 'mp-ukagaka' ) );
		/* translators: debug console log. LLM response object has no msg field. */
		$log_i18n->debug( 'nextMessageLlmResponseMissingMessage', __( 'mpu_nextmsg: LLM 応答に msg がありません', 'mp-ukagaka' ) );
		/* translators: debug console log. Fallback dialog is used because LLM response has no msg. */
		$log_i18n->debug( 'nextMessageLlmMissingMessageUsingFallback', __( 'mpu_nextmsg: LLM 応答に msg がないため、フォールバック会話を使用します', 'mp-ukagaka' ) );
		/* translators: debug console log. Timer waits for typewriter completion after fallback dialog. */
		$log_i18n->debug( 'nextMessageFallbackCompleteWaitingForTypewriter', __( 'mpu_nextmsg: フォールバックが完了しました。タイピング完了後にタイマーを開始します', 'mp-ukagaka' ) );
		/* translators: debug console log. Timer waits for typewriter completion after an error. */
		$log_i18n->debug( 'nextMessageErrorWaitingForTypewriter', __( 'mpu_nextmsg: エラーが発生しました。タイピング完了後にタイマーを開始します', 'mp-ukagaka' ) );
		/* translators: debug console log. LLM error handling is skipped while page-aware AI is active. */
		$log_i18n->debug( 'nextMessageLlmErrorSkippedPageAwareInProgress', __( 'mpu_nextmsg: ページ感知 AI が進行中のため、LLM エラー処理をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Next message waits for dialog data to load. */
		$log_i18n->debug( 'nextMessageWaitingForDialogLoad', __( 'mpu_nextmsg: 会話がまだ読み込まれていません。読み込み完了を待機します...', 'mp-ukagaka' ) );
		/* translators: debug console log. Dialog loading timed out after three retries. */
		$log_i18n->debug( 'nextMessageDialogLoadTimeout', __( 'mpu_nextmsg: 会話読み込みがタイムアウトしました。3 回再試行済みです', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s describes the dialog store, %2$s describes the message array. */
		$log_i18n->debug( 'nextMessageCannotDisplayDialog', __( 'mpu_nextmsg: 会話を表示できません - store=%1$s、msgArray=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Traditional dialog waits for typewriter completion before timer restart. */
		$log_i18n->debug( 'nextMessageTraditionalDialogWaitingForTypewriter', __( 'mpu_nextmsg: 通常会話です。タイピング完了後にタイマーを開始します', 'mp-ukagaka' ) );
		/* translators: debug console log. Fallback display is skipped while page-aware AI is active. */
		$log_i18n->debug( 'nextMessageFallbackSkippedPageAwareInProgress', __( 'mpu_nextmsg_fallback: ページ感知 AI が進行中のため、表示をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Fallback waits for dialog data to load. */
		$log_i18n->debug( 'nextMessageFallbackWaitingForDialogLoad', __( 'mpu_nextmsg_fallback: 会話がまだ読み込まれていません。読み込み完了を待機します...', 'mp-ukagaka' ) );
		/* translators: debug console log. Fallback dialog loading timed out after two retries. */
		$log_i18n->debug( 'nextMessageFallbackDialogLoadTimeout', __( 'mpu_nextmsg_fallback: 会話読み込みがタイムアウトしました。2 回再試行済みです', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s describes the dialog store, %2$s describes the message array. */
		$log_i18n->debug( 'nextMessageFallbackCannotDisplayDialog', __( 'mpu_nextmsg_fallback: フォールバック会話を表示できません - store=%1$s、msgArray=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Canvas manager is unexpectedly missing after Ajax success. */
		$log_i18n->debug( 'changeCanvasManagerMissingAfterAjax', __( 'mpuChange: Ajax 成功後に Canvas マネージャーが存在しないことが判明しました。これは想定外です', 'mp-ukagaka' ) );
		/* translators: debug console log. Anime initialization is skipped because Frieren mode is already active. */
		$log_i18n->debug( 'animeSkipFrierenReinit', __( '⏭️ すでにフリーレンモードのため、再初期化をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Typewriter animation was interrupted. */
		$log_i18n->debug( 'typewriterInterrupted', __( 'タイピング効果を中断しました', 'mp-ukagaka' ) );
		/* translators: debug console log. The typewriter completion callback is not a function. */
		$log_i18n->debug( 'typewriterWaitCallbackInvalid', __( 'mpu_waitForTypewriterComplete: callback が関数ではありません', 'mp-ukagaka' ) );
		/* translators: debug console log. Typewriter wait timed out and callback will be forced. */
		$log_i18n->debug( 'typewriterWaitTimeoutForcingCallback', __( 'mpu_waitForTypewriterComplete: 待機がタイムアウトしたため、callback を強制実行します', 'mp-ukagaka' ) );
		/* translators: debug console log. jQuery is missing before jQuery.cookie initialization. */
		$log_i18n->debug( 'jqueryMissingForCookieInit', __( 'jQuery がまだ読み込まれていないため、jQuery.cookie を初期化できません', 'mp-ukagaka' ) );
		/* translators: debug console log. jQuery is missing before idle detection initialization. */
		$log_i18n->debug( 'jqueryMissingForIdleDetection', __( 'jQuery がまだ読み込まれていないため、無操作検出を初期化できません', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the idle threshold in seconds. */
		$log_i18n->debug( 'idleDetectionInitialized', __( '無操作検出を初期化しました。しきい値：%s 秒', 'mp-ukagaka' ) );
		/* translators: debug console log. Last visit timestamp was updated. */
		$log_i18n->debug( 'lastVisitTimeUpdated', __( '最終訪問時刻を更新しました', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the caught error value. */
		$log_i18n->debug( 'lastVisitTimeUpdateFailed', __( '最終訪問時刻を更新できませんでした：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the caught error value. */
		$log_i18n->debug( 'lastVisitTimeReadFailed', __( '最終訪問時刻を取得できませんでした：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the request ID. This text appears in two cancel paths. */
		$log_i18n->debug( 'requestCancelled', __( 'リクエストをキャンセルしました：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the request ID skipped by dedupe. */
		$log_i18n->debug( 'requestDeduped', __( 'リクエストを重複排除してスキップします：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the timed-out request ID. */
		$log_i18n->debug( 'requestTimedOut', __( 'リクエストがタイムアウトしました：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is current attempt, %2$s is max retries, %3$s is request ID. */
		$log_i18n->debug( 'requestRetrying', __( 'リクエストを再試行します（%1$s/%2$s）：%3$s', 'mp-ukagaka' ) );
		/* translators: debug console log. REST nonce was refreshed from a response. */
		$log_i18n->debug( 'restNonceAutoUpdated', __( 'REST Nonce を自動更新しました', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the network error message. */
		$log_i18n->debug( 'networkErrorWillRetry', __( 'ネットワークエラーのため再試行します：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. jQuery is missing before context-menu initialization. */
		$log_i18n->debug( 'jqueryMissingForContextMenu', __( 'jQuery がまだ読み込まれていないため、右クリックメニューを初期化できません', 'mp-ukagaka' ) );
		/* translators: debug console log. Context menu opens the character switch menu. */
		$log_i18n->debug( 'contextMenuTriggered', __( '右クリックメニューが作動しました：キャラクター切り替えメニューを表示します', 'mp-ukagaka' ) );
		/* translators: debug console log. Character change function is unavailable. */
		$log_i18n->debug( 'changeFunctionMissing', __( 'mpuChange 関数が定義されていません', 'mp-ukagaka' ) );
		/* translators: debug console log. Context menu initialization completed. */
		$log_i18n->debug( 'contextMenuInitialized', __( '右クリックメニューを初期化しました', 'mp-ukagaka' ) );
		/* translators: debug console log. Interactive chat mode was entered. */
		$log_i18n->debug( 'chatModeEntered', __( 'インタラクティブ会話モードに入りました', 'mp-ukagaka' ) );
		/* translators: debug console log. Interactive chat mode was exited. */
		$log_i18n->debug( 'chatModeExited', __( 'インタラクティブ会話モードを終了しました', 'mp-ukagaka' ) );
		/* translators: debug console log. User attempted to send while a response is pending. */
		$log_i18n->debug( 'chatWaitingForResponse', __( '応答待ちです。しばらくお待ちください', 'mp-ukagaka' ) );
		/* translators: debug console log. Chat history was cleared. */
		$log_i18n->debug( 'chatHistoryCleared', __( '会話履歴をクリアしました', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the user message text. */
		$log_i18n->debug( 'chatSendingUserMessage', __( 'ユーザーメッセージを送信します：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. AI response is discarded because chat mode closed. */
		$log_i18n->debug( 'chatModeClosedDiscardAiResponse', __( '会話モードが閉じているため、今回の AI 応答を破棄します', 'mp-ukagaka' ) );
		/* translators: debug console log. A chat reply arrived after chat was closed or reopened; it is stored in history but not shown. */
		$log_i18n->debug( 'chatStaleReplyRecorded', __( '会話モードを閉じた（または開き直した）後に届いた応答を、表示せずに会話履歴へ記録しました', 'mp-ukagaka' ) );
		/* translators: debug console log. Error message is discarded because chat mode closed. */
		$log_i18n->debug( 'chatModeClosedDiscardError', __( '会話モードが閉じているため、エラーメッセージを破棄します', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the current chat history length. */
		$log_i18n->debug( 'chatHistoryLoadedOnPageLoad', __( 'ページ読み込み：会話履歴を読み込みました。現在の記録数：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. Button click is ignored while a decoration dialog is active. This text appears in two button handlers. */
		$log_i18n->debug( 'chatButtonIgnoredDecorationDialogActive', __( '装飾品会話中のため、ボタンクリックを無視します', 'mp-ukagaka' ) );
		/* translators: debug console log. Button click is ignored while message blocking is active. This text appears in two button handlers. */
		$log_i18n->debug( 'chatButtonIgnoredMessageBlocking', __( 'メッセージがブロックされているため、ボタンクリックを無視します', 'mp-ukagaka' ) );
		/* translators: debug console log. Chat mode exit was requested from a control. */
		$log_i18n->debug( 'chatModeExitRequested', __( '会話モードを終了します', 'mp-ukagaka' ) );
		/* translators: debug console log. Interactive chat mode initialization completed. */
		$log_i18n->debug( 'chatModeInitialized', __( 'インタラクティブ会話モードを初期化しました', 'mp-ukagaka' ) );
		/* translators: debug console log. Wake-up request is being prepared. */
		$log_i18n->debug( 'wakeRequestPreparing', __( '🌅 キャラクターを起こします。リクエスト送信を準備しています...', 'mp-ukagaka' ) );
		/* translators: debug console log. Wake request is cancelled because identity data is missing. */
		$log_i18n->debug( 'wakeRequestCancelledMissingIdentity', __( '目覚めリクエストをキャンセルしました：personality_id/ukagaka_num が不足しているため、人格状態の混乱を避けます', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the wake request response object. */
		$log_i18n->debug( 'wakeRequestSucceeded', __( '目覚めに成功しました：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. Wake-up was temporary during deep sleep. */
		$log_i18n->debug( 'wakeRequestTemporaryDuringDeepSleep', __( 'これは深い睡眠中の一時的な目覚めです', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the failed wake response object. */
		$log_i18n->debug( 'wakeRequestResponseFailed', __( '目覚めリクエストの応答が失敗しました：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the caught wake request error. */
		$log_i18n->debug( 'wakeRequestFailedNonBlocking', __( '目覚めリクエストに失敗しましたが、通常動作には影響しません：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. Page trigger configuration is empty. */
		$log_i18n->debug( 'contextTriggerPagesEmpty', __( 'mpu_check_page_trigger: triggerPages が空のため false を返します', 'mp-ukagaka' ) );
		/* translators: debug console log. %s values are the trigger conditions and current path. */
		$log_i18n->debug( 'contextTriggerConditionsCheck', __( 'mpu_check_page_trigger: チェック条件 = %1$s、path = %2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the is_single exclusion check. */
		$log_i18n->debug( 'contextTriggerIsSingleExcludingHomeArchive', __( 'mpu_check_page_trigger: is_single チェック - ホームページ/アーカイブページを除外します', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the is_single trigger check. */
		$log_i18n->debug( 'contextTriggerIsSingleCheck', __( 'mpu_check_page_trigger: is_single チェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the is_page trigger check. */
		$log_i18n->debug( 'contextTriggerIsPageCheck', __( 'mpu_check_page_trigger: is_page チェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the home/front-page trigger check. */
		$log_i18n->debug( 'contextTriggerIsHomeFrontPageCheck', __( 'mpu_check_page_trigger: is_home/is_front_page チェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the archive trigger check. */
		$log_i18n->debug( 'contextTriggerIsArchiveCheck', __( 'mpu_check_page_trigger: is_archive チェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the category trigger check. */
		$log_i18n->debug( 'contextTriggerIsCategoryCheck', __( 'mpu_check_page_trigger: is_category チェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the tag trigger check. */
		$log_i18n->debug( 'contextTriggerIsTagCheck', __( 'mpu_check_page_trigger: is_tag チェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware AI is skipped while chat mode is active. */
		$log_i18n->debug( 'contextChatSkippedChatMode', __( 'mpu_chat_context: 会話モード中のためページ感知 AI をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. A new page-aware trigger is skipped while one is already running. */
		$log_i18n->debug( 'contextChatSkippedPageAwareInProgress', __( 'mpu_chat_context: ページ感知処理中のため新しいトリガーをスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware AI is skipped during sleep mode. */
		$log_i18n->debug( 'contextChatSkippedSleepMode', __( '🌙 睡眠モード（00:00-06:00）：ページ感知 AI をスキップし、キャラクターを休ませます', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional object data describes the page context check. */
		$log_i18n->debug( 'contextChatPageContextCheck', __( 'mpu_chat_context: ページコンテキストチェック', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware chat is skipped because both title and content are missing. */
		$log_i18n->debug( 'contextChatSkippedEmptyTitleContent', __( 'mpu_chat_context: タイトルと本文がないためスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware chat is skipped during the first-visitor greeting. */
		$log_i18n->debug( 'contextChatSkippedFirstVisitorGreeting', __( 'mpu_chat_context: 初回訪問者への挨拶中のためスキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the current content length. */
		$log_i18n->debug( 'contextChatSkippedShortContent', __( 'mpu_chat_context: 内容が 300 文字未満です（現在：%s）。スキップします', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware chat was added to history and saved. */
		$log_i18n->debug( 'contextChatSavedToHistory', __( 'mpu_chat_context: 会話を履歴に追加して保存しました', 'mp-ukagaka' ) );
		/* translators: debug console warning. %s is the failed AI response object. */
		$log_i18n->debug( 'contextChatAiFailedUseDefault', __( 'AI 会話に失敗したため、既定の会話システムを使用します：%s', 'mp-ukagaka' ) );
		/* translators: debug console log label. The visitor information object is passed as a separate console argument. */
		$log_i18n->debug( 'contextVisitorInfo', __( '訪問者情報：', 'mp-ukagaka' ) );
		/* translators: debug console log. jQuery ready handler has run. */
		$log_i18n->debug( 'featuresJqueryReady', __( 'jQuery ready を実行しました', 'mp-ukagaka' ) );
		/* translators: debug console log. jQuery.cookie initialization succeeded. */
		$log_i18n->debug( 'featuresJqueryCookieInitialized', __( 'jQuery.cookie を正常に初期化しました', 'mp-ukagaka' ) );
		/* translators: debug console log. Built-in dialogue remains loaded as a fallback when LLM replacement is enabled. */
		$log_i18n->debug( 'featuresLlmReplaceDialogueFallbackLoaded', __( 'LLM 置換会話が有効ですが、フォールバックとして内蔵会話も読み込みます', 'mp-ukagaka' ) );
		/* translators: debug console log. Duplicate settings processing is skipped. */
		$log_i18n->debug( 'featuresProcessSettingsAlreadyHandled', __( 'processSettings: 設定は処理済みのため、重複呼び出しをスキップします', 'mp-ukagaka' ) );
		/* translators: debug console warning. %s is the invalid settings response object. */
		$log_i18n->debug( 'featuresGetSettingsInvalidResponse', __( 'mpu_get_settings: 無効な応答です：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the serialized settings response. */
		$log_i18n->debug( 'featuresGetSettingsReceived', __( 'mpu_get_settings: 設定を受信しました = %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the auto-talk enabled flag. */
		$log_i18n->debug( 'featuresGetSettingsAutoTalkSet', __( 'mpu_get_settings: mpuAutoTalk を設定しました = %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the adjusted interval in ms, %2$s is the original interval in ms. */
		$log_i18n->debug( 'featuresSleepModeIntervalAdjusted', __( '🌙 睡眠モードが有効です（00:00~06:00）。間隔を %1$s ms に調整しました（元：%2$s ms）', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the auto-talk interval in ms. */
		$log_i18n->debug( 'featuresGetSettingsAutoTalkIntervalSet', __( 'mpu_get_settings: mpuAutoTalkInterval を設定しました = %s ms', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s and %2$s are enabled/disabled labels. */
		$log_i18n->debug( 'featuresLlmReplaceDialogueSettings', __( 'LLM 置換会話設定：%1$s、インタラクティブ会話モード：%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Initial LLM dialogue trigger is skipped during sleep mode. */
		$log_i18n->debug( 'featuresSleepModeSkipInitialLlmTrigger', __( '🌙 睡眠モード：初回 LLM 会話トリガーをスキップし、睡眠メッセージの表示を維持します', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the approximate number of seconds until auto-talk triggers. */
		$log_i18n->debug( 'featuresSleepMessageRetainedUntilAutoTalk', __( '🌙 睡眠メッセージは自動会話タイマーが作動するまで表示を維持します（約 %s 秒後）', 'mp-ukagaka' ) );
		/* translators: debug console log. LLM dialogue trigger waits for the initial message to finish. */
		$log_i18n->debug( 'featuresLlmReplaceDialogueDelayInitialTrigger', __( 'LLM 置換会話が有効です。初期メッセージの完了後に LLM 会話をトリガーします', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is the auto-talk flag, %2$s is whether auto-talk should be delayed. */
		$log_i18n->debug( 'featuresAutoTalkTogglePreparing', __( 'mpu_get_settings: startAutoTalk/stopAutoTalk の呼び出しを準備します。mpuAutoTalk=%1$s、shouldDelayAutoTalk=%2$s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the configured page-aware trigger condition. */
		$log_i18n->debug( 'featuresPageAwareAiEnabled', __( 'ページ感知 AI が有効です。トリガーページ条件 = %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the page-aware trigger result. */
		$log_i18n->debug( 'featuresPageAwareTriggerCheckResult', __( 'ページ感知チェック結果：shouldTrigger = %s', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is probability percent, %2$s is the random roll, %3$s is the trigger result. */
		$log_i18n->debug( 'featuresPageAwareProbabilityCheck', __( 'ページ感知の確率チェック：設定確率=%1$s%%、ロール=%2$s、トリガー=%3$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware AI trigger has been scheduled. */
		$log_i18n->debug( 'featuresPageAwareAiTriggerScheduled', __( 'ページ感知 AI は 3 秒後にトリガーされます', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware AI is skipped after failing probability check. */
		$log_i18n->debug( 'featuresPageAwareAiProbabilitySkipped', __( 'ページ感知 AI は確率チェックを通過しなかったため、トリガーしません', 'mp-ukagaka' ) );
		/* translators: debug console log. Page-aware AI is skipped after failing page type check. */
		$log_i18n->debug( 'featuresPageAwareAiPageTypeSkipped', __( 'ページ感知 AI はページタイプチェックを通過しなかったため、トリガーしません', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the ai_enabled flag. */
		$log_i18n->debug( 'featuresPageAwareAiDisabled', __( 'ページ感知 AI は有効ではありません（ai_enabled = %s）', 'mp-ukagaka' ) );
		/* translators: debug console log. Preloaded settings data is being used. */
		$log_i18n->debug( 'featuresUsingPreloadedSettings', __( 'プリロード済み設定データを使用します', 'mp-ukagaka' ) );
		/* translators: debug console log. Settings are obtained from the mpuInitComplete event. */
		$log_i18n->debug( 'featuresSettingsFromInitComplete', __( 'mpuInitComplete イベントから設定を取得します', 'mp-ukagaka' ) );
		/* translators: debug console log. Fallback settings request is sent separately. */
		$log_i18n->debug( 'featuresFallbackGetSettingsAjax', __( 'Fallback: 独立した mpu_get_settings AJAX を送信します', 'mp-ukagaka' ) );
		/* translators: debug console log. Additional argument is the SPA navigation URL. */
		$log_i18n->debug( 'featuresSpaNavigationContentChanged', __( '🔄 SPA ナビゲーション：ページ内容が変更されました', 'mp-ukagaka' ) );
		/* translators: debug console log. %1$s is probability, %2$s is the random roll, %3$s is the trigger result. */
		$log_i18n->debug( 'featuresSpaPageAwareProbabilityCheck', __( '🎲 SPA ページ感知チェック：確率=%1$s、ロール=%2$s、トリガー=%3$s', 'mp-ukagaka' ) );
		/* translators: debug console log. Feature script loading has completed. */
		$log_i18n->debug( 'featuresScriptLoaded', __( 'スクリプトの読み込みが完了しました', 'mp-ukagaka' ) );
		/* translators: debug console warning. %s is the caught emoji config load error. */
		$log_i18n->debug( 'frierenEmojiConfigLoadFailed', __( 'mpuEmojiManager: 表情設定を読み込めませんでした：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Emoji base path is not configured. */
		$log_i18n->debug( 'frierenEmojiBasePathMissing', __( 'mpuEmojiManager: 表情のベースパスが設定されていません', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. The ukagaka image container is missing. */
		$log_i18n->debug( 'frierenEmojiContainerMissing', __( 'mpuEmojiManager: #ukagaka_img コンテナが見つかりません', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console warning. %s is the failed emoji image URL. */
		$log_i18n->debug( 'frierenEmojiImageLoadFailed', __( 'mpuEmojiManager: 表情画像の読み込みに失敗しました：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the emoji name being shown. */
		$log_i18n->debug( 'frierenEmojiShown', __( 'mpuEmojiManager: 表情を表示します：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Emoji display is removed. */
		$log_i18n->debug( 'frierenEmojiRemoved', __( 'mpuEmojiManager: 表情を削除します', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the looping sequence that starts (idle or sleep). */
		$log_i18n->debug( 'frierenSleepIdleImageSelected', __( '🌙 / ☀️ 待機アニメーションを再生します：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Decoration loading is skipped because it already completed. */
		$log_i18n->debug( 'frierenDecorationsAlreadyLoaded', __( '装飾品は読み込み済みのため、重複読み込みをスキップします', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the number of decorations loaded from JSON config. */
		$log_i18n->debug( 'frierenDecorationConfigLoaded', __( 'JSON 設定から %s 個の装飾品を読み込みました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the decoration type whose transparent area was clicked. */
		$log_i18n->debug( 'frierenDecorationTransparentClickIgnored', __( '透明領域がクリックされたため無視します：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the decoration type hit by pixel detection. */
		$log_i18n->debug( 'frierenDecorationPixelHitClicked', __( '装飾品がクリックされました（ピクセルヒット）：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %1$s is the decoration type, %2$s is the canvas size. */
		$log_i18n->debug( 'frierenPixelDetectionCanvasCreated', __( 'ピクセル検出 Canvas を作成しました：%1$s、%2$s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Values are decoration type, pixel coordinates, alpha, and hit threshold. */
		$log_i18n->debug( 'frierenPixelDetectionSample', __( 'ピクセル検出：%1$s、x=%2$s、y=%3$s、alpha=%4$s、threshold=%5$s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Frieren has awakened; forceWakeUp may be appended as a separate suffix. */
		$log_i18n->debug( 'frierenAwakened', __( '☀️ フリーレンが目を覚ましました！', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Wake animation frames are being played. */
		$log_i18n->debug( 'frierenWakeAnimationPlaying', __( '👀 目覚めアニメーションを再生します', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is whether the book-flip animation should be skipped. */
		$log_i18n->debug( 'frierenWakeAnimationStarted', __( '🌅 目覚めアニメーションを開始します。skipBookFlip = %s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Book-flip animation plays after wake. */
		$log_i18n->debug( 'frierenPostWakeBookFlipPlaying', __( '📖 目覚め後にページめくりアニメーションを再生します', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Book-flip animation is skipped after wake. */
		$log_i18n->debug( 'frierenPostWakeBookFlipSkipped', __( '📖 目覚め後のページめくりアニメーションをスキップします', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Book-flip animation is skipped during sleep mode. */
		$log_i18n->debug( 'frierenSleepModeBookFlipSkipped', __( '🌙 睡眠モード：ページめくりアニメーションをスキップします', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Book-flip animation is skipped for manual wake dialogue. */
		$log_i18n->debug( 'frierenManualWakeDialogueBookFlipSkipped', __( '📖 手動の目覚め会話：ページめくりアニメーションをスキップします', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the decoration type passed to the click handler. */
		$log_i18n->debug( 'frierenDecorationClickHandled', __( 'handleDecorationClick が呼び出されました。装飾品タイプ：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Decoration click is ignored while a decoration dialog is active. */
		$log_i18n->debug( 'frierenDecorationClickIgnoredDialogActive', __( '装飾品会話中のため、今回のクリックを無視します', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Decoration dialog is skipped because AI is disabled. */
		$log_i18n->debug( 'frierenDecorationDialogSkippedAiDisabled', __( 'AI 機能が有効ではないため、装飾品会話をスキップします', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Additional argument is the cancelled decoration click request ID. */
		$log_i18n->debug( 'frierenDecorationClickRequestCancelled', __( '装飾品クリック：リクエストをキャンセルしました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Decoration dialog completed and state was restored. */
		$log_i18n->debug( 'frierenDecorationDialogCompletedStateRestored', __( '装飾品会話が完了し、状態を復元しました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %1$s is the zone name, %2$s is the relative Y coordinate. */
		$log_i18n->debug( 'frierenTouchZoneDetected', __( 'タッチ領域検出：%1$s、relativeY=%2$s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the handled touch zone name. */
		$log_i18n->debug( 'frierenTouchZoneHandled', __( 'handleTouchZone が呼び出されました。領域：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the touch zone currently in cooldown. */
		$log_i18n->debug( 'frierenTouchZoneClickIgnoredCooldown', __( '領域がクールダウン中のため、クリックを無視します：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %s is the touch zone entering cooldown after reaching its click limit. */
		$log_i18n->debug( 'frierenTouchZoneClickLimitReached', __( '領域のクリック上限に達したため、クールダウンに入ります：%s', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Additional argument is the cancelled touch zone request ID. */
		$log_i18n->debug( 'frierenTouchZoneRequestCancelled', __( 'タッチ領域クリック：リクエストをキャンセルしました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Character touch event handlers have been bound. */
		$log_i18n->debug( 'frierenTouchEventsBound', __( 'キャラクターのタッチイベントを設定しました', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. %1$s is the touch zone name, %2$s is the cooldown duration in seconds. */
		$log_i18n->debug( 'frierenTouchZoneCooldownStarted', __( '領域がクールダウンに入りました：%1$s、クールダウン時間：%2$s 秒', 'mp-ukagaka' ), array( 'scope' => 'frieren' ) );
		/* translators: debug console log. Loading message display is skipped because the sleep message is active. */
		$log_i18n->debug( 'dialogLoadingMessageSkippedSleepMessage', __( '🌙 睡眠モード：睡眠メッセージを検出したため、読み込みメッセージの表示をスキップします', 'mp-ukagaka' ) );
		/* translators: debug console warning. External dialogue file has no usable content. */
		$log_i18n->debug( 'dialogExternalFileEmpty', __( 'loadExternalDialog: 会話ファイルが空です', 'mp-ukagaka' ) );
		/* translators: debug console log. Dialogue file is empty while LLM replacement mode is active. */
		$log_i18n->debug( 'dialogExternalFileEmptyLlmFallback', __( 'loadExternalDialog: LLM 置換会話モードのため会話ファイルが空です。LLM 生成に依存します', 'mp-ukagaka' ) );
		/* translators: debug console log. Fallback dialogue data loaded but first line display is suppressed. */
		$log_i18n->debug( 'dialogFallbackLoadedFirstLineSuppressed', __( 'loadExternalDialog: LLM 置換会話モードでフォールバック会話データを読み込みましたが、最初の一文は表示しません', 'mp-ukagaka' ) );
		/* translators: debug console log. Duplicate display of the first dialogue line was blocked. */
		$log_i18n->debug( 'dialogFirstLineDuplicateBlocked', __( 'loadExternalDialog: 最初の会話文を重複表示しようとしたため阻止しました', 'mp-ukagaka' ) );
		/* translators: debug console log. First built-in dialogue is skipped while asleep and not awakened. */
		$log_i18n->debug( 'dialogFirstLineSkippedUnawokenSleepMode', __( '🌙 睡眠モードでまだ目を覚ましていないため、最初の内蔵会話をスキップし、睡眠メッセージを維持します', 'mp-ukagaka' ) );
		/* translators: debug console warning. %s is the backend error message. */
		$log_i18n->debug( 'dialogBackendErrorUseEmptyFallback', __( 'loadExternalDialog: バックエンドがエラーを返したため、空の mpuMsgList をフォールバックとして設定します - %s', 'mp-ukagaka' ) );
		/* translators: debug console warning. Dialogue loading failed and an empty message list is used as fallback. */
		$log_i18n->debug( 'dialogLoadFailedUseEmptyFallback', __( 'loadExternalDialog: 読み込みに失敗したため、空の mpuMsgList をフォールバックとして設定します', 'mp-ukagaka' ) );
		/* translators: debug console log. Emoji base path is not configured. */
		$log_i18n->debug( 'emojiBasePathMissing', __( 'mpuEmojiManager: 表情のベースパスが設定されていません', 'mp-ukagaka' ) );
		/* translators: debug console log. The ukagaka image container is missing. */
		$log_i18n->debug( 'emojiContainerMissing', __( 'mpuEmojiManager: #ukagaka_img コンテナが見つかりません', 'mp-ukagaka' ) );
		/* translators: debug console warning. %s is the failed emoji image URL. */
		$log_i18n->debug( 'emojiImageLoadFailed', __( 'mpuEmojiManager: 表情画像の読み込みに失敗しました：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. %s is the emoji name being shown. */
		$log_i18n->debug( 'emojiShown', __( 'mpuEmojiManager: 表情を表示します：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. Emoji display is removed. */
		$log_i18n->debug( 'emojiRemoved', __( 'mpuEmojiManager: 表情を削除します', 'mp-ukagaka' ) );
		/* translators: debug console log. First-visitor greeting is skipped during sleep mode. */
		$log_i18n->debug( 'greetingSkippedSleepMode', __( '🌙 睡眠モード：初回訪問者への挨拶をスキップし、キャラクターを休ませます', 'mp-ukagaka' ) );
		/* translators: debug console log label. The visitor information object is passed as a separate console argument for first-visitor greeting. */
		$log_i18n->debug( 'greetingVisitorInfo', __( '訪問者情報：', 'mp-ukagaka' ) );
		/* translators: debug console log. First-visitor greeting was added to history and saved. */
		$log_i18n->debug( 'greetingSavedToHistory', __( 'mpu_greet_first_visitor: 挨拶を履歴に追加して保存しました', 'mp-ukagaka' ) );
		/* translators: debug console warning. Chat history cannot be saved because the save function is missing. */
		$log_i18n->debug( 'greetingSaveHistoryFunctionMissing', __( 'mpu_greet_first_visitor: mpu_saveChatHistory 関数が存在しないため、会話履歴を保存できません', 'mp-ukagaka' ) );
		/* translators: debug console warning. Greeting cannot be added because chat history is unavailable. */
		$log_i18n->debug( 'greetingChatHistoryUnavailable', __( 'mpu_greet_first_visitor: window.mpuChatHistory が初期化されていないか配列ではないため、会話履歴に追加できません', 'mp-ukagaka' ) );
		/* translators: debug console warning. %s is the failed first-visitor greeting response object. */
		$log_i18n->debug( 'greetingFirstVisitorFailed', __( '初回訪問者への挨拶に失敗しました：%s', 'mp-ukagaka' ) );
		/* translators: debug console log. Browser reload cleared chat history and the chat session ID. */
		$log_i18n->debug( 'pageReloadClearedChatSession', __( '🔄 ページの再読み込みを検出したため、会話履歴とセッション ID をクリアしました', 'mp-ukagaka' ) );
	}

	$l10n = array(
		// AI 相關訊息
		'loadingArticle'             => __( '…ああ、記事か。どれどれ…', 'mp-ukagaka' ),
		'loadingOwnDiary'            => __( '…あ、これ私の…', 'mp-ukagaka' ),
		'diaryTitlePrefix'           => $diary_title_prefix,
		'unknownVisitor'             => __( '…あ、知らない人間だ…', 'mp-ukagaka' ),
		'apiMagicInsufficient'       => __( '…ちょっと待って。API魔力が足りない', 'mp-ukagaka' ),
		'thinkingMessage'            => __( 'えっと…何を話せばいいかな…', 'mp-ukagaka' ),
		// 錯誤訊息
		'dialogLoadFailed'           => __( 'ダイアログファイルの読み込みに失敗しました。後でもう一度お試しください。', 'mp-ukagaka' ),
		'dialogEmpty'                => __( 'ダイアログファイルが空です。内容を確認してください', 'mp-ukagaka' ),
		'dialogNotLoaded'            => __( 'ダイアログがまだ読み込まれていません。お待ちください...', 'mp-ukagaka' ),
		'llmError'                   => __( 'LLM 接続に失敗しました', 'mp-ukagaka' ),
		'processingError'            => __( 'ダイアログデータの処理中にエラーが発生しました。後でもう一度お試しください。', 'mp-ukagaka' ),
		'loadingFailed'              => __( '読み込みに失敗しました。後でもう一度お試しください。', 'mp-ukagaka' ),
		'errorOccurred'              => __( 'エラーが発生しました。後でもう一度お試しください。', 'mp-ukagaka' ),
		'duplicateRequest'           => __( '重複したリクエストが存在します。後でもう一度お試しください。', 'mp-ukagaka' ),
		'requestFailed'              => __( 'リクエストに失敗しました', 'mp-ukagaka' ),
		'securityVerificationFailed' => __( 'セキュリティ検証に失敗しました', 'mp-ukagaka' ),
		'animationLoadFailed'        => __( 'アニメーションモジュールの読み込みに失敗しました。ページを更新してください。', 'mp-ukagaka' ),
		'connectionError'            => __( '（…通信状況が良くないみたいだ…）', 'mp-ukagaka' ),
		// 互動對話模式
		'chatExit'                   => __( '……', 'mp-ukagaka' ),
		'chatWelcome'                => __( '何か話したいことはありますか？', 'mp-ukagaka' ),
		'executingTool'              => __( '（…%sを実行中…）', 'mp-ukagaka' ),
		// Stream state badge labels（v2.18 #4：runtime 驗收用，data-mpu-stream-state 對應）
		'streamStates'               => array(
			'thinking'  => __( '考え中…', 'mp-ukagaka' ),
			'streaming' => __( '応答中…', 'mp-ukagaka' ),
			'tool'      => __( '調べてる…', 'mp-ukagaka' ),
			'status'    => __( '応答中…', 'mp-ukagaka' ),
			'error'     => __( 'エラー', 'mp-ukagaka' ),
			'timeout'   => __( 'タイムアウト', 'mp-ukagaka' ),
			'busy'      => __( '混雑中…', 'mp-ukagaka' ),
		),
		'okButtonLabels'             => array(
			'next'      => __( '次へ', 'mp-ukagaka' ),
			/* translators: aria-label of the dialog's OK button in chat mode, where it sends the typed message. */
			'send'      => __( '送信', 'mp-ukagaka' ),
			/* translators: aria-label of the dialog's OK button while the gift picker is open, where it gives the gift with the typed note. */
			'gift'      => __( '贈り物を渡す', 'mp-ukagaka' ),
			'stopStory' => __( '追憶を止める', 'mp-ukagaka' ),
		),
		'secretMenu'                 => array(
			'title'         => __( '封印の魔導書', 'mp-ukagaka' ),
			'opening'       => __( '何をしようか。', 'mp-ukagaka' ),
			'otherOpening'  => __( '少し寄り道しようか。', 'mp-ukagaka' ),
			'stories'       => __( '追憶紀行', 'mp-ukagaka' ),
			'settings'      => __( '術式調整', 'mp-ukagaka' ),
			'pulse'         => __( '魔力感知', 'mp-ukagaka' ),
			/* translators: %s: observed count, country, or magical device description; multiple placeholders follow observation order. */
			'pulseRecent'   => __( '最近30分ほどの間に訪ねた旅人は%s人。', 'mp-ukagaka' ),
			/* translators: %s: observed count, country, or magical device description; multiple placeholders follow observation order. */
			'pulseWeek'     => __( 'この七日間の来訪は%s回だね。', 'mp-ukagaka' ),
			/* translators: %s: observed count, country, or magical device description; multiple placeholders follow observation order. */
			'pulseCountry'  => __( '一番多い出身地は%sみたい。', 'mp-ukagaka' ),
			'pulseNoOrigin' => __( '出身地までは、まだ読み取れないね。', 'mp-ukagaka' ),
			/* translators: %s: observed count, country, or magical device description; multiple placeholders follow observation order. */
			'pulseRecords'  => __( 'この地の書庫には%1$s冊の記録と、%2$sの言葉が残っている。', 'mp-ukagaka' ),
			/* translators: %s: observed count, country, or magical device description; multiple placeholders follow observation order. */
			'pulseLastPost' => __( '新しい記録は%s日前のものだね。', 'mp-ukagaka' ),
			'pulseNoPost'   => __( '新しい記録はまだないみたい。', 'mp-ukagaka' ),
			'pulseUnknown'  => __( 'この地の気配は、今はうまく読み取れないね。', 'mp-ukagaka' ),
			'pulseSteady'   => __( '……まあまあの魔力ね。', 'mp-ukagaka' ),
			/* translators: %s: observed count, country, or magical device description; multiple placeholders follow observation order. */
			'pulseDevice'   => __( '君の魔導具は、%sという感じかな。', 'mp-ukagaka' ),
			'pulseCircuitL' => __( '回路は控えめ', 'mp-ukagaka' ),
			'pulseCircuitM' => __( '回路は安定', 'mp-ukagaka' ),
			'pulseCircuitH' => __( '回路は余裕がある', 'mp-ukagaka' ),
			'pulseCrystalL' => __( '記憶水晶は小ぶり', 'mp-ukagaka' ),
			'pulseCrystalM' => __( '記憶水晶は程よい', 'mp-ukagaka' ),
			'pulseCrystalH' => __( '記憶水晶は広々', 'mp-ukagaka' ),
			'pulseCastingL' => __( '術式はゆっくり', 'mp-ukagaka' ),
			'pulseCastingM' => __( '術式は落ち着いている', 'mp-ukagaka' ),
			'pulseCastingH' => __( '術式は軽やか', 'mp-ukagaka' ),
			'timer'         => __( '茶香読書', 'mp-ukagaka' ),
			'timerTea'      => __( '紅茶を淹れる', 'mp-ukagaka' ),
			'timerBreak'    => __( 'ひと休み', 'mp-ukagaka' ),
			'teaSteeping'   => __( '紅茶…', 'mp-ukagaka' ),
			'timerFocus'    => __( '読書に集中', 'mp-ukagaka' ),
			'timerChange'   => __( '切り替え', 'mp-ukagaka' ),
			'timerStop'     => __( 'やめる', 'mp-ukagaka' ),
			'timerDone'     => __( '完了', 'mp-ukagaka' ),
			'timerDismiss'  => __( '通知を消す', 'mp-ukagaka' ),
			'timerAgain'    => __( 'もう一度', 'mp-ukagaka' ),
			'teaReady'      => __( '紅茶が入ったよ。', 'mp-ukagaka' ),
			'breakReady'    => __( 'そろそろ続きにしようか。', 'mp-ukagaka' ),
			'restReady'     => __( 'そろそろ一休みしようか。', 'mp-ukagaka' ),
			'minutes'       => __( '分', 'mp-ukagaka' ),
			'explore'       => __( '迷宮探索', 'mp-ukagaka' ),
			'dungeonIntro'  => __( 'どのあたりまで潜ってみようか。', 'mp-ukagaka' ),
			'dungeonSoon'   => __( '準備中', 'mp-ukagaka' ),
			'dungeonLog'    => __( '記録を見る', 'mp-ukagaka' ),
			'dungeonLogHdr' => __( '冒険の記録', 'mp-ukagaka' ),
			'dungeonGold'   => __( '所持金', 'mp-ukagaka' ),
			'dungeonFloor'  => __( '最深', 'mp-ukagaka' ),
			'dungeonClears' => __( '踏破', 'mp-ukagaka' ),
			'dungeonMimics' => __( 'ミミック', 'mp-ukagaka' ),
			'dungeonSpells' => __( '民間魔法', 'mp-ukagaka' ),
			'dungeonOpen'   => __( '開ける', 'mp-ukagaka' ),
			'dungeonOpen2'  => __( 'それでも開ける', 'mp-ukagaka' ),
			'dungeonCheck'  => __( '鑑定', 'mp-ukagaka' ),
			'dungeonSkip'   => __( '素通りする', 'mp-ukagaka' ),
			'dungeonLeave'  => __( '帰る', 'mp-ukagaka' ),
			'dungeonResult' => __( '結果へ', 'mp-ukagaka' ),
			'dungeonClear'  => __( '探索完了', 'mp-ukagaka' ),
			'dungeonWarp'   => __( '玄関へ転移', 'mp-ukagaka' ),
			'dungeonBack'   => __( '帰還', 'mp-ukagaka' ),
			'dungeonSleep'  => __( '記録して戻る', 'mp-ukagaka' ),
			'dungeonRescue' => __( '救援帰還', 'mp-ukagaka' ),
			'dungeonElite'  => __( '＊ 強敵出現 ＊', 'mp-ukagaka' ),
			'dungeonReqLv'  => __( '討伐必要', 'mp-ukagaka' ),
			'dungeonFight'  => __( '戦う', 'mp-ukagaka' ),
			'dungeonAvoid'  => __( '回避する', 'mp-ukagaka' ),
			'dungeonHint'   => __( '帰るか、最後まで進むと記録されるよ。', 'mp-ukagaka' ),
			'dungeonElites' => __( '強敵討伐録', 'mp-ukagaka' ),
			'dungeonTabLog' => __( '記録・魔法', 'mp-ukagaka' ),
			'dungeonTabElt' => __( '強敵討伐録', 'mp-ukagaka' ),
			'dungeonDefeat' => __( '討伐済み', 'mp-ukagaka' ),
			'dungeonUndef'  => __( '未討伐', 'mp-ukagaka' ),
			'dungeonTimes'  => __( '回', 'mp-ukagaka' ),
			'dungeonSync'   => __( '前回の探索記録を同期できていません。少し待ってからもう一度お試しください。', 'mp-ukagaka' ),
			'close'         => __( '閉じる', 'mp-ukagaka' ),
			'back'          => __( '戻る', 'mp-ukagaka' ),
			'next'          => __( '次へ', 'mp-ukagaka' ),
			'first'         => __( '最初へ', 'mp-ukagaka' ),
			'stopStory'     => __( '追憶を止める', 'mp-ukagaka' ),
			'sleeping'      => __( '……いまは寝ているみたい', 'mp-ukagaka' ),
			'noStory'       => __( '辿れる追憶がない', 'mp-ukagaka' ),
			'unavailable'   => __( 'まだ読めないページ', 'mp-ukagaka' ),
			'temporary'     => __( 'このページだけ', 'mp-ukagaka' ),
			'defaultTheme'  => __( '羊皮紙', 'mp-ukagaka' ),
			'sapphireTheme' => __( '青', 'mp-ukagaka' ),
			'crimsonTheme'  => __( '赤', 'mp-ukagaka' ),
			'forestTheme'   => __( '緑', 'mp-ukagaka' ),
			'site'          => __( 'サイト', 'mp-ukagaka' ),
			'noStyle'       => __( '配色はサイトの設定で固定されています', 'mp-ukagaka' ),
			'slow'          => __( '遅い', 'mp-ukagaka' ),
			'normal'        => __( '普通', 'mp-ukagaka' ),
			'fast'          => __( '速い', 'mp-ukagaka' ),
			'instant'       => __( '即時', 'mp-ukagaka' ),
			'siteSpeed'     => __( '速さを元に戻す', 'mp-ukagaka' ),
			'preview'       => __( '魔導書を読んでみよう。', 'mp-ukagaka' ),
			'seal'          => __( '封印し直す', 'mp-ukagaka' ),
		),
		'logs'                       => $log_i18n ? $log_i18n->logs() : array(),
	);

	if ( mpu_is_frontend_debug_mode() ) {
		$l10n['logsDebug'] = $log_i18n ? $log_i18n->logs_debug() : array();
	}

	wp_localize_script( $l10n_handle, 'mpuL10n', $l10n );

	// 純資料 boot 變數：掛在最早的 script handle 之前（自 mpu_head() 移入）.
	wp_add_inline_script( $base_handle, mpu_frontend_boot_inline_js( $mpu_opt ), 'before' );

	// bootstrap 邏輯：掛在 canvas manager（ukagaka-anime.js / bundle）之後（自 mpu_head() 移入）.
	wp_add_inline_script( $anime_handle, mpu_frontend_bootstrap_inline_js( $mpu_opt ), 'after' );

	// 使用者自訂 JS（extend.js_area）：掛在 bootstrap inline 之後（自 mpu_head() 移入）。
	// 同一 handle 的多個 'after' inline 依註冊順序輸出，因此自訂 JS 的 ready callback
	// 仍在 bootstrap callback 之後註冊（保持搬移前的相對順序），且此時 boot 純資料
	// 變數已定義，自訂 JS 可同步讀取.
	if ( ! empty( $mpu_opt['extend']['js_area'] ) ) {
		wp_add_inline_script( $anime_handle, stripslashes( $mpu_opt['extend']['js_area'] ), 'after' );
	}
}
add_action( 'wp_enqueue_scripts', 'mpu_enqueue_frontend_assets' );

/**
 * 組裝前端 bootstrap inline JS（自 mpu_head() 移入 enqueue 流程）。
 *
 * 內容為 document.ready callback：呼叫 REST /init 初始化 canvas，
 * 並依 cookie 還原角色／對話框的顯示狀態。掛在 canvas manager
 * （ukagaka-anime.js / bundle）handle 的 'after' 位置，保證執行時
 * mpuCanvasManager 已定義。引用的 mpuRestUrl / mpuRestNonce 由
 * mpu_head() 於 <head> 輸出；mpuInfo / mpuInitParams 由
 * mpu_frontend_boot_inline_js() 於更早的 handle 輸出。
 *
 * @param array $mpu_opt Plugin options array.
 * @return string Inline JS wrapped in a jQuery ready callback.
 */
function mpu_frontend_bootstrap_inline_js( $mpu_opt ) {
	$js = '
    jQuery(document).ready(function($) {
        if (typeof window.mpuCanvasManager !== "undefined" && $("#cur_ukagaka").length > 0) {
            $.ajax({
                url: mpuRestUrl + "init",
                type: "GET",
                beforeSend: function(xhr) {
                    xhr.setRequestHeader("X-WP-Nonce", mpuRestNonce);
                },
                data: {
                    ukagaka_num: mpuInitParams.ukagaka_num
                },
                dataType: "json",
                success: function(response) {
                    if (response.success) {
                        if (response.shell_info) {
                            window.mpuCanvasManager.init(
                                response.shell_info,
                                response.ukagaka_name,
                                response.ukagaka_num
                            );
                        }
                        window.mpuInitData = response;
                        window.mpuPersonalityId = response.personality_id || null;
                        window.mpuDecorationsBaseUrl = response.decorations_base_url;
                        window.mpuDecorationConfig = response.decoration_config;
                        window.mpuTouchZones = response.touchzones;
                        window.mpuShowDecorations = response.show_decorations;
                        window.mpuEmojiBaseUrl = response.emoji_base_url;
                        window.mpuSupportedEmojis = response.supported_emojis;
                        window.mpuEmojiMappings = response.emoji_mappings;
                        window.mpuSettings = response.settings;
                        $(document).trigger("mpuInitComplete", [response]);
                    } else {
                        console.error("[MP Ukagaka] Init failed:", response.error || "Unknown error");
                    }
                },
                error: function(xhr, status, error) {
                    console.error("[MP Ukagaka] AJAX init failed:", error);
                }
            });
        }

        var showRobot = mpu_getCookie("mpuRobot");
        var showMsg   = mpu_getCookie("mpuMsg");
        if (showRobot==null) {';

	if ( empty( $mpu_opt['show_ukagaka'] ) ) {
		$js .= '
            $("#show_ukagaka").html(mpuInfo.robot[0]);
            $("#ukagaka").fadeOut(400);';
	}

	$js .= '
        } else if (showRobot=="hidden") {
            $("#show_ukagaka").html(mpuInfo.robot[0]);
            $("#ukagaka").fadeOut(400);
        }
        if (showMsg==null) {';

	if ( empty( $mpu_opt['show_msg'] ) ) {
		$js .= '
            $("#show_msg").html(mpuInfo.msg[0]);
            $("#ukagaka_msgbox").fadeOut(400);';
	}

	$js .= '
        } else if (showMsg=="hidden") {
            $("#show_msg").html(mpuInfo.msg[0]);
            $("#ukagaka_msgbox").fadeOut(400);
        }
    });';

	return $js;
}

/**
 * 組裝前端 boot「純資料」變數的 inline JS（自 mpu_head() 移入 enqueue 流程）。
 *
 * 輸出掛在最早的 script handle（mpu-bundle / mpu-base）的 'before' 位置，
 * 確保所有模組腳本在 parse 階段即可讀取這些全域變數。
 * ukagaka-base.js / ukagaka-chat-send.js / ukagaka-features.js 以 `=== true` 嚴格比較讀取 mpuPreSettings，
 * 必須以 wp_json_encode 保持原生布林／數值型別，不可改用 wp_localize_script
 * （top-level 純量會被轉成字串）。per-request 的 mpuRestUrl / mpuRestNonce /
 * mpuSessionToken / mpuDebugMode 不在此處，仍由 mpu_head() 輸出。
 *
 * @param array $mpu_opt Plugin options array.
 * @return string Inline JS defining the mpu* boot globals.
 */
function mpu_frontend_boot_inline_js( $mpu_opt ) {
	$page_context = array(
		'postId' => is_singular() ? (int) get_queried_object_id() : 0,
	);

	// ★ 先獲取當前 personality_id，再用於睡眠判定
	// 獲取伺服器端的深夜睡眠時間判定（統一時間來源，避免客戶端/伺服器時區差異）.
	$current_personality = function_exists( 'mpu_get_current_personality_id' )
		? mpu_get_current_personality_id()
		: 'Frieren';

	$is_deep_sleep_time = function_exists( 'mpu_is_deep_sleep_time' ) ? mpu_is_deep_sleep_time( $current_personality ) : false;

	$info = array(
		'robot'           => array( __( 'キャラを表示 ▲', 'mp-ukagaka' ), __( 'キャラを隠す ▼', 'mp-ukagaka' ) ),
		'msg'             => array( __( '会話を表示 ▲', 'mp-ukagaka' ), __( '会話を隠す ▼', 'mp-ukagaka' ) ),
		'isDeepSleepTime' => (bool) $is_deep_sleep_time,
	);

	$ollama_replace    = function_exists( 'mpu_is_llm_replace_dialogue_enabled' )
		? mpu_is_llm_replace_dialogue_enabled()
		: false;
	$typewriter_speed  = isset( $mpu_opt['typewriter_speed'] ) ? intval( $mpu_opt['typewriter_speed'] ) : 40;
	$ai_enabled        = isset( $mpu_opt['ai_enabled'] ) && $mpu_opt['ai_enabled'];
	$streaming_enabled = false;
	if ( class_exists( 'MPU_AI_Provider_Factory' ) && function_exists( 'mpu_get_current_provider' ) ) {
		$current_provider  = mpu_get_current_provider( $mpu_opt );
		$provider_instance = MPU_AI_Provider_Factory::get_provider( $current_provider );
		if ( ! is_wp_error( $provider_instance ) && is_object( $provider_instance ) && method_exists( $provider_instance, 'supports' ) ) {
			// Graceful degradation: SSE stream requires php-curl
			$streaming_enabled = function_exists( 'curl_init' ) && $provider_instance->supports( MPU_AI_Provider_Base::FEATURE_STREAMING );
		}
	}

	$is_admin_user = current_user_can( 'manage_options' );
	$pre_settings  = array(
		'ollama_replace'       => (bool) $ollama_replace,
		'typewriter_speed'     => $typewriter_speed,
		'builtin_dialog_style' => empty( $mpu_opt['no_style'] ),
		'streaming_enabled'    => (bool) $streaming_enabled,
		'is_admin'             => $is_admin_user,
		'current_user_id'      => $is_admin_user ? get_current_user_id() : 0,
		'rest_nonce'           => $is_admin_user ? wp_create_nonce( 'wp_rest' ) : '',
	);

	// 從 cookie 讀取 ukagaka_num（與 mpu_html() 保持一致）.
	$ukagaka_num = $mpu_opt['cur_ukagaka'] ?? 'default_1';
	if ( isset( $_COOKIE[ 'mpu_ukagaka_' . COOKIEHASH ] ) ) {
		$cookie_num = sanitize_text_field( $_COOKIE[ 'mpu_ukagaka_' . COOKIEHASH ] );
		if ( ! empty( $mpu_opt['ukagakas'][ $cookie_num ] ) ) {
			$ukagaka_num = $cookie_num;
		}
	}

	$js  = 'var mpuPageContext = ' . wp_json_encode( $page_context ) . ";\n";
	$js .= 'var mpuInfo = ' . wp_json_encode( $info ) . ";\n";
	$js .= 'var mpuPreSettings = ' . wp_json_encode( $pre_settings ) . ";\n";
	$js .= 'var mpuAiEnabled = ' . wp_json_encode( (bool) $ai_enabled ) . ";\n";
	// 裝飾配置改為 AJAX 延遲載入（避免在網頁原始碼中暴露圖片路徑）
	// 前端會透過 mpu_get_decoration_config AJAX 動態獲取裝飾配置.
	// 輸出 ukagaka_num 供前端 AJAX 載入使用（不直接輸出 shellInfo，改用 AJAX 延遲載入）.
	$js .= 'var mpuInitParams = ' . wp_json_encode( array( 'ukagaka_num' => $ukagaka_num ) ) . ';';

	return $js;
}

/**
 * Determine whether front-end debug behavior should be enabled.
 *
 * Keep this as the single source of truth for browser debug logging and future
 * debug-only localized payloads. WP_DEBUG alone is intentionally not enough,
 * because anonymous visitors should not receive verbose diagnostic output.
 */
function mpu_is_frontend_debug_mode() {
	$enabled = defined( 'WP_DEBUG' ) && WP_DEBUG && current_user_can( 'manage_options' );

	return (bool) apply_filters( 'mpu_frontend_debug_mode', $enabled );
}

function mpu_head() {
	if ( ! mpu_is_show_page() ) {
		return;
	}

	// 純資料變數已移至 mpu_frontend_boot_inline_js()、bootstrap 邏輯與使用者自訂
	// js_area 已移至 enqueue 流程（掛在對應 handle 輸出）。
	// 此處只保留 per-request 值（不可靜態化，避免 full-page cache 汙染）.
	echo "<script type=\"text/javascript\">\n";
	echo "var mpuRestUrl = '" . esc_url_raw( rest_url( 'mp-ukagaka/v1/' ) ) . "';\n";
	echo "var mpuRestNonce = '" . wp_create_nonce( 'wp_rest' ) . "';\n";
	echo 'window.mpuDebugMode = ' . wp_json_encode( mpu_is_frontend_debug_mode() ) . ";\n";
	// Token 不再嵌入 HTML（避免 full-page cache 把第一訪客 token 送給他人）
	// JS 會在首次 API 呼叫前透過 /session-token 端點懶取得
	echo "var mpuSessionToken = null;\n";
	echo "</script>\n";
}
add_action( 'wp_head', 'mpu_head' );
