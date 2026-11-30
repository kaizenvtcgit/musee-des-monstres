// Which enclosure decorations a monster walks over instead of going around them.
import { ENCLOSURE_DECOR, DECOR_HEIGHT } from '../config/decor.js';

// Height of each monster in metres, as drawn in the 3D view (src/render3d/park-scene.js, MONSTERS).
export const MONSTER_HEIGHT = { golem: 3.4, yeti: 3.0, dragonnet: 2.2, spectre: 2.5, kraken: 2.4 };
// How far each monster reaches around its centre on the ground, in metres at that height: the farthest point of its
// 3D model in any of its animations (its tail, a tentacle, its arms stretched out...), measured on the models.
export const MONSTER_REACH = { golem: 2.18, yeti: 1.74, dragonnet: 1.69, spectre: 1.21, kraken: 2.21 };
// The same in tiles (2.5 m), for the largest of them (the 3D view draws each one 0.9 to 1.1 times its height).
export const reachTiles = (speciesId) => ((MONSTER_REACH[speciesId] ?? 1.5) * 1.1) / 2.5;

// A step over something up to about a third of its height (a knee); a floating ghost passes over all.
const STEP = 0.35;

export function canStepOver(decorType, speciesId, floats = false) {
  if (floats || ENCLOSURE_DECOR[decorType]?.low) return true;
  const h = DECOR_HEIGHT[decorType];
  const mh = MONSTER_HEIGHT[speciesId];
  return h != null && mh != null && h <= STEP * mh;
}
