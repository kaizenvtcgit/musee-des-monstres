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
// the 2x2 square), so the curve is 5 m shorter + pi/2 x 2.5 m per bend. A tight bend (its tile `tight`: laid where
// that 4th tile is taken, an enclosure for instance) is a quarter circle of half a tile inside its own tile, from the
// middle of one side to the middle of the next, centred on the corner it turns round: the rame slows down a lot there.
import { STATION } from './train-model.js';
import { turnOffset, unturnOffset } from './facing.js';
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
  // where the waiting visitors stand: the first right in front of the boarding opening, the others back along the
  // queue's lanes to the foot of the entry ramp
  const S = STATION_WAYS;
  const lane = [S.waitHead, S.approach, S.turn, S.queueHead, S.queueEnd, S.entrance, S.rampIn];
  const queue = sampleWay(lane, QUEUE_GAP_M).map((w) => { const p = stationPoint({ x0, y0, rot }, w); return { x: p.x, y: p.y }; });
  return { tiles, quay, exit: at(W, 0), entry: at(-1, 0), access: at(1, -D), queue };
}

// The visitors' way points of the station model (Visiteur_* of models/train/gare_du_petit_train_refonte.glb), in its
// metres [x, z, h]: x along the quay (the locomotive toward -x), z from the track (-) toward the visitors (+), h their
// height (its platform 0.262 m up, the feet of its ramps on the ground). Its quay railing (z = -2.26) has openings:
// the rame stops with its first wagon's door in front of 'board' (Embarquement2) and its second's in front of
// 'alight' (Debarquement); the opening in front of the locomotive (Embarquement1) is not used. The passengers get on
// through 'board' and walk along the quay (quayLane: between the railing and the rame) to their wagon; they get off
// to the right along the quay, through 'alight', the exit corridor and down the exit ramp.
export const STATION_WAYS = {
  rampIn: [-2.6, 3.55, 0], entrance: [-2.6, 2.24, 0.262], queueEnd: [-2.57, 0.76, 0.262], queueHead: [1.72, 0.74, 0.262],
  turn: [1.82, -0.77, 0.262], approach: [0.7, -0.84, 0.262], waitHead: [0.7, -1.85, 0.262],
  board: [0.7, -2.26, 0.262], quayLane: -2.42,
  alight: [3.61, -2.26, 0.262], corridor: [3.74, -0.6, 0.262], exit: [3.83, 2.24, 0.262], rampOut: [3.83, 3.55, 0],
};
// The model's origin, from the middle of the track toward the visitors (m): its quay edge ('Bordure sur voie', at
// z = -2.465) STATION_TRACK_GAP = 1.15 m from it (src/render3d/train3d.js, buildStation).
export const STATION_ORIGIN_M = 1.15 + 2.465;
const QUEUE_GAP_M = 0.6;

// A point of the model (`w` = [x, z, h], metres) on the grid: { x, y (tiles), h (m) }.
export function stationPoint({ x0, y0, rot = 0 }, [mx, mz, h = 0]) {
  const o = turnOffset((STATION.w - 1) / 2 - mx / TILE_M, -(STATION_ORIGIN_M + mz) / TILE_M, rot);
  return { x: x0 + o.dx, y: y0 + o.dy, h };
}

// How high one stands at (x, y) on the station: up its platform, or on its ramps (0 elsewhere).
export function stationHeightAt({ x0, y0, rot = 0 }, x, y) {
  const o = unturnOffset(x - x0, y - y0, rot);
  const mx = ((STATION.w - 1) / 2 - o.dx) * TILE_M, mz = -o.dy * TILE_M - STATION_ORIGIN_M;
  const W = STATION_WAYS, top = W.entrance[2];
  if (mx < -4.7 || mx > 4.7 || mz < -2.5 || mz > W.rampIn[1]) return 0;
  if (mz <= W.entrance[1]) return top;
  return (top * (W.rampIn[1] - mz)) / (W.rampIn[1] - W.entrance[1]);
}

// Points every `gap` m along the polyline `way` (model points), from its first one, as long as it lasts.
function sampleWay(way, gap) {
  const out = [];
  let d = 0;
  for (let i = 0; i < way.length - 1; i++) {
    const [ax, az, ah] = way[i], [bx, bz, bh] = way[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    for (; d <= len + 1e-9; d += gap) {
      const u = len ? d / len : 0;
      out.push([ax + (bx - ax) * u, az + (bz - az) * u, ah + (bh - ah) * u]);
    }
    d -= len;
  }
  return out;
}

// Where a point of the map ({ x, y }, tiles) is in the station model: [x, z] (metres).
function modelOf({ x0, y0, rot = 0 }, { x, y }) {
  const o = unturnOffset(x - x0, y - y0, rot);
  return [((STATION.w - 1) / 2 - o.dx) * TILE_M, -o.dy * TILE_M - STATION_ORIGIN_M];
}

// The ways of a passenger on the station ({ x, y, h } points), to or from its wagon's door `door` ({ x, y }, tiles):
// boarding from the head of the queue through the boarding opening, then along the quay to its door; alighting
// along the quay to the right, through the alighting opening, the exit corridor and down its ramp to the access tile.
export function boardingWay(station, door) {
  const W = STATION_WAYS, pt = (w) => stationPoint(station, w), h = W.board[2];
  const [dx] = modelOf(station, door);
  return [pt(W.waitHead), pt(W.board), pt([W.board[0], W.quayLane, h]), pt([dx, W.quayLane, h]), { x: door.x, y: door.y, h }];
}
export function alightingWay(station, door) {
  const W = STATION_WAYS, pt = (w) => stationPoint(station, w), h = W.alight[2];
  const a = stationLayout(station).access;
  const [dx] = modelOf(station, door);
  return [{ x: door.x, y: door.y, h }, pt([dx, W.quayLane, h]), pt([W.alight[0], W.quayLane, h]), pt(W.alight),
    pt(W.corridor), pt(W.exit), pt(W.rampOut), { x: a.tx, y: a.ty, h: 0 }];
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
export function checkTrace(grid, builder, train, trace, { laid = false } = {}) {
  const fail = (reason, bad) => ({ ok: false, reason, bad: cell(bad) });
  const st = stationLayout(train.station);
  const own = train.tiles ?? [];
  const isStation = (c) => st.tiles.some((s) => same(s, c));
  const last = own.length ? own[own.length - 1] : null;
  // (a bend laid wide, its 4th tile taken since: the rame would go through it. `laid`: the whole trace is the laid
  // track, its bends all settled; else only those already settled (settleBends), the new ones will be tight)
  const settledWide = (c) => (laid ? !c.tight : c.tight === false);
  // trace[0] = the end already laid is ignored; with nothing laid the exit itself is the first new tile (checked)
  let add = trace;
  if (last && add.length && same(add[0], last)) add = add.slice(1);
  const free = (c) => {
    const t = grid.getTile(c.tx, c.ty);
    // (over a tunnel's tube, out of a basin: the tube goes under the track)
    if (!t || isStation(c) || t.bridge || t.platform || t.stair || t.ramp) return false;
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
    if (settledWide(loop[i]) && cornerTaken(grid, builder, train.station, b.inner)) return fail('trackCornerTooTight', loop[i]);
  }
  return { ok: true };
}

// Whether the 4th tile of a bend (its inner corner) is taken: a wide bend cuts across it. Only grass, a path or the
// track there, with nothing on it, leave it free: not an enclosure, a building, a zipline, a labyrinth, a feeding
// platform, a bridge's stairs or a tunnel's ramp...
// The corners of the enclosures the rame turns tightly round (a tight bend whose 4th tile is an enclosure's): its
// wall, centred on the tiles' edges, would stand in the way of the wagons (2 m wide: the middle of each one cuts the
// bend up to that corner). Their wall is set back across the corner, TRACK_CORNER_CUT_M from it along each side
// (src/render3d/park-scene.js, buildWalls), and their monsters keep out of that corner (src/render/wander.js).
// -> [{ cx, cy: the corner (tiles: half-integers), tx, ty: the enclosure's tile there, id: the enclosure }].
export const TRACK_CORNER_CUT_M = 1;
export function trackCutCorners(builder) {
  const out = [];
  for (const train of builder.trains?.values() ?? []) {
    const loop = [...stationLayout(train.station).quay, ...train.tiles];
    const n = loop.length, q0 = n - train.tiles.length, closed = isClosed(train);
    for (let j = q0; j < n; j++) {
      const c = loop[j], next = j < n - 1 ? loop[j + 1] : closed ? loop[0] : null;
      if (!c.tight || !next) continue;
      const prev = loop[j - 1], b = bendAt(prev, c, next);
      if (!b) continue;
      const e = [...builder.enclosures.values()].find((en) => containsTile(en, b.inner.tx, b.inner.ty));
      if (e) out.push({ cx: (prev.tx + next.tx) / 2, cy: (prev.ty + next.ty) / 2, tx: b.inner.tx, ty: b.inner.ty, id: e.id });
    }
  }
  return out;
}

export function cornerTaken(grid, builder, station, q) {
  const t = grid.getTile(q.tx, q.ty);
  return stationLayout(station).tiles.some((s) => same(s, q)) || !t || t.occupant !== null || !['grass', 'path'].includes(t.ground)
    || !!(t.bridge || t.tunnel || t.platform || t.stair || t.ramp)
    || [...builder.enclosures.values()].some((e) => containsTile(e, q.tx, q.ty));
}

// Settles the bends of the track from its tile `from` on (whose way on is known): wide, or tight where their 4th tile
// is taken (cornerTaken). A tile that is no bend has no `tight`. Called when the track is laid (src/sim/build.js).
export function settleBends(grid, builder, train, from = 0) {
  const loop = [...stationLayout(train.station).quay, ...train.tiles];
  const n = loop.length, q = n - train.tiles.length, closed = isClosed(train);
  for (let j = q + Math.max(0, from); j < n; j++) {
    const c = loop[j], next = j < n - 1 ? loop[j + 1] : closed ? loop[0] : null;
    if (!next) continue;
    const b = bendAt(loop[j - 1], c, next);
    if (b) c.tight = cornerTaken(grid, builder, train.station, b.inner);
    else delete c.tight;
  }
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
  const bend = loop.map((c, i) => {
    const b = bendAt(P(i - 1), P(i), P(i + 1));
    return b && { ...b, tight: !!c.tight };
  });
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
      // wide: radius 1 tile round the 4th tile's centre; tight: half a tile round the corner of its own tile
      const r = bend[i].tight ? 0.5 : 1;
      const p = P(i - 1), q = P(i + 1);
      const ctr = bend[i].tight ? { tx: (p.tx + q.tx) / 2, ty: (p.ty + q.ty) / 2 } : bend[i].inner;
      const len = (Math.PI / 2) * r * TILE_M;
      segs.push({ type: 'arc', s0: acc, len, cx: ctr.tx, cy: ctr.ty, dir: d0, sign, r });
      tileS[i] = acc + len / 2;
      acc += len;
    } else {
      const d = dirOf(P(i - 1), c);
      const dOut = dirOf(c, P(i + 1));
      if (Math.abs(Math.sin(dOut - d)) > 1e-9 || Math.cos(dOut - d) < 0) throw new Error('train-track: inconsistent loop');
      const half = (b) => (b && !b.tight ? 0 : 0.5);
      const a = half(bend[(i - 1 + n) % n]);
      addStraight(c.tx - Math.cos(d) * a, c.ty - Math.sin(d) * a, d, a);
      tileS[i] = acc;
      addStraight(c.tx, c.ty, d, half(bend[(i + 1) % n]));
    }
  }
  const total = acc;
  // s = 0 is half a tile before the first quay tile's centre
  const shift = bend[n - 1] && !bend[n - 1].tight ? -TILE_M / 2 : 0;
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
    const theta = g.dir + (g.sign * u) / g.r; // radius g.r tiles
    return {
      x: g.cx + g.sign * g.r * Math.sin(theta), y: g.cy - g.sign * g.r * Math.cos(theta),
      dir: theta, curvature: g.sign / (g.r * TILE_M),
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
