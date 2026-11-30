const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const repoRoot = path.resolve(__dirname, "..", "..");
const source = fs.readFileSync(path.join(repoRoot, "js", "ukagaka-chat-format.js"), "utf8");
const context = { String };
vm.createContext(context);
vm.runInContext(source, context);
const md = (text) => context.mpu_parseMarkdown(text);

// Raw HTML in an LLM reply is shown as text, never parsed.
assert.strictEqual(
  md('<img src=x onerror="alert(1)">'),
  "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
);
assert.strictEqual(md("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");

// Unsafe link schemes keep only the label.
assert.strictEqual(md("[click](javascript:alert`1`)"), "click");
assert.strictEqual(md("[click](JavaScript:void0)"), "click");
assert.strictEqual(md("[click](data:text/html,hi)"), "click");
assert.strictEqual(md("[click](//evil.test/x)"), "click");
assert.strictEqual(md("[click](/\\evil.test)"), "click");

// A quote in the URL cannot break out of the href attribute.
assert.strictEqual(
  md('[x](https://a.test/" onmouseover="alert(1))'),
  '<a href="https://a.test/&quot; onmouseover=&quot;alert(1" target="_blank" rel="noopener noreferrer">x</a>)',
);

// Safe links still work.
assert.strictEqual(
  md("[記事](https://example.com/a?b=1&c=2)"),
  '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">記事</a>',
);
assert.strictEqual(
  md("[home](/about/)"),
  '<a href="/about/" target="_blank" rel="noopener noreferrer">home</a>',
);

// Existing formatting is unchanged.
assert.strictEqual(md("**強調** と *斜体*"), "<strong>強調</strong> と <em>斜体</em>");
assert.match(md("`a < b`"), /^<code [^>]*>a &lt; b<\/code>$/);
assert.strictEqual(md("A & B"), "A &amp; B");
assert.strictEqual(md(""), "");
assert.strictEqual(md(null), null);

console.log("chat markdown smoke: ok");
