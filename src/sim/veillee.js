// The Veillée des légendes (src/config/veillee.js): an evening show in a clearing of 5 x 5 tiles. In the evening
// (src/sim/daytime.js) its storyteller waits on the stage, book in hand, while the visitors come in by its path and
// each takes a seat of its own (one seat for one visitor, never two on the same seat); then she tells her story,
// reading and telling in turn; at its high point she points at the stone arch, where the spectre shows itself, comes
// forward over the stage and fades away; she bows, and the visitors get up, leaving their seats free, and go back to
// the park's paths by the same path, happier. Another show follows while the evening lasts.
//
// Its own frame (src/sim/facing.js): it faces +y at rot 0 (its benches and its way in on that side, the model's +z);
// the anchor (tx, ty) is the local tile (0, 0), the middle of the clearing. Tiles: dx -2..2, dy -2..2. Its way in
// and out (Entree_Sortie) opens at the foot (-2, 3), on the park's path.
//
// The show (b.show): { phase, t (s into it), seats (24: the visitor id on each, or null), shows (held so far),
// lastAudience }. phase: 'closed' (by day) | 'gathering' (the visitors come and sit) | 'story' | 'leaving' (they
// get up and go) | 'pause' (between two shows of one evening).
// A visitor at the show: state 'veillee', v.veil = { phase: 'in' | 'seated' | 'out', seat, h (m above the ground),
// from, wait (s before it gets up), face (map radians, seated) } and v.route, the points it walks to.
import { BALANCE } from '../config/balance.js';
import {
  VEIL_CENTRE, VEIL_SCALE, ENTRY, NAV_WAY, ROW_ACCESS, SEATS, SEATS_PER_ROW, ROW_FOCUS, SEAT_FRONT,
  TELLER, SPECTRE, TELLER_CLIPS, STORY, POINT_DIR, POINT_FROM, POINT_TO, SPECTRE_AT,
} from '../config/veillee.js';
import { turnOffset, turns } from './facing.js';
import { dayClock } from './daytime.js';

const T = 2.5; // m per tile
const SPAN = [-2, -1, 0, 1, 2];
const FOOT = { dx: -2, dy: 3 };
// (the visitors' walking speed, src/sim/visitors.js WALK_SPEED: not imported, the two modules import each other)
const WALK_TILES_PER_SEC = 0.6;
export const SPECTRE_SEC = 6; // from showing itself to faded away
const SPECTRE_PEAK_AT = 0.45; // part of SPECTRE_SEC: at its high point

// ------------------------------------------------------------------ the place

// A point of the model (m) in the clearing's own tiles (fractional).
export const veilleeToLocal = (x, z) => ({ dx: ((x - VEIL_CENTRE.x) * VEIL_SCALE) / T, dy: ((z - VEIL_CENTRE.z) * VEIL_SCALE) / T });

// The clearing anchored on (tx, ty), turned by rot quarter turns, in world tiles.
export function veilleeLayout(tx, ty, rot) {
  const q = turns(rot ?? 0);
  const at = (dx, dy) => {
    const o = turnOffset(dx, dy, q);
    return { tx: tx + o.dx, ty: ty + o.dy };
  };
  const tiles = SPAN.flatMap((dy) => SPAN.map((dx) => at(dx, dy)));
  const xs = tiles.map((t) => t.tx), ys = tiles.map((t) => t.ty);
  return {
    tiles,
    foot: at(FOOT.dx, FOOT.dy),
    rect: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    // a point of the model (m) -> world tiles (fractional)
    point(x, z) {
      const l = veilleeToLocal(x, z);
      const o = turnOffset(l.dx, l.dy, q);
      return { x: tx + o.dx, y: ty + o.dy };
    },
  };
}

// The anchor of a placed clearing (from its rect and rot).
export function veilleeAnchor(b) {
  const r = veilleeLayout(0, 0, b.rot).rect;
  return { tx: b.x0 - r.x0, ty: b.y0 - r.y0 };
}

export function veilleeOf(b) {
  const a = veilleeAnchor(b);
  return veilleeLayout(a.tx, a.ty, b.rot);
}

// Whether a clearing fits there: its 25 tiles free grass; at the foot of its way in, a plain path or free grass,
// where a bit of path will be laid with it (`stubs`, paid with it: `cost`).
export function checkVeillee(builder, tx, ty, rot) {
  const { grid } = builder;
  const layout = veilleeLayout(tx, ty, rot);
  const no = (reason, bad) => ({ ok: false, reason, bad });
  let bad = layout.tiles.filter((t) => !grid.inBounds(t.tx, t.ty));
  if (bad.length) return no('outOfBounds', bad);
  bad = layout.tiles.filter((t) => !grid.isFree(t.tx, t.ty) || builder.isBlocked(t.tx, t.ty));
  if (bad.length) return no('occupied', bad);
  const f = layout.foot;
  const t = grid.inBounds(f.tx, f.ty) && grid.getTile(f.tx, f.ty);
  const plain = t && grid.isPath(f.tx, f.ty) && t.occupant === null && !t.stair && !t.ramp && !t.axis && !t.platform && !t.track;
  if (!t || (!plain && !(grid.isFree(f.tx, f.ty) && !builder.isBlocked(f.tx, f.ty)))) return no('veilleeNoPath', [f]);
  const stubs = plain ? [] : [f];
  return { ok: true, layout, stubs, cost: BALANCE.veilleeCost + stubs.length * BALANCE.pathCost };
}

// The way to place a clearing clicked on (tx, ty) without a turn chosen: the first that fits, else 0.
export function autoVeilleeRot(builder, tx, ty) {
  for (let rot = 0; rot < 4; rot++) if (checkVeillee(builder, tx, ty, rot).ok) return rot;
  return 0;
}

// A new show, closed.
export const newShow = () => ({ phase: 'closed', t: 0, seats: Array(SEATS.length).fill(null), shows: 0, lastAudience: 0 });

// ------------------------------------------------------------------ the ways

// The row (0 .. 2) and place in it (0 .. 7, from its way in) of a seat.
export const seatRow = (seat) => Math.floor(seat / SEATS_PER_ROW);
export const seatInRow = (seat) => seat % SEATS_PER_ROW;

// Where one walks in front of a seat (model m): toward the middle of its row's curve.
export function seatFront(seat) {
  const s = SEATS[seat];
  const dx = ROW_FOCUS.x - s.x, dz = ROW_FOCUS.z - s.z, d = Math.hypot(dx, dz);
  return { x: s.x + (dx / d) * SEAT_FRONT, y: 0.05, z: s.z + (dz / d) * SEAT_FRONT };
}

// The part of the path (NAV_WAY) one follows to the way into a row: up to the point nearest it, but not that one
// when it is already past it (one would turn back).
export function pathToRow(row) {
  const a = ROW_ACCESS[row];
  let best = 0;
  NAV_WAY.forEach((p, i) => { if (Math.hypot(p.x - a.x, p.z - a.z) < Math.hypot(NAV_WAY[best].x - a.x, NAV_WAY[best].z - a.z)) best = i; });
  if (best > 0) {
    const p = NAV_WAY[best], q = NAV_WAY[best - 1];
    if ((a.x - p.x) * (p.x - q.x) + (a.z - p.z) * (p.z - q.z) < 0) best--;
  }
  return NAV_WAY.slice(0, best + 1);
}

// The way from the clearing's way in to a seat (model m, without the seat itself): the path, the row's way in, and
// along the row in front of the seats before it. Back out: the same, the other way.
export function wayToSeat(seat) {
  const row = seatRow(seat), k = seatInRow(seat);
  const way = [ENTRY, ...pathToRow(row), ROW_ACCESS[row]];
  for (let i = 0; i <= k; i++) way.push(seatFront(row * SEATS_PER_ROW + i));
  return way;
}

// The order the seats are given in: the front row first, each row from its far end (no one walks in front of those
// already seated), and they get up in the other order (the nearest to the way out first).
export const SEAT_ORDER = SEATS.map((_, i) => i).sort((a, b) => seatRow(a) - seatRow(b) || seatInRow(b) - seatInRow(a));

// A visitor's way, in world tiles: { x, y, h (m above the ground) }. In: from the foot on the park's path to its
// seat; out: from its seat to the foot. Each walks a little aside of the others on the path (`side`).
export function veilleeRoute(b, seat, out, rng = Math.random) {
  const lay = veilleeOf(b);
  const side = (rng() * 2 - 1) * 0.12;
  const pt = (p, aside = true) => ({ ...lay.point(p.x + (aside ? side : 0), p.z + (aside ? side : 0)), h: (p.y ?? 0) * VEIL_SCALE });
  const way = wayToSeat(seat);
  // (the path's points a little aside, the row's not: they pass between the benches)
  const n = way.length - (seatInRow(seat) + 1);
  const pts = way.map((p, i) => pt(p, i < n));
  const s = SEATS[seat];
  const sit = { ...lay.point(s.x, s.z), h: s.y * VEIL_SCALE };
  const foot = { x: lay.foot.tx, y: lay.foot.ty, h: 0 };
  return out ? [...pts.reverse(), foot] : [...pts, sit];
}

// Which way one looks, seated (map radians, atan2(dx, dy)): toward the middle of its row's curve.
export function seatFacing(b, seat) {
  const lay = veilleeOf(b);
  const a = lay.point(SEATS[seat].x, SEATS[seat].z), c = lay.point(ROW_FOCUS.x, ROW_FOCUS.z);
  return Math.atan2(c.x - a.x, c.y - a.y);
}

// ------------------------------------------------------------------ the story

export const STORY_SEC = STORY.reduce((s, c) => s + TELLER_CLIPS[c], 0);
const POINT_START = STORY.slice(0, STORY.indexOf('MontrerLeSpectre')).reduce((s, c) => s + TELLER_CLIPS[c], 0);
export const SPECTRE_FROM = POINT_START + SPECTRE_AT; // s into the story

// Her turn toward the arch while pointing (radians, about the vertical, in the model's frame, +z being 0 and the
// way three.js turns): her arm (POINT_DIR) then points from her place at where the spectre shows itself.
const ang = (x, z) => Math.atan2(x, z);
export const POINT_YAW = (() => {
  const a = ang(SPECTRE.appear.x - TELLER.x, SPECTRE.appear.z - TELLER.z) - ang(POINT_DIR.x, POINT_DIR.z);
  return Math.atan2(Math.sin(a), Math.cos(a));
})();

// Where the spectre is (model m, the middle of its body) and how much it shows (0 .. 1), `u` (0 .. 1) through its
// apparition: under the arch, forward to its high point, back by the pillar where it fades.
export function spectreAt(u) {
  const lerp = (a, c, k) => ({ x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k, z: a.z + (c.z - a.z) * k });
  const ease = (k) => k * k * (3 - 2 * k);
  const p = u < SPECTRE_PEAK_AT
    ? lerp(SPECTRE.appear, SPECTRE.peak, ease(u / SPECTRE_PEAK_AT))
    : lerp(SPECTRE.peak, SPECTRE.vanish, ease((u - SPECTRE_PEAK_AT) / (1 - SPECTRE_PEAK_AT)));
  const alpha = Math.min(1, u / 0.15, (1 - u) / 0.3);
  return { ...p, alpha: Math.max(0, alpha), u };
}

// The storyteller `t` seconds into the story: { clip, clipT (s into it), turn (0 facing the benches .. 1 turned to
// point), spectre (null, or as spectreAt) }.
export function storyAt(t) {
  let start = 0;
  let clip = STORY[STORY.length - 1], clipT = TELLER_CLIPS[clip];
  for (const c of STORY) {
    if (t < start + TELLER_CLIPS[c]) { clip = c; clipT = t - start; break; }
    start += TELLER_CLIPS[c];
  }
  let turn = 0;
  if (clip === 'MontrerLeSpectre') {
    const end = TELLER_CLIPS.MontrerLeSpectre;
    turn = clipT < POINT_FROM ? clipT / POINT_FROM : clipT <= POINT_TO ? 1 : Math.max(0, 1 - (clipT - POINT_TO) / (end - POINT_TO));
  }
  const su = (t - SPECTRE_FROM) / SPECTRE_SEC;
  return { clip, clipT, turn, spectre: su >= 0 && su <= 1 ? spectreAt(su) : null };
}

// What the 3D view shows of a clearing: { lit (its lanterns: 0 .. 1), teller (whether she is on the stage), clip,
// clipT, loop (an idle clip, looping), turn, spectre }.
export function veilleeView(b, time) {
  const clock = dayClock(time);
  const s = b.show ?? newShow();
  const on = s.phase !== 'closed';
  if (s.phase === 'story') return { lit: Math.max(clock.dark, 0.6), teller: true, loop: false, ...storyAt(s.t) };
  return { lit: on ? Math.max(clock.dark, 0.6) : clock.dark, teller: on || clock.evening, clip: 'IdleBook', clipT: s.t, loop: true, turn: 0, spectre: null };
}

// ------------------------------------------------------------------ the show

// The visitors at it now (walking in, seated, walking out).
export const atVeillee = (visitors, b) => visitors.filter((v) => v.state === 'veillee' && v.target?.id === b.id);

export const freeSeats = (b) => (b.show?.seats ?? []).filter((id) => id === null).length;

// Whether visitors may come and sit now (it gathers, there is a seat for them, and not too late).
export const takesVisitors = (b) => b.show?.phase === 'gathering' && b.show.t < BALANCE.veilleeGatherSec && freeSeats(b) > 0;

// Gives a seat to a visitor: the first free in SEAT_ORDER (one seat each, never two on one). Its index, or -1.
export function reserveSeat(b, id) {
  const seats = b.show.seats;
  const had = seats.indexOf(id);
  if (had >= 0) return had;
  const seat = SEAT_ORDER.find((i) => seats[i] === null);
  if (seat === undefined) return -1;
  seats[seat] = id;
  return seat;
}

export function releaseSeat(b, id) {
  if (!b?.show) return;
  b.show.seats = b.show.seats.map((x) => (x === id ? null : x));
}

// Arrived at the foot of its way in: a seat of its own, and in (state 'veillee'); none left, or too late: not.
export function joinVeillee(v, ctx, b) {
  if (!b || !takesVisitors(b)) return false;
  const seat = reserveSeat(b, v.id);
  if (seat < 0) return false;
  v.state = 'veillee';
  v.veilleeSeen = true;
  v.veilleeFrom = { ...v.tile };
  v.veil = { phase: 'in', seat, h: 0, from: null, wait: 0, face: null };
  v.route = veilleeRoute(b, seat, false, ctx.rng);
  return true;
}

// Back on the park's path: at the foot of its way in (or where it came from, its clearing taken down).
function backOnPath(v, tile) {
  Object.assign(v, { state: 'walking', target: null, path: null, route: null, veil: null, veilleeFrom: undefined, tile: { tx: tile.tx, ty: tile.ty } });
  v.pos = { x: tile.tx, y: tile.ty };
}

// Walks v along v.route (its height from point to point), `dt` seconds. True once at its end.
function walkRoute(v, dt) {
  const g = v.veil;
  let budget = dt;
  while (budget > 0) {
    const p = v.route?.[0];
    if (!p) return true;
    const from = g.from ?? { x: v.pos.x, y: v.pos.y, h: g.h };
    const seg = Math.hypot(p.x - from.x, p.y - from.y);
    const d = Math.hypot(p.x - v.pos.x, p.y - v.pos.y);
    const step = budget * WALK_TILES_PER_SEC;
    if (d > step) {
      v.pos.x += ((p.x - v.pos.x) / d) * step;
      v.pos.y += ((p.y - v.pos.y) / d) * step;
      const u = seg > 1e-6 ? 1 - (d - step) / seg : 1;
      g.h = from.h + (p.h - from.h) * u;
      return false;
    }
    v.pos = { x: p.x, y: p.y };
    g.h = p.h;
    g.from = { x: p.x, y: p.y, h: p.h };
    budget -= d / WALK_TILES_PER_SEC;
    v.route.shift();
  }
  return !v.route?.length;
}

// How long a seated visitor waits before getting up, once the story is over: the nearest to the way out first.
export const standDelay = (seat) => seatRow(seat) * 0.4 + seatInRow(seat) * 0.5;

// One step of a visitor at the show.
export function updateVeilleeVisitor(v, ctx, dt) {
  const b = ctx.builder.buildings.get(v.target?.id);
  if (!b || b.type !== 'veillee' || !v.veil) {
    // its clearing taken down meanwhile: back on the path it came from
    backOnPath(v, v.veilleeFrom ?? v.tile);
    return;
  }
  const g = v.veil;
  if (g.phase === 'in') {
    if (!walkRoute(v, dt)) return;
    g.phase = 'seated';
    g.face = seatFacing(b, g.seat);
    g.from = null;
    return;
  }
  if (g.phase === 'seated') {
    const phase = b.show?.phase;
    if (phase === 'gathering' || phase === 'story') return;
    // the story is over (or no more show): it gets up when its turn comes, and its seat is free again
    if (!g.waiting) Object.assign(g, { wait: standDelay(g.seat), waiting: true });
    g.wait -= dt;
    if (g.wait > 0) return;
    releaseSeat(b, v.id);
    Object.assign(g, { phase: 'out', face: null, from: null, waiting: false });
    v.route = veilleeRoute(b, g.seat, true, ctx.rng);
    return;
  }
  // walking out
  if (!walkRoute(v, dt)) return;
  backOnPath(v, veilleeOf(b).foot);
}

// The shows of every clearing, `dt` seconds (before the visitors: they answer what it does).
export function updateVeillees(ctx, dt, events = []) {
  const clock = dayClock(ctx.dayTime ?? ctx.time ?? 0); // (held in test mode: src/sim/testcontrols.js)
  for (const b of ctx.builder.buildings.values()) {
    if (b.type !== 'veillee') continue;
    const s = (b.show ??= newShow());
    s.t += dt;
    const here = atVeillee(ctx.visitors ?? [], b);
    // (a seat whose visitor is not there any more: free)
    const ids = new Set(here.map((v) => v.id));
    s.seats = s.seats.map((id) => (id !== null && ids.has(id) ? id : null));
    const canStart = clock.evening && clock.eveningLeft >= BALANCE.veilleeMinEveningSec;
    if (s.phase === 'closed' || s.phase === 'pause') {
      const wait = s.phase === 'pause' ? BALANCE.veilleePauseSec : 0;
      if (canStart && s.t >= wait) {
        Object.assign(s, { phase: 'gathering', t: 0 });
        events.push({ type: 'veilleeGathering', id: b.id });
      } else if (!clock.evening && s.phase === 'pause') Object.assign(s, { phase: 'closed', t: 0 });
      continue;
    }
    if (s.phase === 'gathering') {
      const seated = here.filter((v) => v.veil?.phase === 'seated').length;
      const coming = here.filter((v) => v.veil?.phase === 'in').length;
      const full = freeSeats(b) === 0;
      const over = s.t >= BALANCE.veilleeGatherSec;
      // starts once its time to gather is over (or every seat is taken) and those coming are seated, or waited for
      if ((over || full) && seated > 0 && (coming === 0 || s.t >= BALANCE.veilleeGatherSec + BALANCE.veilleeLateSec)) {
        Object.assign(s, { phase: 'story', t: 0 });
        events.push({ type: 'veilleeStart', id: b.id, n: seated });
      } else if (over && seated === 0 && coming === 0) {
        // nobody came: she waits on, while the evening lasts
        if (canStart) s.t = 0;
        else Object.assign(s, { phase: 'closed', t: 0 });
      }
      continue;
    }
    if (s.phase === 'story') {
      if (s.t < STORY_SEC) continue;
      let n = 0;
      for (const v of here) {
        if (v.veil?.phase !== 'seated') continue;
        v.satisfaction = Math.min(1, v.satisfaction + BALANCE.veilleeSatisfaction);
        n++;
      }
      Object.assign(s, { phase: 'leaving', t: 0, lastAudience: n, shows: s.shows + 1 });
      events.push({ type: 'veilleeEnd', id: b.id, n });
      continue;
    }
    // leaving: once all are gone, another show while the evening lasts
    if (!here.length) Object.assign(s, { phase: canStart ? 'pause' : 'closed', t: 0 });
  }
}
