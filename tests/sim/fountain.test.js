import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { initNeeds } from '../../src/sim/needs.js';
import { fountainSpots, fountainTile, postsOf } from '../../src/sim/fountain.js';

// A path along y = 10, x 0..15; a fountain on (8, 11), facing the path (rot 2: its front toward -y).
function setup() {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 15; x++) builder.placePath(x, 10);
  const visitors = [];
  const ctx = { grid, builder, wallet, monsters: new Map(), visitors, entrance: { tx: 0, ty: 10 }, rng: createRng(5) };
  const before = wallet.money;
  const id = builder.placeBuilding('fountain', 8, 11, { rot: 2 }).id;
  return { ctx, id, b: builder.buildings.get(id), paid: before - wallet.money, before };
}
function thirsty(ctx, at) {
  const v = createVisitor(at);
  initNeeds(v, ctx.rng);
  v.age = v.needs.thirstAt;
  ctx.visitors.push(v);
  return v;
}
const step = (ctx, n = 1) => {
  for (let i = 0; i < n; i++) for (const v of ctx.visitors) updateVisitor(v, ctx, 0.1);
};

describe('the Kelpie\'s drinking fountain', () => {
  it('costs its price, stands at the front of its tile, its two posts on the path in front', () => {
    const { ctx, b, paid } = setup();
    expect(paid).toBe(BALANCE.fountainCost);
    expect(fountainTile(ctx.grid, b)).toEqual({ tx: 8, ty: 10 });
    const s = fountainSpots(ctx.grid, b);
    for (const p of [s.drink, s.bottle]) {
      expect(Math.round(p.x)).toBe(8);
      expect(Math.round(p.y)).toBe(10);
    }
    expect(Math.hypot(s.drink.x - s.bottle.x, s.drink.y - s.bottle.y)).toBeGreaterThan(0.15);
  });

  it('two at a time; the third waits, then takes the post freed first', () => {
    const { ctx, b, before } = setup();
    const vs = [thirsty(ctx, { tx: 7, ty: 10 }), thirsty(ctx, { tx: 7, ty: 10 }), thirsty(ctx, { tx: 9, ty: 10 })];
    let most = 0, waited = false;
    for (let i = 0; i < 400 && !vs.every((v) => v.needs.drank); i++) {
      step(ctx);
      const p = postsOf(ctx, b);
      const busy = [p.drink, p.bottle].filter(Boolean);
      expect(new Set(busy).size).toBe(busy.length);
      most = Math.max(most, busy.length);
      if (vs.some((v) => v.state === 'fountain' && !v.fount.post)) waited = true;
    }
    expect(vs.every((v) => v.needs.drank)).toBe(true);
    expect(most).toBe(2);
    expect(waited).toBe(true);
    expect(ctx.wallet.money).toBe(before - BALANCE.fountainCost); // free
  });

  it('taken down while one drinks: it walks on, back on the path', () => {
    const { ctx } = setup();
    const v = thirsty(ctx, { tx: 7, ty: 10 });
    for (let i = 0; i < 100 && !(v.state === 'fountain' && v.fount.post); i++) step(ctx);
    expect(v.state).toBe('fountain');
    ctx.builder.demolish(8, 11);
    step(ctx);
    expect(v.state).not.toBe('fountain');
    expect(v.fount).toBe(null);
    expect(ctx.grid.isPath(v.tile.tx, v.tile.ty)).toBe(true);
    expect(Math.hypot(v.pos.x - v.tile.tx, v.pos.y - v.tile.ty)).toBeLessThan(0.1);
  });
});
