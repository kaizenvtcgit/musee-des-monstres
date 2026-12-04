// A visitor's needs, besides its hunger (src/sim/visitors.js): once in its visit it gets thirsty, and later it
// needs the toilets. Each comes at a time drawn when it enters (`v.needs`), the toilets sooner once it has drunk.
// It sees to one need at a time, before its other wishes: a drink at the nearest drinking fountain (free, src/sim/
// fountain.js) or snack stand (bought); the nearest toilets (src/sim/toilets.js). Until then its mood shows it
// ('thirsty', 'pressed') and its satisfaction goes down a little; a need left unmet too long makes it leave the park.
//
// v.needs = { thirstAt, toiletAt (s of its visit, v.age), drank, relieved }. A visitor of an older saved game has
// none: it gets them at its next update (ensureNeeds).
import { BALANCE } from '../config/balance.js';
import { heatOf } from './temperature.js';

const between = (rng, a, b) => a + (b - a) * rng();
// s an unmet need may last: then the visitor gives up and leaves the park
export const NEED_GIVE_UP_SEC = 120;

// `deg`: the temperature when it comes in (src/sim/temperature.js): a hot day, thirsty sooner; a cold one, thirsty
// later and the toilets sooner.
export function initNeeds(v, rng, deg) {
  const heat = deg == null ? 'mild' : heatOf(deg);
  v.needs = {
    thirstAt: between(rng, BALANCE.thirstFrom, BALANCE.thirstTo) * (heat === 'hot' ? BALANCE.hotThirst : heat === 'cold' ? BALANCE.coldThirst : 1),
    toiletAt: between(rng, BALANCE.toiletFrom, BALANCE.toiletTo) * (heat === 'cold' ? BALANCE.coldToilet : 1),
    drank: false,
    relieved: false,
  };
  return v.needs;
}

export function ensureNeeds(v, rng, deg) {
  if (!v.needs) initNeeds(v, rng, deg);
  return v.needs;
}

// The need it sees to now ('thirst' | 'toilet'), the older one first, or null.
export function needOf(v) {
  const n = v.needs;
  if (!n) return null;
  const thirst = !n.drank && v.age >= n.thirstAt;
  const toilet = !n.relieved && v.age >= n.toiletAt;
  if (thirst && toilet) return n.thirstAt <= n.toiletAt ? 'thirst' : 'toilet';
  return thirst ? 'thirst' : toilet ? 'toilet' : null;
}

// s since its current need came (0: none).
export function needFor(v) {
  const need = needOf(v);
  if (!need) return 0;
  return v.age - (need === 'thirst' ? v.needs.thirstAt : v.needs.toiletAt);
}

// It has drunk: no more thirsty; the toilets come sooner.
export function drink(v, rng) {
  const n = v.needs;
  if (!n) return;
  n.drank = true;
  if (!n.relieved) n.toiletAt = Math.min(n.toiletAt, v.age + between(rng, BALANCE.toiletAfterDrinkFrom, BALANCE.toiletAfterDrinkTo));
}

export function relieve(v) {
  if (v.needs) v.needs.relieved = true;
}

// Its satisfaction goes down while a need is unmet (each one).
export function needDrain(v, dt) {
  const n = v.needs;
  if (!n) return;
  let k = 0;
  if (!n.drank && v.age >= n.thirstAt) k++;
  if (!n.relieved && v.age >= n.toiletAt) k++;
  if (k) v.satisfaction = Math.max(0, v.satisfaction - BALANCE.needDrainPerSec * k * dt);
}

// The nearest (as the crow flies) building of one of `types` touching a path, and the tile to walk to: the path tile
// next to it nearest to the visitor (or the one its own `serviceTile` gives). null: none.
export function nearestService(ctx, v, types, serviceTile = null) {
  let best = null;
  for (const b of ctx.builder.buildings.values()) {
    if (!types.includes(b.type)) continue;
    const tile = serviceTile?.(ctx, b, v) ?? nearestAccess(ctx, b, v);
    if (!tile) continue;
    const d = Math.hypot((b.x0 + b.x1) / 2 - v.pos.x, (b.y0 + b.y1) / 2 - v.pos.y);
    if (!best || d < best.d) best = { b, tile, d };
  }
  return best && { b: best.b, tile: best.tile };
}

function nearestAccess(ctx, b, v) {
  let best = null;
  for (const t of ctx.builder.accessTiles(b.id)) {
    const d = Math.hypot(t.tx - v.pos.x, t.ty - v.pos.y);
    if (!best || d < best.d) best = { t, d };
  }
  return best ? { ...best.t } : null;
}
