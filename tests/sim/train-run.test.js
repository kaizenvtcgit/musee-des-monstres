import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { STATION, VEHICLES } from '../../src/sim/train-model.js';
import { stationLayout, buildCurve, tileAtS, sOfTile, TILE_M } from '../../src/sim/train-track.js';
import { updateTrains, consistPose, crossingBusy, targetSpeed } from '../../src/sim/train.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';

// The loop of tests/sim/train-build.test.js: station at (10, 12), rot 0 (quay y = 12, x 10..13, heading +x); out
// east to x = 16, down to y = 16, back west to x = 7, up to y = 12, entry (9, 12). Bends (16,12) (16,16) (7,16) (7,12).
const OUT = [[14, 12], [15, 12], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16]];
const BACK = [[16, 16], [15, 16], [14, 16], [13, 16], [12, 16], [11, 16], [10, 16], [9, 16], [8, 16], [7, 16], [7, 15], [7, 14], [7, 13], [7, 12], [8, 12], [9, 12]];
const INNERS = [[15, 13], [15, 15], [8, 15], [8, 13]];
const BENDS = [[16, 12], [16, 16], [7, 16], [7, 12]];
const tr = (pts) => pts.map(([tx, ty]) => ({ tx, ty }));
const DT = 0.05;

function closedLoop({ crossing = false, viewpoint = false } = {}) {
  const w = new World(1);
  w.wallet.money = 100000;
  const b = w.builder;
  const st = stationLayout({ x0: 10, y0: 12, rot: 0 });
  b.placePath(st.access.tx, st.access.ty);
  const id = b.placeStation(10, 12, 0).id;
  expect(b.extendTrack(id, tr(OUT)).ok).toBe(true);
  expect(b.extendTrack(id, tr(BACK)).ok).toBe(true);
  if (crossing) for (const [x, y] of [[12, 15], [12, 16], [12, 17]]) expect(b.placePath(x, y).ok).toBe(true);
  if (viewpoint) {
    expect(b.placeEnclosure(17, 13, 19, 15, 'forest').ok).toBe(true);
    expect(b.placeViewpoint(16, 14).ok).toBe(true);
  }
  const train = b.trains.get(id);
  expect(train.status).toBe('running');
  return { w, b, train, curve: buildCurve(train), events: [] };
}

const sameTile = (a, b) => a.tx === b.tx && a.ty === b.ty;

describe('petit train: the run', () => {
  it('starts at the quay stop, idle', () => {
    const { train } = closedLoop();
    expect(train.run.phase).toBe('idle');
    expect(train.run.s).toBeCloseTo(STATION.stopS, 9);
  });

  it('does a whole lap and comes back idle at stopS, speeds respected, doors closed on the way', () => {
    const { w, train, curve, events } = closedLoop({ viewpoint: true });
    train.run.phase = 'departing';
    const vp = { tx: 16, ty: 14 };
    let tRun = null, ran = false, tView = 0;
    for (let i = 0; i < 20000; i++) {
      updateTrains(w.ctx, DT, events);
      const r = train.run;
      if (!['idle', 'doors', 'unloading', 'boarding'].includes(r.phase)) expect(r.doorsOpen).toBe(0);
      if (r.phase === 'running') {
        ran = true;
        tRun = (tRun ?? 0) + DT;
        const p = curve.at(r.s);
        // in the middle of a bend (within 0.3 m of the middle of its arc)
        const t = tileAtS(curve, r.s);
        if (p.curvature !== 0 && BENDS.some(([x, y]) => Math.abs(r.s - sOfTile(curve, { tx: x, ty: y })) < 0.3)) {
          expect(r.speed).toBeLessThanOrEqual(BALANCE.trainCurveSpeed + 1e-6);
        }
        if (sameTile(t, vp)) {
          tView += DT;
          expect(r.speed).toBeLessThanOrEqual(BALANCE.trainViewSpeed + 1e-6);
        }
      }
      if (ran && r.phase === 'idle') break;
    }
    expect(ran).toBe(true);
    expect(train.run.phase).toBe('idle');
    expect(Math.abs(train.run.s - STATION.stopS)).toBeLessThan(0.05);
    expect(tView).toBeGreaterThan(0);
    expect(tRun).toBeGreaterThanOrEqual(curve.length / BALANCE.trainSpeed);
    expect(tRun).toBeLessThanOrEqual(curve.length / BALANCE.trainViewSpeed);
    expect(events.some((e) => e.type === 'trainDeparted' && e.id === train.id)).toBe(true);
    expect(events.some((e) => e.type === 'trainArrived' && e.id === train.id)).toBe(true);
  });

  it('the doors only open at the quay: idle -> doors -> unloading -> boarding', () => {
    const { w, train, events } = closedLoop();
    const seen = [];
    for (let i = 0; i < 200; i++) {
      updateTrains(w.ctx, DT, events);
      if (seen[seen.length - 1] !== train.run.phase) seen.push(train.run.phase);
    }
    expect(seen).toEqual(['doors', 'unloading', 'boarding']);
    expect(train.run.doorsOpen).toBe(1);
    expect(train.run.s).toBeCloseTo(STATION.stopS, 9);
    expect(train.run.speed).toBe(0);
  });

  it('out of service at the quay: the doors close and it stays idle', () => {
    const { w, train, events } = closedLoop();
    for (let i = 0; i < 100; i++) updateTrains(w.ctx, DT, events);
    expect(train.run.phase).toBe('boarding');
    train.status = 'blocked';
    for (let i = 0; i < 100; i++) updateTrains(w.ctx, DT, events);
    expect(train.run.phase).toBe('idle');
    expect(train.run.doorsOpen).toBe(0);
  });

  it('stops before an occupied level crossing, honks, and goes on once it is free', () => {
    const { w, train, curve, events } = closedLoop({ crossing: true });
    const c = { tx: 12, ty: 16 };
    const edge = sOfTile(curve, c) - TILE_M / 2; // the crossing's entry edge (a straight tile)
    const v = createVisitor(c);
    w.visitors.push(v);
    const r = train.run;
    r.phase = 'running';
    r.s = edge - 4 - 0.76; // the nose 4 m before the crossing
    r.lap = r.s - STATION.stopS;
    r.speed = 0;
    let held = false;
    for (let i = 0; i < 400; i++) {
      updateTrains(w.ctx, DT, events);
      expect(r.s).toBeLessThanOrEqual(edge);
      if (r.phase === 'holding') { held = true; break; }
    }
    expect(held).toBe(true);
    expect(events.some((e) => e.type === 'trainHorn' && e.id === train.id)).toBe(true);
    for (let i = 0; i < 100; i++) updateTrains(w.ctx, DT, events);
    expect(r.phase).toBe('holding');
    expect(r.s).toBeLessThanOrEqual(edge);
    v.state = 'gone';
    for (let i = 0; i < 200; i++) updateTrains(w.ctx, DT, events);
    expect(r.phase).toBe('running');
    expect(r.s).toBeGreaterThan(edge + TILE_M);
  });

  it('targetSpeed: the full speed on a straight with nothing ahead, 0 just before an occupied crossing', () => {
    const { w, train, curve } = closedLoop({ crossing: true });
    train.run.phase = 'running';
    train.run.lap = 20;
    const mid = sOfTile(curve, { tx: 11, ty: 16 }); // the straight along y = 16 (heading west), the whole rame on it
    expect(targetSpeed(train, curve, mid, w.ctx)).toBeCloseTo(BALANCE.trainSpeed, 9);
    w.visitors.push(createVisitor({ tx: 12, ty: 16 }));
    const edge = sOfTile(curve, { tx: 12, ty: 16 }) - TILE_M / 2;
    expect(targetSpeed(train, curve, edge - 0.76 - 0.25, w.ctx)).toBeLessThan(0.05);
  });
});

describe('petit train: consistPose', () => {
  it('every axle is on the curve, and the wagons follow the locomotive', () => {
    const { curve } = closedLoop();
    const bend = sOfTile(curve, { tx: 16, ty: 12 });
    for (const s of [bend, bend + 2, bend + 5, bend + 8]) {
      const pose = consistPose(curve, s);
      expect(pose.map((p) => p.name)).toEqual(VEHICLES.map((v) => v.name));
      pose.forEach((p, i) => {
        for (const [q, off] of [[p, VEHICLES[i].axleFront], [p.rear, VEHICLES[i].axleRear]]) {
          const c = curve.at(s - off);
          expect(q.x).toBeCloseTo(c.x, 9);
          expect(q.y).toBeCloseTo(c.y, 9);
          if (c.curvature !== 0) {
            const d = Math.min(...INNERS.map(([x, y]) => Math.abs(Math.hypot(q.x - x, q.y - y) - 1)));
            expect(d).toBeLessThan(1e-6);
          }
        }
        expect(p.dir).toBeCloseTo(Math.atan2(p.y - p.rear.y, p.x - p.rear.x), 9);
      });
      const gap = VEHICLES[2].axleFront - VEHICLES[0].axleFront;
      const later = consistPose(curve, s - gap);
      expect(pose[2].x).toBeCloseTo(later[0].x, 9);
      expect(pose[2].y).toBeCloseTo(later[0].y, 9);
    }
    // the locomotive steers under its front axle in a bend, not on a straight
    expect(Math.abs(consistPose(curve, bend)[0].steer)).toBeCloseTo(Math.atan(1.82 / TILE_M), 6);
    expect(consistPose(curve, sOfTile(curve, { tx: 12, ty: 16 }))[0].steer).toBe(0);
  });
});

describe('petit train: level crossings and visitors', () => {
  it('crossingBusy covers the rame from its rear to 2 m before its nose', () => {
    const { w, train, curve } = closedLoop({ crossing: true });
    const c = { tx: 12, ty: 16 };
    const edge = sOfTile(curve, c) - TILE_M / 2;
    train.run.phase = 'running';
    train.run.s = edge - 0.76 - 3;
    expect(crossingBusy(w.ctx, 12, 16)).toBe(false);
    train.run.s = edge - 0.76 - 1.5;
    expect(crossingBusy(w.ctx, 12, 16)).toBe(true);
    train.run.s = edge + TILE_M + 8;
    expect(crossingBusy(w.ctx, 12, 16)).toBe(true);
    train.run.s = edge + TILE_M + 8.5;
    expect(crossingBusy(w.ctx, 12, 16)).toBe(false);
    expect(crossingBusy(w.ctx, 12, 15)).toBe(false);
    expect(crossingBusy({ grid: w.grid }, 12, 16)).toBe(false);
  });

  it('a visitor about to cross waits on its tile, keeps its path, and crosses after the rame', () => {
    const { w, train, curve, events } = closedLoop({ crossing: true });
    const c = { tx: 12, ty: 16 };
    train.run.phase = 'running';
    train.run.s = sOfTile(curve, c);
    train.run.lap = train.run.s - STATION.stopS;
    train.run.speed = BALANCE.trainSpeed;
    const v = createVisitor({ tx: 12, ty: 15 });
    v.target = { kind: 'enclosure', id: 'none', tile: { tx: 12, ty: 17 } };
    v.path = [{ tx: 12, ty: 16 }, { tx: 12, ty: 17 }];
    w.visitors.push(v);
    updateVisitor(v, w.ctx, 0.5);
    expect(v.tile).toEqual({ tx: 12, ty: 15 });
    expect(v.pos).toEqual({ x: 12, y: 15 });
    expect(v.path[0]).toEqual(c);
    let crossed = false;
    for (let i = 0; i < 400 && !crossed; i++) {
      updateTrains(w.ctx, 0.1, events);
      const busy = crossingBusy(w.ctx, 12, 16);
      const was = { ...v.pos };
      updateVisitor(v, w.ctx, 0.1);
      if (busy) expect(v.pos).toEqual(was);
      crossed = v.tile.tx === 12 && v.tile.ty === 17;
    }
    expect(crossed).toBe(true);
  });
});
