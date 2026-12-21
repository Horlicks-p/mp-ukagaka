// Refresh a local copy of gh-pages/mavatar/index.html, retaining its embedded art and licenses.
// Usage: node update-book-gallery.mjs [path-to-existing-gallery/index.html]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { bookRuntime } from './book-runtime.mjs';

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

replaceSection('/*! fflate', '</script>', bookRuntime(runtime).toString());
// The gallery already inlines the kana parser and speech helpers in the same module.
replaceSection('// Experimental renderer boundary', 'const $=s=>document.querySelector',
  bridge.replace(/^import .*from '\.\/japanese-speech\.mjs';\r?\n/m, ''));
html = html.replace("['relaxed','のんびり','「まだ時間はあるし、もう少し休もうか。」']",
  "['reading','読書','「……この魔法、ちょっと面白いかも。」']")
  .replace("==='relaxed'?6500", "==='reading'?7500");
if (!html.includes("['reading','読書'") || !html.includes("==='reading'?7500")) {
  throw new Error('Unrecognized gallery controls');
}
await mkdir(new URL('.', output), { recursive: true });
await writeFile(output, html);
