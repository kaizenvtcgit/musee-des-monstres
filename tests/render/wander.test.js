import { describe, it, expect } from 'vitest';
import { createWanderer, stepWander, findFreeSpot, enclosureBounds, inBounds, WALL_INSET, LURE_CHANCE } from '../../src/render/wander.js';
import { createRng } from '../../src/sim/rng.js';

const bounds = { minX: 0, maxX: 6, minY: 0, maxY: 4 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

describe('findFreeSpot', () => {
  it('returns a point inside the bounds, away from the others', () => {
    const rng = createRng(1);
    const others = [{ x: 1, y: 1, r: 0.5 }, { x: 4, y: 3, r: 0.5 }];
    for (let i = 0; i < 50; i++) {
      const p = findFreeSpot(bounds, others, 0.5, rng);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(6);
      for (const o of others) expect(dist(p, o)).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('stepWander', () => {
  it('walks to its goal and rests when the way is free', () => {
    const rng = createRng(2);
    const a = createWanderer({ x: 0.5, y: 0.5 }, 0.5);
    a.rest = 0;
    a.goal = { x: 3, y: 0.5 };
    for (let i = 0; i < 100; i++) stepWander(a, [], bounds, 0.1, rng);
    expect(a.goal === null || dist(a, { x: 3, y: 0.5 }) < 0.01).toBe(true);
  });

  it('never walks through a standing monster', () => {
    const rng = createRng(3);
    const rock = { x: 3, y: 2, r: 0.55 };
    const a = createWanderer({ x: 0.5, y: 2 }, 0.55);
    a.rest = 0;
    a.goal = { x: 5.5, y: 2 }; // straight through the other one
    for (let i = 0; i < 3000; i++) {
      stepWander(a, [rock], bounds, 0.05, rng);
      expect(dist(a, rock)).toBeGreaterThanOrEqual(1.1 - 1e-6);
    }
  });

  it('two moving monsters never overlap', () => {
    const rng = createRng(4);
    const a = createWanderer({ x: 1, y: 1 }, 0.55);
    const b = createWanderer({ x: 5, y: 3 }, 0.55);
    for (const w of [a, b]) w.rest = 0;
    let moved = 0;
    for (let i = 0; i < 6000; i++) {
      const ax = a.x;
      stepWander(a, [b], bounds, 0.05, rng);
      stepWander(b, [a], bounds, 0.05, rng);
      if (a.x !== ax) moved++;
      expect(dist(a, b)).toBeGreaterThanOrEqual(1.1 - 1e-6);
    }
    expect(moved).toBeGreaterThan(500); // they still stroll around
  });

  it('a monster that starts on top of another moves away instead of freezing', () => {
    const rng = createRng(5);
    const a = createWanderer({ x: 3, y: 2 }, 0.55);
    const b = { x: 3.2, y: 2, r: 0.55 };
    for (let i = 0; i < 400; i++) stepWander(a, [b], bounds, 0.05, rng);
    expect(dist(a, b)).toBeGreaterThanOrEqual(1.1 - 1e-6);
  });
});

describe('per-monster pace', () => {
  it('a slow monster walks at its own speed and rests as long as asked', async () => {
    const { createWanderer, stepWander } = await import('../../src/render/wander.js');
    const bounds = { minX: 0, maxX: 10, minY: 0, maxY: 10 };
    const w = createWanderer({ x: 1, y: 1 }, 0.4, { speed: 0.45, pause: [8, 8] });
    w.goal = { x: 9, y: 1 };
    stepWander(w, [], bounds, 1, () => 0.5);
    expect(w.x).toBeCloseTo(1.45, 5);
    w.goal = { x: 1.6, y: 1 };
    stepWander(w, [], bounds, 1, () => 0.5); // arrives: rests 8 s
    expect(w.rest).toBeCloseTo(8, 5);
  });
});

describe('enclosureBounds', () => {
  it('keeps the whole monster inside the walls', () => {
    const b = enclosureBounds([{ x0: 0, y0: 0, x1: 5, y1: 4 }], 0.75);
    // the inner side of the walls: -0.5 + WALL_INSET and 5.5 - WALL_INSET
    expect(b.minX - 0.75).toBeCloseTo(-0.5 + WALL_INSET);
    expect(b.maxX + 0.75).toBeCloseTo(5.5 - WALL_INSET);
    expect(b.minY - 0.75).toBeCloseTo(-0.5 + WALL_INSET);
    expect(b.maxY + 0.75).toBeCloseTo(4.5 - WALL_INSET);
  });

  it('gives a bigger monster less room', () => {
    const small = enclosureBounds([{ x0: 0, y0: 0, x1: 5, y1: 4 }], 0.5);
    const big = enclosureBounds([{ x0: 0, y0: 0, x1: 5, y1: 4 }], 1);
    expect(big.maxX - big.minX).toBeLessThan(small.maxX - small.minX);
  });

  it('keeps it in the middle of an enclosure too narrow for it', () => {
    const b = enclosureBounds([{ x0: 0, y0: 0, x1: 1, y1: 6 }], 1);
    expect(b.minX).toBe(0.5);
    expect(b.maxX).toBe(0.5);
  });

  it('in an L-shaped enclosure, keeps it away from the inner corner', () => {
    const L = [{ x0: 0, y0: 0, x1: 7, y1: 2 }, { x0: 0, y0: 0, x1: 2, y1: 7 }];
    const b = enclosureBounds(L, 0.8);
    expect(inBounds(b, 1, 1)).toBe(true);
    expect(inBounds(b, 5, 1)).toBe(true);
    expect(inBounds(b, 1, 5)).toBe(true);
    // just beyond the arms: its body would pass through the walls of the corner
    expect(inBounds(b, 2.5, 2.5)).toBe(false);
    expect(inBounds(b, 5, 6)).toBe(false);
  });

  it('every spot found is one where it fits', () => {
    const rng = createRng(4);
    const L = [{ x0: 0, y0: 0, x1: 7, y1: 2 }, { x0: 0, y0: 0, x1: 2, y1: 7 }];
    const b = enclosureBounds(L, 0.8);
    for (let i = 0; i < 40; i++) {
      const p = findFreeSpot(b, [], 0.5, rng);
      expect(inBounds(b, p.x, p.y)).toBe(true);
    }
  });
});

describe('a lure (the kraken over a tunnel)', () => {
  it('now and then the monster sets off towards it, kept inside its bounds', () => {
    const rng = createRng(5);
    let toLure = 0;
    const N = 600;
    for (let i = 0; i < N; i++) {
      const w = createWanderer({ x: 1, y: 1 }, 0.5);
      w.lure = { x: 3, y: 9 }; // beyond maxY: brought back to 4
      w.rest = 0.01;
      stepWander(w, [], bounds, 0.1, rng);
      if (w.goal && w.goal.x === 3 && w.goal.y === 4) toLure++;
    }
    expect(toLure / N).toBeGreaterThan(LURE_CHANCE - 0.08);
    expect(toLure / N).toBeLessThan(LURE_CHANCE + 0.08);
  });

  it('without a lure it never goes there on purpose', () => {
    const rng = createRng(5);
    const w = createWanderer({ x: 1, y: 1 }, 0.5);
    w.rest = 0.01;
    stepWander(w, [], bounds, 0.1, rng);
    expect(w.goal).not.toEqual({ x: 3, y: 4 });
  });
});
