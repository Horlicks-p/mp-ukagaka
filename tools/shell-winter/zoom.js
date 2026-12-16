"use strict";

/**
 * Zoomed, gridded close-up of one region: base | composite | reference.
 *
 * Every cell is drawn as a SCALE x SCALE block with a thin grid line, and a
 * darker line every ten cells, so coordinates can be read straight off the
 * image (the top-left corner of the crop is printed to the console).
 *
 * Usage: node tools/shell-winter/zoom.js <frame> <x0> <y0> <x1> <y1> [scale]
 * Writes out/<frame>-zoom-<x0>-<y0>.png
 */

const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("../node/node_modules/pngjs");
const { WIDTH, HERE, ROOT, readFrame, applyLayers, readPng, parseHex } = require("./compose.js");

const [name, ...rest] = process.argv.slice(2);
const [x0, y0, x1, y1] = rest.slice(0, 4).map(Number);
const scale = Number(rest[4] || 8);
const config = JSON.parse(fs.readFileSync(path.join(HERE, "frames.json"), "utf8"));
const frame = config.frames[name];
const base = readFrame(path.join(ROOT, config.base_dir, frame.base));
const composite = base.slice();
applyLayers(composite, base, frame.layers);
const panels = [base, composite];
if (config.reference) panels.push(readPng(path.join(HERE, config.reference)));

const cw = x1 - x0 + 1;
const ch = y1 - y0 + 1;
const pw = cw * scale;
const gap = 12;
const png = new PNG({ width: panels.length * pw + (panels.length - 1) * gap, height: ch * scale });
png.data.fill(255);
panels.forEach((pixels, p) => {
  for (let y = 0; y < ch * scale; y += 1) {
    for (let x = 0; x < pw; x += 1) {
      const cx = x0 + Math.floor(x / scale);
      const cy = y0 + Math.floor(y / scale);
      const cell = pixels[cy * WIDTH + cx];
      let rgb = cell ? parseHex(cell) : [236, 236, 236];
      const onX = x % scale === 0;
      const onY = y % scale === 0;
      if ((onX && cx % 10 === 0) || (onY && cy % 10 === 0)) rgb = [40, 90, 200];
      else if (onX || onY) rgb = rgb.map((v) => Math.round(v * 0.82));
      const o = (y * png.width + p * (pw + gap) + x) * 4;
      png.data[o] = rgb[0];
      png.data[o + 1] = rgb[1];
      png.data[o + 2] = rgb[2];
      png.data[o + 3] = 255;
    }
  }
});
const out = path.join(HERE, "out", `${name}-zoom-${x0}-${y0}.png`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`${out} (blue lines every 10 cells; top-left cell ${x0},${y0})`);
