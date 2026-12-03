import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor, scare } from '../../src/sim/visitors.js';
import { initNeeds } from '../../src/sim/needs.js';
import { firstAidOf, checkFirstAid, firstAidView, updateFirstAids } from '../../src/sim/firstaid.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';

// A path along y = 11, x 0..15; the post anchored on (8, 9) at rot 0: tiles 7..9 x 8..10, its foot (7, 11).
function setup() {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 15; x++) builder.placePath(x, 11);
  const visitors = [];
  const ctx = { grid, builder, wallet, monsters: new Map(), visitors, entrance: { tx: 0, ty: 11 }, rng: createRng(7) };
  const r = builder.placeBuilding('firstAid', 8, 9, { rot: 0 });
  return { ctx, r, b: builder.buildings.get(r.id) };
}
// a visitor with no other need, no injury of its own: hurt `kind` now
function hurt(ctx, at, kind = 'bobo') {
  const v = createVisitor(at);
  initNeeds(v, ctx.rng);
  Object.assign(v.needs, { thirstAt: 1e9, toiletAt: 1e9 });
  Object.assign(v, { boboAt: null, malaiseDone: true, satisfaction: 0.5, hurt: { kind } });
  ctx.visitors.push(v);
  return v;
}
const step = (ctx, n = 1) => {
  for (let i = 0; i < n; i++) {
    updateFirstAids(ctx, 0.1);
    for (const v of ctx.visitors) updateVisitor(v, ctx, 0.1);
  }
};
const onTable = (ctx) => ctx.visitors.filter((v) => v.aid?.pose);

describe('the first-aid post', () => {
  it('stands on 3 x 3 tiles with its foot on the path; not without a path in front', () => {
    const { ctx, r, b } = setup();
    expect(r.ok).toBe(true);
    expect([b.x1 - b.x0 + 1, b.y1 - b.y0 + 1]).toEqual([3, 3]);
    expect(firstAidOf(b).foot).toEqual({ tx: 7, ty: 11 });
    expect(checkFirstAid(ctx.builder, 10, 1, 2)).toMatchObject({ ok: false, reason: 'firstAidNoPath' });
  });

  it('one patient on the table at a time; the blind comes down, the care, the blind goes up; then cured, happier', () => {
    const { ctx, b } = setup();
    const a = hurt(ctx, { tx: 3, ty: 11 });
    const c = hurt(ctx, { tx: 2, ty: 11 }, 'malaise');
    const phases = [];
    let most = 0;
    for (let i = 0; i < 1200 && (a.hurt || c.hurt); i++) {
      step(ctx);
      most = Math.max(most, onTable(ctx).length);
      const p = b.care.phase;
      if (phases[phases.length - 1] !== p) phases.push(p);
    }
    expect(most).toBe(1);
    expect(a.hurt).toBe(null);
    expect(c.hurt).toBe(null);
    expect(a.satisfaction).toBeCloseTo(0.5 + BALANCE.careBonus, 5);
    // the blind down, the care, the blind up, in that order
    const i = phases.indexOf('storeDown');
    expect(phases.slice(i, i + 3)).toEqual(['storeDown', 'care', 'storeUp']);
    step(ctx, 100);
    expect(a.state).not.toBe('firstAid');
    expect(firstAidView(b)).toEqual({ entry: 'closed', room: 'closed', store: 'up' });
  });

  it('seated on the table for a small injury, lying for a fright or feeling faint; hidden during the care', () => {
    for (const [kind, pose] of [['bobo', 'sit'], ['malaise', 'lie'], ['fright', 'lie']]) {
      const { ctx, b } = setup();
      const v = hurt(ctx, { tx: 3, ty: 11 }, kind);
      if (kind === 'fright') v.state = 'fleeing';
      let seen = null, hidden = false;
      for (let i = 0; i < 800 && v.hurt; i++) {
        step(ctx);
        seen ??= v.aid?.pose ?? null;
        if (b.care.phase === 'care') hidden ||= v.aid.hidden;
      }
      expect(seen, kind).toBe(pose);
      expect(hidden, kind).toBe(true);
    }
  });

  it('with a post, a visitor fleeing an escaped monster runs to it, not out of the park', () => {
    const { ctx, b } = setup();
    const v = hurt(ctx, { tx: 12, ty: 11 });
    v.hurt = null;
    step(ctx);
    scare(v);
    step(ctx);
    expect(v.target).toMatchObject({ kind: 'firstAid', id: b.id });
  });

  it('a queue of firstAidQueueMax at most: one more forgets it', () => {
    const { ctx, b } = setup();
    const vs = [];
    for (let i = 0; i < BALANCE.firstAidQueueMax + 2; i++) vs.push(hurt(ctx, { tx: 7, ty: 11 }));
    step(ctx, 3);
    expect(b.care.queue.length + (b.care.patient ? 1 : 0)).toBeLessThanOrEqual(BALANCE.firstAidQueueMax + 1);
    expect(vs.some((v) => v.state !== 'firstAid')).toBe(true);
  });

  it('taken down during the care: the patient walks on, still hurt', () => {
    const { ctx, b } = setup();
    const v = hurt(ctx, { tx: 3, ty: 11 });
    for (let i = 0; i < 800 && b.care.phase !== 'care'; i++) step(ctx);
    expect(b.care.phase).toBe('care');
    ctx.builder.demolish(8, 9);
    step(ctx, 2);
    expect(v.state).not.toBe('firstAid');
    expect(v.aid ?? null).toBe(null);
  });

  it('a saved game in the middle of the care: loaded, the care ends', () => {
    const w = createInitialWorld(11);
    let placed = false;
    for (let ty = 5; ty < w.grid.h - 5 && !placed; ty++) {
      for (let tx = 5; tx < w.grid.w - 5 && !placed; tx++) placed = w.builder.placeBuilding('firstAid', tx, ty, { rot: 0, free: true }).ok;
    }
    expect(placed).toBe(true);
    const b = [...w.builder.buildings.values()].find((x) => x.type === 'firstAid');
    const f = firstAidOf(b).foot;
    const v = hurt(w.ctx, f);
    w.visitors.push(...w.ctx.visitors.filter((x) => x === v && !w.visitors.includes(x)));
    Object.assign(v, { target: { kind: 'firstAid', id: b.id, tile: { ...f } }, path: [] });
    for (let i = 0; i < 800 && b.care.phase !== 'care'; i++) {
      updateFirstAids(w.ctx, 0.1);
      updateVisitor(v, w.ctx, 0.1);
    }
    expect(b.care.phase).toBe('care');
    const w2 = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    const v2 = w2.visitors.find((x) => x.id === v.id);
    for (let i = 0; i < 600 && v2.hurt; i++) {
      updateFirstAids(w2.ctx, 0.1);
      updateVisitor(v2, w2.ctx, 0.1);
    }
    expect(v2.hurt).toBe(null);
  });
});
