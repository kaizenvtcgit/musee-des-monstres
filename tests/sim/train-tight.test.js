import { describe, it, expect } from 'vitest';
import { World } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';
import { stationLayout, buildCurve, sOfTile, TILE_M, trackCutCorners } from '../../src/sim/train-track.js';
import { enclosureBounds, inBounds } from '../../src/render/wander.js';
import { rectsOf } from '../../src/sim/enclosure.js';
import { circuitTiles, updateTrains, targetSpeed } from '../../src/sim/train.js';

// station at (10, 12), rot 0 (quay y = 12, x 10..13); a loop east to x = 20, down to y = 18, back west, up x = 7.
// An enclosure inside the loop, against the track: the bend at (20, 12) turns round its corner (19, 13).
const ST = stationLayout({ x0: 10, y0: 12, rot: 0 });
const LOOP = [
  ...Array.from({ length: 7 }, (_, i) => [14 + i, 12]),
  ...Array.from({ length: 6 }, (_, i) => [20, 13 + i]),
  ...Array.from({ length: 13 }, (_, i) => [19 - i, 18]),
  ...Array.from({ length: 6 }, (_, i) => [7, 17 - i]),
  [8, 12], [9, 12],
].map(([tx, ty]) => ({ tx, ty }));

function world(withEnclosure) {
  const w = new World(1);
  w.wallet.money = 100000;
  w.builder.placePath(ST.access.tx, ST.access.ty);
  if (withEnclosure) expect(w.builder.placeEnclosure(15, 13, 19, 16, 'forest').ok).toBe(true);
  const id = w.builder.placeStation(10, 12, 0).id;
  const r = w.builder.extendTrack(id, LOOP);
  expect(r.ok).toBe(true);
  return { w, train: w.builder.trains.get(id) };
}

describe('tight bends', () => {
  it('a bend against an enclosure is laid tight, the others stay wide', () => {
    const { w, train } = world(true);
    const at = (x, y) => train.tiles.find((c) => c.tx === x && c.ty === y);
    expect(at(20, 12).tight).toBe(true);
    expect(at(20, 18).tight).toBe(false);
    expect(at(14, 12).tight).toBeUndefined();
    expect(train.status).toBe('running');
    // its 4th tile is no tile of the circuit
    expect(circuitTiles(train).some((c) => c.tx === 19 && c.ty === 13)).toBe(false);
    void w;
  });

  it('the curve stays inside the bend tile, half a tile of radius', () => {
    const { train } = world(true);
    const curve = buildCurve(train);
    const s = sOfTile(curve, { tx: 20, ty: 12 });
    for (let d = -0.95; d <= 0.95; d += 0.1) {
      const p = curve.at(s + d);
      expect(Math.abs(p.x - 20)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(Math.abs(p.y - 12)).toBeLessThanOrEqual(0.5 + 1e-9);
    }
    expect(Math.abs(curve.at(s).curvature)).toBeCloseTo(1 / (0.5 * TILE_M));
    // it is continuous: no jump where the arc meets the straights
    let prev = curve.at(0);
    for (let k = 1; k <= 2000; k++) {
      const p = curve.at((k * curve.length) / 2000);
      expect(Math.hypot(p.x - prev.x, p.y - prev.y) * TILE_M).toBeLessThan((curve.length / 2000) * 1.01 + 1e-6);
      prev = p;
    }
  });

  it('the rame slows to trainTightCurveSpeed there and does whole laps', () => {
    const { w, train } = world(true);
    const curve = buildCurve(train);
    const s = sOfTile(curve, { tx: 20, ty: 12 });
    train.run.phase = 'running';
    expect(targetSpeed(train, curve, s, w.ctx)).toBeLessThanOrEqual(BALANCE.trainTightCurveSpeed + 1e-9);
    // two laps, slow in the tight bend
    train.run.phase = 'departing';
    let laps = 0, ran = false;
    for (let i = 0; i < 40000 && laps < 2; i++) {
      updateTrains(w.ctx, 0.05, []);
      const r = train.run;
      if (r.phase === 'running') {
        ran = true;
        if (Math.abs(r.s - s) < 0.3) expect(r.speed).toBeLessThanOrEqual(BALANCE.trainTightCurveSpeed + 1e-6);
      }
      if (ran && r.phase === 'idle') { laps++; ran = false; r.phase = 'departing'; }
    }
    expect(laps).toBe(2);
  });

  it('without the enclosure, the same loop is wide everywhere', () => {
    const { train } = world(false);
    expect(train.tiles.some((c) => c.tight)).toBe(false);
  });

  it('the corner of the enclosure the rame turns round is cut across, its monsters kept out of it', () => {
    const { w } = world(true);
    const cuts = trackCutCorners(w.builder);
    expect(cuts).toHaveLength(1);
    const e = [...w.builder.enclosures.values()][0];
    expect(cuts[0]).toMatchObject({ cx: 19.5, cy: 12.5, tx: 19, ty: 13, id: e.id });
    const b = enclosureBounds(rectsOf(e), 0.3, cuts);
    expect(inBounds(b, 19.05, 12.95)).toBe(false); // right in the corner
    expect(inBounds(b, 18.2, 14.2)).toBe(true); // further in
    expect(inBounds(b, 15.5, 13.5)).toBe(true); // the other corners as they were
    expect(inBounds(enclosureBounds(rectsOf(e), 0.3), 19.05, 12.95)).toBe(true);
  });
});
