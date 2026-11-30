// The information lecterns (src/sim/lectern.js) in the 3D park (src/render3d/park-scene.js): the model given by the
// player (src/assets/3d/lectern.glb.json, from models/lectern/lod0.glb: a dark metal museum lectern, 0.6 m wide,
// 1.25 m tall, its sloping top toward +z) and, on that top, a sign drawn here: a band of the habitat's colour with
// the monster's name, its picture and a few facts. Redrawn when the monster of the enclosure changes.
import * as THREE from 'three';
import { t } from '../i18n/index.js';
import { SPECIES, offeredHabitatsOfFamily } from '../config/species.js';

export const LECTERN_WIDTH = 0.6; // m
// The sloping top of the model (in metres, the model standing on y = 0, centred): its middle, its tilt (its
// normal is (0, 0.5, 0.87): 60 degrees from the ground) and the size of its plate inside the frame.
const TOP = { y: 1.066, z: 0.01, tilt: -Math.PI / 6, w: 0.54, h: 0.36 };
const W = 512, H = Math.round((W * TOP.h) / TOP.w);

// The colour of each family of habitats, for the band of the sign.
export const HABITAT_COLORS = { lava: '#b4441c', water: '#1f6d9c', dark: '#56407a', forest: '#3c7436', ice: '#4f9bbd' };

// What the sign of a lectern shows: the species presented (or null) gives its text.
export function signInfo(speciesId) {
  if (!speciesId || !SPECIES[speciesId]) return { key: 'empty', title: t('lectern.soon'), color: '#5b5b63', lines: [] };
  const fam = SPECIES[speciesId].habitat;
  return {
    key: speciesId,
    title: t(`species.${speciesId}`),
    subtitle: offeredHabitatsOfFamily(fam).map((h) => t(`habitat.${h}`)).join(' · '),
    color: HABITAT_COLORS[fam] ?? '#5b5b63',
    lines: ['size', 'weight', 'dietShort'].map((f) => [t(`lectern.${f === 'dietShort' ? 'diet' : f}`), t(`lectern.${speciesId}.${f}`)]),
  };
}

// Words of `text` in lines no wider than `max` pixels.
function wrap(g, text, max) {
  const out = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > max && line) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

// Draws a sign into its canvas: `portrait` an image of the monster (or null while it is being made).
export function drawSign(sign, info, portrait) {
  const g = sign.canvas.getContext('2d');
  // a pale enamelled plate, a thin dark border
  g.fillStyle = '#efe9dc';
  g.fillRect(0, 0, W, H);
  g.fillStyle = info.color;
  g.fillRect(0, 0, W, 78);
  g.fillStyle = '#fff';
  g.font = 'bold 40px Georgia, serif';
  g.textBaseline = 'middle';
  g.fillText(info.title, 22, info.subtitle ? 32 : 39, W - 44);
  if (info.subtitle) {
    g.font = 'italic 21px Georgia, serif';
    g.fillText(info.subtitle, 24, 62, W - 48);
  }
  const textX = portrait ? 200 : 26;
  if (portrait) {
    g.fillStyle = '#ffffff';
    g.fillRect(20, 96, 164, 164);
    g.drawImage(portrait, 22, 98, 160, 160);
  }
  g.fillStyle = '#2b2a27';
  let y = 108;
  for (const [label, value] of info.lines) {
    g.font = 'bold 21px Arial, sans-serif';
    g.fillText(label.toUpperCase(), textX, y);
    y += 27;
    g.font = '27px Arial, sans-serif';
    for (const l of wrap(g, value, W - textX - 18).slice(0, 2)) { g.fillText(l, textX, y); y += 29; }
    y += 9;
  }
  g.strokeStyle = '#3a3a40';
  g.lineWidth = 6;
  g.strokeRect(3, 3, W - 6, H - 6);
  sign.texture.needsUpdate = true;
}

// A new sign, its plate on the top of a lectern standing at the origin facing +z: { group, canvas, texture, key }.
export function makeSign() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(TOP.w, TOP.h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55 }));
  plate.rotation.x = TOP.tilt;
  // just above the metal, along its normal
  plate.position.set(0, TOP.y + 0.5 * 0.004, TOP.z + 0.87 * 0.004);
  plate.receiveShadow = true;
  const group = new THREE.Group();
  group.add(plate);
  return { group, canvas, texture, key: null };
}

// The images of the monsters for the signs (from data URLs), loaded once: the image, or null while loading.
const images = new Map();
export function imageOf(url) {
  if (!url) return null;
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    images.set(url, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}
