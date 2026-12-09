// Cerberus (images rendered by scripts/blender/cerbere_jeu.py): besides walking and standing,
// now and then he lies down where he stopped, sleeps with his three chins on the ground,
// then gets up again. Strips "cerbere-<clip>-d<k>" in src/assets/anims.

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
