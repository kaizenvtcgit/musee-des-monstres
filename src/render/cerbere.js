// Cerberus (images rendered by scripts/blender/cerbere_jeu.py): besides walking and standing,
// now and then he lies down where he stopped, sleeps with his three chins on the ground,
// then gets up again. Strips "cerbere-<clip>-d<k>" in src/assets/anims.
//
// His kennel (prop-shelterCerbere.png, scripts/blender/abri_cerbere_jeu.py) is drawn at his own
// scale in the back corner of his enclosure, the opening turned toward +ty. Most of his naps,
// he goes and lies in front of it, facing the enclosure.

export const CERBERE_SHELTER = { image: { w: 400, h: 380 }, ground: { x: 200, y: 270 } };

// About 2x2 tiles; needs a 3-tile side. Corners: more obstacle circles [dx, dy, r] from the centre.
export function cerbereShelterSize(e) {
  const w = e.x1 - e.x0 + 1, h = e.y1 - e.y0 + 1;
  if (Math.min(w, h) < 3) return null;
  return { scale: 0.5, offset: 0.5, radius: 1.05, corners: [[0.9, 0.9, 0.12], [0.95, -0.95, 0.35], [-0.95, 0.95, 0.35]] };
}

// Where he lies down (radius r): just in front of the opening (+ty side of the kennel).
export function kennelDoor(sh, r) {
  return { x: sh.x, y: sh.y + sh.radius + r + 0.05 };
}
// Share of the naps taken in front of the kennel (when there is one and room in front of it).
export const KENNEL_NAP_CHANCE = 0.65;
// Seconds he tries to reach the kennel before napping where he is.
export const KENNEL_GIVE_UP = 15;

// Playback of the nap strips (frames per second, and whether the strip loops by itself).
export const NAP_CLIPS = {
  secouche: { fps: 8, repeat: 0 },
  couche: { fps: 3, repeat: 0 }, // one breath, replayed by napSequence
  sereleve: { fps: 8, repeat: 0 },
};

// Lie down, sleep a few breaths, get up.
export function napSequence(rng) {
  return [
    { clip: 'secouche' },
    { clip: 'couche', repeat: 3 + Math.floor(rng() * 5) },
    { clip: 'sereleve' },
  ];
}

// Seconds of strolling before he wants to nap again.
export const nextNapDelay = (rng) => 20 + rng() * 30;

// He only lies down at a spot he has just reached (not when hesitating in front of someone).
export const canStartNap = (w) => !w.goal && w.rest > 1;
