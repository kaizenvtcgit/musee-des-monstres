import { findPath } from '../../src/sim/pathfinding.js';
import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { createMonster } from '../../src/sim/monsters.js';
import { STATION } from '../../src/sim/train-model.js';
import { stationLayout, buildCurve, sOfTile, TILE_M } from '../../src/sim/train-track.js';
import { updateTrains, crossingBusy, trainOption, trainValue, rideGain } from '../../src/sim/train.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { hireKeeper, updateKeeper } from '../../src/sim/staff.js';
import { checkBridge } from '../../src/sim/bridge.js';

// The fixes of the final review of the Petit Train. The loops of tests/sim/train-run.test.js: station at (10, 12),
// rot 0 (quay y = 12, x 10..13, exit (14, 12)), access (11, 9). The short one: out east to x = 16, down to y = 16,
// back west to x = 7, up to y = 12. The long one: out east to x = 26, down to y = 22, back west to x = 7, up.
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

function world({ long = false, enclosure = false } = {}) {
  const w = new World(1);
  w.wallet.money = 1000000;
  const b = w.builder;
  expect(b.placePath(ACCESS.tx, ACCESS.ty).ok).toBe(true);
  const id = b.placeStation(10, 12, 0).id;
  if (long) expect(b.extendTrack(id, tr(LONG)).ok).toBe(true);
  else {
    expect(b.extendTrack(id, tr(OUT)).ok).toBe(true);
    expect(b.extendTrack(id, tr(BACK)).ok).toBe(true);
  }
  if (enclosure) {
    const r = b.placeEnclosure(17, 13, 19, 15, 'forest');
    expect(r.ok).toBe(true);
    const m = createMonster('golem');
    m.state = 'enclosed';
    m.enclosureId = r.id;
    b.enclosures.get(r.id).monsterIds = [m.id];
    w.monsters.set(m.id, m);
  }
  const train = b.trains.get(id);
  expect(train.status).toBe('running');
  return { w, b, train, curve: buildCurve(train), events: [] };
}

const steps = (w, events, n) => { for (let i = 0; i < n; i++) updateTrains(w.ctx, DT, events); };

function onTrack(train, curve, tile) {
  const r = train.run;
  r.phase = 'running';
  r.s = sOfTile(curve, tile);
  r.lap = r.s - STATION.stopS;
  r.speed = BALANCE.trainSpeed;
  train.driver.state = 'driving';
}

function escaped(w, tx, ty) {
  const m = createMonster('golem');
  m.state = 'escaped';
  m.tile = { tx, ty };
  m.pos = { x: tx, y: ty };
  w.monsters.set(m.id, m);
  return m;
}

function passenger(w, train, satisfaction = 0.6) {
  const v = createVisitor(ACCESS);
  v.state = 'riding';
  v.satisfaction = satisfaction;
  v.rodeTrain = true;
  v.ride = { trainId: train.id, seat: train.run.passengers.length, seen: {}, total: 0, bored: 0 };
  w.visitors.push(v);
  train.run.passengers.push(v.id);
  return v;
}

describe('fix 1: the level crossing on the quay exit tile', () => {
  it('is free while the rame stands at the quay: a visitor crosses within a few seconds', () => {
    const { w, train, events } = world();
    for (const [x, y] of [[14, 11], [14, 12], [14, 13]]) expect(w.builder.placePath(x, y).ok).toBe(true);
    train.run.phase = 'boarding';
    train.run.doorsOpen = 1;
    expect(crossingBusy(w.ctx, 14, 12)).toBe(false);
    // about to leave: the look-ahead margin counts again
    train.run.phase = 'departing';
    expect(crossingBusy(w.ctx, 14, 12)).toBe(true);
    train.run.phase = 'boarding';
    const v = createVisitor({ tx: 14, ty: 11 });
    v.target = { kind: 'enclosure', id: 'none', tile: { tx: 14, ty: 13 } };
    v.path = [{ tx: 14, ty: 12 }, { tx: 14, ty: 13 }];
    w.visitors.push(v);
    let crossed = false;
    for (let i = 0; i < 100 && !crossed; i++) {
      updateTrains(w.ctx, DT, events);
      updateVisitor(v, w.ctx, DT);
      crossed = v.tile.tx === 14 && v.tile.ty === 13;
    }
    expect(crossed).toBe(true);
  });
});

describe('fix 2: constructions and the circuit', () => {
  // the zipline (24, 15) -> (10, 15) inside the long loop: its tower covers (25, 13), the inside corner of the bend
  // (26, 12)
  const ZIP = [{ tx: 24, ty: 15 }, { tx: 10, ty: 15 }];

  it('a construction on the inside corner of a bend is refused while the rame runs (trackBusy)', () => {
    const { b, train, curve } = world({ long: true });
    onTrack(train, curve, { tx: 20, ty: 22 });
    expect(b.placeZipline(...ZIP)).toMatchObject({ ok: false, reason: 'trackBusy' });
    expect(b.ziplines.size).toBe(0);
  });

  it('at the quay it is built, and the circuit becomes impassable (trackCornerTooTight)', () => {
    const { b, train } = world({ long: true });
    expect(b.placeZipline(...ZIP).ok).toBe(true);
    expect(train.status).toBe('blocked');
    expect(train.bad[0]).toMatchObject({ tx: 26, ty: 12, reason: 'trackCornerTooTight' });
  });

  it('checkTrace: anything but grass, a path or the track on the inside corner of a bend is too tight', () => {
    const { b, train } = world({ long: true });
    b.grid.setOccupant(25, 13, 'somethingElse');
    b.refreshTrains();
    expect(train.status).toBe('blocked');
    expect(train.bad[0].reason).toBe('trackCornerTooTight');
    b.grid.setOccupant(25, 13, null);
    b.grid.setGround(25, 13, 'path');
    b.refreshTrains();
    expect(train.status).toBe('running');
  });

  it('the stairs of a bridge cannot stand on a level crossing (onTrack)', () => {
    const { b, train } = world();
    expect(b.placePath(12, 16).ok).toBe(true);
    expect(b.placeEnclosure(11, 17, 13, 19, 'forest').ok).toBe(true);
    const trace = [15, 16, 17, 18, 19, 20].map((ty) => ({ tx: 12, ty }));
    expect(checkBridge(b.grid, b, trace)).toMatchObject({ ok: false, reason: 'onTrack' });
    expect(b.placeBridge(trace)).toMatchObject({ ok: false, reason: 'onTrack' });
    expect(b.bridges.size).toBe(0);
    expect(train.status).toBe('running');
  });

  it('a tunnel under a basin along the track goes on under the track, its ramps beyond it', () => {
    const { w, b, train } = world();
    expect(b.placePath(12, 16).ok).toBe(true);
    expect(b.placeEnclosure(11, 17, 13, 19, 'water').ok).toBe(true);
    const r = b.placeTunnel({ tx: 12, ty: 15 }, { tx: 12, ty: 21 });
    expect(r.ok).toBe(true);
    const tun = b.tunnels.get(r.id);
    expect(tun.tube.some((c) => c.tx === 12 && c.ty === 16)).toBe(true); // under the track
    expect(tun.ramps.map((c) => `${c.tx},${c.ty}`).sort()).toEqual(['12,15', '12,20']);
    expect(w.grid.isCrossing(12, 16)).toBe(false);
    expect(train.status).toBe('running');
    // a visitor goes through, under the track and the basin
    expect(findPath(w.grid, { tx: 12, ty: 14 }, { tx: 12, ty: 21 })).not.toBeNull();
  });
});

describe('fixes 3 and 4: the ticket price and the value of the ride', () => {
  it('the choice weight is trainValue x (trainTicketPrice / ticketPrice): a dearer ticket, a lower weight', () => {
    const { w, train } = world({ enclosure: true });
    const v = createVisitor({ tx: 11, ty: 8 });
    w.builder.placePath(11, 8);
    const value = trainValue(train, w.ctx);
    expect(value).toBeGreaterThan(0);
    expect(trainOption(w.ctx, v).w).toBeCloseTo(value, 9);
    train.ticketPrice = 2 * BALANCE.trainTicketPrice;
    expect(trainOption(w.ctx, v).w).toBeCloseTo(value / 2, 9);
    train.ticketPrice = 0;
    expect(trainOption(w.ctx, v).w).toBeCloseTo(value * BALANCE.trainTicketPrice, 9);
  });

  it('a loop with nothing to see is not offered', () => {
    const { w, train } = world();
    expect(trainValue(train, w.ctx)).toBe(0);
    expect(trainOption(w.ctx, createVisitor(ACCESS))).toBeNull();
  });

  it('a boring ride never costs more than trainScare', () => {
    expect(rideGain({ seen: {}, total: 0, bored: 1e6 })).toBeCloseTo(-BALANCE.trainScare, 9);
    expect(rideGain({ seen: {}, total: 0, bored: 1 })).toBeCloseTo(-BALANCE.trainBoredomPerSec, 9);
  });
});

describe('fix 5: an alert that ends before the departure', () => {
  it('those who boarded stay aboard: back to boarding, no tour counted, then the departure', () => {
    const { w, train, events } = world();
    train.driver.state = 'driving';
    train.run.phase = 'boarding';
    train.run.doorsOpen = 1;
    train.run.firstAt = 0;
    const v = passenger(w, train, 0.6);
    const m = escaped(w, 11, 6);
    steps(w, events, 200);
    expect(train.run.phase).toBe('idle');
    expect(train.run.doorsOpen).toBe(0);
    m.state = 'stored';
    let back = false;
    for (let i = 0; i < 200 && !back; i++) {
      updateTrains(w.ctx, DT, events);
      expect(train.run.phase).not.toBe('unloading');
      back = train.run.phase === 'boarding';
    }
    expect(back).toBe(true);
    expect(v.state).toBe('riding');
    expect(train.stats).toEqual([]);
    expect(v.satisfaction).toBeCloseTo(0.6 - BALANCE.trainScare, 9);
    let left = false;
    for (let i = 0; i < (BALANCE.trainMaxWaitSec + 10) / DT && !left; i++) {
      updateTrains(w.ctx, DT, events);
      left = train.run.phase === 'running';
    }
    expect(left).toBe(true);
    expect(v.state).toBe('riding');
  });
});

describe('fix 6: the queue stands on its spots', () => {
  it('as soon as one joins it, and at every step (the rame away)', () => {
    const { w, train, curve, events } = world({ enclosure: true });
    onTrack(train, curve, { tx: 12, ty: 16 });
    const a = createVisitor(ACCESS), b = createVisitor(ACCESS);
    for (const v of [a, b]) {
      v.target = { kind: 'train', id: train.id, tile: { ...ACCESS } };
      w.visitors.push(v);
      updateVisitor(v, w.ctx, DT);
      expect(v.state).toBe('queuing');
    }
    expect(a.pos).toEqual(ST.queue[0]);
    expect(b.pos).toEqual(ST.queue[1]);
    a.state = 'walking';
    updateTrains(w.ctx, DT, events);
    expect(train.queue).toEqual([b.id]);
    expect(b.pos).toEqual(ST.queue[0]);
  });
});

describe('fix 7: no trainResumed when the alert drops because the circuit is out of service', () => {
  it('blocked during an alert: the alert ends silently', () => {
    const { w, train, curve, events } = world({ long: true });
    onTrack(train, curve, { tx: 26, ty: 15 });
    escaped(w, 20, 19);
    steps(w, events, 2);
    expect(train.status).toBe('suspended');
    train.status = 'blocked';
    steps(w, events, 2);
    expect(train.alert).toBe(false);
    expect(events.some((e) => e.type === 'trainResumed')).toBe(false);
  });
});

describe('fix 11: keepers on level crossings', () => {
  it('the rame waits for a keeper on a crossing', () => {
    const { w, train, curve, events } = world();
    for (const [x, y] of [[12, 15], [12, 16], [12, 17]]) expect(w.builder.placePath(x, y).ok).toBe(true);
    const c = { tx: 12, ty: 16 };
    const edge = sOfTile(curve, c) - TILE_M / 2;
    expect(hireKeeper(w.keepers, w.wallet, c).ok).toBe(true);
    const k = w.keepers[0];
    const r = train.run;
    r.phase = 'running';
    r.s = edge - 4 - 0.76;
    r.lap = r.s - STATION.stopS;
    r.speed = 0;
    steps(w, events, 300);
    expect(r.phase).toBe('holding');
    expect(r.s).toBeLessThanOrEqual(edge);
    k.tile = { tx: 12, ty: 15 };
    k.pos = { x: 12, y: 15 };
    steps(w, events, 200);
    expect(r.s).toBeGreaterThan(edge + TILE_M);
  });

  it('a keeper waits before a crossing the rame is on', () => {
    const { w, train, curve, events } = world();
    for (const [x, y] of [[12, 15], [12, 16], [12, 17]]) expect(w.builder.placePath(x, y).ok).toBe(true);
    const c = { tx: 12, ty: 16 };
    onTrack(train, curve, c);
    expect(hireKeeper(w.keepers, w.wallet, { tx: 12, ty: 15 }).ok).toBe(true);
    const k = w.keepers[0];
    k.path = [{ tx: 12, ty: 16 }, { tx: 12, ty: 17 }];
    updateKeeper(k, w.ctx, 0.5);
    expect(k.pos).toEqual({ x: 12, y: 15 });
    expect(k.path[0]).toEqual(c);
    let crossed = false;
    for (let i = 0; i < 400 && !crossed; i++) {
      updateTrains(w.ctx, 0.1, events);
      const busy = crossingBusy(w.ctx, 12, 16);
      const was = { ...k.pos };
      if (!k.path.length) k.path = [{ tx: 12, ty: 17 }];
      updateKeeper(k, w.ctx, 0.1);
      if (busy) expect(k.pos).toEqual(was);
      crossed = k.tile.tx === 12 && k.tile.ty === 17;
    }
    expect(crossed).toBe(true);
  });
});

describe('re-review A: a keeper never takes its post on the track', () => {
  it('a keeper looking after an enclosure beside a level crossing does not stand on it: the rame does its lap', () => {
    const { w, train, events } = world();
    const enc = w.builder.placeEnclosure(17, 13, 19, 15, 'forest');
    expect(enc.ok).toBe(true);
    expect(w.builder.placePath(16, 14).ok).toBe(true);
    expect(hireKeeper(w.keepers, w.wallet, { tx: 15, ty: 14 }).ok).toBe(true);
    const k = w.keepers[0];
    expect(w.assignKeeper(k.id, enc.id).ok).toBe(true);
    // the keeper settles at its post
    for (let i = 0; i < 300 / DT && k.careStatus !== 'watch'; i++) updateKeeper(k, w.ctx, DT);
    expect(k.careStatus).toBe('watch');
    expect(w.grid.getTile(k.tile.tx, k.tile.ty).track).toBeFalsy();
    train.driver.state = 'driving';
    train.run.phase = 'departing';
    let arrived = false;
    for (let i = 0; i < 300 / DT && !arrived; i++) {
      updateTrains(w.ctx, DT, events);
      updateKeeper(k, w.ctx, DT);
      arrived = events.some((e) => e.type === 'trainArrived');
    }
    expect(arrived).toBe(true);
  });
});

describe('re-review B: an alert during the unloading', () => {
  it('those who finished their lap still get off once it ends: no extra lap', () => {
    const { w, train, events } = world();
    train.driver.state = 'driving';
    train.run.phase = 'unloading';
    train.run.doorsOpen = 1;
    train.run.board = 0;
    const a = passenger(w, train), b = passenger(w, train);
    const m = escaped(w, 11, 6);
    steps(w, events, 200);
    expect(train.run.phase).toBe('idle');
    expect(train.run.doorsOpen).toBe(0);
    m.state = 'stored';
    let unloaded = false;
    for (let i = 0; i < 400 && !(a.state === 'walking' && b.state === 'walking'); i++) {
      updateTrains(w.ctx, DT, events);
      if (train.run.phase === 'unloading') unloaded = true;
      expect(['running', 'departing']).not.toContain(train.run.phase);
    }
    expect(unloaded).toBe(true);
    expect(a.state).toBe('walking');
    expect(b.state).toBe('walking');
    expect(train.run.passengers).toEqual([]);
  });

  it('the same when the alert catches the doors opening on arrival', () => {
    const { w, train, events } = world();
    train.driver.state = 'driving';
    train.run.phase = 'doors';
    train.run.doorsTo = 1;
    train.run.doorsOpen = 0.5;
    const a = passenger(w, train);
    const m = escaped(w, 11, 6);
    steps(w, events, 200);
    m.state = 'stored';
    for (let i = 0; i < 400 && a.state !== 'walking'; i++) {
      updateTrains(w.ctx, DT, events);
      expect(['running', 'departing']).not.toContain(train.run.phase);
    }
    expect(a.state).toBe('walking');
  });
});
