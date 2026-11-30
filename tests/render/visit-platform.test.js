import { describe, it, expect } from 'vitest';
import { WalkMode } from '../../src/render3d/visit.js';
import { T } from '../../src/render3d/park-scene.js';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { BALANCE } from '../../src/config/balance.js';

// "Marche à pied" onto a feeding platform: a path along y = 9 (x 0 to 15), a water basin on x 2..9, y 12..15, the
// platform on x 3..6, y 10..11 (anchored at (5, 11), rot 0), its stairs at (4, 10) from the path at (4, 9).
function walker() {
  const grid = new Grid(20, 20);
  const builder = new Builder(grid, new Wallet(100000));
  for (let x = 0; x <= 15; x++) builder.placePath(x, 9);
  builder.placeEnclosure(2, 12, 9, 15, 'water');
  expect(builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 }).ok).toBe(true);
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

describe('walking onto a feeding platform', () => {
  it('goes up its stairs from the path onto its deck', () => {
    const w = walker();
    w.pos = { x: 4 * T, z: 9 * T };
    w.yaw = Math.PI; // towards +z
    walk(w, 3);
    expect(w.pos.z / T).toBeGreaterThan(10.4);
    expect(w.height()).toBeCloseTo(BALANCE.feedingDeckHeight, 5);
  });

  it('stays on the ground walking along the path in front of it', () => {
    const w = walker();
    w.pos = { x: 1 * T, z: 9 * T };
    w.yaw = -Math.PI / 2; // towards +x, past its stairs
    walk(w, 8);
    expect(w.pos.x / T).toBeGreaterThan(6);
    expect(Math.round(w.pos.z / T)).toBe(9);
    expect(w.height()).toBe(0);
  });

  it('cannot climb onto it beside its stairs, nor jump off its side', () => {
    const w = walker();
    w.pos = { x: 6 * T, z: 9 * T };
    w.yaw = Math.PI; // towards +z, at the back of the platform, not its door
    walk(w, 3);
    expect(Math.round(w.pos.z / T)).toBe(9);
    w.pos = { x: 5 * T, z: 10.5 * T }; // on the deck (the visitors' side)
    w.yaw = 0; // towards -z, over its back edge
    walk(w, 3);
    expect(Math.round(w.pos.z / T)).toBe(10);
    expect(w.height()).toBeCloseTo(BALANCE.feedingDeckHeight, 5);
  });
});

describe('entering walk mode again', () => {
  it('starts where asked even if it was last left on the deck', () => {
    const w = walker();
    Object.assign(w, {
      park: { s3: { fog: { near: 0, far: 0 } } },
      camera: { position: { set() {} }, rotation: { set() {} }, updateProjectionMatrix() {} },
      buildDom() {},
      bindInput() {},
    });
    w.pos = { x: 6 * T, z: 10.5 * T }; // left on the deck
    w.enter({ x: 1 * T, z: 9 * T, yaw: 0 });
    expect(w.pos).toEqual({ x: 1 * T, z: 9 * T });
  });
});
