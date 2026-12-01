import { describe, it, expect } from 'vitest';
import { PARK_W, PARK_H, createInitialWorld } from '../../src/sim/world.js';
import { serializeWorld, deserializeWorld, SAVE_VERSION } from '../../src/sim/save.js';
import { createMonster } from '../../src/sim/monsters.js';

// a museum with some history: paths, a second enclosure, a keeper, an expedition, visitors
function playedWorld() {
  const w = createInitialWorld(42);
  w.wallet.money = 50000;
  for (let x = 21; x <= 30; x++) w.builder.placePath(x, 33);
  w.builder.placeEnclosure(25, 29, 28, 32, 'lava');
  w.hireKeeper();
  w.startExpedition('volcano');
  w.setTicketPrice(25);
  for (let i = 0; i < 120; i++) w.tick(0.5);
  return w;
}

// what must survive a save, without the ids (the id counters are shared by every world in a test run)
function summary(w) {
  return {
    money: Math.round(w.wallet.money * 1000),
    time: w.time,
    visitors: w.visitors.map((v) => [v.state, v.pos.x.toFixed(3), v.pos.y.toFixed(3)]),
    totalVisitors: w.totalVisitors,
    monsters: [...w.monsters.values()].map((m) => [m.speciesId, m.state, m.happiness.toFixed(3)]),
    keepers: w.keepers.map((k) => [k.state, k.pos.x.toFixed(3), k.pos.y.toFixed(3)]),
    enclosures: [...w.builder.enclosures.values()].map((e) => [e.habitat, e.x0, e.y0, e.x1, e.y1, e.monsterIds.length]),
    expedition: w.expeditionBase.active && w.expeditionBase.active.remainingSec.toFixed(3),
    reputation: w.reputation,
    objectives: [...w.completedObjectives],
  };
}

describe('save / load', () => {
  it('a loaded game is identical to the saved one', () => {
    const w = playedWorld();
    const data = JSON.parse(JSON.stringify(serializeWorld(w))); // as stored in the browser
    expect(data.version).toBe(SAVE_VERSION);
    const loaded = deserializeWorld(data);
    expect(summary(loaded)).toEqual(summary(w));
    expect(loaded.grid.tiles).toEqual(w.grid.tiles);
    expect(loaded.ticketPrice).toBe(25);
  });

  it('the game goes on exactly as if it had never been saved', () => {
    const w = playedWorld();
    const loaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    for (let i = 0; i < 200; i++) {
      w.tick(0.5);
      loaded.tick(0.5);
    }
    expect(summary(loaded)).toEqual(summary(w));
  });

  it('keeps the monsters waiting in the hatchery and the eggs', () => {
    const w = playedWorld();
    const m = createMonster('kraken');
    w.monsters.set(m.id, m);
    w.hatchery.storeMonster(m);
    w.expeditionBase.finishNow();
    w.tick(0.1);
    const loaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    expect(loaded.hatchery.stored.map((x) => x.speciesId)).toContain('kraken');
    // the hatchery holds the same objects as the monster list
    for (const s of loaded.hatchery.stored) expect(loaded.monsters.get(s.id)).toBe(s);
    expect(loaded.hatchery.eggs.length).toBe(w.hatchery.eggs.length);
  });

  it('new monsters after loading never reuse an id of the loaded game', () => {
    const w = playedWorld();
    const loaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    const fresh = createMonster('golem');
    expect(loaded.monsters.has(fresh.id)).toBe(false);
  });

  it('refuses data that is not a save of this version', () => {
    expect(() => deserializeWorld(null)).toThrow();
    expect(() => deserializeWorld({ version: 999 })).toThrow();
  });
});

describe('older saved games', () => {
  // an expedition base of an older game: 2 x 2 tiles
  const shrinkBase = (data) => {
    const b = data.builder.buildings.find((x) => x.type === 'expeditionBase');
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
      if (x > b.x0 + 1 || y > b.y0 + 1) data.grid.tiles[y * data.grid.w + x][1] = null;
    }
    b.x1 = b.x0 + 1; b.y1 = b.y0 + 1;
    return { ...b }; // a copy: the loaded game uses the same object
  };

  it('the 2 x 2 expedition base grows to 3 x 3 in place when the tiles around are free', () => {
    const data = serializeWorld(createInitialWorld(3));
    const old = shrinkBase(data);
    const w = deserializeWorld(data);
    const b = w.builder.buildings.get(old.id);
    expect([b.x1 - b.x0, b.y1 - b.y0]).toEqual([2, 2]);
    expect(b.x0 <= old.x0 && b.y0 <= old.y0).toBe(true);
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) expect(w.grid.getTile(x, y).occupant).toBe(b.id);
  });

  it('with no room around, it moves to the nearest free 3 x 3 spot', () => {
    const data = serializeWorld(createInitialWorld(3));
    const old = shrinkBase(data);
    // paths all around it
    for (const [x, y] of [[old.x0 + 2, old.y0], [old.x0 + 2, old.y0 + 1], [old.x0, old.y0 + 2], [old.x0 + 1, old.y0 + 2], [old.x0 + 2, old.y0 + 2]]) {
      data.grid.tiles[y * data.grid.w + x][0] = 'path';
    }
    const w = deserializeWorld(data);
    const b = w.builder.buildings.get(old.id);
    expect([b.x1 - b.x0, b.y1 - b.y0]).toEqual([2, 2]);
    expect(b.x0 !== old.x0 || b.y0 !== old.y0).toBe(true); // moved
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) expect(w.grid.getTile(x, y).ground).toBe('grass');
    let count = 0;
    for (const t of w.grid.tiles) if (t.occupant === b.id) count++;
    expect(count).toBe(9);
  });
});

describe('save / load bridges', () => {
  it('bridges survive save and load', () => {
    const w = createInitialWorld(42);
    w.grid.setOccupant(10, 10, 'encX');
    w.grid.setBridge(10, 10, 'brg9');
    const loaded = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    expect(loaded.grid.getTile(10, 10).bridge).toBe('brg9');
    expect(loaded.grid.getTile(11, 10).bridge).toBeNull();
  });
  it('old saves without bridge load with bridge null', () => {
    const w = createInitialWorld(42);
    const data = JSON.parse(JSON.stringify(serializeWorld(w)));
    data.grid.tiles = data.grid.tiles.map(([g, o]) => [g, o]);
    const loaded = deserializeWorld(data);
    expect(loaded.grid.tiles.every((t) => t.bridge === null)).toBe(true);
  });
});

describe('a game saved when the park was 40 x 40', () => {
  it('opens in the bigger park, moved to the middle of its south edge, all in it at the same places', () => {
    const small = createInitialWorld(9, { w: 40, h: 40 });
    small.wallet.money = 1e6;
    for (let i = 0; i < 200; i++) small.tick(0.5);
    const data = JSON.parse(JSON.stringify(serializeWorld(small)));
    const w = deserializeWorld(data);
    expect([w.grid.w, w.grid.h]).toEqual([PARK_W, PARK_H]);
    const dx = PARK_W / 2 - 20, dy = PARK_H - 40;
    // the entrance path, still at the entrance (the middle of the south edge)
    expect(w.entrance).toEqual({ tx: 20 + dx, ty: 39 + dy });
    for (let y = 34; y <= 39; y++) expect(w.grid.isPath(20 + dx, y + dy)).toBe(true);
    expect(w.grid.isPath(20, 34)).toBe(false); // (where it was: grass now)
    // the enclosure, its golem, the buildings, the visitors: moved as much
    const e0 = [...small.builder.enclosures.values()][0], e1 = w.builder.enclosures.get(e0.id);
    expect([e1.x0, e1.y0, e1.x1, e1.y1]).toEqual([e0.x0 + dx, e0.y0 + dy, e0.x1 + dx, e0.y1 + dy]);
    expect(w.grid.getTile(e1.x0, e1.y0).occupant).toBe(e1.id);
    for (const m of small.monsters.values()) {
      expect(w.monsters.get(m.id).pos).toEqual({ x: m.pos.x + dx, y: m.pos.y + dy });
    }
    for (const b of small.builder.buildings.values()) expect(w.builder.buildings.get(b.id).x0).toBe(b.x0 + dx);
    expect(small.visitors.length).toBeGreaterThan(0);
    small.visitors.forEach((v, i) => {
      expect(w.visitors[i].pos).toEqual({ x: v.pos.x + dx, y: v.pos.y + dy });
      expect(w.visitors[i].tile).toEqual({ tx: v.tile.tx + dx, ty: v.tile.ty + dy });
    });
    // and it goes on: visitors still come in and walk the paths
    for (let i = 0; i < 200; i++) w.tick(0.5);
    expect(w.visitors.every((v) => w.grid.inBounds(Math.round(v.pos.x), Math.round(v.pos.y)) || v.state === 'arriving' || v.state === 'toCar')).toBe(true);
  });
});

