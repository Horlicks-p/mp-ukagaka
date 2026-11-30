/**
 * 把文字中的 HTML 特殊字元轉成實體，讓它只能當純文字顯示。
 *
 * @param {string} text - 原始文字
 * @returns {string} 跳脫後的文字
 */
function mpu_escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 判斷 Markdown 連結的網址能不能變成 <a href>。
 *
 * 只接受 http(s) 絕對網址與站內路徑（/ 開頭，但不含 // 或 /\ 這類會跳到其他主機的寫法）；
 * javascript:、data: 等其他 scheme 一律不轉成連結。
 * 傳入的網址已經過 mpu_escapeHtml，可以直接放進屬性值。
 *
 * @param {string} url - 已跳脫的網址
 * @returns {boolean}
 */
function mpu_isSafeMarkdownHref(url) {
  return /^https?:\/\//i.test(url) || /^\/(?![\/\\])/.test(url);
}

/**
 * 輕量級 Markdown 解析（處理粗體、斜體、連結和行內代碼）
 *
 * 用於增強 AI 對話的閱讀體驗，將常見的 Markdown 語法轉換為 HTML。
 * 輸入是 LLM 的回覆，不可信任：先把全文跳脫成純文字，再只產生這裡列出的標籤，
 * 回覆裡原有的 HTML 會照字面顯示，不會被瀏覽器解析。
 *
 * @param {string} text - 原始文字
 * @returns {string} 轉換後的 HTML
 */
function mpu_parseMarkdown(text) {
  if (!text || typeof text !== "string") return text;

  return (
    mpu_escapeHtml(text)
      // 處理粗體 **text** 或 __text__
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/__(.+?)__/g, "<strong>$1</strong>")
      // 處理斜體 *text* 或 _text_（排除已處理的粗體）
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\b_([^_]+)_\b/g, "<em>$1</em>")
      // 處理連結 [text](url)：只有安全的網址才變成連結，其餘只留文字
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, url) => {
        const href = url.trim();
        if (!mpu_isSafeMarkdownHref(href)) return label;
        return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      })
      // 處理行內代碼 `code`
      .replace(
        /`([^`]+)`/g,
        '<code style="background:#f0f0f0;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.9em;">$1</code>',
      )
  );
}
