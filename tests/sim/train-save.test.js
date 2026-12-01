import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { stationLayout } from '../../src/sim/train-track.js';
import { updateTrains } from '../../src/sim/train.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';

const OUT = [[14, 12], [15, 12], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16]];
const BACK = [[16, 16], [15, 16], [14, 16], [13, 16], [12, 16], [11, 16], [10, 16], [9, 16], [8, 16], [7, 16], [7, 15], [7, 14], [7, 13], [7, 12], [8, 12], [9, 12]];
const tr = (pts) => pts.map(([tx, ty]) => ({ tx, ty }));
const ACCESS = stationLayout({ x0: 10, y0: 12, rot: 0 }).access;
const DT = 0.05;
const roundTrip = (w) => deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));

// A world with a closed loop and two passengers in the middle of the tour.
function riding() {
  const w = new World(1);
  w.wallet.money = 100000;
  const b = w.builder;
  expect(b.placePath(ACCESS.tx, ACCESS.ty).ok).toBe(true);
  const id = b.placeStation(10, 12, 0).id;
  expect(b.extendTrack(id, tr(OUT)).ok).toBe(true);
  expect(b.extendTrack(id, tr(BACK)).ok).toBe(true);
  const train = b.trains.get(id);
  expect(train.status).toBe('running');
  const events = [];
  const vs = [0, 1].map(() => {
    const v = createVisitor(ACCESS);
    v.target = { kind: 'train', id, tile: { ...ACCESS } };
    w.visitors.push(v);
    return v;
  });
  for (let i = 0; i < 20000 && !(train.run.phase === 'running' && train.run.t > 30); i++) {
    updateTrains(w.ctx, DT, events);
    for (const v of w.visitors) updateVisitor(v, w.ctx, DT);
  }
  expect(train.run.phase).toBe('running');
  expect(train.run.passengers.length).toBe(2);
  return { w, train, vs };
}

describe('petit train: save', () => {
  it('keeps the circuit, the rame, the passengers and the grid marks', () => {
    const { w, train, vs } = riding();
    const w2 = roundTrip(w);
    const t2 = w2.builder.trains.get(train.id);
    expect(t2.tiles).toEqual(train.tiles);
    expect(t2.viewpoints).toEqual(train.viewpoints);
    expect(t2.capacity).toBe(train.capacity);
    expect(t2.ticketPrice).toBe(train.ticketPrice);
    expect(t2.run.phase).toBe('running');
    expect(t2.run.s).toBeCloseTo(train.run.s, 9);
    expect(t2.run.speed).toBeCloseTo(train.run.speed, 9);
    expect(t2.run.passengers).toEqual(train.run.passengers);
    expect(t2.driver).toEqual(train.driver);
    expect(t2.queue).toEqual(train.queue);
    expect(t2.stats).toEqual(train.stats);
    expect(t2.status).toBe('running');
    for (const v of vs) {
      const v2 = w2.visitors.find((x) => x.id === v.id);
      expect(v2.state).toBe('riding');
      expect(v2.ride).toEqual(v.ride);
    }
    for (const c of train.tiles) expect(w2.grid.getTile(c.tx, c.ty).track).toBe(train.id);
    for (const c of stationLayout(train.station).tiles) expect(w2.grid.getTile(c.tx, c.ty).occupant).toBe(train.id);
  });

  it('finishes its tour after a reload: the passengers get off', () => {
    const { w, train } = riding();
    const w2 = roundTrip(w);
    const t2 = w2.builder.trains.get(train.id);
    for (let i = 0; i < 200; i++) w2.tick(0.1);
    expect(t2.stats.length).toBe(1);
    // (got off: walking, or already on their way out of the park)
    for (const id of train.run.passengers) expect(['walking', 'leaving']).toContain(w2.visitors.find((v) => v.id === id)?.state);
    expect(t2.run.passengers).toEqual([]);
  });

  it('loads a save without trains', () => {
    const { w } = riding();
    const data = JSON.parse(JSON.stringify(serializeWorld(w)));
    delete data.builder.trains;
    expect(deserializeWorld(data).builder.trains.size).toBe(0);
  });

  it('loads a save whose passenger is no longer a visitor, and the tour ends', () => {
    const { w, train } = riding();
    const data = JSON.parse(JSON.stringify(serializeWorld(w)));
    data.visitors = data.visitors.filter((v) => v.id !== train.run.passengers[0]);
    const w2 = deserializeWorld(data);
    const t2 = w2.builder.trains.get(train.id);
    expect(() => { for (let i = 0; i < 200; i++) w2.tick(0.1); }).not.toThrow();
    expect(t2.stats.length).toBe(1);
    expect(t2.run.passengers).toEqual([]);
  });
});
