// The Petit Train's station on the grid, its track (checked tile by tile) and the curve the rame follows.
// Pure logic: no rendering. Positions are in tiles (a tile's centre is its integer coordinates), lengths along the
// curve in metres (a tile is TILE_M = 2.5 m).
//
// The station frame (docs/superpowers/plans/2026-12-01-petit-train.md): in its own frame the quay runs along local
// row dy = 0 and the train runs toward +x local; `rot` turns local offsets to the world (turnOffset). The anchor
// (x0, y0) is local (0, 0). Footprint dx in [0, W-1], dy in [-(D-1), 0]. Quay: (dx, 0) for dx 0..W-1 in running
// order; exit (W, 0) = first tile of the track; entry (-1, 0) = last tile, reached heading +x local.
//
// The loop is the quay followed by `train.tiles` (exit ... entry). A bend replaces the centre-to-centre polyline
// prev -> cur -> next (two tiles, 5 m) by a quarter circle of radius one tile centred on `inner` (the 4th corner of
// the 2x2 square), so the curve is 5 m shorter + pi/2 x 2.5 m per bend.
import { STATION } from './train-model.js';
import { turnOffset } from './facing.js';
import { containsTile } from './enclosure.js';
import { pathFurnitureAt } from './pathfurniture.js';

export const TILE_M = 2.5;

const same = (a, b) => !!a && !!b && a.tx === b.tx && a.ty === b.ty;
const cell = ({ tx, ty }) => ({ tx, ty });
const adjacent = (a, b) => Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty) === 1;

// ---------------------------------------------------------------- the station

export function stationLayout({ x0, y0, rot = 0 }) {
  const W = STATION.w, D = STATION.d;
  const at = (dx, dy) => { const o = turnOffset(dx, dy, rot); return { tx: x0 + o.dx, ty: y0 + o.dy }; };
  const tiles = [];
  for (let dy = -(D - 1); dy <= 0; dy++) for (let dx = 0; dx < W; dx++) tiles.push(at(dx, dy));
  const quay = Array.from({ length: W }, (_, i) => at(i, 0));
  // where the waiting visitors stand: along the visitors' side row, from the access column outward, 0.5 tile apart
  const queue = [];
  const xs = [1, 1.5, 0.5, 2, 0, 2.5, 3];
  for (const dx of xs) {
    if (dx > W - 1) continue;
    const o = turnOffset(dx, -(D - 1), rot);
    queue.push({ x: x0 + o.dx, y: y0 + o.dy });
  }
  return { tiles, quay, exit: at(W, 0), entry: at(-1, 0), access: at(1, -D), queue };
}

// ---------------------------------------------------------------- bends

// null on a straight, else the tile at the inner corner of the square the bend cuts (the arc's centre).
export function bendAt(prev, cur, next) {
  if (prev.tx + next.tx === 2 * cur.tx && prev.ty + next.ty === 2 * cur.ty) return null;
  return { inner: { tx: prev.tx + next.tx - cur.tx, ty: prev.ty + next.ty - cur.ty } };
}

// ---------------------------------------------------------------- checking a trace

// Can `trace` extend the track of `train` ({ station: {x0, y0, rot}, tiles })? { ok: true } or
// { ok: false, reason, bad: {tx, ty} }. Rules: every new tile is free grass or a bare path (a level crossing), the
// track never crosses itself, the 4th tile of a bend is no enclosure or building, two bends are never on
// neighbouring tiles, and the stretch starts from the free end (with no tile laid, from the exit).
export function checkTrace(grid, builder, train, trace) {
  const fail = (reason, bad) => ({ ok: false, reason, bad: cell(bad) });
  const st = stationLayout(train.station);
  const own = train.tiles ?? [];
  const isStation = (c) => st.tiles.some((s) => same(s, c));
  const last = own.length ? own[own.length - 1] : null;
  // trace[0] = the end already laid is ignored; with nothing laid the exit itself is the first new tile (checked)
  let add = trace;
  if (last && add.length && same(add[0], last)) add = add.slice(1);
  const free = (c) => {
    const t = grid.getTile(c.tx, c.ty);
    if (!t || isStation(c) || t.bridge || t.tunnel || t.platform || t.stair || t.ramp) return false;
    if (t.ground === 'grass') return t.occupant === null;
    return t.ground === 'path' && t.occupant === null && !pathFurnitureAt(builder, c.tx, c.ty);
  };
  const seq = [...st.quay, ...own];
  let prev = own.length ? last : st.quay[st.quay.length - 1];
  for (let i = 0; i < add.length; i++) {
    const c = add[i];
    // with nothing laid, the track leaves the quay by the exit
    if (!adjacent(prev, c) || (!own.length && i === 0 && !same(c, st.exit))) return fail('trackNotFromEnd', c);
    if (seq.some((s) => same(s, c))) return fail(i === 0 ? 'trackNotFromEnd' : 'trackCrossesItself', c);
    if (!free(c)) return fail('trackNotFree', c);
    seq.push(c);
    prev = c;
  }
  // bends along the whole loop (the quay's last tile before the exit; the entry bends toward the first quay tile)
  const loop = same(seq[seq.length - 1], st.entry) ? [...seq, st.quay[0]] : seq;
  let lastBend = -2;
  for (let i = 1; i < loop.length - 1; i++) {
    const b = bendAt(loop[i - 1], loop[i], loop[i + 1]);
    if (!b) continue;
    if (lastBend === i - 1) return fail('trackBendsTooClose', loop[i]);
    lastBend = i;
    const q = b.inner;
    const t = grid.getTile(q.tx, q.ty);
    // (only grass, a path or the track there, with nothing on it: not an enclosure, a building, a zipline, a
    // labyrinth, a feeding platform, a bridge's stairs or a tunnel's ramp...)
    const solid = isStation(q) || !t || t.occupant !== null || !['grass', 'path'].includes(t.ground)
      || !!(t.bridge || t.tunnel || t.platform || t.stair || t.ramp)
      || [...builder.enclosures.values()].some((e) => containsTile(e, q.tx, q.ty));
    if (solid) return fail('trackCornerTooTight', loop[i]);
  }
  return { ok: true };
}

// The loop is closed when the track ends on the entry, coming in from the side or from behind, never from the
// first quay tile (that would be entering the wrong way round).
export function isClosed(train) {
  const own = train.tiles ?? [];
  if (!own.length) return false;
  const st = stationLayout(train.station);
  if (!same(own[own.length - 1], st.entry)) return false;
  return own.length < 2 || adjacent(own[own.length - 2], st.entry) && !same(own[own.length - 2], st.quay[0]);
}

// ---------------------------------------------------------------- the curve

// buildCurve(train) -> { length (m), segments, at(s) } for a CLOSED loop; null for an open one (isClosed false).
// at(s) -> { x, y, dir, curvature }: x, y in tiles; dir in radians in the grid plane (0 = +x, pi/2 = +y);
// curvature in 1/m, signed: positive when the heading turns toward a growing dir angle (from +x toward +y), +-1/2.5
// on an arc, exactly 0 on a straight. s is in metres, taken modulo length, and s = 0 is the ENTRY EDGE of the first
// quay tile (STATION.stopS is measured from there); when the entry is itself a bend, that point is 1.25 m back
// along the arc.
export function buildCurve(train) {
  if (!isClosed(train)) return null;
  const st = stationLayout(train.station);
  const loop = [...st.quay, ...train.tiles];
  const n = loop.length;
  const P = (i) => loop[((i % n) + n) % n];
  const bend = loop.map((_, i) => bendAt(P(i - 1), P(i), P(i + 1)));
  const dirOf = (a, b) => Math.atan2(b.ty - a.ty, b.tx - a.tx);
  const segs = [];
  const tileS = new Array(n); // s (base, from the start of the first segment) of each tile's centre
  let acc = 0;
  const addStraight = (x, y, dir, tiles) => {
    if (tiles <= 1e-12) return;
    segs.push({ type: 'line', s0: acc, len: tiles * TILE_M, x, y, dir });
    acc += tiles * TILE_M;
  };
  for (let i = 0; i < n; i++) {
    const c = P(i);
    if (bend[i]) {
      const d0 = dirOf(P(i - 1), c), d1 = dirOf(c, P(i + 1));
      const cross = Math.sin(d1 - d0); // +1 / -1
      const sign = cross > 0 ? 1 : -1;
      const ctr = bend[i].inner;
      segs.push({ type: 'arc', s0: acc, len: (Math.PI / 2) * TILE_M, cx: ctr.tx, cy: ctr.ty, dir: d0, sign });
      tileS[i] = acc + (Math.PI / 4) * TILE_M;
      acc += (Math.PI / 2) * TILE_M;
    } else {
      const d = dirOf(P(i - 1), c);
      const dOut = dirOf(c, P(i + 1));
      if (Math.abs(Math.sin(dOut - d)) > 1e-9 || Math.cos(dOut - d) < 0) throw new Error('train-track: inconsistent loop');
      const half = (b) => (b ? 0 : 0.5);
      const a = half(bend[(i - 1 + n) % n]);
      addStraight(c.tx - Math.cos(d) * a, c.ty - Math.sin(d) * a, d, a);
      tileS[i] = acc;
      addStraight(c.tx, c.ty, d, half(bend[(i + 1) % n]));
    }
  }
  const total = acc;
  // s = 0 is half a tile before the first quay tile's centre
  const shift = bend[n - 1] ? -TILE_M / 2 : 0;
  const base = (sb) => {
    let s = sb % total;
    if (s < 0) s += total;
    // binary search on the cumulative start of each segment
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].s0 <= s) lo = mid; else hi = mid - 1;
    }
    const g = segs[lo];
    const u = (s - g.s0) / TILE_M; // tiles along the segment
    if (g.type === 'line') return { x: g.x + Math.cos(g.dir) * u, y: g.y + Math.sin(g.dir) * u, dir: g.dir, curvature: 0 };
    const theta = g.dir + g.sign * u; // radius = 1 tile, so the angle turned is u
    return {
      x: g.cx + g.sign * Math.sin(theta), y: g.cy - g.sign * Math.cos(theta),
      dir: theta, curvature: g.sign / TILE_M,
    };
  };
  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const curve = {
    length: total,
    segments: segs,
    at(s) {
      const p = base(s + shift);
      return { x: p.x, y: p.y, dir: norm(p.dir), curvature: p.curvature };
    },
    // the shifted s of each tile centre, for sOfTile
    _tileS: tileS.map((sb) => (((sb - shift) % total) + total) % total),
    _loop: loop,
  };
  return curve;
}

// The tile under the curve at s.
export function tileAtS(curve, s) {
  const p = curve.at(s);
  // (nudged along the heading so that an edge between two tiles belongs to the one ahead)
  return { tx: Math.round(p.x + Math.cos(p.dir) * 1e-9), ty: Math.round(p.y + Math.sin(p.dir) * 1e-9) };
}

// The s of the centre of a tile of the loop (the middle of the arc, for a bend), or -1 if it is not on the loop.
export function sOfTile(curve, tile) {
  const i = curve._loop.findIndex((c) => same(c, tile));
  return i < 0 ? -1 : curve._tileS[i];
}
