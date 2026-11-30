// The chain of the kraken's winch (src/render3d/feeding3d.js), link by link, in the frame of the winch's frame (Bati,
// measured on models/feeding): a chain of fixed length, one end made fast to the drum, the other to the basket.
// From the basket up: it hangs from Sortie_Chaine, goes round the pulley (Poulie_Mobile) at the end of the beam, runs
// on the top of the beam, over a small guide sheave on top of the mast, down just behind the mast to the front of
// the drum, and is wound round the drum, turn after turn, side by side. When the basket goes down, the drum pays out
// chain: every link slides along that way (none is stretched), the coil on the drum gets shorter, and the drum and
// both wheels turn just as fast as the chain runs over them.
import * as THREE from 'three';

// the coil: radius of the links' middles, first turn at x0 (by the flange), one turn `pitch` from the next (a
// spiral groove in the drum keeps them apart, so that the coil is seen to grow and shrink)
export const DRUM = { y: 0.43, z: -0.08, r: 0.172, x0: -0.215, pitch: 0.058 };
export const GUIDE = { y: 1.457, z: 0.175, r: 0.06 }; // the guide sheave on top of the mast (the chain's radius round it)
export const PULLEY = { y: 1.425, z: 0.913, r: 0.092 }; // Poulie_Mobile, the chain in its groove
export const LINK = 0.032; // from one link to the next
const HOOK = 0.03; // from the basket's ring to the middle of the last link
const SPARE_TURNS = 1.25; // turns left on the drum when the basket is at its lowest
const CIRC = 2 * Math.PI * DRUM.r;

// The fixed part of the way, from Sortie_Chaine back to the foot of the guide sheave (x = 0): an arc-length curve.
function fixedWay() {
  const pts = [];
  // round a wheel c from angle a0 to a1 (0: toward -z, PI/2: up, PI: toward +z)
  const arc = (c, a0, a1, n = 10) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push(new THREE.Vector3(0, c.y + c.r * Math.sin(a), c.z - c.r * Math.cos(a)));
    }
  };
  arc(PULLEY, Math.PI, Math.PI / 2);
  const n = 16;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    pts.push(new THREE.Vector3(0, PULLEY.y + PULLEY.r + (GUIDE.y + GUIDE.r - PULLEY.y - PULLEY.r) * f, PULLEY.z + (GUIDE.z - PULLEY.z) * f));
  }
  arc(GUIDE, Math.PI / 2, 0);
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

// The chain for a basket going down at most `maxOut` (m, in the model's frame): its links' count and a function
// placing them for `out` m of chain paid out under the pulley. place(out, cb) calls cb(i, position, tangent) for
// each link i (0: the one on the basket), tangent along the chain toward the drum.
export function winchChain(maxOut) {
  const way = fixedWay();
  const F = way.getLength();
  const exit = new THREE.Vector3(0, PULLEY.y, PULLEY.z + PULLEY.r);
  const foot = new THREE.Vector3(0, GUIDE.y, GUIDE.z - GUIDE.r); // where the chain leaves the guide sheave, going down
  const climb = foot.y - DRUM.y; // from the drum's front up to the guide (about: the chain leaves it a little aside)
  const total = maxOut + F + climb + SPARE_TURNS * CIRC;
  const count = Math.floor((total - HOOK) / LINK);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), leave = new THREE.Vector3();

  // the chain `out` paid out; link at s (m from the basket's ring) -> p, its tangent -> q
  function at(s, out, wound) {
    if (s <= out) { // hanging under the pulley
      p.set(0, exit.y - out + s, exit.z);
      q.set(0, 1, 0);
      return;
    }
    s -= out;
    if (s <= F) { // round the pulley, on the beam, over the guide sheave
      const u = s / F;
      way.getPointAt(u, p);
      way.getTangentAt(u, q);
      return;
    }
    s -= F;
    // the coil on the drum: its last turn (where the chain leaves) at x = x0 + wound / CIRC * pitch
    leave.set(DRUM.x0 + (wound / CIRC) * DRUM.pitch, DRUM.y, DRUM.z + DRUM.r);
    const straight = foot.distanceTo(leave);
    if (s <= straight) { // down behind the mast to the front of the drum
      q.subVectors(leave, foot).normalize();
      p.copy(foot).addScaledVector(q, s);
      return;
    }
    // on the drum, s along the coil from where it leaves: going back round the drum (down its front, under it...)
    const u = s - straight;
    const b = -u / DRUM.r;
    const x = DRUM.x0 + ((wound - u) / CIRC) * DRUM.pitch;
    p.set(x, DRUM.y + DRUM.r * Math.sin(b), DRUM.z + DRUM.r * Math.cos(b));
    q.set(-DRUM.pitch / CIRC, -Math.cos(b), Math.sin(b)).normalize();
  }

  function place(out, cb) {
    // what is left wound on the drum (the climb's length depends on where the coil ends: two passes are enough)
    let wound = total - out - F - climb;
    for (let k = 0; k < 2; k++) {
      const end = new THREE.Vector3(DRUM.x0 + (wound / CIRC) * DRUM.pitch, DRUM.y, DRUM.z + DRUM.r);
      wound = total - out - F - foot.distanceTo(end);
    }
    for (let i = 0; i < count; i++) {
      at(HOOK + i * LINK, out, wound);
      cb(i, p, q);
    }
    return wound;
  }
  return { count, place, total };
}

// The chain as one instanced mesh of oval links (`material`), every other one turned a quarter round the chain, and
// its update(out). The drum (`drum`) and the wheels (`pulley`, the guide sheave made here with `metal`) turn with it.
export function buildWinchChain(material, metal, maxOut, { drum, pulley } = {}) {
  const group = new THREE.Group();
  const chain = winchChain(maxOut);
  const link = new THREE.TorusGeometry(0.0125, 0.0042, 5, 10);
  link.scale(1, 1.6, 1); // an oval link along y
  const links = new THREE.InstancedMesh(link, material, chain.count);
  links.name = 'Chaine_Treuil';
  links.frustumCulled = false; // it moves: its bounds would have to be recomputed each time
  group.add(links);

  // the guide sheave: a wheel between two cheeks on the top of the mast, turning round x
  const sheave = new THREE.Mesh(new THREE.CylinderGeometry(GUIDE.r - 0.008, GUIDE.r - 0.008, 0.034, 20).rotateZ(Math.PI / 2), metal);
  sheave.position.set(0, GUIDE.y, GUIDE.z);
  for (const x of [-0.03, 0.03]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.1, 0.13), metal);
    c.position.set(x, GUIDE.y - 0.01, GUIDE.z + 0.02);
    group.add(c);
  }
  group.add(sheave);
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.userData.ownGeometry = true;
  });

  const drumRest = drum ? drum.rotation.x : 0, pulleyRest = pulley ? pulley.rotation.x : 0;
  const m = new THREE.Matrix4(), side = new THREE.Vector3(), fwd = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  const twist = new THREE.Matrix4();
  const quarter = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  let shown = null;
  function update(out) {
    if (out === shown) return; // (called every frame: nothing to do while the chain stands still)
    shown = out;
    chain.place(out, (i, p, q) => {
      // the link's plane holds the chain and the drum's axis (x): flat on the drum; every other one edge-on
      side.copy(X).addScaledVector(q, -X.dot(q)).normalize();
      fwd.crossVectors(side, q);
      m.makeBasis(side, q, fwd);
      if (i % 2) m.multiply(twist.copy(quarter));
      m.setPosition(p);
      links.setMatrixAt(i, m);
    });
    links.instanceMatrix.needsUpdate = true;
    // paying out: the drum's front goes up (its top away from the water), both wheels' tops toward the water
    if (drum) drum.rotation.x = drumRest - out / DRUM.r;
    if (pulley) pulley.rotation.x = pulleyRest + out / PULLEY.r;
    sheave.rotation.x = out / (GUIDE.r - 0.008);
  }
  return { group, update, count: chain.count };
}
