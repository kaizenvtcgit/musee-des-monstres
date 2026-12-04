// The park map in 3D (src/sim/parkmap.js): the user's grimoire on its lectern (src/assets/3d/plan-parc.glb.json), its
// page (the mesh Surface_Plan) showing the park drawn into a canvas: the paths, the enclosures in the colour of their
// habitat, the buildings, the Petit Train's track, the entrance, and a red dot where this map stands. Redrawn
// (userData.redraw) when the park changes (ParkScene.syncServices). The same drawing is shown large on its card
// (src/render/ui.js).
import * as THREE from 'three';
import { quarterAngle } from '../sim/facing.js';
import { PARK_MAP_CENTRE, PARK_MAP_MATERIAL } from '../config/services.js';
import { MAP_CELL, ENCLOSURE_CELL, MAP_FAMILIES, parkMapOffset } from '../sim/parkmap.js';

export const MAP_SIZE = 512;
const COLORS = {
  [MAP_CELL.grass]: null, // (the parchment)
  [MAP_CELL.path]: '#a8874f',
  [MAP_CELL.building]: '#6b4f3a',
  [MAP_CELL.entrance]: '#3d2a1c',
  [MAP_CELL.track]: '#555555',
};
const FAMILY_COLORS = { lava: '#c4552d', water: '#4f8fb0', dark: '#6a4f86', forest: '#5f8f45', ice: '#9fc9d8' };
const colorOf = (c) => (c >= ENCLOSURE_CELL ? FAMILY_COLORS[MAP_FAMILIES[c - ENCLOSURE_CELL]] ?? '#7a9a5a' : COLORS[c]);

// Draws the park (map = parkMapCells) on a 2D context of size x size, `here` (tiles, or null) as a red dot; turned
// by `turn` quarter turns (0: north up; on a map facing its path, the way its reader looks goes up).
export function drawParkMap(g, map, here, size = MAP_SIZE, turn = 0) {
  g.fillStyle = '#e9dcb8';
  g.fillRect(0, 0, size, size);
  // a darker edge, as on old paper
  const edge = g.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.72);
  edge.addColorStop(0, 'rgba(120,80,30,0)');
  edge.addColorStop(1, 'rgba(120,80,30,0.35)');
  g.fillStyle = edge;
  g.fillRect(0, 0, size, size);
  g.save();
  g.translate(size / 2, size / 2);
  g.rotate((-turn * Math.PI) / 2);
  g.translate(-size / 2, -size / 2);
  // the part of the park built so far (and round it), square: the whole park when it is all built
  const v = viewOf(map, here);
  const margin = size * 0.06;
  const k = (size - 2 * margin) / v.n;
  const ox = margin - v.x0 * k, oy = margin - v.y0 * k;
  for (let ty = Math.max(0, v.y0); ty < Math.min(map.h, v.y0 + v.n); ty++) {
    for (let tx = Math.max(0, v.x0); tx < Math.min(map.w, v.x0 + v.n); tx++) {
      const col = colorOf(map.cells[ty * map.w + tx]);
      if (!col) continue;
      g.fillStyle = col;
      // (a hair wider: no seams between the tiles)
      g.fillRect(ox + tx * k, oy + ty * k, k + 0.6, k + 0.6);
    }
  }
  // the park's fence (where it is in view)
  g.save();
  g.beginPath();
  g.rect(margin, margin, size - 2 * margin, size - 2 * margin);
  g.clip();
  g.strokeStyle = '#5a3d22';
  g.lineWidth = Math.max(2, size / 200);
  g.strokeRect(ox, oy, map.w * k, map.h * k);
  g.restore();
  if (here) {
    const x = ox + here.x * k + k / 2, y = oy + here.y * k + k / 2, r = Math.max(5, size / 60);
    g.fillStyle = '#c0392b';
    g.strokeStyle = '#fff6e0';
    g.lineWidth = Math.max(2, r / 3);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.strokeStyle = '#c0392b';
    g.beginPath();
    g.arc(x, y, r * 2, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

const MIN_VIEW = 18; // tiles across, at least
const VIEW_MARGIN = 3; // tiles round what is built

// The square of tiles shown: { x0, y0, n } round all that is not grass (and `here`), within the park if it fits.
export function viewOf(map, here) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  };
  for (let i = 0; i < map.cells.length; i++) if (map.cells[i]) add(i % map.w, Math.floor(i / map.w));
  if (here) add(Math.round(here.x), Math.round(here.y));
  if (x0 === Infinity) return { x0: 0, y0: 0, n: Math.max(map.w, map.h) };
  const n = Math.min(Math.max(map.w, map.h), Math.max(MIN_VIEW, x1 - x0 + 1 + 2 * VIEW_MARGIN, y1 - y0 + 1 + 2 * VIEW_MARGIN));
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
  // (kept within the park where it can be)
  const fit = (c, len) => Math.round(Math.max(Math.min(c - n / 2, len - n), Math.min(0, len - n)));
  return { x0: fit(cx, map.w), y0: fit(cy, map.h), n };
}

// The park map `b` (1 tile, facing its path), its page showing `map` (parkMapCells) with `here`.
export function buildParkMap(model, b, T, rot) {
  const inner = model.scene.clone(true);
  inner.position.set(-PARK_MAP_CENTRE.x, 0, -PARK_MAP_CENTRE.z);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MAP_SIZE;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // (glTF's UVs)
  tex.anisotropy = 4;
  inner.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (o.material?.name !== PARK_MAP_MATERIAL) return;
    o.material = o.material.clone();
    o.material.map = tex;
    o.material.color.set(0xffffff);
    o.material.needsUpdate = true;
  });
  const g = new THREE.Group();
  g.add(inner);
  // (on a path, src/sim/pathfurniture.js: at the edge of its tile, the path left free)
  const o = parkMapOffset(b);
  g.position.set((b.x0 + o.dx) * T, 0, (b.y0 + o.dy) * T);
  g.rotation.y = quarterAngle(rot ?? 0);
  g.userData.buildingId = b.id;
  g.userData.canvas = canvas;
  g.userData.redraw = (map, here) => {
    drawParkMap(canvas.getContext('2d'), map, here, MAP_SIZE, rot ?? 0);
    tex.needsUpdate = true;
  };
  return g;
}
