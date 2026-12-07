import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import {
  checkZipline, cablePoint, cableSamples, rideProfile, rideDistanceAt, ziplineGeometry, towerAnchorHeight, ZIPLINE_MODEL, ZIP_T,
} from '../../src/sim/zipline.js';

function rich() {
  const w = new World(1);
  w.wallet.money = 100000;
  return w;
}
const start = { tx: 5, ty: 10 };

describe('zipline: height and path', () => {
  it('a near platform: a low tower, the slope near the target', () => {
    const r = checkZipline(rich().builder, start, { tx: 13, ty: 10 });
    expect(r.ok).toBe(true);
    const g = r.geometry;
    expect(g.dist).toBeCloseTo(8 * ZIP_T - ZIPLINE_MODEL.towerAnchor.u + ZIPLINE_MODEL.platformAnchor.u, 6);
    expect(g.slope).toBeGreaterThanOrEqual(BALANCE.ziplineMinSlope);
    expect(g.slope).toBeLessThanOrEqual(BALANCE.ziplineMaxSlope);
    // the nearest whole section to the wanted height
    const wantedAnchor = ZIPLINE_MODEL.platformAnchor.h + g.dist * BALANCE.ziplineTargetSlope;
    expect(Math.abs(towerAnchorHeight(g.sections) - wantedAnchor)).toBeLessThanOrEqual(ZIPLINE_MODEL.sectionHeight / 2 + 1e-9);
  });

  it('farther: a taller tower, a larger drop', () => {
    const b = rich().builder;
    const near = checkZipline(b, start, { tx: 13, ty: 10 }), far = checkZipline(b, start, { tx: 26, ty: 10 });
    expect(far.ok).toBe(true);
    expect(far.geometry.sections).toBeGreaterThan(near.geometry.sections);
    expect(far.geometry.drop).toBeGreaterThan(near.geometry.drop);
  });

  it('too far: refused, too close: refused', () => {
    const b = rich().builder;
    expect(checkZipline(b, { tx: 2, ty: 5 }, { tx: 30, ty: 5 }).reason).toBe('ziplineTooFar');
    expect(checkZipline(b, start, { tx: 8, ty: 10 }).reason).toBe('ziplineTooClose');
  });

  it('a platform standing higher wants a taller tower; too high is refused', () => {
    const b = rich().builder;
    const flat = checkZipline(b, start, { tx: 20, ty: 10 });
    b.terrainAt = (x) => (x > 15 ? 3.5 : 0); // a terrace under the platform
    const up = checkZipline(b, start, { tx: 20, ty: 10 });
    expect(up.ok).toBe(true);
    expect(up.geometry.sections).toBeGreaterThan(flat.geometry.sections);
    expect(up.geometry.B.h).toBeCloseTo(3.5 + ZIPLINE_MODEL.platformAnchor.h, 6);
    b.terrainAt = (x) => (x > 15 ? 20 : 0); // a cliff: no tower is tall enough
    expect(checkZipline(b, start, { tx: 20, ty: 10 }).reason).toBe('ziplineTooHigh');
  });

  it('a bump under the middle of the cable, both anchors well above the ground: refused', () => {
    const b = rich().builder;
    expect(checkZipline(b, start, { tx: 20, ty: 10 }).ok).toBe(true);
    b.terrainAt = (x) => (x > 11 && x < 14 ? 4.5 : 0);
    const r = checkZipline(b, start, { tx: 20, ty: 10 });
    expect(r.reason).toBe('ziplineClearance');
    expect(r.bad.every((c) => c.tx >= 11 && c.tx <= 14)).toBe(true);
  });

  it('a building under the cable counts as a bump', () => {
    const w = rich();
    expect(w.builder.placeBuilding('souvenir', 9, 10).ok).toBe(true);
    // low cable (the shortest tower): its visitor's feet would hit the shop
    const r = checkZipline(w.builder, start, { tx: 13, ty: 10 });
    expect(r.reason).toBe('ziplineClearance');
    expect(r.bad).toContainEqual({ tx: 9, ty: 10 });
  });

  it('the cable sags: lower than the straight line in its middle, on its anchors at both ends', () => {
    const g = checkZipline(rich().builder, start, { tx: 20, ty: 10 }).geometry;
    expect(cablePoint(g, 0).h).toBeCloseTo(g.A.h, 9);
    expect(cablePoint(g, 1).h).toBeCloseTo(g.B.h, 9);
    expect((g.A.h + g.B.h) / 2 - cablePoint(g, 0.5).h).toBeCloseTo(g.sag, 9);
    expect(g.sag).toBeCloseTo(BALANCE.ziplineSag * g.length, 9);
  });

  it('the trolley rides the same curve to the platform', () => {
    const g = checkZipline(rich().builder, start, { tx: 20, ty: 10 }).geometry;
    const ride = rideProfile(g);
    expect(ride.ok).toBe(true);
    const L = cableSamples(g).at(-1).s;
    expect(ride.length).toBeCloseTo(L, 1);
    expect(rideDistanceAt(ride, ride.duration + 1)).toBeCloseTo(ride.length, 6);
    // always forward
    let prev = -1;
    for (let t = 0; t <= ride.duration; t += 0.25) {
      const s = rideDistanceAt(ride, t);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
  });

  it('a platform as high as the anchor: the trolley would stop on the way', () => {
    const g = ziplineGeometry(start, { tx: 20, ty: 10 }, 0, 0, towerAnchorHeight(0) - ZIPLINE_MODEL.platformAnchor.h - 0.3);
    expect(rideProfile(g).ok).toBe(false);
  });
});

describe('zipline: building it', () => {
  it('a valid placement is paid and takes its tiles', () => {
    const w = rich();
    const before = w.wallet.money;
    const r = w.builder.placeZipline(start, { tx: 20, ty: 10 });
    expect(r.ok).toBe(true);
    expect(w.wallet.money).toBe(before - BALANCE.ziplineCost);
    const z = w.builder.ziplines.get(r.id);
    for (const c of [...z.towerTiles, ...z.platformTiles]) expect(w.grid.getTile(c.tx, c.ty).occupant).toBe(r.id);
    // something else on its tiles is refused
    expect(w.builder.placeBuilding('snack', start.tx, start.ty).ok).toBe(false);
  });

  it('an invalid placement builds nothing and costs nothing', () => {
    const w = rich();
    const before = w.wallet.money, version = w.grid.version;
    expect(w.builder.placeZipline({ tx: 2, ty: 5 }, { tx: 30, ty: 5 }).ok).toBe(false);
    expect(w.wallet.money).toBe(before);
    expect(w.builder.ziplines.size).toBe(0);
    expect(w.grid.version).toBe(version);
  });

  it('not enough money: nothing built', () => {
    const w = rich();
    w.wallet.money = BALANCE.ziplineCost - 1;
    expect(w.builder.placeZipline(start, { tx: 20, ty: 10 }).reason).toBe('noMoney');
    expect(w.builder.ziplines.size).toBe(0);
    expect(w.grid.getTile(start.tx, start.ty).occupant).toBe(null);
  });

  it('demolished from any of its tiles, paid back, its tiles free again', () => {
    const w = rich();
    const { id } = w.builder.placeZipline(start, { tx: 20, ty: 10 });
    const z = w.builder.ziplines.get(id);
    const money = w.wallet.money;
    const c = z.platformTiles[0];
    expect(w.builder.demolish(c.tx, c.ty).ok).toBe(true);
    expect(w.builder.ziplines.size).toBe(0);
    expect(w.wallet.money).toBe(money + BALANCE.ziplineCost * BALANCE.demolishRefund);
    for (const t of [...z.towerTiles, ...z.platformTiles]) expect(w.grid.isFree(t.tx, t.ty)).toBe(true);
  });

  it('a saved game gives it back as it was', () => {
    const w = rich();
    const { id } = w.builder.placeZipline(start, { tx: 26, ty: 12 });
    const z = w.builder.ziplines.get(id);
    const loaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    const back = loaded.builder.ziplines.get(id);
    expect(back).toEqual(z);
    for (const c of [...z.towerTiles, ...z.platformTiles]) expect(loaded.grid.getTile(c.tx, c.ty).occupant).toBe(id);
    expect(loaded.wallet.money).toBe(w.wallet.money);
  });
});

describe('zipline: the reception deck at the end of the cable', () => {
  it('is at the platform height, under the end of the ride, inside the platform footprint', () => {
    const M = ZIPLINE_MODEL;
    expect(M.catchDeck.h).toBe(M.platformDeck);
    // the trolley stops over it: the visitor lets go above the deck, not beyond its end
    const stopU = M.platformAnchor.u - M.rideStopBack;
    expect(stopU).toBeGreaterThan(M.catchDeck.u0);
    expect(stopU).toBeLessThan(M.catchDeck.u1);
    // nothing can be built under it
    expect(M.platformFoot.u0).toBeLessThanOrEqual(M.catchDeck.u0);
    expect(M.platformFoot.w0).toBeLessThanOrEqual(-M.catchDeck.w);
    expect(M.platformFoot.w1).toBeGreaterThanOrEqual(M.catchDeck.w);
  });
});
