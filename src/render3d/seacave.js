// The kraken's shelter (its family 'water'): a sea cave in a craggy rock rising from the basin, in place of the
// Blender model shelter-water. Sculpted here: a rock (a dome with lumps, its surface broken by noise) with an arch
// cut through its front down into the water, where the kraken swims in; turned into a surface by marching cubes
// (the tables of three.js), then dressed: dark layered sea rock (src/assets/3d/tex/seacave*, ambientCG Rock022)
// mapped from the three sides, wet and darker at the waterline with green algae, dry and paler on top, black
// inside the cave; seaweed hanging at the waterline, barnacles, foam round its foot.
//
// In the model units of the shelters (src/render/shelterpath.js: made for 3 x 3 tiles, 1 unit a tile, the mouth
// toward +z, the water at y = 0), so the kraken's way in (its mouth at z ~ 0.98, deep inside at z ~ 0.08) fits.
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';

// ---- noise (smooth value noise in 3D, 0 .. 1)
function noise3(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const h = (i, j, k) => {
    const n = Math.sin((fx + i) * 127.1 + (fy + j) * 311.7 + (fz + k) * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const sx = x - fx, sy = y - fy, sz = z - fz;
  const u = sx * sx * (3 - 2 * sx), v = sy * sy * (3 - 2 * sy), w = sz * sz * (3 - 2 * sz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v),
    l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
const fbm = (x, y, z) => 0.5 * noise3(x, y, z) + 0.3 * noise3(x * 2.03, y * 2.03, z * 2.03) + 0.2 * noise3(x * 4.1, y * 4.1, z * 4.1);
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

// ---- the shape: a signed distance (negative inside the rock), model units
const LUMPS = [
  [0.95, 0.85, -0.45, 0.6], [-0.9, 0.75, -0.35, 0.62], [0.15, 1.45, -0.25, 0.6], [-0.3, 1.5, 0.45, 0.42],
  [0.35, 1.55, 0.5, 0.38],
  [1.1, 0.25, 0.55, 0.42], [-1.15, 0.3, 0.5, 0.45], [0.55, 1.45, -0.7, 0.32], [-0.2, 0.5, -1.15, 0.6],
];
const MOUTH_HALF = 0.7; // half the arch's width
const MOUTH_SPRING = 0.45; // where the arch's round top starts, above the water (its top at 1.15)
const CAVE_BACK = -0.4; // how far in the cave goes (its back wall)

// the arch through its front: a straight-sided tunnel with a round top, going down into the water
function tunnel(x, y, z) {
  const side = y < MOUTH_SPRING ? Math.abs(x) - MOUTH_HALF : Math.hypot(x, y - MOUTH_SPRING) - MOUTH_HALF;
  return smax(side, CAVE_BACK - z, 0.5);
}

export function caveDistance(x, y, z) {
  // a dome a little longer than wide, its foot below the water
  let d = Math.hypot(x / 1.42, (y - 0.05) / 1.7, (z + 0.05) / 1.36) - 1;
  d *= 1.3;
  d = smin(d, Math.max(Math.hypot(x, z) - 1.32, y - 0.1, -0.9 - y), 0.35);
  for (const [lx, ly, lz, r] of LUMPS) d = smin(d, Math.hypot(x - lx, y - ly, z - lz) - r, 0.3);
  // a broken surface: large bulges and sharp, craggy ridges
  const n = fbm(x * 1.5 + 3, y * 1.5, z * 1.5);
  const ridge = 1 - Math.abs(noise3(x * 4.2, y * 4.2 + 7, z * 4.2) * 2 - 1);
  d += (n - 0.5) * 0.34 + ridge * 0.05;
  // the cave, its walls as rough
  const t = tunnel(x, y, z) + (fbm(x * 2.2, y * 2.2 + 11, z * 2.2) - 0.5) * 0.22;
  d = smax(d, -t, 0.18);
  return Math.max(d, -0.88 - y); // (closed under the water)
}

// ---- marching cubes over that distance
const BOX = { x0: -2.1, x1: 2.1, y0: -0.92, y1: 2.05, z0: -2.0, z1: 2.0 };
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

function surface(f, cell) {
  const nx = Math.ceil((BOX.x1 - BOX.x0) / cell) + 1, ny = Math.ceil((BOX.y1 - BOX.y0) / cell) + 1;
  const nz = Math.ceil((BOX.z1 - BOX.z0) / cell) + 1;
  const val = new Float32Array(nx * ny * nz);
  const at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    val[at(i, j, k)] = f(BOX.x0 + i * cell, BOX.y0 + j * cell, BOX.z0 + k * cell);
  }
  const pos = [];
  const vp = new Array(12);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let idx = 0;
    const v = CORNERS.map(([a, b, c], q) => {
      const s = val[at(i + a, j + b, k + c)];
      if (s < 0) idx |= 1 << q;
      return s;
    });
    const edges = edgeTable[idx];
    if (!edges) continue;
    for (let e = 0; e < 12; e++) {
      if (!(edges & (1 << e))) continue;
      const [p, q] = EDGES[e];
      const t = v[p] / (v[p] - v[q]);
      const A = CORNERS[p], B = CORNERS[q];
      vp[e] = [
        BOX.x0 + (i + A[0] + (B[0] - A[0]) * t) * cell,
        BOX.y0 + (j + A[1] + (B[1] - A[1]) * t) * cell,
        BOX.z0 + (k + A[2] + (B[2] - A[2]) * t) * cell,
      ];
    }
    for (let q = idx * 16; triTable[q] !== -1; q += 3) {
      // (three.js's tables wind the other way round)
      pos.push(...vp[triTable[q]], ...vp[triTable[q + 2]], ...vp[triTable[q + 1]]);
    }
  }
  return new Float32Array(pos);
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The rock's geometry (once): positions, normals from the distance's slope, colours (see the top), no uv.
let caveGeo = null;
export function seaCaveGeometry() {
  if (caveGeo) return caveGeo;
  const pos = surface(caveDistance, 0.06);
  const n = pos.length / 3;
  const nor = new Float32Array(pos.length), col = new Float32Array(pos.length);
  const e = 0.01;
  for (let i = 0; i < n; i++) {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    let gx = caveDistance(x + e, y, z) - caveDistance(x - e, y, z);
    let gy = caveDistance(x, y + e, z) - caveDistance(x, y - e, z);
    let gz = caveDistance(x, y, z + e) - caveDistance(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    nor.set([gx, gy, gz], 3 * i);
    // wet and dark at the waterline, green algae just above it, dry and paler on top, black deep in the cave
    const wet = 1 - 0.45 * (1 - smooth(0.05, 0.45, y));
    const algae = smooth(-0.15, 0.05, y) * (1 - smooth(0.2, 0.5, y)) * (0.4 + 0.6 * fbm(x * 3, y * 3, z * 3));
    const dry = smooth(0.9, 1.6, y) * 0.18 * (0.5 + fbm(x * 2 + 5, y * 2, z * 2));
    const inside = smooth(1.3, 0.2, z) * (1 - smooth(0.0, 0.35, tunnel(x, y, z)));
    const dark = 1 - 0.92 * inside;
    let r = wet * dark * (1 + dry), g = wet * dark * (1 + dry * 0.9), b = wet * dark * (1 + dry * 0.7);
    r *= 1 - 0.45 * algae; g *= 1 + 0.05 * algae; b *= 1 - 0.55 * algae;
    col.set([r, g, b], 3 * i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); // (unused: mapped from the sides)
  g.computeBoundingSphere();
  caveGeo = g;
  return g;
}

// The rock's material: its texture (and relief) mapped from the three sides, `per` model units for one copy.
function rockMaterial(tex, per = 0.9) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xb8b4ac, vertexColors: true, roughness: 1, metalness: 0,
    map: tex('seacave'), normalMap: tex('seacave-n', false), roughnessMap: tex('seacave-r', false),
  });
  const k = (1 / per).toFixed(4);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCavePos;\nvarying vec3 vCaveNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCavePos = position;\nvCaveNor = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vCavePos;
varying vec3 vCaveNor;
uniform mat3 normalMatrix;
vec3 caveW() { vec3 w = pow(abs(normalize(vCaveNor)), vec3(4.0)); return w / (w.x + w.y + w.z); }
vec4 tri(sampler2D t) {
  vec3 w = caveW(); vec3 p = vCavePos * ${k};
  return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
}`)
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  diffuseColor *= tri(map);
#endif`)
      .replace('#include <roughnessmap_fragment>', `
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  roughnessFactor *= tri(roughnessMap).g;
#endif
  // wet rock at the waterline shines a little
  roughnessFactor *= mix(0.55, 1.0, smoothstep(0.0, 0.5, vCavePos.y));`)
      .replace('#include <normal_fragment_maps>', `
#ifdef USE_NORMALMAP
  {
    // each side's relief turned into the rock's frame, then blended (and into the view)
    vec3 n0 = normalize(vCaveNor); vec3 w = caveW(); vec3 p = vCavePos * ${k};
    vec3 a = texture2D(normalMap, p.zy).xyz * 2.0 - 1.0;
    vec3 b = texture2D(normalMap, p.xz).xyz * 2.0 - 1.0;
    vec3 c = texture2D(normalMap, p.xy).xyz * 2.0 - 1.0;
    vec3 na = vec3(0.0, a.y, a.x) * 0.8; vec3 nb = vec3(b.x, 0.0, b.y) * 0.8; vec3 nc = vec3(c.x, c.y, 0.0) * 0.8;
    vec3 obj = normalize(n0 + na * w.x + nb * w.y + nc * w.z);
    normal = normalize(normalMatrix * obj);
  }
#endif`);
  };
  m.customProgramCacheKey = () => `seacave-${k}`;
  return m;
}

// Points on the rock where `keep(p, n)` (position, normal), as many as asked, area for area (seeded).
function scatter(geo, count, keep, seed) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const tri = pos.count / 3;
  const areas = new Float32Array(tri);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let total = 0;
  for (let t = 0; t < tri; t++) {
    a.fromBufferAttribute(pos, 3 * t); b.fromBufferAttribute(pos, 3 * t + 1); c.fromBufferAttribute(pos, 3 * t + 2);
    total += b.sub(a).cross(c.sub(a)).length() / 2;
    areas[t] = total;
  }
  let s = seed;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const r = rng() * total;
    let lo = 0, hi = tri - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (areas[mid] < r) lo = mid + 1; else hi = mid; }
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    a.fromBufferAttribute(pos, 3 * lo); b.fromBufferAttribute(pos, 3 * lo + 1); c.fromBufferAttribute(pos, 3 * lo + 2);
    const p = a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v);
    const n = new THREE.Vector3().fromBufferAttribute(nor, 3 * lo);
    if (keep(p, n)) out.push({ p, n, r: rng(), r2: rng() });
  }
  return out;
}

const outside = (p) => tunnel(p.x, p.y, p.z) > 0.12 || p.z > 1.3;

// Seaweed hanging at the waterline: cards (src/assets/3d/tex/seacave-kelp.webp) flat against the rock, hanging
// from just above the water down into it.
function seaweed(geo, tex) {
  const spots = scatter(geo, 90, (p, n) => p.y > 0.02 && p.y < 0.3 && n.y < 0.45 && n.y > -0.4 && outside(p), 7);
  const card = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex('seacave-kelp'), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.45, color: 0x8a7a52 });
  const mesh = new THREE.InstancedMesh(card, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), out = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(({ p, n, r, r2 }, i) => {
    // the card's face along the rock (its normal the rock's, flattened), hanging straight down
    out.set(n.x, 0, n.z).normalize();
    const side = new THREE.Vector3().crossVectors(up, out).normalize();
    m.makeBasis(side, up, out);
    q.setFromRotationMatrix(m);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.05 + r * 0.08));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (r2 - 0.5) * 0.5));
    const w = 0.14 + r2 * 0.12;
    m.compose(p.clone().addScaledVector(out, 0.012), q, new THREE.Vector3(w, w * 1.5, 1));
    mesh.setMatrixAt(i, m);
  });
  mesh.name = 'Algues';
  return mesh;
}

// Barnacles and small shells crowding the rock about the waterline (pale, flattened little domes).
function barnacles(geo) {
  const spots = scatter(geo, 900, (p, n) => p.y > -0.04 && p.y < 0.32 && outside(p) && n.y > -0.3, 13);
  const dome = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x9c968a, roughness: 0.9 });
  const mesh = new THREE.InstancedMesh(dome, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  spots.forEach(({ p, n, r, r2 }, i) => {
    q.setFromUnitVectors(up, n);
    const s = 0.005 + r * 0.009;
    m.compose(p, q, new THREE.Vector3(s, s * 0.55, s));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setRGB(0.6 + r2 * 0.35, 0.58 + r2 * 0.32, 0.52 + r2 * 0.3));
  });
  mesh.name = 'Coquillages';
  mesh.castShadow = false;
  return mesh;
}

const FOAM_Y = 0.03; // just over the water's surface (its waves)

// Foam round the rock's foot on the water: a ribbon along where the rock meets the surface, white at the rock,
// fading outward (and broken up).
function foam() {
  const ring = [];
  const N = 160;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const dx = Math.sin(a), dz = Math.cos(a);
    // from behind the cave's back, outward, the first point out of the rock (inside the cave, its back wall)
    let r = 0;
    while (r < 2.4 && caveDistance(dx * r, 0.02, -0.9 + dz * r) < 0) r += 0.01;
    ring.push([dx * r, -0.9 + dz * r, dx, dz]);
  }
  const pos = [], col = [], idx = [];
  ring.forEach(([x, z, dx, dz], i) => {
    const wide = 0.12 + 0.16 * noise3(i * 0.3, 1, 2);
    pos.push(x - dx * 0.03, FOAM_Y, z - dz * 0.03, x + dx * wide, FOAM_Y, z + dz * wide);
    const a = 0.55 + 0.4 * noise3(i * 0.7, 3, 4);
    col.push(1, 1, 1, a, 1, 1, 1, 0);
    const j = (i + 1) % N;
    idx.push(2 * i, 2 * j, 2 * i + 1, 2 * j, 2 * j + 1, 2 * i + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  mesh.name = 'Ecume';
  mesh.renderOrder = 10; // (over the water, drawn after it)
  return mesh;
}

// The whole sea cave (a new group each time; its geometry made once), `tex(name, colour?)`: the park's textures.
let parts = null;
export function seaCave(tex) {
  if (!parts) {
    const geo = seaCaveGeometry();
    parts = { rock: rockMaterial(tex), weed: seaweed(geo, tex), shells: barnacles(geo), foam: foam() };
  }
  const group = new THREE.Group();
  const rock = new THREE.Mesh(seaCaveGeometry(), parts.rock);
  rock.castShadow = rock.receiveShadow = true;
  rock.name = 'Roche';
  group.add(rock, parts.weed.clone(), parts.shells.clone(), parts.foam.clone());
  group.name = 'shelter-water';
  return group;
}

