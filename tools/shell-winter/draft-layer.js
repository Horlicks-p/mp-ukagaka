"use strict";

/**
 * Draft a winter-costume layer from the sampled reference.
 *
 * The reference is about three times coarser than the shell, so this is an
 * underpainting to be redrawn by hand, not finished art. A cell is taken from
 * the reference when it lies inside the costume region, outside the protected
 * boxes (the book and the hands keep the shipped pixels), differs from the
 * base frame, and reads as costume: coat cream, scarf blue, or a dark outline
 * touching either. Hair and skin cells are left to the base frame.
 * Colours are reduced to a small palette (k-means) so the layer stays
 * editable by hand.
 *
 * Usage:
 *   node tools/shell-winter/draft-layer.js <base frame svg> <reference grid png> <out layer txt>
 */

const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("../node/node_modules/pngjs");

const WIDTH = 208;
const HEIGHT = 328;
const REGION = { x0: 20, y0: 96, x1: 190, y1: 262 };
const PROTECT = [{ x0: 66, y0: 166, x1: 145, y1: 200 }]; // the open book
const BODY_FROM_Y = 118; // from the shoulders down, every reference cell is taken...
const CHEST_FROM_Y = 186; // ...down to the book; below it the treasure chest keeps its own colours
const KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const CLUSTERS = { coat: 6, scarf: 5, dark: 3, other: 8 };

function readFramePixels(file) {
  const svg = fs.readFileSync(file, "utf8");
  const px = new Array(WIDTH * HEIGHT).fill(null);
  const pathRe = /<path fill="(#[0-9a-fA-F]{6})" d="([^"]+)"\/>/g;
  const rectRe = /M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g;
  let m;
  while ((m = pathRe.exec(svg)) !== null) {
    const rgb = [1, 3, 5].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    let r;
    rectRe.lastIndex = 0;
    while ((r = rectRe.exec(m[2])) !== null) {
      const [x, y, w, h] = r.slice(1).map(Number);
      for (let yy = y; yy < y + h; yy += 1) for (let xx = x; xx < x + w; xx += 1) px[yy * WIDTH + xx] = rgb;
    }
  }
  return px;
}

function classify([r, g, b]) {
  const lum = (r * 3 + g * 6 + b) / 10;
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  if (b > r + 25 && b > 120) return "scarf";
  if (r > g + 40 && r > b + 40 && lum < 120) return "dark";
  if (spread < 28 && b >= r - 4 && lum > 130) return "hair";
  if (lum > 140 && r >= b && spread < 50) return "coat";
  if (r > g + 25 && lum > 150) return "skin";
  return "dark";
}

function kmeans(colors, k) {
  let centres = colors.filter((_, i) => i % Math.max(1, Math.floor(colors.length / k)) === 0).slice(0, k);
  for (let iter = 0; iter < 20; iter += 1) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const c of colors) {
      const j = nearest(centres, c);
      sums[j][0] += c[0];
      sums[j][1] += c[1];
      sums[j][2] += c[2];
      sums[j][3] += 1;
    }
    centres = sums.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]].map(Math.round) : centres[j]));
  }
  return centres;
}

function nearest(centres, c) {
  let best = 0;
  let bestD = Infinity;
  centres.forEach((p, j) => {
    const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = j;
    }
  });
  return best;
}

function main() {
  const [baseFile, refFile, outFile] = process.argv.slice(2);
  const base = readFramePixels(baseFile);
  const ref = PNG.sync.read(fs.readFileSync(refFile));
  const refAt = (x, y) => {
    const o = (y * WIDTH + x) * 4;
    return ref.data[o + 3] > 127 ? [ref.data[o], ref.data[o + 1], ref.data[o + 2]] : null;
  };
  const inside = (x, y) =>
    x >= REGION.x0 && x <= REGION.x1 && y >= REGION.y0 && y <= REGION.y1 &&
    !PROTECT.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
  const kind = (x, y) => {
    const c = refAt(x, y);
    return c ? classify(c) : "none";
  };
  const take = new Array(WIDTH * HEIGHT).fill(null);
  for (let y = REGION.y0; y <= REGION.y1; y += 1) {
    for (let x = REGION.x0; x <= REGION.x1; x += 1) {
      if (!inside(x, y)) continue;
      const c = refAt(x, y);
      if (!c) continue;
      const b = base[y * WIDTH + x];
      if (b && Math.abs(b[0] - c[0]) + Math.abs(b[1] - c[1]) + Math.abs(b[2] - c[2]) < 30) continue;
      let k = kind(x, y);
      let ok = k === "coat" || k === "scarf";
      if (y >= BODY_FROM_Y && y < CHEST_FROM_Y) {
        // Hands and the hair falling over the coat come along at reference
        // resolution; they are redrawn by hand with the rest.
        ok = true;
        if (k === "hair" || k === "skin") k = "other";
      } else if (k === "dark") {
        for (let dy = -1; dy <= 1 && !ok; dy += 1) {
          for (let dx = -1; dx <= 1 && !ok; dx += 1) {
            const n = kind(x + dx, y + dy);
            ok = n === "coat" || n === "scarf";
          }
        }
      }
      if (ok) take[y * WIDTH + x] = { c, k };
    }
  }
  // Cluster each class on its own, so buttons and outlines keep their own
  // dark red instead of merging into the coat's shading.
  const groups = { coat: [], scarf: [], dark: [], other: [] };
  take.forEach((t) => {
    if (t) groups[t.k].push(t.c);
  });
  const centres = [];
  const classOf = [];
  for (const [k, list] of Object.entries(groups)) {
    if (!list.length) continue;
    for (const c of kmeans(list, Math.min(CLUSTERS[k], list.length))) {
      centres.push(c);
      classOf.push(k);
    }
  }
  const pick = (t) => {
    const idx = centres.map((_, j) => j).filter((j) => classOf[j] === t.k);
    const sub = idx.map((j) => centres[j]);
    return idx[nearest(sub, t.c)];
  };
  const colors = take.filter(Boolean);
  let minX = WIDTH;
  let minY = HEIGHT;
  let maxX = -1;
  let maxY = -1;
  take.forEach((c, i) => {
    if (!c) return;
    const x = i % WIDTH;
    const y = (i - x) / WIDTH;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });
  const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  const lines = [
    `# Drafted by draft-layer.js from ${path.basename(refFile)} over ${path.basename(baseFile)}.`,
    "# Underpainting at reference resolution: redraw by hand before shipping.",
    `origin ${minX} ${minY}`,
    "palette",
    ...centres.map((c, j) => `${KEYS[j]} ${hex(c)}  # ${classOf[j]}`),
    "rows",
  ];
  for (let y = minY; y <= maxY; y += 1) {
    let row = "";
    for (let x = minX; x <= maxX; x += 1) {
      const t = take[y * WIDTH + x];
      row += t ? KEYS[pick(t)] : ".";
    }
    lines.push(row.replace(/\.+$/, ""));
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${lines.join("\n")}\n`);
  console.log(`wrote ${outFile}: ${colors.length} cells, box ${minX},${minY}-${maxX},${maxY}`);
}

main();
