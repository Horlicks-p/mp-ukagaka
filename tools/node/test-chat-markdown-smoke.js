const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const repoRoot = path.resolve(__dirname, "..", "..");
const source = fs.readFileSync(path.join(repoRoot, "js", "ukagaka-chat-format.js"), "utf8");
const context = { String, RegExp, URL, window: { location: { href: "https://site.test/2026/11/post/?ref=x", origin: "https://site.test" } } };
vm.createContext(context);
vm.runInContext(source, context);
const md = (text) => context.mpu_parseMarkdown(text);
const CODE = '<code style="background:#f0f0f0;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.9em;">';
const link = (href, label) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;

// Raw HTML in an LLM reply is shown as text, never parsed.
assert.strictEqual(
  md('<img src=x onerror="alert(1)">'),
  "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
);
assert.strictEqual(md("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");

// Unsafe link targets keep only the label.
assert.strictEqual(md("[click](javascript:alert`1`)"), "click");
assert.strictEqual(md("[click](JavaScript:void0)"), "click");
assert.strictEqual(md("[click](data:text/html,hi)"), "click");
assert.strictEqual(md("[click](//evil.test/x)"), "click");
assert.strictEqual(md("[click](/\\evil.test)"), "click");
// Browsers strip Tab / newline while parsing a URL, so "/<Tab>/host" is off-site.
assert.strictEqual(md("[click](/\t/evil.test)"), "click");
assert.strictEqual(md("[click](/\n/evil.test)"), "click");

// A quote in the URL cannot break out of the href attribute.
assert.strictEqual(
  md('[x](https://a.test/" onmouseover="alert(1))'),
  link("https://a.test/%22%20onmouseover=%22alert(1", "x") + ")",
);

// Backticks inside a URL must not inject <code style="…"> into the href.
const backtickHref = md("[x](https://a.test/`y` onmouseover=alert(1) `z`)");
assert.ok(!/href="[^"]*<code/.test(backtickHref), backtickHref);
assert.strictEqual((backtickHref.match(/"/g) || []).length % 2, 0, backtickHref);
assert.ok(backtickHref.startsWith('<a href="https://a.test/'), backtickHref);
assert.ok(!backtickHref.includes(" onmouseover=alert"), backtickHref);

// Forged token markers in the input are dropped.
assert.strictEqual(md("a" + String.fromCharCode(0xe000, 0xe100, 0xe001) + "b"), "ab");

// Safe links still work.
assert.strictEqual(
  md("[記事](https://example.com/a?b=1&c=2)"),
  link("https://example.com/a?b=1&amp;c=2", "記事"),
);
assert.strictEqual(md("[home](/about/)"), link("https://site.test/about/", "home"));
// Anchors and query-only links stay on the current page.
assert.strictEqual(md("[節](#section)"), link("https://site.test/2026/11/post/?ref=x#section", "節"));
assert.strictEqual(md("[次](?page=2)"), link("https://site.test/2026/11/post/?page=2", "次"));
assert.strictEqual(md("[隣](../other/)"), link("https://site.test/2026/11/other/", "隣"));
assert.strictEqual(md("[**太字**](https://a.test/)"), link("https://a.test/", "<strong>太字</strong>"));
assert.strictEqual(md("[`code`](https://a.test/)"), link("https://a.test/", CODE + "code</code>"));

// Existing formatting is unchanged.
assert.strictEqual(md("**強調** と *斜体*"), "<strong>強調</strong> と <em>斜体</em>");
assert.strictEqual(md("`a < b`"), CODE + "a &lt; b</code>");
assert.strictEqual(md("**a `b` c**"), "<strong>a " + CODE + "b</code> c</strong>");
assert.strictEqual(md("`[x](https://a.test/)`"), CODE + "[x](https://a.test/)</code>");
assert.strictEqual(md("`**not bold**`"), CODE + "**not bold**</code>");
assert.strictEqual(md("A & B"), "A &amp; B");
assert.strictEqual(md(""), "");
assert.strictEqual(md(null), null);

console.log("chat markdown smoke: ok");
