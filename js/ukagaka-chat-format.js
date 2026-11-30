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
 * 把 Markdown 連結的網址解析成可以放進 <a href> 的絕對網址。
 *
 * 以瀏覽器實際解析的結果為準（解析時會移除 Tab／換行，所以不能只看字串開頭）：
 * 絕對網址只接受 http(s)；相對網址解析後必須仍在本站。
 * javascript:、data:、//other.host、/<Tab>/other.host 等一律回傳 null。
 *
 * @param {string} url - 原始（未跳脫）網址
 * @returns {string|null} 正規化後的網址，或 null
 */
function mpu_resolveMarkdownHref(url) {
  const raw = String(url).trim();
  if (raw === "") return null;

  // 以目前頁面的網址為基準，#section、?page=2 這類相對連結才會留在這一頁
  const loc = typeof window !== "undefined" && window.location ? window.location : null;
  const base = loc && loc.href ? loc.href : null;
  const origin = loc && loc.origin ? loc.origin : null;
  let parsed;
  try {
    parsed = base ? new URL(raw, base) : new URL(raw);
  } catch (e) {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  // 相對網址（沒寫 scheme）只能留在本站
  if (!/^https?:/i.test(raw) && parsed.origin !== origin) return null;

  return parsed.href;
}

/**
 * 在已跳脫的純文字上套用粗體與斜體。
 *
 * @param {string} escaped - 已經過 mpu_escapeHtml 的文字
 * @returns {string}
 */
function mpu_renderMarkdownEmphasis(escaped) {
  return (
    escaped
      // 處理粗體 **text** 或 __text__
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/__(.+?)__/g, "<strong>$1</strong>")
      // 處理斜體 *text* 或 _text_（排除已處理的粗體）
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\b_([^_]+)_\b/g, "<em>$1</em>")
  );
}

/**
 * 輕量級 Markdown 解析（處理粗體、斜體、連結和行內代碼）
 *
 * 用於增強 AI 對話的閱讀體驗，將常見的 Markdown 語法轉換為 HTML。
 * 輸入是 LLM 的回覆，不可信任，所以不在整段 HTML 上做字串替換：
 * 先把行內代碼與連結切成獨立的 token（各自跳脫、各自產生 HTML），
 * 剩下的文字跳脫後才套粗體／斜體，最後一次換回 token。
 * 已產生的 HTML 不會再被後續的替換掃到，回覆裡原有的 HTML 也只會照字面顯示。
 *
 * @param {string} text - 原始文字
 * @returns {string} 轉換後的 HTML
 */
function mpu_parseMarkdown(text) {
  if (!text || typeof text !== "string") return text;

  // token 以私用區字元標記；先移除輸入中原有的這些字元，避免偽造 token
  const PUA_START = 0xe000;
  const TOKEN_BASE = 0xe100;
  const PUA_END = 0xf8ff;
  const OPEN = String.fromCharCode(PUA_START);
  const CLOSE = String.fromCharCode(PUA_START + 1);
  const tokens = [];
  const keep = (html) => {
    if (TOKEN_BASE + tokens.length > PUA_END) return html;
    tokens.push(html);
    return OPEN + String.fromCharCode(TOKEN_BASE + tokens.length - 1) + CLOSE;
  };
  const tokenPattern = new RegExp(
    OPEN + "([" + String.fromCharCode(TOKEN_BASE) + "-" + String.fromCharCode(PUA_END) + "])" + CLOSE,
    "g",
  );
  const tokenIndex = (ch) => ch.charCodeAt(0) - TOKEN_BASE;
  const codeRaw = [];

  let source = text.replace(
    new RegExp("[" + String.fromCharCode(PUA_START) + "-" + String.fromCharCode(PUA_END) + "]", "g"),
    "",
  );

  // 1. 行內代碼 `code`：內容一律當純文字
  source = source.replace(/`([^`]+)`/g, (match, code) => {
    codeRaw.push(match);
    return keep(
      '<code style="background:#f0f0f0;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.9em;">' +
        mpu_escapeHtml(code) +
        "</code>",
    );
  });

  // 網址裡被當成代碼切走的部分，驗證前換回原本的字面文字
  const restoreCode = (value) =>
    value.replace(tokenPattern, (m, ch) => codeRaw[tokenIndex(ch)] || "");

  // 2. 連結 [text](url)：安全的網址才變成連結，其餘只留文字
  source = source.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, url) => {
    // 連結文字裡的代碼 token 在這裡就展開，因為連結本身也會變成 token
    const labelHtml = mpu_renderMarkdownEmphasis(mpu_escapeHtml(label)).replace(
      tokenPattern,
      (m, ch) => tokens[tokenIndex(ch)] || "",
    );
    const href = mpu_resolveMarkdownHref(restoreCode(url));
    if (!href) return keep(labelHtml);
    return keep(
      '<a href="' +
        mpu_escapeHtml(href) +
        '" target="_blank" rel="noopener noreferrer">' +
        labelHtml +
        "</a>",
    );
  });

  // 3. 其餘文字：跳脫後套粗體／斜體，最後一次換回 token（替換結果不會再被掃描）
  return mpu_renderMarkdownEmphasis(mpu_escapeHtml(source)).replace(
    tokenPattern,
    (m, ch) => tokens[tokenIndex(ch)] || "",
  );
}
