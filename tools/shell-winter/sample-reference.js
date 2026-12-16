"use strict";

/**
 * Sample a winter-costume reference image onto the shell's 208x328 grid.
 *
 * The references are AI renders of the same pose at about a third of the
 * shell's resolution. Their bounding box was measured against idle-00 and
 * lines up with it, so a single affine map (REF_BOX -> SHELL_BOX) places every
 * reference pixel over the matching shell cell. Each shell cell takes the
 * reference colour at its centre (nearest, no averaging), so the output stays
 * hard-edged. The result is a guide to draw over, never shipped art.
 *
 * Usage: node tools/shell-winter/sample-reference.js <reference.jpg|png> <out.png>
 * Needs Microsoft Edge (Playwright channel "msedge") to decode the image.
 */

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("../node/node_modules/playwright");

const REF_BOX = [234, 226, 1361, 2463]; // x0, y0, x1, y1 in フリーレンｰ冬服(2).jpeg
const SHELL_BOX = [31, 30, 177, 319]; // the same box in idle-00, cells

async function main() {
  const [src, out] = process.argv.slice(2);
  if (!src || !out) throw new Error("usage: sample-reference.js <reference> <out.png>");
  const mime = src.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
  const data = `data:${mime};base64,${fs.readFileSync(src).toString("base64")}`;
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const page = await browser.newPage();
    const png = await page.evaluate(async ({ data, REF_BOX, SHELL_BOX }) => {
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = data;
      });
      const src = document.createElement("canvas");
      src.width = img.naturalWidth;
      src.height = img.naturalHeight;
      const sctx = src.getContext("2d");
      sctx.drawImage(img, 0, 0);
      const sd = sctx.getImageData(0, 0, src.width, src.height).data;
      const bg = [sd[0], sd[1], sd[2]];
      const sx = (REF_BOX[2] - REF_BOX[0]) / (SHELL_BOX[2] - SHELL_BOX[0]);
      const sy = (REF_BOX[3] - REF_BOX[1]) / (SHELL_BOX[3] - SHELL_BOX[1]);
      const out = document.createElement("canvas");
      out.width = 208;
      out.height = 328;
      const octx = out.getContext("2d");
      const od = octx.createImageData(208, 328);
      for (let y = 0; y < 328; y += 1) {
        for (let x = 0; x < 208; x += 1) {
          const rx = Math.round(REF_BOX[0] + (x + 0.5 - SHELL_BOX[0]) * sx);
          const ry = Math.round(REF_BOX[1] + (y + 0.5 - SHELL_BOX[1]) * sy);
          if (rx < 0 || ry < 0 || rx >= src.width || ry >= src.height) continue;
          const i = (ry * src.width + rx) * 4;
          const o = (y * 208 + x) * 4;
          od.data[o] = sd[i];
          od.data[o + 1] = sd[i + 1];
          od.data[o + 2] = sd[i + 2];
          od.data[o + 3] = 255;
        }
      }
      // The coat's lightest cream is close to the page colour, so only
      // background-like cells connected to the border are made transparent.
      const nearBg = (o) => Math.abs(od.data[o] - bg[0]) + Math.abs(od.data[o + 1] - bg[1]) + Math.abs(od.data[o + 2] - bg[2]) <= 40;
      const seen = new Uint8Array(208 * 328);
      const stack = [];
      const push = (x, y) => {
        const k = y * 208 + x;
        if (x < 0 || y < 0 || x >= 208 || y >= 328 || seen[k] || !nearBg(k * 4)) return;
        seen[k] = 1;
        stack.push(k);
      };
      for (let x = 0; x < 208; x += 1) { push(x, 0); push(x, 327); }
      for (let y = 0; y < 328; y += 1) { push(0, y); push(207, y); }
      while (stack.length) {
        const k = stack.pop();
        const x = k % 208;
        const y = (k - x) / 208;
        od.data[k * 4 + 3] = 0;
        push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
      }
      octx.putImageData(od, 0, 0);
      return out.toDataURL("image/png");
    }, { data, REF_BOX, SHELL_BOX });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(png.split(",")[1], "base64"));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
