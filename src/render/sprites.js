import { CYCLOPE_SHELTER } from './cyclope.js';
import { NAP_CLIPS, CERBERE_SHELTER } from './cerbere.js';

// Realistic monster images (prepared with scripts/prepare_sprite.py).
// Every PNG in src/assets/sprites is picked up: "<speciesId>.png" and "<speciesId>-rare.png".
const files = import.meta.glob('../assets/sprites/*.png', { eager: true, query: '?url', import: 'default' });

export const SPRITE_URLS = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.split('/').pop().replace('.png', ''), url]),
);

// Display scale of a 256 px sprite, per species (how big the monster looks on the map).
export const SPRITE_SCALE = { dragonnet: 0.42, kraken: 0.4, spectre: 0.38, golem: 0.36, yeti: 0.38 };

// Tint used for a rare monster when only the normal image exists.
export const RARE_FALLBACK_TINT = 0xffd36b;

// Realistic ground tiles and buildings rendered in Blender (2x the in-game size).
// Their file name is the procedural texture key they replace: tile-grass.png, bld-snack.png...
const decor = import.meta.glob(['../assets/tiles/*.png', '../assets/buildings/*.png'], { eager: true, query: '?url', import: 'default' });
export const DECOR_URLS = Object.fromEntries(
  Object.entries(decor).map(([path, url]) => [path.split('/').pop().replace('.png', ''), url]),
);

// Animated 3D models: horizontal strips of 256 px frames, "<speciesId>-<walk|idle>-d<0..7>.png"
// (and other clips, e.g. the naps of cerberus: src/render/cerbere.js).
const animFiles = import.meta.glob('../assets/anims/*.png', { eager: true, query: '?url', import: 'default' });
export const ANIM_URLS = Object.fromEntries(
  Object.entries(animFiles).map(([path, url]) => [path.split('/').pop().replace('.png', ''), url]),
);
// Playback speed of each animation (frames per second of the sampled strip).
const ANIM_FPS = { walk: 8, idle: 3 };

// Animated props rendered in Blender (2x the in-game size): horizontal strips of PROP_FRAME frames,
// "<prop>-<state>.png" in src/assets/propanims. A strip of a single frame is a still image.
const propFiles = import.meta.glob('../assets/propanims/*.png', { eager: true, query: '?url', import: 'default' });
export const PROP_ANIM_URLS = Object.fromEntries(
  Object.entries(propFiles).map(([path, url]) => [path.split('/').pop().replace('.png', ''), url]),
);
export const PROP_FRAME = { width: 192, height: 224 };
// Playback of each prop strip: frames per second, and whether it loops.
const PROP_ANIMS = {
  'vasque-idle': { fps: 3, repeat: -1 },
  'vasque-activation': { fps: 4, repeat: 0 },
  'vasque-absorption': { fps: 3, repeat: 0 },
};

// The cyclops in his bed, drawn over the cut-away shelter (src/render/cyclope.js):
// grids of frames "<clip>.png" in src/assets/abri-cyclope.
const cyShelterFiles = import.meta.glob('../assets/abri-cyclope/*.png', { eager: true, query: '?url', import: 'default' });
export const CY_SHELTER_URLS = Object.fromEntries(
  Object.entries(cyShelterFiles).map(([path, url]) => [path.split('/').pop().replace('.png', ''), url]),
);

// Cerberus in his kennel (src/render/cerbere.js): grids of frames "<clip>.png" in src/assets/niche-cerbere.
const cbKennelFiles = import.meta.glob('../assets/niche-cerbere/*.png', { eager: true, query: '?url', import: 'default' });
export const CB_KENNEL_URLS = Object.fromEntries(
  Object.entries(cbKennelFiles).map(([path, url]) => [path.split('/').pop().replace('.png', ''), url]),
);

export function preloadSprites(scene) {
  for (const [name, url] of Object.entries(SPRITE_URLS)) scene.load.image(`real-${name}`, url);
  for (const [name, url] of Object.entries(DECOR_URLS)) scene.load.image(`img-${name}`, url);
  for (const [name, url] of Object.entries(ANIM_URLS)) {
    scene.load.spritesheet(`anim-${name}`, url, { frameWidth: 256, frameHeight: 256 });
  }
  for (const [name, url] of Object.entries(PROP_ANIM_URLS)) {
    scene.load.spritesheet(`prop-${name}`, url, { frameWidth: PROP_FRAME.width, frameHeight: PROP_FRAME.height });
  }
  for (const [name, url] of Object.entries(CY_SHELTER_URLS)) {
    scene.load.spritesheet(`cyabri-${name}`, url, { frameWidth: CYCLOPE_SHELTER.frame.w, frameHeight: CYCLOPE_SHELTER.frame.h });
  }
  for (const [name, url] of Object.entries(CB_KENNEL_URLS)) {
    scene.load.spritesheet(`cbniche-${name}`, url, { frameWidth: CERBERE_SHELTER.frame.w, frameHeight: CERBERE_SHELTER.frame.h });
  }
}

// Called once after loading: one looping Phaser animation per strip (same key as the strip).
export function createAnimations(scene) {
  for (const name of Object.keys(ANIM_URLS)) {
    const kind = name.split('-').at(-2);
    if (scene.anims.exists(name)) continue;
    const nap = NAP_CLIPS[kind];
    scene.anims.create({
      key: name,
      frames: scene.anims.generateFrameNumbers(`anim-${name}`),
      frameRate: nap ? nap.fps : ANIM_FPS[kind] ?? ANIM_FPS.idle,
      repeat: nap ? nap.repeat : -1,
    });
  }
  for (const [name, def] of Object.entries(PROP_ANIMS)) {
    if (scene.anims.exists(name) || !scene.textures.exists(`prop-${name}`)) continue;
    scene.anims.create({ key: name, frames: scene.anims.generateFrameNumbers(`prop-${name}`), frameRate: def.fps, repeat: def.repeat });
  }
  // each bed clip also exists played backwards ("<clip>-rev"): getting up the way he lay down
  for (const [name, def] of Object.entries(CYCLOPE_SHELTER.clips)) {
    const tex = `cyabri-${name}`;
    if (!scene.textures.exists(tex) || scene.anims.exists(tex)) continue;
    const frames = scene.anims.generateFrameNumbers(tex, { start: 0, end: def.frames - 1 });
    scene.anims.create({ key: tex, frames, frameRate: def.fps, repeat: 0 });
    scene.anims.create({ key: `${tex}-rev`, frames: [...frames].reverse(), frameRate: def.fps, repeat: 0 });
  }
  for (const [name, def] of Object.entries(CERBERE_SHELTER.clips)) {
    const tex = `cbniche-${name}`;
    if (!scene.textures.exists(tex) || scene.anims.exists(tex)) continue;
    const frames = scene.anims.generateFrameNumbers(tex, { start: 0, end: def.frames - 1 });
    scene.anims.create({ key: tex, frames, frameRate: def.fps, repeat: 0 });
  }
}

export function hasAnimation(scene, speciesId) {
  return scene.anims.exists(`${speciesId}-walk-d0`) && scene.anims.exists(`${speciesId}-idle-d0`);
}

// The realistic version of a procedural texture key if one was loaded, else the key itself.
// Buildings are looked up as "bld-<type>".
export function realKey(scene, key) {
  if (scene.textures.exists(`img-${key}`)) return `img-${key}`;
  if (scene.textures.exists(`img-bld-${key}`)) return `img-bld-${key}`;
  return key;
}

// 3D models rendered in Blender in 8 directions: "<speciesId>-d0.png" ... "-d7.png" (256 px, 2x scale,
// feet centre 40 px above the bottom). d0 faces +ty (screen bottom-left), each next one turns 45 deg.
export const DIRECTIONAL_SCALE = 0.5;
export const DIRECTIONAL_ORIGIN_Y = 216 / 256;
// Species rendered with their ground point elsewhere (pixel row in the 256 px frame).
const DIRECTIONAL_ORIGIN = { cerbere: 206 };
export const directionalOriginY = (speciesId) => (DIRECTIONAL_ORIGIN[speciesId] ?? 216) / 256;

// Direction index 0..7 for a movement (dx, dy) in tile units.
export function directionIndex(dx, dy) {
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((Math.round(deg / 45) % 8) + 8) % 8;
}

// Which texture to draw a monster with: { key, tint, real, scale, directional }.
export function resolveMonsterTexture(scene, monster, dir = 0) {
  const base = monster.speciesId;
  const has = (k) => scene.textures.exists(`real-${k}`);
  if (has(`${base}-d0`)) {
    const rareDir = monster.rare && has(`${base}-rare-d0`);
    return {
      key: `real-${base}${rareDir ? '-rare' : ''}-d${dir}`,
      tint: monster.rare && !rareDir ? RARE_FALLBACK_TINT : null,
      real: true,
      directional: true,
      scale: DIRECTIONAL_SCALE,
    };
  }
  if (monster.rare && has(`${base}-rare`)) return { key: `real-${base}-rare`, tint: null, real: true, scale: SPRITE_SCALE[base] };
  if (has(base)) {
    return { key: `real-${base}`, tint: monster.rare ? RARE_FALLBACK_TINT : null, real: true, scale: SPRITE_SCALE[base] };
  }
  return { key: `monster-${base}${monster.rare ? '-rare' : ''}`, tint: null, real: false, scale: 1 };
}
