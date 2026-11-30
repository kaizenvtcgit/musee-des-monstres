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

// The keeper of the show: he comes from the path up the service stairs, opens the staff gate at their top, goes
// through, shuts it behind him and walks to the winch; after the show, back the same way. Points (the renderer
// places them): 0 the foot of the service stairs, 1 their top before the gate, 2 just past the gate, 3 the winch.
// Each step: [from, to (s, show time), what, point (or from-point), to-point].
const IN = [[-10, -7.5, 'walk', 0, 1], [-7.5, -6.5, 'open', 1], [-6.5, -5.5, 'walk', 1, 2], [-5.5, -4.5, 'close', 2], [-4.5, 0, 'walk', 2, 3]];
const OUT = [[0, 4.5, 'walk', 3, 2], [4.5, 5.5, 'open', 2], [5.5, 6.5, 'walk', 2, 1], [6.5, 7.5, 'close', 1], [7.5, 10, 'walk', 1, 0]];

// Where the keeper is at show time `k` (s; negative: before the show), or null when he is not there:
// { from, to, u (0..1 between them), walking, gate (how open the staff gate is, 0..1) }.
export function keeperRoute(k) {
  if (k === null || k === undefined) return null;
  const end = FEEDING_PHASES.end;
  const at = (steps, t) => {
    for (const [a, b, what, p, q] of steps) {
      if (t < a || t > b) continue;
      const u = (t - a) / (b - a);
      if (what === 'walk') return { from: p, to: q, u, walking: true, gate: 0 };
      return { from: p, to: p, u: 0, walking: false, gate: what === 'open' ? u : 1 - u };
    }
    return null;
  };
  if (k >= -10 && k < 0) return fixGate(at(IN, k), IN);
  if (k >= 0 && k <= end) return { from: 3, to: 3, u: 0, walking: false, gate: 0 };
  if (k > end && k <= end + 10) return fixGate(at(OUT, k - end), OUT);
  return null;
}

// While walking, the gate is open only on the step through it (the third).
function fixGate(r, steps) {
  if (r?.walking) r.gate = r.from === steps[2][3] && r.to === steps[2][4] ? 1 : 0;
  return r;
}

// The show time of the keeper's route for a platform's showState `s`; `seen`: a show (announced or under way) was
// seen since the game was loaded (so he walks off after it). null: he is not about.
export function keeperTime(s, seen) {
  if (s.phase === 'soon') return -s.left;
  if (s.phase === 'show') return s.t;
  return seen ? FEEDING_PHASES.end + s.t : null;
}
