// Refresh a local copy of gh-pages/mavatar/index.html, retaining its embedded art and licenses.
// Usage: node update-book-gallery.mjs [path-to-existing-gallery/index.html]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { previewRuntime } from './book-runtime.mjs';

const local = name => new URL(name, import.meta.url);
const output = local('artifacts/expression-gallery/index.html');
let html = await readFile(process.argv[2] || output, 'utf8');
const runtime = await readFile(local('studio/packages/element/dist/standalone.js'));
const bridge = await readFile(local('mesh-bridge.mjs'), 'utf8');

function replaceSection(start, end, code) {
  const first = html.indexOf(start);
  const last = html.indexOf(end, first);
  if (first < 0 || last < 0) throw new Error(`Missing gallery section: ${start}`);
  html = html.slice(0, first) + code.trimEnd() + '\n\n' + html.slice(last);
}

replaceSection('/*! fflate', '</script>', previewRuntime(runtime, 'frieren-book').toString());
// The gallery already inlines the kana parser and speech helpers in the same module.
replaceSection('// Experimental renderer boundary', 'const $=s=>document.querySelector',
  bridge.replace(/^import .*from '\.\/japanese-speech\.mjs';\r?\n/m, ''));
const items = [
  ['neutral', 'ふつう', 'マウスを動かすと、フリーレンがカーソルを目で追います。「読書」中は本に夢中です。'],
  ['happy', '笑顔', '「この魔導書、ずっと探してたんだ。」'],
  ['good_mood', 'ごきげん', '「あ、押し花が挟んである。」'],
  ['reading', '読書', '「……この魔法、ちょっと面白いかも。」'],
  ['sad', '悲しい', '「あのとき、もっと話しておけばよかったな。」'],
  ['angry', 'むっ', '「お昼まで寝てなんかないよ。」'],
  ['surprised', 'びっくり', '「えっ、この村にも魔法のお店があるの？」'],
  ['awkward', '気まずい', '「……今度こそ本物の宝箱だよ。たぶん。」'],
  ['smug', 'ドヤ顔', '「この魔法なら、千年前から使えるよ。」'],
  ['shy', '照れ', '「……そんなに褒められると、ちょっと困るな。」'],
  ['halfLidded', 'ジト目', '「……また私のプリン、食べたでしょ。」'],
  ['wink', 'ウインク', '「今のは、フェルンには内緒だよ。」'],
];
replaceSection('const items=', 'let current=', `const items=${JSON.stringify(items, null, 2)};`);
replaceSection("$('#count').textContent=", "$('#status').textContent=",
  "$('#count').textContent=String(i+1).padStart(2,'0')+' / '+items.length;");
// Keep three rows of choices so the speech controls still fit in the embedded view.
const title = `フリーレンの${items.length}の表情`;
html = html.replaceAll(/フリーレンの\d+つ?の表情/g, title)
  .replace('nav{display:grid;grid-template-columns:repeat(3,1fr)', 'nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))')
  .replace('nav button{font-size:clamp(14px,5cqi,16px)', 'nav button{font-size:clamp(12px,4.45cqi,16px)')
  .replace(/<p id="caption">[^<]*<\/p>/, `<p id="caption">${items[0][2]}</p>`)
  .replace(/<span id="count">01 \/ \d+<\/span>/, `<span id="count">01 / ${items.length}</span>`)
  .replace("==='relaxed'?6500", "==='reading'?7500");
if (!html.includes(title) || !html.includes("==='reading'?7500")) {
  throw new Error('Unrecognized gallery controls');
}
await mkdir(new URL('.', output), { recursive: true });
await writeFile(output, html);
