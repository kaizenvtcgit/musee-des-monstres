// A kraken swimming for real in its deep basin (the 3D view: src/render3d/park-scene.js): now and then it dives,
// swims down there for a while, then comes back up to the surface, where it floats sunk to the eyes. Its stroll
// over the basin (src/render/wander.js) is unchanged; this is only how deep it is (m under its surface pose).
// Near a tunnel's glass tube it stays up (its tentacles would go through the glass): diveLimit.

export const DIVE = {
  surfaceSec: [8, 16], // floating at the surface
  underSec: [14, 28], // down there
  speed: 0.7, // m/s going down
  up: 0.8, // m/s coming back up to breathe
  rise: 2.2, // m/s coming up because it must (swimming towards a tube, going into its shelter)
  overTube: 0.15, // m: how deep it may go right over a tube
  near: 2.0, // m from a tube: no deeper than overTube (its tentacles reach ~1.5 m around it)
  far: 3.6, // m from a tube: as deep as the basin lets it
};

const between = ([a, b], rng) => a + rng() * (b - a);

export function createDiver(rng) {
  return { depth: 0, under: false, target: 0, timer: between(DIVE.surfaceSec, rng) * rng() };
}

// One step: how deep it is now (m). `limit`: how deep it may be here; `surface`: it must stay up (its shelter).
// Going down it heads for a depth picked when it dived (a share of the limit, so it follows the bottom and comes
// up near a tube); a few times while under it picks another one.
export function stepDiver(d, dt, limit, rng, { surface = false } = {}) {
  d.timer -= dt;
  const forced = surface || (d.under && d.depth > limit);
  if (surface) {
    d.under = false;
    d.timer = Math.max(d.timer, 2);
  } else if (d.timer <= 0) {
    d.under = !d.under;
    d.timer = between(d.under ? DIVE.underSec : DIVE.surfaceSec, rng);
    d.target = 0.6 + 0.4 * rng();
    d.retarget = between([5, 10], rng);
  } else if (d.under && (d.retarget -= dt) <= 0) {
    d.target = 0.6 + 0.4 * rng();
    d.retarget = between([5, 10], rng);
  }
  const goal = d.under ? d.target * Math.max(0, limit) : 0;
  const diff = goal - d.depth;
  const step = (diff >= 0 ? DIVE.speed : forced ? DIVE.rise : DIVE.up) * dt;
  d.depth = Math.max(0, d.depth + Math.max(-step, Math.min(step, diff)));
  return d.depth;
}

// How deep it may go at (x, y) (tiles) by the tubes `tube` ([{ tx, ty }], tiles of T m): `deepest` far from them,
// DIVE.overTube within DIVE.near metres of one (from the edge of its tile), in between in between.
export function diveLimit(x, y, tube, T, deepest) {
  let dist = Infinity;
  for (const c of tube) {
    const dx = Math.max(0, Math.abs(x - c.tx) - 0.5), dy = Math.max(0, Math.abs(y - c.ty) - 0.5);
    dist = Math.min(dist, Math.hypot(dx, dy) * T);
  }
  if (dist <= DIVE.near) return DIVE.overTube;
  if (dist >= DIVE.far) return deepest;
  return DIVE.overTube + ((dist - DIVE.near) / (DIVE.far - DIVE.near)) * (deepest - DIVE.overTube);
}
