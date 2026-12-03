import { describe, it, expect } from 'vitest';
import { Grid } from '../../src/sim/grid.js';
import { Wallet } from '../../src/sim/wallet.js';
import { Builder } from '../../src/sim/build.js';
import { BALANCE } from '../../src/config/balance.js';
import { SEATS, SPECTRE, TELLER, POINT_DIR, TELLER_CLIPS, STORY, NAV_WAY } from '../../src/config/veillee.js';
import { dayClock, untilEvening, DUSK_TO, DAWN_FROM } from '../../src/sim/daytime.js';
import {
  veilleeLayout, veilleeOf, checkVeillee, autoVeilleeRot, veilleeRoute, wayToSeat, seatFront, SEAT_ORDER, reserveSeat,
  releaseSeat, newShow, storyAt, STORY_SEC, SPECTRE_FROM, SPECTRE_SEC, POINT_YAW, updateVeillees, atVeillee, veilleeView,
  freeSeats,
} from '../../src/sim/veillee.js';
import { createVisitor, updateVisitor, scare } from '../../src/sim/visitors.js';
import { serializeWorld, deserializeWorld } from '../../src/sim/save.js';
import { createInitialWorld } from '../../src/sim/world.js';

const key = (c) => `${c.tx},${c.ty}`;
const EVENING = BALANCE.dayLengthSec * (DUSK_TO + 0.01); // early in the evening: a whole evening ahead

// A 30 x 30 map, the clearing anchored at (10, 10) (tiles 8..12 at rot 0), a path along y = 13 (its way in's foot
// (8, 13)).
function setup({ paths = true } = {}) {
  const grid = new Grid(30, 30);
  const wallet = new Wallet(100000);
  const builder = new Builder(grid, wallet);
  if (paths) for (let x = 2; x <= 16; x++) builder.placePath(x, 13);
  return { grid, wallet, builder };
}
function ctxOf(s, visitors = [], time = EVENING) {
  const ctx = { grid: s.grid, builder: s.builder, monsters: new Map(), visitors, wallet: s.wallet, rng: () => 0.5, entrance: { tx: 2, ty: 13 }, time };
  return ctx;
}
// (distance from point p to segment a-b, in the model's metres)
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
  const u = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)) : 0;
  return Math.hypot(a.x + dx * u - p.x, a.z + dz * u - p.z);
};

describe('the park\'s day', () => {
  it('day in the morning, evening after dusk, day again at dawn', () => {
    const L = BALANCE.dayLengthSec;
    expect(dayClock(0)).toMatchObject({ day: 0, dark: 0, evening: false });
    expect(dayClock(L * 0.7)).toMatchObject({ dark: 1, evening: true });
    expect(dayClock(L * 0.7).eveningLeft).toBeCloseTo((DAWN_FROM - 0.7) * L, 5);
    expect(dayClock(L * 1.2)).toMatchObject({ day: 1, dark: 0, evening: false });
    expect(untilEvening(L * 0.7)).toBe(0);
    expect(untilEvening(0)).toBeGreaterThan(0);
    expect(dayClock(untilEvening(0) + 0.01).evening).toBe(true);
    // an evening holds two shows (each: its gathering, its story, some 25 s to get up and go, the pause)
    expect(dayClock(untilEvening(0)).eveningLeft).toBeGreaterThan(2 * (BALANCE.veilleeGatherSec + STORY_SEC + 25 + BALANCE.veilleePauseSec));
  });
});

describe('the Veillée: its place', () => {
  it('covers 5 x 5 tiles, its way in on its +y side at rot 0', () => {
    const l = veilleeLayout(10, 10, 0);
    expect(l.tiles).toHaveLength(25);
    expect(l.rect).toEqual({ x0: 8, y0: 8, x1: 12, y1: 12 });
    expect(l.foot).toEqual({ tx: 8, ty: 13 });
  });

  it('turns: its foot stays just outside its tiles, beside them, and its anchor comes back from its rect', () => {
    for (let rot = 0; rot < 4; rot++) {
      const l = veilleeLayout(10, 10, rot);
      const inside = new Set(l.tiles.map(key));
      expect(inside.has(key(l.foot))).toBe(false);
      expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside.has(key({ tx: l.foot.tx + dx, ty: l.foot.ty + dy })))).toBe(true);
      // its path's way in (Entree_Sortie) lies on the tile next to the foot
      const e = l.point(NAV_WAY[0].x, NAV_WAY[0].z);
      expect(Math.hypot(e.x - l.foot.tx, e.y - l.foot.ty)).toBeLessThan(1);
      expect(veilleeOf({ ...l.rect, rot }).rect).toEqual(l.rect);
    }
  });

  it('placed on 25 free tiles, its foot on the path: paid, its tiles taken, its foot kept open', () => {
    const s = setup();
    const money = s.wallet.money;
    const r = s.builder.placeBuilding('veillee', 10, 10, { rot: 0 });
    expect(r.ok).toBe(true);
    expect(s.wallet.money).toBe(money - BALANCE.veilleeCost);
    const b = s.builder.buildings.get(r.id);
    expect(b).toMatchObject({ type: 'veillee', x0: 8, y0: 8, x1: 12, y1: 12, rot: 0 });
    expect(b.show).toEqual(newShow());
    expect(s.grid.getTile(10, 10).occupant).toBe(r.id);
    expect(s.builder.isStairFoot(8, 13)).toBe(true);
  });

  it('on grass: a bit of path laid at its foot; not over something else; demolished: free again', () => {
    const s = setup({ paths: false });
    const money = s.wallet.money;
    expect(s.builder.placeBuilding('veillee', 10, 10, { rot: 0 }).ok).toBe(true);
    expect(s.wallet.money).toBe(money - BALANCE.veilleeCost - BALANCE.pathCost);
    expect(s.grid.isPath(8, 13)).toBe(true);
    const t = setup();
    t.builder.placeBuilding('snack', 9, 9, {});
    expect(checkVeillee(t.builder, 10, 10, 0)).toMatchObject({ ok: false, reason: 'occupied' });
    expect(checkVeillee(t.builder, 1, 1, 0)).toMatchObject({ ok: false, reason: 'outOfBounds' });
    expect(autoVeilleeRot(setup().builder, 10, 10)).toBe(0);
    s.builder.demolish(10, 10);
    expect(s.grid.isFree(10, 10)).toBe(true);
  });
});

describe('the Veillée: the ways to the seats', () => {
  it('24 seats, given one by one from the front row\'s far end, never twice', () => {
    expect(SEATS).toHaveLength(24);
    expect(new Set(SEAT_ORDER).size).toBe(24);
    expect(SEAT_ORDER[0]).toBe(7);
    const b = { show: newShow() };
    const got = [];
    for (let i = 0; i < 30; i++) got.push(reserveSeat(b, `v${i}`));
    expect(got.slice(0, 24).sort((a, c) => a - c)).toEqual([...Array(24).keys()]);
    expect(got.slice(24)).toEqual([-1, -1, -1, -1, -1, -1]);
    expect(reserveSeat(b, 'v3')).toBe(got[3]); // (already seated: the same)
    releaseSeat(b, 'v3');
    expect(freeSeats(b)).toBe(1);
    expect(reserveSeat(b, 'late')).toBe(got[3]);
  });

  it('keeps to the path and between the rows: never through a bench nor anyone else\'s seat', () => {
    for (let seat = 0; seat < 24; seat++) {
      const way = wayToSeat(seat);
      for (let i = 1; i < way.length; i++) {
        for (let o = 0; o < 24; o++) {
          // the seats one walks in front of: at least 0.4 m from their middle (their front edge is 0.22 m out)
          expect(segDist(SEATS[o], way[i - 1], way[i]), `seat ${seat}, leg ${i}, seat ${o}`).toBeGreaterThan(0.4);
        }
        // and clear of the stage (its front edge z -0.9, its steps to -0.34 in x -0.5 .. 1.2)
        expect(way[i].z).toBeGreaterThan(-0.34);
      }
      // the last step: from in front of its own seat onto it
      expect(Math.hypot(seatFront(seat).x - SEATS[seat].x, seatFront(seat).z - SEATS[seat].z)).toBeCloseTo(0.5, 5);
    }
  });

  it('in and out by its foot, every point on its tiles', () => {
    for (let rot = 0; rot < 4; rot++) {
      const l = veilleeLayout(10, 10, rot);
      const b = { ...l.rect, rot };
      for (const seat of [0, 7, 12, 23]) {
        const inn = veilleeRoute(b, seat, false, () => 0.5), out = veilleeRoute(b, seat, true, () => 0.5);
        expect(out.at(-1)).toMatchObject({ x: l.foot.tx, y: l.foot.ty, h: 0 });
        expect(inn.at(-1).h).toBeCloseTo(SEATS[seat].y, 5);
        for (const p of [...inn, ...out.slice(0, -1)]) {
          expect(p.x).toBeGreaterThanOrEqual(l.rect.x0 - 0.5);
          expect(p.x).toBeLessThanOrEqual(l.rect.x1 + 0.5);
          expect(p.y).toBeGreaterThanOrEqual(l.rect.y0 - 0.5);
          expect(p.y).toBeLessThanOrEqual(l.rect.y1 + 0.5);
        }
      }
    }
  });
});

describe('the Veillée: the story', () => {
  it('her clips in order, the pointing and the bow once each, the spectre during and after the pointing', () => {
    const seen = [];
    let spectreFrom = null, spectreTo = null, peak = 0;
    for (let t = 0; t < STORY_SEC; t += 0.05) {
      const s = storyAt(t);
      if (seen.at(-1) !== s.clip) seen.push(s.clip);
      if (s.spectre) {
        spectreFrom ??= t;
        spectreTo = t;
        peak = Math.max(peak, s.spectre.alpha);
        expect(['MontrerLeSpectre', 'Conter']).toContain(s.clip);
      }
    }
    expect(seen).toEqual(STORY);
    expect(seen.filter((c) => c === 'MontrerLeSpectre')).toHaveLength(1);
    expect(seen.filter((c) => c === 'Saluer')).toHaveLength(1);
    expect(seen.at(-1)).toBe('Saluer');
    expect(storyAt(spectreFrom).clip).toBe('MontrerLeSpectre');
    expect(spectreFrom).toBeCloseTo(SPECTRE_FROM, 1);
    expect(spectreTo - spectreFrom).toBeCloseTo(SPECTRE_SEC, 1);
    expect(peak).toBe(1);
    // under the arch first, at its high point in the middle, by the pillar at the end
    expect(storyAt(SPECTRE_FROM + 0.001).spectre).toMatchObject({ x: expect.closeTo(SPECTRE.appear.x, 1), z: expect.closeTo(SPECTRE.appear.z, 1) });
    expect(storyAt(SPECTRE_FROM + SPECTRE_SEC - 0.001).spectre.x).toBeCloseTo(SPECTRE.vanish.x, 2);
    expect(storyAt(STORY_SEC - 0.01).clip).toBe('Saluer');
    expect(STORY_SEC).toBeCloseTo(STORY.reduce((s, c) => s + TELLER_CLIPS[c], 0), 5);
  });

  it('turned while pointing: her arm points at where the spectre shows itself', () => {
    // her arm (POINT_DIR, facing +z) turned by POINT_YAW the way three.js turns (x cos + z sin, -x sin + z cos)
    const ax = POINT_DIR.x * Math.cos(POINT_YAW) + POINT_DIR.z * Math.sin(POINT_YAW);
    const az = -POINT_DIR.x * Math.sin(POINT_YAW) + POINT_DIR.z * Math.cos(POINT_YAW);
    const tx = SPECTRE.appear.x - TELLER.x, tz = SPECTRE.appear.z - TELLER.z;
    const cos = (ax * tx + az * tz) / Math.hypot(ax, az) / Math.hypot(tx, tz);
    expect(cos).toBeGreaterThan(0.999);
    // facing the benches the rest of the time, fully turned while the arm is out
    expect(storyAt(1).turn).toBe(0);
    expect(storyAt(SPECTRE_FROM + 0.5).turn).toBe(1);
    expect(storyAt(STORY_SEC - 1).turn).toBe(0);
  });
});

describe('the Veillée: a whole show', () => {
  it('in the evening: they come, each to a seat of its own, see the story and the spectre, get up and go, happier', () => {
    const s = setup();
    const id = s.builder.placeBuilding('veillee', 10, 10, { rot: 0 }).id;
    const b = s.builder.buildings.get(id);
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    const events = [];
    // 30 visitors walking up to its foot, one every second (more than its 24 seats)
    const N = 30;
    const add = () => {
      const v = createVisitor({ tx: 8, ty: 13 });
      Object.assign(v, { target: { kind: 'veillee', id, tile: { tx: 8, ty: 13 } }, path: [], boboAt: null, malaiseDone: true }); // (no injury during the show: src/sim/injury.js)
      visitors.push(v);
    };
    const before = new Map();
    const phases = [];
    let spectreSeen = false, maxSeated = 0, firstIn = null, lastOut = null;
    const dt = 0.1;
    for (let i = 0; i < 4000; i++) {
      ctx.time += dt;
      if (i % 10 === 0 && visitors.length < N) add();
      updateVeillees(ctx, dt, events);
      for (const v of visitors) {
        if (!before.has(v.id)) before.set(v.id, v.satisfaction);
        updateVisitor(v, ctx, dt);
      }
      if (phases.at(-1) !== b.show.phase) phases.push(b.show.phase);
      // never two on one seat; each seated one on its own seat
      const taken = b.show.seats.filter((x) => x !== null);
      expect(new Set(taken).size).toBe(taken.length);
      const here = atVeillee(visitors, b);
      if (here.length && firstIn === null) firstIn = i;
      const seated = here.filter((v) => v.veil.phase === 'seated');
      for (const v of seated) expect(b.show.seats[v.veil.seat]).toBe(v.id);
      expect(new Set(seated.map((v) => v.veil.seat)).size).toBe(seated.length);
      maxSeated = Math.max(maxSeated, seated.length);
      // the spectre only during the story
      const view = veilleeView(b, ctx.time);
      if (view.spectre) {
        expect(b.show.phase).toBe('story');
        expect(b.show.t).toBeGreaterThanOrEqual(SPECTRE_FROM - 1e-6);
        spectreSeen = true;
      }
      // on its tiles or its foot
      for (const v of here) {
        expect(v.pos.x).toBeGreaterThanOrEqual(b.x0 - 0.5);
        expect(v.pos.x).toBeLessThanOrEqual(b.x1 + 0.5);
        expect(v.pos.y).toBeGreaterThanOrEqual(b.y0 - 0.5);
        expect(v.pos.y).toBeLessThanOrEqual(b.y1 + 1);
        scare(v); // (the story holds them)
        expect(v.state).toBe('veillee');
      }
      if (phases.includes('leaving') && !here.length && lastOut === null) lastOut = i;
      if (lastOut !== null) break;
    }
    expect(lastOut).not.toBe(null);
    updateVeillees(ctx, dt, events); // (all gone: a pause before the next show of the evening)
    phases.push(b.show.phase);
    expect(phases.slice(0, 4)).toEqual(['gathering', 'story', 'leaving', 'pause']);
    expect(maxSeated).toBe(24);
    expect(spectreSeen).toBe(true);
    expect(freeSeats(b)).toBe(24);
    expect(b.show).toMatchObject({ shows: 1, lastAudience: 24 });
    expect(events.map((e) => e.type)).toEqual(['veilleeGathering', 'veilleeStart', 'veilleeEnd']);
    // the 24 seated are back on the path at its foot, happier; the 6 others found no seat and went elsewhere
    const came = visitors.filter((v) => v.veilleeSeen);
    expect(came).toHaveLength(24);
    for (const v of came) {
      expect(['walking', 'leaving']).toContain(v.state); // (back on the park's paths: elsewhere, or home)
      expect(v.satisfaction).toBeCloseTo(Math.min(1, before.get(v.id) + BALANCE.veilleeSatisfaction), 1);
    }
    expect(visitors.filter((v) => !v.veilleeSeen).every((v) => v.target?.kind !== 'veillee')).toBe(true);
  });

  it('by day it is closed: nobody comes, no show', () => {
    const s = setup();
    const id = s.builder.placeBuilding('veillee', 10, 10, { rot: 0 }).id;
    const b = s.builder.buildings.get(id);
    const ctx = ctxOf(s, [], 10);
    updateVeillees(ctx, 1);
    expect(b.show.phase).toBe('closed');
    const v = createVisitor({ tx: 8, ty: 13 });
    ctx.visitors.push(v);
    Object.assign(v, { target: { kind: 'veillee', id, tile: { tx: 8, ty: 13 } }, path: [] });
    updateVisitor(v, ctx, 0.1);
    expect(v.state).not.toBe('veillee');
    expect(veilleeView(b, 10)).toMatchObject({ lit: 0, teller: false });
    expect(veilleeView(b, EVENING).lit).toBe(1);
  });

  it('nobody stays seated: the story ends even if no one came late; a late one gets up at once', () => {
    const s = setup();
    const id = s.builder.placeBuilding('veillee', 10, 10, { rot: 0 }).id;
    const b = s.builder.buildings.get(id);
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    updateVeillees(ctx, 0.1);
    const v = createVisitor({ tx: 8, ty: 13 });
    Object.assign(v, { target: { kind: 'veillee', id, tile: { tx: 8, ty: 13 } }, path: [] });
    visitors.push(v);
    updateVisitor(v, ctx, 0.1);
    expect(v.veil.phase).toBe('in');
    b.show.phase = 'leaving'; // (the story over before it sat)
    for (let i = 0; i < 600 && v.state === 'veillee'; i++) updateVisitor(v, ctx, 0.1);
    expect(v.state).toBe('walking');
    expect(freeSeats(b)).toBe(24);
  });

  it('demolished during the show: its visitors put back on the path they came from', () => {
    const s = setup();
    const id = s.builder.placeBuilding('veillee', 10, 10, { rot: 0 }).id;
    const visitors = [];
    const ctx = ctxOf(s, visitors);
    updateVeillees(ctx, 0.1);
    const v = createVisitor({ tx: 8, ty: 13 });
    Object.assign(v, { target: { kind: 'veillee', id, tile: { tx: 8, ty: 13 } }, path: [] });
    visitors.push(v);
    for (let i = 0; i < 50; i++) updateVisitor(v, ctx, 0.1);
    s.builder.demolish(10, 10);
    updateVisitor(v, ctx, 0.1);
    expect(v.state).toBe('walking');
    expect(v.pos).toEqual({ x: 8, y: 13 });
  });

  it('saved and loaded with a visitor seated: carries on', () => {
    const w = createInitialWorld(7);
    let placed = false;
    for (let ty = 5; ty < w.grid.h - 5 && !placed; ty++) {
      for (let tx = 5; tx < w.grid.w - 5 && !placed; tx++) placed = w.builder.placeBuilding('veillee', tx, ty, { rot: 0, free: true }).ok;
    }
    expect(placed).toBe(true);
    const b = [...w.builder.buildings.values()].find((x) => x.type === 'veillee');
    w.time = EVENING;
    updateVeillees(w.ctx, 0.1);
    const v = createVisitor(w.entrance);
    const f = veilleeOf(b).foot;
    Object.assign(v, { pos: { x: f.tx, y: f.ty }, tile: { ...f }, target: { kind: 'veillee', id: b.id, tile: { ...f } }, path: [] });
    w.visitors.push(v);
    for (let i = 0; i < 400 && v.veil?.phase !== 'seated'; i++) updateVisitor(v, w.ctx, 0.1);
    expect(v.veil.phase).toBe('seated');
    const w2 = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
    const v2 = w2.visitors.find((x) => x.id === v.id);
    const b2 = w2.builder.buildings.get(b.id);
    expect(v2.state).toBe('veillee');
    expect(b2.show.seats[v2.veil.seat]).toBe(v2.id);
  });
});

describe('the Veillée: its French strings', () => {
  it('exist', async () => {
    const { fr } = await import('../../src/i18n/fr.js');
    for (const k of ['activity.veillee', 'building.veillee', 'veillee.help', 'veillee.hint', 'veillee.phase.closed', 'veillee.phase.gathering',
      'veillee.phase.story', 'veillee.phase.leaving', 'veillee.phase.pause', 'veillee.seated', 'veillee.shows', 'veillee.nextEvening', 'error.veilleeNoPath']) {
      expect(fr[k], k).toBeTypeOf('string');
    }
  });
});
