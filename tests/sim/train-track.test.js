import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { STATION } from '../../src/sim/train-model.js';
import { turnOffset } from '../../src/sim/facing.js';
import { stationLayout, bendAt, checkTrace, isClosed, buildCurve, tileAtS, sOfTile, boardingWay, alightingWay, stationHeightAt } from '../../src/sim/train-track.js';
import { fr } from '../../src/i18n/fr.js';

const T = 2.5;
const W = STATION.w;
const t = (tx, ty) => ({ tx, ty });
const line = (x0, y0, x1, y1) => {
  const out = [];
  const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
  for (let x = x0, y = y0; ; x += dx, y += dy) {
    out.push(t(x, y));
    if (x === x1 && y === y1) break;
  }
  return out;
};

function setup() {
  const grid = new Grid(40, 40);
  const builder = new Builder(grid, new Wallet(1000000));
  return { grid, builder };
}

// station at (10, 10), rot 0: footprint x 10..13, y 8..10; quay (10..13, 10); exit (14, 10); entry (9, 10)
const STATION_AT = { x0: 10, y0: 10, rot: 0 };
// rectangular loop below the quay: exit (14,10) -> (14,14) -> (8,14) -> (8,10) -> entry (9,10)
const LOOP = [...line(14, 10, 14, 14), ...line(13, 14, 8, 14), ...line(8, 13, 8, 10), t(9, 10)];
const trainOf = (tiles) => ({ station: STATION_AT, tiles });

describe('stationLayout', () => {
  it('rot 0: quay along the anchor row, exit and entry at its ends', () => {
    const s = stationLayout(STATION_AT);
    expect(s.quay).toEqual(line(10, 10, 10 + W - 1, 10));
    expect(s.exit).toEqual(t(10 + W, 10));
    expect(s.entry).toEqual(t(9, 10));
    expect(s.tiles).toHaveLength(STATION.w * STATION.d);
    expect(s.tiles).toContainEqual(t(10, 8));
    expect(s.tiles).toContainEqual(t(13, 10));
    expect(s.access).toEqual(t(11, 10 - STATION.d));
    // the queue: its head in front of the boarding opening, back along the lanes to the foot of the entry ramp
    expect(s.queue.length).toBeGreaterThanOrEqual(12);
    for (const q of s.queue) {
      expect(q.y).toBeLessThan(10 - 0.5);
      expect(q.y).toBeGreaterThanOrEqual(10 - STATION.d + 0.1);
      expect(q.x).toBeGreaterThanOrEqual(10 - 0.5);
      expect(q.x).toBeLessThanOrEqual(10 + W - 0.5);
    }
    expect(s.queue[0].x).toBeCloseTo(10 + 1.5 - 0.7 / 2.5, 6); // (in front of the boarding opening)
    expect(s.queue.at(-1).x).toBeCloseTo(10 + 1.5 + 2.6 / 2.5, 6);
  });
  it('rot 1: the same cells turned by turnOffset', () => {
    const s = stationLayout({ x0: 10, y0: 10, rot: 1 });
    const w = (dx, dy) => { const o = turnOffset(dx, dy, 1); return t(10 + o.dx, 10 + o.dy); };
    expect(s.quay).toEqual(Array.from({ length: W }, (_, i) => w(i, 0)));
    expect(s.exit).toEqual(w(W, 0));
    expect(s.entry).toEqual(w(-1, 0));
    expect(s.access).toEqual(w(1, -STATION.d));
    const q0 = stationLayout(STATION_AT).queue[0];
    const o = turnOffset(q0.x - 10, q0.y - 10, 1);
    expect(s.queue[0].x).toBeCloseTo(10 + o.dx, 9);
    expect(s.queue[0].y).toBeCloseTo(10 + o.dy, 9);
  });
});

describe('bendAt', () => {
  it('null on a straight, the opposite corner of the square on a bend', () => {
    expect(bendAt(t(1, 1), t(2, 1), t(3, 1))).toBeNull();
    expect(bendAt(t(1, 1), t(2, 1), t(2, 2))).toEqual({ inner: t(1, 2) });
    expect(bendAt(t(5, 5), t(5, 4), t(4, 4))).toEqual({ inner: t(4, 5) });
  });
});

describe('checkTrace', () => {
  it('accepts a bare path (level crossing) and a bend whose 4th tile is a path', () => {
    const { grid, builder } = setup();
    builder.placePath(15, 10);
    expect(checkTrace(grid, builder, trainOf([]), [t(14, 10), t(15, 10), t(16, 10)]).ok).toBe(true);
    // bend at (16,10): prev (15,10), next (16,11), 4th tile (15,11): a path
    builder.placePath(15, 11);
    expect(checkTrace(grid, builder, trainOf([]), [t(14, 10), t(15, 10), t(16, 10), t(16, 11), t(16, 12)]).ok).toBe(true);
  });
  it('refuses an enclosure tile (trackNotFree)', () => {
    const { grid, builder } = setup();
    builder.placeEnclosure(16, 9, 18, 11, 'lava');
    const r = checkTrace(grid, builder, trainOf([]), [t(14, 10), t(15, 10), t(16, 10)]);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('trackNotFree');
    expect(r.bad).toEqual(t(16, 10));
  });
  it('refuses a tile of the station itself', () => {
    const { grid, builder } = setup();
    const r = checkTrace(grid, builder, trainOf([t(14, 10)]), [t(14, 10), t(14, 9), t(13, 9)]);
    expect(r.reason).toBe('trackNotFree');
    expect(r.bad).toEqual(t(13, 9));
  });
  it('accepts a new bend whose 4th tile is an enclosure: it will be tight', () => {
    const { grid, builder } = setup();
    builder.placeEnclosure(14, 11, 15, 12, 'lava'); // (15,11) is the 4th tile of the bend at (16,10)
    const r = checkTrace(grid, builder, trainOf([]), [t(14, 10), t(15, 10), t(16, 10), t(16, 11), t(16, 12)]);
    expect(r.ok).toBe(true);
  });
  it('refuses a bend laid wide whose 4th tile was taken since (trackCornerTooTight, bad = the bend tile)', () => {
    const { grid, builder } = setup();
    builder.placeEnclosure(14, 11, 15, 12, 'lava');
    const laid = [t(14, 10), t(15, 10), { tx: 16, ty: 10, tight: false }, t(16, 11)];
    const r = checkTrace(grid, builder, trainOf(laid), [t(16, 11), t(16, 12)]);
    expect(r.reason).toBe('trackCornerTooTight');
    expect(r.bad).toEqual(t(16, 10));
  });
  it('accepts a bend right at the exit whose 4th tile is the station: it will be tight', () => {
    const { grid, builder } = setup();
    const r = checkTrace(grid, builder, trainOf([]), [t(14, 10), t(14, 9), t(14, 8)]);
    expect(r.ok).toBe(true);
  });
  it('refuses two neighbouring bends (trackBendsTooClose)', () => {
    const { grid, builder } = setup();
    const r = checkTrace(grid, builder, trainOf([]), [t(14, 10), t(14, 11), t(15, 11), t(15, 12)]);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('trackBendsTooClose');
  });
  it('refuses a return onto a tile of the track (trackCrossesItself)', () => {
    const { grid, builder } = setup();
    const tiles = [t(14, 10), t(15, 10), t(16, 10)];
    const r = checkTrace(grid, builder, trainOf(tiles), [t(16, 10), t(16, 11), t(16, 12), t(15, 12), t(14, 12), t(14, 11), t(15, 11), t(15, 10)]);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('trackCrossesItself');
    expect(r.bad).toEqual(t(15, 10));
  });
  it('refuses a stretch that does not start from the end (trackNotFromEnd)', () => {
    const { grid, builder } = setup();
    expect(checkTrace(grid, builder, trainOf([t(14, 10), t(15, 10)]), [t(20, 20), t(20, 21)]).reason).toBe('trackNotFromEnd');
    expect(checkTrace(grid, builder, trainOf([]), [t(15, 12), t(15, 13)]).reason).toBe('trackNotFromEnd');
    expect(checkTrace(grid, builder, trainOf([t(14, 10), t(15, 10)]), [t(14, 10), t(14, 11)]).reason).toBe('trackNotFromEnd');
  });
  it('ignores a trace[0] equal to the last tile', () => {
    const { grid, builder } = setup();
    expect(checkTrace(grid, builder, trainOf([t(14, 10), t(15, 10)]), [t(15, 10), t(16, 10)]).ok).toBe(true);
  });
  it('refuses a path tile with path furniture', () => {
    const { grid, builder } = setup();
    builder.placePath(15, 10);
    builder.buildings.set('lec1', { id: 'lec1', type: 'lectern', onPath: true, x0: 15, y0: 10, rot: 0 });
    const r = checkTrace(grid, builder, trainOf([]), [t(14, 10), t(15, 10), t(16, 10)]);
    expect(r.reason).toBe('trackNotFree');
    expect(r.bad).toEqual(t(15, 10));
  });
  it('accepts the whole rectangular loop', () => {
    const { grid, builder } = setup();
    expect(checkTrace(grid, builder, trainOf([]), LOOP).ok).toBe(true);
  });
});

describe('isClosed', () => {
  it('true for a loop ending on the entry, false without its last tile', () => {
    expect(isClosed(trainOf(LOOP))).toBe(true);
    expect(isClosed(trainOf(LOOP.slice(0, -1)))).toBe(false);
    expect(isClosed(trainOf([]))).toBe(false);
  });
});

describe('buildCurve', () => {
  const curve = buildCurve(trainOf(LOOP));
  const nTiles = W + LOOP.length;
  const nBends = 4;

  it('length: tiles x 2.5 + bends x (pi/2 x 2.5 - 5)', () => {
    expect(curve.length).toBeCloseTo(nTiles * T + nBends * ((Math.PI / 2) * T - 2 * T), 9);
  });
  it('at(0) is the entry edge of the quay, heading +x', () => {
    const p = curve.at(0);
    expect(p.x).toBeCloseTo(9.5, 9);
    expect(p.y).toBeCloseTo(10, 9);
    expect(p.dir).toBeCloseTo(0, 9);
    expect(p.curvature).toBe(0);
  });
  it('closes: at(length) == at(0)', () => {
    const a = curve.at(0), b = curve.at(curve.length);
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
  });
  it('straights have curvature 0, the middle of a bend 1/2.5 (positive: turning toward +dir)', () => {
    const p = curve.at(sOfTile(curve, t(14, 14)));
    expect(Math.abs(p.curvature)).toBeCloseTo(1 / T, 6);
    expect(p.curvature).toBeGreaterThan(0); // heading +y then -x: the angle grows
    for (const s of [1, 5, 8]) expect(curve.at(s).curvature).toBe(0);
  });
  it('is continuous: under 0.05 tile between s and s + 0.1', () => {
    for (let s = 0; s < curve.length; s += 0.1) {
      const a = curve.at(s), b = curve.at(s + 0.1);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.05);
    }
  });
  it('tileAtS(sOfTile(t)) gives t back, for every tile of the loop', () => {
    for (const q of [...stationLayout(STATION_AT).quay, ...LOOP]) expect(tileAtS(curve, sOfTile(curve, q))).toEqual(q);
  });
  it('is null on an open trace', () => {
    expect(buildCurve(trainOf(LOOP.slice(0, -1)))).toBeNull();
  });
  it('works turned (rot 2) too', () => {
    const lay = stationLayout({ x0: 20, y0: 20, rot: 2 });
    const toWorld = (c) => { const o = turnOffset(c.tx - 10, c.ty - 10, 2); return t(20 + o.dx, 20 + o.dy); };
    const tiles = LOOP.map(toWorld);
    expect(tiles[0]).toEqual(lay.exit);
    const c = buildCurve({ station: { x0: 20, y0: 20, rot: 2 }, tiles });
    expect(c.length).toBeCloseTo(curve.length, 9);
    expect(c.at(0).dir).toBeCloseTo(Math.PI, 9);
  });
  it('handles bends at the exit and at the entry (the curve starts 1.25 m before the quay)', () => {
    // exit (14,10) -> (14,11) bend at exit; ... entry (9,10) entered from (9,11): bend at entry
    const loop = [...line(14, 10, 14, 13), ...line(13, 13, 9, 13), ...line(9, 12, 9, 10)];
    const c = buildCurve(trainOf(loop));
    expect(c.length).toBeCloseTo((W + loop.length) * T + 4 * ((Math.PI / 2) * T - 2 * T), 9);
    const p = c.at(T / 2); // 1.25 m on: the centre of the first quay tile
    expect(p.x).toBeCloseTo(10, 6);
    expect(p.y).toBeCloseTo(10, 6);
    expect(c.at(0).x).toBeLessThan(10);
  });
});

describe('strings', () => {
  it('has a text for each reason', () => {
    for (const k of ['trackNotFree', 'trackCrossesItself', 'trackCornerTooTight', 'trackBendsTooClose', 'trackNotFromEnd']) expect(fr[`error.${k}`], k).toBeTypeOf('string');
  });
});

describe('the station ways', () => {
  const st = { x0: 10, y0: 10, rot: 0 };
  it('a queuing visitor stands up the platform, the last ones down the ramp', () => {
    const q = stationLayout(st).queue;
    expect(stationHeightAt(st, q[0].x, q[0].y)).toBeCloseTo(0.262, 3);
    expect(stationHeightAt(st, q.at(-1).x, q.at(-1).y)).toBeLessThan(0.2); // (on the ramp)
    expect(stationHeightAt(st, 30, 30)).toBe(0);
  });
  it('boarding starts at the head of the queue, alighting ends on the access tile', () => {
    const door = { x: 11, y: 10 };
    const b = boardingWay(st, door), a = alightingWay(st, door);
    expect(b[0].x).toBeCloseTo(stationLayout(st).queue[0].x, 9);
    expect(b.at(-1)).toMatchObject(door);
    expect(a[0]).toMatchObject(door);
    expect(a.at(-1)).toMatchObject({ x: 11, y: 10 - STATION.d, h: 0 });
  });
});
