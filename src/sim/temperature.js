// The park's temperature (°C): each day its own, hot, mild or cool (drawn from the weather's seed and the day's
// number: always the same for a park and a day), cooler at night and in the rain (src/sim/daytime.js, weather.js).
// A hot day, the visitors are thirsty sooner and feel faint more often; a cold one, thirsty later and needing the
// toilets sooner (src/sim/needs.js, injury.js). The HUD shows it (src/render/ui.js).
//
// world.weather.tempSeed: its own number (a weather of an older saved game has none: TEMP_SEED). world.weather
// .testHeat: 'hot' | 'mild' | 'cold' | null, held by the test mode (src/sim/testcontrols.js).
import { BALANCE } from '../config/balance.js';
import { dayClock } from './daytime.js';
import { isRaining } from './weather.js';

const TEMP_SEED = 7;
const NIGHT_DROP = 6; // °C cooler at night
const RAIN_DROP = 4; // °C cooler in the rain
// the kinds of day: their share, and the temperature at the warmest of the day
const DAYS = [
  { heat: 'hot', share: 0.3, from: 29, to: 35 },
  { heat: 'mild', share: 0.5, from: 17, to: 26 },
  { heat: 'cold', share: 0.2, from: 5, to: 11 },
];
const FORCED = { hot: 33, mild: 21, cold: 8 };

// a number in [0, 1) from two integers, always the same
function hash01(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The warmest of day number `day`.
function dayTop(w, day) {
  const seed = w?.tempSeed ?? TEMP_SEED;
  let r = hash01(seed, day * 2);
  const d = DAYS.find((k) => (r -= k.share) < 0) ?? DAYS[1];
  return Math.round(d.from + (d.to - d.from) * hash01(seed, day * 2 + 1));
}

// The temperature now (°C, a whole number), at the park's `time` (s). Held by the test mode (testHeat): the same,
// day and night, rain or not.
export function temperatureOf(w, time) {
  if (w?.testHeat) return FORCED[w.testHeat];
  const day = Math.floor(time / BALANCE.dayLengthSec);
  const night = dayClock(time).dark;
  return Math.round(dayTop(w, day) - NIGHT_DROP * night - (isRaining(w) ? RAIN_DROP : 0));
}

// 'hot' | 'mild' | 'cold'.
export const heatOf = (deg) => (deg >= BALANCE.hotFrom ? 'hot' : deg <= BALANCE.coldTo ? 'cold' : 'mild');

// The test mode (src/sim/testcontrols.js, src/render/ui.js): a hot, mild or cold day held, or (null) the weather's own.
export const nextTestHeat = (w) => (w.testHeat === 'hot' ? 'cold' : w.testHeat === 'cold' ? null : 'hot');
export function setTestHeat(w, heat) {
  w.testHeat = FORCED[heat] != null ? heat : null;
}
