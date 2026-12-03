import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { createRng } from '../../src/sim/rng.js';
import { BALANCE } from '../../src/config/balance.js';
import { createVisitor, updateVisitor } from '../../src/sim/visitors.js';
import { newWeather, updateWeather, rainAmount } from '../../src/sim/weather.js';
import { refugeOf, checkRefuge, placesOf, updateRefuges, REFUGE_PLACES } from '../../src/sim/refuge.js';
import { updateToilets } from '../../src/sim/toilets.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';

describe('the weather', () => {
  it('a shower now and then: the first in 240..480 s, lasting 40..70 s; then the next', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = newWeather(seed);
      const events = [];
      let t = 0, start = null, end = null;
      while (end === null && t < 1000) {
        updateWeather(w, 0.5, events);
        t += 0.5;
        if (start === null && events.some((e) => e.type === 'rainStart')) start = t;
        if (events.some((e) => e.type === 'rainEnd')) end = t;
      }
      expect(start).toBeGreaterThanOrEqual(BALANCE.rainEverySec[0]);
      expect(start).toBeLessThanOrEqual(BALANCE.rainEverySec[1] + 0.5);
      expect(end - start).toBeGreaterThanOrEqual(BALANCE.rainSec[0] - 0.5);
      expect(end - start).toBeLessThanOrEqual(BALANCE.rainSec[1] + 0.5);
      expect(w.next).toBeGreaterThanOrEqual(BALANCE.rainEverySec[0]);
    }
  });

  it('its rain comes and goes over a few seconds', () => {
    const w = { ...newWeather(1), left: 50, len: 50 };
    expect(rainAmount(w)).toBe(0);
    w.left = 48.5;
    expect(rainAmount(w)).toBeCloseTo(0.5, 5);
    w.left = 20;
    expect(rainAmount(w)).toBe(1);
  });

  it('is saved with the game', () => {
    const w = createInitialWorld(4);
    w.weather.next = 12.5;
    const w2 = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    expect(w2.weather).toEqual(w.weather);
  });
});

// A path along y = 11, x 0..19; the shelter anchored on (10, 9) at rot 0: tiles 9..11 x 9..10, its foot (10, 11).
function setup() {
  const grid = new Grid(24, 24);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  for (let x = 0; x <= 19; x++) builder.placePath(x, 11);
  const visitors = [];
  const weather = { ...newWeather(1), next: 1e9, left: 0 };
  const ctx = { grid, builder, wallet, monsters: new Map(), visitors, entrance: { tx: 0, ty: 11 }, rng: createRng(9) };
  Object.defineProperty(ctx, 'raining', { get: () => weather.left > 0 });
  const r = builder.placeBuilding('refuge', 10, 9, { rot: 0 });
  return { ctx, weather, r, b: builder.buildings.get(r.id) };
}
const walker = (ctx, x) => {
  const v = createVisitor({ tx: x, ty: 11 });
  v.needs = { thirstAt: 1e9, toiletAt: 1e9, drank: false, relieved: false };
  v.satisfaction = 0.8;
  ctx.visitors.push(v);
  return v;
};
const step = (s, n = 1) => {
  for (let i = 0; i < n; i++) {
    updateWeather(s.weather, 0.1);
    updateToilets(s.ctx, 0.1);
    updateRefuges(s.ctx, 0.1, s.weather);
    for (const v of s.ctx.visitors) updateVisitor(v, s.ctx, 0.1);
  }
};
const rain = (s, sec) => Object.assign(s.weather, { left: sec, len: sec });

describe('the rain shelter', () => {
  it('stands on 3 x 2 tiles, its foot on the path', () => {
    const { ctx, r, b } = setup();
    expect(r.ok).toBe(true);
    expect([b.x1 - b.x0 + 1, b.y1 - b.y0 + 1]).toEqual([3, 2]);
    expect(refugeOf(b).foot).toEqual({ tx: 10, ty: 11 });
    expect(REFUGE_PLACES.length).toBe(12);
    expect(checkRefuge(ctx.builder, 10, 1, 2)).toMatchObject({ ok: false, reason: 'refugeNoPath' });
  });

  it('it rains: 12 run to it, each to a place of its own; the others go on, less pleased; out after the rain', () => {
    const s = setup();
    const vs = [];
    for (let i = 0; i < 15; i++) vs.push(walker(s.ctx, 3 + i));
    rain(s, 60);
    let most = 0;
    for (let i = 0; i < 500; i++) {
      step(s);
      const held = placesOf(s.ctx, s.b).filter(Boolean);
      expect(new Set(held).size).toBe(held.length);
      most = Math.max(most, vs.filter((v) => v.state === 'sheltering' && v.shelter.phase === 'wait').length);
    }
    expect(most).toBe(12);
    const out = vs.filter((v) => v.state !== 'sheltering');
    expect(out.length).toBe(3);
    for (const v of out) expect(v.satisfaction).toBeLessThan(0.8);
    // seated on the benches: the 6 seats taken first
    expect(vs.filter((v) => v.shelter?.seated).length).toBe(6);
    s.weather.left = 0.05;
    step(s, 120);
    expect(vs.filter((v) => v.state === 'sheltering').length).toBe(0);
  });

  it('taken down in the rain: everyone walks on, back on the path', () => {
    const s = setup();
    const vs = [walker(s.ctx, 8), walker(s.ctx, 12)];
    rain(s, 60);
    for (let i = 0; i < 300 && !vs.every((v) => v.shelter?.phase === 'wait'); i++) step(s);
    expect(vs.every((v) => v.shelter?.phase === 'wait')).toBe(true);
    s.ctx.builder.demolish(10, 9);
    step(s);
    for (const v of vs) {
      expect(v.state).not.toBe('sheltering');
      expect(s.ctx.grid.isPath(v.tile.tx, v.tile.ty)).toBe(true);
    }
  });

  it('one in line at the toilets is not taken by the rain', () => {
    const s = setup();
    s.ctx.builder.placeBuilding('toilets', 4, 9, { rot: 0 });
    const v = walker(s.ctx, 3);
    v.needs = { thirstAt: 1e9, toiletAt: 0, drank: true, relieved: false };
    v.age = 1;
    for (let i = 0; i < 300 && v.state !== 'toilets'; i++) step(s);
    expect(v.state).toBe('toilets');
    rain(s, 30);
    step(s, 30);
    expect(v.state).toBe('toilets');
  });
});
