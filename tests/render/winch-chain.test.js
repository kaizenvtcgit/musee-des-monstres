import { describe, it, expect } from 'vitest';
import { winchChain, LINK, DRUM, PULLEY } from '../../src/render3d/winch-chain.js';

const positions = (chain, out) => {
  const pts = [];
  chain.place(out, (i, p) => { pts[i] = p.clone(); });
  return pts;
};

describe('winch chain', () => {
  const chain = winchChain(3);

  it('keeps its links one pitch apart (none is stretched)', () => {
    for (const out of [0.25, 1.4, 3]) {
      const pts = positions(chain, out);
      for (let i = 1; i < pts.length; i++) {
        const d = pts[i].distanceTo(pts[i - 1]);
        expect(d).toBeLessThanOrEqual(LINK + 1e-3);
        expect(d).toBeGreaterThan(LINK * 0.85); // a chord round a wheel is a little shorter
      }
    }
  });

  it('slides its links along the way when chain is paid out', () => {
    const a = positions(chain, 1), b = positions(chain, 1 + 10 * LINK);
    // a link round the pulley or on the beam is where the link ten further was, before
    for (const i of [33, 45, 56]) expect(b[i + 10].distanceTo(a[i])).toBeLessThan(1e-4);
    // the basket's link hangs ten links lower
    expect(a[0].y - b[0].y).toBeCloseTo(10 * LINK, 5);
    expect(a[0].z).toBeCloseTo(PULLEY.z + PULLEY.r, 5);
  });

  it('is wound round the drum, at least a turn, side by side between its flanges', () => {
    for (const out of [0.25, 3]) {
      const wound = chain.place(out, () => {});
      expect(wound / (2 * Math.PI * DRUM.r)).toBeGreaterThan(1.2);
      const pts = positions(chain, out);
      const onDrum = pts.filter((p) => Math.abs(Math.hypot(p.y - DRUM.y, p.z - DRUM.z) - DRUM.r) < 1e-6);
      expect(onDrum.length).toBeGreaterThan(40);
      for (const p of onDrum) expect(Math.abs(p.x)).toBeLessThan(0.235);
    }
    // less chain on the drum when the basket is down
    expect(chain.place(3, () => {})).toBeLessThan(chain.place(0.25, () => {}) - 2.7);
  });
});
