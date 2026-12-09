import { describe, it, expect } from 'vitest';
import { napSequence, nextNapDelay, canStartNap, NAP_CLIPS, cerbereShelterSize, kennelDoor, kennelSequence } from '../../src/render/cerbere.js';

describe('cerbere', () => {
  it('lies down, sleeps a few breaths, then gets up', () => {
    const steps = napSequence(() => 0.5);
    expect(steps.map((s) => s.clip)).toEqual(['secouche', 'couche', 'sereleve']);
    expect(steps[1].repeat).toBeGreaterThanOrEqual(3);
    for (const s of steps) expect(NAP_CLIPS[s.clip]).toBeDefined();
  });
  it('waits a while between naps', () => {
    expect(nextNapDelay(() => 0)).toBeGreaterThanOrEqual(20);
    expect(nextNapDelay(() => 1)).toBeLessThanOrEqual(50);
  });
  it('only naps at a spot he has reached', () => {
    expect(canStartNap({ goal: null, rest: 3 })).toBe(true);
    expect(canStartNap({ goal: { x: 1, y: 1 }, rest: 0 })).toBe(false);
    expect(canStartNap({ goal: null, rest: 0.5 })).toBe(false); // hesitating in front of someone
  });
});

describe('niche du cerbère', () => {
  const enc = (w, h) => ({ x0: 10, y0: 10, x1: 10 + w - 1, y1: 10 + h - 1, area: w * h });
  it('needs a 3-tile side', () => {
    expect(cerbereShelterSize(enc(2, 8))).toBeNull();
    expect(cerbereShelterSize(enc(3, 4))).not.toBeNull();
  });
  it('he lies in front of the opening, outside the kennel', () => {
    const sh = { x: 10.5, y: 10.5, radius: 1.05 };
    const d = kennelDoor(sh, 0.6);
    expect(d.x).toBe(sh.x);
    expect(d.y - sh.y).toBeGreaterThan(sh.radius + 0.6);
  });
});

describe('dans la niche', () => {
  it('goes in, turns round, sleeps, gets up and comes out', () => {
    const steps = kennelSequence(() => 0);
    expect(steps.map((s) => s.clip)).toEqual(['entre', 'demitour', 'secouche', 'couche', 'sereleve', 'sort']);
    expect(steps[3].repeat).toBeGreaterThanOrEqual(3);
  });
});
