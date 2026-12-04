// The way a ball rolls on each hole of the mini-golf of the monsters (src/assets/3d/minigolf.glb.json): from its tee
// (Depart_NN) to its cup (Coupe_NN), on its playing surfaces only, round its borders and its obstacles, kept off
// them by a ball's width. Prints HOLE_BALL_WAYS for src/config/minigolf.js, in the model's own metres (x east,
// z south, y up), and writes a picture of each hole's lane and way (--png: scratch .ppm files) when asked.
// How: each hole seen from above on a 2 cm grid. A cell can be rolled on where a playing surface lies (Surface_Jeu,
// Green, Glace_Jeu, its tee mat, the cup); it is blocked where anything else of the model (a border, a wall, a
// monster, a rock; not the park's ground) passes through the height of a ball rolling there: between ABOVE and BAND over that surface,
// sides included (each of its triangles sampled every SAMPLE m). What passes higher (the footbridge over hole 12)
// lets the ball through. The shortest way through the cells far enough from any blocked one, kept toward the
// middle of the lane, straightened where it can be.
// Usage: node scripts/3d/measure-golf-lanes.mjs [minigolf.glb.json] [--ppm dir]
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { loadModel, readAccessor, apply, r2 } from './measure-train.mjs';

const args = process.argv.slice(2);
const ppmAt = args.indexOf('--ppm');
const ppmDir = ppmAt >= 0 ? args.splice(ppmAt, 2)[1] : null;
const file = args[0] ?? fileURLToPath(new URL('../../src/assets/3d/minigolf.glb.json', import.meta.url));

const CELL = 0.02; // m
const BALL = 0.0213; // its radius
const ABOVE = 0.012; // in the way from this high above the surface (lower: the surface itself, a mat's edge)...
const BAND = 0.06; // ...up to this (higher: the ball rolls under it)
const SAMPLE = 0.01; // m between the points of a triangle tested
const CLEAR = 0.035; // the ball's centre kept this far from anything in the way
const PLAY = /^(Surface_Jeu|Green|Glace_Jeu|Tapis de départ|Fond du trou)/;
// the park's ground and water, under the lanes (the ground pokes through hole 12's in places): never in the way
const UNDER = /^(Sol irrégulier|Jupe de terrain|Terrain_paysager|Lit de la rivière|Bassin du Léviathan)/;

const m = loadModel(file);
const g = { json: m.json, bin: null };
{ // (readAccessor wants the binary chunk: read it again the way loadModel does)
  const { readGltf } = await import('./measure-train.mjs');
  g.bin = readGltf(file).bin;
}
// every triangle of a node's own mesh, in world metres
function triangles(n) {
  const out = [];
  if (n.n.mesh === undefined) return out;
  for (const p of m.json.meshes[n.n.mesh].primitives) {
    if (p.mode !== undefined && p.mode !== 4) continue;
    const v = readAccessor(g, p.attributes.POSITION).map((q) => apply(n.world, q));
    const idx = p.indices !== undefined ? readAccessor(g, p.indices) : v.map((_, i) => i);
    for (let i = 0; i + 2 < idx.length; i += 3) out.push([v[idx[i]], v[idx[i + 1]], v[idx[i + 2]]]);
  }
  return out;
}
const meshNodes = m.nodes.filter((n) => n.n.mesh !== undefined);
const allTris = new Map(meshNodes.map((n) => [n, triangles(n)]));

// Calls f(cx, cz, y) for each cell centre inside triangle t (seen from above), y its height there.
function raster(t, x0, z0, w, h, f) {
  const [a, b, c] = t;
  const minX = Math.max(0, Math.floor((Math.min(a[0], b[0], c[0]) - x0) / CELL));
  const maxX = Math.min(w - 1, Math.ceil((Math.max(a[0], b[0], c[0]) - x0) / CELL));
  const minZ = Math.max(0, Math.floor((Math.min(a[2], b[2], c[2]) - z0) / CELL));
  const maxZ = Math.min(h - 1, Math.ceil((Math.max(a[2], b[2], c[2]) - z0) / CELL));
  const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(d) < 1e-12) return; // seen edge-on: a wall's side, nothing to stand on
  for (let j = minZ; j <= maxZ; j++) {
    for (let i = minX; i <= maxX; i++) {
      const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
      const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
      const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      f(i, j, l1 * a[1] + l2 * b[1] + l3 * c[1]);
    }
  }
}

function lane(k) {
  const id = String(k).padStart(2, '0');
  const hole = m.nodes.find((n) => n.name.startsWith(`Trou_${id}_`) && !n.name.endsWith('_visuel'));
  const tee = m.pos(m.nodes.find((n) => n.name === `Depart_${id}`));
  const cup = m.pos(m.nodes.find((n) => n.name === `Coupe_${id}`));
  const play = m.descendants(hole).filter((n) => PLAY.test(n.name));
  const playSet = new Set(play);
  const box = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (const n of play) for (const t of allTris.get(n) ?? []) for (const p of t) {
    box[0][0] = Math.min(box[0][0], p[0]); box[0][1] = Math.min(box[0][1], p[2]);
    box[1][0] = Math.max(box[1][0], p[0]); box[1][1] = Math.max(box[1][1], p[2]);
  }
  const x0 = box[0][0] - 0.1, z0 = box[0][1] - 0.1;
  const w = Math.ceil((box[1][0] + 0.1 - x0) / CELL), h = Math.ceil((box[1][1] + 0.1 - z0) / CELL);
  const ground = new Float32Array(w * h).fill(-Infinity);
  for (const n of play) for (const t of allTris.get(n) ?? []) raster(t, x0, z0, w, h, (i, j, y) => { ground[j * w + i] = Math.max(ground[j * w + i], y); });
  const blocked = new Uint8Array(w * h);
  for (let c = 0; c < w * h; c++) if (ground[c] === -Infinity) blocked[c] = 1;
  const x1 = x0 + w * CELL, z1 = z0 + h * CELL;
  for (const [n, tris] of allTris) {
    if (playSet.has(n) || UNDER.test(n.name)) continue;
    for (const [a, b, c] of tris) {
      if (Math.max(a[0], b[0], c[0]) < x0 || Math.min(a[0], b[0], c[0]) > x1 || Math.max(a[2], b[2], c[2]) < z0 || Math.min(a[2], b[2], c[2]) > z1) continue;
      const n = Math.max(1, Math.ceil(Math.max(Math.hypot(...b.map((v, q) => v - a[q])), Math.hypot(...c.map((v, q) => v - a[q])), Math.hypot(...c.map((v, q) => v - b[q]))) / SAMPLE));
      for (let u = 0; u <= n; u++) {
        for (let v = 0; u + v <= n; v++) {
          const l1 = u / n, l2 = v / n, l3 = 1 - l1 - l2;
          const x = l1 * a[0] + l2 * b[0] + l3 * c[0], z = l1 * a[2] + l2 * b[2] + l3 * c[2];
          const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
          if (i < 0 || j < 0 || i >= w || j >= h) continue;
          const q = j * w + i, up = l1 * a[1] + l2 * b[1] + l3 * c[1] - ground[q];
          if (up > ABOVE && up < BAND) { blocked[q] = 1; }
        }
      }
    }
  }
  // the distance of each cell to the nearest blocked one (m): two chamfer passes
  const dist = new Float32Array(w * h);
  for (let c = 0; c < w * h; c++) dist[c] = blocked[c] ? 0 : 1e9;
  const D = Math.SQRT2;
  const pass = (order) => {
    for (const j of order(h)) for (const i of order(w)) {
      const c = j * w + i;
      if (!dist[c]) continue;
      for (const [di, dj, s] of [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, D], [1, -1, D], [-1, 1, D], [1, 1, D]]) {
        const a = i + di, b = j + dj;
        const v = a < 0 || b < 0 || a >= w || b >= h ? 0 : dist[b * w + a];
        if (v + s < dist[c]) dist[c] = v + s;
      }
    }
  };
  const up = (n) => [...Array(n).keys()], down = (n) => up(n).reverse();
  pass(up); pass(down); pass(up); pass(down);
  for (let c = 0; c < w * h; c++) dist[c] *= CELL;
  const free = (c) => dist[c] >= CLEAR;
  const cellOf = (p) => [Math.floor((p[0] - x0) / CELL), Math.floor((p[2] - z0) / CELL)];
  // the free cell nearest a point (its tee, its cup)
  const nearest = (p) => {
    const [pi, pj] = cellOf(p);
    let best = -1, bd = Infinity;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = j * w + i;
      if (!free(c)) continue;
      const d = (i - pi) ** 2 + (j - pj) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  const s = nearest(tee), e = nearest(cup);
  // Dijkstra, a little dearer close to the borders (toward the middle of the lane)
  const cost = new Float64Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
  const heap = [];
  const push = (c, v) => { heap.push([v, c]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let k = i; if (l < heap.length && heap[l][0] < heap[k][0]) k = l; if (r < heap.length && heap[r][0] < heap[k][0]) k = r; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
  cost[s] = 0; push(s, 0);
  while (heap.length) {
    const [v, c] = pop();
    if (done[c]) continue;
    done[c] = 1;
    if (c === e) break;
    const i = c % w, j = (c - i) / w;
    for (const [di, dj, st] of [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, D], [1, -1, D], [-1, 1, D], [1, 1, D]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= w || b >= h) continue;
      const n = b * w + a;
      if (!free(n) || done[n]) continue;
      const nv = v + st * CELL * (1 + 0.06 / dist[n]);
      if (nv < cost[n]) { cost[n] = nv; from[n] = c; push(n, nv); }
    }
  }
  const cells = [];
  if (done[e]) for (let c = e; c !== -1; c = from[c]) cells.push(c);
  cells.reverse();
  const at = (c) => { const i = c % w, j = (c - i) / w; return [x0 + (i + 0.5) * CELL, ground[c], z0 + (j + 0.5) * CELL]; };
  // straightened: from each kept point, the farthest one further on still reached through free cells only
  const sees = (a, b) => {
    const [ai, aj] = [a % w, Math.floor(a / w)], [bi, bj] = [b % w, Math.floor(b / w)];
    const n = Math.max(Math.abs(bi - ai), Math.abs(bj - aj)) * 2 || 1;
    for (let t = 0; t <= n; t++) {
      const i = Math.round(ai + ((bi - ai) * t) / n), j = Math.round(aj + ((bj - aj) * t) / n);
      if (!free(j * w + i)) return false;
    }
    return true;
  };
  const kept = cells.length ? [0] : [];
  while (cells.length && kept.at(-1) < cells.length - 1) {
    const a = kept.at(-1);
    let b = cells.length - 1;
    while (b > a + 1 && !sees(cells[a], cells[b])) b--;
    kept.push(b);
  }
  const way = kept.map((q) => at(cells[q]));
  if (ppmDir) {
    const px = Buffer.alloc(w * h * 3);
    for (let c = 0; c < w * h; c++) {
      const col = blocked[c] ? [70, 40, 30] : free(c) ? [60, 170, 70] : [150, 190, 140];
      px.set(col, c * 3);
    }
    for (const c of cells) px.set([250, 250, 250], c * 3);
    px.set([40, 40, 250], s * 3); px.set([250, 230, 0], e * 3);
    for (const q of kept) px.set([230, 30, 30], cells[q] * 3);
    writeFileSync(`${ppmDir}/hole${id}.ppm`, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), px]));
  }
  if (!cells.length) throw new Error(`hole ${k}: no way from its tee to its cup`);
  way[way.length - 1] = [cup[0], way.at(-1)[1], cup[2]];
  // (the last steps round the cup's flag, a few cm: one straight line into the cup)
  while (way.length > 2 && Math.hypot(way.at(-2)[0] - cup[0], way.at(-2)[2] - cup[2]) < 0.15) way.splice(-2, 1);
  const length = way.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - way[i][0], p[2] - way[i][2]), 0);
  return { way, length, tee };
}

const lines = [];
for (let k = 1; k <= 12; k++) {
  const { way, length } = lane(k);
  lines.push(`  [${way.map((p) => `{ x: ${r2(p[0])}, y: ${r2(p[1])}, z: ${r2(p[2])} }`).join(', ')}], // ${r2(length)} m`);
}
console.log(`// Measured by scripts/3d/measure-golf-lanes.mjs\nexport const HOLE_BALL_WAYS = [\n${lines.join('\n')}\n];`);
