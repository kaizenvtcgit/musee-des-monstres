// The water around a kraken in its pool, moved by what its body does (in the 3D view; its body: park-scene.js).
// Only its head (the mantle) rises above the surface; its tentacles move under it. So the water answers them:
// - waves lapping around its head, more often when it moves;
// - a wake when it swims: rings left behind, foam and spray at its front;
// - rings over a tentacle moving close under the surface, the stronger the closer and faster; a tentacle sweeping
//   up near the surface throws a splash (when it wiggles them, when it threatens);
// - rings when its head rises or sinks (its breathing, waking up);
// - bubbles popping at the surface while it sleeps.
// Rings and foam: flat quads on the surface drawn by a shader (one instanced mesh); spray: falling drops (points).
import * as THREE from 'three';

const SURFACE = -0.12; // the water surface (src/render3d/park-scene.js, buildGround)
const RING_MAX = 96, DROP_MAX = 360;
// a tentacle closer than this under the surface (m) stirs it (its tips rest on the bottom, ~0.8 m down, and rise to
// ~0.5 m when it wiggles them or swims)
const NEAR = 1.0;
// how often the water laps around its head (seconds), by what it does: calm asleep, busy when it moves
// how much the tentacles stir it, by what it does: a wiggle is made to be seen; when it swims, its wake already
// shows it
const STIR = { wiggle: 2.6, walk: 0.45, default: 1 };
const LAP = { walk: [0.35, 0.55], wiggle: [0.45, 0.7], sleep: [1.8, 2.6], default: [1.0, 1.6] };

const RING_VERTEX = /* glsl */ `
attribute vec4 aRing; // age 0..1, strength, start radius (fraction of the end one), kind (0 ring, 1 foam)
attribute float aSeed;
varying vec2 vUv;
varying vec4 vRing;
varying float vSeed;
void main() {
  vUv = uv;
  vRing = aRing;
  vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const RING_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vRing;
varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float age = vRing.x;
  if (age >= 1.0) discard;
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  // broken up around the ring (by its direction: no seam), and by small foam bubbles
  vec2 dir = c / max(r * 0.5, 1e-4);
  float n = noise(dir * 1.6 + vSeed) * 0.6 + noise(c * 22.0 + vSeed * 7.0) * 0.4;
  float fade = pow(1.0 - age, 1.4) * vRing.y;
  float a;
  if (vRing.w > 0.5) {
    // foam: a patch spreading and dissolving into specks
    float front = mix(vRing.z, 1.0, 1.0 - (1.0 - age) * (1.0 - age));
    a = smoothstep(front, front * 0.4, r) * smoothstep(0.25 + age * 0.5, 0.75, n + 0.25);
  } else {
    float front = mix(vRing.z, 1.0, 1.0 - (1.0 - age) * (1.0 - age));
    float w = 0.04 + 0.1 * age;
    float ring = exp(-pow((r - front) / w, 2.0));
    // a second, fainter ring following it
    float back = front - 0.18 - age * 0.1;
    ring += 0.3 * exp(-pow((r - back) / (w * 1.3), 2.0)) * step(0.05, back);
    a = ring * (0.55 + 0.6 * n);
  }
  a *= fade;
  gl_FragColor = vec4(vec3(0.88, 0.96, 1.0), clamp(a, 0.0, 0.9));
}`;

const DROP_VERTEX = /* glsl */ `
attribute float aAge;
attribute float aSize;
uniform float uScale;
varying float vAge;
void main() {
  vAge = aAge;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aAge >= 1.0 ? 0.0 : aSize * uScale / -mv.z;
}`;
const DROP_FRAGMENT = /* glsl */ `
varying float vAge;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = smoothstep(1.0, 0.45, d) * (1.0 - vAge * vAge) * 0.85;
  gl_FragColor = vec4(mix(vec3(0.95, 0.99, 1.0), vec3(0.7, 0.85, 0.92), d), a);
}`;

const rand = (a, b) => a + Math.random() * (b - a);

export class KrakenWater {
  // `parent`: the scene; `k`: the kraken's size (1: 2.4 m tall).
  constructor(parent, k = 1) {
    this.k = k;
    this.group = new THREE.Group();
    parent.add(this.group);

    // rings and foam on the surface
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.ringAttr = new THREE.InstancedBufferAttribute(new Float32Array(RING_MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.seedAttr = new THREE.InstancedBufferAttribute(new Float32Array(RING_MAX), 1);
    for (let i = 0; i < RING_MAX; i++) { this.ringAttr.array[i * 4] = 1; this.seedAttr.array[i] = Math.random() * 100; }
    geo.setAttribute('aRing', this.ringAttr);
    geo.setAttribute('aSeed', this.seedAttr);
    const mat = new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, transparent: true, depthWrite: false,
    });
    this.rings = new THREE.InstancedMesh(geo, mat, RING_MAX);
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 3; // over the water
    this.group.add(this.rings);
    this.ring = Array.from({ length: RING_MAX }, () => ({ t: 0, life: 1, alive: false }));
    this.nextRing = 0;

    // spray
    const dg = new THREE.BufferGeometry();
    const attr = (n) => new THREE.BufferAttribute(new Float32Array(DROP_MAX * n), n).setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('position', attr(3));
    dg.setAttribute('aAge', attr(1));
    dg.setAttribute('aSize', attr(1));
    dg.attributes.aAge.array.fill(1);
    const dm = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } }, vertexShader: DROP_VERTEX, fragmentShader: DROP_FRAGMENT, transparent: true, depthWrite: false,
    });
    this.drops = new THREE.Points(dg, dm);
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 4;
    const size = new THREE.Vector2();
    this.drops.onBeforeRender = (renderer, scene, camera) => {
      dm.uniforms.uScale.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    };
    this.group.add(this.drops);
    this.drop = { vel: new Float32Array(DROP_MAX * 3), t: new Float32Array(DROP_MAX), life: new Float32Array(DROP_MAX).fill(1), next: 0 };

    this.m = new THREE.Matrix4();
    this.v = new THREE.Vector3();
    this.u = new THREE.Vector3();
    this.lap = rand(0.3, 1);
    this.bubble = 0;
    this.points = null; // the tentacle points followed: { a (bone), b (its child: the tip is past it), prev, acc, cool }
  }

  dispose() {
    this.group.removeFromParent();
    this.rings.geometry.dispose();
    this.rings.material.dispose();
    this.drops.geometry.dispose();
    this.drops.material.dispose();
  }

  // A ring (kind 0) or a patch of foam (1) at (x, z), from radius r0 to r1 (m) in `life` seconds.
  addRing(x, z, r0, r1, strength, life, kind = 0) {
    const i = this.nextRing;
    this.nextRing = (i + 1) % RING_MAX;
    const s = this.ring[i];
    s.t = 0; s.life = life; s.alive = true;
    this.m.makeScale(r1 * 2, 1, r1 * 2).setPosition(x, SURFACE + 0.015 + i * 0.0002, z); // apart: no flicker
    this.rings.setMatrixAt(i, this.m);
    this.rings.instanceMatrix.needsUpdate = true;
    this.ringAttr.array.set([0, strength, Math.min(0.95, r0 / r1), kind], i * 4);
    this.seedAttr.array[i] = Math.random() * 100;
    this.seedAttr.needsUpdate = true;
  }

  // `n` drops thrown from (x, y, z), up at `up` m/s, spread sideways `side` m/s, `along`: a push (x, z).
  splash(x, y, z, n, up, side, along = null) {
    const d = this.drop, geo = this.drops.geometry;
    const pos = geo.attributes.position.array, age = geo.attributes.aAge.array, size = geo.attributes.aSize.array;
    for (let k = 0; k < n; k++) {
      const i = d.next;
      d.next = (i + 1) % DROP_MAX;
      const a = Math.random() * Math.PI * 2, s = side * Math.sqrt(Math.random());
      pos.set([x + rand(-0.15, 0.15) * this.k, Math.max(y, SURFACE), z + rand(-0.15, 0.15) * this.k], i * 3);
      d.vel.set([Math.cos(a) * s + (along?.x ?? 0), up * rand(0.55, 1.1), Math.sin(a) * s + (along?.z ?? 0)], i * 3);
      d.t[i] = 0;
      d.life[i] = 2; // until it falls back
      age[i] = 0;
      size[i] = rand(0.05, 0.13) * this.k;
    }
  }

  // The tentacle points it follows: the last two bones of each tentacle (its tip is past the last one).
  follow(obj) {
    this.points = [];
    for (let t = 1; t <= 10; t++) {
      const n = String(t).padStart(2, '0');
      const a = obj.getObjectByName(`Tentacle_${n}_02`), b = obj.getObjectByName(`Tentacle_${n}_03`);
      if (a && b) this.points.push({ a, b, prev: null, acc: 0, cool: 0 });
    }
    this.mantle = obj.getObjectByName('Mantle');
  }

  // Once a frame: `obj` its body (posed), `kind` what it plays ('walk', 'wiggle', 'sleep'... src/render/sprites.js),
  // `dt` game seconds.
  update(obj, kind, dt) {
    if (dt <= 0) return;
    const k = this.k, v = this.v, u = this.u;
    if (!this.points) this.follow(obj);
    obj.updateMatrixWorld(true);
    const x = obj.position.x, z = obj.position.z, yaw = obj.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);

    // swimming: a wake behind, foam and spray at its front
    const moved = this.lastX == null ? 0 : Math.hypot(x - this.lastX, z - this.lastZ);
    this.lastX = x; this.lastZ = z;
    const speed = moved / dt;
    this.swim = (this.swim ?? 0) + moved;
    if (this.swim > 0.45 * k) {
      this.swim = 0;
      this.addRing(x - fx * 0.3 * k, z - fz * 0.3 * k, 0.9 * k, 2.6 * k, 0.55, 2.4);
      this.addRing(x + fx * 1.0 * k, z + fz * 1.0 * k, 0.2 * k, 0.9 * k, 0.6, 1.1, 1);
      if (speed > 0.2) this.splash(x + fx * 1.1 * k, SURFACE, z + fz * 1.1 * k, 4, 1.4, 0.5, { x: fx * speed, z: fz * speed });
    }

    // waves lapping around its head
    this.lap -= dt;
    if (this.lap <= 0) {
      const [a, b] = speed > 0.1 ? LAP.walk : LAP[kind] ?? LAP.default;
      this.lap = rand(a, b);
      this.addRing(x, z, 0.85 * k, 1.9 * k, 0.4, 2.2);
    }

    // its head rising or sinking
    if (this.mantle) {
      this.mantle.getWorldPosition(v);
      if (this.mantleY != null) {
        this.bob = (this.bob ?? 0) + Math.abs(v.y - this.mantleY);
        if (this.bob > 0.12 * k) {
          this.bob = 0;
          this.addRing(x, z, 0.9 * k, 2.3 * k, 0.6, 1.8);
        }
      }
      this.mantleY = v.y;
    }

    // the tentacles under the surface, every tenth of a second (their pose moves by steps: the frames of the
    // animation in the game scene), so their speed is even
    this.tAcc = (this.tAcc ?? 0) + dt;
    const tdt = this.tAcc;
    if (tdt >= 0.1) this.tAcc = 0;
    const stir = STIR[kind] ?? STIR.default;
    for (const p of tdt >= 0.1 ? this.points : []) {
      p.a.getWorldPosition(u);
      p.b.getWorldPosition(v);
      v.multiplyScalar(2).sub(u); // the tip: as far past the last bone as that bone is past the previous one
      p.cool -= tdt;
      if (p.prev) {
        const depth = SURFACE - v.y;
        const dx = v.x - p.prev.x, dy = v.y - p.prev.y, dz = v.z - p.prev.z;
        if (depth < NEAR) {
          const near = 1 - Math.max(0, depth) / NEAR;
          const moved = Math.hypot(dx, dy, dz) * stir;
          p.acc += moved * near;
          if (p.acc > 0.22 * k) {
            p.acc = 0;
            this.addRing(v.x, v.z, 0.1 * k, (0.5 + 0.7 * near) * k, 0.3 + 0.45 * near, 1.5);
          }
          // flicked fast (or swept up) under the surface: it breaks, a splash
          const fast = moved / tdt + Math.max(0, dy / tdt) * stir;
          if (fast > 0.75 && p.cool <= 0) {
            p.cool = 0.6;
            const force = Math.min(1, fast / 2.5) * (0.4 + 0.6 * near);
            this.splash(v.x, SURFACE, v.z, Math.round(4 + 10 * force), 1.5 + 2.5 * force, 0.6 + 0.6 * force, { x: (dx / tdt) * 0.3, z: (dz / tdt) * 0.3 });
            this.addRing(v.x, v.z, 0.15 * k, 0.7 * k, 0.6, 0.9, 1);
          }
        }
      }
      (p.prev ??= new THREE.Vector3()).copy(v);
    }

    // asleep: bubbles popping at the surface, in front of its head
    if (kind === 'sleep') {
      this.bubble -= dt;
      if (this.bubble <= 0) {
        this.bubble = rand(0.35, 1.1);
        const a = yaw + rand(-0.6, 0.6), r = rand(1.0, 1.6) * k;
        const bx = x + Math.sin(a) * r, bz = z + Math.cos(a) * r;
        this.addRing(bx, bz, 0.02, rand(0.25, 0.45) * k, 0.8, 0.9);
        this.splash(bx, SURFACE, bz, 2, 0.7, 0.15);
      }
    }

    this.step(dt);
  }

  // Ages the rings and the drops.
  step(dt) {
    for (let i = 0; i < RING_MAX; i++) {
      const s = this.ring[i];
      if (!s.alive) continue;
      s.t += dt;
      const a = s.t / s.life;
      if (a >= 1) s.alive = false;
      this.ringAttr.array[i * 4] = Math.min(1, a);
    }
    this.ringAttr.needsUpdate = true;
    const d = this.drop, geo = this.drops.geometry;
    const pos = geo.attributes.position.array, age = geo.attributes.aAge.array;
    for (let i = 0; i < DROP_MAX; i++) {
      if (age[i] >= 1) continue;
      d.t[i] += dt;
      const i3 = i * 3;
      d.vel[i3 + 1] -= 9.8 * dt;
      pos[i3] += d.vel[i3] * dt;
      pos[i3 + 1] += d.vel[i3 + 1] * dt;
      pos[i3 + 2] += d.vel[i3 + 2] * dt;
      // back in the water
      age[i] = pos[i3 + 1] < SURFACE && d.vel[i3 + 1] < 0 ? 1 : Math.min(0.95, d.t[i] / d.life[i]);
    }
    for (const n of ['position', 'aAge', 'aSize']) geo.attributes[n].needsUpdate = true;
  }

  get busy() {
    return this.ring.some((s) => s.alive) || this.drops.geometry.attributes.aAge.array.some((a) => a < 1);
  }
}
