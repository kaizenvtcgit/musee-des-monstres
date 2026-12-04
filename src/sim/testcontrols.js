// The test mode's controls (src/render/ui.js): the hour, the rain and the temperature held as chosen until put back
// on auto (null), and a visitor hurt at will (for the first-aid post, src/sim/firstaid.js).
//
// Kept in world.weather (saved with it): testHour ('morning' | 'noon' | 'evening' | 'night' | null), testRain ('on' |
// 'off' | null), testHeat (src/sim/temperature.js). The park's time (world.time) still runs: only the time of day
// (world.dayTime, src/sim/world.js) is held.
import { BALANCE } from '../config/balance.js';
import { startRain, stopRain } from './weather.js';

// the part of the day (0 .. 1, src/sim/daytime.js) of each hour
export const TEST_HOURS = { morning: 0.06, noon: 0.25, evening: 0.55, night: 0.8 };

export function setTestHour(weather, hour) {
  weather.testHour = TEST_HOURS[hour] != null ? hour : null;
}

// The time of day (s) at the park's `time`: its own, or the hour held, on the same day.
export function dayTimeOf(weather, time) {
  const u = TEST_HOURS[weather?.testHour];
  if (u == null) return time;
  const len = BALANCE.dayLengthSec;
  return Math.floor(time / len) * len + u * len;
}

// 'on': it rains until put back; 'off': no shower comes; null: the weather's own (a shower held stops).
export function setTestRain(weather, rain) {
  const was = weather.testRain;
  weather.testRain = rain === 'on' || rain === 'off' ? rain : null;
  if (weather.testRain === 'on') startRain(weather);
  else if (weather.testRain === 'off' || was === 'on') stopRain(weather);
}

// A visitor walking or watching in the park, not already hurt, hurt now (`kind`: 'bobo' | 'malaise'). null: none.
export function hurtSomeone(world, kind) {
  const ok = world.visitors.filter((v) => ['walking', 'watching'].includes(v.state) && !v.hurt);
  if (!ok.length) return null;
  const v = ok[Math.floor(Math.random() * ok.length)];
  v.hurt = { kind };
  // (watching: it stops, to go and be cared for)
  if (v.state === 'watching') Object.assign(v, { state: 'walking', timer: 0, target: null, path: null });
  return v;
}
