"use strict";

/**
 * Compose winter-shell frames from the shipped Frieren frames plus text layers.
 *
 * Every shipped frame is a 208x328 grid of single-colour rectangles, so it is
 * read straight back into a pixel map. Layers listed in frames.json are then
 * painted over that map in order, and the result is written as an SVG in the
 * same shape as the shipped frames (one <path> per colour, crispEdges, shared
 * drop shadow), plus a preview PNG: base | composite | reference, scaled up.
 *
 * Layer files (layers/*.txt) are plain text so any agent can edit them:
 *
 *   # comment
 *   origin <x> <y>          top-left cell of the first row
 *   palette
 *   W #f3eee6              one character per colour, then a hex colour
 *   rows
 *   ..WWWW..               '.' leaves the cell alone, '-' erases it
 *
 * Operation files (layers/*.ops) work on the base frame instead of drawing:
 *
 *   restore <x0> <y0> <x1> <y1>
 *       put the base frame's own pixels back inside the box (inclusive).
 *   recolor <x0> <y0> <x1> <y1> <hex> <hex> ...
 *       inside the box, every base pixel in the old costume's warm tan
 *       (red ahead of blue by 40+, luminance 120+) is replaced by a colour
 *       from the ramp, light to dark, picked by its own luminance; all other
 *       base pixels are put back unchanged. This keeps the shipped frame's
 *       fine shading while changing what it is made of.
 *
 * Usage:
 *   node tools/shell-winter/compose.js [frame-name ...]
 * With no names, every frame in frames.json is composed.
 */

const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("../node/node_modules/pngjs");

const ROOT = path.resolve(__dirname, "..", "..");
const HERE = __dirname;
const WIDTH = 208;
const HEIGHT = 328;
const PREVIEW_SCALE = 3;

function parseHex(hex) {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
}

function toHex([r, g, b]) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Read a shipped frame back into a pixel map of "#rrggbb" or null. */
function readFrame(file) {
  const svg = fs.readFileSync(file, "utf8");
  const pixels = new Array(WIDTH * HEIGHT).fill(null);
  const pathRe = /<path fill="(#[0-9a-fA-F]{6})" d="([^"]+)"\/>/g;
  const rectRe = /M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g;
  let match;
  while ((match = pathRe.exec(svg)) !== null) {
    const fill = match[1].toLowerCase();
    let rect;
    rectRe.lastIndex = 0;
    while ((rect = rectRe.exec(match[2])) !== null) {
      const [x, y, w, h] = rect.slice(1).map(Number);
      for (let yy = y; yy < y + h; yy += 1) {
        for (let xx = x; xx < x + w; xx += 1) pixels[yy * WIDTH + xx] = fill;
      }
    }
  }
  return pixels;
}

function readLayer(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  let origin = null;
  const palette = { ".": undefined, "-": null };
  const rows = [];
  let section = "";
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (section !== "rows" && (line === "" || line.startsWith("#"))) continue;
    if (line.startsWith("origin ")) {
      origin = line.split(/\s+/).slice(1).map(Number);
    } else if (line === "palette" || line === "rows") {
      section = line;
    } else if (section === "palette") {
      const [key, hex] = line.replace(/#\s.*$/, "").trim().split(/\s+/);
      if (key.length !== 1 || !/^#[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`${file}: bad palette line "${line}"`);
      palette[key] = hex.toLowerCase();
    } else if (section === "rows") {
      if (line.startsWith("#")) continue;
      rows.push(line);
    }
  }
  if (!origin) throw new Error(`${file}: missing origin`);
  return { origin, palette, rows, file };
}

function paintLayer(pixels, layer) {
  const [ox, oy] = layer.origin;
  layer.rows.forEach((row, dy) => {
    [...row].forEach((ch, dx) => {
      if (!(ch in layer.palette)) throw new Error(`${layer.file}: unknown colour "${ch}" at row ${dy + 1}`);
      const value = layer.palette[ch];
      if (value === undefined) return;
      const x = ox + dx;
      const y = oy + dy;
      if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
      pixels[y * WIDTH + x] = value;
    });
  });
}

function luminance([r, g, b]) {
  return (r * 3 + g * 6 + b) / 10;
}

function applyOps(pixels, base, file) {
  const inBox = (box, fn) => {
    const [x0, y0, x1, y1] = box;
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) fn(y * WIDTH + x);
  };
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.replace(/#\s.*$/, "").trim();
    if (!line) continue;
    const [op, ...args] = line.split(/\s+/);
    const box = args.slice(0, 4).map(Number);
    if (op === "restore") {
      inBox(box, (i) => {
        pixels[i] = base[i];
      });
    } else if (op === "recolor") {
      const ramp = args.slice(4);
      inBox(box, (i) => {
        const b = base[i];
        pixels[i] = b;
        if (!b) return;
        const rgb = parseHex(b);
        const lum = luminance(rgb);
        if (rgb[0] - rgb[2] < 40 || rgb[0] < rgb[1] || lum < 120) return;
        // 120..240 spread evenly over the ramp, lightest first.
        const step = Math.min(ramp.length - 1, Math.max(0, Math.floor(((240 - lum) / 120) * ramp.length)));
        pixels[i] = ramp[step].toLowerCase();
      });
    } else {
      throw new Error(`${file}: unknown operation "${op}"`);
    }
  }
}

function applyLayers(pixels, base, layers) {
  for (const layer of layers) {
    const file = path.join(HERE, "layers", layer);
    if (layer.endsWith(".ops")) applyOps(pixels, base, file);
    else paintLayer(pixels, readLayer(file));
  }
}

/** Merge equal-colour cells into rectangles: horizontal runs, then stacked. */
function toRects(pixels) {
  const byColor = new Map();
  const used = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const i = y * WIDTH + x;
      const color = pixels[i];
      if (!color || used[i]) continue;
      let w = 1;
      while (x + w < WIDTH && pixels[i + w] === color && !used[i + w]) w += 1;
      let h = 1;
      outer: while (y + h < HEIGHT) {
        for (let k = 0; k < w; k += 1) {
          const j = (y + h) * WIDTH + x + k;
          if (pixels[j] !== color || used[j]) break outer;
        }
        h += 1;
      }
      for (let yy = y; yy < y + h; yy += 1) {
        for (let xx = x; xx < x + w; xx += 1) used[yy * WIDTH + xx] = 1;
      }
      if (!byColor.has(color)) byColor.set(color, []);
      byColor.get(color).push(`M${x} ${y}h${w}v${h}h-${w}z`);
    }
  }
  return byColor;
}

function writeSvg(file, title, pixels) {
  const paths = [...toRects(pixels)]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([fill, rects]) => `<path fill="${fill}" d="${rects.join("")}"/>`)
    .join("\n");
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="none" shape-rendering="crispEdges">
<title>${title}</title>
<desc>Pixel art on the shared Frieren master grid: a shipped frame with winter-costume layers painted over it. Foreground uses grouped SVG paths; no raster image is embedded. A subtle shared drop shadow sits five pixels below the character.</desc>
<defs>
<filter id="character-drop-shadow" x="-10%" y="-10%" width="120%" height="130%" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceAlpha" stdDeviation="0.7" result="shadow-blur"/>
<feOffset in="shadow-blur" dx="0" dy="5" result="shadow-offset"/>
<feFlood flood-color="#000000" flood-opacity="0.24" result="shadow-color"/>
<feComposite in="shadow-color" in2="shadow-offset" operator="in" result="shadow"/>
<feMerge>
<feMergeNode in="shadow"/>
<feMergeNode in="SourceGraphic"/>
</feMerge>
</filter>
</defs>
<g id="character-art" filter="url(#character-drop-shadow)">
${paths}
</g>
</svg>
`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, svg);
}

function readPng(file) {
  const png = PNG.sync.read(fs.readFileSync(file));
  const pixels = new Array(WIDTH * HEIGHT).fill(null);
  for (let i = 0; i < WIDTH * HEIGHT; i += 1) {
    if (png.data[i * 4 + 3] > 127) pixels[i] = toHex([png.data[i * 4], png.data[i * 4 + 1], png.data[i * 4 + 2]]);
  }
  return pixels;
}

/** Side-by-side preview with a light checker so transparent cells show. */
function writePreview(file, panels) {
  const gap = 8;
  const pw = WIDTH * PREVIEW_SCALE;
  const png = new PNG({ width: panels.length * pw + (panels.length - 1) * gap, height: HEIGHT * PREVIEW_SCALE });
  png.data.fill(255);
  panels.forEach((pixels, p) => {
    for (let y = 0; y < HEIGHT * PREVIEW_SCALE; y += 1) {
      for (let x = 0; x < pw; x += 1) {
        const cell = pixels[Math.floor(y / PREVIEW_SCALE) * WIDTH + Math.floor(x / PREVIEW_SCALE)];
        const checker = ((x >> 4) + (y >> 4)) % 2 ? 0xf4 : 0xea;
        const rgb = cell ? parseHex(cell) : [checker, checker, checker];
        const o = (y * png.width + p * (pw + gap) + x) * 4;
        png.data[o] = rgb[0];
        png.data[o + 1] = rgb[1];
        png.data[o + 2] = rgb[2];
        png.data[o + 3] = 255;
      }
    }
  });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PNG.sync.write(png));
}

function main() {
  const config = JSON.parse(fs.readFileSync(path.join(HERE, "frames.json"), "utf8"));
  const wanted = process.argv.slice(2);
  const reference = config.reference ? readPng(path.join(HERE, config.reference)) : null;
  for (const [name, frame] of Object.entries(config.frames)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const base = readFrame(path.join(ROOT, config.base_dir, frame.base));
    const pixels = base.slice();
    applyLayers(pixels, base, frame.layers);
    writeSvg(path.join(HERE, "out", `${name}.svg`), `Frieren winter ${name}`, pixels);
    writePreview(path.join(HERE, "out", `${name}-preview.png`), reference ? [base, pixels, reference] : [base, pixels]);
    console.log(`composed ${name}`);
  }
}

if (require.main === module) main();

module.exports = { WIDTH, HEIGHT, HERE, ROOT, readFrame, applyLayers, readPng, parseHex };
