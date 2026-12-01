// The Petit Train: the running of the rame along its curve (src/sim/train-track.js buildCurve). Pure logic: no
// rendering. Re-exported by src/sim/train.js.
//
// run.s is the curve position (metres, in [0, length)) of the locomotive's FRONT axle; vehicle i's axles are at
// s - VEHICLES[i].axleFront and s - VEHICLES[i].axleRear. The rame stops at the quay with its front axle on
// STATION.stopS and starts each tour from there. run.lap: the metres run since the departure (the stop is when it
// reaches the curve's length); run.odo: the wheels' odometer (metres, kept modulo one wheel turn).
//
// The phases (run.phase, run.t = seconds in the phase):
//   'idle'       at the quay, doors closed: out of service, or just arrived. In service -> 'doors' (opening).
//   'doors'      the doors move toward run.doorsTo at 1 / trainDoorSec. Open -> 'unloading'. Closed -> 'departing'
//                (horn) when in service, else 'idle'.
//   'unloading'  the passengers get off, one every trainBoardSec (src/sim/train.js quayStep); once nobody is
//                aboard -> 'boarding'.
//   'boarding'   the queue gets on, one every trainBoardSec; readyToDepart -> 'doors' (closing). Out of service, those
//                aboard get off and the queue goes, then 'doors' (closing).
//   'departing'  the driver honks for DRIVER.hornSec, then 'running' (trainDeparted).
//   'running'    along the loop at targetSpeed; back on stopS -> 'idle' (trainArrived). Out of service, it still
//                finishes its lap (the builder keeps the track whole while it runs).
//   'toStation'  an alert: like 'running', without slowing down at the observation points.
//   'holding'    stopped on the track before an occupied level crossing (horn), back to the phase it came from once
//                the crossing is free.
// The doors are open (doorsOpen > 0) only in 'doors', 'unloading' and 'boarding'.
import { BALANCE } from '../config/balance.js';
import { STATION, VEHICLES, RAME, WHEEL_RADIUS, WHEELBASE_LOCO, DRIVER } from './train-model.js';
import { buildCurve, tileAtS, stationLayout } from './train-track.js';
import { quayStep, seenStep, alight, releaseQueue, dropGone } from './train.js';

const ON_TRACK = ['running', 'toStation', 'holding'];
const CROSSING_STOP_MARGIN = 0.25; // m between the nose and the edge of an occupied crossing, stopped
const CROSSING_COVER = 2; // m in front of the nose that a crossing counts as taken (crossingBusy)
const CURVE_AHEAD = 3; // m: trainCurveSpeed as soon as a bend is this close ahead
const EMERGENCY_BRAKE = 4; // x trainAccel: the most the rame can brake (a visitor stepping on a crossing late)
const ARRIVE_EPS = 0.01; // m

const same = (a, b) => a.tx === b.tx && a.ty === b.ty;
const mod = (x, L) => ((x % L) + L) % L;
// the distance forward along the loop from a to b
const fwd = (a, b, L) => mod(b - a, L);
// whether [x0, x0 + xl] meets the span [a, a + len] (both may wrap)
const meets = (x0, xl, a, len, L) => fwd(x0, a, L) <= xl || fwd(a, x0, L) <= len;

// ---------------------------------------------------------------- the curve of a circuit, cached

// Runs of s where key(s) stays the same, in curve order from s = 0: [{ k, a, len }]; the first and last are merged
// when they are the same (the loop wraps). Boundaries refined by bisection.
function runsOf(curve, key, eq) {
  const L = curve.length, step = 0.05;
  const out = [];
  let k = key(0), a = 0, prev = 0;
  for (let s = step; ; s += step) {
    const x = Math.min(s, L);
    if (x >= L) { out.push({ k, a, len: L - a }); break; }
    const kx = key(x);
    if (eq(kx, k)) { prev = x; continue; }
    let lo = prev, hi = x;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (eq(key(m), k)) lo = m; else hi = m;
    }
    out.push({ k, a, len: hi - a });
    k = kx; a = hi; prev = x;
  }
  if (out.length > 1 && eq(out[0].k, out[out.length - 1].k)) {
    const last = out.pop();
    out[0] = { k: out[0].k, a: last.a, len: last.len + out[0].len };
  }
  return out;
}

const cache = new WeakMap();

// { curve, tiles: [{ tx, ty, a, len }] (the tiles the curve crosses, in order), arcs: [{ a, len }] } or null.
function shapeOf(train) {
  const key = `${train.station.x0},${train.station.y0},${train.station.rot}|${train.tiles.map((c) => `${c.tx},${c.ty}`).join(';')}`;
  const hit = cache.get(train);
  if (hit && hit.key === key) return hit.shape;
  const curve = buildCurve(train);
  let shape = null;
  if (curve) {
    const tiles = runsOf(curve, (s) => tileAtS(curve, s), same).map((r) => ({ tx: r.k.tx, ty: r.k.ty, a: r.a, len: r.len }));
    const arcs = runsOf(curve, (s) => Math.sign(curve.at(s).curvature), (x, y) => x === y)
      .filter((r) => r.k !== 0).map((r) => ({ a: r.a, len: r.len }));
    shape = { curve, tiles, arcs };
  }
  cache.set(train, { key, shape });
  return shape;
}

// The zone where the rame slows down for an observation point: its tile and the track tiles on either side.
function viewZones(train, shape) {
  const { tiles, curve } = shape;
  const n = tiles.length;
  const out = [];
  for (const v of train.viewpoints) {
    const i = tiles.findIndex((c) => c.tx === v.tx && c.ty === v.ty);
    if (i < 0) continue;
    const p = tiles[(i - 1 + n) % n], q = tiles[(i + 1) % n];
    out.push({ a: p.a, len: fwd(p.a, q.a, curve.length) + q.len });
  }
  return out;
}

// The level crossings of the loop: its track tiles that are also paths.
function crossings(train, shape, grid) {
  const quay = stationLayout(train.station).quay;
  return shape.tiles.filter((c) => !quay.some((q) => same(q, c)) && grid.getTile(c.tx, c.ty)?.ground === 'path');
}

// Someone on the crossing, or stepping onto it.
function crossingOccupied(ctx, c) {
  for (const v of ctx.visitors ?? []) {
    if (['gone', 'arriving', 'toCar', 'queuing', 'riding'].includes(v.state)) continue;
    if (same(v.tile, c)) return true;
    const moving = v.pos.x !== v.tile.tx || v.pos.y !== v.tile.ty;
    if (moving && v.path?.[0] && same(v.path[0], c)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- speed

// { speed, stop }: the speed limit at s (see targetSpeed) and, before an occupied crossing, the distance the front
// axle may still run (else null). Every limit ahead is anticipated: v^2 = v_lim^2 + 2 a d.
function limits(train, shape, s, ctx) {
  const { curve } = shape;
  const L = curve.length, a = BALANCE.trainAccel, run = train.run;
  const brake = (vLim, d) => Math.sqrt(vLim * vLim + 2 * a * Math.max(0, d));
  let speed = BALANCE.trainSpeed, stop = null;
  // the bends: from CURVE_AHEAD before the front axle until the rear of the rame is out
  const tail = s - RAME.rear; // the rear of the rame (its body runs from there to the nose, s - RAME.nose)
  for (const z of shape.arcs) {
    if (meets(tail, RAME.rear + CURVE_AHEAD, z.a, z.len, L)) speed = Math.min(speed, BALANCE.trainCurveSpeed);
    else speed = Math.min(speed, brake(BALANCE.trainCurveSpeed, fwd(s + CURVE_AHEAD, z.a, L)));
  }
  // the observation points: from the front axle entering the zone until the rear leaves it (not on an alert)
  const phase = run.phase === 'holding' ? run.resume : run.phase;
  if (phase !== 'toStation') {
    for (const z of viewZones(train, shape)) {
      if (meets(tail, RAME.rear, z.a, z.len, L)) speed = Math.min(speed, BALANCE.trainViewSpeed);
      else speed = Math.min(speed, brake(BALANCE.trainViewSpeed, fwd(s, z.a, L)));
    }
  }
  // the stop at the quay, at the end of the lap
  if (ON_TRACK.includes(run.phase)) speed = Math.min(speed, brake(0, lapLeft(train, L)));
  // an occupied level crossing within trainCrossingLookAhead of the nose (one under the rame is already engaged)
  if (ctx?.grid) {
    const nose = s - RAME.nose;
    for (const c of crossings(train, shape, ctx.grid)) {
      if (meets(tail, nose - tail, c.a, c.len, L)) continue;
      const d = fwd(nose, c.a, L);
      if (d > BALANCE.trainCrossingLookAhead || !crossingOccupied(ctx, c)) continue;
      const left = Math.max(0, d - CROSSING_STOP_MARGIN);
      stop = stop === null ? left : Math.min(stop, left);
      speed = Math.min(speed, brake(0, left));
    }
  }
  return { speed, stop };
}

// The speed (m/s) the rame aims for with its front axle at s: the least of trainSpeed, trainCurveSpeed (a bend
// within CURVE_AHEAD m ahead, or under the rame), trainViewSpeed (an observation point's tile or a track tile next to
// it, under the rame), 0 before an occupied level crossing within trainCrossingLookAhead m, and the braking to stop
// right on stopS at the end of the lap; each one braked for ahead of time at trainAccel.
export function targetSpeed(train, curve, s, ctx) { // eslint-disable-line no-unused-vars
  const shape = shapeOf(train);
  return shape ? limits(train, shape, s, ctx).speed : 0;
}

function lapLeft(train, L) {
  const run = train.run;
  if (run.lap == null) run.lap = mod(run.s - STATION.stopS, L);
  return L - run.lap;
}

// ---------------------------------------------------------------- the pose of the rame

// Each vehicle: { name, x, y (its front axle on the curve, tiles), rear: { x, y } (its rear axle), dir (radians,
// from the rear axle toward the front one), wheelTurn (radians, the wheels' rotation for `dist` metres run) }; the
// locomotive also has `steer`: atan(WHEELBASE_LOCO x curvature) under its front axle (the renderer turns the inner
// and the outer wheel apart, Ackermann).
export function consistPose(curve, s, dist = s) {
  const wheelTurn = dist / WHEEL_RADIUS;
  return VEHICLES.map((v, i) => {
    const f = curve.at(s - v.axleFront), r = curve.at(s - v.axleRear);
    const out = { name: v.name, x: f.x, y: f.y, rear: { x: r.x, y: r.y }, dir: Math.atan2(f.y - r.y, f.x - r.x), wheelTurn };
    if (i === 0) out.steer = f.curvature === 0 ? 0 : Math.atan(WHEELBASE_LOCO * f.curvature);
    return out;
  });
}

// ---------------------------------------------------------------- level crossings

// Whether a part of a rame (from the rear of its last wagon to CROSSING_COVER m in front of its nose) covers the
// tile (tx, ty) of its track: a visitor does not step onto it.
export function crossingBusy(ctx, tx, ty) {
  if (!ctx?.trains) return false;
  const t = ctx.grid.getTile(tx, ty);
  const train = t?.track ? ctx.trains.get(t.track) : null;
  const shape = train ? shapeOf(train) : null;
  if (!shape) return false;
  const L = shape.curve.length, s = train.run.s;
  const tail = s - RAME.rear;
  const reach = s - RAME.nose + CROSSING_COVER;
  return shape.tiles.some((c) => c.tx === tx && c.ty === ty && meets(tail, reach - tail, c.a, c.len, L));
}

// ---------------------------------------------------------------- the phases

// Whether the rame at the quay may leave: full, or trainMaxWaitSec after the first passenger got on (never empty).
export function readyToDepart(train, ctx) { // eslint-disable-line no-unused-vars
  const run = train.run;
  if (!run.passengers.length) return false;
  if (run.passengers.length >= train.capacity) return true;
  return run.firstAt != null && run.t - run.firstAt >= BALANCE.trainMaxWaitSec;
}

function setPhase(run, phase) {
  run.phase = phase;
  run.t = 0;
}

function doors(run, to) {
  run.doorsTo = to;
  setPhase(run, 'doors');
}

// Advances every circuit of ctx.trains by dt seconds; pushes its events into `events`.
export function updateTrains(ctx, dt, events) {
  for (const train of ctx.trains?.values() ?? []) stepTrain(train, ctx, dt, events);
}

function stepTrain(train, ctx, dt, events) {
  const run = train.run;
  const shape = shapeOf(train);
  if (!shape) {
    // (no loop: the rame can only be at the quay, the builder keeps the track whole while it runs)
    if (!['idle', 'doors', 'unloading', 'boarding'].includes(run.phase)) {
      setPhase(run, 'idle');
      Object.assign(run, { s: STATION.stopS, speed: 0, doorsOpen: 0, lap: 0 });
    }
  }
  dropGone(train, ctx);
  run.t += dt;
  const inService = train.status === 'running';
  switch (run.phase) {
    case 'idle':
      if (inService && shape) doors(run, 1);
      break;
    case 'doors': {
      const to = run.doorsTo ?? 0;
      const step = dt / BALANCE.trainDoorSec;
      run.doorsOpen = to > run.doorsOpen ? Math.min(to, run.doorsOpen + step) : Math.max(to, run.doorsOpen - step);
      if (run.doorsOpen !== to) break;
      if (to === 1) setPhase(run, 'unloading');
      else if (inService && shape) {
        setPhase(run, 'departing');
        events.push({ type: 'trainHorn', id: train.id });
      } else setPhase(run, 'idle');
      break;
    }
    case 'unloading':
      if (quayStep(train, ctx, dt)) setPhase(run, 'boarding');
      break;
    case 'boarding':
      if (!inService || !shape) {
        // out of service: nobody stays aboard, nor waits
        const at = stationLayout(train.station).access;
        for (const id of [...run.passengers]) {
          const v = ctx.visitors?.find((x) => x.id === id);
          if (v) alight(train, v, at);
        }
        run.passengers = [];
        run.firstAt = null;
        releaseQueue(train, ctx);
        doors(run, 0);
        break;
      }
      quayStep(train, ctx, dt);
      if (readyToDepart(train, ctx)) doors(run, 0);
      break;
    case 'departing':
      if (run.t >= DRIVER.hornSec) {
        setPhase(run, 'running');
        Object.assign(run, { lap: 0, speed: 0, doorsOpen: 0 });
        events.push({ type: 'trainDeparted', id: train.id });
      }
      break;
    default:
      if (ON_TRACK.includes(run.phase) && shape) drive(train, shape, ctx, dt, events);
  }
}

function drive(train, shape, ctx, dt, events) {
  const run = train.run, L = shape.curve.length, a = BALANCE.trainAccel;
  if (ctx?.builder) seenStep(train, shape.curve, ctx, dt);
  const lim = limits(train, shape, run.s, ctx);
  run.speed = lim.speed >= run.speed
    ? Math.min(lim.speed, run.speed + a * dt)
    : Math.max(lim.speed, run.speed - EMERGENCY_BRAKE * a * dt);
  let ds = run.speed * dt;
  // stopped before an occupied crossing (never past the stop)
  if (lim.stop !== null && ds >= lim.stop - ARRIVE_EPS) {
    ds = lim.stop;
    run.speed = 0;
    if (run.phase !== 'holding') {
      run.resume = run.phase;
      setPhase(run, 'holding');
      events.push({ type: 'trainHorn', id: train.id });
    }
  } else if (run.phase === 'holding') {
    setPhase(run, run.resume ?? 'running');
    delete run.resume;
  }
  const left = lapLeft(train, L);
  if (ds >= left - ARRIVE_EPS) {
    // back at the quay
    Object.assign(run, { s: STATION.stopS, speed: 0, lap: 0 });
    run.odo = mod((run.odo ?? 0) + left, 2 * Math.PI * WHEEL_RADIUS);
    delete run.resume;
    setPhase(run, 'idle');
    events.push({ type: 'trainArrived', id: train.id });
    return;
  }
  run.s = mod(run.s + ds, L);
  run.lap += ds;
  run.odo = mod((run.odo ?? 0) + ds, 2 * Math.PI * WHEEL_RADIUS);
}
