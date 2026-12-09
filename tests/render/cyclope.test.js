import { describe, it, expect } from 'vitest';
import { cyclopeShelterSize, shelterDoor, restSequence, sheepCount, CYCLOPE_SHELTER } from '../../src/render/cyclope.js';

const enc = (w, h) => ({ x0: 10, y0: 20, x1: 10 + w - 1, y1: 20 + h - 1, area: w * h });

describe('cyclope', () => {
  it('has a shelter only in enclosures with room for it', () => {
    expect(cyclopeShelterSize(enc(3, 8))).toBeNull();
    expect(cyclopeShelterSize(enc(4, 5)).scale).toBeLessThan(cyclopeShelterSize(enc(5, 5)).scale);
  });

  it('comes out of a 5x5 shelter inside the enclosure, clear of the hut', () => {
    const e = enc(5, 5);
    const s = cyclopeShelterSize(e);
    const sh = { ...s, x: e.x0 + s.offset, y: e.y0 + s.offset };
    const door = shelterDoor(sh, 0.6);
    expect(door.y).toBeLessThanOrEqual(e.y1 + 0.1);
    expect(Math.hypot(door.x - sh.x, door.y - sh.y)).toBeGreaterThanOrEqual(sh.radius + 0.6);
  });

  it('always gets up the way he sat down, with clips that were rendered', () => {
    for (const r of [0.1, 0.9]) {
      const seq = restSequence(() => r);
      expect(seq[0]).toEqual({ clip: 'assoit' });
      expect(seq.at(-1)).toEqual({ clip: 'assoit', reverse: true });
      for (const st of seq) expect(CYCLOPE_SHELTER.clips[st.clip]).toBeDefined();
    }
  });

  it('keeps 2 to 4 sheep', () => {
    expect(sheepCount(enc(4, 5))).toBe(2);
    expect(sheepCount(enc(6, 6))).toBe(4);
    expect(sheepCount(enc(10, 10))).toBe(4);
  });
});
