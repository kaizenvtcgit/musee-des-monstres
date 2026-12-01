// The bridges over the enclosures (src/sim/bridge.js), as built in the 3D park (src/render3d/park-scene.js): a
// timber footbridge as parks have them. Its deck of weathered, screwed-down boards (src/assets/3d/tex/bridge-deck*,
// ambientCG Planks040) laid across the way on cross joists and two big beams, a facing board along its free edges;
// railings of square posts with pyramid caps, a broad top rail, a middle rail and a bottom rail, St Andrew's crosses
// between them; under it, stone piers as massive as the enclosure walls' (their stones), a coping stone on top and
// a timber corbel under the beams, down to the ground or the bottom of the basin; at each end a flight of steps on
// two stringers, treads of the deck's boards with closed risers, a railing each side. All the timber in sawn oak
// (bridge-wood*, ambientCG Wood049), its grain along each piece. The pieces are merged by material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance.js';
import { pierTiles } from '../sim/bridge.js';

// Texture coordinates for a box (w, h, d) in its own frame: on each face, metres (`per` for one copy) along the
// face, u along the box's longest side when it lies in that face (the grain of a beam along the beam).
function boxUv(geo, w, h, d, per) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const axis = Math.abs(n.x) > 0.5 ? 0 : Math.abs(n.y) > 0.5 ? 1 : 2;
    const along = [0, 1, 2].filter((a) => a !== axis);
    // u: the long side if it lies in this face, else the first of the two
    const ua = along.includes(long) ? long : along[0], va = along.find((a) => a !== ua);
    uv.setXY(i, p.getComponent(ua) / per, p.getComponent(va) / per);
  }
  return geo;
}

// The bridges of the world in one group. `tex(name, colour?)`: the park's texture loader; `isWater(tx, ty)`: a
// basin tile (its piers go down to `basinBottom`).
export function buildBridges(world, T, { tex, isWater, basinBottom }) {
  const group = new THREE.Group();
  const bridges = [...world.builder.bridges.values()];
  if (!bridges.length) return group;
  const D = BALANCE.bridgeDeckHeight;
  const DECK = 0.08, JOIST = 0.12, BEAM = 0.34, RAIL_H = 1.08, POST = 0.13, STEPS = 12;
  const look = (name, extra) => ({ map: tex(name), normalMap: tex(`${name}-n`, false), roughnessMap: tex(`${name}-r`, false), ...extra });
  const mats = {
    deck: new THREE.MeshStandardMaterial(look('bridge-deck', { color: 0xe0cfb4, roughness: 1 })),
    wood: new THREE.MeshStandardMaterial(look('bridge-wood', { color: 0xc9b6a0, roughness: 1 })),
    dark: new THREE.MeshStandardMaterial(look('bridge-wood', { color: 0x8f7a66, roughness: 1 })), // beams, in shade
    stone: new THREE.MeshStandardMaterial(look('wall', { color: 0xd4cbbd, roughness: 1, roughnessMap: null })),
    coping: new THREE.MeshStandardMaterial(look('wall', { color: 0xa79c8c, roughness: 0.95, roughnessMap: null })),
  };
  const parts = new Map(); // material key -> [geometries]
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  const put = (key, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    e.set(rx, ry, rz, 'YXZ');
    geo.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), one));
    (parts.get(key) ?? parts.set(key, []).get(key)).push(geo);
  };
  // a box w x h x d (its texture in metres: `per` for one copy) at (x, y, z), turned by ry, tilted by rx
  const box = (key, w, h, d, x, y, z, ry = 0, rx = 0, per = 1.2) => put(key, boxUv(new THREE.BoxGeometry(w, h, d), w, h, d, per), x, y, z, rx, ry);
  const cap = (x, y, z) => put('wood', new THREE.ConeGeometry(POST * 0.82, 0.09, 4).rotateY(Math.PI / 4), x, y + 0.045, z);
  const decorAt = (cx, cy) => [...world.builder.enclosures.values()].some((en) => (en.decor ?? []).some((d) => d.tx === cx && d.ty === cy));

  // A railing `len` m long, centred at (x, z), along x (alongX) or z, its floor at y0: posts every half tile with
  // their caps, a broad top rail, a middle and a bottom rail, a St Andrew's cross in each lower panel.
  const railing = (x, z, alongX, len, y0) => {
    const ry = alongX ? 0 : Math.PI / 2;
    const at = (o) => (alongX ? [x + o, z] : [x, z + o]);
    const n = Math.max(1, Math.round(len / (T / 2)));
    for (let i = 0; i <= n; i++) {
      const [px, pz] = at(-len / 2 + (len * i) / n);
      box('wood', POST, RAIL_H, POST, px, y0 + RAIL_H / 2, pz);
      cap(px, y0 + RAIL_H, pz);
    }
    box('wood', len, 0.06, 0.16, x, y0 + RAIL_H - 0.03, z, ry); // the top rail, wide enough to lean on
    box('wood', len, 0.08, 0.06, x, y0 + 0.58, z, ry);
    box('wood', len, 0.08, 0.06, x, y0 + 0.14, z, ry);
    // the crosses between the bottom and the middle rails
    const span = len / n, hgt = 0.58 - 0.14, diag = Math.hypot(span, hgt), tilt = Math.atan2(hgt, span);
    for (let i = 0; i < n; i++) {
      const [cx, cz] = at(-len / 2 + span * (i + 0.5));
      for (const sgn of [-1, 1]) {
        const g = boxUv(new THREE.BoxGeometry(diag - 0.05, 0.05, 0.03), diag, 0.05, 0.03, 1.2).rotateZ(sgn * tilt);
        put('wood', g, cx, y0 + (0.14 + 0.58) / 2, cz, 0, ry);
      }
    }
  };
  const along = (b, cx, cy) => {
    const linked = (x, y) => b.deck.some((c) => c.tx === x && c.ty === y) || b.stairs.some((s) => s.tx === x && s.ty === y);
    return { linked, alongX: linked(cx - 1, cy) || linked(cx + 1, cy) || !(linked(cx, cy - 1) || linked(cx, cy + 1)) };
  };

  for (const b of bridges) {
    for (const { tx: cx, ty: cy } of b.deck) {
      const x = cx * T, z = cy * T;
      const { linked, alongX } = along(b, cx, cy);
      // the boards, across the way (the texture's boards run along u: along z when one walks along x)
      const deck = new THREE.BoxGeometry(T, DECK, T);
      boxUv(deck, alongX ? 0.1 : T, DECK, alongX ? T : 0.1, 1.6);
      put('deck', deck, x, D - DECK / 2, z);
      // cross joists under the boards, and the two big beams under them, along the way
      for (const s of [-1 / 3, 0, 1 / 3]) {
        box('dark', alongX ? 0.1 : T * 0.86, JOIST, alongX ? T * 0.86 : 0.1, alongX ? x + s * T : x, D - DECK - JOIST / 2, alongX ? z : z + s * T);
      }
      for (const s of [-0.34, 0.34]) {
        box('dark', alongX ? T : 0.2, BEAM, alongX ? 0.2 : T, alongX ? x : x + s * T, D - DECK - JOIST - BEAM / 2, alongX ? z + s * T : z);
      }
      // the free sides: a facing board over the joists' ends and a railing
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        if (linked(cx + dx, cy + dy)) continue;
        const sideAlongX = dy !== 0;
        const ex = x + (dx * T) / 2, ez = z + (dy * T) / 2;
        box('wood', sideAlongX ? T + 0.05 : 0.05, DECK + JOIST + 0.06, sideAlongX ? 0.05 : T + 0.05, ex, D - (DECK + JOIST) / 2 - 0.01, ez);
        railing(x + (dx * T) / 2 * 0.93, z + (dy * T) / 2 * 0.93, sideAlongX, T, D);
      }
    }
    // the stone piers, down to the ground or to the bottom of the basin, a coping stone and a corbel on top
    for (const { tx: cx, ty: cy } of pierTiles(b, decorAt)) {
      const x = cx * T, z = cy * T;
      const foot = isWater(cx, cy) ? basinBottom : 0;
      const top = D - DECK - JOIST - BEAM;
      const h = top - 0.36 - foot;
      box('stone', 0.84, h, 0.84, x, foot + h / 2, z, 0, 0, 1.5);
      box('coping', 0.98, 0.14, 0.98, x, foot + h + 0.07, z, 0, 0, 1.5);
      const { alongX } = along(b, cx, cy);
      // the corbel: a short thick beam across, under the two big beams
      box('dark', alongX ? 0.32 : T * 0.92, 0.22, alongX ? T * 0.92 : 0.32, x, top - 0.11, z);
      if (foot === 0) box('coping', 1.04, 0.12, 1.04, x, 0.06, z, 0, 0, 1.5); // its plinth on dry ground
    }
    // the steps: two stringers, treads of the deck's boards with closed risers, a railing each side
    for (const s of b.stairs) {
      const ry = Math.atan2(s.dx, s.dy); // facing up the steps
      const len = Math.hypot(T, D), slope = Math.atan2(D, T);
      for (let i = 0; i < STEPS; i++) {
        const u = -0.5 + (i + 0.5) / STEPS, h = (D * (i + 1)) / STEPS;
        const tx = (s.tx + s.dx * u) * T, tz = (s.ty + s.dy * u) * T;
        const tread = boxUv(new THREE.BoxGeometry(T * 0.84, 0.05, (T / STEPS) * 1.12), T * 0.84, 0.05, 0.1, 1.6);
        put('deck', tread, tx, h - 0.025, tz, 0, ry);
        // the riser under the tread's front
        const back = (T / STEPS) * 0.5;
        put('wood', boxUv(new THREE.BoxGeometry(T * 0.8, D / STEPS, 0.025), T * 0.8, 0.2, 0.025, 1.2), tx - s.dx * back, h - D / STEPS / 2 - 0.025, tz - s.dy * back, 0, ry);
      }
      for (const side of [-1, 1]) {
        const ox = s.dy ? side * T * 0.44 : 0, oz = s.dx ? side * T * 0.44 : 0;
        const cx = s.tx * T + ox, cz = s.ty * T + oz;
        // the stringer, rising toward the deck
        put('dark', boxUv(new THREE.BoxGeometry(0.08, 0.34, len), 0.08, 0.34, len, 1.2), cx, D / 2 - 0.12, cz, -slope, ry);
        // the sloping rails on three posts
        put('wood', boxUv(new THREE.BoxGeometry(0.16, 0.06, len), 0.16, 0.06, len, 1.2), cx, D / 2 + RAIL_H - 0.03, cz, -slope, ry);
        put('wood', boxUv(new THREE.BoxGeometry(0.06, 0.08, len), 0.06, 0.08, len, 1.2), cx, D / 2 + 0.58, cz, -slope, ry);
        for (const u of [-0.45, 0, 0.45]) {
          const h = D * (u + 0.5);
          const px = (s.tx + s.dx * u) * T + ox, pz = (s.ty + s.dy * u) * T + oz;
          box('wood', POST, RAIL_H, POST, px, h + RAIL_H / 2, pz);
          cap(px, h + RAIL_H, pz);
        }
      }
    }
  }
  for (const [key, list] of parts) {
    const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
    for (const g of flat) if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const mesh = new THREE.Mesh(mergeGeometries(flat, false), mats[key]);
    for (const g of [...list, ...flat]) g.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
