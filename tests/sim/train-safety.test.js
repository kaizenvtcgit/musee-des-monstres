import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { createMonster } from '../../src/sim/monsters.js';
import { STATION, DRIVER } from '../../src/sim/train-model.js';
import { stationLayout, buildCurve, sOfTile, tileAtS } from '../../src/sim/train-track.js';
import { updateTrains, dangerTiles, trainStatus } from '../../src/sim/train.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';

// The loops of tests/sim/train-riders.test.js: station at (10, 12), rot 0 (quay y = 12, x 10..13), access (11, 9).
// The long one: out east to x = 26, down to y = 22, back west to x = 7, up to y = 12.
const OUT = [[14, 12], [15, 12], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16]];
const BACK = [[16, 16], [15, 16], [14, 16], [13, 16], [12, 16], [11, 16], [10, 16], [9, 16], [8, 16], [7, 16], [7, 15], [7, 14], [7, 13], [7, 12], [8, 12], [9, 12]];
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

function world({ long = true, viewpoint = false } = {}) {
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
  if (viewpoint) {
    // on the west side of the long loop
    expect(b.placeEnclosure(4, 15, 6, 17, 'forest').ok).toBe(true);
    expect(b.placeViewpoint(7, 16).ok).toBe(true);
  }
  const train = b.trains.get(id);
  expect(train.status).toBe('running');
  return { w, b, train, curve: buildCurve(train), events: [] };
}

function escaped(w, tx, ty) {
  const m = createMonster('golem');
  m.state = 'escaped';
  m.tile = { tx, ty };
  m.pos = { x: tx, y: ty };
  w.monsters.set(m.id, m);
  return m;
}

// A visitor already aboard.
function passenger(w, train, satisfaction = 0.6) {
  const v = createVisitor(ACCESS);
  v.state = 'riding';
  v.satisfaction = satisfaction;
  v.ride = { trainId: train.id, seat: train.run.passengers.length, seen: {}, total: 0, bored: 0 };
  w.visitors.push(v);
  train.run.passengers.push(v.id);
  return v;
}

// The rame on the track, its front axle on the centre of `tile`, at full speed, driver at the wheel.
function onTrack(train, curve, tile, speed = BALANCE.trainSpeed) {
  const r = train.run;
  r.phase = 'running';
  r.s = sOfTile(curve, tile);
  r.lap = r.s - STATION.stopS;
  r.speed = speed;
  train.driver.state = 'driving';
}

const steps = (w, events, n) => { for (let i = 0; i < n; i++) updateTrains(w.ctx, DT, events); };

describe('petit train: the danger zone', () => {
  it('dangerTiles: the track and station tiles within trainDangerRadius of an escaped monster', () => {
    const { w, train } = world();
    expect(dangerTiles(train, w.ctx).size).toBe(0);
    const m = escaped(w, 29, 14);
    const d = dangerTiles(train, w.ctx);
    expect(d.has('26,14')).toBe(true);
    expect(d.has('26,12')).toBe(true);
    expect(d.has('26,19')).toBe(false);
    expect(d.has('20,22')).toBe(false);
    for (const k of d) {
      const [x, y] = k.split(',').map(Number);
      expect(Math.hypot(x - 29, y - 14)).toBeLessThanOrEqual(BALANCE.trainDangerRadius);
    }
    // the station too
    m.tile = { tx: 11, ty: 7 };
    expect(dangerTiles(train, w.ctx).has('11,10')).toBe(true);
    // an enclosed monster is no danger
    m.state = 'enclosed';
    expect(dangerTiles(train, w.ctx).size).toBe(0);
  });

  it('trainStatus: suspended while an escaped monster is near the circuit', () => {
    const { w, b, train } = world();
    escaped(w, 29, 14);
    expect(trainStatus(b, train, w.monsters).status).toBe('suspended');
    expect(trainStatus(b, train, null).status).toBe('running');
  });
});

describe('petit train: the alert', () => {
  it('a danger ahead: it brakes at trainAccel and holds; the monster caught, it goes on', () => {
    const { w, train, curve, events } = world();
    onTrack(train, curve, { tx: 26, ty: 15 }, 1); // (under the trainCurveSpeed of the bend behind)
    const m = escaped(w, 20, 19);
    let prev = train.run.speed;
    updateTrains(w.ctx, DT, events);
    expect(train.status).toBe('suspended');
    expect(events.filter((e) => e.type === 'trainSuspended' && e.id === train.id)).toHaveLength(1);
    expect(train.run.phase).toBe('holding');
    expect(train.run.speed).toBeCloseTo(prev - BALANCE.trainAccel * DT, 9);
    for (let i = 0; i < 200; i++) {
      prev = train.run.speed;
      updateTrains(w.ctx, DT, events);
      expect(train.run.phase).toBe('holding');
      expect(prev - train.run.speed).toBeLessThanOrEqual(BALANCE.trainAccel * DT + 1e-9);
    }
    expect(train.run.speed).toBe(0);
    expect(train.run.doorsOpen).toBe(0);
    const s = train.run.s;
    steps(w, events, 100);
    expect(train.run.s).toBe(s);
    expect(events.filter((e) => e.type === 'trainSuspended')).toHaveLength(1);
    m.state = 'stored';
    steps(w, events, 40);
    expect(train.status).toBe('running');
    expect(events.filter((e) => e.type === 'trainResumed' && e.id === train.id)).toHaveLength(1);
    expect(train.run.phase).toBe('running');
    expect(train.run.s).toBeGreaterThan(s);
  });

  it('a danger behind: toStation without slowing at the observation points, doors closed at the quay until it ends', () => {
    const { w, train, curve, events } = world({ viewpoint: true });
    onTrack(train, curve, { tx: 20, ty: 22 });
    const v = passenger(w, train);
    const m = escaped(w, 29, 14);
    updateTrains(w.ctx, DT, events);
    expect(train.run.phase).toBe('toStation');
    let atView = 0, arrived = false;
    for (let i = 0; i < 4000 && !arrived; i++) {
      updateTrains(w.ctx, DT, events);
      const r = train.run;
      if (r.phase === 'toStation') {
        const t = tileAtS(curve, r.s);
        if (t.tx === 7 && t.ty === 16) atView = Math.max(atView, r.speed);
      }
      arrived = r.phase === 'idle';
    }
    expect(arrived).toBe(true);
    expect(atView).toBeGreaterThan(BALANCE.trainViewSpeed + 0.5);
    expect(train.run.s).toBeCloseTo(STATION.stopS, 6);
    for (let i = 0; i < 400; i++) {
      updateTrains(w.ctx, DT, events);
      expect(train.run.doorsOpen).toBe(0);
      expect(train.run.phase).toBe('idle');
    }
    expect(v.state).toBe('riding');
    m.state = 'stored';
    let off = false;
    for (let i = 0; i < 400 && !off; i++) {
      updateTrains(w.ctx, DT, events);
      off = v.state === 'walking';
    }
    expect(off).toBe(true);
    expect(train.run.doorsOpen).toBe(1);
  });

  it('no departure during the alert, even full; the queue stays', () => {
    const { w, train, events } = world();
    train.driver.state = 'driving';
    train.run.phase = 'boarding';
    train.run.doorsOpen = 1;
    for (let i = 0; i < train.capacity; i++) passenger(w, train);
    const q = createVisitor(ACCESS);
    q.state = 'queuing';
    q.target = { kind: 'train', id: train.id, tile: { ...ACCESS } };
    w.visitors.push(q);
    train.queue.push(q.id);
    escaped(w, 11, 6);
    for (let i = 0; i < 2000; i++) {
      updateTrains(w.ctx, DT, events);
      expect(['boarding', 'doors', 'idle']).toContain(train.run.phase);
    }
    expect(train.run.phase).toBe('idle');
    expect(train.run.doorsOpen).toBe(0);
    expect(train.run.passengers).toHaveLength(train.capacity);
    expect(train.queue).toEqual([q.id]);
    expect(q.state).toBe('queuing');
    expect(events.some((e) => e.type === 'trainDeparted')).toBe(false);
  });

  it('the passengers lose trainScare exactly once per alert', () => {
    const { w, train, curve, events } = world();
    onTrack(train, curve, { tx: 26, ty: 15 });
    const v = passenger(w, train, 0.6);
    const m = escaped(w, 20, 19);
    steps(w, events, 100);
    expect(v.satisfaction).toBeCloseTo(0.6 - BALANCE.trainScare, 9);
    m.state = 'stored';
    steps(w, events, 2);
    expect(v.satisfaction).toBeCloseTo(0.6 - BALANCE.trainScare, 9);
    m.state = 'escaped';
    steps(w, events, 100);
    expect(v.satisfaction).toBeCloseTo(0.6 - 2 * BALANCE.trainScare, 9);
    expect(events.filter((e) => e.type === 'trainSuspended')).toHaveLength(2);
    expect(events.filter((e) => e.type === 'trainResumed')).toHaveLength(1);
  });
});

describe('petit train: out of service at the quay', () => {
  it('idle with passengers and a queue: they get off and the queue goes', () => {
    const { w, train, events } = world({ long: false });
    train.status = 'blocked';
    const v = passenger(w, train);
    const q = createVisitor(ACCESS);
    q.state = 'queuing';
    q.target = { kind: 'train', id: train.id, tile: { ...ACCESS } };
    w.visitors.push(q);
    train.queue.push(q.id);
    steps(w, events, 400);
    expect(v.state).toBe('walking');
    expect(q.state).toBe('walking');
    expect(train.queue).toEqual([]);
    expect(train.run.passengers).toEqual([]);
    expect(train.run.phase).toBe('idle');
    expect(train.run.doorsOpen).toBe(0);
  });

  it('boarding with passengers and a queue: they get off and the queue goes', () => {
    const { w, train, events } = world({ long: false });
    train.run.phase = 'boarding';
    train.run.doorsOpen = 1;
    const v = passenger(w, train);
    const q = createVisitor(ACCESS);
    q.state = 'queuing';
    q.target = { kind: 'train', id: train.id, tile: { ...ACCESS } };
    w.visitors.push(q);
    train.queue.push(q.id);
    train.status = 'incomplete';
    steps(w, events, 200);
    expect(v.state).toBe('walking');
    expect(q.state).toBe('walking');
    expect(train.queue).toEqual([]);
    expect(train.run.phase).toBe('idle');
    expect(train.run.doorsOpen).toBe(0);
  });
});

describe('petit train: the driver', () => {
  it('comes out, gets in, drives (first departure only then), and goes home once out of service at the quay', () => {
    const { w, train, events } = world({ long: false });
    const d = train.driver;
    expect(d.state).toBe('home');
    const v = createVisitor(ACCESS);
    v.target = { kind: 'train', id: train.id, tile: { ...ACCESS } };
    w.visitors.push(v);
    const seen = [];
    const maxStep = (DRIVER.walkSpeed * DT) / 2.5 + 1e-9;
    let departedIn = null;
    for (let i = 0; i < 4000 && departedIn === null; i++) {
      const x = d.x, y = d.y, was = d.state;
      updateTrains(w.ctx, DT, events);
      updateVisitor(v, w.ctx, DT);
      if (was === 'walkingOut' && d.state === 'walkingOut') expect(Math.hypot(d.x - x, d.y - y)).toBeLessThanOrEqual(maxStep);
      if (seen[seen.length - 1] !== d.state) seen.push(d.state);
      if (train.run.phase === 'departing') departedIn = d.state;
      if (d.state !== 'driving') expect(train.run.phase).not.toBe('departing');
    }
    expect(seen).toEqual(['walkingOut', 'entering', 'driving']);
    expect(departedIn).toBe('driving');
    // a horn: driver.horn counts Honking_Horn down
    expect(d.horn).toBeGreaterThan(0);
    expect(d.horn).toBeLessThanOrEqual(DRIVER.hornSec);
    // out of service on the way: it stays at the wheel until the rame is back at the quay
    train.status = 'blocked';
    const after = [];
    for (let i = 0; i < 8000; i++) {
      const atQuay = ['idle', 'doors', 'unloading', 'boarding'].includes(train.run.phase);
      updateTrains(w.ctx, DT, events);
      updateVisitor(v, w.ctx, DT);
      if (!atQuay && d.state !== 'driving') throw new Error(`driver ${d.state} off the quay`);
      if (after[after.length - 1] !== d.state) after.push(d.state);
      if (d.state === 'home') break;
    }
    expect(after).toEqual(['driving', 'exiting', 'walkingIn', 'home']);
    // home: one tile inside the station from its access tile
    expect(d.x).toBeCloseTo(ACCESS.tx, 6);
    expect(d.y).toBeCloseTo(ACCESS.ty + 1, 6);
  });

  it('stays at the wheel during an alert', () => {
    const { w, train, curve, events } = world();
    onTrack(train, curve, { tx: 26, ty: 15 });
    escaped(w, 20, 19);
    steps(w, events, 200);
    expect(train.status).toBe('suspended');
    expect(train.driver.state).toBe('driving');
  });
});
