// Display real, preloaded frames through the shipped Frieren bundle. Local only.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(require.resolve("playwright", { paths: [path.join(__dirname, "../node")] }));
const { PNG } = require(require.resolve("pngjs", { paths: [path.join(__dirname, "../node")] }));
const { compare } = require("./probe-scale");

const root = path.resolve(__dirname, "../..");
const ghost = path.join(root, "ghost/Frieren");
const files = new Map();
for (const outfit of ["Frieren", "Frieren-winter"]) {
  const assets = JSON.parse(fs.readFileSync(path.join(ghost, "shell", outfit, "assets.json")));
  for (const seq of Object.values(assets.sequences)) {
    for (const frame of seq.frames) {
      files.set("/" + outfit + "/" + frame.src, path.join(ghost, "shell", outfit, frame.src));
    }
  }
}
const html = '<!doctype html><style>body{margin:0;background:#c4d4d1}</style>' +
  '<div id="ukagaka_img" style="display:flow-root;visibility:visible;width:134px;left:27.35px;top:23.8px">' +
  '<canvas id="cur_ukagaka" style="display:none"></canvas></div>';

async function setup(page, winter) {
  const outfit = winter ? "Frieren-winter" : "Frieren";
  const manifest = JSON.parse(fs.readFileSync(path.join(ghost, "shell", outfit, "assets.json")));
  await page.evaluate(async ({ manifest, outfit }) => {
    window.mpuCanvasManager = { canvas: document.querySelector("#cur_ukagaka"), currentCharacterName: "Frieren" };
    const m = window.mpuFrierenManager;
    m.isFrierenMode = true;
    m.applyFrierenAssets(manifest, "/" + outfit + "/");
    await Promise.all(Object.keys(m.frierenSequences).map(name => m.loadFrierenSequence(name)));
    m.ensureFrierenBodyImg();
    window.pose = async (id, seq = "idle") => {
      m.setFrierenFrame(m.frierenSequences[seq][id]);
      m.showFrierenBodyImg();
      await m.frierenIdleImgElement.decode();
    };
    await window.pose(0);
  }, { manifest, outfit });
}

async function test(browser, dpr) {
  const page = await browser.newPage({ viewport: { width: 220, height: 334 }, deviceScaleFactor: dpr });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const name = new URL(route.request().url()).pathname;
    if (name === "/") return route.fulfill({ contentType: "text/html", body: html });
    const file = files.get(name);
    return file ? route.fulfill({ path: file, contentType: "image/svg+xml" }) : route.abort();
  });
  await page.goto("https://pixel-test.invalid/" + (dpr === 1 ? "" : "?mpu_pixel_align=1"));
  await page.addStyleTag({ path: path.join(root, "css/mpu_style.css") });
  await page.addScriptTag({ path: path.join(ghost, "dist/frieren-bundle.min.js") });
  await setup(page, true);
  const overlay = page.locator("#ukagaka_img canvas[aria-hidden=true]");
  assert.equal(await overlay.count(), dpr === 1 ? 0 : 1);
  const runs = [];
  for (const enabled of [false, true]) {
    await page.evaluate(flag => window.mpuFrierenManager.setFrierenPixelAlignment(flag), enabled);
    assert.equal(await overlay.count(), +enabled);
    const shots = [];
    for (const index of [0, 3, 2, 5]) {
      await page.evaluate(id => window.pose(id), index);
      const body = await page.locator("#frieren_idle_apng").boundingBox();
      assert.ok(Math.abs(body.x) < .02 && Math.abs(body.y) < .02, JSON.stringify(body));
      if (enabled) assert.deepEqual(await overlay.boundingBox(), body);
      shots.push(await page.screenshot());
    }
    const [up, down, closed, blink] = shots.map(b => PNG.sync.read(b));
    const stats = pair => compare(pair, 189.62, 280.5, dpr);
    const eyes = stats([up, down]);
    const lids = stats([closed, blink]);
    assert.equal(eyes.bodyChanged, 0);
    assert.equal(lids.bodyChanged, 0);
    // Rows just under the cut (and above the book sample) are stationary.
    const start = Math.ceil(149 * 280.5 * dpr / 328) * 4 * up.width;
    const end = Math.floor(160 * 280.5 * dpr / 328) * 4 * up.width;
    for (const [a, b] of [[up, down], [closed, blink]]) {
      assert.ok(a.data.subarray(start, end).equals(b.data.subarray(start, end)), "seam moved");
    }
    console.log(dpr, enabled, "eye", eyes.pct, "blink", lids.pct, "p90", eyes.p90);
    runs.push({ enabled, eyes, lids, shots: shots.map(b => b.toString("base64")) });
  }
  assert.ok(runs[1].eyes.pct < runs[0].eyes.pct);
  assert.ok(runs[1].lids.pct < runs[0].lids.pct);
  assert.ok(runs[1].eyes.p90 >= runs[0].eyes.p90 * 0.9, "lost edge contrast");
  const check = await page.evaluate(async () => {
    const m = window.mpuFrierenManager;
    const img = m.frierenIdleImgElement;
    const canvas = document.querySelector("canvas[aria-hidden=true]");
    const requireState = value => { if (!value) throw Error("unexpected renderer state"); };
    m.setFrierenIdleOpacity(0.4);
    requireState(canvas.style.opacity === "0.4" && img.style.opacity === "0");
    window.dispatchEvent(new Event("resize"));
    requireState(document.elementFromPoint(94, 90) === img);
    requireState(m.isCharacterPixelHit({ clientX: 94, clientY: 90 }, img));
    requireState(!m.isCharacterPixelHit({ clientX: 2, clientY: 2 }, img));
    let n = 0;
    for (const [seq, frames] of Object.entries(m.frierenSequences)) {
      for (let i = 0; i < frames.length; i++) {
        await window.pose(i, seq);
        requireState(canvas.isConnected && img.getAttribute("src") === frames[i].src);
        // Catch blank frames and stale clipping after changing sequences.
        const ctx = canvas.getContext("2d");
        requireState(ctx.getImageData(Math.round(canvas.width / 2), Math.round(canvas.height * 0.56), 1, 1).data[3] > 128);
        n++;
      }
    }
    // Changing backing size must not change the element's CSS box.
    const width = canvas.width;
    canvas.width = 1;
    window.dispatchEvent(new Event("resize"));
    requireState(canvas.width === width);
    m.setFrierenPixelAlignment(false);
    requireState(!canvas.isConnected && img.style.opacity === "0.4");
    const old = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => null;
    m.setFrierenPixelAlignment(true);
    requireState(!document.querySelector("canvas[aria-hidden=true]") && img.style.opacity === "0.4");
    HTMLCanvasElement.prototype.getContext = old;
    await window.pose(0);
    m.cleanupFrierenElements();
    window.dispatchEvent(new Event("resize"));
    requireState(!document.querySelector("canvas[aria-hidden=true]") && !img.isConnected);
    return n;
  });
  assert.ok(check >= 43);
  await setup(page, false);
  assert.equal(await overlay.count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
  return { dpr, runs };
}

async function main() {
  const browser = await chromium.launch({ channel: process.env.PIXEL_BROWSER || "chrome" });
  try {
    const data = [];
    for (const dpr of [1, 1.25, 1.5, 2]) data.push(await test(browser, dpr));
    const folder = path.join(__dirname, "out/alignment");
    fs.mkdirSync(folder, { recursive: true });
    const template = fs.readFileSync(path.join(__dirname, "alignment.html"), "utf8");
    fs.writeFileSync(path.join(folder, "index.html"), template.replace("/*DATA*/", JSON.stringify(data)));
    console.log("PASS", path.join(folder, "index.html"));
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
