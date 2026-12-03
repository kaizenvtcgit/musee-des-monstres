import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { initNeeds, needOf, drink, relieve, nearestService } from '../../src/sim/needs.js';

// A path line along y = 10 from x = 0 to x = 15, entrance at (0,10).
function setup() {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 15; x++) builder.placePath(x, 10);
  return { grid, builder, wallet, monsters: new Map(), visitors: [], entrance: { tx: 0, ty: 10 }, rng: createRng(3) };
}
const run = (v, ctx, seconds, until) => {
  for (let i = 0; i < seconds * 10; i++) {
    updateVisitor(v, ctx, 0.1);
    if (until && until(v)) return i / 10;
  }
  return null;
};

describe('the visitors\' needs', () => {
  it('thirst comes between 70 and 140 s, the toilets between 150 and 230 s', () => {
    const rng = createRng(1);
    for (let i = 0; i < 50; i++) {
      const v = createVisitor({ tx: 0, ty: 0 });
      initNeeds(v, rng);
      expect(v.needs.thirstAt).toBeGreaterThanOrEqual(BALANCE.thirstFrom);
      expect(v.needs.thirstAt).toBeLessThanOrEqual(BALANCE.thirstTo);
      expect(v.needs.toiletAt).toBeGreaterThanOrEqual(BALANCE.toiletFrom);
      expect(v.needs.toiletAt).toBeLessThanOrEqual(BALANCE.toiletTo);
    }
  });

  it('one need at a time: thirst first, the toilets after drinking', () => {
    const v = createVisitor({ tx: 0, ty: 0 });
    initNeeds(v, () => 0.5);
    v.age = 10;
    expect(needOf(v)).toBe(null);
    v.age = v.needs.thirstAt;
    expect(needOf(v)).toBe('thirst');
    drink(v, () => 1);
    expect(needOf(v)).toBe(null);
    // the toilets come sooner after drinking (at most toiletAfterDrinkTo s later)
    expect(v.needs.toiletAt).toBeLessThanOrEqual(v.age + BALANCE.toiletAfterDrinkTo);
    v.age += BALANCE.toiletAfterDrinkTo;
    expect(needOf(v)).toBe('toilet');
    relieve(v);
    expect(needOf(v)).toBe(null);
  });

  it('a thirsty visitor buys a drink at a snack stand, cheaper than a meal, and is not fed by it', () => {
    const ctx = setup();
    ctx.builder.placeBuilding('snack', 8, 11);
    const v = createVisitor(ctx.entrance);
    initNeeds(v, ctx.rng);
    v.age = v.needs.thirstAt;
    const before = ctx.wallet.money;
    const t = run(v, ctx, 40, (x) => x.needs.drank);
    expect(t).not.toBeNull();
    expect(ctx.wallet.money - before).toBe(BALANCE.drinkPrice);
    expect(v.ate).toBe(false);
  });

  it('the nearest service is picked', () => {
    const ctx = setup();
    ctx.builder.placeBuilding('snack', 2, 11);
    const far = ctx.builder.placeBuilding('snack', 14, 11).id;
    const v = createVisitor({ tx: 13, ty: 10 });
    expect(nearestService(ctx, v, ['snack']).b.id).toBe(far);
  });

  it('with nothing to drink, it goes on, less and less pleased, then leaves', () => {
    const ctx = setup();
    const v = createVisitor(ctx.entrance);
    initNeeds(v, ctx.rng);
    v.age = v.needs.thirstAt;
    v.satisfaction = 0.6;
    run(v, ctx, 20);
    expect(v.mood).toBe('thirsty');
    expect(v.satisfaction).toBeLessThan(0.6);
    run(v, ctx, 300, (x) => x.state === 'gone');
    expect(['leaving', 'gone']).toContain(v.state);
  });
});
