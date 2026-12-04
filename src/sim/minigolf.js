// The mini-golf of the monsters (src/config/minigolf.js): an activity on 9 x 7 tiles of grass, its welcome chalet at
// its front. A visitor who wants to play walks to the path in front of its service window, waits its turn there
// (a short queue on the path), is served by the cashier (greeting, till, ball and scorecard, putter) and pays; then
// plays the 12 holes one after the other (a pause on each tee to line up its shot, one at each cup), comes back
// round the pond to the chalet, gives its club back, and leaves by the path in front of the chalet's east side,
// happier.
//
// Its entrance and its exit always open on a path: where there is none yet, a bit of path is laid with it.
//
// Its own frame (src/sim/facing.js): it faces +y at rot 0 (the chalet's window on that side, the model's +z); the
// anchor (tx, ty) is the local tile (0, 0). Tiles: dx -4..4, dy -3..3. The entrance's foot (-1, 4), in front of the
// window; the exit's foot (0, 4).
import { BALANCE } from '../config/balance.js';
import {
  GOLF_CENTRE, GOLF_SCALE, GOLF_POINTS, HOLES, HOLE_BALL_WAYS, HOLE_12_WAY, HOLE_12_CUP_AT, TO_FIRST_TEE, TO_EXIT, SERVICE_SEC, GIVE_BACK_SEC,
} from '../config/minigolf.js';
import { turnOffset, turns } from './facing.js';
import { walkStraight } from './parking.js';

const T = 2.5; // m per tile
const DXS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
const DYS = [-3, -2, -1, 0, 1, 2, 3];
const FOOT_IN = { dx: -1, dy: 4 };
const FOOT_OUT = { dx: 0, dy: 4 };
// (the visitors' walking speed, src/sim/visitors.js WALK_SPEED: not imported, the two modules import each other)
const WALK_TILES_PER_SEC = 0.6;
// the ball: struck this far into its golfer's pause on the tee, in the cup by then; this far down in its cup (m)
const BALL_STRIKE = 0.45, BALL_IN = 0.95, BALL_SUNK = 0.03;
const QUEUE_STEP = 0.75; // m between two visitors waiting at the window, one behind the other on the path

// A point of the model (m) in the mini-golf's own tiles (fractional).
export const golfToLocal = (x, z) => ({ dx: ((x - GOLF_CENTRE.x) * GOLF_SCALE) / T, dy: ((z - GOLF_CENTRE.z) * GOLF_SCALE) / T });

// The mini-golf anchored on (tx, ty), turned by rot quarter turns, in world tiles.
export function minigolfLayout(tx, ty, rot) {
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
    rect: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    // a point of the model (m) -> world tiles (fractional)
    point(x, z) {
      const l = golfToLocal(x, z);
      const o = turnOffset(l.dx, l.dy, q);
      return { x: tx + o.dx, y: ty + o.dy };
    },
  };
}

// The anchor of a placed mini-golf (from its rect and rot).
export function minigolfAnchor(b) {
  const r = minigolfLayout(0, 0, b.rot).rect;
  return { tx: b.x0 - r.x0, ty: b.y0 - r.y0 };
}

export function minigolfOf(b) {
  const a = minigolfAnchor(b);
  return minigolfLayout(a.tx, a.ty, b.rot);
}

// Whether a mini-golf fits there: its 63 tiles free grass; at the foot of its entrance and of its exit, a plain
// path or free grass, where a bit of path will be laid with it (`stubs`, paid with it: `cost`).
export function checkMinigolf(builder, tx, ty, rot) {
  const { grid } = builder;
  const layout = minigolfLayout(tx, ty, rot);
  const no = (reason, bad) => ({ ok: false, reason, bad });
  let bad = layout.tiles.filter((t) => !grid.inBounds(t.tx, t.ty));
  if (bad.length) return no('outOfBounds', bad);
  bad = layout.tiles.filter((t) => !grid.isFree(t.tx, t.ty) || builder.isBlocked(t.tx, t.ty));
  if (bad.length) return no('occupied', bad);
  const plain = (f) => {
    const t = grid.getTile(f.tx, f.ty);
    return grid.isPath(f.tx, f.ty) && t.occupant === null && !t.stair && !t.ramp && !t.axis && !t.platform && !t.track;
  };
  const feet = [layout.footIn, layout.footOut];
  bad = feet.filter((f) => !grid.inBounds(f.tx, f.ty) || (!plain(f) && !(grid.isFree(f.tx, f.ty) && !builder.isBlocked(f.tx, f.ty))));
  if (bad.length) return no('minigolfNoPath', bad);
  const stubs = feet.filter((f) => !plain(f));
  return { ok: true, layout, stubs, cost: BALANCE.minigolfCost + stubs.length * BALANCE.pathCost };
}

// The way to place a mini-golf clicked on (tx, ty) without a turn chosen: the first that fits, else 0.
export function autoMinigolfRot(builder, tx, ty) {
  for (let rot = 0; rot < 4; rot++) if (checkMinigolf(builder, tx, ty, rot).ok) return rot;
  return 0;
}

// Where the k-th visitor of the queue waits (0: at the window, served), in world tiles, and how high (m).
export function queueSpot(b, k) {
  const w = GOLF_POINTS.window;
  return { ...minigolfOf(b).point(w.x, w.z + k * QUEUE_STEP), h: k ? 0 : w.y * GOLF_SCALE };
}

// A visitor's round, in world tiles, from the window: { x, y, h (m above the ground), wait? (s), face? (the way it
// looks while waiting: map radians, atan2(dx, dy)), act? ('putt' | 'cup' | 'giveBack') }. Each one walks a little
// aside of the others (`side`), but gives its club back at the window's side and leaves by the path.
export function golfRoute(b, rng) {
  const lay = minigolfOf(b);
  const side = (rng() * 2 - 1) * 0.15, lean = (rng() * 2 - 1) * 0.15; // m
  const pt = (p, extra = {}, aside = true) => ({ ...lay.point(p.x + (aside ? side : 0), p.z + (aside ? lean : 0)), h: p.y * GOLF_SCALE, ...extra });
  const facing = (from, to) => {
    const a = lay.point(from.x, from.z), c = lay.point(to.x, to.z);
    return Math.atan2(c.x - a.x, c.y - a.y);
  };
  const pts = TO_FIRST_TEE.map((p) => pt(p));
  HOLES.forEach((hole, i) => {
    // (it plays its ball toward the first bend of the lane, not straight at the cup)
    pts.push(pt(hole.tee, { wait: BALANCE.minigolfPuttSec, face: facing(hole.tee, HOLE_BALL_WAYS[i][1]), act: 'putt', hole: i }));
    if (i < HOLES.length - 1) pts.push(pt(hole.cup, { wait: BALANCE.minigolfCupSec, act: 'cup', hole: i }));
  });
  // the last hole: round its pond, by its footbridge and its island, the cup on the way
  HOLE_12_WAY.slice(1).forEach((p, i) => {
    pts.push(i + 1 === HOLE_12_CUP_AT ? pt(p, { wait: BALANCE.minigolfCupSec, act: 'cup', hole: HOLES.length - 1 }) : pt(p));
  });
  const g = GOLF_POINTS.giveBack;
  pts.push(pt(g, { wait: GIVE_BACK_SEC, face: facing(g, GOLF_POINTS.cashier), act: 'giveBack' }, false));
  for (const p of TO_EXIT) pts.push(pt(p));
  pts.push({ x: lay.footOut.tx, y: lay.footOut.ty, h: 0 });
  return pts;
}

// Visitors playing in it now (served at the window included), and those waiting their turn.
export const onMinigolf = (visitors, b) => visitors.filter((v) => v.state === 'golf' && v.target?.id === b.id);

// The visitors of its queue still there (the first one is served), its list cleaned of those gone.
function queueOf(b, ctx) {
  const here = new Set(onMinigolf(ctx.visitors ?? [], b).filter((v) => v.golf?.phase !== 'course').map((v) => v.id));
  b.golfQueue = (b.golfQueue ?? []).filter((id) => here.has(id));
  return b.golfQueue;
}

// Arrived at the path in front of the window: in the queue (state 'golf'), or, too many waiting, not.
export function joinMinigolf(v, ctx, b) {
  if (!b) return false;
  const q = queueOf(b, ctx);
  if (q.length >= BALANCE.minigolfQueueMax) return false;
  q.push(v.id);
  v.state = 'golf';
  v.golfed = true;
  v.golfFrom = { ...v.tile };
  v.golf = { phase: 'queue', h: 0 };
  return true;
}

// One step of a visitor at the mini-golf: waiting its turn, served at the window (it pays), then its round.
export function updateGolfer(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.target?.id);
  if (!b || b.type !== 'minigolf' || !v.golf) {
    // its mini-golf demolished meanwhile: back on the path it came from
    const back = v.golfFrom ?? v.tile;
    Object.assign(v, { state: 'walking', target: null, path: null, route: null, golf: null, golfFrom: undefined });
    v.pos = { x: back.tx, y: back.ty };
    v.tile = { tx: back.tx, ty: back.ty };
    return;
  }
  const g = v.golf;
  if (g.phase === 'queue') {
    const k = Math.max(0, queueOf(b, ctx).indexOf(v.id));
    const spot = queueSpot(b, k);
    const there = walkStraight(v, spot, dt);
    g.h = there ? spot.h : 0;
    if (there && k === 0) {
      g.phase = 'served';
      g.timer = SERVICE_SEC;
      ctx.wallet?.earn(BALANCE.minigolfTicketPrice);
      b.takings = (b.takings ?? 0) + BALANCE.minigolfTicketPrice;
    }
    return;
  }
  if (g.phase === 'served') {
    g.timer -= dt;
    if (g.timer > 0) return;
    b.golfQueue = (b.golfQueue ?? []).filter((id) => id !== v.id);
    Object.assign(g, { phase: 'course', timer: 0, from: { x: v.pos.x, y: v.pos.y, h: g.h }, act: null, face: null });
    v.route = golfRoute(b, ctx.rng);
    return;
  }
  // the round: point after point, waiting where it says
  let budget = dt;
  while (budget > 0) {
    if (g.timer > 0) {
      const t = Math.min(g.timer, budget);
      g.timer -= t;
      budget -= t;
      if (g.timer > 0) return;
      if (g.act === 'cup') g.ball = null; // (picked up out of its cup)
      g.act = null;
      g.face = null;
      continue;
    }
    const p = v.route?.[0];
    if (!p) break;
    const from = g.from ?? { x: v.pos.x, y: v.pos.y, h: g.h };
    const seg = Math.hypot(p.x - from.x, p.y - from.y);
    const d = Math.hypot(p.x - v.pos.x, p.y - v.pos.y);
    const step = budget * WALK_TILES_PER_SEC;
    if (d > step) {
      v.pos.x += ((p.x - v.pos.x) / d) * step;
      v.pos.y += ((p.y - v.pos.y) / d) * step;
      const u = seg > 1e-6 ? 1 - (d - step) / seg : 1;
      g.h = from.h + (p.h - from.h) * u;
      return;
    }
    v.pos = { x: p.x, y: p.y };
    g.h = p.h;
    g.from = { x: p.x, y: p.y, h: p.h };
    budget -= d / WALK_TILES_PER_SEC;
    v.route.shift();
    if (p.wait) Object.assign(g, { timer: p.wait, act: p.act ?? null, face: p.face ?? null });
    if (p.act === 'putt' && p.hole != null) g.ball = { hole: p.hole };
  }
  if (v.route?.length || g.timer > 0) return;
  // the round is over: out on the path at its exit, happier
  const out = minigolfOf(b).footOut;
  v.satisfaction = Math.min(1, v.satisfaction + BALANCE.minigolfSatisfaction);
  b.playersDone = (b.playersDone ?? 0) + 1;
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, golf: null, golfFrom: undefined, tile: { ...out } });
  v.pos = { x: out.tx, y: out.ty };
}

// Whether a visitor has its putter in hand (src/render3d/putter3d.js): from the window, all round the course, until
// halfway through giving it back to the cashier.
export function holdsPutter(v) {
  const g = v.state === 'golf' && v.golf;
  if (!g || g.phase !== 'course') return false;
  if (g.act === 'giveBack') return g.timer > GIVE_BACK_SEC / 2;
  return !!v.route?.some((p) => p.act === 'giveBack');
}

// The way of the ball of `hole` (HOLE_BALL_WAYS) in world tiles: [{ x, y, h (m above the ground) }].
export function ballWay(b, hole) {
  const lay = minigolfOf(b);
  return HOLE_BALL_WAYS[hole].map((p) => ({ ...lay.point(p.x, p.z), h: p.y * GOLF_SCALE }));
}

// The point `e` (0..1) of the way along a list of points { x, y, h } (x, y in tiles), by its length.
export function alongWay(way, e) {
  const lens = way.slice(1).map((p, i) => Math.hypot(p.x - way[i].x, p.y - way[i].y));
  let d = Math.max(0, Math.min(1, e)) * lens.reduce((t, l) => t + l, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const u = lens[i] ? Math.min(1, d / lens[i]) : 1, a = way[i], c = way[i + 1];
      return { x: a.x + (c.x - a.x) * u, y: a.y + (c.y - a.y) * u, h: a.h + (c.h - a.h) * u };
    }
    d -= lens[i];
  }
  return { ...way[0] };
}

// Where a golfer's ball is now (src/render3d/putter3d.js): { x, y (world tiles), h (m above the ground), roll (0 put
// down on the tee .. 1 in the cup), way (the way it rolls: ballWay) }, or null (none in play: before the first tee,
// picked up out of the cup, after the round). On the tee until its golfer strikes it (BALL_STRIKE of its pause),
// then rolling along its lane (HOLE_BALL_WAYS), slower and slower, and dropping into the cup; there until it is
// picked up, halfway through its golfer's pause at the cup.
export function golfBall(v, b) {
  const g = v.state === 'golf' && v.golf;
  const ball = g?.ball;
  if (!ball || !b || g.phase !== 'course' || !HOLE_BALL_WAYS[ball.hole]) return null;
  if (g.act === 'cup' && g.timer < BALANCE.minigolfCupSec / 2) return null;
  const way = ballWay(b, ball.hole);
  let roll = 1;
  if (g.act === 'putt') {
    const k = Math.min(1, Math.max(0, (1 - g.timer / BALANCE.minigolfPuttSec - BALL_STRIKE) / (BALL_IN - BALL_STRIKE)));
    roll = 1 - (1 - k) * (1 - k);
  }
  const at = alongWay(way, roll);
  return { ...at, h: at.h - (roll >= 1 ? BALL_SUNK : 0), roll, way };
}

// What the cashier does now (src/render3d/minigolf3d.js): the clip of the service of the visitor at the window and
// how far into it (s), CollectEquipment while one gives its club back, else Idle; and who she faces (a visitor id).
export function cashierState(b, visitors) {
  let giving = null, served = null;
  for (const v of onMinigolf(visitors, b)) {
    if (v.golf?.phase === 'served') served = v;
    else if (v.golf?.act === 'giveBack') giving = v;
  }
  if (served) return { serving: served.id, elapsed: SERVICE_SEC - served.golf.timer, visitor: served.id };
  if (giving) return { collecting: giving.id, elapsed: GIVE_BACK_SEC - giving.golf.timer, visitor: giving.id };
  return { idle: true };
}
