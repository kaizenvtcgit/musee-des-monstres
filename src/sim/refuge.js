// The gargoyle's rain shelter (src/config/services.js): on 3 x 2 tiles, open at the front, on the path (its foot,
// laid as a bit of path with it if there was none). When it rains (src/sim/weather.js), the visitors walking or
// watching within BALANCE.refugeRadius tiles of a shelter with a place left run to it (by the paths) and wait there,
// seated on its two benches or standing, until the rain stops; then they walk on. The others are less pleased while
// it rains (rainDrain).
//
// Its own frame: it faces +y at rot 0 (the model's +z); the anchor is the middle tile of its back row; tiles
// dx -1..1, dy 0..1; its foot (0, 2).
//
// b.places (12): the id of the visitor each place is kept for (its 6 seats first, then its 6 standing places), or
// null. A visitor called to it: v.target = { kind: 'refuge', id, tile (its foot), place }, running. In it: state
// 'sheltering', v.shelter = { id, place, phase ('in' | 'wait' | 'out'), seated }, v.route.
import { BALANCE } from '../config/balance.js';
import { REFUGE_CENTRE, REFUGE_ENTRY, REFUGE_STAND, REFUGE_SEATS } from '../config/services.js';
import { footprint } from './footprint.js';
import { walkStraight } from './parking.js';
import { banquetTile, shelterOf, feastSheltered } from './banquet.js';

const FP = footprint({
  dxs: [-1, 0, 1], dys: [0, 1], centre: REFUGE_CENTRE, foot: { dx: 0, dy: 2 },
  cost: () => BALANCE.refugeCost, pathCost: () => BALANCE.pathCost, noPath: 'refugeNoPath',
});
export const refugeLayout = FP.layout;
export const refugeOf = FP.of;
export const checkRefuge = FP.check;
export const autoRefugeRot = FP.autoRot;

// Its places: the seats (6), then the standing places (6), in the model's metres.
export const REFUGE_PLACES = [...REFUGE_SEATS, ...REFUGE_STAND];
export const isSeat = (place) => place < REFUGE_SEATS.length;
export const newPlaces = () => REFUGE_PLACES.map(() => null);

const SEEK_EVERY_SEC = 2;
const OUTDOORS = new Set(['walking', 'watching', 'shopping', 'leaving', 'fleeing', 'fountain']);

// A point of the model in world tiles (and its height, m).
export const refugePoint = (b, p) => ({ ...refugeOf(b).point(p.x, p.z), h: p.y ?? 0 });

// Whether the visitor holds that place of that shelter: on its way to it, or in it.
const holds = (v, b, i) => (v.state === 'sheltering' && v.shelter?.id === b.id && v.shelter.place === i)
  || (v.target?.kind === 'refuge' && v.target.id === b.id && v.target.place === i && v.state === 'walking');

// Its places, the ones whose visitor is not on its way nor in it any more freed.
export function placesOf(ctx, b) {
  const p = (b.places ??= newPlaces());
  p.forEach((id, i) => {
    if (!id) return;
    const v = ctx.visitors?.find((x) => x.id === id);
    if (!v || !holds(v, b, i)) p[i] = null;
  });
  return p;
}

export const freePlaces = (ctx, b) => placesOf(ctx, b).filter((x) => !x).length;

// The tile to walk to: its foot, if it is a path.
export function refugeTile(grid, b) {
  const f = refugeOf(b).foot;
  return grid.inBounds(f.tx, f.ty) && grid.isPath(f.tx, f.ty) ? { ...f } : null;
}

// It rains: the visitors out in the open, near a shelter with a place left, run to it (the nearest). A banquet's
// shelter is one too (src/sim/banquet.js: its standing places under its roof).
const sheltersOf = (ctx) => [...ctx.builder.buildings.values()].filter((b) => (b.type === 'refuge' && refugeTile(ctx.grid, b)) || (b.type === 'banquet' && banquetTile(ctx.grid, b)));
const goingToShelter = (v) => v.target?.kind === 'refuge' || (v.target?.kind === 'banquet' && v.target.what === 'shelter');

export function seekShelter(ctx) {
  const shelters = sheltersOf(ctx);
  if (!shelters.length) return;
  for (const v of ctx.visitors ?? []) {
    if (v.state !== 'walking' && v.state !== 'watching') continue;
    if (goingToShelter(v)) continue;
    let best = null;
    for (const b of shelters) {
      const d = Math.hypot((b.x0 + b.x1) / 2 - v.pos.x, (b.y0 + b.y1) / 2 - v.pos.y);
      if (d > BALANCE.refugeRadius || (best && d >= best.d)) continue;
      const place = (b.type === 'refuge' ? placesOf(ctx, b) : shelterOf(ctx, b)).findIndex((x) => !x);
      if (place >= 0) best = { b, d, place };
    }
    if (!best) continue;
    const { b, place } = best;
    (b.type === 'refuge' ? b.places : b.shelter)[place] = v.id;
    // (watching: it stops; its target forgotten)
    v.state = 'walking';
    v.timer = 0;
    v.target = b.type === 'refuge' ? { kind: 'refuge', id: b.id, tile: refugeTile(ctx.grid, b), place }
      : { kind: 'banquet', id: b.id, tile: banquetTile(ctx.grid, b), what: 'shelter', place };
    v.path = null;
  }
}

// At its foot: in, to its place. False: gone, the rain over, or its place lost.
export function enterRefuge(v, ctx, b) {
  const place = v.target?.place;
  if (!b || b.type !== 'refuge' || !ctx.raining || placesOf(ctx, b)[place] !== v.id) return false;
  v.state = 'sheltering';
  v.shelter = { id: b.id, place, phase: 'in', seated: false, from: { ...v.tile } };
  v.route = [refugePoint(b, REFUGE_ENTRY), refugePoint(b, REFUGE_PLACES[place])];
  return true;
}

function backOnPath(v, tile) {
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, shelter: null, tile: { tx: tile.tx, ty: tile.ty } });
  v.pos = { x: tile.tx, y: tile.ty };
}

function walkRoute(v, dt) {
  if (!v.route?.length) return true;
  if (walkStraight(v, v.route[0], dt)) v.route.shift();
  return !v.route.length;
}

export function updateRefugeVisitor(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.shelter?.id);
  if (!b || b.type !== 'refuge') {
    backOnPath(v, v.shelter?.from ?? v.tile);
    return;
  }
  const g = v.shelter;
  if (g.phase === 'in') {
    if (!walkRoute(v, dt)) return;
    g.phase = 'wait';
    g.seated = isSeat(g.place);
    return;
  }
  if (g.phase === 'wait') {
    if (ctx.raining) return;
    // the rain over: up and out
    g.phase = 'out';
    g.seated = false;
    v.route = [refugePoint(b, REFUGE_ENTRY), { x: refugeOf(b).foot.tx, y: refugeOf(b).foot.ty }];
    return;
  }
  if (walkRoute(v, dt)) backOnPath(v, refugeOf(b).foot);
}

// Every shelter, `dt` seconds (before the visitors): it rains, they call the visitors near them (every few seconds).
export function updateRefuges(ctx, dt, weather) {
  if (!ctx.raining) {
    weather.seekT = 0;
    // the rain over: those still on their way forget it
    for (const v of ctx.visitors ?? []) if (goingToShelter(v) && v.state === 'walking') Object.assign(v, { target: null, path: null });
    return;
  }
  weather.seekT = (weather.seekT ?? 0) - dt;
  if (weather.seekT > 0) return;
  weather.seekT = SEEK_EVERY_SEC;
  seekShelter(ctx);
}

// Out in the rain: less pleased.
export function rainDrain(v, ctx, dt) {
  // (at a banquet: out of its shelter, eating or drinking in the open)
  if (ctx.raining && (OUTDOORS.has(v.state) || (v.state === 'banquet' && !feastSheltered(v)))) v.satisfaction = Math.max(0, v.satisfaction - BALANCE.rainDrainPerSec * dt);
}
