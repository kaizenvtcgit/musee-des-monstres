// The kraken feeding show as a pure timeline: where the winch, chain, basket, keeper and kraken are at each instant
// of the show (the 3D view, src/render3d, just poses its meshes from this). Times are seconds since the show began.
import { BALANCE } from '../config/balance.js';
import { platformEnclosure, showState } from '../sim/feeding.js';

// Phase boundaries (s). feedAt and end come from the balance so the sim and the picture can never drift apart.
export const FEEDING_PHASES = {
  keeperIn: 1, // the keeper shows up, the chain starts down
  down: 7, // the basket has reached the water
  wiggle: 10, // the kraken is under the basket and wiggles
  feedAt: BALANCE.feedingShowFeedAt, // it catches the basket: the fish are gone, the chain comes up
  up: 19, // the chain is back up; the keeper stays a while
  krakenGoal: 16, // the kraken stops heading for the platform
  end: BALANCE.feedingShowSec, // the keeper goes
};

export const REST_CHAIN = 0.3; // m of chain out at rest
export const DRUM_RADIUS = 0.18; // m: the chain really winds round the drum

export function showPose(t, drop) {
  const P = FEEDING_PHASES;
  const show = t !== null && t !== undefined;
  let chainLen = REST_CHAIN;
  if (show) {
    // Linear down, held while the kraken feeds, linear back up; the same ramp reversed so the crank turns back by itself.
    if (t >= P.up) chainLen = REST_CHAIN;
    else if (t >= P.feedAt) chainLen = drop + (REST_CHAIN - drop) * ((t - P.feedAt) / (P.up - P.feedAt));
    else if (t >= P.down) chainLen = drop;
    else if (t > P.keeperIn) chainLen = REST_CHAIN + (drop - REST_CHAIN) * ((t - P.keeperIn) / (P.down - P.keeperIn));
  }
  return {
    chainLen,
    basketY: -chainLen,
    crankAngle: chainLen / DRUM_RADIUS,
    // At rest the basket has been refilled off-screen, so it is full.
    fish: !show || t < P.feedAt,
    keeper: show && t >= 0 && t <= P.end,
    krakenGoal: show && t >= P.keeperIn && t <= P.krakenGoal,
    krakenSurface: show && t >= P.keeperIn && t <= P.up,
    wiggle: show && t >= P.wiggle && t <= P.feedAt,
  };
}

// The kraken that comes to the basket of platform `b` during its show: the first one of the basin in front of it
// out in the water (not in its shelter), else one resting at its shelter's entrance (never one hidden inside),
// with the show's pose; null when there is no show or no kraken.
export function showKraken(builder, monsters, b) {
  const s = showState(b);
  if (s.phase !== 'show') return null;
  const e = platformEnclosure(builder, b);
  const krakens = e ? e.monsterIds.map((id) => monsters.get(id)).filter((k) => k && k.speciesId === 'kraken' && k.state === 'enclosed') : [];
  const m = krakens.find((k) => !k.shelter) ?? krakens.find((k) => k.shelter === 'entrance');
  return m ? { monster: m, t: s.t, pose: showPose(s.t, 1) } : null;
}
