import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { findPath } from '../../src/sim/pathfinding.js';
import { stationLayout } from '../../src/sim/train-track.js';
import { trainStatus, atQuay } from '../../src/sim/train.js';
import { SEATS_TOTAL } from '../../src/sim/train-model.js';

function rich() {
  const w = new World(1);
  w.wallet.money = 100000;
  return w;
}

// Station at (10, 12), rot 0: footprint x 10..13, y 10..12; quay row y = 12; exit (14, 12); entry (9, 12);
// access (11, 9). A rectangular loop: out east to x = 16, down to y = 16, back west to x = 7, up to y = 12, entry (9,12).
const OUT = [[14, 12], [15, 12], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16]];
const BACK = [[16, 16], [15, 16], [14, 16], [13, 16], [12, 16], [11, 16], [10, 16], [9, 16], [8, 16], [7, 16], [7, 15], [7, 14], [7, 13], [7, 12], [8, 12], [9, 12]];
const tr = (pts) => pts.map(([tx, ty]) => ({ tx, ty }));

function withStation(w = rich()) {
  const st = stationLayout({ x0: 10, y0: 12, rot: 0 });
  w.builder.placePath(st.access.tx, st.access.ty);
  const r = w.builder.placeStation(10, 12, 0);
  return { w, b: w.builder, r, id: r.id, train: w.builder.trains.get(r.id) };
}

function closedLoop() {
  const o = withStation();
  expect(o.b.extendTrack(o.id, tr(OUT)).ok).toBe(true);
  expect(o.b.extendTrack(o.id, tr(BACK)).ok).toBe(true);
  return o;
}

describe('petit train: station', () => {
  it('pays the station and marks its tiles; a second one is refused', () => {
    const w = rich();
    const st = stationLayout({ x0: 10, y0: 12, rot: 0 });
    w.builder.placePath(st.access.tx, st.access.ty);
    const before = w.wallet.money;
    const r = w.builder.placeStation(10, 12, 0);
    expect(r.ok).toBe(true);
    expect(before - w.wallet.money).toBe(BALANCE.trainStationCost);
    const train = w.builder.trains.get(r.id);
    expect(train.status).toBe('incomplete');
    for (const c of st.tiles) {
      expect(w.grid.getTile(c.tx, c.ty).occupant).toBe(r.id);
      expect(w.builder.trainAt(c.tx, c.ty)).toBe(train);
    }
    expect(w.builder.placeStation(20, 20, 0).reason).toBe('hasStation');
  });

  it('refused without a path on its access tile, and when the ground is taken', () => {
    const w = rich();
    expect(w.builder.placeStation(10, 12, 0)).toEqual({ ok: false, reason: 'stationNoPath' });
    expect(w.builder.trains.size).toBe(0);
    const st = stationLayout({ x0: 10, y0: 12, rot: 0 });
    w.builder.placePath(st.access.tx, st.access.ty);
    w.builder.placeEnclosure(11, 10, 12, 11, 'forest');
    expect(w.builder.placeStation(10, 12, 0).reason).toBe('occupied');
  });

  it('turned: the access follows the rotation', () => {
    const w = rich();
    const st = stationLayout({ x0: 20, y0: 20, rot: 1 });
    w.builder.placePath(st.access.tx, st.access.ty);
    expect(w.builder.placeStation(20, 20, 1).ok).toBe(true);
  });
});

describe('petit train: track', () => {
  it('pays per new tile; two stretches close the loop and it runs', () => {
    const { b, id, train, w } = withStation();
    const m0 = w.wallet.money;
    expect(b.extendTrack(id, tr(OUT)).ok).toBe(true);
    expect(m0 - w.wallet.money).toBe(OUT.length * BALANCE.trainTrackCost);
    expect(train.status).toBe('incomplete');
    expect(w.grid.getTile(16, 14).track).toBe(id);
    const m1 = w.wallet.money;
    expect(b.extendTrack(id, tr(BACK)).ok).toBe(true); // BACK[0] is the end already laid: not paid again
    expect(m1 - w.wallet.money).toBe((BACK.length - 1) * BALANCE.trainTrackCost);
    expect(train.status).toBe('running');
    expect(train.bad).toEqual([]);
    expect(b.extendTrack(id, tr([[9, 12], [8, 12]])).reason).toBe('trackClosed');
  });

  it('a bad trace costs nothing and changes nothing', () => {
    const { b, id, train, w } = withStation();
    const m = w.wallet.money;
    expect(b.extendTrack(id, tr([[14, 12], [14, 13], [14, 12]])).ok).toBe(false);
    expect(w.wallet.money).toBe(m);
    expect(train.tiles).toEqual([]);
    expect(b.extendTrack('nope', tr(OUT)).reason).toBe('nothing');
  });

  it('demolishing a track tile at the quay refunds it and the loop is open again', () => {
    const { b, w, train } = closedLoop();
    expect(atQuay(train)).toBe(true);
    const m = w.wallet.money;
    const r = b.demolish(9, 12); // the entry, the last tile
    expect(r.ok).toBe(true);
    expect(w.wallet.money - m).toBeCloseTo(BALANCE.trainTrackCost * BALANCE.demolishRefund, 6);
    expect(train.status).toBe('incomplete');
    expect(w.grid.getTile(9, 12).track).toBe(null);
    expect(train.tiles.length).toBe(OUT.length + BACK.length - 2);
  });

  it('demolishing mid-track cuts the track there; its viewpoints go too', () => {
    const { b, w, train } = closedLoop();
    b.placeEnclosure(17, 13, 19, 15, 'forest');
    expect(b.placeViewpoint(16, 14).ok).toBe(true);
    const n = train.tiles.length;
    const m = w.wallet.money;
    expect(b.demolish(16, 13).ok).toBe(true);
    expect(train.viewpoints).toEqual([]);
    expect(train.tiles.length).toBe(OUT.findIndex(([x, y]) => x === 16 && y === 13));
    const removed = n - train.tiles.length;
    expect(w.wallet.money - m).toBeCloseTo((removed * BALANCE.trainTrackCost + BALANCE.trainViewpointCost) * BALANCE.demolishRefund, 6);
    expect(train.status).toBe('incomplete');
  });

  it('during a tour: trackBusy and nothing changes', () => {
    const { b, w, train } = closedLoop();
    train.run.phase = 'running';
    expect(atQuay(train)).toBe(false);
    const m = w.wallet.money;
    expect(b.demolish(16, 14)).toEqual({ ok: false, reason: 'trackBusy' });
    expect(b.demolish(11, 11)).toEqual({ ok: false, reason: 'trackBusy' });
    expect(w.wallet.money).toBe(m);
    expect(w.grid.getTile(16, 14).track).toBe(train.id);
    expect(train.status).toBe('running');
    expect(b.placeEnclosure(18, 14, 19, 15, 'forest').ok).toBe(true); // far from the track: fine
    // (15, 13) is the 4th tile of the bend at (16, 12)
    expect(b.placeEnclosure(14, 13, 15, 14, 'forest').reason).toBe('trackBusy');
    expect(b.placeBuilding('snack', 15, 13).reason).toBe('trackBusy');
    expect(b.placePath(15, 13).reason).toBe('trackBusy');
  });

  it('a path on a track tile is a level crossing: walkable, track kept, found by findPath', () => {
    const { b, w } = closedLoop();
    for (const [x, y] of [[17, 13], [18, 13], [15, 13], [14, 13]]) expect(b.placePath(x, y).ok).toBe(true);
    expect(w.grid.isWalkable(16, 13)).toBe(false);
    expect(b.placePath(16, 13).ok).toBe(true);
    const t = w.grid.getTile(16, 13);
    expect(t.ground).toBe('path');
    expect(t.track).toBeTruthy();
    expect(w.grid.isWalkable(16, 13)).toBe(true);
    const p = findPath(w.grid, { tx: 14, ty: 13 }, { tx: 18, ty: 13 });
    expect(p.map((c) => `${c.tx},${c.ty}`)).toEqual(['15,13', '16,13', '17,13', '18,13']);
  });

  it('an enclosure on the 4th tile of a bend (rame at the quay) blocks the circuit', () => {
    const { b, train } = closedLoop();
    // the bend at (16, 12) turns toward +y: its 4th tile is (15, 13)
    const r = b.placeEnclosure(14, 13, 15, 14, 'forest');
    expect(r.ok).toBe(true);
    expect(train.status).toBe('blocked');
    expect(train.bad.some((c) => c.tx === 16 && c.ty === 12 && c.reason === 'trackCornerTooTight')).toBe(true);
    expect(trainStatus(b, train, []).status).toBe('blocked');
    b.demolish(14, 13);
    expect(train.status).toBe('running');
  });
});

describe('petit train: viewpoints', () => {
  it('refused on a bend and away from an enclosure; accepted beside one', () => {
    const { b, w, train } = closedLoop();
    expect(b.placeViewpoint(16, 12).reason).toBe('viewpointNotStraight');
    expect(b.placeViewpoint(16, 14).reason).toBe('viewpointNoEnclosure');
    b.placeEnclosure(17, 13, 19, 15, 'forest');
    const m = w.wallet.money;
    const r = b.placeViewpoint(16, 14);
    expect(r.ok).toBe(true);
    expect(m - w.wallet.money).toBe(BALANCE.trainViewpointCost);
    expect(train.viewpoints).toHaveLength(1);
    expect(b.placeViewpoint(16, 14).ok).toBe(false);
    expect(b.placeViewpoint(3, 3).reason).toBe('viewpointNoTrack');
  });
});

describe('petit train: demolishing the station', () => {
  it('removes everything and refunds station + track + viewpoints', () => {
    const { b, w, train, id } = closedLoop();
    b.placeEnclosure(17, 13, 19, 15, 'forest');
    b.placeViewpoint(16, 14);
    const total = BALANCE.trainStationCost + train.tiles.length * BALANCE.trainTrackCost + BALANCE.trainViewpointCost;
    const m = w.wallet.money;
    expect(b.demolish(11, 11).ok).toBe(true);
    expect(w.wallet.money - m).toBeCloseTo(total * BALANCE.demolishRefund, 6);
    expect(b.trains.size).toBe(0);
    expect(w.grid.getTile(11, 11).occupant).toBe(null);
    expect(w.grid.getTile(16, 14).track).toBe(null);
    expect(b.trainAt(11, 11)).toBe(null);
    expect(b.removeTrain(id).reason).toBe('nothing');
  });
});

describe('petit train: capacity and ticket price', () => {
  it('setTrainCapacity keeps 1..SEATS_TOTAL, rounded', () => {
    const { w, id, train } = withStation();
    w.setTrainCapacity(id, 3);
    expect(train.capacity).toBe(3);
    w.setTrainCapacity(id, 0);
    expect(train.capacity).toBe(1);
    w.setTrainCapacity(id, SEATS_TOTAL + 5);
    expect(train.capacity).toBe(SEATS_TOTAL);
    w.setTrainCapacity(id, 2.6);
    expect(train.capacity).toBe(3);
    expect(w.setTrainCapacity('nope', 2).ok).toBe(false);
  });

  it('setTrainTicket keeps 0..30, rounded', () => {
    const { w, id, train } = withStation();
    w.setTrainTicket(id, 12);
    expect(train.ticketPrice).toBe(12);
    w.setTrainTicket(id, -4);
    expect(train.ticketPrice).toBe(0);
    w.setTrainTicket(id, 99);
    expect(train.ticketPrice).toBe(30);
    expect(w.setTrainTicket('nope', 2).ok).toBe(false);
  });
});
