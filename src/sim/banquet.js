// The Pilferers' banquet (src/config/banquet.js): on 7 x 6 tiles, its entrance in the middle of its front, on the
// path (its foot, laid as a bit of path with it if there was none).
// - To eat: a visitor who has just bought something to eat at a snack stand (src/sim/visitors.js), with a banquet
//   with a place left within BALANCE.banquetRadius tiles, comes and eats it there: in, to its place (seated on a
//   bench, or standing at the end of table 2), banquetEatSec s, then by the sorting bins and out, happier.
// - To drink: its fountain is a free drinking fountain with one post (a thirsty visitor's need, src/sim/needs.js).
// - When it rains: the diners at tables 5 and 6, under its shelter, stay dry; the others finish their meal in the
//   rain. And it is a rain shelter (src/sim/refuge.js seekShelter): up to BALANCE.banquetShelter visitors standing
//   under it until the rain stops.
//
// Its own frame: it faces +y at rot 0 (the model's +z); the anchor tile: dx -3..3, dy -3..2 round it; its foot (0, 3).
//
// b.seats (37: the 36 seats, then the standing place), b.fountain, b.shelter (10): the id of the visitor each is
// kept for, or null. A visitor sent there: v.target = { kind: 'banquet', id, tile (its foot), what ('eat' |
// 'drink' | 'shelter'), place }. In it: state 'banquet', v.feast = { id, what, place, phase, t, from }, v.route;
// its phases: 'in' (to its place), 'eat' | 'drink' | 'wait' (the rain), 'queue' (waiting for the fountain),
// 'tri' (at the sorting bins), 'out' (to its foot).
import { BALANCE } from '../config/balance.js';
import { FOUNTAIN_SEC } from '../config/services.js';
import { BANQUET_CENTRE, BANQUET_DXS, BANQUET_DYS, BANQUET_FOOT, BANQUET_POINTS, BANQUET_SEATS, BANQUET_SHELTERED_TABLES, BANQUET_END, BANQUET_SHELTER } from '../config/banquet.js';
import { footprint } from './footprint.js';
import { walkStraight } from './parking.js';
import { drink } from './needs.js';

const FP = footprint({
  dxs: BANQUET_DXS, dys: BANQUET_DYS, centre: BANQUET_CENTRE, foot: BANQUET_FOOT,
  cost: () => BALANCE.banquetCost, pathCost: () => BALANCE.pathCost, noPath: 'banquetNoPath',
});
export const banquetLayout = FP.layout;
export const banquetAnchor = FP.anchor;
export const banquetOf = FP.of;
export const checkBanquet = FP.check;
export const autoBanquetRot = FP.autoRot;

// Its places to eat: the 36 seats, then the standing one; `sheltered`: under its roof.
export const BANQUET_PLACES = [
  ...BANQUET_SEATS.map((s) => ({ ...s, seated: true, sheltered: BANQUET_SHELTERED_TABLES.includes(s.table) })),
  { ...BANQUET_END, y: 0, seated: false, sheltered: false },
];
const TRI_SEC = 1.5;

export const newSeats = () => BANQUET_PLACES.map(() => null);
export const newShelter = () => BANQUET_SHELTER.map(() => null);

// A point of the model in world tiles.
const at = (b, p) => banquetOf(b).point(p.x, p.z);
const footPoint = (b) => {
  const f = banquetOf(b).foot;
  return { x: f.tx, y: f.ty };
};

// Whether the visitor holds that place: on its way to it, or at it.
const holds = (v, b, what, i) => (v.state === 'banquet' && v.feast?.id === b.id && v.feast.what === what && v.feast.place === i)
  || (v.state === 'walking' && v.target?.kind === 'banquet' && v.target.id === b.id && v.target.what === what && v.target.place === i);

function free(ctx, list, b, what) {
  list.forEach((id, i) => {
    if (!id) return;
    const v = ctx.visitors?.find((x) => x.id === id);
    if (!v || !holds(v, b, what, i)) list[i] = null;
  });
  return list;
}
// Its places, the ones whose visitor is not on its way nor at it any more freed.
export const seatsOf = (ctx, b) => free(ctx, (b.seats ??= newSeats()), b, 'eat');
export const shelterOf = (ctx, b) => free(ctx, (b.shelter ??= newShelter()), b, 'shelter');
export function fountainOf(ctx, b) {
  const v = b.fountain && ctx.visitors?.find((x) => x.id === b.fountain);
  if (!v || !(v.state === 'banquet' && v.feast?.id === b.id && v.feast.what === 'drink' && v.feast.phase === 'drink')) b.fountain = null;
  return b.fountain ?? null;
}

// The tile to walk to: its foot, if it is a path.
export function banquetTile(grid, b) {
  const f = banquetOf(b).foot;
  return grid.inBounds(f.tx, f.ty) && grid.isPath(f.tx, f.ty) ? { ...f } : null;
}

// Just bought something to eat (at `v.pos`): to the nearest banquet within banquetRadius with a place left, one
// kept for it. False: none.
export function goEat(v, ctx) {
  let best = null;
  for (const b of ctx.builder.buildings.values()) {
    if (b.type !== 'banquet' || !banquetTile(ctx.grid, b)) continue;
    const d = Math.hypot((b.x0 + b.x1) / 2 - v.pos.x, (b.y0 + b.y1) / 2 - v.pos.y);
    if (d > BALANCE.banquetRadius || (best && d >= best.d)) continue;
    const places = seatsOf(ctx, b).map((id, i) => (id ? -1 : i)).filter((i) => i >= 0);
    if (places.length) best = { b, d, places };
  }
  if (!best) return false;
  const place = best.places[Math.floor(ctx.rng() * best.places.length)];
  best.b.seats[place] = v.id;
  Object.assign(v, { state: 'walking', target: { kind: 'banquet', id: best.b.id, tile: banquetTile(ctx.grid, best.b), what: 'eat', place }, path: null });
  return true;
}

// At its foot: in, to the place kept for it (or, thirsty, to its fountain). False: gone, or its place lost.
export function joinBanquet(v, ctx, b) {
  if (!b || b.type !== 'banquet') return false;
  const t = v.target;
  const what = t?.need === 'thirst' ? 'drink' : t?.what;
  if (what === 'eat' && seatsOf(ctx, b)[t.place] !== v.id) return false;
  if (what === 'shelter' && (!ctx.raining || shelterOf(ctx, b)[t.place] !== v.id)) return false;
  if (!['eat', 'drink', 'shelter'].includes(what)) return false;
  v.state = 'banquet';
  v.feast = { id: b.id, what, place: what === 'drink' ? 0 : t.place, phase: 'in', t: 0, from: { ...v.tile } };
  const E = at(b, BANQUET_POINTS.entry);
  if (what === 'eat') {
    const p = BANQUET_PLACES[t.place];
    v.route = [E, at(b, { x: 0, z: p.approach.z }), at(b, p.approach), at(b, p)];
  } else if (what === 'drink') {
    v.route = [E, at(b, { x: 0, z: BANQUET_POINTS.fountain.z }), at(b, BANQUET_POINTS.fountain)];
  } else {
    v.route = [E, at(b, BANQUET_POINTS.aisle), at(b, BANQUET_POINTS.shelter), at(b, BANQUET_SHELTER[t.place])];
  }
  return true;
}

// Whether a visitor at a banquet is under its roof (out of the rain).
export const feastSheltered = (v) => v.feast?.what === 'shelter' || (v.feast?.what === 'eat' && v.feast.phase === 'eat' && BANQUET_PLACES[v.feast.place]?.sheltered);

function backOnPath(v, tile) {
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, feast: null, tile: { tx: tile.tx, ty: tile.ty } });
  v.pos = { x: tile.tx, y: tile.ty };
}

function walkRoute(v, dt) {
  if (!v.route?.length) return true;
  if (walkStraight(v, v.route[0], dt)) v.route.shift();
  return !v.route.length;
}

// Its way out: from where it is, back to the aisle, the entrance, its foot.
function leave(v, b, via = []) {
  v.feast.phase = 'out';
  v.route = [...via, at(b, BANQUET_POINTS.entry), footPoint(b)];
}

export function updateBanquetVisitor(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.feast?.id);
  if (!b || b.type !== 'banquet') {
    backOnPath(v, v.feast?.from ?? v.tile);
    return;
  }
  const g = v.feast;
  switch (g.phase) {
    case 'in':
      if (!walkRoute(v, dt)) return;
      if (g.what === 'eat') Object.assign(g, { phase: 'eat', t: BALANCE.banquetEatSec });
      else if (g.what === 'shelter') g.phase = 'wait';
      else g.phase = 'queue';
      return;
    case 'queue':
      // (the fountain's post: one at a time)
      if (fountainOf(ctx, b)) return;
      b.fountain = v.id;
      walkStraight(v, at(b, BANQUET_POINTS.drink), 1e3);
      Object.assign(g, { phase: 'drink', t: FOUNTAIN_SEC.drink });
      return;
    case 'drink':
      g.t -= dt;
      if (g.t > 0) return;
      drink(v, ctx.rng);
      b.fountain = null;
      leave(v, b, [at(b, BANQUET_POINTS.fountain), at(b, { x: 0, z: BANQUET_POINTS.fountain.z })]);
      return;
    case 'eat': {
      g.t -= dt;
      if (g.t > 0) return;
      const p = BANQUET_PLACES[g.place];
      g.phase = 'tri';
      v.route = [at(b, p.approach), at(b, { x: 0, z: p.approach.z }), at(b, BANQUET_POINTS.tri)];
      g.t = TRI_SEC;
      return;
    }
    case 'tri':
      if (!walkRoute(v, dt)) return;
      g.t -= dt;
      if (g.t > 0) return;
      v.satisfaction = Math.min(1, v.satisfaction + BALANCE.banquetBonus);
      leave(v, b);
      return;
    case 'wait':
      if (ctx.raining) return;
      leave(v, b, [at(b, BANQUET_POINTS.shelter), at(b, BANQUET_POINTS.aisle)]);
      return;
    default: // 'out'
      if (walkRoute(v, dt)) backOnPath(v, banquetOf(b).foot);
  }
}

// What the 3D view needs of a visitor at a banquet: where it is placed (world tiles, height m) and which way it
// faces (radians, as the 3D view turns a body: atan2(dx, dy)), seated or standing; null while it walks.
export function feastPose(v, b) {
  const g = v.feast;
  if (!g || !b) return null;
  if (g.what === 'eat' && g.phase === 'eat') {
    const p = BANQUET_PLACES[g.place];
    const s = at(b, p), a = at(b, p.approach);
    return { x: s.x, y: s.y, h: p.y, seated: p.seated, face: Math.atan2(s.x - a.x, s.y - a.y) };
  }
  if (g.what === 'drink' && g.phase === 'drink') {
    const s = at(b, BANQUET_POINTS.drink), k = at(b, BANQUET_POINTS.basin);
    return { x: s.x, y: s.y, h: 0, seated: false, face: Math.atan2(k.x - s.x, k.y - s.y) };
  }
  return null;
}
