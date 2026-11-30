import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { turnOffset } from '../../src/sim/facing.js';
import { platformLayout, watchSpots, SPOT_STEP, checkPlatform, autoPlatformRot, platformEnclosure, platformHeightAt, updateFeedingShows, showState, underPontoon, showIssue } from '../../src/sim/feeding.js';
import { checkBridge } from '../../src/sim/bridge.js';
import { checkTunnel } from '../../src/sim/tunnel.js';
import { findPath, findNearest } from '../../src/sim/pathfinding.js';
import { createMonster } from '../../src/sim/monsters.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { createRng } from '../../src/sim/rng.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';

const key = (c) => `${c.tx},${c.ty}`;
const keys = (cs) => cs.map(key).sort();
const row = (x0, x1, y) => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ tx: x0 + i, ty: y }));

// A path along y = 9 (x 0 to 15); a water basin on x 2..9, y 12..15. The platform goes on x 3..6, y 10..11,
// anchored at (5, 11), facing the basin (rot 0), its stairs on the path at (4, 9).
function setup(habitat = 'water') {
  const grid = new Grid(20, 20);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 15; x++) builder.placePath(x, 9);
  const id = builder.placeEnclosure(2, 12, 9, 15, habitat).id;
  return { grid, wallet, builder, id };
}

describe('platformLayout', () => {
  it('lays the platform out in the world from its anchor (rot 0: the basin toward +y)', () => {
    const l = platformLayout(5, 11, 0);
    const tiles = [];
    for (let y = 10; y <= 11; y++) for (let x = 3; x <= 6; x++) tiles.push({ tx: x, ty: y });
    expect(keys(l.tiles)).toEqual(keys(tiles));
    expect(keys(l.front)).toEqual(keys(row(3, 6, 11)));
    expect(keys(l.back)).toEqual(keys(row(3, 6, 10)));
    expect(l.door).toEqual({ tx: 4, ty: 10 });
    expect(l.foot).toEqual({ tx: 4, ty: 9 });
    expect(l.doorDir).toEqual({ dx: 0, dy: -1 });
    expect(keys(l.water)).toEqual(keys(row(3, 6, 12)));
    expect(keys(l.pontoon)).toEqual(keys([{ tx: 6, ty: 12 }, { tx: 6, ty: 13 }]));
    expect(l.basket.x).toBeCloseTo(5.99, 5);
    expect(l.basket.y).toBeCloseTo(13.08, 5);
    expect(l.rect).toEqual({ x0: 3, y0: 10, x1: 6, y1: 11 });
  });

  it('turned a quarter turn, it is the same turned (2 x 4)', () => {
    const a = platformLayout(5, 11, 0), b = platformLayout(5, 11, 1);
    const turn = (c) => {
      const o = turnOffset(c.tx - 5, c.ty - 11, 1);
      return { tx: 5 + o.dx, ty: 11 + o.dy };
    };
    for (const f of ['tiles', 'front', 'back', 'water', 'pontoon']) expect(keys(b[f]), f).toEqual(keys(a[f].map(turn)));
    expect(b.door).toEqual(turn(a.door));
    expect(b.foot).toEqual(turn(a.foot));
    expect(b.doorDir).toEqual(turnOffset(0, -1, 1));
    const o = turnOffset(0.99, 2.08, 1);
    expect(b.basket.x).toBeCloseTo(5 + o.dx, 5);
    expect(b.basket.y).toBeCloseTo(11 + o.dy, 5);
    expect(b.rect.x1 - b.rect.x0 + 1).toBe(2);
    expect(b.rect.y1 - b.rect.y0 + 1).toBe(4);
  });
});

describe('checkPlatform and placing the platform', () => {
  it('fits beside the basin, and costs its price when placed', () => {
    const { builder, wallet, grid, id } = setup();
    const c = checkPlatform(builder, 5, 11, 0);
    expect(c.ok).toBe(true);
    expect(c.enclosureId).toBe(id);
    expect(c.layout).toEqual(platformLayout(5, 11, 0));
    const money = wallet.money;
    const r = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(r.ok).toBe(true);
    expect(BALANCE.feedingShowCost).toBe(2000);
    expect(wallet.money).toBe(money - 2000);
    const b = builder.buildings.get(r.id);
    expect(b).toMatchObject({
      type: 'feedingPlatform', x0: 3, y0: 10, x1: 6, y1: 11, price: 2000, fixed: false, rot: 0,
      nextShowIn: BALANCE.feedingShowEverySec, showT: null, lastSpectators: 0, status: 'ok',
    });
    expect(r.id).toMatch(/^feedingPlatform\d+$/);
    for (const t of platformLayout(5, 11, 0).tiles) {
      expect(grid.getTile(t.tx, t.ty).occupant).toBe(r.id);
      expect(grid.getTile(t.tx, t.ty).platform).toBe(r.id);
    }
    expect(grid.getTile(4, 10).door).toEqual({ dx: 0, dy: -1 });
    expect(grid.getTile(3, 10).door).toBe(null);
    expect(platformEnclosure(builder, b).id).toBe(id);
  });

  it('is refused out of the map', () => {
    const { builder } = setup();
    const c = checkPlatform(builder, 0, 11, 0);
    expect(c).toMatchObject({ ok: false, reason: 'outOfBounds' });
    expect(keys(c.bad)).toEqual(keys([{ tx: -2, ty: 10 }, { tx: -1, ty: 10 }, { tx: -2, ty: 11 }, { tx: -1, ty: 11 }]));
  });

  it('is refused on a taken tile', () => {
    const { builder } = setup();
    builder.placeBuilding('decoration', 3, 10);
    const c = checkPlatform(builder, 5, 11, 0);
    expect(c).toMatchObject({ ok: false, reason: 'occupied' });
    expect(c.bad).toEqual([{ tx: 3, ty: 10 }]);
  });

  it('needs a water basin in front of it', () => {
    const { builder } = setup('forest');
    expect(checkPlatform(builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'platformNoBasin' });
    const far = checkPlatform(builder, 14, 5, 0);
    expect(far).toMatchObject({ ok: false, reason: 'platformNoBasin' });
    expect(keys(far.bad)).toEqual(keys(row(12, 15, 6)));
  });

  it('one platform per basin', () => {
    const { builder, wallet } = setup();
    expect(builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 }).ok).toBe(true);
    // a second one on the same basin, on its right side (rot 1: facing -x; x 10..11, y 12..15, its stairs on x = 12)
    for (let y = 10; y <= 16; y++) builder.placePath(12, y);
    const c = checkPlatform(builder, 10, 14, 1);
    expect(c).toMatchObject({ ok: false, reason: 'platformTaken' });
    const money = wallet.money;
    expect(builder.placeBuilding('feedingPlatform', 10, 14, { rot: 1 })).toEqual({ ok: false, reason: 'platformTaken' });
    expect(wallet.money).toBe(money);
  });

  it('needs deep enough water under its pontoon: inside the basin, no bridge, shelter or decoration', () => {
    // a basin only one tile deep under the pontoon (6, 13) is not in it
    {
      const { builder, grid } = setup();
      const e = [...builder.enclosures.values()][0];
      e.rects = [{ x0: 2, y0: 12, x1: 9, y1: 12 }, { x0: 2, y0: 13, x1: 5, y1: 15 }, { x0: 7, y0: 13, x1: 9, y1: 15 }, { x0: 6, y0: 14, x1: 6, y1: 15 }];
      grid.setOccupant(6, 13, null);
      const c = checkPlatform(builder, 5, 11, 0);
      expect(c).toMatchObject({ ok: false, reason: 'platformShallow' });
      expect(c.bad).toEqual([{ tx: 6, ty: 13 }]);
    }
    // a bridge over it
    {
      const { builder } = setup();
      expect(builder.placeBridge(row(1, 10, 13)).ok).toBe(true);
      const c = checkPlatform(builder, 5, 11, 0);
      expect(c).toMatchObject({ ok: false, reason: 'platformShallow' });
      expect(c.bad).toEqual([{ tx: 6, ty: 13 }]);
    }
    // a decoration
    {
      const { builder } = setup();
      expect(builder.placeDecor(6, 12, 'mossRocks').ok).toBe(true);
      expect(checkPlatform(builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'platformShallow', bad: [{ tx: 6, ty: 12 }] });
    }
    // a shelter
    {
      const { builder } = setup();
      expect(builder.placeShelter(6, 13).ok).toBe(true);
      expect(checkPlatform(builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'platformShallow', bad: [{ tx: 6, ty: 13 }] });
    }
  });

  it('needs a path at the foot of its stairs', () => {
    const { builder } = setup();
    builder.demolish(4, 9);
    const c = checkPlatform(builder, 5, 11, 0);
    expect(c).toMatchObject({ ok: false, reason: 'platformNoPath', bad: [{ tx: 4, ty: 9 }] });
    expect(builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 })).toEqual({ ok: false, reason: 'platformNoPath' });
  });

  it('not on the stairs of a bridge or the ramp of a tunnel; a cash machine on the path is fine', () => {
    for (const mark of [(g) => g.setStair(4, 9, 'bridge1', 'y'), (g) => g.setRamp(4, 9, 'tunnel1', 'y'), (g) => { g.getTile(4, 9).axis = 'y'; }]) {
      const { builder, grid } = setup();
      mark(grid);
      expect(checkPlatform(builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'platformNoPath', bad: [{ tx: 4, ty: 9 }] });
    }
    const { builder } = setup();
    expect(builder.placeBuilding('atm', 4, 9).ok).toBe(true);
    expect(checkPlatform(builder, 5, 11, 0).ok).toBe(true);
  });

  it('autoPlatformRot: 0 here, null far from any basin', () => {
    const { builder } = setup();
    expect(autoPlatformRot(builder, 5, 11)).toBe(0);
    expect(autoPlatformRot(builder, 14, 4)).toBe(null);
    // without a path at the foot, still 0 (for the red preview)
    builder.demolish(4, 9);
    expect(autoPlatformRot(builder, 5, 11)).toBe(0);
  });

  it('without a rot, it is placed the way autoPlatformRot finds', () => {
    const { builder } = setup();
    const r = builder.placeBuilding('feedingPlatform', 5, 11);
    expect(r.ok).toBe(true);
    expect(builder.buildings.get(r.id).rot).toBe(0);
  });

  it('is not turned once placed', () => {
    const { builder } = setup();
    const r = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(builder.rotateBuilding(r.id).ok).toBe(false);
  });
});

describe('demolishing the platform', () => {
  it('frees its 8 tiles, pays back like a building and tells World', () => {
    const { builder, wallet, grid } = setup();
    const r = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    const removed = [];
    builder.onPlatformRemoved = (b) => removed.push(b.id);
    const money = wallet.money;
    expect(builder.demolish(6, 10)).toMatchObject({ ok: true, id: r.id });
    expect(wallet.money).toBe(money + 2000 * BALANCE.demolishRefund);
    for (const t of platformLayout(5, 11, 0).tiles) {
      const tile = grid.getTile(t.tx, t.ty);
      expect(grid.isFree(t.tx, t.ty)).toBe(true);
      expect(tile.platform).toBe(null);
      expect(tile.door).toBe(null);
    }
    expect(builder.buildings.has(r.id)).toBe(false);
    expect(removed).toEqual([r.id]);
  });
});

describe('walking on the platform', () => {
  function placed() {
    const s = setup();
    const r = s.builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(r.ok).toBe(true);
    return { ...s, pid: r.id };
  }
  const back = new Set(row(3, 6, 10).map(key));

  it('is reached up its stairs only, from the path', () => {
    const { grid } = placed();
    for (const from of [{ tx: 4, ty: 9 }, { tx: 0, ty: 9 }, { tx: 15, ty: 9 }]) {
      const p = findPath(grid, from, { tx: 5, ty: 11 });
      expect(p).not.toBe(null);
      const seq = [from, ...p];
      const first = seq.findIndex((c) => grid.getTile(c.tx, c.ty).platform);
      expect(seq[first]).toEqual({ tx: 4, ty: 10 });
      expect(seq[first - 1]).toEqual({ tx: 4, ty: 9 });
      expect(seq.slice(first).every((c) => grid.getTile(c.tx, c.ty).platform)).toBe(true);
      expect(seq.slice(0, first).some((c) => back.has(key(c)))).toBe(false);
    }
    // and back down the same way
    const down = findPath(grid, { tx: 5, ty: 11 }, { tx: 0, ty: 9 });
    const i = down.findIndex((c) => !grid.getTile(c.tx, c.ty).platform);
    expect(down[i - 1]).toEqual({ tx: 4, ty: 10 });
    expect(down[i]).toEqual({ tx: 4, ty: 9 });
    // findNearest too
    const n = findNearest(grid, { tx: 0, ty: 9 }, (x, y) => x === 5 && y === 11);
    expect(n.at(-1)).toEqual({ tx: 5, ty: 11 });
    expect(n).toContainEqual({ tx: 4, ty: 10 });
  });

  it('is walkable, and stepped on or off only at its door', () => {
    const { grid } = placed();
    for (const t of platformLayout(5, 11, 0).tiles) expect(grid.isWalkable(t.tx, t.ty)).toBe(t.tx !== 6); // (x 6: staff side)
    expect(grid.canStep(3, 9, 3, 10)).toBe(false);
    expect(grid.canStep(4, 9, 4, 10)).toBe(true);
    expect(grid.canStep(4, 10, 4, 9)).toBe(true);
    expect(grid.canStep(3, 11, 3, 12)).toBe(false); // into the basin
    expect(grid.canStep(4, 10, 5, 10)).toBe(true);
  });

  it('platformHeightAt: on the ground off it, up its steps, on its deck', () => {
    const { builder } = placed();
    const H = BALANCE.feedingDeckHeight;
    expect(BALANCE.feedingStairDepth).toBe(0.43);
    expect(platformHeightAt(builder, 4, 9)).toBe(0);
    expect(platformHeightAt(builder, 4, 9.49)).toBe(0);
    expect(platformHeightAt(builder, 4, 9.5)).toBeCloseTo(0, 5);
    expect(platformHeightAt(builder, 4, 9.5 + 0.215)).toBeCloseTo(H / 2, 5);
    expect(platformHeightAt(builder, 4, 10)).toBeCloseTo(H, 5);
    expect(platformHeightAt(builder, 6, 11)).toBe(H);
    expect(platformHeightAt(builder, 3, 10)).toBe(H);
    expect(platformHeightAt(builder, 0, 0)).toBe(0);
    expect(platformHeightAt(builder, -3, 50)).toBe(0);
  });

  it('its front row is where the basin is watched from, with the bonus', () => {
    const { builder, id } = placed();
    const acc = builder.accessTiles(id).map(key);
    for (const t of row(3, 5, 11)) expect(acc).toContain(key(t));
    for (const t of row(3, 6, 10)) expect(acc).not.toContain(key(t));
    const gain = (tile) => {
      const { grid, wallet, builder, id } = placed();
      builder.placePath(10, 12); // beside the basin, on the ground
      const m = createMonster('kraken');
      m.state = 'enclosed';
      m.enclosureId = id;
      Object.assign(builder.enclosures.get(id), { monsterIds: [m.id], speciesId: 'kraken' });
      const ctx = { grid, builder, monsters: new Map([[m.id, m]]), entrance: { tx: 0, ty: 9 }, wallet, rng: createRng(3) };
      const v = createVisitor(tile);
      v.satisfaction = 0;
      v.target = { kind: 'enclosure', id, tile };
      v.path = [];
      updateVisitor(v, ctx, 0.1);
      expect(v.state).toBe('watching');
      return v.satisfaction;
    };
    const ground = gain({ tx: 10, ty: 12 });
    expect(ground).toBeGreaterThan(0);
    expect(BALANCE.feedingDeckViewBonus).toBe(0.15);
    expect(gain({ tx: 5, ty: 11 })).toBeCloseTo(ground * 1.15, 5);
  });

  it('who stands on it when it is demolished is put down at its foot', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 28; x <= 40; x++) w.builder.placePath(x, 30);
    expect(w.builder.placeEnclosure(31, 33, 38, 36, 'water').ok).toBe(true);
    expect(w.builder.placeBuilding('feedingPlatform', 34, 32, { rot: 0 }).ok).toBe(true);
    const v = createVisitor({ tx: 34, ty: 32 });
    v.path = [{ tx: 33, ty: 32 }];
    w.visitors.push(v);
    const by = createVisitor({ tx: 30, ty: 30 }); // on the path, not on it
    w.visitors.push(by);
    expect(w.builder.demolish(34, 32).ok).toBe(true);
    expect(v.pos).toEqual({ x: 33, y: 30 });
    expect(v.tile).toEqual({ tx: 33, ty: 30 });
    expect(v.path).toBe(null);
    expect(w.grid.isWalkable(33, 30)).toBe(true);
    expect(by.tile).toEqual({ tx: 30, ty: 30 });
  });
});

describe('a saved game', () => {
  it('keeps the platform markers, but not a show under way', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 28; x <= 40; x++) w.builder.placePath(x, 30);
    expect(w.builder.placeEnclosure(31, 33, 38, 36, 'water').ok).toBe(true);
    const r = w.builder.placeBuilding('feedingPlatform', 34, 32, { rot: 0 });
    expect(r.ok).toBe(true);
    w.builder.buildings.get(r.id).showT = 7;
    const back = deserializeWorld(serializeWorld(w));
    const b = back.builder.buildings.get(r.id);
    expect(b).toMatchObject({ type: 'feedingPlatform', rot: 0, x0: 32, y0: 31, x1: 35, y1: 32 });
    expect(b.showT).toBe(null);
    for (const t of platformLayout(34, 32, 0).tiles) expect(back.grid.getTile(t.tx, t.ty).platform).toBe(r.id);
    expect(back.grid.getTile(33, 31).door).toEqual({ dx: 0, dy: -1 });
    expect(back.grid.getTile(32, 31).door).toBe(null);
    expect(back.grid.getTile(10, 10).platform).toBe(null);
  });
});

describe('the feeding show', () => {
  const STEP = 0.1;
  // A placed platform (anchor (5, 11), rot 0), its basin (x 2..9, y 12..15) holding the krakens given.
  function show({ krakens = [], money = 1e5, size = 20 } = {}) {
    const grid = new Grid(size, size);
    const wallet = new Wallet(1e5);
    const builder = new Builder(grid, wallet);
    for (let x = 0; x < size; x++) builder.placePath(x, 9);
    const id = builder.placeEnclosure(2, 12, 9, 15, 'water').id;
    const pid = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 }).id;
    const monsters = new Map();
    const e = builder.enclosures.get(id);
    for (const k of krakens) {
      const m = createMonster('kraken');
      Object.assign(m, { state: 'enclosed', enclosureId: id, shelter: null }, k);
      monsters.set(m.id, m);
      e.monsterIds.push(m.id);
    }
    e.speciesId = krakens.length ? 'kraken' : null;
    wallet.money = money;
    const ctx = { grid, builder, monsters, visitors: [], wallet, rng: () => 0, entrance: { tx: 0, ty: 9 } };
    const clock = { t: 0, log: [], moveVisitors: false };
    // runs the shows (and, once moveVisitors, the visitors) for sec seconds, the events stamped with their time
    const run = (sec, until) => {
      const n = Math.round(sec / STEP);
      for (let i = 0; i < n; i++) {
        const ev = [];
        updateFeedingShows(ctx, STEP, ev);
        clock.t += STEP;
        if (clock.moveVisitors) for (const v of ctx.visitors) updateVisitor(v, ctx, STEP);
        for (const x of ev) clock.log.push({ ...x, t: clock.t });
        if (until && ev.some((x) => x.type === until)) return;
      }
    };
    const at = (type) => clock.log.find((x) => x.type === type)?.t;
    return { grid, wallet, builder, id, pid, b: builder.buildings.get(pid), monsters, ctx, clock, run, at };
  }

  it('without a kraken: no show, it says why, and waits for the next one', () => {
    const s = show();
    s.run(151);
    expect(s.at('feedingSoon')).toBe(undefined);
    expect(s.b.status).toBe('noKraken');
    expect(s.b.nextShowIn).toBeCloseTo(BALANCE.feedingShowEverySec - 1, 0);
    expect(showState(s.b).phase).toBe('wait');
    s.run(200);
    expect(s.clock.log).toEqual([]);
  });

  it('with a hungry kraken: announced at 150 s, started at 180 s, it eats at 193 s, over at 205 s', () => {
    const s = show({ krakens: [{ hunger: 80 }] });
    const m = [...s.monsters.values()][0];
    expect(showState(s.b)).toMatchObject({ phase: 'wait', left: 180 });
    s.run(160);
    expect(s.at('feedingSoon')).toBeCloseTo(150, 0);
    expect(s.clock.log[0]).toMatchObject({ type: 'feedingSoon', id: s.pid });
    expect(s.b.status).toBe('ok');
    expect(showState(s.b).phase).toBe('soon');
    expect(showState(s.b).left).toBeCloseTo(20, 5);
    s.run(30);
    expect(s.at('feedingStart')).toBeCloseTo(180, 0);
    expect(showState(s.b).phase).toBe('show');
    expect(m.hunger).toBe(80);
    const money = s.wallet.money;
    s.run(4);
    expect(s.at('feedingFed')).toBeCloseTo(193, 0);
    expect(s.clock.log.find((x) => x.type === 'feedingFed')).toMatchObject({ id: s.pid, n: 1 });
    expect(m.hunger).toBe(0);
    expect(s.wallet.money).toBe(money - BALANCE.feedCost);
    s.run(20);
    expect(s.at('feedingEnd')).toBeCloseTo(205, 0);
    expect(s.clock.log.map((x) => x.type)).toEqual(['feedingSoon', 'feedingStart', 'feedingFed', 'feedingEnd']);
    expect(s.b.showT).toBe(null);
    expect(s.b.lastSpectators).toBe(0);
    expect(s.wallet.money).toBe(money - BALANCE.feedCost); // once
    expect(showState(s.b).phase).toBe('wait');
    // and again 180 s later
    s.run(180);
    expect(s.clock.log.filter((x) => x.type === 'feedingStart').length).toBe(2);
  });

  it('a kraken in its shelter, or escaped, is neither fed nor billed', () => {
    const s = show({ krakens: [{ hunger: 80, shelter: 'inside' }, { hunger: 80 }, { hunger: 80 }] });
    const [inside, out, gone] = [...s.monsters.values()];
    s.run(185);
    gone.state = 'escaped';
    const money = s.wallet.money;
    s.run(10);
    expect(s.clock.log.find((x) => x.type === 'feedingFed').n).toBe(1);
    expect(inside.hunger).toBe(80);
    expect(gone.hunger).toBe(80);
    expect(out.hunger).toBe(0);
    expect(s.wallet.money).toBe(money - BALANCE.feedCost);
    // all of them hidden at the announcement: no show
    const t = show({ krakens: [{ shelter: 'inside' }] });
    t.run(151);
    expect(t.at('feedingSoon')).toBe(undefined);
    expect(t.b.status).toBe('noKraken');
  });

  it('two krakens and 25 euros: only one fed; 10 euros at the start: cancelled', () => {
    const s = show({ krakens: [{ hunger: 80 }, { hunger: 80 }] });
    s.run(179);
    s.wallet.money = 25;
    s.run(15);
    expect(s.clock.log.find((x) => x.type === 'feedingFed').n).toBe(1);
    expect([...s.monsters.values()].map((m) => m.hunger).sort((a, c) => a - c)).toEqual([0, 80]);
    expect(s.wallet.money).toBe(5);

    const c = show({ krakens: [{ hunger: 80 }] });
    const v = createVisitor({ tx: 0, ty: 9 });
    c.ctx.visitors.push(v);
    c.run(179);
    expect(v.showCall).toBe(c.pid);
    c.wallet.money = 10;
    c.run(2);
    expect(c.at('feedingStart')).toBe(undefined);
    expect(c.clock.log.find((x) => x.type === 'feedingCancelled')).toMatchObject({ id: c.pid });
    expect(c.b.status).toBe('noMoney');
    expect(c.b.showT).toBe(null);
    expect(c.b.nextShowIn).toBeGreaterThan(BALANCE.feedingShowEverySec - 2);
    expect(c.wallet.money).toBe(10);
    expect(v.showCall ?? null).toBe(null);
    expect(v.target?.kind).not.toBe('show');
    expect([...c.monsters.values()][0].hunger).toBe(80);
  });

  it('its visitors each get their own spot along the railing, front row first, and step to it', () => {
    const s = show({ krakens: [{ hunger: 80 }], size: 40 });
    const front = keys(platformLayout(5, 11, 0).watch);
    let n = 0;
    s.ctx.rng = () => (n = (n * 7 + 3) % 10) / 10; // (spread out along the rows)
    const crowd = Array.from({ length: 20 }, () => createVisitor({ tx: 2, ty: 9 }));
    s.ctx.visitors.push(...crowd);
    s.run(151, 'feedingSoon');
    expect(crowd.every((v) => v.target?.kind === 'show')).toBe(true);
    const spots = crowd.map((v) => v.target.spot);
    expect(new Set(spots.map((p) => p.i)).size).toBe(20); // nobody shares
    for (const v of crowd) expect(front).toContain(key(v.target.tile));
    // the railing's row filled up first (12 there), then the next
    const all = watchSpots(s.b);
    expect(spots.filter((p) => all[p.i].row === 0)).toHaveLength(all.filter((p) => p.row === 0).length);
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        expect(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThan(SPOT_STEP * 0.49);
      }
    }
    s.clock.moveVisitors = true;
    s.run(60, 'feedingStart');
    s.run(3);
    for (const v of crowd) {
      expect(v.state).toBe('watching');
      expect(v.pos.x).toBeCloseTo(v.target.spot.x, 5);
      expect(v.pos.y).toBeCloseTo(v.target.spot.y, 5);
    }
  });

  it('its spots turn with it, on the tiles of its front row', () => {
    for (const rot of [0, 1, 2, 3]) {
      const lay = platformLayout(5, 11, rot);
      const b = { x0: lay.rect.x0, y0: lay.rect.y0, x1: lay.rect.x1, y1: lay.rect.y1, rot };
      const front = keys(lay.watch);
      for (const p of watchSpots(b)) {
        expect(front).toContain(key(p.tile));
        expect(Math.abs(p.x - p.tile.tx)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(p.y - p.tile.ty)).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it('a visitor near it comes to watch from its front row, and is happier at the end; one far away does not', () => {
    const s = show({ krakens: [{ hunger: 80 }], size: 40 });
    const near = createVisitor({ tx: 0, ty: 9 }); // about 5 tiles from it
    const far = createVisitor({ tx: 25, ty: 9 }); // about 20 tiles
    s.ctx.visitors.push(near, far);
    s.run(151, 'feedingSoon');
    expect(near.showCall).toBe(s.pid);
    expect(near.target).toMatchObject({ kind: 'show', id: s.pid });
    expect(key(near.target.tile)).toBe(key(platformLayout(5, 11, 0).front[0]));
    expect(near.path).toBe(null);
    expect(far.showCall ?? null).toBe(null);
    expect(far.target).toBe(null);
    s.clock.moveVisitors = true;
    s.ctx.visitors.splice(1, 1); // (the far one is left alone)
    s.run(40, 'feedingStart');
    expect(near.state).toBe('watching');
    expect(keys(platformLayout(5, 11, 0).front)).toContain(key(near.tile));
    expect(near.timer).toBeCloseTo(BALANCE.feedingShowSec + 1, 0);
    const before = near.satisfaction;
    s.clock.moveVisitors = false; // (released, it would go and watch the basin from there at once)
    s.run(30, 'feedingEnd');
    expect(near.satisfaction).toBeCloseTo(before + BALANCE.feedingShowSatisfaction, 5);
    expect(s.b.lastSpectators).toBe(1);
    expect(near.state).toBe('walking');
    expect(near.target).toBe(null);
    expect(near.showCall ?? null).toBe(null);
  });

  it('satisfaction stops at 1; one called while watching an enclosure comes once done; one too late does not watch', () => {
    const s = show({ krakens: [{ hunger: 80 }] });
    const v = createVisitor({ tx: 0, ty: 9 });
    v.satisfaction = 0.9;
    v.state = 'watching';
    v.target = { kind: 'enclosure', id: s.id, tile: { tx: 0, ty: 9 } };
    v.timer = 3;
    s.ctx.visitors.push(v);
    s.run(151, 'feedingSoon');
    expect(v.showCall).toBe(s.pid);
    expect(v.target.kind).toBe('enclosure');
    s.clock.moveVisitors = true;
    s.run(4);
    expect(v.target).toMatchObject({ kind: 'show', id: s.pid });
    s.run(80, 'feedingEnd');
    expect(v.satisfaction).toBe(1);
    expect(s.b.lastSpectators).toBe(1);

    // called, but arriving after the end
    const late = show({ krakens: [{}] });
    const w = createVisitor({ tx: 3, ty: 11 });
    w.showCall = late.pid;
    w.target = { kind: 'show', id: late.pid, tile: { tx: 3, ty: 11 } };
    w.path = [];
    late.ctx.visitors.push(w);
    late.clock.moveVisitors = true;
    late.run(0.1);
    expect(w.state).not.toBe('watching');
    expect(w.showCall ?? null).toBe(null);
  });

  it('its basin demolished (the kraken moved elsewhere): no show, it says why, no error', () => {
    const s = show({ krakens: [{ hunger: 80 }] });
    const m = [...s.monsters.values()][0];
    const e = s.builder.enclosures.get(s.id);
    e.monsterIds = [];
    m.state = 'stored';
    m.enclosureId = null;
    expect(s.builder.demolish(8, 15).ok).toBe(true);
    expect(s.builder.buildings.has(s.pid)).toBe(true);
    expect(platformEnclosure(s.builder, s.b)).toBe(null);
    expect(() => s.run(200)).not.toThrow();
    expect(s.b.status).toBe('noKraken');
    expect(s.clock.log).toEqual([]);
  });

  it('the foot of its stairs is kept: its path cannot be demolished', () => {
    const s = show();
    expect(s.builder.isStairFoot(4, 9)).toBe(true);
    expect(s.builder.isStairFoot(5, 9)).toBe(false);
    expect(s.builder.demolish(4, 9)).toEqual({ ok: false, reason: 'stairFoot' });
    expect(s.grid.isPath(4, 9)).toBe(true);
  });

  it('World runs it every step', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 28; x <= 40; x++) w.builder.placePath(x, 30);
    expect(w.builder.placeEnclosure(31, 33, 38, 36, 'water').ok).toBe(true);
    const r = w.builder.placeBuilding('feedingPlatform', 34, 32, { rot: 0 });
    const b = w.builder.buildings.get(r.id);
    w.tick(1);
    expect(b.nextShowIn).toBeCloseTo(BALANCE.feedingShowEverySec - 1, 5);
    expect(w.ctx.visitors).toBe(w.visitors);
  });

  it('saved in the middle of a show, then loaded: no show under way, its spectators go', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 28; x <= 40; x++) w.builder.placePath(x, 30);
    expect(w.builder.placeEnclosure(31, 33, 38, 36, 'water').ok).toBe(true);
    const r = w.builder.placeBuilding('feedingPlatform', 34, 32, { rot: 0 });
    Object.assign(w.builder.buildings.get(r.id), { showT: 10, nextShowIn: -0.05, warned: true });
    const v = createVisitor({ tx: 33, ty: 32 });
    Object.assign(v, { state: 'watching', showCall: r.id, target: { kind: 'show', id: r.id, tile: { tx: 33, ty: 32 } }, timer: 16 });
    const u = createVisitor({ tx: 30, ty: 30 }); // on the way to it
    Object.assign(u, { showCall: r.id, target: { kind: 'show', id: r.id, tile: { tx: 33, ty: 32 } } });
    w.visitors.push(v, u);
    const back = deserializeWorld(serializeWorld(w));
    const b = back.builder.buildings.get(r.id);
    expect(b.showT).toBe(null);
    expect(b.nextShowIn).toBe(BALANCE.feedingShowEverySec);
    expect(showState(b).phase).toBe('wait');
    for (const id of [v.id, u.id]) {
      const x = back.visitors.find((y) => y.id === id);
      expect(x.timer).toBeLessThanOrEqual(BALANCE.feedingShowSec);
      expect(x.state).toBe('walking');
      expect(x.target).toBe(null);
      expect(x.showCall ?? null).toBe(null);
    }
    back.tick(1);
    expect(b.showT).toBe(null);
  });
});

describe('final review fixes', () => {
  function placed() {
    const s = setup();
    const r = s.builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(r.ok).toBe(true);
    return { ...s, pid: r.id, b: s.builder.buildings.get(r.id) };
  }

  it('spectators of a show are let go when the platform is demolished', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 28; x <= 40; x++) w.builder.placePath(x, 30);
    expect(w.builder.placeEnclosure(31, 33, 38, 36, 'water').ok).toBe(true);
    const r = w.builder.placeBuilding('feedingPlatform', 34, 32, { rot: 0 });
    Object.assign(w.builder.buildings.get(r.id), { showT: 5, warned: true });
    const on = createVisitor({ tx: 33, ty: 32 }); // watching from its deck
    Object.assign(on, { state: 'watching', showCall: r.id, target: { kind: 'show', id: r.id, tile: { tx: 33, ty: 32 } }, timer: 20 });
    const coming = createVisitor({ tx: 30, ty: 30 }); // on the way
    Object.assign(coming, { showCall: r.id, target: { kind: 'show', id: r.id, tile: { tx: 34, ty: 32 } } });
    const called = createVisitor({ tx: 29, ty: 30 }); // called while shopping
    Object.assign(called, { state: 'shopping', showCall: r.id });
    w.visitors.push(on, coming, called);
    expect(w.builder.demolish(34, 32).ok).toBe(true);
    for (const v of [on, coming]) {
      expect(v.state).toBe('walking');
      expect(v.target).toBe(null);
      expect(v.showCall).toBe(null);
    }
    expect(on.pos).toEqual({ x: 33, y: 30 });
    expect(called.state).toBe('shopping');
    expect(called.showCall).toBe(null);
  });

  it('nothing is put under its pontoon once placed: shelter, decoration, bridge deck', () => {
    const { builder } = placed();
    expect(underPontoon(builder, 6, 12)).toBe(true);
    expect(underPontoon(builder, 6, 13)).toBe(true);
    expect(underPontoon(builder, 5, 13)).toBe(false);
    expect(builder.placeShelter(4, 12)).toMatchObject({ ok: false, reason: 'occupied' });
    expect(builder.placeShelter(2, 13).ok).toBe(true); // x 2..4: beside it
    expect(builder.placeDecor(6, 13, 'mossRocks')).toMatchObject({ ok: false, reason: 'occupied' });
    expect(builder.placeDecor(7, 13, 'mossRocks').ok).toBe(true);
    const c = checkBridge(builder.grid, builder, row(1, 10, 12));
    expect(c).toMatchObject({ ok: false, reason: 'bridgeBlocked' });
    expect(c.bad).toContainEqual({ tx: 6, ty: 12 });
    expect(builder.placeBridge(row(1, 10, 12)).ok).toBe(false);
  });

  it('its basin must still be a water one', () => {
    const { builder, b, id } = placed();
    expect(platformEnclosure(builder, b).id).toBe(id);
    builder.enclosures.get(id).habitat = 'forest';
    expect(platformEnclosure(builder, b)).toBe(null);
  });

  it('showIssue: why the next show would not happen, judged now', () => {
    const { builder, wallet, b, id } = placed();
    const monsters = new Map();
    const ctx = { builder, monsters, wallet };
    expect(showIssue(ctx, b)).toBe('noKraken');
    const m = createMonster('kraken');
    Object.assign(m, { state: 'enclosed', enclosureId: id, shelter: null });
    monsters.set(m.id, m);
    builder.enclosures.get(id).monsterIds.push(m.id);
    expect(showIssue(ctx, b)).toBe(null);
    wallet.money = BALANCE.feedCost - 1;
    expect(showIssue(ctx, b)).toBe('noMoney');
  });

  it('the money gone between the start and the meal: it says so', () => {
    const grid = new Grid(20, 20);
    const wallet = new Wallet(1e5);
    const builder = new Builder(grid, wallet);
    for (let x = 0; x < 20; x++) builder.placePath(x, 9);
    const id = builder.placeEnclosure(2, 12, 9, 15, 'water').id;
    const b = builder.buildings.get(builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 }).id);
    const m = createMonster('kraken');
    Object.assign(m, { state: 'enclosed', enclosureId: id, shelter: null, hunger: 80 });
    builder.enclosures.get(id).monsterIds.push(m.id);
    const ctx = { grid, builder, monsters: new Map([[m.id, m]]), visitors: [], wallet, rng: () => 0 };
    const log = [];
    const run = (sec) => { for (let i = 0; i < Math.round(sec / 0.1); i++) updateFeedingShows(ctx, 0.1, log); };
    run(185);
    expect(b.showT).not.toBe(null);
    wallet.money = 0;
    run(10);
    expect(m.hunger).toBe(80);
    expect(b.status).toBe('noMoney');
    expect(log).toContainEqual({ type: 'feedingCancelled', id: b.id, reason: 'noMoney' });
  });

  it('a bridge or a tunnel does not take the foot of its stairs', () => {
    // a basin above the path (x 3..5, y 4..7): a bridge or a tunnel along x = 4 would end on the foot (4, 9)
    {
      const { builder, grid } = placed();
      expect(builder.placeEnclosure(3, 4, 5, 7, 'water').ok).toBe(true);
      const col = Array.from({ length: 7 }, (_, i) => ({ tx: 4, ty: 9 - i }));
      const c = checkBridge(grid, builder, col);
      expect(c.ok).toBe(false);
      expect(c.bad).toContainEqual({ tx: 4, ty: 9 });
      const u = checkTunnel(grid, builder, { tx: 4, ty: 9 }, { tx: 4, ty: 2 });
      expect(u).toMatchObject({ ok: false, reason: 'tunnelBlocked' });
      expect(u.bad).toContainEqual({ tx: 4, ty: 9 });
    }
    // a basin on the path (x 5..7, y 8..9): their stairs or ramp would be the foot (4, 9)
    {
      const { builder, grid } = placed();
      for (let x = 5; x <= 7; x++) expect(builder.demolish(x, 9).ok).toBe(true);
      expect(builder.placeEnclosure(5, 8, 7, 9, 'water').ok).toBe(true);
      const c = checkBridge(grid, builder, row(3, 9, 9));
      expect(c).toMatchObject({ ok: false, reason: 'bridgeBlocked' });
      expect(c.bad).toContainEqual({ tx: 4, ty: 9 });
      const u = checkTunnel(grid, builder, { tx: 3, ty: 9 }, { tx: 9, ty: 9 });
      expect(u).toMatchObject({ ok: false, reason: 'tunnelBlocked' });
      expect(u.bad).toContainEqual({ tx: 4, ty: 9 });
    }
  });
});

// The path right against the basin: the platform goes in the basin, on its first two rows, its stairs on the path.
// A path along y = 9 (x 0 to 15); a water basin on x 2..9, y 10..15. The platform on x 3..6, y 10..11 (in the
// water), anchored at (5, 11), rot 0, its stairs on the path at (4, 9).
describe('a platform in the basin, against its fence', () => {
  function setupIn(y1 = 15) {
    const grid = new Grid(20, 20);
    const wallet = new Wallet(100000);
    const builder = new Builder(grid, wallet);
    for (let x = 0; x <= 15; x++) builder.placePath(x, 9);
    const id = builder.placeEnclosure(2, 10, 9, y1, 'water').id;
    return { grid, wallet, builder, id };
  }

  it('fits on the first two rows of water, its stairs on the path right behind the fence', () => {
    const { grid, wallet, builder, id } = setupIn();
    const c = checkPlatform(builder, 5, 11, 0);
    expect(c).toMatchObject({ ok: true, enclosureId: id, inWater: true });
    expect(autoPlatformRot(builder, 5, 11)).toBe(0);
    const before = wallet.money;
    const r = builder.placeBuilding('feedingPlatform', 5, 11);
    expect(r.ok).toBe(true);
    expect(wallet.money).toBe(before - BALANCE.feedingShowCost);
    const b = builder.buildings.get(r.id);
    expect(b.inWater).toBe(true);
    expect(platformEnclosure(builder, b).id).toBe(id);
    // its tiles stay the basin's (the platform stands over them), marked as the platform's
    for (const t of platformLayout(5, 11, 0).tiles) {
      expect(grid.getTile(t.tx, t.ty).occupant).toBe(id);
      expect(grid.getTile(t.tx, t.ty).platform).toBe(r.id);
    }
    // up its stairs from the path, its front row is where the basin is watched from
    const p = findPath(grid, { tx: 0, ty: 9 }, { tx: 5, ty: 11 });
    expect(p).not.toBe(null);
    expect(p.findIndex((c2) => c2.tx === 4 && c2.ty === 10)).toBe(p.findIndex((c2) => grid.getTile(c2.tx, c2.ty).platform));
    expect(grid.canStep(3, 9, 3, 10)).toBe(false);
    expect(keys(builder.accessTiles(id))).toEqual(expect.arrayContaining(keys(row(3, 5, 11))));
    expect(platformHeightAt(builder, 5, 11)).toBeCloseTo(BALANCE.feedingDeckHeight, 5);
  });

  it('still fits on the grass when there is room there (the first way)', () => {
    const { builder } = setup();
    expect(checkPlatform(builder, 5, 11, 0)).toMatchObject({ ok: true, inWater: false });
  });

  it('needs deep enough water in front of it, and nothing in the way on its tiles', () => {
    // 3 rows deep: its pontoon would reach the far side
    const shallow = setupIn(12);
    expect(checkPlatform(shallow.builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'platformShallow' });
    // a decoration where it would stand
    const { builder, id } = setupIn();
    builder.enclosures.get(id).decor = [{ id: 'd1', type: 'x', tx: 3, ty: 10, price: 0 }];
    expect(checkPlatform(builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'occupied' });
    // half on the grass, half in the water: no
    const half = setupIn();
    expect(checkPlatform(half.builder, 5, 10, 0)).toMatchObject({ ok: false });
  });

  it('nothing is put on it afterwards; clicking it with Demolish takes it down, not the basin', () => {
    const { grid, builder, id } = setupIn();
    const r = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(builder.placeShelter(3, 10).ok).toBe(false);
    expect(underPontoon(builder, 4, 11)).toBe(true);
    const d = builder.demolish(5, 11);
    expect(d).toMatchObject({ ok: true, id: r.id });
    expect(builder.buildings.has(r.id)).toBe(false);
    expect(builder.enclosures.has(id)).toBe(true);
    expect(grid.getTile(5, 11).occupant).toBe(id);
    expect(grid.getTile(5, 11).platform).toBe(null);
  });

  it('no glass tunnel under it, nor it over one: its stone goes down to the bottom', () => {
    const a = setupIn();
    a.builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(checkTunnel(a.grid, a.builder, { tx: 5, ty: 9 }, { tx: 5, ty: 16 }).ok).toBe(false);
    const b = setupIn();
    expect(b.builder.placeTunnel({ tx: 5, ty: 9 }, { tx: 5, ty: 16 }).ok).toBe(true);
    expect(checkPlatform(b.builder, 5, 11, 0)).toMatchObject({ ok: false, reason: 'occupied' });
  });

  it('goes with its basin when the basin is demolished', () => {
    const { grid, builder, id } = setupIn();
    const r = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(builder.demolish(8, 14)).toMatchObject({ ok: true, id });
    expect(builder.buildings.has(r.id)).toBe(false);
    expect(grid.getTile(5, 11).platform).toBe(null);
  });

  it('is kept by a saved game, its tiles still the basin\'s', () => {
    const w = createInitialWorld(1);
    w.wallet.money = 1e5;
    for (let x = 28; x <= 40; x++) w.builder.placePath(x, 30);
    const enc = w.builder.placeEnclosure(31, 31, 38, 36, 'water').id;
    const r = w.builder.placeBuilding('feedingPlatform', 34, 32, { rot: 0 });
    expect(r.ok).toBe(true);
    const back = deserializeWorld(serializeWorld(w));
    expect(back.builder.buildings.get(r.id).inWater).toBe(true);
    for (const t of platformLayout(34, 32, 0).tiles) {
      expect(back.grid.getTile(t.tx, t.ty).platform).toBe(r.id);
      expect(back.grid.getTile(t.tx, t.ty).occupant).toBe(enc);
    }
  });
});

// The middle railing parts the visitors' deck from the staff side (the service stairs, the pontoon and the winch):
// its last column of tiles (local dx 1), x = 6 in the test world.
describe('the staff side of the platform', () => {
  it('visitors cannot step across the middle railing, nor are they sent there', () => {
    const { grid, builder, id } = setup();
    const r = builder.placeBuilding('feedingPlatform', 5, 11, { rot: 0 });
    expect(keys(platformLayout(5, 11, 0).staff)).toEqual(keys([{ tx: 6, ty: 10 }, { tx: 6, ty: 11 }]));
    expect(grid.getTile(6, 11).staff).toBe(true);
    expect(grid.getTile(5, 11).staff).toBe(false);
    expect(grid.canStep(5, 11, 6, 11)).toBe(false);
    expect(grid.canStep(5, 10, 6, 10)).toBe(false);
    expect(grid.canStep(4, 11, 5, 11)).toBe(true);
    expect(grid.isWalkable(6, 11)).toBe(false);
    expect(findPath(grid, { tx: 0, ty: 9 }, { tx: 6, ty: 11 })).toBe(null);
    // the basin is watched from the visitors' side only
    const access = keys(builder.accessTiles(id));
    expect(access).toEqual(expect.arrayContaining(keys(row(3, 5, 11))));
    expect(access).not.toContain('6,11');
    // the spots of the show: the visitors' side of the front row
    expect(keys(platformLayout(5, 11, 0).watch)).toEqual(keys(row(3, 5, 11)));
    // demolished: the column is plain grass again
    builder.demolish(5, 11);
    expect(grid.getTile(6, 11).staff).toBe(false);
    expect(r.ok).toBe(true);
  });
});
