// The park's toilets (src/config/services.js): on 3 x 3 tiles, their way in at the front, on the path (their foot,
// laid as a bit of path with them if there was none). Three cabins side by side: men, women, accessible (anyone).
// A visitor needing them (src/sim/needs.js) waits in line in front of its cabin (the accessible one if its own has
// too many waiting); its turn come, the door opens, it goes in, the door closes behind it (it is not seen then: it
// uses the bowl, then washes its hands at the basin inside); the door opens, it comes out, the door closes, and it
// walks back to the path, relieved.
//
// Its own frame: it faces +y at rot 0 (the model's +z); the anchor is its middle tile; tiles dx -1..1, dy -1..1;
// its foot (0, 2).
//
// b.cabins (3): { who (the visitor in it, or null), queue (the ids waiting, the first next), door ('open' |
// 'closed') }. A visitor at them: state 'toilets', v.loo = { id, cabin, phase, t, hidden, from }:
//   'queue' (in line: its spot by its rank), 'opening' (the door opens for it), 'in' (to the bowl, v.route),
//   'stall' (door closed: hidden, t s), 'opening2', 'out' (to the threshold), 'leave' (to its foot, v.route).
import { BALANCE } from '../config/balance.js';
import { TOILETS_CENTRE, TOILETS_ACCESS, TOILETS_CABINS, TOILETS_QUEUE_STEP, TOILETS_DOOR_SEC } from '../config/services.js';
import { footprint } from './footprint.js';
import { walkStraight } from './parking.js';
import { relieve } from './needs.js';

const FP = footprint({
  dxs: [-1, 0, 1], dys: [-1, 0, 1], centre: TOILETS_CENTRE, foot: { dx: 0, dy: 2 },
  cost: () => BALANCE.toiletsCost, pathCost: () => BALANCE.pathCost, noPath: 'toiletsNoPath',
});
export const toiletsLayout = FP.layout;
export const toiletsAnchor = FP.anchor;
export const toiletsOf = FP.of;
export const checkToilets = FP.check;
export const autoToiletsRot = FP.autoRot;

export const newCabins = () => TOILETS_CABINS.map(() => ({ who: null, queue: [], door: 'closed' }));

// Its look (the order of VISITOR_MODELS, src/render3d/park-scene.js: a man, a woman, a man, a woman).
export const visitorKind = (v) => ((v.variant ?? 0) % 2 === 0 ? 'men' : 'women');

const ACCESSIBLE = TOILETS_CABINS.findIndex((c) => c.kind === 'any');

// The cabins, the visitors not at them any more taken out of them.
export function cabinsOf(ctx, b) {
  const cabins = (b.cabins ??= newCabins());
  const here = (id, c) => {
    const v = ctx.visitors?.find((x) => x.id === id);
    return v && v.state === 'toilets' && v.loo?.id === b.id && v.loo.cabin === c;
  };
  cabins.forEach((cab, c) => {
    cab.queue = cab.queue.filter((id) => here(id, c));
    if (cab.who && !here(cab.who, c)) {
      cab.who = null;
      cab.door = 'closed';
    }
  });
  return cabins;
}

// The cabin it goes to: its own if fewer than toiletQueueMax wait there, else the accessible one; null: both full.
export function cabinFor(ctx, b, v) {
  const cabins = cabinsOf(ctx, b);
  const kind = visitorKind(v);
  const own = TOILETS_CABINS.findIndex((c) => c.kind === kind);
  for (const c of [own, ACCESSIBLE]) if (cabins[c].queue.length < BALANCE.toiletQueueMax) return c;
  return null;
}

export const toiletsView = (b) => ({ doors: (b.cabins ?? newCabins()).map((c) => c.door) });

// A point of the model in world tiles.
const at = (b, p) => toiletsOf(b).point(p.x, p.z);

// Its spot in line: in front of its cabin's door, one step further toward the path for each one before it.
function queueSpot(b, c, rank) {
  const w = TOILETS_CABINS[c].wait;
  return at(b, { x: w.x, z: w.z + rank * TOILETS_QUEUE_STEP });
}

// At their foot: in line for a cabin. False: gone, or every line full.
export function joinToilets(v, ctx, b) {
  if (!b || b.type !== 'toilets') return false;
  const c = cabinFor(ctx, b, v);
  if (c === null) return false;
  b.cabins[c].queue.push(v.id);
  v.state = 'toilets';
  v.loo = { id: b.id, cabin: c, phase: 'queue', t: 0, hidden: false, from: { ...v.tile } };
  v.route = null;
  return true;
}

// Back on the path (its foot, or where it came from: the toilets taken down), walking on.
function backOnPath(v, tile) {
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, loo: null, tile: { tx: tile.tx, ty: tile.ty } });
  v.pos = { x: tile.tx, y: tile.ty };
}

// Walks v along v.route (world tiles). True once at its end.
function walkRoute(v, dt) {
  if (!v.route?.length) return true;
  if (walkStraight(v, v.route[0], dt)) v.route.shift();
  return !v.route.length;
}

export function updateToiletsVisitor(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.loo?.id);
  if (!b || b.type !== 'toilets') {
    backOnPath(v, v.loo?.from ?? v.tile);
    return;
  }
  const g = v.loo;
  const cab = cabinsOf(ctx, b)[g.cabin];
  const C = TOILETS_CABINS[g.cabin];
  switch (g.phase) {
    case 'queue': {
      const rank = Math.max(0, cab.queue.indexOf(v.id));
      const there = walkStraight(v, queueSpot(b, g.cabin, rank), dt);
      if (there && rank === 0 && !cab.who) {
        cab.queue.shift();
        cab.who = v.id;
        cab.door = 'open';
        Object.assign(g, { phase: 'opening', t: TOILETS_DOOR_SEC });
      }
      return;
    }
    case 'opening':
    case 'opening2':
      g.t -= dt;
      if (g.t > 0) return;
      if (g.phase === 'opening') {
        g.phase = 'in';
        v.route = [at(b, C.threshold), at(b, C.inside), at(b, C.use)];
      } else {
        g.phase = 'out';
        v.route = [at(b, C.inside), at(b, C.threshold)];
      }
      return;
    case 'in':
      if (!walkRoute(v, dt)) return;
      cab.door = 'closed';
      // (its time on the bowl, then at the basin inside)
      Object.assign(g, { phase: 'stall', hidden: true, t: BALANCE.toiletStallSec[0] + (BALANCE.toiletStallSec[1] - BALANCE.toiletStallSec[0]) * ctx.rng() + BALANCE.toiletWashSec });
      v.pos = { ...at(b, C.wash) };
      return;
    case 'stall':
      g.t -= dt;
      if (g.t > 0) return;
      cab.door = 'open';
      Object.assign(g, { phase: 'opening2', hidden: false, t: TOILETS_DOOR_SEC });
      return;
    case 'out':
      if (!walkRoute(v, dt)) return;
      // out of it: the door closes behind it, the cabin free for the next one
      cab.door = 'closed';
      cab.who = null;
      relieve(v);
      g.phase = 'leave';
      v.route = [at(b, TOILETS_ACCESS), { x: toiletsOf(b).foot.tx, y: toiletsOf(b).foot.ty }];
      return;
    default:
      if (walkRoute(v, dt)) backOnPath(v, toiletsOf(b).foot);
  }
}

// Every toilets' cabins, `dt` seconds (before the visitors): those whose visitor is gone freed, their door closed.
export function updateToilets(ctx) {
  for (const b of ctx.builder.buildings.values()) if (b.type === 'toilets') cabinsOf(ctx, b);
}

// The tile to walk to: their foot, if it is a path (else nobody can go there).
export function toiletsTile(grid, b) {
  const f = toiletsOf(b).foot;
  return grid.inBounds(f.tx, f.ty) && grid.isPath(f.tx, f.ty) ? { ...f } : null;
}
