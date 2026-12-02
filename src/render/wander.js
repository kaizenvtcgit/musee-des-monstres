// Visual stroll of monsters inside their enclosure: walk to a free spot, rest, repeat,
// without ever walking through another monster. Positions are in tile units.
// Each monster is a circle of radius r; two monsters keep their centres at least r1 + r2 apart.

export const WANDER_SPEED = 0.7; // tiles per second, matches the walk animation
const PAUSE = [2, 5]; // seconds of rest after reaching a spot
const BLOCKED_WAIT = [0.4, 1.0]; // seconds of hesitation when someone is in the way

// opts.speed (tiles / s) and opts.pause ([min, max] seconds of rest) for slower or calmer monsters.
export function createWanderer(pos, r, opts = {}) {
  return { x: pos.x, y: pos.y, r, goal: null, rest: 0, moving: false, speed: opts.speed ?? WANDER_SPEED, pause: opts.pause ?? PAUSE };
}

// How much room is left around p (negative = overlapping someone).
function clearance(p, r, others) {
  let c = Infinity;
  for (const o of others) c = Math.min(c, Math.hypot(p.x - o.x, p.y - o.y) - (r + o.r));
  return c;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The walls of an enclosure stand on the edges of its tiles (a tile covers its centre +-0.5); their inner side
// (half the wall, and the posts) is this far inside (tiles).
export const WALL_INSET = 0.12;

// Where the centre of a monster may stand in an enclosure made of `rects` ({ x0, y0, x1, y1 } in tiles) so that
// nothing of it passes through the walls, whichever way it turns: `reach`, how far it reaches around its centre
// (tiles). A box { minX, maxX, minY, maxY } (shrunk to its middle line when the enclosure is too narrow for it),
// and for an enclosure that is not one rectangle an `inside(x, y)` test: all around the monster is in the enclosure.
// `cuts`: the corners of the enclosure cut across for the Petit Train (src/sim/train-track.js, trackCutCorners): the
// monster keeps behind their wall.
const CORNER_CUT_T = 1 / 2.5; // TRACK_CORNER_CUT_M in tiles
export function enclosureBounds(rects, reach, cuts = []) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x0); y0 = Math.min(y0, r.y0);
    x1 = Math.max(x1, r.x1); y1 = Math.max(y1, r.y1);
  }
  const m = reach + WALL_INSET - 0.5;
  const b = { minX: x0 + m, maxX: x1 - m, minY: y0 + m, maxY: y1 - m };
  if (b.minX > b.maxX) b.minX = b.maxX = (x0 + x1) / 2;
  if (b.minY > b.maxY) b.minY = b.maxY = (y0 + y1) / 2;
  if (rects.length > 1) {
    const w = 0.5 - WALL_INSET;
    const inRects = (x, y) => rects.some((r) => x >= r.x0 - w && x <= r.x1 + w && y >= r.y0 - w && y <= r.y1 + w);
    b.inside = (x, y) => {
      if (!inRects(x, y)) return false;
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        if (!inRects(x + Math.cos(a) * reach, y + Math.sin(a) * reach)) return false;
      }
      return true;
    };
  }
  if (cuts.length) {
    const inRects = b.inside;
    // (the cut wall's line, CORNER_CUT_T from the corner along each side: CORNER_CUT_T / sqrt 2 from it)
    const keep = CORNER_CUT_T / Math.SQRT2 + WALL_INSET + reach;
    const outOfCut = (x, y) => cuts.every((c) => {
      if (Math.abs(x - c.tx) > 0.5 + reach || Math.abs(y - c.ty) > 0.5 + reach) return true;
      const nx = (c.tx - c.cx) * Math.SQRT2, ny = (c.ty - c.cy) * Math.SQRT2; // toward the enclosure's tile
      return (x - c.cx) * nx + (y - c.cy) * ny >= keep;
    });
    b.inside = (x, y) => (!inRects || inRects(x, y)) && outOfCut(x, y);
  }
  return b;
}

// Is (x, y) where a monster may stand in `bounds` (see enclosureBounds)?
export function inBounds(bounds, x, y) {
  const e = 1e-6;
  if (x < bounds.minX - e || x > bounds.maxX + e || y < bounds.minY - e || y > bounds.maxY + e) return false;
  return !bounds.inside || bounds.inside(x, y);
}

// For a bounds with an `inside(x, y)` test (enclosure that is not a rectangle): the straight walk from
// `from` to p stays inside.
function reachable(bounds, from, p) {
  if (!bounds.inside) return true;
  if (!bounds.inside(p.x, p.y)) return false;
  if (!from) return true;
  const n = Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) * 4);
  for (let i = 1; i < n; i++) if (!bounds.inside(from.x + ((p.x - from.x) * i) / n, from.y + ((p.y - from.y) * i) / n)) return false;
  return true;
}

// A random point in bounds where a monster of radius r touches no one (best effort if crowded);
// `from`: where the monster stands, for enclosures that are not rectangles.
export function findFreeSpot(bounds, others, r, rng, from = null) {
  let best = null, bestC = -Infinity;
  for (let i = 0; i < 60; i++) {
    const p = {
      x: bounds.minX + rng() * (bounds.maxX - bounds.minX),
      y: bounds.minY + rng() * (bounds.maxY - bounds.minY),
    };
    if (!reachable(bounds, from, p)) continue;
    const c = clearance(p, r, others);
    if (c >= 0) return p;
    if (c > bestC) { best = p; bestC = c; }
  }
  return best ?? (from ? { x: from.x, y: from.y } : { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 });
}

// A curious monster (the kraken over the tunnel of its basin, src/render/GameScene.js) given a `lure` (a point,
// tile units, or null) goes there LURE_CHANCE of the times it sets off again, brought inside its bounds.
export const LURE_CHANCE = 1 / 3;
function lureSpot(w, bounds, rng) {
  if (!w.lure || rng() >= LURE_CHANCE) return null;
  const p = { x: clamp(w.lure.x, bounds.minX, bounds.maxX), y: clamp(w.lure.y, bounds.minY, bounds.maxY) };
  return inBounds(bounds, p.x, p.y) ? p : null;
}

const restTime = (w, rng) => { const p = w.pause ?? PAUSE; return p[0] + rng() * (p[1] - p[0]); };

export function stepWander(w, others, bounds, dt, rng) {
  w.moving = false;
  const step = (w.speed ?? WANDER_SPEED) * dt;

  // started on top of someone (just placed, or the enclosure shrank): back away first
  if (clearance(w, w.r, others) < 0) {
    let near = null, nd = Infinity;
    for (const o of others) {
      const d = Math.hypot(w.x - o.x, w.y - o.y);
      if (d < nd) { nd = d; near = o; }
    }
    let ux = w.x - near.x, uy = w.y - near.y;
    const len = Math.hypot(ux, uy) || 1;
    if (Math.hypot(ux, uy) === 0) { ux = rng() - 0.5; uy = rng() - 0.5; }
    w.x = clamp(w.x + (ux / len) * step, bounds.minX, bounds.maxX);
    w.y = clamp(w.y + (uy / len) * step, bounds.minY, bounds.maxY);
    w.goal = null;
    w.moving = true;
    return;
  }

  if (w.rest > 0) {
    w.rest -= dt;
    if (w.rest <= 0) w.goal = lureSpot(w, bounds, rng) ?? findFreeSpot(bounds, others, w.r, rng, w);
    return;
  }
  if (!w.goal) {
    w.rest = restTime(w, rng);
    return;
  }

  const dx = w.goal.x - w.x, dy = w.goal.y - w.y;
  const d = Math.hypot(dx, dy);
  const move = Math.min(step, d);
  const next = d === 0 ? { x: w.x, y: w.y } : { x: w.x + (dx / d) * move, y: w.y + (dy / d) * move };
  if (clearance(next, w.r, others) < 0) {
    // someone is in the way: stop, hesitate, then choose another spot
    w.goal = null;
    w.rest = BLOCKED_WAIT[0] + rng() * (BLOCKED_WAIT[1] - BLOCKED_WAIT[0]);
    return;
  }
  w.x = next.x;
  w.y = next.y;
  w.moving = move > 0;
  if (d <= step) {
    w.goal = null;
    w.rest = restTime(w, rng);
  }
}
