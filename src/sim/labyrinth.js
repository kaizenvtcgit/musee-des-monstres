// The minotaur's labyrinth (src/config/labyrinth.js): an activity on 8 x 7 tiles of grass. Visitors come in by its
// entrance (the path at its foot), find their way through the maze (not always the shortest one: now and then a
// dead end, and back), and come out on its side, happier. The minotaur's corridor along its back, behind the iron
// grilles, waits for the minotaur (later: its gate opens on the path behind the labyrinth's north-east corner).
//
// Its entrance and its exit always open on a path: where there is none yet, a bit of path is laid with it.
//
// Its own frame (src/sim/facing.js): it faces +y at rot 0 (the visitors' entrance on that side, the model's +z);
// the anchor (tx, ty) is the local tile (0, 0). Tiles: dx -4..3, dy -3..3. The entrance's foot (-4, 4), the exit's
// foot (4, -2), the minotaur's gate (3, -4).
import { BALANCE } from '../config/balance.js';
import { MAZE_POINTS, MAZE_CENTRE, MAZE_SCALE, cellX, cellZ, mazeGraph } from '../config/labyrinth.js';
import { turnOffset, turns } from './facing.js';

const T = 2.5; // m per tile
const DXS = [-4, -3, -2, -1, 0, 1, 2, 3];
const DYS = [-3, -2, -1, 0, 1, 2, 3];
const FOOT_IN = { dx: -4, dy: 4 };
const FOOT_OUT = { dx: 4, dy: -2 };
const MINOTAUR_GATE = { dx: 3, dy: -4 };

// A point of the model (m) in the labyrinth's own tiles (fractional).
export const modelToLocal = (x, z) => ({ dx: -0.5 + ((x - MAZE_CENTRE.x) * MAZE_SCALE) / T, dy: ((z - MAZE_CENTRE.z) * MAZE_SCALE) / T });

// The labyrinth anchored on (tx, ty), turned by rot quarter turns, in world tiles.
export function labyrinthLayout(tx, ty, rot) {
  const q = turns(rot ?? 0);
  const at = (dx, dy) => {
    const o = turnOffset(dx, dy, q);
    return { tx: tx + o.dx, ty: ty + o.dy };
  };
  const tiles = DYS.flatMap((dy) => DXS.map((dx) => at(dx, dy)));
  const xs = tiles.map((t) => t.tx), ys = tiles.map((t) => t.ty);
  return {
    tiles,
    footIn: at(FOOT_IN.dx, FOOT_IN.dy),
    footOut: at(FOOT_OUT.dx, FOOT_OUT.dy),
    minotaurGate: at(MINOTAUR_GATE.dx, MINOTAUR_GATE.dy),
    rect: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    // a point of the model (m) -> world tiles (fractional)
    point(x, z) {
      const l = modelToLocal(x, z);
      const o = turnOffset(l.dx, l.dy, q);
      return { x: tx + o.dx, y: ty + o.dy };
    },
  };
}

// The anchor of a placed labyrinth (from its rect and rot).
export function labyrinthAnchor(b) {
  const r = labyrinthLayout(0, 0, b.rot).rect;
  return { tx: b.x0 - r.x0, ty: b.y0 - r.y0 };
}

export function labyrinthOf(b) {
  const a = labyrinthAnchor(b);
  return labyrinthLayout(a.tx, a.ty, b.rot);
}

// Whether a labyrinth fits there: its 56 tiles free grass; at the foot of its entrance and of its exit, a plain path
// or free grass, where a bit of path will be laid with it (`stubs`, paid with it: `cost`).
export function checkLabyrinth(builder, tx, ty, rot) {
  const { grid } = builder;
  const layout = labyrinthLayout(tx, ty, rot);
  const no = (reason, bad) => ({ ok: false, reason, bad });
  let bad = layout.tiles.filter((t) => !grid.inBounds(t.tx, t.ty));
  if (bad.length) return no('outOfBounds', bad);
  bad = layout.tiles.filter((t) => !grid.isFree(t.tx, t.ty) || builder.isBlocked(t.tx, t.ty));
  if (bad.length) return no('occupied', bad);
  const plain = (f) => {
    const t = grid.getTile(f.tx, f.ty);
    return grid.isPath(f.tx, f.ty) && t.occupant === null && !t.stair && !t.ramp && !t.axis && !t.platform;
  };
  const feet = [layout.footIn, layout.footOut];
  bad = feet.filter((f) => !plain(f) && !(grid.isFree(f.tx, f.ty) && !builder.isBlocked(f.tx, f.ty)));
  if (bad.length) return no('labyrinthNoPath', bad);
  const stubs = feet.filter((f) => !plain(f));
  return { ok: true, layout, stubs, cost: BALANCE.labyrinthCost + stubs.length * BALANCE.pathCost };
}

// The way to place a labyrinth clicked on (tx, ty) without a turn chosen: the first that fits, else 0.
export function autoLabyrinthRot(builder, tx, ty) {
  for (let rot = 0; rot < 4; rot++) if (checkLabyrinth(builder, tx, ty, rot).ok) return rot;
  return 0;
}

// The cells a visitor goes through, from the entrance's cell to the exit's: the shortest way, and at each crossing,
// now and then (`BALANCE.labyrinthDetour`), a wrong turn down a side way (up to 4 cells) and back.
export function mazeWalk(rng) {
  const g = mazeGraph();
  const key = (c) => `${c[0]},${c[1]}`;
  const start = MAZE_POINTS.visitorsIn.cell, end = MAZE_POINTS.visitorsOut.cell;
  const prev = new Map([[key(start), null]]);
  const queue = [start];
  while (queue.length) {
    const c = queue.shift();
    for (const n of g.get(key(c)) ?? []) {
      if (prev.has(key(n))) continue;
      prev.set(key(n), c);
      queue.push(n);
    }
  }
  const best = [];
  for (let c = end; c; c = prev.get(key(c))) best.unshift(c);
  const onBest = new Set(best.map(key));
  const cells = [];
  for (const c of best) {
    cells.push(c);
    for (const n of g.get(key(c)) ?? []) {
      if (onBest.has(key(n)) || rng() >= BALANCE.labyrinthDetour) continue;
      // down the side way, never twice through a cell, then back the same way
      const branch = [];
      const seen = new Set([key(c)]);
      let at = n;
      while (at && branch.length < 4) {
        branch.push(at);
        seen.add(key(at));
        const next = (g.get(key(at)) ?? []).filter((m) => !seen.has(key(m)) && !onBest.has(key(m)));
        at = next.length ? next[Math.floor(rng() * next.length)] : null;
      }
      cells.push(...branch, ...branch.slice(0, -1).reverse(), c);
    }
  }
  return cells;
}

// A visitor's way through the labyrinth `b`, in world tiles: from the path at its entrance to the path at its exit,
// by the middle of each cell, a little aside (its own way of walking: `side`, -1 .. 1).
export function mazeRoute(b, rng) {
  const lay = labyrinthOf(b);
  const side = (rng() * 2 - 1) * 0.35; // m
  const lean = (rng() * 2 - 1) * 0.35;
  const pts = [{ x: lay.footIn.tx, y: lay.footIn.ty }];
  pts.push(lay.point(MAZE_POINTS.visitorsIn.x + side, MAZE_POINTS.visitorsIn.z));
  for (const [i, j] of mazeWalk(rng)) pts.push(lay.point(cellX(i) + side, cellZ(j) + lean));
  pts.push(lay.point(MAZE_POINTS.visitorsOut.x, MAZE_POINTS.visitorsOut.z + lean));
  pts.push({ x: lay.footOut.tx, y: lay.footOut.ty });
  return pts;
}

// Visitors in it now.
export const inLabyrinth = (visitors, b) => visitors.filter((v) => v.state === 'maze' && v.target?.id === b.id);
