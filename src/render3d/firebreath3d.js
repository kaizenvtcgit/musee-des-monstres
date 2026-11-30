// The dragon's breath of fire in the 3D view (when and where: src/render/firebreath.js). Its head moves (it rears
// back, breathing in, then thrusts forward and sweeps the flames slowly from one side to the other) over its idle
// animation, and the fire is made of particles thrown from its mouth along where its head points: hot white at the
// mouth, yellow, orange, then dark red, swelling and rising as they slow down; some leave a puff of smoke, a few
// are embers falling down. The particles live in the park's space, so the stream bends when the head sweeps.
import * as THREE from 'three';

// The breath as it plays (progress 0..1 of the action): breathing in, thrusting the head forward, throwing flames,
// coming back to rest.
const PHASE = { inhale: [0, 0.18], thrust: [0.18, 0.26], emit: [0.24, 0.74], sweep: [0.24, 0.78], settle: [0.8, 1] };
// Where the mouth is in the space of the head bone of dragonnet.glb (the tip of the snout, a little below), and
// the direction it points (+z).
const MOUTH = new THREE.Vector3(0, -0.06, 0.4);
const AHEAD = new THREE.Vector3(0, -0.06, 1.4);

const FIRE_MAX = 520, SMOKE_MAX = 260;
const FIRE_RATE = 300; // particles per second while it breathes
const EMBER_SHARE = 0.07;
const SMOKE_SHARE = 0.4; // dying flames leaving a puff of smoke

const ramp = (p, [a, b]) => Math.max(0, Math.min(1, (p - a) / (b - a)));
const smooth = (x) => x * x * (3 - 2 * x);

const VERTEX = /* glsl */ `
attribute float aAge;
attribute float aSize;
attribute float aKind;
uniform float uScale;
varying float vAge;
varying float vKind;
void main() {
  vAge = aAge;
  vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aAge >= 1.0 ? 0.0 : aSize * uScale / -mv.z;
}`;
// flames (kind 0..0.5) and embers (kind 1..1.5; the fraction: a seed for its shape), added to the light behind
// them: each flame a ragged, turning lick of fire, not a round blob
const FIRE_FRAGMENT = /* glsl */ `
varying float vAge;
varying float vKind;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  if (vKind > 0.75) {
    float a = smoothstep(1.0, 0.1, d) * (1.0 - vAge);
    gl_FragColor = vec4(vec3(1.0, 0.6, 0.18) * a * 1.8, a);
    return;
  }
  float seed = fract(vKind * 2.0) * 50.0;
  // turned by its seed, torn by noise that grows as it burns out
  float ang = seed * 2.4 + vAge * 3.0;
  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c;
  float n = noise(q * 5.0 + seed) * 0.6 + noise(q * 11.0 - seed) * 0.4;
  float shape = 1.0 - d - (n - 0.45) * (0.8 + vAge * 1.1) - vAge * 0.2;
  if (shape <= 0.0) discard;
  float soft = smoothstep(0.0, 0.55, shape);
  vec3 white = vec3(1.0, 0.93, 0.7), yellow = vec3(1.0, 0.66, 0.16), orange = vec3(0.95, 0.3, 0.03), red = vec3(0.35, 0.04, 0.0);
  vec3 col = vAge < 0.07 ? mix(white, yellow, vAge / 0.07)
    : vAge < 0.35 ? mix(yellow, orange, (vAge - 0.07) / 0.28)
    : mix(orange, red, (vAge - 0.35) / 0.65);
  // the inside of each lick hotter than its torn edges
  col = mix(col * 0.75, col, smoothstep(0.1, 0.6, shape));
  float a = soft * pow(1.0 - vAge, 1.1) * 0.85;
  gl_FragColor = vec4(col * a, a);
}`;
const SMOKE_FRAGMENT = /* glsl */ `
varying float vAge;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = (1.0 - d) * (1.0 - d) * sin(3.14159 * vAge) * 0.45;
  gl_FragColor = vec4(mix(vec3(0.22, 0.18, 0.16), vec3(0.42, 0.4, 0.4), vAge), a);
}`;

// A set of `max` particles drawn as round sprites; a dead one has age 1.
function particles(max, fragmentShader, blending, renderOrder) {
  const geo = new THREE.BufferGeometry();
  const attr = (n) => new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr(3));
  geo.setAttribute('aAge', attr(1));
  geo.setAttribute('aSize', attr(1));
  geo.setAttribute('aKind', attr(1));
  geo.attributes.aAge.array.fill(1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 500 } },
    vertexShader: VERTEX,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; // its particles move anywhere
  points.renderOrder = renderOrder;
  const size = new THREE.Vector2();
  // the size of a particle, in metres, turned into pixels for this camera
  points.onBeforeRender = (renderer, scene, camera) => {
    mat.uniforms.uScale.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  };
  // the state of each particle: velocity, age (s), life (s), its sizes at birth and at death
  const st = { vel: new Float32Array(max * 3), t: new Float32Array(max), life: new Float32Array(max).fill(1), s0: new Float32Array(max), s1: new Float32Array(max), next: 0 };
  return { points, geo, st, max };
}

function spawn(set, x, y, z, vx, vy, vz, life, s0, s1, kind = 0) {
  const { st, geo, max } = set;
  let i = st.next;
  // the next free slot (or the oldest one)
  for (let k = 0; k < max; k++) {
    const j = (st.next + k) % max;
    if (geo.attributes.aAge.array[j] >= 1) { i = j; break; }
  }
  st.next = (i + 1) % max;
  geo.attributes.position.array.set([x, y, z], i * 3);
  st.vel.set([vx, vy, vz], i * 3);
  st.t[i] = 0;
  st.life[i] = life;
  st.s0[i] = s0;
  st.s1[i] = s1;
  geo.attributes.aAge.array[i] = 0;
  geo.attributes.aSize.array[i] = s0;
  geo.attributes.aKind.array[i] = kind;
}

export class FireBreath {
  // `parent`: the scene the particles go in; `k`: the dragon's size (1: 2.2 m tall).
  constructor(parent, k = 1) {
    this.k = k;
    this.fire = particles(FIRE_MAX, FIRE_FRAGMENT, THREE.AdditiveBlending, 6);
    this.smoke = particles(SMOKE_MAX, SMOKE_FRAGMENT, THREE.NormalBlending, 5);
    this.group = new THREE.Group();
    this.group.add(this.smoke.points, this.fire.points);
    parent.add(this.group);
    this.carry = 0; // particles owed to the emission rate
    this.alive = 0;
    this.mouth = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.side = new THREE.Vector3();
  }

  dispose() {
    this.group.removeFromParent();
    for (const s of [this.fire, this.smoke]) { s.geo.dispose(); s.points.material.dispose(); }
  }

  // The head over the idle animation at progress `p` (null: not breathing), and `t` a clock for its trembling.
  pose(neck, head, p, t) {
    // the animation writes a bone only when its value changes (three.js PropertyMixer): if it did not, the bone
    // still has the turn given last frame; back to the animated pose first, or the turns would add up
    this.poses ??= new Map();
    for (const bone of [neck, head]) {
      const s = this.poses.get(bone);
      if (s && bone.quaternion.equals(s.after)) bone.quaternion.copy(s.before);
    }
    if (p == null) {
      this.poses.clear();
      return;
    }
    const before = [neck.quaternion.clone(), head.quaternion.clone()];
    const inhale = smooth(ramp(p, PHASE.inhale));
    const thrust = 1 - (1 - ramp(p, PHASE.thrust)) ** 3;
    const rest = 1 - smooth(ramp(p, PHASE.settle));
    const firing = ramp(p, PHASE.emit) > 0 && p < PHASE.emit[1];
    // head thrown up and back to breathe in, then forward, the mouth a little down toward the ground ahead
    // (negative: up, for the neck and head bones of dragonnet.glb)
    const up = (-0.5 * inhale + 0.4 * thrust) * rest;
    const nod = (-0.25 * inhale + 0.33 * thrust) * rest + (firing ? 0.025 * Math.sin(t * 38) : 0);
    const sweep = 0.16 * Math.sin(ramp(p, PHASE.sweep) * Math.PI * 2) * rest;
    neck.rotateX(up);
    neck.rotateY(sweep * 0.6);
    head.rotateX(nod);
    head.rotateY(sweep * 0.4);
    this.poses.set(neck, { before: before[0], after: neck.quaternion.clone() });
    this.poses.set(head, { before: before[1], after: head.quaternion.clone() });
  }

  // Throws and moves the particles: `head` the head bone (posed), `p` the progress (null: not breathing; the
  // flames already thrown still burn out), dt in game seconds. Returns how bright its glow is (0..1).
  update(head, p, dt) {
    const k = this.k;
    const emitting = p != null && p >= PHASE.emit[0] && p < PHASE.emit[1];
    if (emitting) {
      head.updateWorldMatrix(true, false);
      head.localToWorld(this.mouth.copy(MOUTH));
      head.localToWorld(this.dir.copy(AHEAD)).sub(this.mouth).normalize();
      // never at the sky, never into the ground right under it
      this.dir.y = Math.max(-0.22, Math.min(0.12, this.dir.y));
      this.dir.normalize();
      this.side.set(this.dir.z, 0, -this.dir.x).normalize();
      // stronger at the start of the breath, weaker at its end
      const e = ramp(p, PHASE.emit);
      const strength = Math.min(1, e * 8) * (1 - Math.max(0, (e - 0.8) / 0.2) * 0.7);
      this.carry += FIRE_RATE * strength * dt;
      const m = this.mouth, d = this.dir, s = this.side;
      while (this.carry >= 1) {
        this.carry -= 1;
        // spread over the time of this frame, so the stream is even
        const back = Math.random() * dt;
        const ember = Math.random() < EMBER_SHARE;
        const speed = (ember ? 7 : 11 + Math.random() * 3) * k;
        const a = (Math.random() - 0.5) * 0.22, b = (Math.random() - 0.5) * 0.16;
        const vx = (d.x + s.x * a) * speed, vy = (d.y + b) * speed, vz = (d.z + s.z * a) * speed;
        spawn(this.fire, m.x + vx * back, m.y + vy * back, m.z + vz * back, vx, vy, vz,
          ember ? 0.8 + Math.random() * 0.5 : 0.5 + Math.random() * 0.25,
          (ember ? 0.08 : 0.2) * k, (ember ? 0.05 : 1.5 + Math.random() * 0.6) * k, (ember ? 1 : 0) + Math.random() * 0.5);
      }
    } else this.carry = 0;
    const glow = this.step(dt);
    return emitting ? Math.min(1, glow) : glow * 0.5;
  }

  // Ages the particles; returns the glow (how many young flames there are).
  step(dt) {
    let hot = 0;
    for (const set of [this.fire, this.smoke]) {
      const { st, geo, max } = set;
      const pos = geo.attributes.position.array, age = geo.attributes.aAge.array, size = geo.attributes.aSize.array, kind = geo.attributes.aKind.array;
      const isFire = set === this.fire;
      for (let i = 0; i < max; i++) {
        if (age[i] >= 1) continue;
        st.t[i] += dt;
        const a = st.t[i] / st.life[i];
        const i3 = i * 3;
        if (a >= 1) {
          age[i] = 1;
          // a puff of smoke where a flame dies
          if (isFire && kind[i] < 0.75 && Math.random() < SMOKE_SHARE) {
            spawn(this.smoke, pos[i3], pos[i3 + 1], pos[i3 + 2], st.vel[i3] * 0.25, 0.6 + Math.random() * 0.5, st.vel[i3 + 2] * 0.25,
              1.3 + Math.random() * 0.9, 0.7 * this.k, (1.8 + Math.random() * 0.8) * this.k, 0);
          }
          continue;
        }
        // flames slow down fast and rise as they cool; embers fall; smoke drifts up and slows
        const ember = isFire && kind[i] > 0.75;
        const drag = Math.exp(-(isFire ? (ember ? 1.2 : 2.6) : 0.8) * dt);
        st.vel[i3] *= drag;
        st.vel[i3 + 2] *= drag;
        st.vel[i3 + 1] = st.vel[i3 + 1] * drag + (ember ? -5 : isFire ? 2.5 + 4 * a : 0.3) * dt;
        pos[i3] += st.vel[i3] * dt;
        pos[i3 + 1] = Math.max(0.05, pos[i3 + 1] + st.vel[i3 + 1] * dt);
        pos[i3 + 2] += st.vel[i3 + 2] * dt;
        age[i] = a;
        size[i] = st.s0[i] + (st.s1[i] - st.s0[i]) * Math.sqrt(a);
        if (isFire && !ember && a < 0.5) hot++;
      }
      for (const n of ['position', 'aAge', 'aSize', 'aKind']) geo.attributes[n].needsUpdate = true;
    }
    this.alive = hot;
    return hot / 90;
  }

  // Any particle still alive?
  get busy() {
    const live = (s) => s.geo.attributes.aAge.array.some((a) => a < 1);
    return live(this.fire) || live(this.smoke);
  }
}
