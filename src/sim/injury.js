// What sends a visitor to the first-aid post (src/sim/firstaid.js): a fright (a monster escaped and it fled,
// src/sim/visitors.js scare), a small injury at some point of its visit (a fall, a sting: about BALANCE.boboChance of
// the visitors, between boboFrom and boboTo s of their visit), or feeling faint after a long visit (once, after
// malaiseAfter s, with the chance malaiseChance). It is then hurt: v.hurt = { kind: 'fright' | 'bobo' | 'malaise' }.
// With a post in the park it goes there (src/sim/visitors.js); with none, it is less pleased and walks on (a fright:
// it flees the park, as it always has).
//
// v.boboAt: the age at which its small injury comes, or null; v.malaiseDone: whether it may still feel faint. Drawn
// from its id, not the park's random numbers, so that the park's other draws (and their tests) do not change.
import { BALANCE } from '../config/balance.js';
import { heatOf } from './temperature.js';

// a number in [0, 1) from a visitor's id and a salt, always the same
function hash01(id, salt) {
  let h = 2166136261 ^ salt;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function initInjury(v) {
  v.boboAt = hash01(v.id, 1) < BALANCE.boboChance ? BALANCE.boboFrom + (BALANCE.boboTo - BALANCE.boboFrom) * hash01(v.id, 2) : null;
  v.malaiseDone = false;
}

// A visitor of an older saved game has none: it gets them at its next update.
export function ensureInjury(v) {
  if (v.boboAt === undefined) initInjury(v);
}

// Its small injury, or feeling faint, when the time comes (not while already hurt). `deg`: the temperature now
// (src/sim/temperature.js): a hot day, more feel faint.
export function updateInjury(v, deg) {
  if (v.hurt) return;
  if (v.boboAt != null && v.age >= v.boboAt) {
    v.boboAt = null;
    v.hurt = { kind: 'bobo' };
    return;
  }
  if (!v.malaiseDone && v.age >= BALANCE.malaiseAfter) {
    v.malaiseDone = true;
    // (drawn from its id and its age then: not the same as for its small injury)
    const chance = Math.min(1, BALANCE.malaiseChance * (deg != null && heatOf(deg) === 'hot' ? BALANCE.hotMalaise : 1));
    if (hash01(`${v.id}:${Math.floor(v.age)}`, 3) < chance) v.hurt = { kind: 'malaise' };
  }
}

// How it is cared for on the table: seated for a small injury, lying for a fright or feeling faint.
export const carePose = (v) => (v.hurt?.kind === 'bobo' ? 'sit' : 'lie');

// No post to go to: less pleased (a fright: it already was, and it flees), and it forgets about it.
export function hurtWithNoPost(v) {
  if (v.hurt?.kind !== 'fright') v.satisfaction = Math.max(0, v.satisfaction - BALANCE.hurtDrain);
  v.hurt = null;
}
