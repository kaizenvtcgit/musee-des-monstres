import { describe, it, expect } from 'vitest';
import { fireBreathDir, insideEnclosure, dirVector } from '../../src/render/firebreath.js';

const big = { x0: 0, y0: 0, x1: 9, y1: 9 };

describe('fireBreathDir', () => {
  it('keeps the direction it faces when the flames fit', () => {
    expect(fireBreathDir(big, 4.5, 4.5, 3)).toBe(3);
  });

  it('turns away from a nearby wall', () => {
    // facing +y (d0), right against the wall at y = 9.5
    const d = fireBreathDir(big, 4.5, 9, 0);
    expect(d).not.toBeNull();
    expect(dirVector(d).y).toBeLessThan(0.01); // along the wall or away from it
  });

  it('never breathes in an enclosure too small for the flames', () => {
    expect(fireBreathDir({ x0: 0, y0: 0, x1: 2, y1: 2 }, 1, 1, 0)).toBeNull();
  });

  it('follows the shape of an L-shaped enclosure', () => {
    const L = { x0: 0, y0: 0, x1: 9, y1: 9, rects: [{ x0: 0, y0: 0, x1: 9, y1: 2 }, { x0: 0, y0: 0, x1: 2, y1: 9 }] };
    expect(insideEnclosure(L, 6, 6)).toBe(false);
    // at the corner of the L, facing the missing part: it turns along an arm
    const d = fireBreathDir(L, 1, 1, 1);
    expect(d === 0 || d === 2).toBe(true);
  });
});
