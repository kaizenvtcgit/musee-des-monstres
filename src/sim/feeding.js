// The kraken feeding platform: a 4 x 2 building on the edge of a water basin, its pontoon over the water, its
// public stairs on a path. Every few minutes a feeding show draws the visitors around it.
//
// Its own frame (src/sim/facing.js): it faces +y (the basin) at rot 0; the anchor (tx, ty), the tile clicked, is
// the local tile (0, 0). Tiles: dx -2..1, dy -1..0 (front row dy = 0 against the water, back row dy = -1 with the
// stairs). The door (public stairs) is (-1, -1), its foot on the path (-1, -2). The basin: the 4 tiles (dx, 1),
// one water enclosure; under the pontoon (1, 1) and (1, 2), in it, free of bridges, shelters and decorations.
// Its 8 tiles are either grass beside the basin, or (a path right against the fence) the basin's first two rows:
// then `inWater`, the tiles stay the basin's and the platform stands over them.
import { BALANCE } from '../config/balance.js';
import { HABITAT_FAMILY } from '../config/species.js';
import { containsTile } from './enclosure.js';
import { turnOffset, turns } from './facing.js';
import { feed } from './monsters.js';

// Where the basket's chain hangs (local tiles, fractional).
export const BASKET_LOCAL = { dx: 0.99, dy: 2.08 };

const DOOR = { dx: -1, dy: -1 };
const FOOT = { dx: -1, dy: -2 };
const DXS = [-2, -1, 0, 1];

// The platform anchored on (tx, ty), turned by rot quarter turns, in world tiles.
export function platformLayout(tx, ty, rot) {
  const q = turns(rot ?? 0);
  const at = (dx, dy) => {
    const o = turnOffset(dx, dy, q);
    return { tx: tx + o.dx, ty: ty + o.dy };
  };
  const front = DXS.map((dx) => at(dx, 0));
  const back = DXS.map((dx) => at(dx, -1));
  const tiles = [...back, ...front];
  const b = turnOffset(BASKET_LOCAL.dx, BASKET_LOCAL.dy, q);
  const xs = tiles.map((t) => t.tx), ys = tiles.map((t) => t.ty);
  return {
    tiles,
    front,
    back,
    door: at(DOOR.dx, DOOR.dy),
    foot: at(FOOT.dx, FOOT.dy),
    doorDir: turnOffset(FOOT.dx - DOOR.dx, FOOT.dy - DOOR.dy, q),
    water: DXS.map((dx) => at(dx, 1)),
    // its staff side, past the middle railing (the service stairs, the pontoon and the winch): its last column
    staff: [at(1, -1), at(1, 0)],
    // where visitors watch from: the front row on their side
    watch: DXS.slice(0, 3).map((dx) => at(dx, 0)),
    pontoon: [at(1, 1), at(1, 2)],
    basket: { x: tx + b.dx, y: ty + b.dy },
    rect: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
  };
}

// The anchor of a placed platform (its rect and rot are kept, the anchor is found back from them).
export function platformAnchor(b) {
  const r = platformLayout(0, 0, b.rot).rect;
  return { tx: b.x0 - r.x0, ty: b.y0 - r.y0 };
}

// The layout of a placed platform.
export function layoutOf(b) {
  const a = platformAnchor(b);
  return platformLayout(a.tx, a.ty, b.rot);
}

// The enclosure at a tile (the one the tile is in), or null.
function enclosureOn(builder, tx, ty) {
  const t = builder.grid.getTile(tx, ty);
  const e = t?.occupant && builder.enclosures.get(t.occupant);
  return e && containsTile(e, tx, ty) ? e : null;
}

// The enclosure in front of the platform: the one under its local tile (0, 1), found again each time (the
// basin may have been merged into another, or demolished, or is no longer a water one: null).
export function platformEnclosure(builder, b) {
  const a = platformAnchor(b);
  const o = turnOffset(0, 1, b.rot);
  const e = enclosureOn(builder, a.tx + o.dx, a.ty + o.dy);
  return e && HABITAT_FAMILY[e.habitat] === 'water' ? e : null;
}

// Whether the basin tile is under the pontoon of a placed platform, or under a platform standing in the basin
// (kept clear of shelters, decorations and bridges).
export function underPontoon(builder, tx, ty) {
  for (const b of builder.buildings?.values() ?? []) {
    if (b.type !== 'feedingPlatform') continue;
    const l = layoutOf(b);
    const at = (t) => t.tx === tx && t.ty === ty;
    if (l.pontoon.some(at) || (b.inWater && l.tiles.some(at))) return true;
  }
  return false;
}

// Whether the tile is the foot of the stairs of a placed platform (no bridge stairs or tunnel ramp there).
export function platformFootAt(builder, tx, ty) {
  for (const b of builder.buildings?.values() ?? []) {
    if (b.type !== 'feedingPlatform') continue;
    const f = layoutOf(b).foot;
    if (f.tx === tx && f.ty === ty) return true;
  }
  return false;
}

// Can a platform go there? { ok, layout, enclosureId } or { ok: false, reason, bad: the tiles at fault }.
export function checkPlatform(builder, tx, ty, rot) {
  const { grid } = builder;
  const layout = platformLayout(tx, ty, rot);
  const no = (reason, bad) => ({ ok: false, reason, bad });
  let bad = layout.tiles.filter((t) => !grid.inBounds(t.tx, t.ty));
  if (bad.length) return no('outOfBounds', bad);
  // the basin: its local tile (0, 1) (the third of `water`) tells which one
  const w = layout.water[2];
  const e = enclosureOn(builder, w.tx, w.ty);
  const basin = e && HABITAT_FAMILY[e.habitat] === 'water' ? e : null;
  // two ways: on the grass beside the basin, or (a path right against its fence) in the basin, on its first two
  // rows of water, the platform standing over them
  const inWater = !!basin && layout.tiles.every((t) => containsTile(basin, t.tx, t.ty));
  bad = inWater
    ? layout.tiles.filter((t) => grid.getTile(t.tx, t.ty).bridge || grid.getTile(t.tx, t.ty).tunnel || grid.getTile(t.tx, t.ty).platform || builder.shelterAt(t.tx, t.ty) || builder.decorAt(t.tx, t.ty) || builder.isBlocked(t.tx, t.ty))
    : layout.tiles.filter((t) => !grid.isFree(t.tx, t.ty) || builder.isBlocked(t.tx, t.ty));
  if (bad.length) return no('occupied', bad);
  bad = layout.water.filter((t) => !basin || !containsTile(basin, t.tx, t.ty));
  if (bad.length) return no('platformNoBasin', bad);
  const other = [...builder.buildings.values()].find((b) => b.type === 'feedingPlatform' && platformEnclosure(builder, b)?.id === basin.id);
  if (other) return no('platformTaken', layoutOf(other).tiles);
  bad = layout.pontoon.filter((t) => !containsTile(basin, t.tx, t.ty) || grid.isBridge(t.tx, t.ty) || grid.isTunnel(t.tx, t.ty) || builder.shelterAt(t.tx, t.ty) || builder.decorAt(t.tx, t.ty));
  if (bad.length) return no('platformShallow', bad);
  const f = layout.foot;
  // (a plain path: not the stairs of a bridge or the ramp of a tunnel, where one walks only along them)
  const ft = grid.getTile(f.tx, f.ty);
  if (!grid.isPath(f.tx, f.ty) || ft.occupant !== null || ft.stair || ft.ramp || ft.axis) return no('platformNoPath', [f]);
  return { ok: true, layout, enclosureId: basin.id, inWater };
}

// The way to place a platform clicked on (tx, ty): the first rot that fits, otherwise the first that only lacks
// a path at the foot of its stairs (shown in red), otherwise null.
export function autoPlatformRot(builder, tx, ty) {
  let noPath = null;
  for (let rot = 0; rot < 4; rot++) {
    const c = checkPlatform(builder, tx, ty, rot);
    if (c.ok) return rot;
    if (c.reason === 'platformNoPath' && noPath === null) noPath = rot;
  }
  return noPath;
}

// Marks the platform on the grid (its 8 tiles, and the way out at its door), or clears it (id null).
export function markPlatform(grid, b, id = b.id) {
  const l = layoutOf(b);
  for (const t of l.tiles) grid.setPlatform(t.tx, t.ty, id, l.staff.some((s) => s.tx === t.tx && s.ty === t.ty));
  grid.setDoor(l.door.tx, l.door.ty, id ? l.doorDir : null);
}

// How high someone stands at (x, y) (tiles, centres on the integers) as far as feeding platforms go, in metres:
// 0 off them; on the door, up its steps (from the edge toward the foot, over feedingStairDepth tiles); its deck
// elsewhere.
export function platformHeightAt(builder, x, y) {
  const tx = Math.round(x), ty = Math.round(y);
  const t = builder.grid.getTile(tx, ty);
  if (!t?.platform) return 0;
  if (!t.door) return BALANCE.feedingDeckHeight;
  // how far from the centre of the door tile, away from the foot (-0.5 at its edge toward the foot)
  const u = -((x - tx) * t.door.dx + (y - ty) * t.door.dy);
  return BALANCE.feedingDeckHeight * Math.min(1, Math.max(0, (u + 0.5) / BALANCE.feedingStairDepth));
}

// ---- the show ----------------------------------------------------------------------------------------------
// Every feedingShowEverySec: announced feedingShowWarnSec before (the visitors around are called), then
// feedingShowSec long; the krakens catch the basket feedingShowFeedAt seconds in (feedCost each).
// b.nextShowIn counts down to the start, b.showT is the time into the show (null when there is none),
// b.warned is set once the show of this cycle is announced.

// The krakens that take part: in the basin in front of it, on show (not hidden in their shelter, not escaped).
export function showKrakens(ctx, b) {
  const e = platformEnclosure(ctx.builder, b);
  if (!e) return [];
  return e.monsterIds.map((id) => ctx.monsters.get(id))
    .filter((m) => m && m.speciesId === 'kraken' && m.state === 'enclosed' && m.shelter !== 'inside');
}

// Why the next show would not happen, judged now (for the card, while waiting): 'noKraken', 'noMoney' or null.
export function showIssue(ctx, b) {
  if (!showKrakens(ctx, b).length) return 'noKraken';
  if (!ctx.wallet.canAfford(BALANCE.feedCost)) return 'noMoney';
  return null;
}

// Is a show of this platform announced or under way?
export function showCalled(b) {
  return !!b && b.type === 'feedingPlatform' && (b.showT !== null || !!b.warned);
}

// Seconds until the end of the show announced or under way.
export function showLeft(b) {
  return b.showT !== null ? BALANCE.feedingShowSec - b.showT : b.nextShowIn + BALANCE.feedingShowSec;
}

// For the interface and the rendering: { phase: 'wait' | 'soon' | 'show', t: seconds into the phase, left:
// seconds until the show starts ('wait', 'soon') or ends ('show') }.
export function showState(b) {
  if (b.showT !== null) return { phase: 'show', t: b.showT, left: Math.max(0, BALANCE.feedingShowSec - b.showT) };
  if (b.warned) return { phase: 'soon', t: Math.max(0, BALANCE.feedingShowWarnSec - b.nextShowIn), left: Math.max(0, b.nextShowIn) };
  return { phase: 'wait', t: Math.max(0, BALANCE.feedingShowEverySec - b.nextShowIn), left: Math.max(0, b.nextShowIn) };
}

// A visitor no longer at a show: it walks on, choosing again.
export function leaveShow(v) {
  if (v.target?.kind === 'show') {
    if (v.state === 'watching') v.state = 'walking';
    v.target = null;
    v.path = null;
    v.timer = 0;
  }
  v.showCall = null;
}

// Where the visitors of a show stand (local tiles, fractional): along the railing over the basin, on the three
// tiles of the front row on their side (dx -2.5 .. 0.5 between the end railing, its lantern, and the middle one), a step apart,
// in three rows, each one a half step aside from the one before so that those behind see between those in front.
export const SPOT_STEP = 0.24; // 0.6 m
const SPOT_ROWS = [0.28, 0.0, -0.28]; // dy: against the railing (the front edge, about +0.43), then behind
export const WATCH_SPOTS = SPOT_ROWS.flatMap((dy, row) => {
  const out = [];
  for (let x = -2.3 + (row % 2) * (SPOT_STEP / 2); x <= 0.38; x += SPOT_STEP) out.push({ dx: x, dy, row });
  return out;
});

// The spots of platform `b` in world tiles, in order of preference (front row first): { x, y, tile, row }.
export function watchSpots(b) {
  const a = platformAnchor(b);
  return WATCH_SPOTS.map(({ dx, dy, row }) => {
    const o = turnOffset(dx, dy, b.rot ?? 0);
    const t = turnOffset(Math.round(dx), 0, b.rot ?? 0);
    return { x: a.tx + o.dx, y: a.ty + o.dy, tile: { tx: a.tx + t.dx, ty: a.ty + t.dy }, row };
  });
}

// The visitor called to a show heads to it: to a free spot along the railing (the nearest row to it with room,
// anywhere along it), on its tile of the front row.
export function goToShow(v, ctx, b) {
  const spots = watchSpots(b);
  const taken = new Set();
  for (const o of ctx.visitors ?? []) {
    if (o !== v && o.target?.kind === 'show' && o.target.id === b.id && o.target.spot) taken.add(o.target.spot.i);
  }
  let free = spots.map((s, i) => ({ ...s, i })).filter((s) => !taken.has(s.i));
  if (free.length) {
    const row = Math.min(...free.map((s) => s.row));
    free = free.filter((s) => s.row === row);
  } else free = spots.map((s, i) => ({ ...s, i })); // (a crowd: some share)
  const s = free[Math.floor(ctx.rng() * free.length)];
  v.target = { kind: 'show', id: b.id, tile: s.tile, spot: { x: s.x, y: s.y, i: s.i } };
  v.path = null;
}

// Visitors near it are drawn to the show announced.
function callVisitors(ctx, b) {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  for (const v of ctx.visitors ?? []) {
    if (v.showCall || !['walking', 'watching', 'shopping'].includes(v.state)) continue;
    if (Math.hypot(v.pos.x - cx, v.pos.y - cy) >= BALANCE.feedingShowRadius) continue;
    if (ctx.rng() >= BALANCE.feedingShowAttract) continue;
    v.showCall = b.id;
    if (v.state === 'walking') goToShow(v, ctx, b); // (the others come once done)
  }
}

// The show is over (or called off): its visitors go.
function release(ctx, b) {
  for (const v of ctx.visitors ?? []) if (v.showCall === b.id || (v.target?.kind === 'show' && v.target.id === b.id)) leaveShow(v);
}

// Back to waiting for the next show.
function nextCycle(b) {
  b.showT = null;
  b.warned = false;
  b.nextShowIn = BALANCE.feedingShowEverySec;
}

function cancel(ctx, b, status, events) {
  b.status = status;
  events.push({ type: 'feedingCancelled', id: b.id, reason: status });
  release(ctx, b);
  nextCycle(b);
}

// Runs the shows of every platform for dt seconds; their events go into `events`.
export function updateFeedingShows(ctx, dt, events) {
  for (const b of ctx.builder.buildings.values()) {
    if (b.type !== 'feedingPlatform') continue;
    if (b.showT === null) {
      b.nextShowIn -= dt;
      if (!b.warned && b.nextShowIn <= BALANCE.feedingShowWarnSec) {
        if (!showKrakens(ctx, b).length) {
          b.status = 'noKraken';
          nextCycle(b);
          continue;
        }
        b.warned = true;
        b.status = 'ok';
        events.push({ type: 'feedingSoon', id: b.id });
        callVisitors(ctx, b);
      }
      if (b.nextShowIn <= 0) {
        // (its basin may have been demolished, or emptied, since it was announced)
        if (!showKrakens(ctx, b).length) cancel(ctx, b, 'noKraken', events);
        else if (!ctx.wallet.canAfford(BALANCE.feedCost)) cancel(ctx, b, 'noMoney', events);
        else {
          b.showT = 0;
          events.push({ type: 'feedingStart', id: b.id });
        }
      }
      continue;
    }
    const before = b.showT;
    b.showT += dt;
    if (before < BALANCE.feedingShowFeedAt && b.showT >= BALANCE.feedingShowFeedAt) {
      let n = 0;
      for (const m of showKrakens(ctx, b)) {
        if (!ctx.wallet.spend(BALANCE.feedCost)) break;
        feed(m);
        n++;
      }
      events.push({ type: 'feedingFed', id: b.id, n });
      // (the money gone since the start: nobody fed, it says so)
      if (n === 0 && showKrakens(ctx, b).length) {
        b.status = 'noMoney';
        events.push({ type: 'feedingCancelled', id: b.id, reason: 'noMoney' });
      }
    }
    if (b.showT >= BALANCE.feedingShowSec) {
      let n = 0;
      for (const v of ctx.visitors ?? []) {
        if (v.state !== 'watching' || v.target?.kind !== 'show' || v.target.id !== b.id) continue;
        v.satisfaction = Math.min(1, v.satisfaction + BALANCE.feedingShowSatisfaction);
        n++;
      }
      release(ctx, b);
      b.lastSpectators = n;
      nextCycle(b);
      events.push({ type: 'feedingEnd', id: b.id, n });
    }
  }
}
