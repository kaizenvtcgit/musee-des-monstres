import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { createMonster } from '../../src/sim/monsters.js';
import { stationLayout } from '../../src/sim/train-track.js';
import { updateTrains, trainOption, trainValue } from '../../src/sim/train.js';
import { createVisitor, updateVisitor, scare } from '../../src/sim/visitors.js';

// The loop of tests/sim/train-run.test.js: station at (10, 12), rot 0 (quay y = 12, x 10..13); out east to x = 16,
// down to y = 16, back west to x = 7, up to y = 12. Its access tile is (11, 9).
const OUT = [[14, 12], [15, 12], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16]];
const BACK = [[16, 16], [15, 16], [14, 16], [13, 16], [12, 16], [11, 16], [10, 16], [9, 16], [8, 16], [7, 16], [7, 15], [7, 14], [7, 13], [7, 12], [8, 12], [9, 12]];
// A loop twice as long, far from everything: out east to x = 26, down to y = 22, back west to x = 7, up.
const LONG = [
  ...Array.from({ length: 13 }, (_, i) => [14 + i, 12]),
  ...Array.from({ length: 10 }, (_, i) => [26, 13 + i]),
  ...Array.from({ length: 19 }, (_, i) => [25 - i, 22]),
  ...Array.from({ length: 10 }, (_, i) => [7, 21 - i]),
  [8, 12], [9, 12],
];
const tr = (pts) => pts.map(([tx, ty]) => ({ tx, ty }));
const DT = 0.05;
const ST = stationLayout({ x0: 10, y0: 12, rot: 0 });
const ACCESS = ST.access;

function addMonster(w, encId, species = 'golem') {
  const m = createMonster(species);
  m.state = 'enclosed';
  m.enclosureId = encId;
  w.builder.enclosures.get(encId).monsterIds.push(m.id);
  w.monsters.set(m.id, m);
  return m;
}

// A world with the station, its loop and (by default) an enclosure with a golem along the east side, with an
// observation point in front of it.
function world({ long = false, enclosure = true, viewpoint = true } = {}) {
  const w = new World(1);
  w.wallet.money = 100000;
  const b = w.builder;
  expect(b.placePath(ACCESS.tx, ACCESS.ty).ok).toBe(true);
  const id = b.placeStation(10, 12, 0).id;
  if (long) expect(b.extendTrack(id, tr(LONG)).ok).toBe(true);
  else {
    expect(b.extendTrack(id, tr(OUT)).ok).toBe(true);
    expect(b.extendTrack(id, tr(BACK)).ok).toBe(true);
  }
  let encId = null, monster = null;
  if (enclosure) {
    // along the east side of the short loop, or 5 tiles away from anything of the long one
    const r = long ? b.placeEnclosure(31, 15, 33, 17, 'forest') : b.placeEnclosure(17, 13, 19, 15, 'forest');
    expect(r.ok).toBe(true);
    encId = r.id;
    w.builder.enclosures.get(encId).monsterIds = [];
    monster = addMonster(w, encId);
    if (viewpoint && !long) expect(b.placeViewpoint(16, 14).ok).toBe(true);
  }
  const train = b.trains.get(id);
  expect(train.status).toBe('running');
  return { w, b, train, encId, monster, events: [] };
}

function rider(w, train) {
  const v = createVisitor(ACCESS);
  v.target = { kind: 'train', id: train.id, tile: { ...ACCESS } };
  w.visitors.push(v);
  return v;
}

// One step of the trains then of the visitors; stops between the two (true) once `until()`.
function step(w, events, n = 1, until = null) {
  for (let i = 0; i < n; i++) {
    updateTrains(w.ctx, DT, events);
    if (until?.()) return true;
    for (const v of w.visitors) updateVisitor(v, w.ctx, DT);
    if (until?.()) return true;
  }
  return false;
}

// Runs until `until()` (at most `sec` seconds); the seconds it took, or null.
function runUntil(w, events, until, sec = 600) {
  for (let i = 0; i < sec / DT; i++) {
    if (step(w, events, 1, until)) return (i + 1) * DT;
  }
  return null;
}

// One whole tour with a single rider: its gain (from the tour's stats).
function tourGain(opts) {
  const { w, train, events } = world(opts);
  const v = rider(w, train);
  expect(runUntil(w, events, () => v.state === 'riding')).not.toBeNull();
  expect(runUntil(w, events, () => v.state === 'walking', 2000)).not.toBeNull();
  expect(train.stats.length).toBe(1);
  return train.stats[0].avgGain;
}

describe('petit train: the passengers', () => {
  it('queues on the access tile, boards (pays its ticket), rides and gets off', () => {
    const { w, train, events } = world();
    const v = rider(w, train);
    step(w, events);
    expect(v.state).toBe('queuing');
    expect(train.queue).toEqual([v.id]);
    const before = w.wallet.money;
    expect(runUntil(w, events, () => v.state === 'riding')).not.toBeNull();
    expect(w.wallet.money).toBe(before + train.ticketPrice);
    expect(train.queue).toEqual([]);
    expect(train.run.passengers).toEqual([v.id]);
    expect(v.ride).toMatchObject({ trainId: train.id, seat: 0, total: 0, bored: 0 });
    expect(v.rodeTrain).toBe(true);
    const sat = v.satisfaction;
    // it does not walk away nor age out while riding
    expect(runUntil(w, events, () => train.run.phase === 'running')).not.toBeNull();
    expect(v.state).toBe('riding');
    expect(runUntil(w, events, () => v.state !== 'riding', 2000)).not.toBeNull();
    expect(v.state).toBe('walking');
    expect(v.tile).toEqual(ACCESS);
    expect(v.target).toBeNull();
    expect(v.satisfaction).not.toBe(sat);
    expect(v.visited).toBe(1);
    expect(train.run.passengers).toEqual([]);
    expect(train.stats[0].riders).toBe(1);
    expect(train.stats[0].monstersSeen).toBe(1);
  });

  it('leaves at once when full (capacity 2, two in the queue)', () => {
    const { w, train, events } = world();
    train.capacity = 2;
    rider(w, train);
    rider(w, train);
    const t = runUntil(w, events, () => train.run.phase === 'departing');
    expect(t).not.toBeNull();
    expect(t).toBeLessThan(BALANCE.trainMaxWaitSec);
  });

  it('with one passenger, leaves trainMaxWaitSec after it got on', () => {
    const { w, train, events } = world();
    const v = rider(w, train);
    runUntil(w, events, () => v.state === 'riding');
    const t = runUntil(w, events, () => train.run.phase === 'doors' && train.run.doorsTo === 0);
    expect(t).toBeGreaterThanOrEqual(BALANCE.trainMaxWaitSec - 2 * DT);
    expect(t).toBeLessThan(BALANCE.trainMaxWaitSec + 1);
  });

  it('without a passenger, stays at the quay', () => {
    const { w, train, events } = world();
    step(w, events, (BALANCE.trainMaxWaitSec * 3) / DT);
    expect(['idle', 'doors', 'unloading', 'boarding']).toContain(train.run.phase);
    expect(train.run.lap ?? 0).toBe(0);
  });

  it('a short loop along an enclosure gives more than a long one far from everything (<= 0)', () => {
    const near = tourGain({});
    const far = tourGain({ long: true });
    expect(far).toBeLessThanOrEqual(0);
    expect(near).toBeGreaterThan(far);
    expect(near).toBeGreaterThan(0);
  });

  it('a monster hidden in its shelter is not seen', () => {
    const { w, train, encId, monster, events } = world();
    const hidden = addMonster(w, encId);
    hidden.shelter = 'inside';
    const v = rider(w, train);
    runUntil(w, events, () => v.state === 'riding');
    expect(runUntil(w, events, () => train.run.phase === 'unloading', 2000)).not.toBeNull();
    const seen = v.ride ? v.ride.seen : null;
    // still aboard right after the arrival (getting off takes trainBoardSec)
    expect(seen).not.toBeNull();
    expect(seen[monster.id]).toBeGreaterThan(BALANCE.trainSeenMinSec);
    expect(seen[hidden.id]).toBeUndefined();
  });

  it('the visitor value of the circuit and its option', () => {
    const { w, train } = world();
    const v = createVisitor({ tx: 11, ty: 8 });
    w.builder.placePath(11, 8);
    expect(trainValue(train, w.ctx)).toBeGreaterThan(0);
    const opt = trainOption(w.ctx, v);
    expect(opt.train).toBe(train);
    // (the ticket at its default price: the weight is the value; see tests/sim/train-final-fixes.test.js)
    expect(opt.w).toBeCloseTo(trainValue(train, w.ctx) * (BALANCE.trainTicketPrice / train.ticketPrice), 9);
    v.rodeTrain = true;
    expect(trainOption(w.ctx, v)).toBeNull();
    v.rodeTrain = false;
    train.queue = Array.from({ length: BALANCE.trainQueueMax }, (_, i) => `x${i}`);
    for (const id of train.queue) w.visitors.push({ ...createVisitor(ACCESS), id, state: 'queuing' });
    expect(trainOption(w.ctx, v)).toBeNull();
    train.queue = [];
    train.status = 'blocked';
    expect(trainOption(w.ctx, v)).toBeNull();
  });

  it('a visitor with nothing else to do may choose the train', () => {
    const { w, train, events } = world();
    w.ctx.rng = () => 0.999; // the last option: the train
    const v = createVisitor({ tx: 11, ty: 8 });
    w.builder.placePath(11, 8);
    w.visitors.push(v);
    step(w, events);
    expect(v.target).toMatchObject({ kind: 'train', id: train.id, tile: ACCESS });
  });

  it('ignores the ids of visitors who are gone', () => {
    const { w, train, events } = world();
    const a = rider(w, train);
    const b = rider(w, train);
    step(w, events);
    expect(train.queue).toEqual([a.id, b.id]);
    w.visitors.splice(w.visitors.indexOf(a), 1);
    train.run.passengers.push('nobody');
    expect(() => runUntil(w, events, () => b.state === 'riding')).not.toThrow();
    expect(b.state).toBe('riding');
    expect(() => runUntil(w, events, () => b.state === 'walking', 2000)).not.toThrow();
    expect(b.state).toBe('walking');
    expect(train.stats[0].riders).toBe(1);
  });

  it('a scared visitor leaves the queue; a rider is not scared', () => {
    const { w, train, events } = world();
    train.capacity = 1;
    const a = rider(w, train);
    const b = rider(w, train);
    runUntil(w, events, () => a.state === 'riding');
    expect(b.state).toBe('queuing');
    scare(a);
    expect(a.state).toBe('riding');
    scare(b);
    expect(b.state).toBe('fleeing');
    step(w, events);
    expect(train.queue).toEqual([]);
  });

  it('demolishing the station: the queue goes back walking, those aboard are put down on the access tile', () => {
    const { w, b, train, events } = world();
    train.capacity = 1;
    const riders = [rider(w, train), rider(w, train), rider(w, train), rider(w, train)];
    runUntil(w, events, () => riders[0].state === 'riding');
    const queued = riders.slice(1);
    expect(queued.every((v) => v.state === 'queuing')).toBe(true);
    expect(b.demolish(10, 12).ok).toBe(true);
    expect(b.trains.size).toBe(0);
    for (const v of riders) {
      expect(v.state).toBe('walking');
      expect(v.target?.kind).not.toBe('train');
      expect(v.ride ?? null).toBeNull();
    }
    expect(riders[0].tile).toEqual(ACCESS);
    expect(riders[0].pos).toEqual({ x: ACCESS.tx, y: ACCESS.ty });
    expect(() => step(w, events, 20)).not.toThrow();
  });

  it('demolishing the station: those aboard go to the park entrance when the access is no path any more', () => {
    const { w, b, train, events } = world();
    const v = rider(w, train);
    runUntil(w, events, () => v.state === 'riding');
    w.grid.setGround(ACCESS.tx, ACCESS.ty, 'grass');
    b.removeTrain(train.id);
    expect(v.state).toBe('walking');
    expect(v.tile).toEqual(w.entrance);
  });
});
