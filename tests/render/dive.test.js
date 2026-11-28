import { describe, it, expect } from 'vitest';
import { createDiver, stepDiver, diveLimit, DIVE } from '../../src/render/dive.js';
import { createRng } from '../../src/sim/rng.js';

const run = (d, sec, limit, rng, opts) => {
  const seen = [];
  for (let t = 0; t < sec; t += 0.1) seen.push(stepDiver(d, 0.1, limit, rng, opts));
  return seen;
};

describe('a kraken diving', () => {
  it('starts at the surface, then now and then dives deep and comes back up', () => {
    const rng = createRng(2);
    const d = createDiver(rng);
    expect(d.depth).toBe(0);
    const seen = run(d, 240, 2.8, rng);
    expect(Math.max(...seen)).toBeGreaterThan(2.8 * 0.6); // deep under
    expect(Math.max(...seen)).toBeLessThanOrEqual(2.8);
    // and back up to breathe in between
    const surfaced = seen.filter((v) => v < 0.05).length / seen.length;
    expect(surfaced).toBeGreaterThan(0.15);
    expect(surfaced).toBeLessThan(0.8);
  });

  it('never deeper than allowed here, and comes up quickly when the limit rises (near the tunnel)', () => {
    const rng = createRng(4);
    const d = createDiver(rng);
    run(d, 240, 2.8, rng);
    d.under = true; d.target = 1; d.timer = 100; d.depth = 2.8;
    const seen = run(d, 2, 0.2, rng);
    expect(seen[seen.length - 1]).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(seen[0]).toBeGreaterThan(2.8 - DIVE.rise * 0.1 - 1e-9);
  });

  it('comes back up to breathe calmly', () => {
    const rng = createRng(8);
    const d = createDiver(rng);
    d.under = true; d.target = 1; d.timer = 0.05; d.depth = 2.5;
    stepDiver(d, 0.1, 2.8, rng); // its time down there is over
    expect(d.under).toBe(false);
    expect(d.depth).toBeCloseTo(2.5 - DIVE.up * 0.1, 9);
  });

  it('stays at the surface when told to (going into its shelter)', () => {
    const rng = createRng(6);
    const d = createDiver(rng);
    d.under = true; d.target = 1; d.timer = 100; d.depth = 2;
    const seen = run(d, 3, 2.8, rng, { surface: true });
    expect(seen[seen.length - 1]).toBe(0);
  });
});

describe('diveLimit', () => {
  const tube = [{ tx: 10, ty: 5 }, { tx: 11, ty: 5 }];
  it('the full depth far from any tunnel, almost none right over it, in between in between', () => {
    expect(diveLimit(3, 0, [], 2.5, 2.8)).toBe(2.8);
    expect(diveLimit(10.5, 5, tube, 2.5, 2.8)).toBe(DIVE.overTube);
    expect(diveLimit(10.5, 5 + 0.5 + DIVE.near / 2.5 - 0.01, tube, 2.5, 2.8)).toBeCloseTo(DIVE.overTube, 1);
    expect(diveLimit(10.5, 5 + 0.5 + DIVE.far / 2.5 + 0.01, tube, 2.5, 2.8)).toBe(2.8);
    const mid = diveLimit(10.5, 5 + 0.5 + (DIVE.near + DIVE.far) / 5, tube, 2.5, 2.8);
    expect(mid).toBeGreaterThan(DIVE.overTube);
    expect(mid).toBeLessThan(2.8);
  });
});
