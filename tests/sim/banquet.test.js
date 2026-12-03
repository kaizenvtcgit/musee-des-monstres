import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { initNeeds } from '../../src/sim/needs.js';
import { seekShelter } from '../../src/sim/refuge.js';
import { banquetOf, checkBanquet, BANQUET_PLACES } from '../../src/sim/banquet.js';

// A path along y = 20, x 0..30; a snack stand at (5, 21); the banquet anchored on (15, 17) at rot 0: tiles
// 12..18 x 14..19, its foot (15, 20).
function setup({ banquet = true } = {}) {
  const grid = new Grid(40, 40);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 30; x++) builder.placePath(x, 20);
  const visitors = [];
  const ctx = { grid, builder, wallet, monsters: new Map(), visitors, entrance: { tx: 0, ty: 20 }, rng: createRng(3) };
  const snack = builder.placeBuilding('snack', 5, 21);
  const r = banquet ? builder.placeBuilding('banquet', 15, 17, { rot: 0 }) : null;
  return { ctx, r, b: r && builder.buildings.get(r.id), snack: builder.buildings.get(snack.id) };
}
// a visitor with no need, no injury, at (tx, ty)
function visitor(ctx, tx, ty) {
  const v = createVisitor({ tx, ty });
  initNeeds(v, ctx.rng);
  Object.assign(v.needs, { thirstAt: 1e9, toiletAt: 1e9 });
  Object.assign(v, { boboAt: null, malaiseDone: true, satisfaction: 0.5 });
  ctx.visitors.push(v);
  return v;
}
// at the snack stand, buying something to eat
function buying(ctx, snack) {
  const t = ctx.builder.accessTiles(snack.id)[0];
  const v = visitor(ctx, t.tx, t.ty);
  Object.assign(v, { target: { kind: 'snack', id: snack.id, tile: { ...t } }, path: [], age: 100 });
  return v;
}
const step = (ctx, n = 1) => {
  for (let i = 0; i < n; i++) for (const v of ctx.visitors) if (v.age !== undefined) updateVisitor(v, ctx, 0.1);
};
// sent to a place of the banquet, at its foot
function sent(ctx, b, what, place) {
  const f = banquetOf(b).foot;
  const v = visitor(ctx, f.tx, f.ty);
  if (what === 'eat') b.seats[place] = v.id;
  Object.assign(v, { ate: true, target: { kind: 'banquet', id: b.id, tile: { ...f }, what, place }, path: [] });
  return v;
}

describe('the banquet', () => {
  it('stands on 7 x 6 tiles with its foot on the path; 36 seats and one standing place at the end of a table', () => {
    const { ctx, r, b } = setup();
    expect(r.ok).toBe(true);
    expect([b.x1 - b.x0 + 1, b.y1 - b.y0 + 1]).toEqual([7, 6]);
    expect(banquetOf(b).foot).toEqual({ tx: 15, ty: 20 });
    expect(BANQUET_PLACES.length).toBe(37);
    expect(checkBanquet(ctx.builder, 30, 2, 2)).toMatchObject({ ok: false });
  });

  it('bought at the snack stand: it sits at a table, eats, goes by the sorting bins, then walks on happier', () => {
    const { ctx, b, snack } = setup();
    const v = buying(ctx, snack);
    step(ctx);
    expect(v.ate).toBe(true);
    expect(v.target).toMatchObject({ kind: 'banquet', id: b.id, what: 'eat' });
    const phases = [];
    let sat = 0;
    for (let i = 0; i < 1500; i++) {
      step(ctx);
      if (v.feast && phases[phases.length - 1] !== v.feast.phase) phases.push(v.feast.phase);
      if (v.feast?.phase === 'eat') sat = v.satisfaction;
      if (phases.includes('out') && v.state === 'walking') break;
    }
    expect(phases).toEqual(['in', 'eat', 'tri', 'out']);
    expect(v.state).not.toBe('banquet');
    expect(v.satisfaction).toBeCloseTo(sat + BALANCE.banquetBonus, 5);
  });

  it('full, or none near: it eats at the snack stand as before', () => {
    const { ctx, b, snack } = setup();
    b.seats.forEach((_, i) => {
      b.seats[i] = `diner${i}`;
      ctx.visitors.push({ id: `diner${i}`, state: 'banquet', feast: { id: b.id, what: 'eat', place: i }, pos: { x: 0, y: 0 }, tile: { tx: 0, ty: 0 } });
    });
    const v = buying(ctx, snack);
    step(ctx);
    expect(v.state).toBe('shopping');
    const far = setup({ banquet: false });
    const w = buying(far.ctx, far.snack);
    step(far.ctx);
    expect(w.state).toBe('shopping');
  });

  it('its drinking fountain quenches the thirst, free', () => {
    const { ctx, b } = setup();
    ctx.builder.demolish(5, 21);
    const v = visitor(ctx, 20, 20);
    v.needs.thirstAt = 0;
    const money = ctx.wallet.money;
    let drinking = false;
    for (let i = 0; i < 1500 && !v.needs.drank; i++) {
      step(ctx);
      drinking ||= v.feast?.phase === 'drink' && b.fountain === v.id;
    }
    expect(drinking).toBe(true);
    expect(v.needs.drank).toBe(true);
    expect(ctx.wallet.money).toBe(money);
  });

  it('in the rain: a diner under the shelter loses nothing, one in the open does; visitors near come under it, 10 at most', () => {
    const { ctx, b } = setup();
    const dry = sent(ctx, b, 'eat', BANQUET_PLACES.findIndex((p) => p.sheltered));
    const wet = sent(ctx, b, 'eat', 0);
    for (let i = 0; i < 600 && !(dry.feast?.phase === 'eat' && wet.feast?.phase === 'eat'); i++) step(ctx);
    expect([dry.feast.phase, wet.feast.phase]).toEqual(['eat', 'eat']);
    ctx.raining = true;
    const [d0, w0] = [dry.satisfaction, wet.satisfaction];
    step(ctx, 30);
    expect(dry.satisfaction).toBe(d0);
    expect(wet.satisfaction).toBeLessThan(w0);
    const near = [];
    for (let i = 0; i < 14; i++) near.push(visitor(ctx, 10 + i, 20));
    seekShelter(ctx);
    expect(near.filter((v) => v.target?.kind === 'banquet' && v.target.what === 'shelter').length).toBe(BALANCE.banquetShelter);
    for (let i = 0; i < 600 && near.filter((v) => v.feast?.phase === 'wait').length < BALANCE.banquetShelter; i++) step(ctx);
    expect(near.filter((v) => v.feast?.phase === 'wait').length).toBe(BALANCE.banquetShelter);
    ctx.raining = false;
    step(ctx, 300);
    expect(near.every((v) => v.state !== 'banquet')).toBe(true);
  });

  it('taken down during a meal: the diner walks on', () => {
    const { ctx, b } = setup();
    const v = sent(ctx, b, 'eat', 3);
    for (let i = 0; i < 600 && v.feast?.phase !== 'eat'; i++) step(ctx);
    expect(v.feast.phase).toBe('eat');
    ctx.builder.demolish(15, 17);
    step(ctx, 2);
    expect(v.state).not.toBe('banquet');
    expect(v.feast ?? null).toBe(null);
  });
});
