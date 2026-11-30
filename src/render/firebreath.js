// The dragon's fire breath (dragonnet, MONSTER_FX fireBreath): now and then, resting in its enclosure, it raises
// its head and breathes a jet of flames in front of it. Purely for show: nobody is hurt or scared. The jet must
// stay inside its enclosure: it only breathes toward a direction where the whole jet fits (see fireBreathDir);
// the flames themselves are drawn by the 3D view (src/render3d/firebreath3d.js).
import { rectsOf } from '../sim/enclosure.js';

// Tiles from the dragon's centre to the tip of its flames (its mouth ~0.6 tile ahead, flames of ~1.6 tiles),
// how far from the walls the tip must stay, and how far (radians) the flames sweep to each side
// (src/render3d/firebreath3d.js: its head sweeps, the flames spread).
export const FIRE_REACH = 2.2;
export const FIRE_MARGIN = 0.25;
export const FIRE_SWEEP = 0.25;

// The unit vector (tiles) of direction `dir` (0..7, d0 toward +y, 45 degrees each: src/render/sprites.js directionIndex).
export function dirVector(dir, turn = 0) {
  const a = (dir * Math.PI) / 4 + turn;
  return { x: Math.sin(a), y: Math.cos(a) };
}

// Is the point (x, y) (tiles) inside the enclosure, at least `margin` from its walls? (A tile covers +-0.5.)
export function insideEnclosure(e, x, y, margin = 0) {
  return rectsOf(e).some((r) => x >= r.x0 - 0.5 + margin && x <= r.x1 + 0.5 - margin && y >= r.y0 - 0.5 + margin && y <= r.y1 + 0.5 - margin);
}

// The direction (0..7) a dragon at (x, y) can breathe toward with all its flames inside enclosure `e` (straight
// ahead and at the ends of its sweep): the one closest to where it faces now (`dir`), turning as little as
// possible. null: no room for the flames.
export function fireBreathDir(e, x, y, dir = 0, reach = FIRE_REACH, margin = FIRE_MARGIN) {
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const d = (((dir + turn) % 8) + 8) % 8;
    let fits = true;
    for (const side of [0, -FIRE_SWEEP, FIRE_SWEEP]) {
      const v = dirVector(d, side);
      for (let s = 0.25; s <= reach + 1e-6 && fits; s += 0.25) fits = insideEnclosure(e, x + v.x * s, y + v.y * s, margin);
    }
    if (fits) return d;
  }
  return null;
}
