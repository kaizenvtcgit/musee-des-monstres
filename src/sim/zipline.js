// The Dragon's zipline: a stone tower with outside stairs, a cable, a landing platform (models/zipline/, drawn by
// src/render3d/zipline3d.js). Placed in two clicks: the tower's tile, then the platform's tile.
//
// Everything is measured in metres from the two anchors of the cable (the iron gantry on top of the tower, the post
// of the platform), over the ground under each structure (groundAltitude: the map is flat, at its reference
// altitude, unless a terrain is given to the builder). The drop aimed at between the anchors is their horizontal
// distance x the target slope (BALANCE.ziplineTargetSlope): farther, or a platform standing higher, wants a taller
// tower. The tower grows by whole sections of the model (one flight of stairs each way and their landings, 3.61 m),
// so its height is the nearest one that keeps the slope within its bounds.
//
// The cable sags a little (a parabola under the straight line, BALANCE.ziplineSag x its length). That one curve
// (cablePoint) is drawn, checked (the room under the visitor's feet all along, every BALANCE.ziplineCheckStep m) and
// ridden (rideProfile: the trolley rolls down it under gravity, rolling resistance and air drag, and must reach the
// platform without stopping).
import { BALANCE } from '../config/balance.js';

export const ZIP_T = 2.5; // metres per tile (T in src/render3d/park-scene.js)
const G = 9.81;
const ROLLING = 0.015; // rolling resistance of the steel wheels on the cable
const DRAG = 0.006; // air drag of a visitor in a harness, per metre (a = DRAG x v²: ~16 m/s at most on a 20 % slope)
const PUSH = 1.0; // m/s: the attendant's push at the start
const BRAKE = 2.5; // m/s²: the spring brake before the platform (drawn only: rideProfile `times`)
const LANDING_SPEED = 0.5; // m/s: reaching the platform

// The model (models/zipline/tyrolienne_du_dragon_textures_realistes.glb), measured in Blender units = metres.
// u: along the cable (toward the platform), w: across (the tower's stairs on +w), h: up from its ground.
export const ZIPLINE_MODEL = {
  towerAnchor: { u: 2.0, h: 8.95 }, // Ancrage_Depart, in the frame of Tour_Depart
  platformAnchor: { u: -1.9, h: 3.48 }, // Ancrage_Arrivee, in the frame of Plateforme_Arrivee
  sectionFrom: 1.8, // the repeated section of the tower: from just above its first landing (1.73 m)...
  sectionHeight: 3.61, // ...to just above its third (5.34 m): two flights, one each way, and their landings
  towerDeck: 7.15, // the floor of the top of the tower, as modelled
  platformDeck: 1.77, // the floor of the platform
  platformTop: 3.57, // its iron post
  towerFoot: { u0: -2.25, u1: 2.25, w0: -2.17, w1: 4.87 },
  platformFoot: { u0: -3.7, u1: 5.96, w0: -1.71, w1: 1.71 }, // (from the far end of its reception deck)
  // the reception deck, added in front of the platform under the end of the cable (src/render3d/zipline3d.js): a short
  // floor at the platform's height, without posts, where the visitor lets go of the trolley
  catchDeck: { u0: -3.65, u1: -1.95, w: 0.8, h: 1.77 },
  rideStopBack: 0.85, // m: the trolley stops this far before the platform's anchor, the visitor over that deck
};

// Height of the tower's anchor over its ground with `k` sections added (k < 0: taken off).
export const towerAnchorHeight = (k) => ZIPLINE_MODEL.towerAnchor.h + k * ZIPLINE_MODEL.sectionHeight;
export const towerDeckHeight = (k) => ZIPLINE_MODEL.towerDeck + k * ZIPLINE_MODEL.sectionHeight;

// Altitude of the ground at (x, y) (tiles, not rounded): the builder's terrain if it has one, else the
// reference altitude of the flat map (0).
export function groundAltitude(builder, x, y) {
  return builder?.terrainAt ? builder.terrainAt(x, y) : 0;
}

// How tall the monsters are (m), with the size they may be drawn at (+10 %; src/render3d/park-scene.js MONSTERS).
const MONSTER_TOP = { dragonnet: 2.45, golem: 3.75, kraken: 1.2, spectre: 3.15, yeti: 3.3 };
const RAILING_TOP = 2.45; // the railings round the enclosures
const BUILDING_TOP = {
  expeditionBase: 3.4, hatchery: 2.6, snack: 3.0, souvenir: 4.0, atm: 2.0, lectern: 1.6, feedingPlatform: 3.6,
};
const GARDEN_TOP = { streetLamp: 4.6 }; // the other garden decorations are low (~1.5 m)
const BRIDGE_TOP = BALANCE.bridgeDeckHeight + 1.15; // its deck and railings

// How high what stands on a tile reaches above its ground (m): what the visitor's feet must pass over.
// `skip`: the id of a zipline whose own structures are not obstacles (its tower and platform).
export function obstacleTop(builder, tx, ty, skip = null) {
  const t = builder.grid.getTile(tx, ty);
  if (!t) return 0;
  let top = 0;
  if (t.bridge) top = Math.max(top, BRIDGE_TOP);
  if (t.stair) top = Math.max(top, BRIDGE_TOP / 2);
  if (t.platform) top = Math.max(top, BUILDING_TOP.feedingPlatform);
  const id = t.occupant;
  if (!id || id === skip) return top;
  const e = builder.enclosures.get(id);
  if (e) return Math.max(top, RAILING_TOP, MONSTER_TOP[e.speciesId] ?? 0);
  const b = builder.buildings.get(id);
  if (b) return Math.max(top, b.type === 'decoration' ? GARDEN_TOP[b.look] ?? 1.5 : BUILDING_TOP[b.type] ?? 3);
  const z = builder.ziplines?.get(id);
  if (z) return Math.max(top, z.towerTiles.some((c) => c.tx === tx && c.ty === ty) ? towerAnchorHeight(z.sections) + 0.15 : ZIPLINE_MODEL.platformTop);
  return Math.max(top, 3);
}

// ---------------------------------------------------------------- geometry

// The frame of a zipline from tile `start` (the tower) to tile `end` (the platform): unit direction d (tiles, toward
// the platform) and its normal n (the tower's stairs side, +w; three.js: the model turned by atan2(-d.y, d.x)).
function frame(start, end) {
  const dx = end.tx - start.tx, dy = end.ty - start.ty;
  const len = Math.hypot(dx, dy) || 1;
  const d = { x: dx / len, y: dy / len };
  return { d, n: { x: -d.y, y: d.x }, len };
}

// The tiles under a footprint (u, w in metres around the tile `at`), seen from the frame: those whose square,
// 0.3 m smaller each side (a little overhang allowed), the footprint's rectangle overlaps.
function footprintTiles(at, f, foot) {
  const corners = [[foot.u0, foot.w0], [foot.u1, foot.w0], [foot.u1, foot.w1], [foot.u0, foot.w1]]
    .map(([u, w]) => ({ x: at.tx * ZIP_T + u * f.d.x + w * f.n.x, y: at.ty * ZIP_T + u * f.d.y + w * f.n.y }));
  const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
  const half = ZIP_T / 2 - 0.3;
  const out = [];
  for (let ty = Math.round(Math.min(...ys) / ZIP_T) - 1; ty <= Math.round(Math.max(...ys) / ZIP_T) + 1; ty++) {
    for (let tx = Math.round(Math.min(...xs) / ZIP_T) - 1; tx <= Math.round(Math.max(...xs) / ZIP_T) + 1; tx++) {
      const sq = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: tx * ZIP_T + a * half, y: ty * ZIP_T + b * half }));
      // separated along one of the four axes (x, y, d, n): no overlap
      const apart = [{ x: 1, y: 0 }, { x: 0, y: 1 }, f.d, f.n].some((ax) => {
        const p = (pts) => pts.map((c) => c.x * ax.x + c.y * ax.y);
        const a = p(corners), b = p(sq);
        return Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a);
      });
      if (!apart) out.push({ tx, ty });
    }
  }
  return out;
}

// Where everything of a zipline is, from its two tiles, its tower's sections and the ground under each structure:
// { d, n, towerTiles, platformTiles, A, B (the anchors: x, y in tiles, h: altitude in m), dist (m, horizontally
// between them), drop, slope, sag, length }. Used to place it, to draw it and to ride it: one shape for all three.
export function ziplineGeometry(start, end, sections, groundStart, groundEnd, sagRatio = BALANCE.ziplineSag) {
  const f = frame(start, end);
  const M = ZIPLINE_MODEL;
  const A = { x: start.tx + (M.towerAnchor.u * f.d.x) / ZIP_T, y: start.ty + (M.towerAnchor.u * f.d.y) / ZIP_T, h: groundStart + towerAnchorHeight(sections) };
  const B = { x: end.tx + (M.platformAnchor.u * f.d.x) / ZIP_T, y: end.ty + (M.platformAnchor.u * f.d.y) / ZIP_T, h: groundEnd + M.platformAnchor.h };
  const dist = Math.hypot(B.x - A.x, B.y - A.y) * ZIP_T;
  const drop = A.h - B.h;
  const length = Math.hypot(dist, drop);
  return {
    start: { tx: start.tx, ty: start.ty }, end: { tx: end.tx, ty: end.ty },
    d: f.d, n: f.n, A, B, dist, drop, length,
    slope: dist > 0 ? drop / dist : 0,
    sag: sagRatio * length,
    sections,
    groundStart,
    groundEnd,
    towerTiles: footprintTiles(start, f, M.towerFoot),
    platformTiles: footprintTiles(end, f, M.platformFoot),
  };
}

// A point of the cable, t from 0 (the tower's anchor) to 1 (the platform's): { x, y } in tiles, h altitude in m.
export function cablePoint(g, t) {
  return {
    x: g.A.x + t * (g.B.x - g.A.x),
    y: g.A.y + t * (g.B.y - g.A.y),
    h: g.A.h + t * (g.B.h - g.A.h) - 4 * g.sag * t * (1 - t),
  };
}

// The cable as `n` + 1 points, with their distance along it (s, m).
export function cableSamples(g, n = 120) {
  const pts = [];
  let s = 0, prev = null;
  for (let i = 0; i <= n; i++) {
    const p = cablePoint(g, i / n);
    if (prev) s += Math.hypot((p.x - prev.x) * ZIP_T, (p.y - prev.y) * ZIP_T, p.h - prev.h);
    pts.push({ ...p, t: i / n, s });
    prev = p;
  }
  return pts;
}

// The trolley's ride down the cable: { ok, stallAt (m along the cable, or null), maxSpeed (m/s), duration (s),
// times: [{ time, s }] }. It is pushed off at PUSH m/s, rolls under gravity, rolling resistance and drag: `ok`
// when it reaches the platform without stopping (it would roll back otherwise). The times (to draw it) also brake
// before the platform, down to LANDING_SPEED.
export function rideProfile(g) {
  const pts = cableSamples(g, 200);
  const L = pts[pts.length - 1].s;
  const dt = 1 / 60;
  let s = 0, v = PUSH, i = 0, maxSpeed = v, stallAt = null;
  // physics only: does it get there?
  for (let guard = 0; s < L && guard < 60 * 600; guard++) {
    while (i < pts.length - 2 && pts[i + 1].s <= s) i++;
    const a = pts[i], b = pts[i + 1];
    const ds = Math.max(1e-6, b.s - a.s);
    const sin = -(b.h - a.h) / ds, cos = Math.sqrt(Math.max(0, 1 - sin * sin));
    v += (G * sin - ROLLING * G * cos - DRAG * v * v) * dt;
    if (v <= 0) { stallAt = s; break; }
    maxSpeed = Math.max(maxSpeed, v);
    s += v * dt;
  }
  if (stallAt === null && s < L) stallAt = s;
  // the drawn ride: the same, with the brake before the platform
  const times = [{ time: 0, s: 0 }];
  let time = 0;
  s = 0; v = PUSH; i = 0;
  for (let guard = 0; s < L && guard < 60 * 600; guard++) {
    while (i < pts.length - 2 && pts[i + 1].s <= s) i++;
    const a = pts[i], b = pts[i + 1];
    const ds = Math.max(1e-6, b.s - a.s);
    const sin = -(b.h - a.h) / ds, cos = Math.sqrt(Math.max(0, 1 - sin * sin));
    v = Math.max(LANDING_SPEED, v + (G * sin - ROLLING * G * cos - DRAG * v * v) * dt);
    v = Math.min(v, Math.sqrt(LANDING_SPEED ** 2 + 2 * BRAKE * Math.max(0, L - s)));
    s = Math.min(L, s + v * dt);
    time += dt;
    if (guard % 6 === 0 || s >= L) times.push({ time, s });
  }
  return { ok: stallAt === null, stallAt, maxSpeed, duration: time, length: L, times };
}

// Where the trolley is `time` seconds into its ride (its distance along the cable, m).
export function rideDistanceAt(ride, time) {
  const ts = ride.times;
  if (time <= 0) return 0;
  if (time >= ts[ts.length - 1].time) return ts[ts.length - 1].s;
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ts[mid].time <= time) lo = mid; else hi = mid;
  }
  const a = ts[lo], b = ts[hi];
  return a.s + ((time - a.time) / Math.max(1e-6, b.time - a.time)) * (b.s - a.s);
}

// The point of the cable `s` metres along it (from its samples), with its direction there.
export function cableAt(pts, s) {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1].s < s) i++;
  const a = pts[i], b = pts[i + 1];
  const k = Math.max(0, Math.min(1, (s - a.s) / Math.max(1e-6, b.s - a.s)));
  return {
    x: a.x + k * (b.x - a.x), y: a.y + k * (b.y - a.y), h: a.h + k * (b.h - a.h), t: a.t + k * (b.t - a.t),
    // slope angle (down is positive), and the horizontal direction (tiles)
    pitch: Math.atan2(a.h - b.h, Math.hypot((b.x - a.x) * ZIP_T, (b.y - a.y) * ZIP_T)),
  };
}

// The tower's sections for the anchors' drop to be the target one, rounded to a whole section and kept within the
// slope's bounds: { sections, wanted (the anchor height over the tower's ground it would want, m) } or a reason.
function pickSections(dist, groundStart, anchorEnd) {
  const B = BALANCE;
  const wanted = anchorEnd + dist * B.ziplineTargetSlope - groundStart;
  const k0 = Math.round((wanted - ZIPLINE_MODEL.towerAnchor.h) / ZIPLINE_MODEL.sectionHeight);
  const slopeOf = (k) => (groundStart + towerAnchorHeight(k) - anchorEnd) / dist;
  const fits = (k) => k >= B.ziplineMinSections && k <= B.ziplineMaxSections && slopeOf(k) >= B.ziplineMinSlope - 1e-9 && slopeOf(k) <= B.ziplineMaxSlope + 1e-9;
  for (const k of [k0, k0 + 1, k0 - 1]) if (fits(k)) return { sections: k, wanted };
  // none: say why, and draw the nearest tower there is
  const clamped = Math.max(B.ziplineMinSections, Math.min(B.ziplineMaxSections, k0));
  const reason = k0 > B.ziplineMaxSections || slopeOf(B.ziplineMaxSections) < B.ziplineMinSlope ? 'ziplineTooHigh' : 'ziplineTooSteep';
  return { sections: clamped, wanted, reason };
}

// Whether a zipline can go from tile `start` (its tower) to tile `end` (its platform), and its whole shape:
// { ok, reason, bad: [tiles at fault], geometry (ziplineGeometry), ride (rideProfile), price, wanted (m) }.
// The shape is there even when it cannot go (drawn red, with the reason).
export function checkZipline(builder, start, end) {
  const B = BALANCE;
  const grid = builder.grid;
  const groundStart = groundAltitude(builder, start.tx, start.ty);
  const groundEnd = groundAltitude(builder, end.tx, end.ty);
  const anchorEnd = groundEnd + ZIPLINE_MODEL.platformAnchor.h;
  const flat = ziplineGeometry(start, end, 0, groundStart, groundEnd);
  const out = (reason, geometry, extra = {}) => ({ ok: !reason, reason: reason ?? null, bad: [], geometry, price: B.ziplineCost, ...extra });
  if (start.tx === end.tx && start.ty === end.ty) return out('ziplineTooClose', flat);
  // (the tower's sections only raise its anchor: the horizontal distance is the same for all)
  if (flat.dist < B.ziplineMinDist) return out('ziplineTooClose', flat);
  const pick = pickSections(flat.dist, groundStart, anchorEnd);
  const g = ziplineGeometry(start, end, pick.sections, groundStart, groundEnd);
  if (flat.dist > B.ziplineMaxDist) return out('ziplineTooFar', g, { wanted: pick.wanted });
  // its two footprints: inside the park, on free grass
  const tiles = [...g.towerTiles, ...g.platformTiles];
  const out1 = tiles.filter((c) => !grid.inBounds(c.tx, c.ty));
  if (out1.length) return out('outOfBounds', g, { bad: out1, wanted: pick.wanted });
  const taken = tiles.filter((c) => !grid.isFree(c.tx, c.ty) || builder.isBlocked(c.tx, c.ty) || builder.isStairFoot(c.tx, c.ty));
  if (taken.length) return out('occupied', g, { bad: taken, wanted: pick.wanted });
  if (pick.reason) return out(pick.reason, g, { wanted: pick.wanted });
  // the room under the visitor's feet, all along (not over its own tower and platform)
  const own = new Set(tiles.map((c) => `${c.tx},${c.ty}`));
  const L = g.dist;
  const bad = [];
  let lowest = Infinity;
  for (let s = 0; s <= L + 1e-9; s += B.ziplineCheckStep) {
    const p = cablePoint(g, L > 0 ? Math.min(1, s / L) : 0);
    const tx = Math.round(p.x), ty = Math.round(p.y);
    if (own.has(`${tx},${ty}`)) continue;
    const under = groundAltitude(builder, p.x, p.y) + obstacleTop(builder, tx, ty);
    const room = p.h - B.ziplineHangDepth - under;
    lowest = Math.min(lowest, room);
    if (room < B.ziplineClearance && !bad.some((c) => c.tx === tx && c.ty === ty)) bad.push({ tx, ty });
  }
  if (bad.length) return out('ziplineClearance', g, { bad, wanted: pick.wanted, lowest });
  const ride = rideProfile(g);
  if (!ride.ok) return out('ziplineStalls', g, { ride, wanted: pick.wanted, lowest });
  return out(null, g, { ride, wanted: pick.wanted, lowest });
}

// The tiles of a placed zipline.
export const ziplineTiles = (z) => [...z.towerTiles, ...z.platformTiles];

// Its shape again, from what was saved (start, end, sections, grounds, sag).
// (kept for each placed zipline: it never changes once built)
const shapes = new WeakMap();
export function geometryOf(z) {
  if (!shapes.has(z)) shapes.set(z, ziplineGeometry(z.start, z.end, z.sections, z.groundStart ?? 0, z.groundEnd ?? 0, z.sagRatio ?? BALANCE.ziplineSag));
  return shapes.get(z);
}

// Marks (or clears, id null) the tiles of a zipline as taken.
export function markZipline(grid, z, id = z.id) {
  for (const c of ziplineTiles(z)) if (grid.inBounds(c.tx, c.ty)) grid.setOccupant(c.tx, c.ty, id);
}

// The shortest distance (tiles) from (x, y) to the cable of `z`, seen from above.
export function distanceToCable(z, x, y) {
  const g = geometryOf(z);
  const ax = g.A.x, ay = g.A.y, bx = g.B.x, by = g.B.y;
  const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
  const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
  return Math.hypot(x - (ax + k * (bx - ax)), y - (ay + k * (by - ay)));
}
