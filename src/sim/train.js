// The Petit Train: the circuit as an entity of the builder (builder.trains, built in src/sim/build.js): a station, its
// track (checked tile by tile, src/sim/train-track.js) and its observation points; and its passengers (the queue,
// boarding, what they see, getting off). The running of the rame is in src/sim/train-run.js (re-exported here).
import { BALANCE } from '../config/balance.js';
import { SEATS_TOTAL, STATION } from './train-model.js';
import { stationLayout, bendAt, checkTrace, isClosed } from './train-track.js';
import { rectsOf } from './enclosure.js';
import { findPath } from './pathfinding.js';
import { enclosureAppeal } from './visitors.js';

export { updateTrains, targetSpeed, consistPose, crossingBusy, readyToDepart } from './train-run.js';

// The circuit of a station placed at { x0, y0, rot }; `price` is what the station cost.
export function createTrain(id, station, price) {
  return {
    id,
    station: { x0: station.x0, y0: station.y0, rot: station.rot },
    tiles: [], // the track from the station's exit to its entry (the loop is the quay then these)
    viewpoints: [], // { tx, ty, price }: tiles of `tiles` where the rame slows down in front of an enclosure
    capacity: SEATS_TOTAL,
    ticketPrice: BALANCE.trainTicketPrice,
    price,
    queue: [],
    // the rame (src/sim/train-run.js): at the quay, its front axle on STATION.stopS
    run: { phase: 'idle', s: STATION.stopS, speed: 0, t: 0, passengers: [], doorsOpen: 0 },
    driver: { state: 'home', t: 0, x: 0, y: 0, horn: 0 },
    stats: [],
    status: 'incomplete',
    alert: false, // an escaped monster near it (src/sim/train-run.js): status 'suspended' while in service
    bad: [],
  };
}

// The station's tiles take the circuit's id as their occupant, the track tiles carry it as `track`.
export function markTrain(grid, train, on = true) {
  for (const c of stationLayout(train.station).tiles) if (grid.inBounds(c.tx, c.ty)) grid.setOccupant(c.tx, c.ty, on ? train.id : null);
  const loop = [...stationLayout(train.station).quay, ...train.tiles];
  const n = loop.length, q = n - train.tiles.length, closed = isClosed(train);
  train.tiles.forEach((c, i) => {
    if (!grid.inBounds(c.tx, c.ty)) return;
    // the way it runs on this tile: from its neighbours on the loop (none known after the free end: from the one before)
    const j = q + i, prev = loop[j - 1], next = closed || j < n - 1 ? loop[(j + 1) % n] : null;
    const ends = [prev, next].filter(Boolean);
    const axis = ends.every((e) => e.ty === c.ty) ? 'x' : ends.every((e) => e.tx === c.tx) ? 'y' : null;
    grid.setTrack(c.tx, c.ty, on ? train.id : null, axis);
  });
}

// The rame stands at the quay (nothing moves on the track): the circuit may be built on.
export const atQuay = (train) => ['idle', 'boarding', 'unloading', 'doors'].includes(train.run.phase);

// The tiles the circuit needs free: its track and the 4th tile (the inside corner) of each of its bends.
export function circuitTiles(train) {
  const out = track(train);
  const loop = [...stationLayout(train.station).quay, ...train.tiles];
  const n = loop.length;
  const closed = isClosed(train);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const b = bendAt(loop[(i - 1 + n) % n], loop[i], loop[(i + 1) % n]);
    if (b && !loop[i].tight) out.push(b.inner); // (a tight bend stays in its own tile)
  }
  return out;
}
const track = (train) => train.tiles.map((c) => ({ tx: c.tx, ty: c.ty }));

// Whether a tile of the track is a straight one (not a bend), with both neighbours known.
export function isStraightTile(train, i) {
  const loop = [...stationLayout(train.station).quay, ...train.tiles];
  const n = loop.length, j = stationLayout(train.station).quay.length + i;
  const closed = isClosed(train);
  if (!closed && j >= n - 1) return false;
  return !bendAt(loop[(j - 1 + n) % n], loop[j], loop[(j + 1) % n]);
}

// { status: 'incomplete' | 'blocked' | 'running' | 'suspended', bad: [{ tx, ty, reason }] }. Once the loop is closed
// its tiles are re-checked with the rules of checkTrace: what was built since (an enclosure on the inside of a
// bend...) blocks it. 'suspended': in service, but an escaped monster of `monsters` is near it (dangerTiles); the
// running of the rame (src/sim/train-run.js) checks that again at every step.
export function trainStatus(builder, train, monsters) {
  if (!isClosed(train)) return { status: 'incomplete', bad: [] };
  const r = checkTrace(builder.grid, builder, { station: train.station, tiles: [] }, train.tiles, { laid: true });
  if (r.ok) return { status: monsters && dangerTiles(train, { monsters }).size ? 'suspended' : 'running', bad: [] };
  return { status: 'blocked', bad: [{ tx: r.bad.tx, ty: r.bad.ty, reason: r.reason }] };
}

// The tiles of the track and of the station ('tx,ty') within trainDangerRadius tiles of an escaped monster of
// ctx.monsters.
export function dangerTiles(train, ctx) {
  const out = new Set();
  const R = BALANCE.trainDangerRadius;
  const free = [...(ctx.monsters?.values() ?? [])].filter((m) => m.state === 'escaped' && m.tile);
  if (!free.length) return out;
  for (const c of [...stationLayout(train.station).tiles, ...train.tiles]) {
    if (free.some((m) => Math.hypot(m.tile.tx - c.tx, m.tile.ty - c.ty) <= R)) out.add(`${c.tx},${c.ty}`);
  }
  return out;
}

// ---------------------------------------------------------------- the passengers
//
// A visitor whose target is the train ({ kind: 'train', id, tile: access }) queues on the access tile of the station
// (v.state 'queuing', its id in train.queue), boards one by one in 'boarding' (pays train.ticketPrice, v.state
// 'riding', v.ride), sees the enclosures along the loop (seenStep) and gets off in 'unloading' (alight). The ids of
// train.queue and run.passengers whose visitor is gone (or no longer queuing / riding) are dropped (prune).

const visitorsById = (ctx) => new Map((ctx.visitors ?? []).map((v) => [v.id, v]));
const loopTiles = (train) => [...stationLayout(train.station).quay, ...train.tiles];

// The distance (tiles) from the point (x, y) to the nearest tile of the enclosure.
function distToEnclosure(e, x, y) {
  let best = Infinity;
  for (const r of rectsOf(e)) {
    const dx = Math.max(r.x0 - x, 0, x - r.x1), dy = Math.max(r.y0 - y, 0, y - r.y1);
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

// The value of the circuit for the visitors: the sum of the appeal of the enclosures within trainViewRadius tiles
// of a tile of its loop.
export function trainValue(train, ctx) {
  const R = BALANCE.trainViewRadius, loop = loopTiles(train);
  let total = 0;
  for (const e of ctx.builder.enclosures.values()) {
    if (!loop.some((c) => distToEnclosure(e, c.tx, c.ty) <= R)) continue;
    total += enclosureAppeal(e, ctx) ?? 0;
  }
  return total;
}

// The circuit as a destination of chooseTarget: { train, w } or null. In service, with something to see (trainValue
// > 0), its queue not full, its access tile a path reachable from the visitor `v` (who takes it only once). Its
// weight: trainValue x trainTicketPrice / ticketPrice (a dearer ticket, fewer takers).
export function trainOption(ctx, v = null) {
  if (v?.rodeTrain) return null;
  const byId = visitorsById(ctx);
  for (const train of (ctx.trains ?? ctx.builder.trains).values()) {
    if (train.status !== 'running') continue;
    prune(train, byId);
    if (train.queue.length >= BALANCE.trainQueueMax) continue;
    const access = stationLayout(train.station).access;
    if (ctx.grid.getTile(access.tx, access.ty)?.ground !== 'path') continue;
    const value = trainValue(train, ctx);
    if (!(value > 0)) continue;
    if (v && !findPath(ctx.grid, v.tile, access)) continue;
    return { train, w: value * (BALANCE.trainTicketPrice / Math.max(1, train.ticketPrice)) };
  }
  return null;
}

// A visitor arriving on the access tile queues: false when the circuit is gone, out of service or its queue full.
export function joinQueue(train, v) {
  if (!train || train.status !== 'running' || train.queue.length >= BALANCE.trainQueueMax) return false;
  const access = stationLayout(train.station).access;
  if (v.tile.tx !== access.tx || v.tile.ty !== access.ty) return false;
  v.state = 'queuing';
  v.path = null;
  if (!train.queue.includes(v.id)) train.queue.push(v.id);
  const p = queueSpot(train, train.queue.indexOf(v.id));
  v.pos = { x: p.x, y: p.y };
  return true;
}

// Drops the ids of the queue and of the passengers whose visitor is gone (or no longer queuing / riding).
export function dropGone(train, ctx) {
  if (train.queue.length || train.run.passengers.length) prune(train, visitorsById(ctx));
}
function prune(train, byId) {
  train.queue = train.queue.filter((id) => byId.get(id)?.state === 'queuing');
  train.run.passengers = train.run.passengers.filter((id) => byId.get(id)?.state === 'riding');
}

// The queue stands on the station's queue spots (the first ones; the others on the access tile): as one joins it
// (joinQueue) and at every step of the circuit (src/sim/train-run.js, through placeQueueOf).
function queueSpot(train, i) {
  const st = stationLayout(train.station);
  return st.queue[i] ?? { x: st.access.tx, y: st.access.ty };
}
function placeQueue(train, byId) {
  train.queue.forEach((id, i) => {
    const v = byId.get(id);
    if (!v) return;
    const p = queueSpot(train, i);
    v.pos = { x: p.x, y: p.y };
  });
}
export function placeQueueOf(train, ctx) {
  if (train.queue.length) placeQueue(train, visitorsById(ctx));
}

// The first of the queue gets on: it pays its ticket and takes the next seat. (Its tile stays the access tile.)
function board(train, v, ctx) {
  const run = train.run;
  train.queue.splice(train.queue.indexOf(v.id), 1);
  ctx.wallet?.earn(train.ticketPrice);
  v.ride = { trainId: train.id, seat: run.passengers.length, seen: {}, total: 0, bored: 0 };
  v.state = 'riding';
  v.rodeTrain = true;
  v.path = null;
  const a = stationLayout(train.station).access;
  v.pos = { x: a.tx, y: a.ty };
  v.tile = { tx: a.tx, ty: a.ty };
  run.passengers.push(v.id);
  if (run.firstAt == null) run.firstAt = run.t;
}

// The satisfaction a passenger gains getting off (negative when it was mostly bored, never below -trainScare).
export function rideGain(ride) {
  const gain = BALANCE.trainSatisfaction * Math.min(1, ride.total / BALANCE.trainSeenCap) - BALANCE.trainBoredomPerSec * ride.bored;
  return Math.max(-BALANCE.trainScare, gain);
}

// A passenger gets off: its gain, one visit more, on foot again from the tile `at`, with no target. Counted in the
// tour being unloaded (run.tour), when there is one.
export function alight(train, v, at) {
  const run = train.run;
  const ride = v.ride ?? { seen: {}, total: 0, bored: 0 };
  const gain = rideGain(ride);
  v.satisfaction = Math.min(1, Math.max(0, v.satisfaction + gain));
  v.visited++;
  Object.assign(v, { state: 'walking', target: null, path: null, ride: null });
  v.pos = { x: at.tx, y: at.ty };
  v.tile = { tx: at.tx, ty: at.ty };
  run.passengers = run.passengers.filter((id) => id !== v.id);
  if (run.tour) {
    run.tour.riders++;
    run.tour.gain += gain;
    for (const [id, sec] of Object.entries(ride.seen)) if (sec >= BALANCE.trainSeenMinSec) run.tour.seen.push(id);
  }
}

// The rame at the quay, doors open: in 'unloading' the passengers get off, in 'boarding' the queue gets on, one every
// trainBoardSec (src/sim/train-run.js). True once nobody is left aboard to get off.
export function quayStep(train, ctx, dt) {
  const run = train.run;
  const byId = visitorsById(ctx);
  prune(train, byId);
  run.board = (run.board ?? 0) + dt;
  if (run.phase === 'unloading') {
    const at = stationLayout(train.station).access;
    while (run.passengers.length && run.board >= BALANCE.trainBoardSec) {
      run.board -= BALANCE.trainBoardSec;
      if (!run.tour) run.tour = { riders: 0, gain: 0, seen: [] };
      alight(train, byId.get(run.passengers[0]), at);
    }
    placeQueue(train, byId);
    if (run.passengers.length) return false;
    endTour(train);
    run.board = 0;
    run.firstAt = null;
    return true;
  }
  if (run.phase === 'boarding') {
    while (train.queue.length && run.passengers.length < Math.min(train.capacity, SEATS_TOTAL) && run.board >= BALANCE.trainBoardSec) {
      run.board -= BALANCE.trainBoardSec;
      board(train, byId.get(train.queue[0]), ctx);
    }
    // (with nobody to take on, the next one gets on trainBoardSec after it reached the queue, at most)
    run.board = Math.min(run.board, BALANCE.trainBoardSec);
    placeQueue(train, byId);
  }
  return !run.passengers.length;
}

// The stats of the tour just unloaded: { riders, monstersSeen, avgGain }, the newest first, trainStatsKept of them.
function endTour(train) {
  const tour = train.run.tour;
  train.run.tour = null;
  if (!tour?.riders) return;
  train.stats.unshift({ riders: tour.riders, monstersSeen: new Set(tour.seen).size, avgGain: tour.gain / tour.riders });
  train.stats.length = Math.min(train.stats.length, BALANCE.trainStatsKept);
}

// What the passengers see during dt (the rame on the track): each enclosure with a tile within trainViewRadius tiles
// of the locomotive, at d tiles, adds its appeal x (1 - d / (trainViewRadius + 1)) x dt to their total, and each of
// its monsters on show (not hidden in its shelter) dt to their `seen`; with no enclosure in view they are bored.
export function seenStep(train, curve, ctx, dt) {
  const run = train.run;
  if (!run.passengers.length) return;
  const R = BALANCE.trainViewRadius;
  const p = curve.at(run.s);
  let total = 0, inView = false;
  const seen = [];
  for (const e of ctx.builder.enclosures.values()) {
    const d = distToEnclosure(e, p.x, p.y);
    if (d > R) continue;
    const a = enclosureAppeal(e, ctx);
    if (a === null) continue;
    inView = true;
    total += a * (1 - d / (R + 1)) * dt;
    for (const id of e.monsterIds) {
      const m = ctx.monsters.get(id);
      if (m && m.state === 'enclosed' && m.shelter !== 'inside') seen.push(id);
    }
  }
  const byId = visitorsById(ctx);
  for (const id of run.passengers) {
    const ride = byId.get(id)?.ride;
    if (!ride) continue;
    if (!inView) ride.bored += dt;
    ride.total += total;
    for (const m of seen) ride.seen[m] = (ride.seen[m] ?? 0) + dt;
  }
}

// The queue goes: back on foot on the access tile, with no target.
export function releaseQueue(train, ctx) {
  const byId = visitorsById(ctx);
  for (const id of train.queue) {
    const v = byId.get(id);
    if (v?.state !== 'queuing') continue;
    Object.assign(v, { state: 'walking', target: null, path: null });
    v.pos = { x: v.tile.tx, y: v.tile.ty };
  }
  train.queue = [];
}

// The circuit taken down (src/sim/build.js removeTrain, the rame at the quay): the queue goes back on foot with no
// target, those aboard get off on the access tile (at the park entrance when it is no free path any more), and those
// on their way to it forget it.
export function releaseTrain(train, ctx) {
  const byId = visitorsById(ctx);
  const access = stationLayout(train.station).access;
  const t = ctx.grid.getTile(access.tx, access.ty);
  const at = t?.ground === 'path' && t.occupant === null ? access : ctx.entrance;
  releaseQueue(train, ctx);
  for (const id of [...train.run.passengers]) {
    const v = byId.get(id);
    if (v?.state === 'riding') alight(train, v, at);
  }
  train.run.passengers = [];
  for (const v of ctx.visitors ?? []) {
    if (v.target?.kind === 'train' && v.target.id === train.id) Object.assign(v, { target: null, path: null });
  }
}
