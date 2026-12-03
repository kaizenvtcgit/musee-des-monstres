// The Unicorn's first-aid post (src/config/firstaid.js): on 3 x 3 tiles, its way in at the front, on the path (its
// foot, laid as a bit of path with it if there was none). A hurt visitor (src/sim/injury.js) comes and waits at the
// reception desk (the queue going on through the doorway, onto the porch, then the path tile in front). Its turn
// come, the nurse fetches it; the care room's door opens, they go in together, the door closes; it sits on the table
// (a small injury) or lies on it (a fright, feeling faint); the blind comes down, the care (not seen), the blind
// goes up; it gets up, goes out through the doors, cured and happier, and walks on. The nurse goes back to the desk.
//
// Its own frame: it faces +y at rot 0 (the model's +z); the anchor is its middle tile; tiles dx -1..1, dy -1..1;
// its foot (-1, 2), in front of the porch.
//
// b.care = { queue (the ids waiting, the first next), patient (id or null), phase, t, doors: { entry, room }
// ('open' | 'closed'), store ('up' | 'down'), nurse: { x, y } (world tiles), route (the nurse's, world tiles) }.
// Its phases: 'idle' (the nurse at the desk), 'fetch' (to the first one waiting), 'openRoom', 'toRoom' (both to the
// table), 'closeRoom', 'storeDown', 'care', 'storeUp', 'openRoom2', 'out' (the patient out to the entrance, the
// nurse back to the desk), 'back'.
// A visitor at it: state 'firstAid', v.aid = { id, phase ('queue' | 'patient' | 'leave'), ready (at its spot in
// the queue), pose ('sit' | 'lie' on the table, else null), hidden (behind the lowered blind), from }.
import { BALANCE } from '../config/balance.js';
import { FIRSTAID_CENTRE, FIRSTAID_DXS, FIRSTAID_DYS, FIRSTAID_FOOT, FIRSTAID_POINTS, FIRSTAID_QUEUE, FIRSTAID_DOOR_SEC, FIRSTAID_STORE_SEC } from '../config/firstaid.js';
import { footprint } from './footprint.js';
import { walkStraight } from './parking.js';
import { carePose } from './injury.js';

const FP = footprint({
  dxs: FIRSTAID_DXS, dys: FIRSTAID_DYS, centre: FIRSTAID_CENTRE, foot: FIRSTAID_FOOT,
  cost: () => BALANCE.firstAidCost, pathCost: () => BALANCE.pathCost, noPath: 'firstAidNoPath',
});
export const firstAidLayout = FP.layout;
export const firstAidAnchor = FP.anchor;
export const firstAidOf = FP.of;
export const checkFirstAid = FP.check;
export const autoFirstAidRot = FP.autoRot;

export const newCare = () => ({ queue: [], patient: null, phase: 'idle', t: 0, doors: { entry: 'closed', room: 'closed' }, store: 'up', nurse: null, route: null });

// A point of the model in world tiles.
const at = (b, name) => {
  const p = FIRSTAID_POINTS[name];
  return firstAidOf(b).point(p.x, p.z);
};
const footPoint = (b) => {
  const f = firstAidOf(b).foot;
  return { x: f.tx, y: f.ty };
};

// Its spot in the queue: at the desk, in the doorway, on the porch, then on the path in front.
const queueSpot = (b, rank) => (rank < FIRSTAID_QUEUE.length ? at(b, FIRSTAID_QUEUE[rank]) : footPoint(b));

// What the 3D view shows: its doors and its blind.
export const firstAidView = (b) => {
  const c = b.care ?? newCare();
  return { entry: c.doors.entry, room: c.doors.room, store: c.store };
};

const visitorOf = (ctx, id) => ctx.visitors?.find((x) => x.id === id);
const isHere = (b, v, phase) => v && v.state === 'firstAid' && v.aid?.id === b.id && (!phase || v.aid.phase === phase);

// Its care, the visitors not at it any more taken out of it (a patient gone: the nurse back to the desk).
export function careOf(ctx, b) {
  const c = (b.care ??= newCare());
  c.nurse ??= at(b, 'nurse');
  c.queue = c.queue.filter((id) => isHere(b, visitorOf(ctx, id), 'queue'));
  if (c.patient && !isHere(b, visitorOf(ctx, c.patient), 'patient')) {
    Object.assign(c, { patient: null, phase: 'back', route: [at(b, 'approach'), at(b, 'room'), at(b, 'nurse')], store: 'up' });
    c.doors.room = 'closed';
  }
  return c;
}

// At its foot: in the queue. False: gone, or the queue full.
export function joinFirstAid(v, ctx, b) {
  if (!b || b.type !== 'firstAid') return false;
  const c = careOf(ctx, b);
  if (c.queue.length >= BALANCE.firstAidQueueMax) return false;
  c.queue.push(v.id);
  v.state = 'firstAid';
  v.aid = { id: b.id, phase: 'queue', ready: false, pose: null, hidden: false, from: { ...v.tile } };
  v.route = null;
  return true;
}

// Back on the path (its foot, or where it came from: the post taken down), walking on.
function backOnPath(v, tile) {
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, aid: null, tile: { tx: tile.tx, ty: tile.ty } });
  v.pos = { x: tile.tx, y: tile.ty };
}

// Walks `o` (a visitor: its pos; the nurse: { x, y }) along `route`. True once at its end.
function walkRoute(o, route, dt) {
  if (!route?.length) return true;
  if (o.pos) {
    if (walkStraight(o, route[0], dt)) route.shift();
  } else {
    const p = { pos: { x: o.x, y: o.y } };
    const there = walkStraight(p, route[0], dt);
    Object.assign(o, p.pos);
    if (there) route.shift();
  }
  return !route.length;
}

// A visitor at the post: in the queue (to its spot), the patient (the post moves it), leaving (to its foot).
export function updateFirstAidVisitor(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.aid?.id);
  if (!b || b.type !== 'firstAid') {
    backOnPath(v, v.aid?.from ?? v.tile);
    return;
  }
  const g = v.aid;
  if (g.phase === 'queue') {
    const c = careOf(ctx, b);
    const rank = Math.max(0, c.queue.indexOf(v.id));
    g.ready = walkStraight(v, queueSpot(b, rank), dt) && rank === 0;
  } else if (g.phase === 'leave') {
    if (walkRoute(v, v.route, dt)) backOnPath(v, firstAidOf(b).foot);
  }
}

// Every post, `dt` seconds (before the visitors): its nurse, its patient, its doors and its blind.
export function updateFirstAids(ctx, dt) {
  for (const b of ctx.builder.buildings.values()) if (b.type === 'firstAid') updatePost(ctx, b, dt);
}

function updatePost(ctx, b, dt) {
  const c = careOf(ctx, b);
  const p = c.patient ? visitorOf(ctx, c.patient) : null;
  // the entrance door open while someone walks through it: one in the queue on its way to the desk, or the patient going out
  c.doors.entry = c.phase === 'out' || c.queue.slice(0, 2).some((id, rank) => notAtSpot(b, visitorOf(ctx, id), rank)) ? 'open' : 'closed';
  const tick = () => (c.t -= dt) <= 0;
  switch (c.phase) {
    case 'idle': {
      const first = visitorOf(ctx, c.queue[0]);
      if (!first?.aid?.ready) return;
      c.queue.shift();
      c.patient = first.id;
      first.aid.phase = 'patient';
      Object.assign(c, { phase: 'fetch', route: [at(b, 'wait')] });
      return;
    }
    case 'fetch':
      if (!walkRoute(c.nurse, c.route, dt)) return;
      c.doors.room = 'open';
      Object.assign(c, { phase: 'openRoom', t: FIRSTAID_DOOR_SEC });
      return;
    case 'openRoom':
      if (!tick()) return;
      Object.assign(c, { phase: 'toRoom', route: [at(b, 'room'), at(b, 'approach')] });
      p.route = [at(b, 'room'), at(b, 'approach'), at(b, 'table')];
      return;
    case 'toRoom': {
      const nurse = walkRoute(c.nurse, c.route, dt);
      const patient = walkRoute(p, p.route, dt);
      if (!nurse || !patient) return;
      c.doors.room = 'closed';
      p.aid.pose = carePose(p);
      Object.assign(c, { phase: 'closeRoom', t: FIRSTAID_DOOR_SEC });
      return;
    }
    case 'closeRoom':
      if (!tick()) return;
      Object.assign(c, { phase: 'storeDown', t: FIRSTAID_STORE_SEC, store: 'down' });
      return;
    case 'storeDown':
      if (!tick()) return;
      p.aid.hidden = true;
      Object.assign(c, { phase: 'care', t: BALANCE.careSec });
      return;
    case 'care':
      if (!tick()) return;
      p.aid.hidden = false;
      Object.assign(c, { phase: 'storeUp', t: FIRSTAID_STORE_SEC, store: 'up' });
      return;
    case 'storeUp':
      if (!tick()) return;
      p.aid.pose = null;
      c.doors.room = 'open';
      Object.assign(c, { phase: 'openRoom2', t: FIRSTAID_DOOR_SEC });
      return;
    case 'openRoom2':
      if (!tick()) return;
      Object.assign(c, { phase: 'out', route: [at(b, 'room'), at(b, 'nurse')] });
      p.route = [at(b, 'approach'), at(b, 'room'), at(b, 'wait'), at(b, 'entry')];
      return;
    case 'out': {
      walkRoute(c.nurse, c.route, dt);
      if (p.route.length <= 2) c.doors.room = 'closed';
      if (!walkRoute(p, p.route, dt)) return;
      // out of the door: cured, happier, back to its visit
      p.hurt = null;
      p.satisfaction = Math.min(1, p.satisfaction + BALANCE.careBonus);
      p.aid.phase = 'leave';
      p.route = [at(b, 'access'), footPoint(b)];
      c.patient = null;
      c.doors.room = 'closed';
      c.phase = 'back';
      return;
    }
    default: // 'back'
      if (!c.route?.length) c.route = [at(b, 'nurse')];
      if (walkRoute(c.nurse, c.route, dt)) Object.assign(c, { phase: 'idle', route: null });
  }
}

// Whether a visitor in the queue is not yet at its spot (walking in through the door).
function notAtSpot(b, v, rank) {
  if (!v?.pos) return false;
  const s = queueSpot(b, rank);
  return Math.hypot(v.pos.x - s.x, v.pos.y - s.y) > 0.05;
}

// The tile to walk to: its foot, if it is a path (else nobody can go there).
export function firstAidTile(grid, b) {
  const f = firstAidOf(b).foot;
  return grid.inBounds(f.tx, f.ty) && grid.isPath(f.tx, f.ty) ? { ...f } : null;
}
