import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { BALANCE } from '../../src/config/balance.js';
import { checkTunnel, personDepth } from '../../src/sim/tunnel.js';
import { findPath } from '../../src/sim/pathfinding.js';
import { createMonster } from '../../src/sim/monsters.js';
import { createRng } from '../../src/sim/rng.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';

// a water basin on x 5..8, y 5..7; a path on y = 10 along the bottom
function setup(habitat = 'water') {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  const basin = builder.placeEnclosure(5, 5, 8, 7, habitat).id;
  return { grid, wallet, builder, basin };
}
const row = (y, x0, x1) => [{ tx: x0, ty: y }, { tx: x1, ty: y }];

describe('checkTunnel', () => {
  it('lays a tube under the basin, a ramp at each end, paths on the grass', () => {
    const { grid, builder } = setup();
    const r = checkTunnel(grid, builder, ...row(6, 3, 10));
    expect(r.ok).toBe(true);
    expect(r.tube.map((c) => c.tx)).toEqual([5, 6, 7, 8]);
    expect(r.ramps).toEqual([{ tx: 4, ty: 6, dx: 1, dy: 0 }, { tx: 9, ty: 6, dx: -1, dy: 0 }]);
    // grass tiles of the line: 3, 4, 9, 10 become paths
    expect(r.paths.map((c) => c.tx).sort((a, b) => a - b)).toEqual([3, 4, 9, 10]);
    expect(r.cost).toBe(4 * BALANCE.tunnelCostPerTile + 4 * BALANCE.pathCost);
  });

  it('only under a water basin', () => {
    const { grid, builder } = setup('lava');
    expect(checkTunnel(grid, builder, ...row(6, 3, 10)).reason).toBe('tunnelNotWater');
  });

  it('must pass under an enclosure', () => {
    const { grid, builder } = setup();
    expect(checkTunnel(grid, builder, ...row(12, 3, 10)).reason).toBe('tunnelNoWater');
    expect(checkTunnel(grid, builder, { tx: 6, ty: 6 }, { tx: 6, ty: 6 }).reason).toBe('tunnelTooShort');
  });

  it('drawn only part of the way: goes on across the basin, with its ramps and their feet', () => {
    const { grid, builder } = setup();
    // from the edge of the basin to the other edge, from inside it, released half-way: always the whole way across
    for (const [a, b] of [[4, 9], [5, 8], [6, 7], [3, 7], [2, 6]]) {
      const r = checkTunnel(grid, builder, ...row(6, a, b));
      expect(r.ok).toBe(true);
      expect(r.tube.map((c) => c.tx)).toEqual([5, 6, 7, 8]);
      expect(r.ramps.map((c) => c.tx)).toEqual([4, 9]);
      expect(r.line[0].tx).toBe(Math.min(a, 3));
      expect(r.line[r.line.length - 1].tx).toBe(10);
    }
    // the other way too
    expect(checkTunnel(grid, builder, ...row(6, 8, 5)).ramps.map((c) => c.tx)).toEqual([9, 4]);
  });

  it('no room for a ramp and its foot at the edge of the map', () => {
    const grid = new Grid(20, 20);
    const builder = new Builder(grid, new Wallet(100000));
    builder.placeEnclosure(1, 5, 4, 7, 'water');
    expect(checkTunnel(grid, builder, ...row(6, 6, 2)).reason).toBe('tunnelEnds');
  });

  it('not out of the basin and back into another one', () => {
    const { grid, builder } = setup();
    builder.placeEnclosure(10, 5, 12, 7, 'reef');
    expect(checkTunnel(grid, builder, ...row(6, 3, 14)).reason).toBe('tunnelBlocked');
  });

  it('not where a bridge goes, and no bridge over a tunnel', () => {
    const { grid, builder } = setup();
    expect(builder.placeBridge([3, 4, 5, 6, 7, 8, 9, 10].map((tx) => ({ tx, ty: 6 }))).ok).toBe(true);
    expect(checkTunnel(grid, builder, ...row(6, 2, 11)).ok).toBe(false);
    const other = setup();
    expect(other.builder.placeTunnel(...row(6, 3, 10)).ok).toBe(true);
    expect(other.builder.placeBridge([3, 4, 5, 6, 7, 8, 9, 10].map((tx) => ({ tx, ty: 6 }))).ok).toBe(false);
  });

  it('a column works too, any direction', () => {
    const { grid, builder } = setup();
    const r = checkTunnel(grid, builder, { tx: 6, ty: 10 }, { tx: 6, ty: 2 });
    expect(r.ok).toBe(true);
    expect(r.tube.map((c) => c.ty)).toEqual([7, 6, 5]);
    expect(r.ramps[0]).toEqual({ tx: 6, ty: 8, dx: 0, dy: -1 });
  });
});

describe('placeTunnel / demolish', () => {
  it('marks the tiles, pays, and can be walked through only from its ramps', () => {
    const { grid, wallet, builder } = setup();
    const money = wallet.money;
    const r = builder.placeTunnel(...row(6, 3, 10));
    expect(r.ok).toBe(true);
    expect(wallet.money).toBe(money - 4 * BALANCE.tunnelCostPerTile - 4 * BALANCE.pathCost);
    expect(grid.getTile(6, 6).tunnel).toBe(r.id);
    expect(grid.getTile(4, 6).ramp).toBe(r.id);
    expect(grid.isWalkable(6, 6)).toBe(true);
    expect(grid.canStep(4, 6, 5, 6)).toBe(true);
    // not from the side (through the glass, from the basin)
    expect(grid.canStep(6, 5, 6, 6)).toBe(false);
    expect(grid.canStep(6, 6, 6, 7)).toBe(false);
    // through, from one end to the other
    expect(findPath(grid, { tx: 3, ty: 6 }, { tx: 10, ty: 6 })).toHaveLength(7);
  });

  it('the tube counts as a place to watch the basin from', () => {
    const { builder, basin } = setup();
    const r = builder.placeTunnel(...row(6, 3, 10));
    expect(builder.accessTiles(basin)).toEqual(expect.arrayContaining([{ tx: 6, ty: 6 }]));
    // not from a ramp: one would stand over its stairwell
    expect(builder.accessTiles(basin)).not.toEqual(expect.arrayContaining([{ tx: 4, ty: 6 }]));
    expect(builder.tunnelAt(4, 6).id).toBe(r.id);
    expect(builder.tunnelAt(6, 6).id).toBe(r.id);
  });

  it('demolishing a tube tile takes the whole tunnel down; the paths stay', () => {
    const { grid, wallet, builder } = setup();
    const r = builder.placeTunnel(...row(6, 3, 10));
    const before = wallet.money;
    expect(builder.demolish(6, 6)).toEqual({ ok: true, id: r.id });
    expect(builder.tunnels.size).toBe(0);
    expect(grid.getTile(6, 6).tunnel).toBeNull();
    expect(grid.getTile(4, 6).ramp).toBeNull();
    expect(grid.getTile(4, 6).ground).toBe('path');
    expect(wallet.money).toBe(before + 4 * BALANCE.tunnelCostPerTile * BALANCE.demolishRefund);
  });

  it('demolishing a decoration over the tube takes the decoration away, not the tunnel', () => {
    const { builder } = setup();
    const r = builder.placeTunnel(...row(6, 3, 10));
    const d = builder.placeDecor(6, 6, 'sunkenChest');
    expect(d.ok).toBe(true);
    expect(builder.demolish(6, 6)).toEqual({ ok: true, id: d.id });
    expect(builder.tunnels.has(r.id)).toBe(true);
    expect(builder.demolish(6, 6)).toEqual({ ok: true, id: r.id });
  });

  it('demolishing the basin takes its tunnels down first', () => {
    const { grid, builder, basin } = setup();
    builder.placeTunnel(...row(6, 3, 10));
    builder.demolish(6, 6); // the tunnel
    builder.placeTunnel(...row(6, 3, 10));
    builder.enclosures.get(basin).monsterIds = [];
    expect(builder.demolish(4, 6).ok).toBe(true); // a ramp: the tunnel again
    builder.placeTunnel(...row(6, 3, 10));
    const tunnelId = [...builder.tunnels.keys()][0];
    // remove it via the enclosure: demolish a basin tile that is not the tube
    expect(builder.demolish(6, 5).ok).toBe(true);
    expect(builder.enclosures.has(basin)).toBe(false);
    expect(builder.tunnels.has(tunnelId)).toBe(false);
    expect(grid.getTile(6, 6).tunnel).toBeNull();
  });
});

describe('personDepth', () => {
  it('down in the tube, half-way on the ramp, not for someone walking past the ramp', () => {
    const { builder } = setup();
    builder.placeTunnel(...row(6, 3, 10));
    const tunnels = [...builder.tunnels.values()];
    expect(personDepth(tunnels, { pos: { x: 6, y: 6 }, tile: { tx: 6, ty: 6 } })).toBe(BALANCE.tunnelFloor);
    const onRamp = personDepth(tunnels, { pos: { x: 4, y: 6 }, tile: { tx: 4, ty: 6 }, path: [{ tx: 5, ty: 6 }] });
    expect(onRamp).toBeCloseTo(BALANCE.tunnelFloor / 2, 5);
    expect(personDepth(tunnels, { pos: { x: 4, y: 6 }, tile: { tx: 4, ty: 6 }, path: [{ tx: 4, ty: 7 }] })).toBe(0);
    expect(personDepth(tunnels, { pos: { x: 2, y: 6 }, tile: { tx: 2, ty: 6 } })).toBe(0);
  });
});

describe('visitors in a tunnel', () => {
  function ctxWithKraken() {
    const { grid, wallet, builder, basin } = setup();
    for (let x = 0; x <= 15; x++) builder.placePath(x, 10);
    for (let y = 7; y <= 9; y++) builder.placePath(3, y);
    const m = createMonster('kraken');
    m.state = 'enclosed';
    m.enclosureId = basin;
    Object.assign(builder.enclosures.get(basin), { monsterIds: [m.id], speciesId: 'kraken' });
    const ctx = { grid, builder, monsters: new Map([[m.id, m]]), entrance: { tx: 0, ty: 10 }, wallet, rng: createRng(3) };
    return { ctx, basin };
  }

  it('walk down a ramp into the tube and watch the kraken from there, with the bonus', () => {
    const gain = (inTunnel) => {
      const { ctx, basin } = ctxWithKraken();
      if (inTunnel) expect(ctx.builder.placeTunnel(...row(6, 3, 10)).ok).toBe(true);
      const tile = inTunnel ? { tx: 6, ty: 6 } : { tx: 6, ty: 8 };
      if (!inTunnel) ctx.builder.placePath(6, 8);
      const v = createVisitor(tile);
      v.satisfaction = 0;
      v.target = { kind: 'enclosure', id: basin, tile };
      v.path = [];
      updateVisitor(v, ctx, 0.1);
      expect(v.state).toBe('watching');
      return v.satisfaction;
    };
    expect(gain(true)).toBeCloseTo(gain(false) * (1 + BALANCE.tunnelViewBonus), 5);
  });

  it('a visitor going to watch from the tube gets there through a ramp', () => {
    const { ctx, basin } = ctxWithKraken();
    ctx.builder.placeTunnel(...row(6, 3, 10));
    const v = createVisitor(ctx.entrance);
    v.target = { kind: 'enclosure', id: basin, tile: { tx: 7, ty: 6 } };
    const seen = [];
    for (let i = 0; i < 600 && v.state !== 'watching'; i++) {
      updateVisitor(v, ctx, 0.1);
      seen.push(`${v.tile.tx},${v.tile.ty}`);
    }
    expect(v.state).toBe('watching');
    expect(v.tile).toEqual({ tx: 7, ty: 6 });
    expect(seen).toContain('4,6'); // the ramp
  });
});

describe('tunnels in the world', () => {
  function world() {
    const w = createInitialWorld(7);
    w.wallet.money = 100000;
    w.builder.placeEnclosure(5, 5, 8, 7, 'water');
    const r = w.builder.placeTunnel(...row(6, 3, 10));
    expect(r.ok).toBe(true);
    return { w, id: r.id };
  }

  it('a visitor in a removed tunnel is put back on a ramp', () => {
    const { w, id } = world();
    const v = { id: 'visT', pos: { x: 7, y: 6 }, tile: { tx: 7, ty: 6 }, path: [{ tx: 8, ty: 6 }] };
    w.visitors.push(v);
    w.builder.removeTunnel(id);
    expect(v.tile).toEqual({ tx: 9, ty: 6 });
    expect(v.path).toBeNull();
  });

  it('tunnels survive save and load; older saves load without any', () => {
    const { w, id } = world();
    const data = JSON.parse(JSON.stringify(serializeWorld(w)));
    const loaded = deserializeWorld(data);
    expect(loaded.builder.tunnels.get(id).tube).toHaveLength(4);
    expect(loaded.grid.getTile(6, 6).tunnel).toBe(id);
    expect(loaded.grid.getTile(9, 6).ramp).toBe(id);
    delete data.builder.tunnels;
    data.grid.tiles = data.grid.tiles.map((t) => t.slice(0, 3));
    const old = deserializeWorld(data);
    expect(old.builder.tunnels.size).toBe(0);
    expect(old.grid.tiles.every((t) => t.tunnel === null && t.ramp === null)).toBe(true);
  });
});

describe('the way onto a bridge or into a tunnel stays open', () => {
  it('the path at the foot of a ramp cannot be demolished, nor anything built there', () => {
    const { grid, builder } = setup();
    builder.placeTunnel(...row(6, 3, 10));
    expect(builder.demolish(3, 6)).toEqual({ ok: false, reason: 'stairFoot' });
    expect(grid.getTile(3, 6).ground).toBe('path');
    // the other paths of the line still can
    builder.placePath(2, 6);
    expect(builder.demolish(2, 6).ok).toBe(true);
  });

  it('the same for the foot of a bridge stair', () => {
    const { grid, builder } = setup();
    expect(builder.placeBridge([3, 4, 5, 6, 7, 8, 9, 10].map((tx) => ({ tx, ty: 6 }))).ok).toBe(true);
    // stairs at 4 and 9 (the ends of the deck), their feet at 3 and 10
    expect(builder.demolish(10, 6)).toEqual({ ok: false, reason: 'stairFoot' });
    expect(grid.getTile(10, 6).ground).toBe('path');
  });

  it('once the tunnel is gone, its paths can be demolished', () => {
    const { builder } = setup();
    const r = builder.placeTunnel(...row(6, 3, 10));
    builder.removeTunnel(r.id);
    expect(builder.demolish(3, 6).ok).toBe(true);
  });

  it('nothing is built on the foot of a stair (an older game where it was left as grass)', () => {
    const { grid, builder } = setup();
    builder.placeTunnel(...row(6, 3, 10));
    grid.setGround(10, 6, 'grass');
    expect(builder.placeBuilding('snack', 10, 6).reason).toBe('occupied');
    expect(builder.placeEnclosure(10, 6, 12, 8, 'dark').reason).toBe('occupied');
  });
});

describe('stairs and ramps have railings on their sides', () => {
  it('a ramp is walked onto only from its foot (or from its tube), never from the side', () => {
    const { grid, builder } = setup();
    builder.placeTunnel(...row(6, 3, 10));
    for (const y of [5, 7]) builder.placePath(4, y); // a path along the basin, crossing the ramp at (4, 6)
    expect(grid.canStep(3, 6, 4, 6)).toBe(true); // from its foot
    expect(grid.canStep(4, 6, 5, 6)).toBe(true); // into the tube
    expect(grid.canStep(4, 5, 4, 6)).toBe(false); // from the side
    expect(grid.canStep(4, 6, 4, 7)).toBe(false);
    // the path along the basin is cut there: around, or not at all
    expect(findPath(grid, { tx: 4, ty: 5 }, { tx: 4, ty: 7 })).toBeNull();
  });

  it('the same for the stairs of a bridge', () => {
    const { grid, builder } = setup();
    expect(builder.placeBridge([3, 4, 5, 6, 7, 8, 9, 10].map((tx) => ({ tx, ty: 6 }))).ok).toBe(true);
    builder.placePath(4, 5);
    expect(grid.canStep(3, 6, 4, 6)).toBe(true);
    expect(grid.canStep(4, 5, 4, 6)).toBe(false);
    // and nobody stops on the steps to watch the basin
    expect(builder.accessTiles([...builder.enclosures.keys()][0])).not.toEqual(expect.arrayContaining([{ tx: 4, ty: 6 }]));
  });

  it('back to a plain path once the tunnel is gone, and kept by a save', () => {
    const { grid, builder } = setup();
    const r = builder.placeTunnel(...row(6, 3, 10));
    builder.placePath(4, 5);
    builder.removeTunnel(r.id);
    expect(grid.canStep(4, 5, 4, 6)).toBe(true);
    const w = createInitialWorld(7);
    w.wallet.money = 100000;
    w.builder.placeEnclosure(5, 5, 8, 7, 'water');
    w.builder.placeTunnel(...row(6, 3, 10));
    w.builder.placePath(4, 5);
    const loaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    expect(loaded.grid.canStep(4, 5, 4, 6)).toBe(false);
    expect(loaded.grid.canStep(3, 6, 4, 6)).toBe(true);
  });
});
