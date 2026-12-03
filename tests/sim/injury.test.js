import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor, scare } from '../../src/sim/visitors.js';
import { initInjury, updateInjury, carePose } from '../../src/sim/injury.js';

function park() {
  const grid = new Grid(30, 30);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 25; x++) builder.placePath(x, 10);
  const ctx = { grid, builder, wallet, monsters: new Map(), visitors: [], entrance: { tx: 0, ty: 10 }, rng: createRng(5) };
  return ctx;
}

describe('injuries (src/sim/injury.js)', () => {
  it('about boboChance of the visitors get a small injury, between boboFrom and boboTo', () => {
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const v = createVisitor({ tx: 0, ty: 0 });
      initInjury(v);
      if (v.boboAt != null) {
        n++;
        expect(v.boboAt).toBeGreaterThanOrEqual(BALANCE.boboFrom);
        expect(v.boboAt).toBeLessThanOrEqual(BALANCE.boboTo);
      }
    }
    expect(n / 2000).toBeGreaterThan(BALANCE.boboChance * 0.6);
    expect(n / 2000).toBeLessThan(BALANCE.boboChance * 1.4);
  });

  it('the injury comes at boboAt; a sit on the table for it', () => {
    const v = createVisitor({ tx: 0, ty: 0 });
    initInjury(v);
    v.boboAt = 50;
    v.age = 49;
    updateInjury(v);
    expect(v.hurt ?? null).toBe(null);
    v.age = 50;
    updateInjury(v);
    expect(v.hurt.kind).toBe('bobo');
    expect(carePose(v)).toBe('sit');
  });

  it('after malaiseAfter, some feel faint, once (lying down to be cared for)', () => {
    let n = 0;
    for (let i = 0; i < 1000; i++) {
      const v = createVisitor({ tx: 0, ty: 0 });
      initInjury(v);
      v.boboAt = null;
      v.age = BALANCE.malaiseAfter + 1;
      updateInjury(v);
      if (v.hurt?.kind === 'malaise') {
        n++;
        expect(carePose(v)).toBe('lie');
      }
      v.hurt = null;
      updateInjury(v);
      expect(v.hurt).toBe(null);
    }
    expect(n / 1000).toBeGreaterThan(BALANCE.malaiseChance * 0.7);
    expect(n / 1000).toBeLessThan(BALANCE.malaiseChance * 1.3);
  });

  it('with no first-aid post, one hurt is less pleased and walks on', () => {
    const ctx = park();
    const v = createVisitor({ tx: 3, ty: 10 });
    ctx.visitors.push(v);
    updateVisitor(v, ctx, 0.1);
    v.boboAt = v.age + 0.05;
    const before = v.satisfaction;
    updateVisitor(v, ctx, 0.1);
    expect(v.hurt ?? null).toBe(null);
    expect(v.satisfaction).toBeLessThan(before - BALANCE.hurtDrain + 0.01);
    expect(v.state).not.toBe('gone');
  });

  it('scared, it is hurt (a fright): with no post it flees to the exit as before', () => {
    const ctx = park();
    const v = createVisitor({ tx: 12, ty: 10 });
    ctx.visitors.push(v);
    updateVisitor(v, ctx, 0.1);
    scare(v);
    expect(v.hurt.kind).toBe('fright');
    updateVisitor(v, ctx, 0.1);
    expect(v.target.kind).toBe('exit');
  });
});
