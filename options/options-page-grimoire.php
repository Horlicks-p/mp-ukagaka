<?php
/**
 * Admin page cur_page=10: Adventurer Record & Sealed Grimoire dungeon settings (Phase 5A).
 *
 * Displays the logged-in administrator's official user_meta progress, folk spell compendium,
 * exploration + site achievement titles, recent 10 deterministic short travelogues, dungeon
 * quota settings, and an independent reset control. Makes zero LLM calls.
 *
 * @package MP_Ukagaka
 * @subpackage Admin
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! current_user_can( 'manage_options' ) ) {
	return;
}

$mpu_opt        = mpu_get_option();
$cur_ukagaka    = $mpu_opt['cur_ukagaka'] ?? 'default_1';
$personality_id = function_exists( 'mpu_resolve_personality_id' ) ? mpu_resolve_personality_id( $cur_ukagaka ) : 'Frieren';
$dungeon_cat    = function_exists( 'mpu_load_personality_dungeon' ) ? mpu_load_personality_dungeon( $personality_id, false ) : null;
$titles_cat     = function_exists( 'mpu_load_personality_titles' ) ? mpu_load_personality_titles( $personality_id ) : null;
$user_id        = get_current_user_id();
$page_url       = admin_url( 'options-general.php?page=' . $base_name . '&cur_page=10' );

$progress = function_exists( 'mpu_grimoire_get_progress' )
	? mpu_grimoire_get_progress( $user_id, $personality_id, $dungeon_cat )
	: array();

// Auto-recompute site achievements when visiting the admin panel (Spec §5.3, zero LLM calls).
$site_metrics = function_exists( 'mpu_grimoire_get_site_metrics' )
	? mpu_grimoire_get_site_metrics()
	: array(
		'published_posts'   => 0,
		'approved_comments' => 0,
		'site_age_years'    => 0,
	);
$title_eval   = function_exists( 'mpu_grimoire_evaluate_titles' )
	? mpu_grimoire_evaluate_titles( $user_id, $personality_id, $progress, $site_metrics )
	: array(
		'state'          => array(
			'equipped_title_id' => '',
			'unlocked'          => array(),
		),
		'newly_unlocked' => array(),
	);
$titles_state = $title_eval['state'];

$level_info   = function_exists( 'mpu_dungeon_level_from_exp' )
	? mpu_dungeon_level_from_exp( (int) ( $progress['exp'] ?? 0 ) )
	: array(
		'level'          => 1,
		'exp_into_level' => 0,
		'exp_for_next'   => 100,
	);
$exp_percent  = $level_info['exp_for_next'] > 0
	? min( 100, (int) round( ( $level_info['exp_into_level'] / $level_info['exp_for_next'] ) * 100 ) )
	: 0;
$equipped_id  = (string) ( $titles_state['equipped_title_id'] ?? '' );
$unlocked_map = is_array( $titles_state['unlocked'] ?? null ) ? $titles_state['unlocked'] : array();
$admin_note   = function_exists( 'mpu_grimoire_pick_admin_comment' )
	? mpu_grimoire_pick_admin_comment( $titles_cat, $dungeon_cat, $progress )
	: '';
$quota_status = class_exists( 'MPU_REST_Grimoire' )
	? MPU_REST_Grimoire::get_dungeon_site_daily_quota_status( $mpu_opt )
	: array(
		'cap'       => 100,
		'used'      => 0,
		'remaining' => 100,
	);

$owned_spells = is_array( $progress['folk_spells'] ?? null ) ? array_flip( $progress['folk_spells'] ) : array();
$all_spells   = is_array( $dungeon_cat['folk_spells'] ?? null ) ? $dungeon_cat['folk_spells'] : array();
$all_elites   = is_array( $dungeon_cat['elite_enemies'] ?? null ) ? $dungeon_cat['elite_enemies'] : array();
$defeated_map = is_array( $progress['defeated_enemies'] ?? null ) ? $progress['defeated_enemies'] : array();
$all_titles   = is_array( $titles_cat['titles'] ?? null ) ? $titles_cat['titles'] : array();
$region_names = array();
foreach ( (array) ( $dungeon_cat['regions'] ?? array() ) as $reg_item ) {
	if ( isset( $reg_item['id'], $reg_item['name'] ) ) {
		$region_names[ $reg_item['id'] ] = $reg_item['name'];
	}
}
$spell_by_id = array();
foreach ( $all_spells as $sp_item ) {
	if ( isset( $sp_item['id'] ) ) {
		$spell_by_id[ $sp_item['id'] ] = $sp_item;
	}
}
$title_by_enemy = array();
foreach ( $all_titles as $t_item ) {
	if ( 'enemy_defeated' === ( $t_item['condition']['type'] ?? '' ) && ! empty( $t_item['condition']['key'] ) ) {
		$title_by_enemy[ $t_item['condition']['key'] ] = $t_item;
	}
}
$defeated_elites_count = 0;
foreach ( $all_elites as $el_item ) {
	if ( ! empty( $defeated_map[ $el_item['id'] ]['count'] ) ) {
		++$defeated_elites_count;
	}
}
$recent_runs    = array_reverse( is_array( $progress['recent_runs'] ?? null ) ? $progress['recent_runs'] : array() );
$dng_enabled    = ! array_key_exists( 'grimoire_dungeon_enabled', $mpu_opt ) || ! empty( $mpu_opt['grimoire_dungeon_enabled'] );
$llm_enabled    = ! array_key_exists( 'grimoire_dungeon_llm_enabled', $mpu_opt ) || ! empty( $mpu_opt['grimoire_dungeon_llm_enabled'] );
$daily_runs     = isset( $mpu_opt['grimoire_dungeon_daily_llm_runs'] ) ? (int) $mpu_opt['grimoire_dungeon_daily_llm_runs'] : 3;
$admin_unlim    = ! array_key_exists( 'grimoire_dungeon_admin_unlimited', $mpu_opt ) || ! empty( $mpu_opt['grimoire_dungeon_admin_unlimited'] );
$site_daily_cap = isset( $mpu_opt['grimoire_dungeon_site_daily_llm_cap'] ) ? (int) $mpu_opt['grimoire_dungeon_site_daily_llm_cap'] : 100;
$site_conc_cap  = isset( $mpu_opt['grimoire_dungeon_site_concurrency_cap'] ) ? (int) $mpu_opt['grimoire_dungeon_site_concurrency_cap'] : 2;
?>
<style type="text/css">
	.mpu-grimoire-admin { display: grid; gap: 20px; }
	.mpu-grimoire-card { background: #fff; border: 1px solid var(--mpu-border, #d8d2e6); border-radius: 6px; padding: 18px 20px; }
	.mpu-grimoire-card h3 { margin: 0 0 12px 0; font-size: 16px; color: var(--mpu-text-heading, #3d2e63); border-bottom: 1px solid var(--mpu-border-light, #ece7f5); padding-bottom: 8px; }
	.mpu-grimoire-stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 10px; margin: 12px 0; }
	.mpu-grimoire-stat-box { background: #f8f6fc; border: 1px solid #e7e1f4; border-radius: 6px; padding: 10px 12px; }
	.mpu-grimoire-stat-box .label { font-size: 11px; color: #6e5ba0; display: block; }
	.mpu-grimoire-stat-box .value { font-size: 18px; font-weight: 700; color: #2f234d; }
	.mpu-grimoire-exp-wrap { margin: 10px 0 14px 0; }
	.mpu-grimoire-exp-bar { height: 10px; background: #ece7f5; border-radius: 999px; overflow: hidden; margin-top: 4px; }
	.mpu-grimoire-exp-fill { height: 100%; background: linear-gradient(90deg, #7b68ae, #a695d6); }
	.mpu-grimoire-comment { margin: 12px 0 0 0; padding: 10px 14px; background: #faf8fe; border-left: 3px solid #7b68ae; color: #47396b; font-size: 13px; }
	.mpu-grimoire-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
	.mpu-grimoire-item { border: 1px solid #e2dcf0; border-radius: 6px; padding: 12px; background: #fff; }
	.mpu-grimoire-item.is-locked { background: #f6f6f7; color: #787c82; filter: grayscale(0.85); }
	.mpu-grimoire-item .item-title { font-weight: 700; margin-bottom: 4px; }
	.mpu-grimoire-item .item-meta { font-size: 11px; color: #6e5ba0; margin-bottom: 6px; }
	.mpu-grimoire-item.is-locked .item-meta { color: #8c8f94; }
	.mpu-grimoire-runs { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
	.mpu-grimoire-runs li { padding: 10px 12px; background: #faf8fe; border: 1px solid #e9e3f5; border-radius: 5px; font-size: 13px; }
	.mpu-grimoire-runs .run-meta { font-size: 11px; color: #6e5ba0; margin-bottom: 4px; }
	.mpu-grimoire-form-table { width: 100%; border-collapse: collapse; }
	.mpu-grimoire-form-table th { text-align: left; width: 240px; padding: 8px 12px 8px 0; font-weight: 600; vertical-align: top; }
	.mpu-grimoire-form-table td { padding: 8px 0; }
	.mpu-grimoire-danger-zone { margin-top: 16px; padding-top: 14px; border-top: 1px solid #ece7f5; }
</style>

<div class="mpu-grimoire-admin">
	<!-- 1. 冒險者狀態卡 -->
	<div class="mpu-grimoire-card">
		<h3><?php esc_html_e( '⚔️ 冒險者狀態卡', 'mp-ukagaka' ); ?> <small style="font-weight:400;color:#6e5ba0;">(<?php echo esc_html( $personality_id ); ?>)</small></h3>
		<div class="mpu-grimoire-exp-wrap">
			<strong>Lv.<?php echo esc_html( (string) $level_info['level'] ); ?></strong>
			&nbsp;·&nbsp;
			<span>EXP <?php echo esc_html( $level_info['exp_into_level'] . ' / ' . $level_info['exp_for_next'] ); ?> (<?php echo esc_html( (string) $exp_percent ); ?>%)</span>
			<div class="mpu-grimoire-exp-bar" aria-label="EXP">
				<div class="mpu-grimoire-exp-fill" style="width: <?php echo esc_attr( (string) $exp_percent ); ?>%;"></div>
			</div>
		</div>

		<form method="post" action="<?php echo esc_url( $page_url ); ?>" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
			<?php wp_nonce_field( 'mpu_grimoire_equip_title', 'mpu_grimoire_equip_nonce' ); ?>
			<input type="hidden" name="mpu_action" value="equip_grimoire_title" />
			<input type="hidden" name="personality_id" value="<?php echo esc_attr( $personality_id ); ?>" />
			<label for="mpu_equipped_title_id"><strong><?php esc_html_e( '配戴稱號：', 'mp-ukagaka' ); ?></strong></label>
			<select id="mpu_equipped_title_id" name="title_id">
				<option value=""><?php esc_html_e( '（未配戴）', 'mp-ukagaka' ); ?></option>
				<?php foreach ( $all_titles as $title_item ) : ?>
					<?php if ( isset( $unlocked_map[ $title_item['id'] ] ) ) : ?>
						<option value="<?php echo esc_attr( $title_item['id'] ); ?>" <?php selected( $equipped_id, $title_item['id'] ); ?>>
							<?php echo esc_html( $title_item['name'] ); ?>
						</option>
					<?php endif; ?>
				<?php endforeach; ?>
			</select>
			<button type="submit" class="button button-secondary"><?php esc_html_e( '切換稱號', 'mp-ukagaka' ); ?></button>
		</form>

		<div class="mpu-grimoire-stats-grid">
			<div class="mpu-grimoire-stat-box">
				<span class="label"><?php esc_html_e( '所持金幣', 'mp-ukagaka' ); ?></span>
				<span class="value"><?php echo esc_html( number_format_i18n( (int) ( $progress['gold'] ?? 0 ) ) ); ?>G</span>
			</div>
			<div class="mpu-grimoire-stat-box">
				<span class="label"><?php esc_html_e( '最深層', 'mp-ukagaka' ); ?></span>
				<span class="value">B<?php echo esc_html( (string) ( $progress['max_floor'] ?? 1 ) ); ?>F</span>
			</div>
			<div class="mpu-grimoire-stat-box">
				<span class="label"><?php esc_html_e( '探索完成', 'mp-ukagaka' ); ?></span>
				<span class="value"><?php echo esc_html( (string) ( $progress['completed_runs'] ?? 0 ) ); ?></span>
			</div>
			<div class="mpu-grimoire-stat-box">
				<span class="label"><?php esc_html_e( '魔物擊退', 'mp-ukagaka' ); ?></span>
				<span class="value"><?php echo esc_html( (string) ( $progress['monsters_defeated'] ?? 0 ) ); ?></span>
			</div>
			<div class="mpu-grimoire-stat-box">
				<span class="label"><?php esc_html_e( 'ミミック被害', 'mp-ukagaka' ); ?></span>
				<span class="value"><?php echo esc_html( (string) ( $progress['mimic_bites'] ?? 0 ) ); ?></span>
			</div>
			<div class="mpu-grimoire-stat-box">
				<span class="label"><?php esc_html_e( '今日全站 LLM 剩餘', 'mp-ukagaka' ); ?></span>
				<span class="value"><?php echo esc_html( $quota_status['remaining'] . ' / ' . $quota_status['cap'] ); ?></span>
			</div>
		</div>

		<?php if ( '' !== $admin_note ) : ?>
			<p class="mpu-grimoire-comment">「<?php echo esc_html( $admin_note ); ?>」</p>
		<?php endif; ?>
	</div>

	<!-- 2. 民間魔法圖鑑 -->
	<div class="mpu-grimoire-card">
		<h3><?php esc_html_e( '📖 民間魔法圖鑑', 'mp-ukagaka' ); ?> (<?php echo esc_html( count( $owned_spells ) . ' / ' . count( $all_spells ) ); ?>)</h3>
		<?php if ( empty( $all_spells ) ) : ?>
			<p><?php esc_html_e( '目前角色尚未設定迷宮民間魔法目錄。', 'mp-ukagaka' ); ?></p>
		<?php else : ?>
			<div class="mpu-grimoire-grid">
				<?php foreach ( $all_spells as $spell ) : ?>
					<?php
					$is_owned      = isset( $owned_spells[ $spell['id'] ] );
					$spell_sources = (array) ( $spell['drop_sources'] ?? array( 'random' ) );
					$is_elite_only = in_array( 'elite', $spell_sources, true ) && ! in_array( 'random', $spell_sources, true ) && ! in_array( 'landmark', $spell_sources, true );
					?>
					<div class="mpu-grimoire-item <?php echo $is_owned ? '' : 'is-locked'; ?>">
						<div class="item-title">
							<?php echo $is_owned ? '✦ ' . esc_html( $spell['name'] ) : esc_html__( '？？？', 'mp-ukagaka' ); ?>
						</div>
						<div class="item-meta">
							<?php
							if ( $is_elite_only ) {
								echo esc_html(
									sprintf(
										'%s · %s',
										strtoupper( (string) $spell['rarity'] ),
										__( '強敵限定', 'mp-ukagaka' )
									)
								);
							} else {
								echo esc_html(
									sprintf(
										'%s · B%dF+',
										strtoupper( (string) $spell['rarity'] ),
										(int) $spell['min_floor']
									)
								);
							}
							?>
						</div>
						<div>
							<?php
							if ( $is_owned ) {
								echo esc_html( $spell['note'] );
							} elseif ( $is_elite_only ) {
								esc_html_e( '擊敗強敵後可獲得', 'mp-ukagaka' );
							} else {
								/* translators: %d: minimum dungeon floor number */
								echo esc_html( sprintf( __( '於 B%dF 以深出沒', 'mp-ukagaka' ), (int) $spell['min_floor'] ) );
							}
							?>
						</div>
					</div>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
	</div>

	<?php if ( ! empty( $all_elites ) ) : ?>
	<!-- 2b. 強敵討伐録（Phase 6） -->
	<div class="mpu-grimoire-card mpu-grimoire-elites-card">
		<h3><?php esc_html_e( '⚔️ 強敵討伐録', 'mp-ukagaka' ); ?> (<?php echo esc_html( $defeated_elites_count . ' / ' . count( $all_elites ) ); ?>)</h3>
		<div class="mpu-grimoire-grid">
			<?php foreach ( $all_elites as $enemy ) : ?>
				<?php
				$enemy_rec    = $defeated_map[ $enemy['id'] ] ?? null;
				$is_defeated  = is_array( $enemy_rec ) && (int) ( $enemy_rec['count'] ?? 0 ) > 0;
				$defeat_count = $is_defeated ? (int) $enemy_rec['count'] : 0;
				$first_at     = $is_defeated ? (int) ( $enemy_rec['first_defeated_at'] ?? 0 ) : 0;
				$reg_labels   = array();
				foreach ( (array) ( $enemy['regions'] ?? array() ) as $rid ) {
					$reg_labels[] = $region_names[ $rid ] ?? $rid;
				}
				$enemy_title = $title_by_enemy[ $enemy['id'] ] ?? null;
				$enemy_spell = ! empty( $enemy['first_clear_spell_id'] ) ? ( $spell_by_id[ $enemy['first_clear_spell_id'] ] ?? null ) : null;
				?>
				<div class="mpu-grimoire-item <?php echo $is_defeated ? '' : 'is-locked'; ?>">
					<div class="item-title">
						<?php echo $is_defeated ? '✦ ' . esc_html( $enemy['name'] ) : esc_html__( '？？？', 'mp-ukagaka' ); ?>
					</div>
					<div class="item-meta">
						<?php
						echo esc_html(
							sprintf(
								'%s · Lv.%d',
								implode( ' / ', $reg_labels ),
								(int) $enemy['required_level']
							)
						);
						?>
					</div>
					<div style="font-size:12px;">
						<?php if ( $is_defeated ) : ?>
							<div>
								<?php
								/* translators: %d: number of times defeated */
								echo esc_html( sprintf( __( '討伐次數：%d 次', 'mp-ukagaka' ), $defeat_count ) );
								if ( $first_at > 0 ) {
									/* translators: %s: first defeat date */
									echo ' · ' . esc_html( sprintf( __( '首勝：%s', 'mp-ukagaka' ), wp_date( 'Y-m-d', $first_at ) ) );
								}
								?>
							</div>
							<?php if ( is_array( $enemy_title ) ) : ?>
								<div>
									<?php
									$t_got = isset( $unlocked_map[ $enemy_title['id'] ] );
									echo esc_html(
										sprintf(
											/* translators: 1: title name, 2: status */
											__( '稱號：%1$s（%2$s）', 'mp-ukagaka' ),
											$enemy_title['name'],
											$t_got ? __( '已取得', 'mp-ukagaka' ) : __( '未取得', 'mp-ukagaka' )
										)
									);
									?>
								</div>
							<?php endif; ?>
							<?php if ( is_array( $enemy_spell ) ) : ?>
								<div>
									<?php
									$sp_got = isset( $owned_spells[ $enemy_spell['id'] ] );
									echo esc_html(
										sprintf(
											/* translators: 1: spell name, 2: status */
											__( '魔法：%1$s（%2$s）', 'mp-ukagaka' ),
											$enemy_spell['name'],
											$sp_got ? __( '已取得', 'mp-ukagaka' ) : __( '未取得', 'mp-ukagaka' )
										)
									);
									?>
								</div>
							<?php endif; ?>
						<?php else : ?>
							<?php esc_html_e( '尚未討伐', 'mp-ukagaka' ); ?>
						<?php endif; ?>
					</div>
				</div>
			<?php endforeach; ?>
		</div>
	</div>
	<?php endif; ?>

	<!-- 3. 稱號牆（探索成就 + 網站成就 + 強敵討伐） -->
	<div class="mpu-grimoire-card">
		<h3><?php esc_html_e( '🏅 稱號牆（探索成就與網站成就）', 'mp-ukagaka' ); ?> (<?php echo esc_html( count( $unlocked_map ) . ' / ' . count( $all_titles ) ); ?>)</h3>
		<p class="description" style="margin-top:0;">
			<?php
			echo esc_html(
				sprintf(
					/* translators: 1: published post count, 2: approved comment count, 3: years since oldest public post */
					__( '網站統計（進入後台自動重算）：公開文章 %1$d 篇 · 核准留言 %2$d 則 · 最早公開文章距今 %3$d 年', 'mp-ukagaka' ),
					(int) $site_metrics['published_posts'],
					(int) $site_metrics['approved_comments'],
					(int) $site_metrics['site_age_years']
				)
			);
			?>
		</p>
		<?php if ( empty( $all_titles ) ) : ?>
			<p><?php esc_html_e( '目前角色尚未設定稱號目錄。', 'mp-ukagaka' ); ?></p>
		<?php else : ?>
			<?php
			$title_groups = array(
				'dungeon' => array(
					'label' => __( '探索成就', 'mp-ukagaka' ),
					'items' => array(),
				),
				'elite'   => array(
					'label' => __( '強敵討伐', 'mp-ukagaka' ),
					'items' => array(),
				),
				'site'    => array(
					'label' => __( '網站成就', 'mp-ukagaka' ),
					'items' => array(),
				),
			);
			foreach ( $all_titles as $t_entry ) {
				$c_type = (string) ( $t_entry['condition']['type'] ?? '' );
				if ( 'enemy_defeated' === $c_type || 'all_elites_defeated' === $c_type ) {
					$title_groups['elite']['items'][] = $t_entry;
				} elseif ( 'site' === ( $t_entry['category'] ?? '' ) ) {
					$title_groups['site']['items'][] = $t_entry;
				} else {
					$title_groups['dungeon']['items'][] = $t_entry;
				}
			}
			foreach ( $title_groups as $group_key => $group_data ) :
				if ( empty( $group_data['items'] ) ) {
					continue;
				}
				?>
				<h4 style="margin:14px 0 8px 0;font-size:13px;color:#5a4983;"><?php echo esc_html( $group_data['label'] ); ?></h4>
				<div class="mpu-grimoire-grid">
					<?php foreach ( $group_data['items'] as $title_item ) : ?>
						<?php
						$is_unlocked = isset( $unlocked_map[ $title_item['id'] ] );
						$is_equipped = $equipped_id === $title_item['id'];
						?>
						<div class="mpu-grimoire-item <?php echo $is_unlocked ? '' : 'is-locked'; ?>">
							<div class="item-title"><?php echo esc_html( $title_item['name'] ); ?></div>
							<div class="item-meta">
								<?php echo esc_html( $group_data['label'] ); ?>
								<?php if ( $is_equipped ) : ?>
									&nbsp;·&nbsp;<strong><?php esc_html_e( '配戴中', 'mp-ukagaka' ); ?></strong>
								<?php endif; ?>
							</div>
							<p style="margin:0 0 8px 0;font-size:12px;">
								<?php echo esc_html( $is_unlocked ? $title_item['description'] : $title_item['hint'] ); ?>
							</p>
							<?php if ( $is_unlocked && ! $is_equipped ) : ?>
								<form method="post" action="<?php echo esc_url( $page_url ); ?>">
									<?php wp_nonce_field( 'mpu_grimoire_equip_title', 'mpu_grimoire_equip_nonce' ); ?>
									<input type="hidden" name="mpu_action" value="equip_grimoire_title" />
									<input type="hidden" name="personality_id" value="<?php echo esc_attr( $personality_id ); ?>" />
									<input type="hidden" name="title_id" value="<?php echo esc_attr( $title_item['id'] ); ?>" />
									<button type="submit" class="button button-small"><?php esc_html_e( '配戴', 'mp-ukagaka' ); ?></button>
								</form>
							<?php endif; ?>
						</div>
					<?php endforeach; ?>
				</div>
			<?php endforeach; ?>
		<?php endif; ?>
	</div>

	<!-- 4. 最近 10 輪短旅記 + 迷宮設定表單 -->
	<div class="mpu-grimoire-card">
		<h3><?php esc_html_e( '📜 最近 10 輪短旅記', 'mp-ukagaka' ); ?></h3>
		<?php if ( empty( $recent_runs ) ) : ?>
			<p><?php esc_html_e( '尚未有正式探索紀錄。以管理員身份開啟封印魔導書探索即可同步至此。', 'mp-ukagaka' ); ?></p>
		<?php else : ?>
			<ul class="mpu-grimoire-runs">
				<?php foreach ( $recent_runs as $run_entry ) : ?>
					<li>
						<div class="run-meta">
							B<?php echo esc_html( (string) ( $run_entry['floor_reached'] ?? 1 ) ); ?>F
							&nbsp;·&nbsp;
							<?php
							$g_delta = (int) ( $run_entry['gold_delta'] ?? 0 );
							$e_delta = (int) ( $run_entry['exp_delta'] ?? 0 );
							echo esc_html( ( $g_delta >= 0 ? '+' : '' ) . $g_delta . 'G · EXP ' . ( $e_delta >= 0 ? '+' : '' ) . $e_delta );
							if ( ! empty( $run_entry['finished_at'] ) ) {
								echo ' · ' . esc_html( wp_date( 'Y-m-d H:i', (int) $run_entry['finished_at'] ) );
							}
							?>
						</div>
						<div><?php echo esc_html( (string) ( $run_entry['short_log'] ?? '' ) ); ?></div>
					</li>
				<?php endforeach; ?>
			</ul>
		<?php endif; ?>
	</div>

	<div class="mpu-grimoire-card">
		<h3><?php esc_html_e( '⚙️ 迷宮探索設定與重置', 'mp-ukagaka' ); ?></h3>
		<form method="post" action="<?php echo esc_url( $page_url ); ?>">
			<?php wp_nonce_field( 'mpu_grimoire_save_settings', 'mpu_grimoire_settings_nonce' ); ?>
			<input type="hidden" name="mpu_action" value="save_grimoire_settings" />
			<table class="mpu-grimoire-form-table">
				<tr>
					<th><label for="grimoire_dungeon_enabled"><?php esc_html_e( '啟用迷宮探索', 'mp-ukagaka' ); ?></label></th>
					<td><input type="checkbox" id="grimoire_dungeon_enabled" name="grimoire_dungeon_enabled" value="1" <?php checked( $dng_enabled ); ?> /></td>
				</tr>
				<tr>
					<th><label for="grimoire_dungeon_llm_enabled"><?php esc_html_e( '啟用探索事件 LLM 敘述', 'mp-ukagaka' ); ?></label></th>
					<td>
						<input type="checkbox" id="grimoire_dungeon_llm_enabled" name="grimoire_dungeon_llm_enabled" value="1" <?php checked( $llm_enabled ); ?> />
						<p class="description"><?php esc_html_e( '關閉時仍可使用固定台詞遊玩，管理員正式存檔照常同步。', 'mp-ukagaka' ); ?></p>
					</td>
				</tr>
				<tr>
					<th><label for="grimoire_dungeon_daily_llm_runs"><?php esc_html_e( '訪客每日 LLM 輪數上限', 'mp-ukagaka' ); ?></label></th>
					<td><input type="number" id="grimoire_dungeon_daily_llm_runs" name="grimoire_dungeon_daily_llm_runs" min="0" max="20" value="<?php echo esc_attr( (string) $daily_runs ); ?>" class="small-text" /></td>
				</tr>
				<tr>
					<th><label for="grimoire_dungeon_admin_unlimited"><?php esc_html_e( '管理員豁免個人輪數上限', 'mp-ukagaka' ); ?></label></th>
					<td><input type="checkbox" id="grimoire_dungeon_admin_unlimited" name="grimoire_dungeon_admin_unlimited" value="1" <?php checked( $admin_unlim ); ?> /></td>
				</tr>
				<tr>
					<th><label for="grimoire_dungeon_site_daily_llm_cap"><?php esc_html_e( '全站每日 LLM 呼叫總上限', 'mp-ukagaka' ); ?></label></th>
					<td>
						<input type="number" id="grimoire_dungeon_site_daily_llm_cap" name="grimoire_dungeon_site_daily_llm_cap" min="0" max="10000" value="<?php echo esc_attr( (string) $site_daily_cap ); ?>" class="small-text" />
						<span class="description">
							<?php
							echo esc_html(
								sprintf(
									/* translators: 1: remaining calls today, 2: daily cap */
									__( '（今日剩餘 %1$d / %2$d 次）', 'mp-ukagaka' ),
									(int) $quota_status['remaining'],
									(int) $quota_status['cap']
								)
							);
							?>
						</span>
					</td>
				</tr>
				<tr>
					<th><label for="grimoire_dungeon_site_concurrency_cap"><?php esc_html_e( '全站同時進行中 LLM 上限', 'mp-ukagaka' ); ?></label></th>
					<td><input type="number" id="grimoire_dungeon_site_concurrency_cap" name="grimoire_dungeon_site_concurrency_cap" min="1" max="20" value="<?php echo esc_attr( (string) $site_conc_cap ); ?>" class="small-text" /></td>
				</tr>
			</table>
			<p class="submit" style="margin-bottom:0;">
				<button type="submit" class="button button-primary"><?php esc_html_e( '儲存迷宮設定', 'mp-ukagaka' ); ?></button>
			</p>
		</form>

		<div class="mpu-grimoire-danger-zone">
			<form method="post" action="<?php echo esc_url( $page_url ); ?>">
				<?php wp_nonce_field( 'mpu_grimoire_reset_progress', 'mpu_grimoire_reset_nonce' ); ?>
				<input type="hidden" name="mpu_action" value="reset_grimoire_progress" />
				<input type="hidden" name="personality_id" value="<?php echo esc_attr( $personality_id ); ?>" />
				<button type="submit" class="button" style="color:#b32d2e;border-color:#b32d2e;" onclick="return confirm('<?php echo esc_js( __( '確定要重置你的個人冒險紀錄嗎？所有等級、金幣、民間魔法與探索稱號都將歸零，且無法復原。', 'mp-ukagaka' ) ); ?>');">
					<?php esc_html_e( '🗑️ 重置我的冒險紀錄', 'mp-ukagaka' ); ?>
				</button>
			</form>
		</div>
	</div>
</div>
