// The park's weather: now and then a shower (every BALANCE.rainEverySec, for BALANCE.rainSec, drawn at random). The
// visitors near a rain shelter run to it (src/sim/refuge.js), the others are less pleased while it rains; the 3D
// view darkens and shows the rain (rainAmount).
//
// world.weather = { seed (its own random numbers: the park's are not drawn from, so its other draws do not change),
// next (s before the next shower), left (s of the shower under way, 0: none), len (s of that shower), tempSeed,
// testHeat (src/sim/temperature.js) }. Saved.
import { BALANCE } from '../config/balance.js';
import { createRng } from './rng.js';

const between = (rng, [a, b]) => a + (b - a) * rng();
const RAMP_SEC = 3; // the rain comes and goes that fast (for the view)
const HELD_SEC = 1e6; // a shower held by the test mode (startRain)

export function newWeather(seed = 1) {
  const rng = createRng(seed);
  // (tempSeed: the days' temperatures, src/sim/temperature.js)
  return { seed: rng.getState(), next: between(rng, BALANCE.rainEverySec), left: 0, len: 0, tempSeed: seed, testHeat: null };
}

function draw(w, range) {
  const rng = createRng(0);
  rng.setState(w.seed);
  const x = between(rng, range);
  w.seed = rng.getState();
  return x;
}

export const isRaining = (w) => !!w && w.left > 0;

// `dt` seconds of weather. Emits rainStart / rainEnd. Returns whether it rains.
export function updateWeather(w, dt, events = []) {
  // (the test mode, src/sim/testcontrols.js: the rain held on, or no shower)
  if (w.testRain === 'on' && w.left > 0) w.left = Math.max(w.left, HELD_SEC / 2 + 1);
  if (w.testRain === 'off' && w.left <= 0) w.next = Math.max(w.next, dt + 1);
  if (w.left > 0) {
    w.left -= dt;
    if (w.left <= 0) {
      w.left = 0;
      w.next = draw(w, BALANCE.rainEverySec);
      events.push({ type: 'rainEnd' });
    }
  } else {
    w.next -= dt;
    if (w.next <= 0) {
      w.left = w.len = draw(w, BALANCE.rainSec);
      events.push({ type: 'rainStart' });
    }
  }
  return w.left > 0;
}

// How much it rains (0 .. 1), coming and going over a few seconds (for the view).
export function rainAmount(w) {
  if (!isRaining(w)) return 0;
  return Math.max(0, Math.min(1, (w.len - w.left) / RAMP_SEC, w.left / RAMP_SEC));
}

// The test mode's button (src/render/ui.js): a shower that lasts until stopRain (a very long one).
export function startRain(w) {
  if (w.left > HELD_SEC / 2) return;
  // (one already under way goes on, held; else it starts, coming in over RAMP_SEC)
  w.len = isRaining(w) ? HELD_SEC + (w.len - w.left) : HELD_SEC;
  w.left = HELD_SEC;
}

// The shower under way stops, going over RAMP_SEC; the next one is drawn as usual (updateWeather).
export function stopRain(w) {
  if (!isRaining(w)) return;
  w.left = Math.min(w.left, RAMP_SEC);
}

// Whether it rains and is not already stopping (the test mode's button shows "stop the rain").
export const rainGoingOn = (w) => w.left > RAMP_SEC;
