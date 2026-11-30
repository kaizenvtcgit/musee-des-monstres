import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createMonster } from '../../src/sim/monsters.js';
import { createRng } from '../../src/sim/rng.js';
import { createVisitor, updateVisitor, takeCash } from '../../src/sim/visitors.js';
import { findPath } from '../../src/sim/pathfinding.js';
import { lecternEnclosure, readsLectern } from '../../src/sim/lectern.js';
import { pathFurnitureAt, pathSpotOk } from '../../src/sim/pathfurniture.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';

// A path along y = 10 (x 0 to 15); an enclosure of golems on x 2..5, y 7..9, right above it.
function setup() {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 15; x++) builder.placePath(x, 10);
  const monsters = new Map();
  const id = builder.placeEnclosure(2, 7, 5, 9, 'forest').id;
  const m = createMonster('golem');
  Object.assign(m, { state: 'enclosed', enclosureId: id });
  Object.assign(builder.enclosures.get(id), { monsterIds: [m.id], speciesId: 'golem' });
  monsters.set(m.id, m);
  const ctx = { grid, builder, monsters, entrance: { tx: 0, ty: 10 }, wallet, rng: createRng(3) };
  return { ctx, builder, grid, wallet, id };
}

describe('lectern on a path', () => {
  it('goes on a path tile along an enclosure, its back to it, without taking the tile', () => {
    const { builder, grid, wallet, id } = setup();
    const money = wallet.money;
    const r = builder.placeBuilding('lectern', 3, 10);
    expect(r.ok).toBe(true);
    expect(wallet.money).toBe(money - BALANCE.lecternCost);
    const b = builder.buildings.get(r.id);
    expect(b).toMatchObject({ type: 'lectern', onPath: true, x0: 3, y0: 10, rot: 0 }); // facing +y: the enclosure is at -y
    expect(grid.getTile(3, 10).occupant).toBe(null);
    expect(grid.isPath(3, 10)).toBe(true);
    expect(lecternEnclosure(builder, b).id).toBe(id);
    expect(pathFurnitureAt(builder, 3, 10)).toBe(b);
  });

  it('is refused on a path away from any enclosure, or where one already stands', () => {
    const { builder } = setup();
    expect(builder.placeBuilding('lectern', 12, 10)).toEqual({ ok: false, reason: 'lecternPlace' });
    builder.placeBuilding('lectern', 3, 10);
    expect(builder.placeBuilding('lectern', 3, 10)).toEqual({ ok: false, reason: 'occupied' });
    expect(builder.placeBuilding('atm', 3, 10)).toEqual({ ok: false, reason: 'occupied' });
  });

  it('the visitors still walk through its tile, and read it from there', () => {
    const { ctx, builder, grid, id } = setup();
    builder.placeBuilding('lectern', 3, 10);
    expect(findPath(grid, { tx: 0, ty: 10 }, { tx: 8, ty: 10 })?.some((p) => p.tx === 3)).toBe(true);
    expect(readsLectern(builder, { tx: 3, ty: 10 }, id)).toBe(true);
    expect(readsLectern(builder, { tx: 4, ty: 10 }, id)).toBe(true);
    expect(readsLectern(builder, { tx: 2, ty: 10 }, id)).toBe(true);
    expect(readsLectern(builder, { tx: 5, ty: 10 }, id)).toBe(false);
    const v = createVisitor(ctx.entrance);
    let passed = false;
    for (let i = 0; i < 400; i++) { updateVisitor(v, ctx, 0.1); if (v.tile.tx >= 3) passed = true; }
    expect(passed).toBe(true);
    expect(v.visited).toBeGreaterThan(0);
    expect(v.stuck).toBe(0);
  });

  it('demolishing its tile takes it away first, the path stays', () => {
    const { builder, grid, wallet } = setup();
    const r = builder.placeBuilding('lectern', 3, 10);
    const money = wallet.money;
    expect(builder.demolish(3, 10)).toEqual({ ok: true, id: r.id });
    expect(builder.buildings.has(r.id)).toBe(false);
    expect(grid.isPath(3, 10)).toBe(true);
    expect(wallet.money).toBe(money + BALANCE.lecternCost * BALANCE.demolishRefund);
  });

  it('is kept by a saved game', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 30; x <= 34; x++) w.builder.placePath(x, 30);
    w.builder.placeEnclosure(30, 27, 32, 29, 'forest');
    const r = w.builder.placeBuilding('lectern', 31, 30);
    expect(r.ok).toBe(true);
    const back = deserializeWorld(serializeWorld(w));
    expect(back.builder.buildings.get(r.id)).toMatchObject({ type: 'lectern', onPath: true, x0: 31, y0: 30 });
    expect(back.grid.getTile(31, 30).occupant).toBe(null);
  });
});

describe('cash machine on a path', () => {
  it('goes on any plain path tile, its back to a side that is not a path', () => {
    const { builder, grid } = setup();
    expect(pathSpotOk(builder, 'atm', 12, 10)).toBe(true);
    const r = builder.placeBuilding('atm', 12, 10);
    expect(r.ok).toBe(true);
    const b = builder.buildings.get(r.id);
    expect(b.onPath).toBe(true);
    expect([0, 2]).toContain(b.rot); // its back to the grass above or below
    expect(grid.getTile(12, 10).occupant).toBe(null);
  });

  it('a visitor walking on its tile, or next to it, takes cash', () => {
    const { ctx, builder } = setup();
    builder.placeBuilding('atm', 12, 10);
    for (const [tx, ok] of [[12, true], [11, true], [9, false]]) {
      const v = createVisitor(ctx.entrance);
      v.tile = { tx, ty: 10 };
      takeCash(v, ctx);
      expect(!!v.cash, `x ${tx}`).toBe(ok);
    }
  });
});
