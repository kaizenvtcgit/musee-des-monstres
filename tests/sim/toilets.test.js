import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { initNeeds } from '../../src/sim/needs.js';
import { toiletsOf, checkToilets, visitorKind, toiletsView, updateToilets } from '../../src/sim/toilets.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';

// A path along y = 12, x 0..15; the toilets anchored on (8, 9) at rot 0: tiles 7..9 x 8..10, their foot (8, 11)
// (laid as a bit of path with them, joining the path along y = 12... it is next to it).
function setup() {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 15; x++) builder.placePath(x, 11);
  const visitors = [];
  const ctx = { grid, builder, wallet, monsters: new Map(), visitors, entrance: { tx: 0, ty: 11 }, rng: createRng(7) };
  const r = builder.placeBuilding('toilets', 8, 9, { rot: 0 });
  return { ctx, r, b: builder.buildings.get(r.id) };
}
function pressed(ctx, at, variant = 0) {
  const v = createVisitor(at, variant);
  initNeeds(v, ctx.rng);
  v.needs.drank = true;
  v.age = v.needs.toiletAt;
  ctx.visitors.push(v);
  return v;
}
const step = (ctx, n = 1) => {
  for (let i = 0; i < n; i++) {
    updateToilets(ctx, 0.1);
    for (const v of ctx.visitors) updateVisitor(v, ctx, 0.1);
  }
};
const inCabin = (ctx, b, cabin) => ctx.visitors.filter((v) => v.state === 'toilets' && v.loo?.id === b.id && v.loo.cabin === cabin && ['opening', 'in', 'stall', 'opening2', 'out'].includes(v.loo.phase));

describe('the toilets', () => {
  it('stand on 3 x 3 tiles with their foot on the path; not without a path in front', () => {
    const { ctx, r, b } = setup();
    expect(r.ok).toBe(true);
    expect([b.x1 - b.x0 + 1, b.y1 - b.y0 + 1]).toEqual([3, 3]);
    expect(toiletsOf(b).foot).toEqual({ tx: 8, ty: 11 });
    expect(checkToilets(ctx.builder, 10, 1, 2)).toMatchObject({ ok: false, reason: 'toiletsNoPath' });
  });

  it('the men\'s and the women\'s cabins by the visitor\'s look', () => {
    expect(visitorKind({ variant: 0 })).toBe('men');
    expect(visitorKind({ variant: 2 })).toBe('men');
    expect(visitorKind({ variant: 1 })).toBe('women');
    expect(visitorKind({ variant: 3 })).toBe('women');
  });

  it('one at a time in a cabin; its door closed while it is in; then it washes, leaves, relieved', () => {
    const { ctx, b } = setup();
    const vs = [];
    for (let i = 0; i < 5; i++) vs.push(pressed(ctx, { tx: 3 + i, ty: 11 }, 0));
    let accessible = false;
    for (let i = 0; i < 2500 && !vs.every((v) => v.needs.relieved && v.state !== 'toilets'); i++) {
      step(ctx);
      for (let c = 0; c < 3; c++) expect(inCabin(ctx, b, c).length).toBeLessThanOrEqual(1);
      for (let c = 0; c < 3; c++) {
        const q = b.cabins[c].queue;
        expect(q.length).toBeLessThanOrEqual(BALANCE.toiletQueueMax);
        expect(new Set(q).size).toBe(q.length);
      }
      // nobody seen sitting behind an open door
      for (const v of ctx.visitors) if (v.loo?.hidden) expect(toiletsView(b).doors[v.loo.cabin]).toBe('closed');
      if (inCabin(ctx, b, 2).length) accessible = true;
      expect(b.cabins[1].who).toBe(null); // (no woman here)
    }
    expect(vs.every((v) => v.needs.relieved && v.state !== 'toilets')).toBe(true);
    expect(accessible).toBe(true); // the men's cabin's line full: one went to the accessible one
    expect(toiletsView(b).doors).toEqual(['closed', 'closed', 'closed']);
  });

  it('taken down while used: everyone walks on, seen, on the path', () => {
    const { ctx, b } = setup();
    const vs = [pressed(ctx, { tx: 6, ty: 11 }, 0), pressed(ctx, { tx: 7, ty: 11 }, 0)];
    for (let i = 0; i < 400 && !vs.some((v) => v.loo?.hidden); i++) step(ctx);
    expect(vs.some((v) => v.loo?.hidden)).toBe(true);
    ctx.builder.demolish(b.x0, b.y0);
    step(ctx);
    for (const v of vs) {
      expect(v.state).not.toBe('toilets');
      expect(v.loo).toBe(null);
      expect(ctx.grid.isPath(v.tile.tx, v.tile.ty)).toBe(true);
    }
  });

  it('a saved game with one in a cabin: loaded, it comes out, and the door closes', () => {
    const w = createInitialWorld(11);
    let placed = false;
    for (let ty = 5; ty < w.grid.h - 5 && !placed; ty++) {
      for (let tx = 5; tx < w.grid.w - 5 && !placed; tx++) placed = w.builder.placeBuilding('toilets', tx, ty, { rot: 0, free: true }).ok;
    }
    expect(placed).toBe(true);
    const b = [...w.builder.buildings.values()].find((x) => x.type === 'toilets');
    const f = toiletsOf(b).foot;
    const v = createVisitor(w.entrance, 0);
    initNeeds(v, w.rng);
    v.needs.drank = true;
    v.age = v.needs.toiletAt;
    Object.assign(v, { pos: { x: f.tx, y: f.ty }, tile: { ...f }, target: { kind: 'toilets', id: b.id, tile: { ...f } }, path: [] });
    w.visitors.push(v);
    for (let i = 0; i < 400 && !v.loo?.hidden; i++) {
      updateToilets(w.ctx, 0.1);
      updateVisitor(v, w.ctx, 0.1);
    }
    expect(v.loo?.hidden).toBe(true);
    const w2 = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    const v2 = w2.visitors.find((x) => x.id === v.id);
    const b2 = w2.builder.buildings.get(b.id);
    expect(v2.loo.hidden).toBe(true);
    for (let i = 0; i < 300 && v2.state === 'toilets'; i++) {
      updateToilets(w2.ctx, 0.1);
      updateVisitor(v2, w2.ctx, 0.1);
    }
    expect(v2.state).not.toBe('toilets');
    expect(v2.needs.relieved).toBe(true);
    expect(toiletsView(b2).doors).toEqual(['closed', 'closed', 'closed']);
  });

  it('waiting in line, it does not leave it for its thirst', () => {
    const { ctx, b } = setup();
    ctx.builder.placeBuilding('snack', 2, 12);
    const vs = [0, 1, 2].map((i) => pressed(ctx, { tx: 6 + i, ty: 11 }, 0));
    for (let i = 0; i < 300 && !vs.some((v) => v.loo?.phase === 'queue'); i++) step(ctx);
    const q = vs.find((v) => v.loo?.phase === 'queue');
    expect(q).toBeTruthy();
    q.needs.drank = false;
    q.needs.thirstAt = 0; // thirsty, older than its other need
    step(ctx, 10);
    expect(q.state).toBe('toilets');
  });
});
