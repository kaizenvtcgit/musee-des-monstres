import { describe, it, expect } from 'vitest';
import { WalkMode } from '../../src/render3d/visit.js';
import { T } from '../../src/render3d/park-scene.js';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { BALANCE } from '../../src/config/balance.js';

// "Marche à pied" down a tunnel: a basin on x 5..8, y 5..7, a tunnel along y = 6 (ramps at x 4 and 9, feet at
// 3 and 10), a path along x = 4 crossing the west ramp.
function walker() {
  const grid = new Grid(20, 20);
  const builder = new Builder(grid, new Wallet(100000));
  builder.placeEnclosure(5, 5, 8, 7, 'water');
  for (let y = 2; y <= 10; y++) builder.placePath(4, y);
  expect(builder.placeTunnel({ tx: 3, ty: 6 }, { tx: 10, ty: 6 }).ok).toBe(true);
  const w = Object.create(WalkMode.prototype);
  Object.assign(w, {
    world: { grid, builder, entrance: { tx: 0, ty: 0 } },
    park: { s3: { fog: null } },
    keys: new Set(['KeyW']),
    touch: { move: null },
    camera: { position: { set() {} }, rotation: { set() {} } },
    yaw: 0, pitch: 0, bob: 0, down: false,
  });
  return w;
}
const walk = (w, sec, fps = 60) => { for (let i = 0; i < sec * fps; i++) w.update(1 / fps); };

describe('walking down a tunnel', () => {
  it('goes down the ramp from its foot into the tube', () => {
    const w = walker();
    w.pos = { x: 2.6 * T, z: 6 * T };
    w.yaw = -Math.PI / 2; // towards +x
    walk(w, 5);
    expect(w.pos.x / T).toBeGreaterThan(5);
    expect(w.depth()).toBe(BALANCE.tunnelFloor);
  });

  it('comes back up out of the tube, running too', () => {
    for (const run of [false, true]) {
      const w = walker();
      if (run) w.keys.add('ShiftLeft');
      w.pos = { x: 6 * T, z: 6 * T };
      w.down = true;
      w.yaw = Math.PI / 2; // towards -x
      walk(w, 6);
      expect(w.pos.x / T).toBeLessThan(3);
      expect(w.down).toBe(false);
      expect(w.depth()).toBe(0);
    }
  });

  it('walking along the path across the ramp: stops at its wall, up on the ground, and can turn back', () => {
    const w = walker();
    w.pos = { x: 4 * T, z: 9 * T };
    w.yaw = 0; // towards -z
    walk(w, 4);
    expect(w.down).toBe(false);
    expect(w.depth()).toBe(0);
    expect(w.pos.z / T).toBeGreaterThan(6.4);
    const z = w.pos.z;
    w.yaw = Math.PI;
    walk(w, 1);
    expect(w.pos.z).toBeGreaterThan(z + 1);
  });
});
