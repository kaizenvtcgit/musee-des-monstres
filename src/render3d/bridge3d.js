// The bridges over the enclosures (src/sim/bridge.js), as built in the 3D park (src/render3d/park-scene.js): a
// well-made wooden footbridge. A deck of oak boards laid across the way (with their joints and nails) on joists,
// a facing board along its free edges; railings of posts with caps, balusters and a round handrail; stone piers
// like the posts of the enclosure walls (grey stones, a pale cap) under a crossbeam, down to the bottom of the
// basins; at each end a flight of steps: treads on two sloping stringers, with a handrail each side.
// The pieces are merged by material: a few meshes per bridge.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance.js';
import { pierTiles } from '../sim/bridge.js';

const OAK = ['#a8743f', '#9c6a38', '#b07b45', '#94622f', '#a26f3c', '#8f5f30'];

// A tiny repeatable noise for the grain (deterministic: the same boards every time).
function hash(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

// Boards side by side (columns), the grain along them, dark gaps between them, two nails at each joist.
function boardsCanvas() {
  const S = 512, N = 6, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const w = S / N;
  for (let i = 0; i < N; i++) {
    const x0 = i * w;
    g.fillStyle = OAK[i % OAK.length];
    g.fillRect(x0, 0, w, S);
    // grain: long wavy lines along the board
    for (let k = 0; k < 14; k++) {
      const x = x0 + 4 + hash(i * 31 + k) * (w - 8);
      g.strokeStyle = `rgba(${hash(k + i) > 0.5 ? '60,32,12' : '210,160,100'},${0.12 + hash(k * 7 + i) * 0.18})`;
      g.lineWidth = 0.8 + hash(k * 3 + i) * 1.6;
      g.beginPath();
      for (let y = 0; y <= S; y += 16) g.lineTo(x + Math.sin(y * 0.02 + k + i) * 2.5, y);
      g.stroke();
    }
    // a knot now and then
    if (hash(i * 17) > 0.45) {
      const ky = hash(i * 5) * S, kx = x0 + w * (0.3 + hash(i * 11) * 0.4);
      g.fillStyle = 'rgba(70,38,16,0.55)';
      g.beginPath();
      g.ellipse(kx, ky, 5, 9, 0, 0, Math.PI * 2);
      g.fill();
    }
    // the gap to the next board, a lighter worn edge
    g.fillStyle = 'rgba(25,14,6,0.9)';
    g.fillRect(x0, 0, 3, S);
    g.fillStyle = 'rgba(230,190,140,0.18)';
    g.fillRect(x0 + 3, 0, 2, S);
    // nails over the two joists
    for (const y of [0.2 * S, 0.8 * S]) {
      for (const dx of [0.3, 0.7]) {
        g.fillStyle = 'rgba(30,30,32,0.85)';
        g.beginPath();
        g.arc(x0 + w * dx, y, 2.6, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return c;
}

// Plain oak with its grain along u (beams, posts, rails, treads).
function grainCanvas() {
  const W = 256, H = 64, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#93622f';
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 26; k++) {
    const y = hash(k * 13) * H;
    g.strokeStyle = `rgba(${hash(k) > 0.5 ? '55,30,10' : '200,150,95'},${0.15 + hash(k * 5) * 0.2})`;
    g.lineWidth = 0.6 + hash(k * 9) * 1.4;
    g.beginPath();
    for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x * 0.03 + k) * 1.8);
    g.stroke();
  }
  return c;
}

let shared = null;
// The textures, made once (kept between rebuilds).
function textures() {
  if (shared) return shared;
  const tex = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const across = tex(boardsCanvas()); // boards across a deck running along x
  const along = across.clone(); // and along z: turned a quarter
  along.center.set(0.5, 0.5);
  along.rotation = Math.PI / 2;
  along.needsUpdate = true;
  shared = { across, along, grain: tex(grainCanvas()) };
  return shared;
}

// The bridges of the world in one group. `stoneMap(height)`: the stone texture of the wall posts repeated for a
// pier that tall; `isWater(tx, ty)`: a basin tile (its piers go down to `basinBottom`).
export function buildBridges(world, T, { stoneMap, stoneNormal, isWater, basinBottom }) {
  const group = new THREE.Group();
  const bridges = [...world.builder.bridges.values()];
  if (!bridges.length) return group;
  const D = BALANCE.bridgeDeckHeight;
  const DECK = 0.1, JOIST = 0.24, RAIL_H = 1.05, POST = 0.12, STEPS = 14;
  const tx = textures();
  const mats = {
    boardsX: new THREE.MeshStandardMaterial({ map: tx.across, roughness: 0.82 }),
    boardsZ: new THREE.MeshStandardMaterial({ map: tx.along, roughness: 0.82 }),
    wood: new THREE.MeshStandardMaterial({ map: tx.grain, color: 0xd8c2a8, roughness: 0.78 }),
    beam: new THREE.MeshStandardMaterial({ map: tx.grain, color: 0x8a6a50, roughness: 0.85 }),
    cap: new THREE.MeshStandardMaterial({ color: 0xd7cdbb, roughness: 0.8 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.5, metalness: 0.6 }),
  };
  const parts = new Map(); // material key -> [geometries]
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  const put = (key, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    e.set(rx, ry, rz, 'YXZ');
    geo.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), one));
    (parts.get(key) ?? parts.set(key, []).get(key)).push(geo);
  };
  const box = (key, w, h, d, x, y, z, ry = 0) => put(key, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry);
  const decorAt = (cx, cy) => [...world.builder.enclosures.values()].some((en) => (en.decor ?? []).some((d) => d.tx === cx && d.ty === cy));

  // a railing along one side: `len` m long, centred at (x, z), along x (alongX) or z, its floor at height `y0`
  const railing = (x, z, alongX, len, y0, ends = true) => {
    const ry = alongX ? 0 : Math.PI / 2;
    // posts (at both ends and in the middle), with a small pointed cap
    const posts = ends ? [-0.5, 0, 0.5] : [0];
    for (const s of posts) {
      const px = alongX ? x + s * len : x, pz = alongX ? z : z + s * len;
      box('wood', POST, RAIL_H, POST, px, y0 + RAIL_H / 2, pz);
      put('beam', new THREE.ConeGeometry(POST * 0.85, 0.1, 4), px, y0 + RAIL_H + 0.05, pz, 0, Math.PI / 4);
    }
    // the round handrail on top, a bottom rail
    put('wood', new THREE.CylinderGeometry(0.045, 0.045, len, 10), x, y0 + RAIL_H - 0.02, z, 0, ry, Math.PI / 2);
    box('wood', len, 0.07, 0.06, x, y0 + 0.16, z, ry);
    // balusters between them
    const n = Math.round(len / 0.24);
    for (let i = 1; i < n; i++) {
      if (i === n / 2) continue; // the middle post
      const o = -len / 2 + (len * i) / n;
      box('wood', 0.035, RAIL_H - 0.26, 0.035, alongX ? x + o : x, y0 + 0.2 + (RAIL_H - 0.26) / 2, alongX ? z : z + o);
    }
  };

  for (const b of bridges) {
    const onDeck = (cx, cy) => b.deck.some((c) => c.tx === cx && c.ty === cy);
    const stairAt = (cx, cy) => b.stairs.some((s) => s.tx === cx && s.ty === cy);
    const linked = (cx, cy) => onDeck(cx, cy) || stairAt(cx, cy);
    for (const { tx: cx, ty: cy } of b.deck) {
      const x = cx * T, z = cy * T;
      // which way one walks here: along x if the deck goes on (or meets its stairs) on the x sides
      const alongX = linked(cx - 1, cy) || linked(cx + 1, cy) || !(linked(cx, cy - 1) || linked(cx, cy + 1));
      // the boards, laid across the way
      box(alongX ? 'boardsX' : 'boardsZ', T, DECK, T, x, D - DECK / 2, z);
      // two joists under them, along the way
      for (const s of [-0.3, 0.3]) box('beam', alongX ? T : 0.14, JOIST, alongX ? 0.14 : T, alongX ? x : x + s * T, D - DECK - JOIST / 2, alongX ? z + s * T : z);
      // the free sides: a facing board and a railing
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        if (linked(cx + dx, cy + dy)) continue;
        const sideAlongX = dy !== 0;
        const ex = x + (dx * T) / 2, ez = z + (dy * T) / 2;
        box('beam', sideAlongX ? T + 0.06 : 0.06, JOIST + DECK + 0.04, sideAlongX ? 0.06 : T + 0.06, ex, D - (JOIST + DECK) / 2 + 0.02, ez);
        railing(x + (dx * T) / 2 * 0.92, z + (dy * T) / 2 * 0.92, sideAlongX, T * 0.98, D);
      }
    }
    // the stone piers, down to the ground or the bottom of the basin, under a wooden crossbeam
    for (const { tx: cx, ty: cy } of pierTiles(b, decorAt)) {
      const x = cx * T, z = cy * T;
      const foot = isWater(cx, cy) ? basinBottom : 0;
      const top = D - DECK - JOIST;
      const h = top - 0.28 - foot;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.6, h, 0.6), new THREE.MeshStandardMaterial({ map: stoneMap(h), normalMap: stoneNormal, color: 0xe6dccb, roughness: 0.9 }));
      pier.position.set(x, foot + h / 2, z);
      pier.castShadow = pier.receiveShadow = true;
      group.add(pier);
      box('cap', 0.72, 0.12, 0.72, x, foot + h + 0.06, z); // its pale cap, like the wall posts
      const alongX = linked(cx - 1, cy) || linked(cx + 1, cy) || !(linked(cx, cy - 1) || linked(cx, cy + 1));
      box('beam', alongX ? 0.3 : T * 0.9, 0.16, alongX ? T * 0.9 : 0.3, x, top - 0.08, z); // crossbeam under the joists
      if (foot === 0) box('cap', 0.8, 0.1, 0.8, x, 0.05, z); // a plinth on dry ground
    }
    // the steps: treads on two sloping stringers, a railing each side
    for (const s of b.stairs) {
      const ry = s.dy ? 0 : Math.PI / 2; // treads across the way
      const len = Math.hypot(T, D), slope = Math.atan2(D, T);
      for (let i = 0; i < STEPS; i++) {
        const u = -0.5 + (i + 0.5) / STEPS, h = (D * (i + 1)) / STEPS;
        box('wood', T * 0.8, 0.06, (T / STEPS) * 1.15, (s.tx + s.dx * u) * T, h - 0.03, (s.ty + s.dy * u) * T, ry);
      }
      for (const side of [-1, 1]) {
        const ox = s.dy ? side * T * 0.42 : 0, oz = s.dx ? side * T * 0.42 : 0;
        const cx = s.tx * T + ox, cz = s.ty * T + oz;
        // the stringer, rising towards the deck
        put('beam', new THREE.BoxGeometry(0.08, 0.32, len), cx, D / 2 - 0.12, cz, -slope, Math.atan2(s.dx, s.dy));
        // the sloping handrail on posts
        put('wood', new THREE.CylinderGeometry(0.045, 0.045, len, 10).rotateX(Math.PI / 2), cx, D / 2 + RAIL_H, cz, -slope, Math.atan2(s.dx, s.dy));
        for (const u of [-0.45, 0, 0.45]) {
          const h = D * (u + 0.5);
          const px = (s.tx + s.dx * u) * T + ox, pz = (s.ty + s.dy * u) * T + oz;
          box('wood', POST, RAIL_H, POST, px, h + RAIL_H / 2, pz);
          put('beam', new THREE.ConeGeometry(POST * 0.85, 0.1, 4), px, h + RAIL_H + 0.05, pz, 0, Math.PI / 4);
        }
      }
    }
  }
  for (const [key, list] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(list.map((g) => g.index ? g : g), false), mats[key]);
    for (const g of list) g.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
