// Compare a one-cell head dip at different display sizes. No animation is generated.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(require.resolve("playwright", { paths: [path.join(__dirname, "../node")] }));
const { PNG } = require(require.resolve("pngjs", { paths: [path.join(__dirname, "../node")] }));

const shell = path.resolve(__dirname, "../../ghost/Frieren/shell/Frieren-winter");
const study = path.join(__dirname, "out/pixel-study");
const { layout, view_box: [, , w, h] } = JSON.parse(fs.readFileSync(path.join(shell, "assets.json")));
const [, , fw, fh] = layout.frame;
const faces = ["00", "03"];

// Co-register the same rectangle in idle-00 and idle-03. Both eyes and the
// nose are wholly opaque here, and the unscaled art moves exactly one row.
function compare([a, b], width, height, dpr) {
  const sx = width * dpr / w;
  const sy = height * dpr / h;
  const dy = Math.round(sy);
  let changed = 0, total = 0, error = 0, bodyChanged = 0;
  // The book and chest are stationary. Compare them without any offset.
  for (let y = Math.ceil(160 * sy); y < Math.floor(315 * sy); y++) {
    for (let x = Math.ceil(30 * sx); x < Math.floor(178 * sx); x++) {
      const i = 4 * (y * a.width + x);
      if (!a.data.subarray(i, i + 3).equals(b.data.subarray(i, i + 3))) bodyChanged++;
    }
  }
  const gradients = [];
  for (let y = Math.ceil(70 * sy); y < Math.floor(110 * sy); y++) {
    for (let x = Math.ceil(84 * sx); x < Math.floor(127 * sx); x++) {
      const index = 4 * (y * a.width + x);
      let peak = 0;
      for (let c = 0; c < 3; c++) {
        const delta = Math.abs(a.data[index + c] - b.data[index + 4 * dy * b.width + c]);
        peak = Math.max(peak, delta);
        error += delta;
      }
      for (const offset of [4, 4 * a.width]) {
        let edge = 0;
        for (let c = 0; c < 3; c++) edge = Math.max(edge, Math.abs(a.data[index + c] - a.data[index + offset + c]));
        gradients.push(edge);
      }
      if (peak >= 20) changed++;
      total++;
    }
  }
  gradients.sort((l, r) => l - r);
  const p90 = gradients[Math.floor(0.9 * gradients.length)];
  if (!p90) throw Error("Blank sample");
  return { dy, changed, total, pct: +(100 * changed / total).toFixed(2),
    mae: +(error / (3 * total)).toFixed(2), p90, bodyChanged };
}

async function probe() {
  const browser = await chromium.launch({ channel: process.env.PIXEL_BROWSER || "chrome" });
  try {
    const results = [];
    for (const dpr of [1, 1.25, 1.5, 2]) {
      const page = await browser.newPage({ viewport: { width: 220, height: 334 }, deviceScaleFactor: dpr });
      await page.setContent('<style>body{margin:0;background:#c4d4d1}img{display:block}</style><img>');
      for (const [variant, dir] of [["v2.46.5", path.join(study, "v2.46.5")], ["Lab", shell], ["candidate", path.join(study, "candidate")]]) {
        const images = faces.map(id => {
          const file = path.join(dir, "idle", "frieren-winter-idle-" + id + ".svg");
          return "data:image/svg+xml;base64," + fs.readFileSync(file).toString("base64");
        });
        for (const [size, width, height] of [["layout", fw, fh], ["canvas1", fw, fh], ["canvas2", fw, fh], ["aligned", fw, fh], ["width-only", fw, h], ["native", w, h]]) {
          const shots = [];
          for (const src of images) {
            await page.evaluate(async ([src, width, height, size, dip, sourceHeight]) => {
              document.querySelector("canvas")?.remove();
              const image = document.images[0];
              image.style.width = width + "px";
              image.style.height = height + "px";
              image.src = src;
              await image.decode();
              image.style.display = "block";
              if (size !== "aligned" && !size.startsWith("canvas")) return;
              const d = devicePixelRatio;
              const buffer = document.createElement("canvas");
              const canvas = document.createElement("canvas");
              const factor = size === "aligned" ? 1 : Number(size.slice(-1));
              canvas.width = Math.round(width * d);
              canvas.height = Math.round(height * d);
              canvas.style.width = canvas.width / d + "px";
              canvas.style.height = canvas.height / d + "px";
              buffer.width = canvas.width * factor;
              buffer.height = canvas.height * factor;
              const temp = buffer.getContext("2d");
              const step = buffer.height / sourceHeight;
              const shift = size === "aligned" && dip ? Math.round(step) - step : 0;
              // Clip the two draws at the same device row. Compensate only
              // above the cut so a subpixel shift cannot move the book.
              temp.drawImage(image, 0, 0, buffer.width, buffer.height);
              if (shift) {
                const cut = Math.round(147 * step);
                temp.clearRect(0, 0, buffer.width, cut);
                temp.beginPath();
                temp.rect(0, 0, buffer.width, cut);
                temp.clip();
                temp.drawImage(image, 0, shift, buffer.width, buffer.height);
              }
              const ctx = canvas.getContext("2d");
              ctx.imageSmoothingQuality = "high";
              ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
              image.style.display = "none";
              canvas.style.display = "block";
              document.body.appendChild(canvas);
            }, [src, width, height, size, shots.length === 1, h]);
            shots.push(PNG.sync.read(await page.screenshot()));
          }
          results.push({ variant, dpr, size, width, height, ...compare(shots, width, height, dpr) });
        }
      }
      await page.close();
    }
    console.table(results.filter(row => row.variant === "Lab"));
    const out = path.join(__dirname, "out/pixel-analysis");
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "scale.json"), JSON.stringify({ browser: browser.version(), results }, null, 2) + "\n");
  } finally {
    await browser.close();
  }
}

module.exports = { compare };
if (require.main === module) {
  probe().catch(error => { console.error(error); process.exitCode = 1; });
}
