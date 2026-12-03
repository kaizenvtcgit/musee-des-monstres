// The park's day: its clock turns with the game's time (world.time, s), one day every BALANCE.dayLengthSec. The
// morning at 0; the light goes down at dusk, it is evening (dark, the lanterns lit) until a little before the next
// morning, when it comes back. The evening shows (src/sim/veillee.js) are held then; the 3D view dims its light by
// `dark` (src/render3d/park-scene.js).
import { BALANCE } from '../config/balance.js';

// Parts of the day (0 .. 1): the light goes down DUSK_FROM .. DUSK_TO, the evening lasts until DAWN_FROM, the light
// comes back until 1.
export const DUSK_FROM = 0.5;
export const DUSK_TO = 0.57;
export const DAWN_FROM = 0.97;

const smooth = (u) => u * u * (3 - 2 * u);

// The time of day at `time` (s): { day (0, 1, ...), u (0 .. 1 into it), dark (0 day .. 1 evening), evening (the
// lanterns lit), eveningLeft (s until the light comes back, 0 by day) }.
export function dayClock(time) {
  const len = BALANCE.dayLengthSec;
  const t = Math.max(0, time ?? 0);
  const day = Math.floor(t / len);
  const u = (t - day * len) / len;
  let dark = 0;
  if (u >= DUSK_FROM && u < DUSK_TO) dark = smooth((u - DUSK_FROM) / (DUSK_TO - DUSK_FROM));
  else if (u >= DUSK_TO && u < DAWN_FROM) dark = 1;
  else if (u >= DAWN_FROM) dark = 1 - smooth((u - DAWN_FROM) / (1 - DAWN_FROM));
  const evening = u >= (DUSK_FROM + DUSK_TO) / 2 && u < DAWN_FROM;
  return { day, u, dark, evening, eveningLeft: evening ? (DAWN_FROM - u) * len : 0 };
}

// Seconds until the next evening begins (0 in the evening).
export function untilEvening(time) {
  const c = dayClock(time);
  if (c.evening) return 0;
  const start = (DUSK_FROM + DUSK_TO) / 2;
  const u = c.u < start ? start - c.u : 1 - c.u + start;
  return u * BALANCE.dayLengthSec;
}

// The test mode's button (src/render/ui.js): the time (s) of the coming evening, fully dark, by day; of the next
// morning in the evening.
export function switchDayNight(time) {
  const len = BALANCE.dayLengthSec;
  const c = dayClock(time);
  if (c.dark >= 0.5) return (c.day + 1) * len;
  return (c.u < DUSK_TO ? c.day : c.day + 1) * len + DUSK_TO * len;
}
