<?php
/**
 * Atomic chat lifecycle lock.
 *
 * Delegates lock acquisition, expired reclamation, and conditional release to the
 * shared MPU_Atomic_Lock SQL CAS helper (INSERT IGNORE / CAS UPDATE / conditional DELETE).
 *
 * @package MP_Ukagaka
 * @subpackage LLM
 */

if (!defined('ABSPATH')) {
    exit();
}

class MPU_Chat_Lock {
    const OPTION_PREFIX = 'mpu_chat_lock_';
    const DEFAULT_TTL = 60;

    public static function acquire($session_id, array $context = []) {
        $session_id = self::normalize_session_id($session_id);
        if ($session_id === '') {
            return null;
        }

        $key = self::option_key($session_id);
        $now = time();
        $ttl = self::ttl();
        $token = self::generate_token();
        $payload = [
            'token'       => $token,
            'session_id'  => $session_id,
            'acquired_at' => $now,
            'expires_at'  => $now + $ttl,
            'context'     => self::sanitize_context($context),
        ];

        $existing = null;
        $acquired = MPU_Atomic_Lock::acquire($key, $payload, $now, $existing);
        if (null !== $acquired) {
            do_action('mpu_chat_lock_acquired', $session_id, $payload);
            return $payload;
        }

        do_action('mpu_chat_lock_conflict', $session_id, is_array($existing) ? $existing : null, $context);

        return new WP_Error(
            'mpu_chat_lock_busy',
            __('前の返答がまだ処理中です。少し待ってからもう一度試してください。', 'mp-ukagaka'),
            ['status' => 429]
        );
    }

    public static function release($session_id, $token) {
        $session_id = self::normalize_session_id($session_id);
        $token = is_scalar($token) ? (string) $token : '';
        if ($session_id === '' || $token === '') {
            return false;
        }

        $key      = self::option_key($session_id);
        $existing = null;
        $deleted  = MPU_Atomic_Lock::release_by_token($key, $token, $existing);
        if ($deleted) {
            do_action('mpu_chat_lock_released', $session_id, is_array($existing) ? $existing : array());
        }

        return (bool) $deleted;
    }

    public static function is_locked($session_id) {
        $session_id = self::normalize_session_id($session_id);
        if ($session_id === '') {
            return false;
        }

        return MPU_Atomic_Lock::is_locked(self::option_key($session_id), time());
    }

    public static function option_key($session_id) {
        return self::OPTION_PREFIX . self::normalize_session_id($session_id);
    }

    public static function ttl() {
        $ttl = (int) apply_filters('mpu_chat_lock_ttl', self::DEFAULT_TTL);
        return max(10, min(300, $ttl));
    }

    private static function normalize_session_id($session_id) {
        return mpu_chat_integrity_normalize_session_id($session_id);
    }

    private static function generate_token() {
        if (function_exists('wp_generate_uuid4')) {
            return wp_generate_uuid4();
        }

        return bin2hex(random_bytes(16));
    }

    private static function sanitize_context(array $context) {
        $clean = [];
        foreach ($context as $key => $value) {
            if (!is_scalar($value)) {
                continue;
            }
            $clean[sanitize_key((string) $key)] = sanitize_text_field((string) $value);
        }
        return $clean;
    }
}
