import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { HOLES, HOLE_BALL_WAYS, SERVICE_SEC, SERVICE_CLIPS } from '../../src/config/minigolf.js';
import {
  minigolfLayout, minigolfOf, checkMinigolf, autoMinigolfRot, golfRoute, queueSpot, cashierState, onMinigolf, holdsPutter, golfBall, ballWay,
} from '../../src/sim/minigolf.js';
import { createVisitor, updateVisitor, scare } from '../../src/sim/visitors.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';
import { BALANCE } from '../../src/config/balance.js';

const key = (c) => `${c.tx},${c.ty}`;

// A 30 x 30 map, the mini-golf anchored at (10, 10) (tiles x 6..14, y 7..13 at rot 0), a path along y = 14 (its
// entrance's foot (9, 14), its exit's foot (10, 14)).
function setup({ paths = true } = {}) {
  const grid = new Grid(30, 30);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  if (paths) for (let x = 2; x <= 16; x++) builder.placePath(x, 14);
  return { grid, wallet, builder };
}
const ctxOf = (s, visitors = []) => ({ grid: s.grid, builder: s.builder, monsters: new Map(), visitors, wallet: s.wallet, rng: () => 0.5, entrance: { tx: 2, ty: 14 } });

describe('the mini-golf: its layout', () => {
  it('covers 9 x 7 tiles, its window and its exit on its +y side, at rot 0', () => {
    const l = minigolfLayout(10, 10, 0);
    expect(l.tiles).toHaveLength(63);
    expect(l.rect).toEqual({ x0: 6, y0: 7, x1: 14, y1: 13 });
    expect(l.footIn).toEqual({ tx: 9, ty: 14 });
    expect(l.footOut).toEqual({ tx: 10, ty: 14 });
  });

  it('turns: its feet stay just outside its tiles, and its anchor comes back from its rect', () => {
    for (let rot = 0; rot < 4; rot++) {
      const l = minigolfLayout(10, 10, rot);
      const inside = new Set(l.tiles.map(key));
      for (const f of [l.footIn, l.footOut]) {
        expect(inside.has(key(f))).toBe(false);
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside.has(key({ tx: f.tx + dx, ty: f.ty + dy })));
        expect(near).toBe(true);
      }
      expect(minigolfOf({ ...l.rect, rot }).rect).toEqual(l.rect);
    }
  });

  it('its 12 tees and cups, and the whole round, stay on its tiles', () => {
    const l = minigolfLayout(10, 10, 1);
    const b = { ...l.rect, rot: 1 };
    for (const h of HOLES) {
      for (const p of [h.tee, h.cup]) {
        const w = l.point(p.x, p.z);
        expect(w.x).toBeGreaterThanOrEqual(l.rect.x0 - 0.5);
        expect(w.x).toBeLessThanOrEqual(l.rect.x1 + 0.5);
        expect(w.y).toBeGreaterThanOrEqual(l.rect.y0 - 0.5);
        expect(w.y).toBeLessThanOrEqual(l.rect.y1 + 0.5);
      }
    }
    const route = golfRoute(b, () => 0.5);
    expect(route.filter((p) => p.act === 'putt')).toHaveLength(12);
    expect(route.filter((p) => p.act === 'cup')).toHaveLength(12);
    expect(route.filter((p) => p.act === 'giveBack')).toHaveLength(1);
    expect(route.at(-1)).toMatchObject({ x: l.footOut.tx, y: l.footOut.ty, h: 0 });
  });

  it('the queue waits on the path, one behind the other, the first one at the window', () => {
    const b = { ...minigolfLayout(10, 10, 0).rect, rot: 0 };
    const [a, c] = [queueSpot(b, 0), queueSpot(b, 2)];
    expect(a.y).toBeGreaterThan(13.4); // at the very edge of its tiles
    expect(c.y).toBeGreaterThan(a.y + 0.5); // further out, on the path
    expect(c.h).toBe(0);
  });
});

describe('the mini-golf: placing it', () => {
  it('on 63 free tiles, its two feet on the path: paid, its tiles taken, its feet kept open', () => {
    const s = setup();
    const money = s.wallet.money;
    const r = s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 });
    expect(r.ok).toBe(true);
    expect(s.wallet.money).toBe(money - BALANCE.minigolfCost);
    expect(s.builder.buildings.get(r.id)).toMatchObject({ type: 'minigolf', x0: 6, y0: 7, x1: 14, y1: 13, rot: 0 });
    expect(s.grid.getTile(10, 10).occupant).toBe(r.id);
    expect(s.builder.isStairFoot(9, 14)).toBe(true);
    expect(s.builder.isStairFoot(10, 14)).toBe(true);
  });

  it('on grass: a bit of path laid at its feet, and paid', () => {
    const s = setup({ paths: false });
    const money = s.wallet.money;
    expect(s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 }).ok).toBe(true);
    expect(s.wallet.money).toBe(money - BALANCE.minigolfCost - 2 * BALANCE.pathCost);
    expect(s.grid.isPath(9, 14) && s.grid.isPath(10, 14)).toBe(true);
  });

  it('not over something else, nor out of the map; a way that fits is found', () => {
    const s = setup();
    s.builder.placeBuilding('snack', 8, 9, {});
    expect(checkMinigolf(s.builder, 10, 10, 0)).toMatchObject({ ok: false, reason: 'occupied' });
    expect(checkMinigolf(s.builder, 2, 2, 0)).toMatchObject({ ok: false, reason: 'outOfBounds' });
    const t = setup();
    expect(autoMinigolfRot(t.builder, 10, 10)).toBe(0);
  });

  it('demolished: its tiles free again', () => {
    const s = setup();
    s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 });
    s.builder.demolish(10, 10);
    expect(s.grid.isFree(10, 10)).toBe(true);
  });
});

describe('the mini-golf: its players', () => {
  it('a visitor goes to its window, is served and pays, plays the 12 holes and comes out at its exit, happier', () => {
    const s = setup();
    const id = s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 }).id;
    const b = s.builder.buildings.get(id);
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    const v = createVisitor({ tx: 2, ty: 14 });
    visitors.push(v);
    updateVisitor(v, ctx, 0.1);
    expect(v.target).toMatchObject({ kind: 'minigolf', id });
    const before = v.satisfaction;
    const money = s.wallet.money;
    const seen = new Set();
    let maxH = 0;
    for (let i = 0; i < 20000 && !(seen.has('course') && v.state !== 'golf'); i++) {
      updateVisitor(v, ctx, 0.1);
      if (v.state !== 'golf') continue;
      seen.add(v.golf.phase);
      if (v.golf.act) seen.add(v.golf.act);
      if (holdsPutter(v)) seen.add(`putter:${v.golf.act ?? 'walk'}`);
      else if (v.golf.phase === 'course' && !seen.has('giveBack')) seen.add('noPutterOnCourse');
      maxH = Math.max(maxH, v.golf.h);
      if (v.golf.phase === 'served') {
        const c = cashierState(b, visitors);
        expect(c.serving).toBe(v.id);
        seen.add(SERVICE_CLIPS.find((k, n) => c.elapsed < SERVICE_CLIPS.slice(0, n + 1).reduce((t, x) => t + x.sec, 0))?.name);
      }
      if (v.golf.act === 'giveBack') expect(cashierState(b, visitors).collecting).toBe(v.id);
      expect(v.pos.x).toBeGreaterThanOrEqual(b.x0 - 1);
      expect(v.pos.x).toBeLessThanOrEqual(b.x1 + 1);
      scare(v); // (the staff keeps an eye on the players)
      expect(v.state).toBe('golf');
    }
    for (const k of ['queue', 'served', 'course', 'putt', 'cup', 'giveBack', 'Greeting', 'CashRegister', 'GiveBallAndScorecard', 'GivePutter']) expect(seen.has(k)).toBe(true);
    for (const k of ['putter:walk', 'putter:putt', 'putter:cup', 'putter:giveBack']) expect(seen.has(k), k).toBe(true);
    expect(seen.has('noPutterOnCourse')).toBe(false); // (and none once given back: putter:giveBack only for its first half)
    expect(maxH).toBeGreaterThan(1.5); // up the hill of the holes 4 to 6
    expect(s.wallet.money).toBe(money + BALANCE.minigolfTicketPrice);
    expect(v.state).toBe('walking');
    expect(key(v.tile)).toBe(key(minigolfOf(b).footOut));
    expect(v.satisfaction).toBeCloseTo(Math.min(1, before + BALANCE.minigolfSatisfaction), 1);
    expect(b.playersDone).toBe(1);
    expect(v.golfed).toBe(true);
    updateVisitor(v, ctx, 0.1);
    expect(v.target?.kind).not.toBe('minigolf');
  });

  it('its ball: put down on the tee at the feet of its golfer, rolled along its lane into the cup, picked up there', () => {
    const s = setup();
    const id = s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 }).id;
    const b = s.builder.buildings.get(id);
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    const v = createVisitor({ tx: 2, ty: 14 });
    visitors.push(v);
    const seen = [];
    let tee = null, last = null, bends = null;
    for (let i = 0; i < 20000 && !(seen.includes('gone') && v.state !== 'golf'); i++) {
      updateVisitor(v, ctx, 0.1);
      if (v.state !== 'golf') continue;
      const ball = golfBall(v, b);
      if (v.golf.phase !== 'course' || !v.golf.ball) { if (seen.includes('cup')) seen.push('gone'); expect(ball).toBe(null); continue; }
      if (v.golf.act === 'putt' && !tee) {
        tee = ball;
        expect(Math.hypot(ball.x - v.pos.x, ball.y - v.pos.y) * 2.5).toBeLessThan(0.4);
        bends = ballWay(b, v.golf.ball.hole).map(() => Infinity);
        seen.push('tee');
      }
      if (ball && tee && Math.hypot(ball.x - tee.x, ball.y - tee.y) > 0.05 && !seen.includes('rolling')) seen.push('rolling');
      // (round the bends of its lane, not straight at the cup)
      if (ball && bends && !seen.includes('cup')) ballWay(b, v.golf.ball.hole).forEach((p, k) => { bends[k] = Math.min(bends[k], Math.hypot(ball.x - p.x, ball.y - p.y) * 2.5); });
      if (v.golf.act === 'cup' && !ball && !seen.includes('cup')) {
        seen.push('cup');
        expect(Math.hypot(last.x - v.pos.x, last.y - v.pos.y) * 2.5).toBeLessThan(1); // (picked up where it lay)
      }
      last = ball ?? last;
    }
    expect(seen.slice(0, 4)).toEqual(['tee', 'rolling', 'cup', 'gone']);
    for (const d of bends) expect(d).toBeLessThan(0.15); // (sampled every 0.1 s: a few cm between two)
  });

  it('the ways of its balls: from each tee to its cup, with a bend at least', () => {
    expect(HOLE_BALL_WAYS).toHaveLength(HOLES.length);
    HOLE_BALL_WAYS.forEach((way, i) => {
      const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
      expect(near(way[0], HOLES[i].tee)).toBeLessThan(0.05);
      expect(near(way.at(-1), HOLES[i].cup)).toBeLessThan(0.01);
      expect(way.length).toBeGreaterThanOrEqual(3); // (none of the 12 runs straight from its tee to its cup)
    });
  });

  it('one at a time at the window: the second waits behind until the first has its putter', () => {
    const s = setup();
    const id = s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 }).id;
    const b = s.builder.buildings.get(id);
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    const [v1, v2] = [createVisitor({ tx: 9, ty: 14 }), createVisitor({ tx: 9, ty: 14 })];
    visitors.push(v1, v2);
    for (const v of [v1, v2]) {
      v.target = { kind: 'minigolf', id, tile: { tx: 9, ty: 14 } };
      v.path = [];
      updateVisitor(v, ctx, 0.01); // arrives: in the queue
    }
    expect(b.golfQueue).toEqual([v1.id, v2.id]);
    let both = false;
    for (let i = 0; i < 400; i++) {
      for (const v of visitors) updateVisitor(v, ctx, 0.05);
      expect(v1.golf?.phase === 'served' && v2.golf?.phase === 'served').toBe(false);
      if (v1.golf?.phase === 'course' && v2.golf?.phase === 'served') both = true;
    }
    expect(both).toBe(true);
    expect(onMinigolf(visitors, b)).toHaveLength(2);
    expect(SERVICE_SEC).toBeGreaterThan(9);
  });

  it('demolished while someone plays: put back on the path it came from', () => {
    const s = setup();
    const id = s.builder.placeBuilding('minigolf', 10, 10, { rot: 0 }).id;
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    const v = createVisitor({ tx: 9, ty: 14 });
    visitors.push(v);
    Object.assign(v, { target: { kind: 'minigolf', id, tile: { tx: 9, ty: 14 } }, path: [] });
    for (let i = 0; i < 300; i++) updateVisitor(v, ctx, 0.1);
    expect(v.golf?.phase).toBe('course');
    s.builder.demolish(10, 10);
    updateVisitor(v, ctx, 0.1);
    expect(v.state).toBe('walking');
    expect(v.pos).toEqual({ x: 9, y: 14 });
  });

  it('saved and loaded in the middle of a round: carries on', () => {
    const w = createInitialWorld(7);
    const e = w.entrance;
    // the first place where it fits
    let placed = null;
    for (let ty = 5; ty < w.grid.h - 5 && !placed; ty++) {
      for (let tx = 5; tx < w.grid.w - 5 && !placed; tx++) {
        if (w.builder.placeBuilding('minigolf', tx, ty, { rot: 0, free: true }).ok) placed = { tx, ty };
      }
    }
    expect(placed).not.toBe(null);
    const b = [...w.builder.buildings.values()].find((x) => x.type === 'minigolf');
    const v = createVisitor(e);
    const f = minigolfOf(b).footIn;
    Object.assign(v, { pos: { x: f.tx, y: f.ty }, tile: { ...f }, target: { kind: 'minigolf', id: b.id, tile: { ...f } }, path: [] });
    w.visitors.push(v);
    for (let i = 0; i < 300; i++) updateVisitor(v, w.ctx, 0.1);
    expect(v.golf.phase).toBe('course');
    const left = v.route.length;
    const w2 = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    const v2 = w2.visitors.find((x) => x.id === v.id);
    expect(v2.state).toBe('golf');
    updateVisitor(v2, w2.ctx, 2);
    expect(v2.route.length).toBeLessThanOrEqual(left);
  });
});

describe('the mini-golf: its French strings', () => {
  it('exist', async () => {
    const { fr } = await import('../../src/i18n/fr.js');
    for (const k of ['activity.minigolf', 'building.minigolf', 'minigolf.help', 'minigolf.hint', 'minigolf.queue', 'minigolf.playing',
      'minigolf.done', 'minigolf.takings', 'minigolf.cashier', 'error.minigolfNoPath']) {
      expect(fr[k], k).toBeTypeOf('string');
    }
  });
});
