import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createMonster } from '../../src/sim/monsters.js';
import { createRng } from '../../src/sim/rng.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { lecternEnclosure, lecternSpotOk, lecternsOf, readsLectern, lecternSpecies } from '../../src/sim/lectern.js';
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
  return { ctx, builder, wallet, id };
}

describe('lectern placement', () => {
  it('goes on a tile touching a side of an enclosure and a path, at its price', () => {
    const { builder, wallet, id } = setup();
    expect(lecternSpotOk(builder, 6, 9)).toBe(true);
    const money = wallet.money;
    const r = builder.placeBuilding('lectern', 6, 9);
    expect(r.ok).toBe(true);
    expect(wallet.money).toBe(money - BALANCE.lecternCost);
    expect(BALANCE.lecternCost).toBe(150);
    const b = builder.buildings.get(r.id);
    expect(b.type).toBe('lectern');
    expect(lecternEnclosure(builder, b).id).toBe(id);
    expect(lecternsOf(builder, id)).toEqual([b]);
  });

  it('is refused far from an enclosure, without a path, or touching it by a corner only', () => {
    const { builder, wallet } = setup();
    const money = wallet.money;
    expect(builder.placeBuilding('lectern', 12, 9)).toEqual({ ok: false, reason: 'lecternPlace' }); // path, no enclosure
    expect(builder.placeBuilding('lectern', 1, 7)).toEqual({ ok: false, reason: 'lecternPlace' }); // enclosure, no path
    builder.placePath(6, 5);
    expect(builder.placeBuilding('lectern', 6, 6)).toEqual({ ok: false, reason: 'lecternPlace' }); // corner (5,7) only
    expect(wallet.money).toBe(money - BALANCE.pathCost);
  });

  it('presents the species of its enclosure, none once it is empty', () => {
    const { ctx, builder, id } = setup();
    const b = builder.buildings.get(builder.placeBuilding('lectern', 6, 9).id);
    expect(lecternSpecies(builder, ctx.monsters, b)).toBe('golem');
    builder.enclosures.get(id).monsterIds = [];
    expect(lecternSpecies(builder, ctx.monsters, b)).toBe(null);
  });

  it('shows nothing once its enclosure is demolished', () => {
    const { ctx, builder } = setup();
    const b = builder.buildings.get(builder.placeBuilding('lectern', 6, 9).id);
    builder.demolish(3, 8);
    expect(lecternEnclosure(builder, b)).toBe(null);
    expect(lecternSpecies(builder, ctx.monsters, b)).toBe(null);
  });

  it('can be turned like the other furniture', () => {
    const { builder } = setup();
    const r = builder.placeBuilding('lectern', 6, 9, { rot: 0 });
    expect(builder.rotateBuilding(r.id)).toMatchObject({ ok: true, rot: 1 });
  });

  it('is kept by a saved game', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 30; x <= 34; x++) w.builder.placePath(x, 30);
    const e = w.builder.placeEnclosure(30, 27, 32, 29, 'forest');
    expect(e.ok).toBe(true);
    const r = w.builder.placeBuilding('lectern', 33, 29, { rot: 2 });
    expect(r.ok).toBe(true);
    const back = deserializeWorld(serializeWorld(w));
    expect(back.builder.buildings.get(r.id)).toMatchObject({ type: 'lectern', x0: 33, y0: 29, rot: 2 });
  });
});

describe('visitors and the lectern', () => {
  // A visitor arriving at the enclosure on `tile`: its satisfaction gain and how long it watches.
  function watch(withLectern, tile) {
    const { ctx, builder, id } = setup();
    if (withLectern) builder.placeBuilding('lectern', 6, 9);
    const v = createVisitor(ctx.entrance);
    Object.assign(v, { target: { kind: 'enclosure', id, tile }, path: [], tile, pos: { x: tile.tx, y: tile.ty } });
    const before = v.satisfaction;
    updateVisitor(v, ctx, 0.001);
    return { gain: v.satisfaction - before, timer: v.timer, read: readsLectern(builder, tile, id) };
  }

  it('one watching from a tile touching the lectern (side or corner) reads it: more satisfaction, watches longer', () => {
    const plain = watch(false, { tx: 5, ty: 10 });
    const read = watch(true, { tx: 5, ty: 10 });
    expect(read.read).toBe(true);
    expect(read.gain - plain.gain).toBeCloseTo(BALANCE.lecternSatisfaction, 5);
    expect(read.timer / plain.timer).toBeCloseTo(1 + BALANCE.lecternWatch, 2);
  });

  it('further along the enclosure, it does not read it', () => {
    const plain = watch(false, { tx: 3, ty: 10 });
    const far = watch(true, { tx: 3, ty: 10 });
    expect(far.read).toBe(false);
    expect(far.gain).toBeCloseTo(plain.gain, 5);
    expect(far.timer).toBeCloseTo(plain.timer, 5);
  });

  it('about half of the visitors going to the enclosure pick the tile in front of the lectern', () => {
    const { ctx, builder, id } = setup();
    builder.placeBuilding('lectern', 6, 9);
    let front = 0;
    for (let i = 0; i < 400; i++) {
      const v = createVisitor(ctx.entrance);
      updateVisitor(v, ctx, 0.001);
      if (v.target?.kind === 'enclosure' && v.target.id === id && readsLectern(builder, v.target.tile, id)) front++;
    }
    // 50 % on purpose, plus the few that land there by chance (1 tile of 4)
    expect(front / 400).toBeGreaterThan(0.45);
    expect(front / 400).toBeLessThan(0.75);
  });
});

describe('lectern texts', () => {
  it('every species has its card, in French', async () => {
    const { fr } = await import('../../src/i18n/fr.js');
    const { SPECIES } = await import('../../src/config/species.js');
    for (const s of Object.keys(SPECIES)) {
      for (const f of ['size', 'weight', 'dietShort', 'diet', 'life', 'behavior', 'fact']) expect(fr[`lectern.${s}.${f}`], `${s}.${f}`).toBeTypeOf('string');
    }
    for (const k of ['furniture.lectern', 'building.lectern', 'error.lecternPlace', 'lectern.soon', 'lectern.fact']) expect(fr[k], k).toBeTypeOf('string');
  });
});
