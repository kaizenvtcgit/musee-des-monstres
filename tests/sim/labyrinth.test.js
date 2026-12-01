import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { mazeGraph, MAZE_POINTS, MAZE_COLS, MAZE_ROWS } from '../../src/config/labyrinth.js';
import { labyrinthLayout, labyrinthOf, checkLabyrinth, mazeWalk, mazeRoute } from '../../src/sim/labyrinth.js';
import { createVisitor, updateVisitor, scare } from '../../src/sim/visitors.js';
import { createRng } from '../../src/sim/rng.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';

const key = (c) => `${c.tx},${c.ty}`;

// A 30 x 30 map, the labyrinth anchored at (10, 10) (tiles x 6..13, y 7..13 at rot 0), a path along y = 14 (its
// entrance's foot (6, 14)) going round to x = 14 (its exit's foot (14, 8)).
function setup({ paths = true } = {}) {
  const grid = new Grid(30, 30);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  if (paths) {
    for (let x = 2; x <= 14; x++) builder.placePath(x, 14);
    for (let y = 5; y <= 13; y++) builder.placePath(14, y);
  }
  return { grid, wallet, builder };
}

describe('the labyrinth: its layout', () => {
  it('covers 8 x 7 tiles, its entrance on its +y side, its exit on its +x side, at rot 0', () => {
    const l = labyrinthLayout(10, 10, 0);
    expect(l.tiles).toHaveLength(56);
    expect(l.rect).toEqual({ x0: 6, y0: 7, x1: 13, y1: 13 });
    expect(key(l.footIn)).toBe('6,14');
    expect(key(l.footOut)).toBe('14,8');
    expect(key(l.minotaurGate)).toBe('13,6');
    // the model's entrance lands on the tile just inside its foot, its exit too
    const pin = l.point(MAZE_POINTS.visitorsIn.x, MAZE_POINTS.visitorsIn.z);
    expect(Math.round(pin.x)).toBe(6);
    expect(pin.y).toBeGreaterThan(13);
    expect(pin.y).toBeLessThan(13.5);
    const pout = l.point(MAZE_POINTS.visitorsOut.x, MAZE_POINTS.visitorsOut.z);
    expect(Math.round(pout.y)).toBe(8);
    expect(pout.x).toBeGreaterThan(13);
    expect(pout.x).toBeLessThan(13.5);
  });

  it('turns with its feet just outside it, on its sides', () => {
    for (const rot of [0, 1, 2, 3]) {
      const l = labyrinthLayout(10, 10, rot);
      const inside = (t) => t.tx >= l.rect.x0 && t.tx <= l.rect.x1 && t.ty >= l.rect.y0 && t.ty <= l.rect.y1;
      for (const f of [l.footIn, l.footOut, l.minotaurGate]) {
        expect(inside(f)).toBe(false);
        expect(l.tiles.some((t) => Math.abs(t.tx - f.tx) + Math.abs(t.ty - f.ty) === 1)).toBe(true);
      }
      const r = l.rect;
      expect((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)).toBe(56);
    }
  });
});

describe('the labyrinth: its maze', () => {
  const g = mazeGraph();
  const near = (a, b) => (g.get(`${a[0]},${a[1]}`) ?? []).some((n) => n[0] === b[0] && n[1] === b[1]);

  it('keeps the minotaur corridor apart: no way from the visitors into it', () => {
    for (let i = 0; i < MAZE_COLS; i++) expect(near([i, 0], [i, 1])).toBe(false);
    for (let i = 0; i < MAZE_COLS - 1; i++) expect(near([i, 0], [i + 1, 0])).toBe(true);
  });

  it('is walked cell to neighbouring cell, from the entrance to the exit, past both grilles', () => {
    for (let seed = 1; seed < 30; seed++) {
      const cells = mazeWalk(createRng(seed));
      expect(cells[0]).toEqual(MAZE_POINTS.visitorsIn.cell);
      expect(cells[cells.length - 1]).toEqual(MAZE_POINTS.visitorsOut.cell);
      for (let i = 1; i < cells.length; i++) expect(near(cells[i - 1], cells[i])).toBe(true);
      expect(cells.every(([, j]) => j > 0 && j < MAZE_ROWS)).toBe(true);
      expect(cells).toContainEqual(MAZE_POINTS.ambush.public);
      expect(cells).toContainEqual(MAZE_POINTS.final.public);
    }
  });

  it('sometimes takes a wrong turn, never always the same way', () => {
    const shortest = mazeWalk(() => 0.99).length; // never a detour
    expect(shortest).toBe(35);
    const lengths = Array.from({ length: 20 }, (_, k) => mazeWalk(createRng(k + 1)).length);
    expect(Math.max(...lengths)).toBeGreaterThan(shortest);
    expect(new Set(lengths).size).toBeGreaterThan(2);
  });
});

describe('the labyrinth: placing it', () => {
  it('lays a bit of path at its entrance and at its exit where there is none, paid with it', () => {
    const s = setup({ paths: false });
    const money = s.wallet.money;
    const r = s.builder.placeBuilding('labyrinth', 10, 10, { rot: 0 });
    expect(r.ok).toBe(true);
    expect(s.wallet.money).toBe(money - BALANCE.labyrinthCost - 2 * BALANCE.pathCost);
    expect(s.grid.isPath(6, 14)).toBe(true);
    expect(s.grid.isPath(14, 8)).toBe(true);
    expect(s.grid.isWalkable(6, 14)).toBe(true);
  });

  it('needs grass or a plain path at its entrance and exit, not something built there', () => {
    const s = setup({ paths: false });
    s.builder.placeBuilding('decoration', 14, 8, { look: 'parkBench' });
    expect(checkLabyrinth(s.builder, 10, 10, 0)).toMatchObject({ ok: false, reason: 'labyrinthNoPath', bad: [{ tx: 14, ty: 8 }] });
  });

  it('needs free grass under it; the paths at its feet stay', () => {
    const s = setup();
    const money = s.wallet.money;
    const r = s.builder.placeBuilding('labyrinth', 10, 10, { rot: 0 });
    expect(r.ok).toBe(true);
    expect(s.wallet.money).toBe(money - BALANCE.labyrinthCost);
    const b = s.builder.buildings.get(r.id);
    expect(b).toMatchObject({ type: 'labyrinth', x0: 6, y0: 7, x1: 13, y1: 13, rot: 0 });
    expect(s.grid.getTile(9, 10).occupant).toBe(r.id);
    // over it: no
    expect(s.builder.placeBuilding('labyrinth', 11, 10, { rot: 0 }).ok).toBe(false);
    // the paths at its feet cannot be taken away
    expect(s.builder.demolish(6, 14).ok).toBe(false);
    expect(s.builder.demolish(14, 8).ok).toBe(false);
    // demolished: its tiles are free again
    expect(s.builder.demolish(9, 10).ok).toBe(true);
    expect(s.grid.isFree(9, 10)).toBe(true);
  });
});

describe('the labyrinth: its visitors', () => {
  it('a visitor goes to it, through it, and comes out on the path at its exit, happier, only once', () => {
    const s = setup();
    const id = s.builder.placeBuilding('labyrinth', 10, 10, { rot: 0 }).id;
    const ctx = { grid: s.grid, builder: s.builder, monsters: new Map(), visitors: [], wallet: s.wallet, rng: () => 0.5, entrance: { tx: 2, ty: 14 } };
    const v = createVisitor({ tx: 2, ty: 14 });
    ctx.visitors.push(v);
    updateVisitor(v, ctx, 0.1);
    expect(v.target).toMatchObject({ kind: 'labyrinth', id });
    const before = v.satisfaction;
    let inside = false;
    for (let i = 0; i < 3000 && !(inside && v.state !== 'maze'); i++) {
      updateVisitor(v, ctx, 0.1);
      if (v.state === 'maze') {
        inside = true;
        // never out of it on the way
        const b = s.builder.buildings.get(id);
        expect(v.pos.x).toBeGreaterThanOrEqual(b.x0 - 1);
        expect(v.pos.x).toBeLessThanOrEqual(b.x1 + 1);
        expect(v.pos.y).toBeGreaterThanOrEqual(b.y0 - 1);
        expect(v.pos.y).toBeLessThanOrEqual(b.y1 + 1);
        scare(v); // (behind its walls, nothing frightens it)
        expect(v.state).toBe('maze');
      }
    }
    expect(inside).toBe(true);
    expect(v.state).toBe('walking');
    expect(key(v.tile)).toBe(key(labyrinthOf(s.builder.buildings.get(id)).footOut));
    expect(v.satisfaction).toBeCloseTo(Math.min(1, before + BALANCE.labyrinthSatisfaction), 1);
    expect(v.mazed).toBe(true);
    updateVisitor(v, ctx, 0.1);
    expect(v.target?.kind).not.toBe('labyrinth');
  });

  it('demolished while someone is in it: put back on the path at its entrance', () => {
    const s = setup();
    const id = s.builder.placeBuilding('labyrinth', 10, 10, { rot: 0 }).id;
    const ctx = { grid: s.grid, builder: s.builder, monsters: new Map(), visitors: [], wallet: s.wallet, rng: () => 0.5, entrance: { tx: 2, ty: 14 } };
    const v = createVisitor({ tx: 6, ty: 14 });
    Object.assign(v, { state: 'maze', target: { kind: 'labyrinth', id, tile: { tx: 6, ty: 14 } }, mazeFrom: { tx: 6, ty: 14 } });
    v.route = mazeRoute(s.builder.buildings.get(id), ctx.rng);
    for (let i = 0; i < 50; i++) updateVisitor(v, ctx, 0.1);
    s.builder.demolish(9, 10);
    updateVisitor(v, ctx, 0.1);
    expect(v.state).toBe('walking');
    expect(v.pos).toEqual({ x: 6, y: 14 });
  });

  it('is kept in a saved game', () => {
    const w = createInitialWorld(1);
    const b = { id: 'labyrinth99', type: 'labyrinth', x0: 1, y0: 1, x1: 8, y1: 7, price: 6000, fixed: false, rot: 0 };
    w.builder.buildings.set(b.id, b);
    const back = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    expect(back.builder.buildings.get('labyrinth99')).toMatchObject({ type: 'labyrinth', rot: 0 });
  });
});
