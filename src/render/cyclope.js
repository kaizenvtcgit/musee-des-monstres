// The cyclops, his shelter and his sheep (images rendered by scripts/blender/cyclope_jeu.py).
//
// Shelter: a hut with a bed, its opening turned toward +ty (into the enclosure). The Blender
// render (prop-shelterCyclope.png, 2x the in-game size) has the footprint centre at
// CYCLOPE_SHELTER.ground. The hut always keeps its roof and walls: the cyclops in his bed is
// drawn over it from frames rendered with the hut as a mask, so they only hold what the opening
// lets you see of him. Frames of CYCLOPE_SHELTER.frame size, cut out of the full image at
// CYCLOPE_SHELTER.crop.

export const CYCLOPE_SHELTER = {
  image: { w: 480, h: 440 },
  ground: { x: 240, y: 300 },
  // filled in by scripts/blender/cyclope_planches.py
  frame: { w: 44, h: 47 },
  crop: { x: 174, y: 273 },
  clips: { assoit: { frames: 24, fps: 8 }, assis: { frames: 38, fps: 6 }, versallonge: { frames: 20, fps: 8 }, allonge: { frames: 25, fps: 8 }, dort: { frames: 8, fps: 6 } },
};

// Shelter size by room in the enclosure: 4x4 tiles drawn in the back corner (x0, y0) from a
// 5-tile side, a little smaller from 4 tiles, none below.
// offset = footprint centre from (x0, y0); radius = obstacle circle (tiles); corners = more
// circles [dx, dy, r] from the centre, so nobody stands in the corners of the square hut
// (the front corner on the +tx side stays free: it is the way round to the opening).
const CORNERS = [[-1.4, -1.4, 0.8], [1.4, -1.4, 0.7], [-1.4, 1.4, 0.7]];
export function cyclopeShelterSize(e) {
  const w = e.x1 - e.x0 + 1, h = e.y1 - e.y0 + 1;
  const k = Math.min(w, h) >= 5 ? 1 : Math.min(w, h) >= 4 ? 0.84 : 0;
  if (!k) return null;
  return {
    scale: 0.5 * k, offset: 1.9 * k, radius: 1.5 * k,
    corners: CORNERS.map(([dx, dy, r]) => [dx * k, dy * k, r * k]),
  };
}

// Where the cyclops (radius r) goes in and comes out: just in front of the opening (+ty side of the hut).
export function shelterDoor(sh, r) {
  return { x: sh.x, y: sh.y + sh.radius + r + 0.05 };
}

// What he does in the bed: sit on the edge a while, or lie down and sleep, then get up
// the way he came (the clips played backwards).
export function restSequence(rng) {
  if (rng() < 0.35) {
    return [
      { clip: 'assoit' },
      { clip: 'assis', repeat: 1 + Math.floor(rng() * 2) },
      { clip: 'assoit', reverse: true },
    ];
  }
  return [
    { clip: 'assoit' },
    { clip: 'versallonge' },
    { clip: 'allonge' },
    { clip: 'dort', repeat: 8 + Math.floor(rng() * 8) },
    { clip: 'allonge', reverse: true },
    { clip: 'versallonge', reverse: true },
    { clip: 'assoit', reverse: true },
  ];
}

// Seconds of strolling before he wants to rest again.
export const nextRestDelay = (rng) => 25 + rng() * 35;

// Sheep in an enclosure holding cyclopes: one per 8 tiles, 2 to 4.
export const SHEEP_RADIUS = 0.4;
export function sheepCount(e) {
  return Math.max(2, Math.min(4, Math.floor(e.area / 8)));
}
