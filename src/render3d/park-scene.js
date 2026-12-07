// The museum in real 3D (three.js), shared by every 3D view (the view from above, the walk).
// The scene is built from the live world (src/sim): lawn, paths, enclosure grounds, walls with iron
// railings (or glass where a path runs along), buildings, the forest around; the real 3D monsters
// (src/assets/3d/*.glb, compressed copies of models/*.glb) walk where the game (Phaser, running hidden: src/render/GameScene.js)
// puts them, visitors and keepers too. When the park changes (built, demolished), the static parts are
// rebuilt. The views only move the camera and handle the input.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { tilesOf, containsTile } from '../sim/enclosure.js';
import { shelterSize } from '../sim/build.js';
import { SHELTER_MODEL_SCALE } from '../render/shelterpath.js';
import { HABITAT_FAMILY } from '../config/species.js';
import { BALANCE } from '../config/balance.js';
import { ENCLOSURE_DECOR, DECOR_SCALE } from '../config/decor.js';
import { standOf } from '../config/stands.js';
import { faceToPath, quarterAngle, turnOffset } from '../sim/facing.js';
import { drawBubble } from '../render/bubbles.js';
import { isWeapon } from './weapons.js';
import { personHeight } from '../sim/bridge.js';
import { Parking3D, asphaltTexture } from './parking3d.js';
import { FireBreath } from './firebreath3d.js';
import { KrakenWater } from './water-fx.js';
import { buildTunnels } from './tunnel3d.js';
import { buildBridges as buildBridgeGroup } from './bridge3d.js';
import { LECTERN_WIDTH, makeSign, drawSign, signInfo, imageOf } from './lectern3d.js';
import { lecternSpecies } from '../sim/lectern.js';
import { personDepth } from '../sim/tunnel.js';
import { createDiver, stepDiver, diveLimit } from '../render/dive.js';
import { buildFeedingPlatform } from './feeding3d.js';
import { ziplineKit, buildZipline, makeTower, ZiplineGhost } from './zipline3d.js';
import { geometryOf } from '../sim/zipline.js';
import { buildTrain3d, buildTrack, buildStation, disposeTrack } from './train3d.js';
import { buildCurve, stationHeightAt, trackCutCorners, TRACK_CORNER_CUT_M } from '../sim/train-track.js';
import { buildLabyrinth, dressLabyrinth } from './labyrinth3d.js';
import { buildMinigolf, cashierPlace, golfPoint, serviceClip, CASHIER_MODEL, CASHIER_HEIGHT } from './minigolf3d.js';
import { cashierState, holdsPutter, golfBall, alongWay } from '../sim/minigolf.js';
import { PUTTER_MODEL, BALL_MODEL, BALL_RADIUS, measureGrips, holdPutter, putterHead } from './putter3d.js';
import { GOLF_POINTS } from '../config/minigolf.js';
import { buildVeillee, veilleePoint, tellerPlace, audienceYaw, TELLER_MODEL, SEAT_HIP, SEAT_BACK } from './veillee3d.js';
import { veilleeView, atVeillee } from '../sim/veillee.js';
import { SEATS, ROW_FOCUS, TELLER_HEIGHT, SPECTRE_HEIGHT } from '../config/veillee.js';
import { VISITEUSE, visiteuseTest, prepareVisiteuse, setUpVisiteuse, seatBody, seatedClip, placeSeated } from './visiteuse3d.js';
import { visiteuseClips, veilleeSeatedClip, SEATED } from '../render/visiteuse.js';
import { dayClock } from '../sim/daytime.js';
import { buildToilets, buildFountain, buildRefuge } from './services3d.js';
import { buildParkMap } from './parkmap3d.js';
import { buildFirstAid, buildBanquet, tablePlace, layOnTable, dressNurse, NURSE_MODEL, ROOF_HIDE_DIST } from './firstaid3d.js';
import { firstAidView } from '../sim/firstaid.js';
import { feastPose } from '../sim/banquet.js';
import { createRain } from './rain3d.js';
import { toiletsView, toiletsOf } from '../sim/toilets.js';
import { refugePoint, REFUGE_PLACES } from '../sim/refuge.js';
import { parkMapKey, parkMapCells, parkMapHere } from '../sim/parkmap.js';
import { tileRot } from '../sim/footprint.js';
import { rainAmount } from '../sim/weather.js';
import { TOILETS_CABINS } from '../config/services.js';
import { seaCave } from './seacave.js';
import { layoutOf, platformHeightAt, showState } from '../sim/feeding.js';
import { showKraken, keeperRoute, keeperTime } from '../render/feedingshow.js';
import { antiTile, lavaChannels, reliefGeometry, pathFringe, wallShade, groundDetails } from './grounds.js';
import { RELIEF, terrainMaterial } from './terrain.js';
import { instanceGroup, chunkedInstances, place, prepareDecor, prepareProps } from './scenery.js';

// models: .glb files wrapped in .json (scripts/3d/glb-to-json.mjs) so any host serves them
const ASSETS = import.meta.glob('../assets/3d/**/*.{json,webp}', { eager: true, query: '?url', import: 'default' });
const asset = (name) => ASSETS[`../assets/3d/${name}`];

export const T = 2.5; // metres per tile
// the bottom of the water basins (m): deep, for the kraken to dive (src/render/dive.js) and for the tunnels'
// glass tubes (src/render3d/tunnel3d.js) to lie in the water
export const BASIN_BOTTOM = BALANCE.tunnelFloor - 0.2;
export const RING = 7; // tiles of scenery around the park around the park
const WATER_LEVEL = -0.12; // m: the surface of the water basins (buildGround, buildDecor, the feeding shows)

// Monsters: height (m), how it stands, which clips to play.
const MONSTERS = {
  dragonnet: { height: 2.2, walk: 'Walk', idle: 'Idle' },
  golem: { height: 3.4, walk: 'Walk', idle: 'Idle' },
  kraken: { height: 2.4, walk: 'Crawl', idle: 'Idle', sink: 0.45 }, // swims, sunk to the eyes
  spectre: { height: 2.5, walk: 'Float', idle: 'Idle', hover: 0.35 },
  yeti: { height: 3.0, walk: 'Walk', idle: 'Idle' },
};
// The animations of the game scene (the kind in their key, "golem-slam-d3": src/render/sprites.js) and the clips of the 3D
// models playing them: the first one the model has. "sitdown" is the wake-up played backwards, "statue" the
// idle pose frozen (the animation stops: so does the clip).
const CLIPS = {
  idle: ['Idle'], statue: ['Idle'], walk: ['Walk', 'Crawl', 'Float'], run: ['Run', 'Walk', 'Crawl', 'Float'],
  fly: ['Fly', 'Walk'], flap: ['FlapWings'], stretch: ['Stretch', 'StretchWings'], look: ['Look Around', 'LookAround'],
  tail: ['TailWag'], chestbeat: ['ChestBeat'], slam: ['GroundSlam'], threat: ['Threat'], sleep: ['Sleep'],
  wakeup: ['WakeUp'], sitdown: ['WakeUp'], shake: ['RockShake', 'ShakeFur'], wiggle: ['Tentacle Wiggle'],
  haunt: ['Haunt'], scratch: ['ScratchHead'], happy: ['Happy'], wave: ['Wave'],
};
// Clips authored backwards (the golem's walk: its supporting foot moves forward): played the other way.
const REVERSED = { golem: ['walk'] };
// the park's services and their models (src/assets/3d/*.glb.json)
const SERVICE_MODELS = { toilets: 'toilettes', fountain: 'borne-eau', refuge: 'refuge', parkMap: 'plan-parc', firstAid: 'poste-secours', banquet: 'banquet' };
// (visiteuse: the 40-animation visitor, src/config/visiteuse.js; a Mixamo rig, so not hung on a zipline, whose
// harness pose turns the other visitors' bones by name: see ZIPLINE_MODELS)
const VISITOR_MODELS = ['person-men-casual_2', 'person-women-casual', 'person-men-suit', 'person-women-formal', 'visiteuse'];
const ZIPLINE_MODELS = VISITOR_MODELS.filter((m) => m !== 'visiteuse');
const KEEPER_MODEL = 'person-men-worker';
const ZIPLINE_STAFF = 'instructeur-tyrolienne'; // the instructor on each zipline's platform (a Mixamo rig)
const VENDOR_MODEL = 'vendor-snack';
const VENDOR_HEIGHT = 1.65;
const VENDOR_CHORES = ['PrepareFood', 'CleanCounter', 'Restock', 'LookAround', 'Stretch', 'Bored'];

// Flames (see ParkScene.addFire): value noise rising through the quad, shaped into tongues hot at the base.
const FIRE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FIRE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uLayer;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
void main() {
  vec2 uv = vUv;
  float t = uTime * (1.0 + uLayer * 0.35) + uSeed;
  // the air sways the flames sideways a little, more at their tips
  float sway = (fbm(vec2(uv.y * 2.0 - t * 0.7, uSeed)) - 0.5) * 0.25 * uv.y;
  vec2 p = vec2((uv.x + sway) * 4.0, uv.y * 2.2 - t * 2.4);
  float n = fbm(p) * 0.65 + fbm(p * 2.1 + 3.7) * 0.35;
  // tongues: tall here, short there, changing slowly
  float tongue = 0.55 + 0.45 * fbm(vec2(uv.x * 6.0 + uSeed, t * 0.5));
  float heat = n * 1.7 * (1.0 - uv.y / tongue) + (1.0 - uv.y) * 0.25;
  // soft sides
  heat *= smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x);
  // the embers' glow at the base, breathing
  heat += smoothstep(0.12, 0.0, uv.y) * (0.35 + 0.15 * sin(t * 3.0 + uv.x * 9.0)) * smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.9, uv.x);
  float a = smoothstep(0.25, 0.6, heat);
  vec3 col = mix(vec3(0.55, 0.06, 0.0), vec3(1.0, 0.42, 0.04), smoothstep(0.3, 0.7, heat));
  col = mix(col, vec3(1.0, 0.86, 0.45), smoothstep(0.75, 1.1, heat));
  gl_FragColor = vec4(col * a * (1.4 - uLayer * 0.4), a);
}`;

// Ground textures (src/assets/3d/tex, CC0 from ambientCG: name, name-n normals, name-r AO (R) + roughness (G)):
// metres covered by one copy of the texture, tint.
const GROUNDS = {
  grass: { size: 4, tint: 0xe8f2dc, minRough: 0.85 },
  path: { size: 2.5, tint: 0xf0ebe2, regular: true }, // paving stones: no turned copy blended in (antiTile)
  lava: { size: 4, tint: 0xffffff, emissive: 'lava-e', rock: 'basalt' }, // lava in channels on volcanic rock
  dark: { size: 3, tint: 0xc4bccc },
  forest: { size: 4, tint: 0xffffff },
  ice: { size: 5, tint: 0xf4f8ff },
  ash: { size: 4, tint: 0xb8b2ac },
  basalt: { size: 4, tint: 0xd8ccc4 },
  graveyard: { size: 4, tint: 0xd8d6cc },
  ruins: { size: 3, tint: 0xf0ece0 },
  crystal: { size: 4, tint: 0xd8d0f0 },
  tundra: { size: 5, tint: 0xffffff },
  summit: { size: 5, tint: 0xeef2f8 },
};
// water habitats: colour of the water
const WATERS = { water: 0x1f6474, reef: 0x1f7a7c, abyss: 0x0a1a2c, swamp: 0x3a4226 };
// The garden decorations (buildings of one tile, picked in the Furniture menu: their `look`).
// name: prop of props.glb.json (or `decor`: a node of decor.glb.json), its height or width in metres.
export const GARDEN = [
  { name: 'pottedPlant', height: 1.3 },
  { name: 'shrubClump', height: 1.2 },
  { name: 'streetLamp', height: 3.6 },
  { name: 'parkBench', height: 1.0, facePath: true }, // with its back (its model is short and deep)
  { name: 'flowerBox', height: 1.0, facePath: true }, // with its flowers
  { name: 'mossRocks', decor: 'mossRocks' },
  { name: 'trashCan', height: 1.0, facePath: true },
];

export class ParkScene {
  // `scene`: the (hidden) Phaser GameScene, for where the monsters wander; may come later (setScene).
  constructor(world, scene = null) {
    this.world = world;
    this.scene = scene;
    this.people = new Map(); // id -> { obj, mixer, actions, current, last }
    this.monsters = new Map();
    this.vendors = new Map(); // snack building id -> its vendor { obj, mixer, actions, current, until }
    this.models = new Map(); // file -> Promise<{ scene, animations, box }>
    this.texCache = new Map();
    this.lowTex = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;
    this.focus = new THREE.Vector3(); // where the camera looks: shadows and people around it
    this.viewPeople = 70; // m: people further from the focus are not drawn
    this.shadowSize = 38; // m: half the side of the square that gets sun shadows

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.setSize(window.innerWidth, window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = r.domElement;

    this.s3 = new THREE.Scene();
    this.s3.fog = new THREE.Fog(0xcfe0ea, 60, 210);
    this.loader = new GLTFLoader();
    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildWalls();
    this.buildBridges();
    this.buildBuildings();
    this.buildDecor();
    this.parking3d = new Parking3D(this, T); // the road, and the car park with its cars
    this.buildTrees();
    this.lastGrid = this.world.grid.version;
  }

  setScene(scene) {
    this.scene = scene;
  }

  // Lighter drawing for modest computers and phones: 0 = full, 1 = finer pixels and shadows reduced,
  // 2 = coarse pixels, small shadows, 3 = no shadows.
  setQuality(level) {
    this.quality = level;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio([Math.min(dpr, 1.75), Math.min(dpr, 1.25), 1, 0.8][level]);
    const map = [2048, 1536, 1024, 0][level];
    this.sun.castShadow = map > 0;
    if (map && this.sun.shadow.mapSize.x !== map) {
      this.sun.shadow.mapSize.set(map, map);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  // Loads every monster and person model; resolves with the number that failed.
  async loadModels() {
    const names = [...Object.keys(MONSTERS), ...VISITOR_MODELS, KEEPER_MODEL];
    const results = await Promise.allSettled(names.map((n) => this.model(n)));
    const failed = results.filter((x) => x.status === 'rejected');
    for (const x of failed) console.error(x.reason);
    return failed.length;
  }

  resize(w, h) {
    this.renderer.setSize(w, h);
  }


  // `key`: another copy of the same picture (its own repeat), cached under that key
  tex(name, repeatColor = true, key = name) {
    if (this.texCache.has(key)) return this.texCache.get(key);
    const url = asset(`tex/${name}.webp`);
    let tx;
    if (this.lowTex) {
      // modest computers and phones: the pictures halved (512 px), lighter on memory
      tx = new THREE.Texture(); // (nothing drawn until the picture is there: its size is known only then)
      new THREE.ImageLoader().load(url, (img) => {
        const c = document.createElement('canvas');
        c.width = Math.max(1, img.width >> 1);
        c.height = Math.max(1, img.height >> 1);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        tx.image = c;
        tx.needsUpdate = true;
      });
    } else tx = new THREE.TextureLoader().load(url);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = 8;
    if (repeatColor) tx.colorSpace = THREE.SRGBColorSpace;
    this.texCache.set(key, tx);
    return tx;
  }

  buildSky() {
    const sky = new Sky();
    sky.scale.setScalar(4000);
    const u = sky.material.uniforms;
    u.turbidity.value = 3;
    u.rayleigh.value = 1.2;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.8;
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(48), THREE.MathUtils.degToRad(-130));
    u.sunPosition.value.copy(this.sunDir);
    this.s3.add(sky);
    this.sky = sky; // (its sun goes down in the evening: daylight)
    // reflections (water, glass) from the same sky
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const skyScene = new THREE.Scene();
    const sky2 = new Sky();
    sky2.scale.setScalar(4000);
    Object.assign(sky2.material.uniforms.sunPosition.value, this.sunDir);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
    skyScene.add(sky2);
    this.s3.environment = pmrem.fromScene(skyScene).texture;
    this.s3.environmentIntensity = 0.6;
    pmrem.dispose();
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xdcecff, 0x5a6a48, 0.9);
    this.s3.add(this.hemi);
    // the glow of a dragon's breath of fire (see syncMonsters): always there (a light added later would rebuild
    // every material), dark until it breathes
    this.breathLight = new THREE.PointLight(0xff7a2a, 0, 9, 1.6);
    this.s3.add(this.breathLight);
    const sun = (this.sun = new THREE.DirectionalLight(0xfff0dc, 2.6));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera;
    c.left = c.bottom = -38; c.right = c.top = 38; c.near = 1; c.far = 160;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.s3.add(sun, sun.target);
  }

  // ---------------------------------------------------------------- ground

  // One flat mesh made of tile squares at height y, textured in world space (no seams, no grid pattern).
  quads(tiles, y, size) {
    const pos = [], uv = [], idx = [];
    for (const { tx, ty } of tiles) {
      const x0 = (tx - 0.5) * T, x1 = (tx + 0.5) * T, z0 = (ty - 0.5) * T, z1 = (ty + 0.5) * T;
      const i = pos.length / 3;
      pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
      uv.push(x0 / size, -z0 / size, x1 / size, -z0 / size, x1 / size, -z1 / size, x0 / size, -z1 / size);
      idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  groundMaterial(name) {
    const d = GROUNDS[name];
    const r = this.tex(`${name}-r`, false);
    const m = new THREE.MeshStandardMaterial({
      map: this.tex(name), normalMap: this.tex(`${name}-n`, false), roughnessMap: r, aoMap: r, aoMapIntensity: 0.9,
      color: d.tint, roughness: 1,
    });
    if (d.emissive) {
      m.emissiveMap = this.tex(d.emissive);
      m.emissive = new THREE.Color(0xff5a10);
      m.emissiveIntensity = 3;
      m.aoMap = null;
      this.lavaMats = [...(this.lavaMats ?? []), m];
      this.flowTime ??= { value: 0 };
      lavaChannels(m, this.flowTime, this.tex(d.rock, true, `${d.rock}-lava`), this.tex(`${d.rock}-n`, false, `${d.rock}-n-lava`));
    } else if (RELIEF[name]) {
      const sec = RELIEF[name].second;
      terrainMaterial(m, name, sec && { map: this.tex(sec, true, `${sec}-second`), normal: this.tex(`${sec}-n`, false, `${sec}-n-second`) }, d.minRough ?? 0.45);
    } else antiTile(m, d.minRough ?? 0.45, !d.regular);
    return m;
  }

  // Moving water, in its shader, on the shared clock this.flowTime (see update): two sets of ripples crossing each
  // other at different speeds. (The lava flows in its channels: lavaChannels, src/render3d/grounds.js.)
  flowing(m) {
    this.flowTime ??= { value: 0 };
    const time = this.flowTime;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFlowTime = time;
      sh.fragmentShader = 'uniform float uFlowTime;\n' + sh.fragmentShader
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps)
        .replace(
          'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
          `vec3 mapN = normalize(
    ( texture2D( normalMap, vNormalMapUv + vec2( uFlowTime * 0.06, uFlowTime * 0.035 ) ).xyz * 2.0 - 1.0 )
    + ( texture2D( normalMap, vNormalMapUv * 2.6 + vec2( -uFlowTime * 0.09, uFlowTime * 0.12 ) ).xyz * 2.0 - 1.0 ) * 0.8 );`,
        );
    };
    m.customProgramCacheKey = () => 'flow-water';
  }

  // a tileable wavy normal map, drawn once
  waterNormals() {
    if (this.waterNormal) return this.waterNormal;
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d'), img = g.createImageData(S, S);
    const waves = Array.from({ length: 18 }, (_, i) => ({ fx: (i % 6) + 1, fy: ((i * 7) % 7) - 3, ph: i * 1.7, a: 1 / (1 + (i % 6)) }));
    const h = (x, y) => waves.reduce((s, w) => s + w.a * Math.sin(6.283 * (w.fx * x + w.fy * y) / S + w.ph), 0);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = (h(x + 1, y) - h(x - 1, y)) * 1.2, dy = (h(x, y + 1) - h(x, y - 1)) * 1.2;
        const l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
        img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
        img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tx = (this.waterNormal = new THREE.CanvasTexture(c));
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    return tx;
  }

  buildGround() {
    const old = this.groundGroup;
    if (old) {
      this.s3.remove(old);
      old.traverse((o) => {
        o.geometry?.dispose();
        o.userData.ownMap?.dispose();
        if (o.userData.ownMaterial) o.material.dispose();
      });
    }
    const group = (this.groundGroup = new THREE.Group());
    this.s3.add(group);
    const { grid, builder } = this.world;
    // the lawn: one big square under everything
    // (with holes where the water basins are dug)
    const isWater = (tx, ty) => {
      const tile = grid.inBounds(tx, ty) && grid.getTile(tx, ty);
      const e = tile && tile.occupant && builder.enclosures.get(tile.occupant);
      return !!e && WATERS[e.habitat] !== undefined;
    };
    // (and under the enclosures, whose grounds have their own relief, dug below it in places)
    const isLava = (tx, ty) => {
      const tile = grid.inBounds(tx, ty) && grid.getTile(tx, ty);
      return !!tile && !!tile.occupant && builder.enclosures.has(tile.occupant);
    };
    // (and where the steps of a tunnel go down: src/render3d/tunnel3d.js)
    const isRamp = (tx, ty) => grid.inBounds(tx, ty) && !!grid.getTile(tx, ty).ramp;
    const lawn = [];
    for (let ty = -RING; ty < grid.h + RING; ty++) for (let tx = -RING; tx < grid.w + RING; tx++) if (!isWater(tx, ty) && !isLava(tx, ty) && !isRamp(tx, ty)) lawn.push({ tx, ty });
    this.lawnMat ??= this.groundMaterial('grass');
    const lawnMesh = new THREE.Mesh(this.quads(lawn, 0, GROUNDS.grass.size), this.lawnMat);
    lawnMesh.receiveShadow = true;
    group.add(lawnMesh);
    // and beyond the forest, as far as the eye goes (four big bands around the lawn)
    const a = (-RING - 0.5) * T, bx = (grid.w + RING - 0.5) * T, bz = (grid.h + RING - 0.5) * T, F = 600;
    const far = [[-F, -F, bx + F, a], [-F, bz, bx + F, bz + F], [-F, a, a, bz], [bx, a, bx + F, bz]];
    const pos = [], uv = [], idx = [], sz = GROUNDS.grass.size;
    for (const [x0, z0, x1, z1] of far) {
      const i = pos.length / 3;
      pos.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1);
      uv.push(x0 / sz, -z0 / sz, x1 / sz, -z0 / sz, x1 / sz, -z1 / sz, x0 / sz, -z1 / sz);
      idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    fg.setIndex(idx);
    fg.computeVertexNormals();
    group.add(new THREE.Mesh(fg, this.lawnMat));
    // paths and enclosure grounds, by kind
    const byKind = new Map();
    const add = (k, tile) => (byKind.get(k) ?? byKind.set(k, []).get(k)).push(tile);
    for (let ty = 0; ty < grid.h; ty++) {
      for (let tx = 0; tx < grid.w; tx++) {
        const tile = grid.getTile(tx, ty);
        const e = tile.occupant && builder.enclosures.get(tile.occupant);
        if (e) add(e.habitat, { tx, ty });
        else if (tile.ground === 'path' && !tile.ramp) add('path', { tx, ty });
      }
    }
    this.mats ??= new Map();
    this.waterMats = [];
    for (const [k, tiles] of byKind) {
      if (WATERS[k] !== undefined) {
        // water: a deep basin (BASIN_BOTTOM: the kraken dives in it, src/render/dive.js; a tunnel's glass tube lies at
        // its bottom, src/render3d/tunnel3d.js), a shiny moving surface, the same all over (the tubes only glimpsed)
        const isTube = (tx, ty) => grid.inBounds(tx, ty) && !!grid.getTile(tx, ty).tunnel;
        const PIT = BASIN_BOTTOM;
        group.add(new THREE.Mesh(this.quads(tiles, PIT, 4), new THREE.MeshStandardMaterial({ color: 0x24423f, roughness: 1 })));
        const n = this.waterNormals();
        const m = new THREE.MeshPhysicalMaterial({
          color: WATERS[k], roughness: 0.06, metalness: 0, transmission: 0, normalMap: n, normalScale: new THREE.Vector2(1.1, 1.1),
          transparent: true, opacity: 0.88, envMapIntensity: 1.2,
        });
        this.flowing(m);
        this.waterMats.push(m);
        const surf = new THREE.Mesh(this.quads(tiles, WATER_LEVEL, 6), m);
        surf.receiveShadow = true;
        group.add(surf);
        // from down in a tunnel, the underside of the surface: deep blue water, not the sky (only seen from below)
        const under = new THREE.MeshBasicMaterial({ color: 0x2a7d90, transparent: true, opacity: 0.96, side: THREE.BackSide, depthWrite: false });
        group.add(new THREE.Mesh(this.quads(tiles, WATER_LEVEL - 0.02, 6), under));
        // the basin sides, down to the bottom, where the water meets dry ground (not at the mouth of a tunnel)
        const pos = [], idx = [];
        for (const { tx, ty } of tiles) {
          for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const nx = tx + dx, ny = ty + dy;
            if (isWater(nx, ny)) continue;
            if (isTube(tx, ty) && isRamp(nx, ny) && grid.getTile(nx, ny).ramp === grid.getTile(tx, ty).tunnel) continue; // tunnel3d.js
            const cx = (tx + dx / 2) * T, cz = (ty + dy / 2) * T;
            const ax = dy ? cx - T / 2 : cx, az = dy ? cz : cz - T / 2, bx = dy ? cx + T / 2 : cx, bz = dy ? cz : cz + T / 2;
            const i = pos.length / 3;
            pos.push(ax, 0, az, bx, 0, bz, bx, PIT, bz, ax, PIT, az);
            idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
          }
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        sg.setIndex(idx);
        sg.computeVertexNormals();
        group.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x1f4148, roughness: 1, side: THREE.DoubleSide })));
        continue;
      }
      if (!GROUNDS[k]) continue;
      if (!this.mats.has(k)) this.mats.set(k, this.groundMaterial(k));
      const geo = k === 'lava' || RELIEF[k] ? reliefGeometry(this.world, T, tiles, GROUNDS[k].size) : this.quads(tiles, 0.015, GROUNDS[k].size);
      const mesh = new THREE.Mesh(geo, this.mats.get(k));
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    // softer edges: the paths fade into the lawn, a shade at the foot of the walls; small things on the grounds
    if (this.mats.has('path')) {
      const fringe = pathFringe(this.world, T, this.mats.get('path'), GROUNDS.path.size);
      if (fringe) group.add(fringe);
    }
    const shade = wallShade(this.world, T, (e) => WATERS[e.habitat] !== undefined);
    if (shade) group.add(shade);
    group.add(groundDetails(this.world, T));
    // the tunnels under the basins: their tubes in the pits, their steps (src/render3d/tunnel3d.js)
    group.add(buildTunnels(this.world, T));
  }

  // ---------------------------------------------------------------- walls

  buildWalls() {
    const old = this.wallGroup;
    if (old) {
      this.s3.remove(old);
      old.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); // (not the textures: shared)
    }
    const group = (this.wallGroup = new THREE.Group());
    this.s3.add(group);
    const { grid, builder } = this.world;
    const segs = []; // { x, z, rot (about the vertical: 0 along x), len, glass }
    const posts = new Map();
    const addPost = (px, pz) => posts.set(`${px.toFixed(2)},${pz.toFixed(2)}`, [px, pz]);
    // the corners the Petit Train turns tightly round: their wall set back across the corner (trackCutCorners)
    const cuts = trackCutCorners(builder);
    const CUT = TRACK_CORNER_CUT_M, CUT_POST_IN = 0.12;
    // the sides between a feeding platform's front row and its basin: open, the platform stands over the edge
    const open = new Set();
    for (const b of builder.buildings.values()) {
      if (b.type !== 'feedingPlatform') continue;
      const l = layoutOf(b);
      // (standing in the basin: only where its two flights of stairs go down to the path behind, its public stairs
      // (back[1]) and its service stairs (back[3]); elsewhere the fence stays, between the path and the water)
      if (b.inWater) [1, 3].forEach((i) => { const k = l.back[i]; open.add(`${k.tx},${k.ty}>${2 * k.tx - l.front[i].tx},${2 * k.ty - l.front[i].ty}`); });
      else l.water.forEach((w, i) => open.add(`${w.tx},${w.ty}>${l.front[i].tx},${l.front[i].ty}`));
    }
    for (const e of builder.enclosures.values()) {
      for (const { tx, ty } of tilesOf(e)) {
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const ox = tx + dx, oy = ty + dy;
          if (containsTile(e, ox, oy)) continue;
          if (open.has(`${tx},${ty}>${ox},${oy}`)) continue;
          const out = grid.inBounds(ox, oy) && grid.getTile(ox, oy);
          // stone where a bridge goes over the wall (its stairs end there)
          const glass = !!out && out.ground === 'path' && !out.occupant && !grid.isBridge(tx, ty);
          const x = (tx + dx / 2) * T, z = (ty + dy / 2) * T, alongX = dy !== 0;
          // its two ends; the one on a cut corner moved back by CUT along it
          const ends = [-0.5, 0.5].map((s) => (alongX ? [x + s * T, z] : [x, z + s * T]));
          for (const c of cuts) {
            if (c.tx !== tx || c.ty !== ty) continue;
            ends.forEach((p, k) => {
              if (Math.abs(p[0] - c.cx * T) > 1e-6 || Math.abs(p[1] - c.cy * T) > 1e-6) return;
              const o = ends[1 - k], d = Math.hypot(o[0] - p[0], o[1] - p[1]);
              ends[k] = [p[0] + ((o[0] - p[0]) / d) * CUT, p[1] + ((o[1] - p[1]) / d) * CUT];
            });
          }
          const [a, b] = ends;
          segs.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, rot: alongX ? 0 : Math.PI / 2, len: Math.hypot(b[0] - a[0], b[1] - a[1]), glass });
          // the two ends of the segment: posts (one moved back from a cut corner a little into the enclosure: the
          // wagons leave the bend right beside it)
          for (const [k, p] of [a, b].entries()) {
            const moved = Math.abs(p[0] - (alongX ? x + (k ? 0.5 : -0.5) * T : x)) + Math.abs(p[1] - (alongX ? z : z + (k ? 0.5 : -0.5) * T)) > 1e-6;
            addPost(p[0] - (moved ? dx * CUT_POST_IN : 0), p[1] - (moved ? dy * CUT_POST_IN : 0));
          }
        }
      }
    }
    // the wall across each cut corner, between the two ends moved back
    for (const c of cuts) {
      const sx = Math.sign(c.tx - c.cx), sy = Math.sign(c.ty - c.cy); // toward the enclosure's tile
      const a = [(c.cx + (sx * CUT) / T) * T, c.cy * T], b = [c.cx * T, (c.cy + (sy * CUT) / T) * T];
      const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); // (a turn about the vertical: local x -> (cos, -sin))
      segs.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, rot, len: Math.hypot(b[0] - a[0], b[1] - a[1]), glass: false });
    }
    if (!segs.length) return;
    const stoneTex = this.tex('wall'), stoneN = this.tex('wall-n', false);
    const stone = new THREE.MeshStandardMaterial({ map: stoneTex, normalMap: stoneN, color: 0xe6dccb, roughness: 0.9 });
    const cap = new THREE.MeshStandardMaterial({ color: 0xd7cdbb, roughness: 0.8 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.45, metalness: 0.7 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ee, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false });
    const WALL_H = 0.75, WALL_D = 0.42, RAIL_TOP = 2.45, POST = 0.55, POST_H = 2.55;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const inst = (geo, mat, n, shadow = true) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.castShadow = shadow;
      im.receiveShadow = true;
      group.add(im);
      return im;
    };
    const set = (im, i, x, y, z, rot, sx, sy, sz) => {
      q.setFromAxisAngle(up, rot);
      m4.compose(p.set(x, y, z), q, sc.set(sx, sy, sz));
      im.setMatrixAt(i, m4);
    };
    // low stone wall
    const wallGeo = new THREE.BoxGeometry(T, WALL_H, WALL_D);
    wallGeo.translate(0, WALL_H / 2, 0);
    stoneTex.repeat.set(1.6, 1);
    const walls = inst(wallGeo, stone, segs.length);
    segs.forEach((s, i) => set(walls, i, s.x, 0, s.z, s.rot, s.len / T, 1, 1));
    // posts with a cap
    const postGeo = new THREE.BoxGeometry(POST, POST_H, POST);
    postGeo.translate(0, POST_H / 2, 0);
    const capGeo = new THREE.BoxGeometry(POST + 0.14, 0.14, POST + 0.14);
    capGeo.translate(0, POST_H + 0.07, 0);
    const pl = [...posts.values()];
    // the posts: same stones, not stretched (narrow and tall)
    const postTex = this.tex('wall', true, 'wall-post');
    postTex.repeat.set(0.45, 1.7);
    const postN = this.tex('wall-n', false, 'wall-n-post');
    postN.repeat.set(0.45, 1.7);
    const postMat = new THREE.MeshStandardMaterial({ map: postTex, normalMap: postN, color: 0xe6dccb, roughness: 0.9 });
    const postI = inst(postGeo, postMat, pl.length), capI = inst(capGeo, cap, pl.length);
    pl.forEach(([x, z], i) => { set(postI, i, x, 0, z, 0, 1, 1, 1); set(capI, i, x, 0, z, 0, 1, 1, 1); });
    // iron railings (bars with spear tips, two rails) or a glass pane
    const free = T - POST; // between two posts
    const BARS = 11;
    const bars = segs.filter((s) => !s.glass);
    const glass = segs.filter((s) => s.glass);
    // (a segment shortened, or across a cut corner: its railing shorter, its bars as far apart)
    const span = (s) => Math.max(0.1, s.len - POST);
    const barsOf = (s) => Math.max(2, Math.round((BARS * span(s)) / free));
    const along = (s, o) => [s.x + Math.cos(s.rot) * o, s.z - Math.sin(s.rot) * o];
    const barGeo = new THREE.CylinderGeometry(0.022, 0.022, RAIL_TOP - WALL_H, 6);
    barGeo.translate(0, WALL_H + (RAIL_TOP - WALL_H) / 2, 0);
    const tipGeo = new THREE.ConeGeometry(0.05, 0.16, 6);
    tipGeo.translate(0, RAIL_TOP + 0.08, 0);
    const railGeo = new THREE.BoxGeometry(free, 0.05, 0.05);
    const nBars = bars.reduce((n, s) => n + barsOf(s), 0);
    const barI = inst(barGeo, iron, nBars), tipI = inst(tipGeo, iron, nBars);
    const railI = inst(railGeo, iron, bars.length * 2 + glass.length);
    let bi = 0, ri = 0;
    for (const s of bars) {
      const n = barsOf(s), w = span(s);
      for (let k = 0; k < n; k++) {
        const [x, z] = along(s, -w / 2 + (w * (k + 0.5)) / n);
        set(barI, bi, x, 0, z, 0, 1, 1, 1);
        set(tipI, bi++, x, 0, z, 0, 1, 1, 1);
      }
      for (const y of [WALL_H + 0.25, RAIL_TOP - 0.2]) set(railI, ri++, s.x, y, s.z, s.rot, w / free, 1, 1);
    }
    if (glass.length) {
      const paneGeo = new THREE.BoxGeometry(free, RAIL_TOP - WALL_H - 0.05, 0.03);
      paneGeo.translate(0, WALL_H + (RAIL_TOP - WALL_H) / 2, 0);
      const paneI = inst(paneGeo, glassMat, glass.length, false);
      glass.forEach((s, i) => {
        set(paneI, i, s.x, 0, s.z, s.rot, span(s) / free, 1, 1);
        set(railI, ri++, s.x, RAIL_TOP - 0.02, s.z, s.rot, span(s) / free, 1.2, 1.2);
      });
      paneI.renderOrder = 2;
    }
    railI.count = ri;
  }

  // ---------------------------------------------------------------- bridges

  // The bridges over the enclosures (src/sim/bridge.js): a timber footbridge high enough for the tallest monster,
  // on stone piers (src/render3d/bridge3d.js).
  buildBridges() {
    const old = this.bridgeGroup;
    if (old) {
      this.s3.remove(old);
      old.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); // (not the textures: shared)
    }
    const { grid, builder } = this.world;
    const isWater = (tx, ty) => {
      const e = grid.getTile(tx, ty)?.occupant && builder.enclosures.get(grid.getTile(tx, ty).occupant);
      return !!e && WATERS[e.habitat] !== undefined;
    };
    this.bridgeGroup = buildBridgeGroup(this.world, T, { tex: (n, c) => this.tex(n, c), isWater, basinBottom: BASIN_BOTTOM });
    this.s3.add(this.bridgeGroup);
  }

  // How high a visitor or keeper walks: on a bridge, up or down its stairs (src/sim/bridge.js, personHeight).
  heightOf(p) {
    this.personH ??= new Map();
    if (this.personH.size > 500) this.personH.clear();
    const prev = this.personH.get(p.id) ?? 0;
    // on a feeding platform: its deck, up or down its stairs (src/sim/feeding.js)
    const pt = p.pos && this.world.grid.getTile(Math.round(p.pos.x), Math.round(p.pos.y));
    if (pt?.platform) {
      const hp = platformHeightAt(this.world.builder, p.pos.x, p.pos.y);
      this.personH.set(p.id, hp);
      return hp;
    }
    // at the mini-golf (src/sim/minigolf.js): up and down its hill, as its round says
    if (p.state === 'golf') return p.golf?.h ?? 0;
    // at the Veillée des légendes (src/sim/veillee.js): along its path and between its benches
    if (p.state === 'veillee') return p.veil?.h ?? 0;
    // queuing for the Petit Train: up its station's platform, or on its entry ramp
    if (p.state === 'queuing' && p.target?.kind === 'train') {
      const tr = this.world.builder.trains?.get(p.target.id);
      if (tr) return stationHeightAt(tr.station, p.pos.x, p.pos.y);
    }
    // up on a bridge, or down in a tunnel under a basin (src/sim/tunnel.js)
    const h = prev < -0.01 ? personDepth(this.world.builder.tunnels.values(), p, prev)
      : personHeight(this.world.builder.bridges.values(), p, prev) || personDepth(this.world.builder.tunnels.values(), p, prev);
    this.personH.set(p.id, h);
    return h;
  }

  // ---------------------------------------------------------------- buildings and scenery

  stripes(a, b) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 8;
    const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * 8, 0, 8, 8); }
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  buildBuildings() {
    const old = this.buildGroup;
    if (old) this.s3.remove(old);
    const group = (this.buildGroup = new THREE.Group());
    this.s3.add(group);
    const garden = new Map(); // variant -> { matrices, ids }
    for (const l of this.lecterns ?? []) l.sign.texture.dispose();
    const lecterns = (this.lecterns = []); // { b, sign }
    const feedings = (this.feedings = []); // { b, fp (once its model is loaded) }
    const veillees = (this.veillees3d = []); // { b, g (once its model is loaded) }
    const services = (this.services3d = []); // { b, g (once its model is loaded) }: toilets, fountains, shelters, maps
    this.mapKey = null; // (the park maps: drawn again once built)
    for (const b of this.world.builder.buildings.values()) this.addBuilding(group, b, { garden, lecterns, feedings, veillees, services });
    // the Dragon's ziplines (src/render3d/zipline3d.js): tower, platform, cable, and a trolley riding it (syncZiplines)
    const ziplines = (this.ziplines3d = []);
    for (const z of this.world.builder.ziplines.values()) {
      this.ziplineKit().then((kit) => {
        if (this.buildGroup !== group) return; // rebuilt meanwhile
        const n = Number(String(z.id).replace(/\D/g, '')) || 0;
        const zg = buildZipline(kit, z, geometryOf(z), T, this.spawn(ZIPLINE_MODELS[n % ZIPLINE_MODELS.length], 1.75), this.spawn(ZIPLINE_STAFF, 1.8));
        group.add(zg.group);
        ziplines.push(zg);
      }).catch((err) => console.error(err));
    }
    // the Petit Train (src/render3d/train3d.js): its station, track and observation signs (the rame: syncTrains)
    this.trainKey = this.trainsKey();
    for (const g of this.trackGroups ?? []) disposeTrack(g); // (the previous ones: their ribbons' geometries)
    this.trackGroups = [];
    for (const train of this.world.builder.trains?.values() ?? []) {
      try {
        const tg = buildTrack(train, this.trainCurve(train), T, {
          grid: this.world.grid, enclosures: this.world.builder.enclosures.values(),
          asphalt: this.parking3d?.asphalt ?? (this.trackAsphalt ??= new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.92 })),
        });
        this.trackGroups.push(tg);
        group.add(tg);
      } catch (err) { console.error(err); }
      this.model('train-station').then((m) => {
        if (!this.live(group)) return;
        const st = buildStation(m, train.station, T);
        st.userData.buildingId = train.id; // (clicked: the station's card)
        group.add(st);
      }).catch((err) => console.error(err));
    }
    // the entrance gate (open), across the entrance path
    const { tx, ty } = this.world.entrance;
    this.props().then((props) => {
      if (!this.live(group)) return; // rebuilt meanwhile
      const gate = props.get('entranceGate');
      if (gate) group.add(instanceGroup(gate, [place(tx * T, 0, ty * T, 0, 3.7 / gate.userData.size.x)], { base: null }));
    }).catch((err) => console.error(err));
    this.addGarden(group, garden);
  }

  // Whether a group being filled (the buildings, or the preview of what is being placed) is still shown.
  live(group) {
    return group === this.buildGroup || group === this.previewGroup;
  }

  // Building `b` into `group` (some parts once their model is loaded); the garden decorations are gathered in
  // acc.garden (drawn together by addGarden), the lecterns' signs and feeding platforms listed in acc.
  // acc.preview: only the look of it (no sign).
  addBuilding(group, b, acc) {
    const { garden, lecterns, feedings } = acc;
    let cx = ((b.x0 + b.x1) / 2) * T, cz = ((b.y0 + b.y1) / 2) * T;
    // standing on a path (src/sim/pathfurniture.js): at the edge behind it, the middle of the path left free
    if (b.onPath) {
      const back = turnOffset(0, -1, b.rot ?? 0);
      cx += back.dx * (T / 2 - 0.3);
      cz += back.dy * (T / 2 - 0.3);
    }
    if (b.type === 'snack') {
      // the stand the player chose in the Snack menu: the Kraken's waffles or the Dragon's grill (src/config/stands.js)
      const { model, width, front, fire } = standOf(b);
      // a real kiosk next to the visitors: counter about waist high, its vendor as tall as them
      // (3.1 m across or more: it overhangs its tile a little)
      this.placeModel(group, model, cx, cz, width, this.facing(b) + front, b.id);
      if (fire) this.addFire(group, cx, cz, this.facing(b) + front, fire);
    } else if (b.type === 'atm') {
      // the cash machine (src/assets/3d/atm.glb.json, from models/parking/ATM.fbx): 0.67 m wide, its screen
      // toward the path
      this.placeModel(group, 'atm', cx, cz, 0.67, this.facing(b), b.id);
    } else if (b.type === 'lectern') {
      // an information lectern (src/render3d/lectern3d.js), its sloping top toward the path; its sign is drawn
      // by updateLecterns
      this.placeModel(group, 'lectern', cx, cz, LECTERN_WIDTH, this.facing(b), b.id);
      if (acc.preview) return;
      const sign = makeSign();
      sign.group.position.set(cx, 0, cz);
      sign.group.rotation.y = this.facing(b);
      sign.group.userData.buildingId = b.id;
      group.add(sign.group);
      lecterns.push({ b, sign });
    } else if (b.type === 'feedingPlatform') {
      // the kraken feeding platform on its 4 x 2 tiles, its pontoon over the basin (src/render3d/feeding3d.js);
      // its winch, chain and basket moved by syncFeeding
      const f = { b, fp: null };
      feedings.push(f);
      this.model('feeding').then((m) => {
        if (!this.live(group)) return; // rebuilt meanwhile
        f.fp = buildFeedingPlatform(m.scene, b, layoutOf(b), T, BASIN_BOTTOM);
        group.add(f.fp.group);
      }).catch((err) => console.error(err));
    } else if (b.type === 'labyrinth') {
      // the minotaur's labyrinth on its 8 x 7 tiles (src/render3d/labyrinth3d.js)
      this.model('labyrinth').then((m) => {
        if (!this.live(group)) return; // rebuilt meanwhile
        group.add(buildLabyrinth(m.scene, b, T, (n, c) => this.tex(n, c)));
      }).catch((err) => console.error(err));
    } else if (b.type === 'minigolf') {
      // the mini-golf of the monsters on its 9 x 7 tiles (src/render3d/minigolf3d.js); its cashier: syncGolfCashiers
      this.model('minigolf').then((m) => {
        if (!this.live(group)) return; // rebuilt meanwhile
        group.add(buildMinigolf(m.scene, b, T));
      }).catch((err) => console.error(err));
    } else if (b.type === 'veillee') {
      // the Veillée des légendes on its 5 x 5 tiles (src/render3d/veillee3d.js); its lanterns lit by syncVeillees,
      // its storyteller and its spectre too
      const v = { b, g: null };
      acc.veillees?.push(v);
      this.model('veillee').then((m) => {
        if (!this.live(group)) return; // rebuilt meanwhile
        v.g = buildVeillee(m.scene, b, T);
        group.add(v.g);
      }).catch((err) => console.error(err));
    } else if (['toilets', 'fountain', 'refuge', 'parkMap', 'firstAid', 'banquet'].includes(b.type)) {
      // the park's services (src/render3d/services3d.js, parkmap3d.js): their doors, water, rain and page moved
      // by syncServices
      const s = { b, g: null };
      acc.services?.push(s);
      const name = SERVICE_MODELS[b.type];
      const rot = tileRot(this.world.grid, b);
      this.model(name).then((m) => {
        if (!this.live(group)) return; // rebuilt meanwhile
        s.g = b.type === 'toilets' ? buildToilets(m, b, T) : b.type === 'fountain' ? buildFountain(m, b, T, rot)
          : b.type === 'refuge' ? buildRefuge(m, b, T) : b.type === 'firstAid' ? buildFirstAid(m, b, T)
          : b.type === 'banquet' ? buildBanquet(m, b, T) : buildParkMap(m, b, T, rot);
        if (b.type === 'parkMap') this.mapKey = null;
        group.add(s.g);
      }).catch((err) => console.error(err));
    } else if (b.type === 'souvenir') {
      // the same: the edge of its roof about 2.4 m up, its dragon on top about 3.8 m
      this.placeModel(group, 'fabrique-a-monstres', cx, cz, 3.25, this.facing(b), b.id);
    } else if (b.type === 'hatchery') {
      this.placeIncubator(group, cx, cz, b.id);
    } else if (b.type === 'expeditionBase') {
      // a military tent about 3 m tall on its 3 x 3 tiles (the model is very wide for its height: it overhangs them a little)
      // furnished inside (seen through its door and windows): models/blender/musee-decors.blend, scene TentInterior
      this.placeModel(group, 'expedition-base', cx, cz, (b.x1 - b.x0 + 1) * T * 1.13, this.faceToPath(b), b.id, 'expedition-interior');
    } else {
      // a garden decoration: the one picked in the Furniture menu (older games: picked from its id)
      const n = Number(String(b.id).replace(/\D/g, '')) || 0;
      const v = GARDEN.find((g) => g.name === b.look) ?? GARDEN[n % GARDEN.length];
      const rot = b.rot != null ? quarterAngle(b.rot) : v.facePath ? this.faceToPath(b) : (n * 2.39996) % (Math.PI * 2);
      const g = garden.get(v.name) ?? garden.set(v.name, { v, items: [], ids: [] }).get(v.name);
      g.items.push({ cx, cz, rot });
      g.ids.push(b.id);
    }
  }

  // The garden decorations gathered by addBuilding, each kind drawn by instancing.
  addGarden(group, garden) {
    if (!garden.size) return;
    const needDecor = [...garden.values()].some((g) => g.v.decor);
    Promise.all([this.props(), needDecor ? this.decorNodes() : new Map()]).then(([props, decor]) => {
      if (!this.live(group)) return; // rebuilt meanwhile
      for (const { v, items, ids } of garden.values()) {
        const tpl = v.decor ? decor.get(v.decor) : props.get(v.name);
        if (!tpl) continue;
        // its size: props in metres (largest side, or height), decorations in tiles
        const size = tpl.userData.size;
        const k = v.decor ? T : v.height ? v.height / size.y : v.width / Math.max(size.x, size.z);
        const mats = items.map(({ cx, cz, rot }) => place(cx, 0, cz, rot, k));
        group.add(instanceGroup(tpl, mats, { base: v.decor ? tpl.parent : null, ids }));
      }
    }).catch((err) => console.error(err));
  }

  // Live flames in a stand's oven (the Dragon's mouth): two flat layers of fire, one a little in front of the
  // other, drawn by a shader (rising noise, hot at the base, tongues licking up) and moved by the shared clock
  // this.fireTime (see update). `f`: { x, y (its base), z, w, h } in metres in the stand's frame (src/config/stands.js).
  addFire(group, cx, cz, rot, f) {
    this.fireTime ??= { value: 0 };
    this.fireGeo ??= new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); // its base at y = 0
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const [k, seed] of [[0, 0], [1, 7.3]]) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: this.fireTime, uSeed: { value: seed }, uLayer: { value: k } },
        vertexShader: FIRE_VERTEX,
        fragmentShader: FIRE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.fireGeo, mat);
      // the front layer: a little narrower and lower, closer to the visitors
      const dz = f.z + k * 0.06, w = f.w * (1 - k * 0.15), h = f.h * (1 - k * 0.25);
      mesh.position.set(cx + f.x * c + dz * s, f.y, cz - f.x * s + dz * c);
      mesh.rotation.y = rot;
      mesh.scale.set(w, h, 1);
      mesh.renderOrder = 4;
      group.add(mesh);
    }
  }

  // The props (Poly Haven models) and the enclosure decorations, loaded once (see scenery.js).
  props() {
    this.propsP ??= this.model('props').then((m) => prepareProps(m.gltf));
    return this.propsP;
  }

  decorNodes() {
    this.decorP ??= this.model('decor').then((m) => prepareDecor(m.scene));
    return this.decorP;
  }

  // The decorations and shelters inside the enclosures, rebuilt with the park; copies of the same one are
  // drawn together (instancing). In water they sit lower, their waterline at the surface.
  buildDecor() {
    const old = this.decorGroup;
    if (old) this.s3.remove(old);
    const group = (this.decorGroup = new THREE.Group());
    this.s3.add(group);
    const byNode = new Map();
    const add = (name, m) => (byNode.get(name) ?? byNode.set(name, []).get(name)).push(m);
    const shelters = [];
    const WATER_Y = WATER_LEVEL, BOTTOM = -0.9;
    // in the deep basins, what stands in the water stands on a rock rising from the bottom (BASIN_BOTTOM)
    const rocks = [];
    for (const m of this.rockMeshes ?? []) { m.geometry.dispose(); m.material.dispose(); }
    this.rockMeshes = [];
    for (const e of this.world.builder.enclosures.values()) {
      const wet = WATERS[e.habitat] !== undefined;
      const y = (wl) => (wet ? Math.max(BOTTOM, WATER_Y - wl * T) : 0);
      for (const d of e.decor ?? []) {
        if (!ENCLOSURE_DECOR[d.type]) continue;
        // the variant, turned differently, picked from the tile (as the menu icons, render-decor.mjs: 0 or 140 degrees)
        const v = (d.tx * 7 + d.ty * 13) % 2;
        // (turned by the player when placed: d.rot)
        const rot = d.rot != null ? quarterAngle(d.rot) : v ? THREE.MathUtils.degToRad(140) : 0;
        add(d.type, { tx: d.tx, ty: d.ty, rot, y, k: DECOR_SCALE[d.type], wet });
      }
      const sh = e.shelter;
      // centred on its n x n tiles (3, or 2 for an old one), its entrance toward +y (+z here): a model of
      // shelters.glb (made for 3 x 3 tiles, models/blender/musee-decors.blend), scaled to its monster
      if (sh) {
        const n = shelterSize(sh);
        shelters.push({ name: `shelter-${sh.family}`, tx: sh.tx + (n - 1) / 2, ty: sh.ty + (n - 1) / 2, y, k: (SHELTER_MODEL_SCALE[sh.family] ?? 0.55) * (n / 3), rot: quarterAngle(sh.rot ?? 0) });
        if (wet) rocks.push({ x: (sh.tx + (n - 1) / 2) * T, z: (sh.ty + (n - 1) / 2) * T, top: WATER_Y - 0.06, r: 0.42 * n * T, seed: sh.tx * 7 + sh.ty });
      }
    }
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3e4c48, roughness: 0.95, flatShading: true });
    const addRocks = (rocks) => {
      for (const r of rocks) {
        const h = r.top - BASIN_BOTTOM;
        const geo = new THREE.CylinderGeometry(r.r * 0.8, r.r * 1.15, h, 7, 3);
        // a little uneven, the same every time (from its tile)
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const n = Math.sin(r.seed * 12.9898 + i * 78.233) * 43758.5453;
          const j = 1 + 0.16 * (n - Math.floor(n) - 0.5);
          p.setXYZ(i, p.getX(i) * j, p.getY(i), p.getZ(i) * j);
        }
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, rockMat);
        m.position.set(r.x, BASIN_BOTTOM + h / 2, r.z);
        m.rotation.y = r.seed;
        m.receiveShadow = true;
        group.add(m);
        this.rockMeshes.push(m);
      }
    };
    addRocks(rocks);
    if (shelters.length) {
      this.shelterP ??= this.model('shelters').then((m) => prepareDecor(m.scene));
      this.shelterP.then((nodes) => {
        if (this.decorGroup !== group) return; // rebuilt meanwhile
        for (const it of shelters) {
          // the kraken's: a sea cave sculpted in src/render3d/seacave.js (the model's is left)
          const node = it.name === 'shelter-water' ? null : nodes.get(it.name);
          if (!node && it.name !== 'shelter-water') continue;
          const obj = node ? node.clone(true) : seaCave((n, c) => this.tex(n, c));
          obj.position.set(it.tx * T, it.y(0), it.ty * T);
          obj.scale.setScalar(T * it.k);
          obj.rotation.y = it.rot;
          group.add(obj);
        }
      }).catch((err) => console.error(err));
    }
    if (!byNode.size) return;
    this.decorNodes().then((nodes) => {
      if (this.decorGroup !== group) return; // rebuilt meanwhile
      for (const [name, list] of byNode) {
        const node = nodes.get(name);
        if (!node) continue;
        const wl = node.userData.waterline ?? 0;
        const items = list.map((it) => ({ x: it.tx * T, z: it.ty * T, matrix: place(it.tx * T, it.y(wl), it.ty * T, it.rot, T * (it.k ?? 1)) }));
        group.add(chunkedInstances(node, items, 40, { base: node.parent }));
        // in a basin, on its rock, up to where it stands
        addRocks(list.filter((it) => it.wet).map((it) => ({ x: it.tx * T, z: it.ty * T, top: it.y(wl) + 0.05, r: 0.34 * T, seed: it.tx * 31 + it.ty * 17 })));
      }
    }).catch((err) => console.error(err));
  }

  // A building model on its tiles: `width` metres across (its widest side), turned by `rot` (radians),
  // standing on the ground. Loaded in the background. `id`: the building's, for clicks.
  // `inside`: a model of what is inside it, made in the same frame as it (the tent's furnishings), placed with it.
  placeModel(group, name, cx, cz, width, rot = 0, id = null, inside = null) {
    this.model(name).then((m) => {
      if (!this.live(group)) return; // rebuilt meanwhile
      const obj = m.scene.clone(true);
      const size = m.box.getSize(new THREE.Vector3());
      const s = width / Math.max(size.x, size.z);
      const inner = new THREE.Group();
      obj.scale.setScalar(s);
      // centred on the tiles, its feet on the ground
      obj.position.set(-((m.box.min.x + m.box.max.x) / 2) * s, -m.box.min.y * s, -((m.box.min.z + m.box.max.z) / 2) * s);
      inner.add(obj);
      inner.position.set(cx, 0, cz);
      inner.rotation.y = rot;
      inner.userData.buildingId = id;
      obj.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = true;
      });
      group.add(inner);
      if (inside) {
        this.model(inside).then((mi) => {
          const io = mi.scene.clone(true);
          io.scale.setScalar(s);
          io.position.copy(obj.position);
          io.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
          inner.add(io);
        }).catch((err) => console.error(err));
      }
    }).catch((err) => console.error(err));
  }

  // The signs of the information lecterns: redrawn when the monster presented changes, or once its picture is made.
  updateLecterns() {
    for (const { b, sign } of this.lecterns ?? []) {
      const species = lecternSpecies(this.world.builder, this.world.monsters, b);
      const portrait = species ? imageOf(this.portrait(species, 192, 192)) : null;
      const key = `${species}:${!!portrait}`;
      if (sign.key === key) continue;
      sign.key = key;
      drawSign(sign, signInfo(species), portrait);
    }
  }

  // The turn (radians) that points a building's front (+z of its model) toward a path next to it.
  faceToPath(b) {
    return quarterAngle(faceToPath(this.world.grid, b.x0, b.y0, b.x1, b.y1));
  }

  // The turn of a building: the one chosen when it was placed, else facing its path (older saved games).
  facing(b) {
    return b.rot != null ? quarterAngle(b.rot) : this.faceToPath(b);
  }

  // The incubator (models/incubator.glb, 5 places for eggs: nodes EggSlot_01..05) on its 2 x 2 tiles.
  placeIncubator(group, cx, cz, id = null) {
    this.eggSlots = [];
    this.eggs3d = new Map();
    this.model('incubator').then((m) => {
      if (!this.live(group)) return; // rebuilt meanwhile
      const inc = m.scene.clone(true);
      const size = m.box.getSize(new THREE.Vector3());
      // about 2.8 m across and 3 m tall: big enough for its five 80 cm eggs under the glass bell
      const s = 2.8 / Math.max(size.x, size.z);
      inc.scale.setScalar(s);
      inc.position.set(cx, -m.box.min.y * s, cz);
      inc.userData.buildingId = id;
      inc.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = true;
        if (o.material.transparent) {
          // the glass bell: drawn after the eggs, never hiding them
          o.material = o.material.clone();
          o.material.depthWrite = false;
          o.renderOrder = 3;
          o.castShadow = false;
        }
      });
      group.add(inc);
      for (let i = 1; i <= 5; i++) {
        const slot = inc.getObjectByName(`EggSlot_0${i}`);
        if (slot) this.eggSlots.push(slot);
      }
    }).catch((err) => console.error(err));
  }

  // One egg mesh per species: an egg shape, its shell coloured like the monster's habitat.
  eggMesh(egg) {
    const LOOK = {
      dragonnet: { color: 0x9a2e1c, spots: 0x2a1410, glow: 0xff6a1a },
      kraken: { color: 0x2f7f86, spots: 0x123c44, glow: 0x5ee0e6 },
      spectre: { color: 0x5b4a78, spots: 0x231a33, glow: 0xb48cff },
      golem: { color: 0x6f7a52, spots: 0x3c4430, glow: 0xffc94a },
      yeti: { color: 0xdfe8f2, spots: 0x9fb4c8, glow: 0x9fd8ff },
    }[egg.speciesId] ?? { color: 0xe8dcc0, spots: 0x8a7a5a, glow: 0xffffff };
    if (!this.eggGeo) {
      // profile of an egg (narrower at the top), turned around its axis; 1 unit tall, bottom at y = 0
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, a = t * Math.PI;
        pts.push(new THREE.Vector2(Math.sin(a) * 0.36 * (1 - 0.18 * t), (1 - Math.cos(a)) / 2));
      }
      this.eggGeo = new THREE.LatheGeometry(pts, 28);
    }
    // speckles: a small canvas painted once per species
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = `#${LOOK.color.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = `#${LOOK.spots.toString(16).padStart(6, '0')}`;
    let seed = [...egg.speciesId].reduce((s0, ch) => s0 + ch.charCodeAt(0), 1);
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 60; i++) {
      g.beginPath();
      g.ellipse(rnd() * 128, rnd() * 64, 1 + rnd() * 3.5, 1 + rnd() * 2.5, rnd() * 3, 0, 6.3);
      g.fill();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    const mat = new THREE.MeshPhysicalMaterial({
      map, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.4,
      emissive: new THREE.Color(LOOK.glow), emissiveIntensity: 0,
    });
    if (egg.rare) mat.sheen = 1; // a rare egg shimmers a little
    const mesh = new THREE.Mesh(this.eggGeo, mat);
    mesh.castShadow = true;
    const pivot = new THREE.Group(); // rocks around its base
    pivot.add(mesh);
    return pivot;
  }

  // Shows the eggs of the hatchery in the incubator's places; they glow brighter and start to rock as
  // hatching gets near, and shake when ready.
  updateEggs(time) {
    if (!this.eggSlots?.length) return;
    const total = BALANCE.hatchTimeSec;
    const eggs = this.world.hatchery.eggs.slice(0, this.eggSlots.length);
    const seen = new Set();
    eggs.forEach((egg, i) => {
      seen.add(egg.id);
      let e = this.eggs3d.get(egg.id);
      const slot = this.eggSlots[i];
      if (!e) {
        e = this.eggMesh(egg);
        e.userData.phase = Math.random() * 6;
        this.eggs3d.set(egg.id, e);
      }
      if (e.parent !== slot) slot.add(e);
      // the slots are in the model's (scaled) units: a monster egg about 80 cm tall
      e.scale.setScalar(0.8 / slot.getWorldScale(new THREE.Vector3()).x);
      const p = egg.ready ? 1 : Math.min(1, 1 - egg.remainingSec / total);
      const ph = e.userData.phase;
      const rock = egg.ready ? 0.22 * Math.sin(time * 14 + ph) : p > 0.75 ? 0.08 * Math.sin(time * 4 + ph) * Math.max(0, Math.sin(time * 0.9 + ph)) : 0;
      e.rotation.set(rock, 0, rock * 0.6);
      const mesh = e.children[0];
      mesh.material.emissiveIntensity = (0.05 + 0.5 * p * p) * (0.75 + 0.25 * Math.sin(time * 2 + ph));
    });
    for (const [id, e] of this.eggs3d) {
      if (seen.has(id)) continue;
      e.removeFromParent();
      this.eggs3d.delete(id);
    }
  }

  // The forest around the park: Poly Haven fir and pine saplings grown to tree size, drawn by areas
  // (instancing, the areas out of view are skipped).
  buildTrees() {
    const { grid } = this.world;
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const trees = [];
    for (let ty = -RING; ty < grid.h + RING; ty += 1.4) {
      for (let tx = -RING; tx < grid.w + RING; tx += 1.4) {
        const out = Math.max(-tx, -ty, tx - grid.w + 1, ty - grid.h + 1);
        if (out < 2) continue;
        if (rnd() > 0.32 + out * 0.11) continue;
        const x = (tx + rnd() * 0.9) * T, z = (ty + rnd() * 0.9) * T;
        // a clearing in front of the entrance gate, where the visitors come from; none on the road and the car park
        if (Math.hypot(x / T - this.world.entrance.tx, z / T - this.world.entrance.ty) < 8) continue;
        if (this.parking3d?.blocks(x / T, z / T)) continue;
        trees.push({ x, z, fir: rnd() < 0.35, h: 5 + rnd() * 4 + out * 0.3, rot: rnd() * 6.28 });
      }
    }
    // by areas of 30 m: near the camera the full trees, further the light pine (see updateForest)
    const CELL = 30;
    const areas = new Map();
    for (const t of trees) {
      const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`;
      (areas.get(k) ?? areas.set(k, []).get(k)).push(t);
    }
    const token = (this.treeToken = (this.treeToken ?? 0) + 1);
    this.props().then((props) => {
      if (token !== this.treeToken) return; // rebuilt meanwhile
      if (this.forestGroup) this.s3.remove(this.forestGroup);
      const group = (this.forestGroup = new THREE.Group());
      const low = props.get('pineTreeLow');
      this.forest = [];
      for (const list of areas.values()) {
        const near = new THREE.Group();
        for (const [name, fir] of [['firTree', true], ['pineTree', false]]) {
          const tpl = props.get(name);
          const mine = list.filter((t) => t.fir === fir);
          if (tpl && mine.length) near.add(instanceGroup(tpl, mine.map((t) => place(t.x, 0, t.z, t.rot, t.h / tpl.userData.size.y)), { base: null }));
        }
        // (far away, no shadows: they would fall outside the shadowed square anyway)
        const far = low ? instanceGroup(low, list.map((t) => place(t.x, 0, t.z, t.rot, t.h / low.userData.size.y)), { base: null, shadow: false }) : null;
        const cx = list.reduce((a, t) => a + t.x, 0) / list.length, cz = list.reduce((a, t) => a + t.z, 0) / list.length;
        group.add(near);
        if (far) group.add(far);
        this.forest.push({ x: cx, z: cz, near, far });
      }
      this.s3.add(group);
      this.treeCount = trees.length;
    }).catch((err) => console.error(err));
  }

  // The areas of forest near the camera with their full trees, the others with the light ones.
  updateForest(camera) {
    const NEAR = 45;
    for (const a of this.forest ?? []) {
      const d = Math.hypot(camera.position.x - a.x, camera.position.z - a.z, camera.position.y);
      a.near.visible = !a.far || d < NEAR;
      if (a.far) a.far.visible = !a.near.visible;
    }
  }

  // ---------------------------------------------------------------- models

  // A model, loaded once: fetched as JSON, its .glb bytes decoded here and parsed by three.js.
  model(name) {
    if (!this.models.has(name)) {
      const p = fetch(asset(`${name}.glb.json`))
        .then((r) => {
          if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
          return r.json();
        })
        .then(({ glb }) => {
          const bin = atob(glb), bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return this.loader.parseAsync(bytes.buffer, '');
        })
        .then((g) => {
          // no weapon in anyone's hand (src/render3d/weapons.js): taken out before the model is measured
          const weapons = [];
          g.scene.traverse((o) => { if (isWeapon(o.name)) weapons.push(o); });
          for (const o of weapons) o.removeFromParent();
          g.scene.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              o.frustumCulled = false; // skinned: its bounds do not follow the animation
            }
          });
          if (name === VISITEUSE) prepareVisiteuse(g.animations); // (her clips that walk forward: held in place)
          const box = new THREE.Box3().setFromObject(g.scene);
          return { scene: g.scene, animations: g.animations, box, gltf: g };
        });
      this.models.set(name, p);
    }
    return this.models.get(name);
  }

  // What the zipline model gives to build ziplines (src/render3d/zipline3d.js ziplineKit), once loaded.
  ziplineKit() {
    this.zipKitP ??= this.model('zipline').then((m) => (this.zipKit = ziplineKit(m.scene)));
    return this.zipKitP;
  }

  // A new animated copy of a model, `height` metres tall, its feet at y = 0.
  async spawn(name, height) {
    const m = await this.model(name);
    const inner = SkeletonUtils.clone(m.scene);
    const size = m.box.max.y - m.box.min.y;
    const s = height / size;
    inner.scale.setScalar(s);
    inner.position.y = -m.box.min.y * s;
    const obj = new THREE.Group();
    obj.add(inner);
    const mixer = new THREE.AnimationMixer(inner);
    const actions = {};
    for (const clip of m.animations) actions[clip.name] = mixer.clipAction(clip);
    const e = { obj, mixer, actions, current: null };
    return name === VISITEUSE ? setUpVisiteuse(e) : e;
  }

  play(e, name, fade = 0.3) {
    if (e.current === name || !e.actions[name]) return;
    const next = e.actions[name];
    next.reset().play();
    if (e.current) e.actions[e.current].crossFadeTo(next, fade, false);
    e.current = name;
  }

  // Follows a list of { id, x, y (tiles), ... } with 3D bodies: creates, moves, turns, animates, removes.
  sync(map, items, make, dt) {
    const seen = new Set();
    for (const it of items) {
      seen.add(it.id);
      let e = map.get(it.id);
      if (!e) {
        e = { loading: true };
        map.set(it.id, e);
        make(it).then((body) => {
          if (map.get(it.id) !== e) return;
          Object.assign(e, body, { loading: false, kind: it.kind, height: it.h, modelName: it.model });
          e.obj.position.set(it.x * T, 0, it.y * T);
          this.s3.add(e.obj);
        }).catch(() => { e.failed = true; }); // this model could not be loaded: nobody drawn
        continue;
      }
      if (e.loading) continue;
      // (another model for it now: the test mode's "only her"; drawn again, the next time round)
      if (it.model && e.modelName && e.modelName !== it.model) {
        if (e.obj) this.s3.remove(e.obj);
        if (e.bubble) this.s3.remove(e.bubble);
        map.delete(it.id);
        continue;
      }
      const nx = it.x * T, nz = it.y * T;
      const dx = nx - e.obj.position.x, dz = nz - e.obj.position.z;
      const d = Math.hypot(dx, dz);
      const speed = d / Math.max(dt, 1e-3);
      e.obj.position.set(nx, it.y3 ?? 0, nz);
      e.obj.visible = it.visible !== false;
      e.moving = (e.moving ?? 0) * 0.8 + (speed > 0.15 ? 0.2 : 0);
      if (it.drive?.sprite.anims?.currentAnim) {
        this.followAnimation(e, it.drive, d > 0.002 ? Math.atan2(dx, dz) : it.face ?? null, dt, it.swims);
      } else {
        if (d > 0.002) this.turnTo(e, Math.atan2(dx, dz), dt);
        else if (it.face != null) this.turnTo(e, it.face, dt);
        this.play(e, e.moving > 0.5 ? it.walk : it.idle);
        if (e.actions?.[it.walk]) e.actions[it.walk].timeScale = it.walkScale ?? 1;
        if (it.idleScale != null && e.actions?.[it.idle]) e.actions[it.idle].timeScale = it.idleScale;
      }
      e.mixer.update(dt);
      this.syncBubble(e, it.bubble, it.icon);
    }
    for (const [id, e] of map) {
      if (seen.has(id)) continue;
      if (e.obj) this.s3.remove(e.obj);
      e.breath?.dispose();
      e.water?.dispose();
      if (e.bubble) this.s3.remove(e.bubble);
      map.delete(id);
    }
  }

  // The mood bubble of the entity in the game scene (bubble-happy, -bored, -hungry, -scared...) over the head: the
  // picture of src/render/bubbles.js, always facing the camera and the same size on screen whatever the zoom.
  // `icon`: a bubble of the 3D view only (the keeper's alert while chasing).
  syncBubble(e, entry, icon) {
    const key = entry?.bubbleKey ?? icon ?? null;
    if (!key) {
      if (e.bubble) e.bubble.visible = false;
      return;
    }
    if (!e.bubble) {
      e.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false }));
      e.bubble.center.set(0.5, 0);
      e.bubble.renderOrder = 20;
      e.bubble.scale.setScalar(0.06);
      this.s3.add(e.bubble);
    }
    if (e.bubbleKey !== key) {
      e.bubbleKey = key;
      e.bubble.material.map = this.bubbleTexture(key);
      e.bubble.material.needsUpdate = true;
    }
    // (a bubble with no picture: none rather than a blank square)
    e.bubble.visible = e.obj.visible && !!e.bubble.material.map;
    const p = e.obj.position;
    e.bubble.position.set(p.x, p.y + (e.height ?? 1.7) + 0.3, p.z);
  }

  bubbleTexture(key) {
    this.bubbleTex ??= new Map();
    if (!this.bubbleTex.has(key)) {
      // drawn big (src/render/bubbles.js) so it stays sharp
      const img = drawBubble(key, 96);
      if (!img) return null;
      const tx = new THREE.CanvasTexture(img);
      tx.colorSpace = THREE.SRGBColorSpace;
      this.bubbleTex.set(key, tx);
    }
    return this.bubbleTex.get(key);
  }

  turnTo(e, target, dt) {
    let diff = target - e.obj.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    e.obj.rotation.y += diff * Math.min(1, dt * 8);
  }

  // A monster plays what its animation in the hidden game scene plays: the clip of the same behaviour, at the same point of
  // it (the clip's time follows that animation's progress, so speed, pauses and the game speed follow).
  // It faces where it walks, or when still its direction in the game (8 directions, d0 toward +y: dir x 45 degrees).
  // `swims`: in its pool, where it moves with its swimming clip (the kraken's Swim) when it has one.
  followAnimation(e, { sprite, dir }, heading, dt, swims = false) {
    const anims = sprite.anims;
    const parts = anims.currentAnim.key.split('-');
    const kind = parts[parts.length - 2];
    const species = parts[0].replace(/_[a-z]+$/, ''); // "kraken_water" -> "kraken"
    this.turnTo(e, heading ?? (dir * Math.PI) / 4, dt);
    const clips = CLIPS[kind] ?? CLIPS.idle;
    const name = ((swims && (kind === 'walk' || kind === 'run') ? ['Swim', ...clips] : clips).find((c) => e.actions[c])) ?? (e.actions.Idle ? 'Idle' : null);
    if (!name) return;
    this.play(e, name, 0.25);
    const act = e.actions[name];
    e.kind2d = kind;
    if (name === 'Swim') {
      act.timeScale = this.world.speed ?? 1; // the swimming stroke at its own pace (not the 2D crawl's), in game time
      return;
    }
    act.timeScale = 0; // its time is set here
    const p = Math.max(0, Math.min(1, anims.getProgress() || 0));
    const backwards = kind === 'sitdown' || REVERSED[species]?.includes(kind);
    act.time = (backwards ? 1 - p : p) * act.getClip().duration * 0.999;
    e.kind2d = kind;
  }

  // what the animation of a visitor or keeper in the game scene plays and its mood bubble (see followAnimation, syncBubble)
  follow(id) {
    const entry = this.scene?.entitySprites?.get(id);
    return entry?.sprite ? { drive: { sprite: entry.sprite, dir: entry.dir ?? 0 }, bubble: entry } : {};
  }

  syncMonsters(dt) {
    const items = [];
    const gdt = dt * (this.world.speed ?? 1);
    this.divers ??= new Map();
    if (this.divers.size > 200) this.divers.clear();
    // the krakens called to the basket of a feeding show (src/render/feedingshow.js)
    const shows = new Map();
    for (const b of this.world.builder.buildings.values()) {
      if (b.type !== 'feedingPlatform') continue;
      const k = showKraken(this.world.builder, this.world.monsters, b);
      if (k && !shows.has(k.monster.id)) shows.set(k.monster.id, k);
    }
    for (const m of this.world.monsters.values()) {
      if (m.state !== 'enclosed' && m.state !== 'escaped') continue;
      const look = MONSTERS[m.speciesId];
      if (!look) continue;
      const entry = this.scene?.entitySprites?.get(m.id);
      const p = m.state === 'enclosed' && entry?.w ? entry.w : m.pos;
      if (!p) continue;
      const e = m.enclosureId && this.world.builder.enclosures.get(m.enclosureId);
      const inWater = e && HABITAT_FAMILY[e.habitat] === 'water';
      let y3 = (look.hover ?? 0) - (inWater && look.sink ? look.sink * look.height : 0);
      // swimming for real in its deep basin: now and then it dives (src/render/dive.js), not where its tentacles
      // would go through a tunnel's glass, nor while it goes into its shelter
      let dive = 0;
      if (inWater && look.sink) {
        if (!this.divers.has(m.id)) this.divers.set(m.id, createDiver(Math.random));
        const tube = [];
        for (const t of this.world.builder.tunnels.values()) for (const c of t.tube) if (containsTile(e, c.tx, c.ty)) tube.push(c);
        const deepest = Math.max(0, y3 - (BASIN_BOTTOM + 0.35)); // its tentacles (level with it) just over the bottom
        // (and while it comes up to the basket of a feeding show)
        const up = m.state !== 'enclosed' || !!entry?.sv?.stage || !!entry?.atShelter || !!shows.get(m.id)?.pose.krakenSurface;
        dive = stepDiver(this.divers.get(m.id), gdt, diveLimit(p.x, p.y, tube, T, deepest), Math.random, { surface: up });
        y3 -= dive;
      }
      items.push({
        id: m.id, kind: 'monster', h: look.height, x: p.x, y: p.y, y3, species: m.speciesId, walk: look.walk, idle: look.idle,
        visible: (entry?.hideK ?? 1) > 0.3, drive: entry?.sprite ? { sprite: entry.sprite, dir: entry.dir ?? 0 } : null,
        bubble: entry, swims: !!(inWater && look.sink), dive,
      });
    }
    this.sync(this.monsters, items, (it) => this.spawn(it.species, MONSTERS[it.species].height * (0.9 + Math.random() * 0.2)), dt);
    // dragons breathing fire (src/render3d/firebreath3d.js), in game time; the glow of the brightest one
    let glow = 0;
    for (const it of items) {
      const e = this.monsters.get(it.id);
      if (!e?.obj) continue;
      // a kraken in its pool stirs the water (src/render3d/water-fx.js)
      if (it.swims || e.water?.busy) {
        e.water ??= new KrakenWater(this.s3, (e.height ?? 2.4) / 2.4);
        if (it.swims && e.obj.visible && it.dive < 0.6) e.water.update(e.obj, e.kind2d, gdt);
        else {
          e.water.step(gdt);
          // under water: no waves over it, only its bubbles reaching the surface now and then
          if (it.swims && e.obj.visible && gdt > 0 && (e.bubbleT = (e.bubbleT ?? 0) - gdt) <= 0) {
            e.bubbleT = 0.5 + Math.random() * 0.9;
            const o = e.obj.position;
            e.water.addRing(o.x + (Math.random() - 0.5) * 1.4, o.z + (Math.random() - 0.5) * 1.4, 0.03, 0.3 + Math.random() * 0.3, 0.5, 1.3);
          }
        }
      }
      const p = e.obj.visible ? it.bubble?.fireBreath ?? null : null;
      if (p == null && !e.breath?.busy) continue;
      e.neck ??= e.obj.getObjectByName('Neck');
      e.head ??= e.obj.getObjectByName('Head');
      if (!e.neck || !e.head) continue;
      e.breath ??= new FireBreath(this.s3, (e.height ?? 2.2) / 2.2);
      e.breath.pose(e.neck, e.head, p, this.fireTime?.value ?? 0);
      const g = e.breath.update(e.head, p, gdt);
      if (g > glow) {
        glow = g;
        this.breathLight.position.copy(e.breath.mouth).addScaledVector(e.breath.dir, 1.6);
      }
    }
    this.fireTime ??= { value: 0 };
    this.breathLight.intensity = 7 * glow * (0.85 + 0.15 * Math.sin(this.fireTime.value * 23));
  }

  // A picture of a model for the sheets of the menus (its idle pose, seen from the front, a little from the
  // side): a data URL, or null while it is being made. `name`: the model ("golem", "person-men-suit"...).
  portrait(name, w = 96, h = 96) {
    this.portraits ??= new Map();
    if (this.portraits.has(name)) return this.portraits.get(name);
    this.portraits.set(name, null);
    this.model(name).then((m) => {
      const obj = SkeletonUtils.clone(m.scene);
      const idle = m.animations.find((c) => c.name === 'Idle');
      if (idle) {
        const mixer = new THREE.AnimationMixer(obj);
        mixer.clipAction(idle).play();
        mixer.update(0.4);
      }
      this.portraits.set(name, this.snapshot(obj, w, h));
    }).catch((err) => console.error(err));
    return null;
  }

  // A picture of a garden decoration ('parkBench', 'trashCan'...), of the cash machine ('atm') or of a snack
  // stand ('waffles', 'grill') for the menus: a data URL, or null while it is being made.
  thingPortrait(key) {
    this.portraits ??= new Map();
    const id = `thing:${key}`;
    if (this.portraits.has(id)) return this.portraits.get(id);
    this.portraits.set(id, null);
    const stand = { waffles: 'stand-kraken-waffles', grill: 'stand-dragon-grill' }[key];
    if (key === 'zipline') {
      this.ziplineKit().then((kit) => this.portraits.set(id, this.snapshot(makeTower(kit, 0), 96, 96))).catch((err) => console.error(err));
      return null;
    }
    const service = SERVICE_MODELS[key];
    if (service) {
      this.model(service).then((m) => this.portraits.set(id, this.snapshot(m.scene.clone(true), 96, 96, new THREE.Vector3(0.3, 0.8, 1)))).catch((err) => console.error(err));
      return null;
    }
    if (key === 'veillee') {
      this.model('veillee').then((m) => this.portraits.set(id, this.snapshot(m.scene.clone(true), 96, 96, new THREE.Vector3(0.3, 1, 1)))).catch((err) => console.error(err));
      return null;
    }
    if (key === 'minigolf') {
      this.model('minigolf').then((m) => this.portraits.set(id, this.snapshot(m.scene.clone(true), 96, 96, new THREE.Vector3(0.3, 1, 1)))).catch((err) => console.error(err));
      return null;
    }
    if (key === 'trainStation') {
      this.model('train-station').then((m) => this.portraits.set(id, this.snapshot(m.scene.clone(true), 96, 96))).catch((err) => console.error(err));
      return null;
    }
    const make = stand || key === 'atm' || key === 'lectern' || key === 'feedingPlatform' || key === 'labyrinth'
      ? this.model(stand ?? (key === 'feedingPlatform' ? 'feeding' : key)).then((m) => (key === 'labyrinth' ? dressLabyrinth(m.scene, (n, c) => this.tex(n, c)) : m.scene).clone(true))
      : Promise.all([this.props(), this.decorNodes()]).then(([props, decor]) => {
        const v = GARDEN.find((g) => g.name === key);
        const tpl = v?.decor ? decor.get(v.decor) : props.get(key);
        return tpl ? tpl.clone(true) : null;
      });
    // (the labyrinth seen from high up, to see its maze)
    const from = key === 'labyrinth' ? new THREE.Vector3(0.5, 1.3, 1) : undefined;
    make.then((obj) => { if (obj) this.portraits.set(id, this.snapshot(obj, 96, 96, from)); }).catch((err) => console.error(err));
    return null;
  }

  // Renders an object alone, seen from `from` (by default the front and a little from the side), into a w x h picture (data URL).
  snapshot(obj, w, h, from = new THREE.Vector3(0.45, 0.25, 1)) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj, true);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const scene = new THREE.Scene();
    scene.environment = this.s3.environment;
    scene.add(obj, new THREE.HemisphereLight(0xffffff, 0x6a6458, 1.4));
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
    sun.position.set(c.x - 3, c.y + 6, c.z + 5);
    scene.add(sun);
    const cam = new THREE.PerspectiveCamera(28, w / h, 0.01, 1000);
    const r = Math.max(size.y, size.x * 0.9, size.z * 0.9) * 0.6 / Math.tan(THREE.MathUtils.degToRad(14));
    cam.position.copy(c).add(from.clone().normalize().multiplyScalar(r));
    cam.lookAt(c);
    // drawn twice as big, then reduced (smooth edges)
    const W = w * 2, H = h * 2;
    const rt = new THREE.WebGLRenderTarget(W, H);
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const ren = this.renderer, oldAlpha = ren.getClearAlpha(), oldColor = ren.getClearColor(new THREE.Color());
    ren.setRenderTarget(rt);
    ren.setClearColor(0x000000, 0);
    ren.clear();
    ren.render(scene, cam);
    const px = new Uint8Array(W * H * 4);
    ren.readRenderTargetPixels(rt, 0, 0, W, H, px);
    ren.setRenderTarget(null);
    ren.setClearColor(oldColor, oldAlpha);
    rt.dispose();
    const big = document.createElement('canvas');
    big.width = W; big.height = H;
    const img = big.getContext('2d').createImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); // rows bottom-up
    big.getContext('2d').putImageData(img, 0, 0);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d').drawImage(big, 0, 0, w, h);
    return out.toDataURL();
  }

  // The model of a visitor (always the same for a given visitor), of a keeper, of a monster.
  modelOf({ kind, id, speciesId }) {
    if (kind === 'monster') return speciesId;
    if (kind === 'keeper') return KEEPER_MODEL;
    if (visiteuseTest.all || visiteuseTest.ids.has(id)) return VISITEUSE; // (the test mode: everyone as the 40-animation visitor)
    const k = [...String(id)].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) >>> 0;
    return VISITOR_MODELS[k % VISITOR_MODELS.length];
  }

  syncPeople(dt) {
    const px = this.focus.x, pz = this.focus.z, r = this.viewPeople;
    const near = (x, y) => Math.hypot(x * T - px, y * T - pz) < r;
    const items = [];
    for (const v of this.world.visitors) {
      // (the riding ones are drawn by the train, seated: syncTrains)
      if (v.state === 'gone' || v.state === 'riding' || !v.pos || !near(v.pos.x, v.pos.y)) continue;
      // (the ones seated at the Veillée des légendes are drawn by syncVeillees)
      if (v.state === 'veillee' && v.veil?.phase === 'seated') continue;
      // (in a cabin of the toilets, behind its closed door: not seen; seated in a rain shelter: syncVeillees)
      if (v.loo?.hidden || (v.state === 'sheltering' && v.shelter?.seated)) continue;
      // (at the first-aid post behind its lowered blind, or on its table; seated at a banquet: syncVeillees)
      if (v.aid?.hidden || v.aid?.pose || (v.state === 'banquet' && feastPose(v, this.world.builder.buildings.get(v.feast?.id))?.seated)) continue;
      const k = [...v.id].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) >>> 0;
      const model = this.modelOf({ kind: 'visitor', id: v.id });
      const item = { id: v.id, kind: 'visitor', x: v.pos.x, y: v.pos.y, y3: this.heightOf(v), model, walk: v.state === 'fleeing' || v.target?.kind === 'refuge' ? 'Run' : 'Walk', idle: 'Idle', h: 1.62 + (k % 7) * 0.04, face: this.showFacing(v), ...this.follow(v.id) };
      if (model === VISITEUSE) {
        // her own clips for what she does (src/render/visiteuse.js), not the 2D scene's: only its mood bubble kept
        const c = visiteuseClips(v, { time: this.world.time ?? 0, builder: this.world.builder });
        Object.assign(item, { walk: c.move, idle: c.still, idleScale: this.world.speed ?? 1, drive: null });
      }
      items.push(item);
    }
    // the nurse of each first-aid post (src/sim/firstaid.js)
    for (const b of this.world.builder.buildings.values()) {
      const n = b.type === 'firstAid' && b.care?.nurse;
      if (!n || !near(n.x, n.y)) continue;
      items.push({ id: `nurse:${b.id}`, kind: 'nurse', x: n.x, y: n.y, model: NURSE_MODEL, walk: 'Walk', idle: 'Idle', h: 1.68, nurse: true });
    }
    for (const kp of this.world.keepers) {
      if (!kp.pos || !near(kp.pos.x, kp.pos.y)) continue;
      items.push({ id: kp.id, kind: 'keeper', x: kp.pos.x, y: kp.pos.y, y3: this.heightOf(kp), model: KEEPER_MODEL, walk: kp.state === 'chasing' ? 'Run' : 'Walk', idle: 'Idle', h: 1.8, ...this.follow(kp.id), icon: kp.state === 'chasing' ? 'bubble-alert' : null });
    }
    this.sync(this.people, items, (it) => this.spawn(it.model, it.h).then((e) => {
      if (it.nurse) dressNurse(e.obj);
      return e;
    }), dt);
    this.syncGolfGear();
  }

  // The golfers' putters in their right hand and their balls on the course of each mini-golf (src/sim/minigolf.js
  // holdsPutter, golfBall; src/render3d/putter3d.js). How each model holds it: measured once on a copy of its own.
  syncGolfGear() {
    this.putterP ??= this.model(PUTTER_MODEL).then((m) => (this.putterModel = m.scene)).catch((err) => console.error(err));
    this.ballP ??= this.model(BALL_MODEL).then((m) => (this.ballModel = m.scene)).catch((err) => console.error(err));
    this.grips ??= new Map(); // model name -> measureGrips (null while measured, or if it has no right hand)
    this.golfBalls ??= new Map(); // visitor id -> its ball
    const balls = new Set();
    for (const v of this.world.visitors) {
      const e = this.people.get(v.id);
      if (e && !e.loading && e.obj) {
        const want = holdsPutter(v);
        if (want && !this.grips.has(e.modelName)) {
          const name = e.modelName;
          this.grips.set(name, null);
          this.spawn(name, 1.7).then((copy) => this.grips.set(name, measureGrips(copy))).catch((err) => console.error(err));
        }
        holdPutter(e, want, this.grips.get(e.modelName), this.putterModel);
      }
      const at = v.state === 'golf' && this.ballModel && golfBall(v, this.world.builder.buildings.get(v.target?.id));
      if (!at) continue;
      balls.add(v.id);
      let ball = this.golfBalls.get(v.id);
      if (!ball) {
        ball = this.ballModel.clone(true);
        this.golfBalls.set(v.id, ball);
        this.s3.add(ball);
      }
      // (put down against its putter's head, where its golfer holds it, and rolled from there along its lane)
      const head = at.roll < 1 && this.people.get(v.id)?.putter && putterHead(this.people.get(v.id));
      if (head && at.roll === 0) ball.userData.from = { x: head.x / T, y: head.z / T };
      const from = at.roll < 1 && ball.userData.from;
      const p = from ? alongWay([{ ...at.way[0], ...from }, ...at.way.slice(1)], at.roll) : at;
      ball.position.set(p.x * T, at.h + BALL_RADIUS, p.y * T);
      if (at.roll >= 1) ball.userData.from = null;
    }
    for (const [id, ball] of this.golfBalls) {
      if (balls.has(id)) continue;
      this.s3.remove(ball);
      this.golfBalls.delete(id);
    }
  }

  // The height of a visitor (m), always the same for a given visitor (as syncPeople draws it).
  visitorHeight(id) {
    const k = [...String(id)].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) >>> 0;
    return 1.62 + (k % 7) * 0.04;
  }

  // ---------------------------------------------------------------- the Petit Train

  // The curve of a circuit (src/sim/train-track.js buildCurve), cached while its tiles stay the same; null while open.
  trainCurve(train) {
    this.trainCurves ??= new Map();
    const key = `${train.station.x0},${train.station.y0},${train.station.rot}|${train.tiles.map((c) => `${c.tx},${c.ty}${c.tight ? 't' : ''}`).join(';')}`;
    const hit = this.trainCurves.get(train.id);
    if (hit?.key === key) return hit.curve;
    let curve = null;
    try { curve = buildCurve(train); } catch (err) { console.error(err); }
    this.trainCurves.set(train.id, { key, curve });
    return curve;
  }

  // What the static parts of the circuits are drawn from: rebuilt (buildBuildings) when it changes.
  trainsKey() {
    return [...(this.world.builder.trains?.values() ?? [])]
      .map((t) => `${t.id}:${t.station.x0},${t.station.y0},${t.station.rot}|${t.tiles.length}:${t.tiles.at(-1)?.tx},${t.tiles.at(-1)?.ty}:${t.tiles.filter((c) => c.tight).length}|${t.viewpoints.map((v) => `${v.tx},${v.ty}`).join(';')}`)
      .join('/');
  }

  // The rame of each circuit, its passengers and its driver (src/render3d/train3d.js), moved every frame. Built once
  // its models are loaded; a model that cannot be loaded: no rame (logged once).
  syncTrains(dt) {
    const trains = this.world.builder.trains;
    if (!trains) return;
    this.trains3d ??= new Map(); // id -> { t3 (once built), failed }
    if (this.trainsKey() !== this.trainKey) this.buildBuildings();
    let byId = null;
    for (const train of trains.values()) {
      let e = this.trains3d.get(train.id);
      if (!e) {
        e = { t3: null, failed: false };
        this.trains3d.set(train.id, e);
        const driver = this.spawn('train-driver', 1.84).catch((err) => { console.error(err); return null; });
        Promise.all([this.model('train'), driver]).then(([m, body]) => {
          if (this.trains3d.get(train.id) !== e) return;
          e.t3 = buildTrain3d({ train: m, driver: body }, train, T, (id) => this.spawn(this.modelOf({ kind: 'visitor', id }), this.visitorHeight(id)));
          this.s3.add(e.t3.group);
        }).catch((err) => { e.failed = true; console.error(err); });
      }
      if (!e.t3) continue;
      byId ??= new Map(this.world.visitors.map((v) => [v.id, v]));
      try {
        e.t3.update(train, this.trainCurve(train), dt, this.world.events ?? [], { visitors: byId });
      } catch (err) {
        if (!e.warned) console.error(err);
        e.warned = true;
      }
    }
    for (const [id, e] of this.trains3d) {
      if (trains.has(id)) continue;
      e.t3?.dispose();
      this.trains3d.delete(id);
      this.trainCurves?.delete(id);
    }
  }

  // Which way a visitor at its spot of a feeding show looks (radians, as turnTo): at the basket (null otherwise).
  showFacing(v) {
    // at a service (src/sim/fountain.js, toilets.js, refuge.js, parkmap.js): toward the fountain, its cabin's door,
    // out of the shelter, the map it reads
    const toward = (x, y) => Math.atan2(x - v.pos.x, y - v.pos.y);
    if (v.state === 'fountain' && v.fount?.phase === 'at') {
      const b = this.world.builder.buildings.get(v.fount.id);
      return b ? toward(b.x0, b.y0) : null;
    }
    if (v.state === 'toilets' && v.loo?.phase === 'queue') {
      const b = this.world.builder.buildings.get(v.loo.id);
      const d = b && toiletsOf(b).point(TOILETS_CABINS[v.loo.cabin].threshold.x, TOILETS_CABINS[v.loo.cabin].threshold.z);
      return d ? toward(d.x, d.y) : null;
    }
    // standing at a banquet: at the end of its table, at its fountain
    if (v.state === 'banquet') return feastPose(v, this.world.builder.buildings.get(v.feast?.id))?.face ?? null;
    if (v.state === 'sheltering' && v.shelter?.phase === 'wait') {
      const b = this.world.builder.buildings.get(v.shelter.id);
      return b ? quarterAngle(b.rot ?? 0) : null;
    }
    if (v.state === 'watching' && v.reading) {
      const b = this.world.builder.buildings.get(v.reading);
      // (a park map on its path tile: facing its front, the map perhaps beside it)
      if (b?.onPath) return quarterAngle(b.rot ?? 0) + Math.PI;
      return b ? toward(b.x0, b.y0) : null;
    }
    // at the mini-golf: on a tee toward its cup, giving its club back toward the cashier, served facing the window
    if (v.state === 'golf' && v.golf) {
      if (v.golf.face != null) return v.golf.face;
      const b = v.golf.phase === 'served' && this.world.builder.buildings.get(v.target?.id);
      if (!b) return null;
      const c = golfPoint(b, GOLF_POINTS.cashier, 1);
      return Math.atan2(c.x - v.pos.x, c.z - v.pos.y);
    }
    const spot = v.state === 'watching' && v.target?.kind === 'show' ? v.target.spot : null;
    if (!spot || Math.hypot(v.pos.x - spot.x, v.pos.y - spot.y) > 0.01) return null;
    const b = this.world.builder.buildings.get(v.target.id);
    if (!b) return null;
    const { basket } = layoutOf(b);
    return Math.atan2(basket.x - v.pos.x, basket.y - v.pos.y);
  }

  // The vendor behind the counter of each snack stand (src/assets/3d/vendor-snack.glb.json, its clips:
  // Serve, CashRegister, Greeting, Idle and small chores). Serves while a visitor buys at the stand, greets
  // those walking up to it, otherwise waits and now and then does a chore. Not clickable.
  syncVendors(dt) {
    const px = this.focus.x, pz = this.focus.z, r = this.viewPeople;
    const seen = new Set();
    for (const b of this.world.builder.buildings.values()) {
      if (b.type !== 'snack') continue;
      const stand = standOf(b);
      const cx = ((b.x0 + b.x1) / 2) * T, cz = ((b.y0 + b.y1) / 2) * T;
      if (Math.hypot(cx - px, cz - pz) > r) continue;
      seen.add(b.id);
      let e = this.vendors.get(b.id);
      if (!e) {
        e = { loading: true };
        this.vendors.set(b.id, e);
        this.spawn(VENDOR_MODEL, VENDOR_HEIGHT).then((body) => {
          if (this.vendors.get(b.id) !== e) return;
          Object.assign(e, body, { loading: false, until: 0 });
          for (const a of Object.values(e.actions)) {
            if (a.getClip().name !== 'Idle') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
          }
          this.s3.add(e.obj);
        }).catch(() => { e.failed = true; });
        continue;
      }
      if (e.loading || e.failed) continue;
      // at its counter (src/config/stands.js), facing the visitors
      const rot = this.facing(b) + stand.front, { x = 0, y = 0, z = 0, turn = 0 } = stand.vendor ?? {};
      const c = Math.cos(rot), s = Math.sin(rot);
      e.obj.position.set(cx + x * c + z * s, y, cz - x * s + z * c);
      e.obj.rotation.y = rot + turn;
      this.vendorAct(e, b, cx, cz);
      e.mixer.update(dt);
    }
    for (const [id, e] of this.vendors) {
      if (seen.has(id)) continue;
      if (e.obj) this.s3.remove(e.obj);
      this.vendors.delete(id);
    }
  }

  // The feeding platforms' shows (src/render3d/feeding3d.js): the winch, chain and basket where the show has them,
  // and its keeper in front of the winch while it lasts (Idle, facing the cranks). Not clickable.
  syncFeeding(dt) {
    this.feedKeepers ??= new Map(); // platform id -> its keeper { obj, mixer, actions, current }
    const seen = new Set();
    for (const { b, fp } of this.feedings ?? []) {
      if (!fp) continue;
      const s = showState(b);
      fp.update(s.phase === 'show' ? s.t : null, Math.max(0.5, fp.exitY - WATER_LEVEL));
      // the keeper comes up the service stairs through the staff gate before the show, and goes back after it
      // (src/render/feedingshow.js keeperRoute); only after a show seen since the game was loaded does he walk off
      this.feedSeen ??= new Set();
      if (s.phase !== 'wait') this.feedSeen.add(b.id);
      const r = keeperRoute(keeperTime(s, this.feedSeen.has(b.id)));
      fp.setGate(r ? r.gate : 0);
      if (!r) {
        if (s.phase === 'wait') this.feedSeen.delete(b.id);
        continue;
      }
      seen.add(b.id);
      let e = this.feedKeepers.get(b.id);
      if (!e) {
        e = { loading: true };
        this.feedKeepers.set(b.id, e);
        this.spawn(KEEPER_MODEL, 1.8).then((body) => {
          if (this.feedKeepers.get(b.id) !== e) return;
          Object.assign(e, body, { loading: false });
          this.s3.add(e.obj);
        }).catch(() => { e.failed = true; });
        continue;
      }
      if (e.loading || e.failed) continue;
      const a = fp.route[r.from], c = fp.route[r.to];
      e.obj.position.lerpVectors(a, c, r.u);
      // facing where he walks; at the winch, its cranks; at the gate, the gate (on the stairs' top, toward the deck;
      // just past it, back toward the stairs)
      const look = r.walking ? c : r.from === 1 ? fp.route[2] : r.from === 2 ? fp.route[1] : null;
      e.obj.rotation.y = look ? Math.atan2(look.x - a.x, look.z - a.z) : fp.keeper.rot;
      this.play(e, r.walking ? 'Walk' : 'Idle');
      e.mixer.update(dt);
    }
    for (const [id, e] of this.feedKeepers) {
      if (seen.has(id)) continue;
      if (e.obj) this.s3.remove(e.obj);
      this.feedKeepers.delete(id);
    }
  }

  // The cashier of each mini-golf (src/render3d/minigolf3d.js), behind the counter of its chalet: Idle; while a
  // visitor is served at the window, Greeting, CashRegister, GiveBallAndScorecard and GivePutter in turn; while one
  // gives its club back, CollectEquipment, turned toward it (src/sim/minigolf.js cashierState). Not clickable.
  syncGolfCashiers(dt) {
    this.golfCashiers ??= new Map(); // mini-golf id -> its cashier { obj, mixer, actions, current, key }
    const px = this.focus.x, pz = this.focus.z, r = this.viewPeople;
    const seen = new Set();
    for (const b of this.world.builder.buildings.values()) {
      if (b.type !== 'minigolf') continue;
      const at = cashierPlace(b, T);
      if (Math.hypot(at.x - px, at.z - pz) > r) continue;
      seen.add(b.id);
      let e = this.golfCashiers.get(b.id);
      if (!e) {
        e = { loading: true };
        this.golfCashiers.set(b.id, e);
        this.spawn(CASHIER_MODEL, CASHIER_HEIGHT).then((body) => {
          if (this.golfCashiers.get(b.id) !== e) return;
          Object.assign(e, body, { loading: false, key: null });
          for (const a of Object.values(e.actions)) {
            if (a.getClip().name !== 'Idle') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
          }
          this.s3.add(e.obj);
        }).catch(() => { e.failed = true; });
        continue;
      }
      if (e.loading || e.failed) continue;
      e.obj.position.set(at.x, at.y, at.z);
      const s = cashierState(b, this.world.visitors);
      const name = s.serving ? serviceClip(s.elapsed) : s.collecting ? 'CollectEquipment' : 'Idle';
      const key = `${s.visitor ?? ''}|${name}`;
      if (key !== e.key) {
        e.key = key;
        if (e.current === name) e.actions[name]?.reset().play(); // (the same clip for the next visitor: again)
        else this.play(e, name, 0.25);
      }
      // turned toward the visitor giving its club back, else toward the window
      const v = s.collecting && this.world.visitors.find((x) => x.id === s.collecting);
      const face = v ? Math.atan2(v.pos.x * T - at.x, v.pos.y * T - at.z) : at.rot;
      this.turnTo(e, face, dt);
      e.mixer.update(dt);
    }
    for (const [id, e] of this.golfCashiers) {
      if (seen.has(id)) continue;
      if (e.obj) this.s3.remove(e.obj);
      this.golfCashiers.delete(id);
    }
  }

  // The park's light at its time of day (src/sim/daytime.js): by day as it was; in the evening the sun of the sky
  // goes down below the horizon, the sun and the sky's light dim and turn to a cold moonlight, the fog darkens. (The
  // sun's direction, for the shadows, stays.)
  daylight() {
    // (a shower darkens the day too: src/sim/weather.js)
    const dark = Math.max(dayClock(this.world.dayTime).dark, 0.45 * rainAmount(this.world.weather));
    if (this.lastDark !== undefined && Math.abs(dark - this.lastDark) < 0.002) return;
    this.lastDark = dark;
    const mix = (a, b) => a + (b - a) * dark;
    this.dayColors ??= {
      sun: new THREE.Color(0xfff0dc), moon: new THREE.Color(0x9db4ff), dusk: new THREE.Color(0xffa060),
      sky: new THREE.Color(0xdcecff), night: new THREE.Color(0x3a4a78), ground: new THREE.Color(0x5a6a48), groundNight: new THREE.Color(0x1c2420),
      fog: new THREE.Color(0xcfe0ea), fogNight: new THREE.Color(0x141c30),
    };
    const c = this.dayColors;
    this.sun.intensity = mix(2.6, 0.45);
    // (warm as it goes down, then moonlight)
    this.sun.color.copy(c.sun).lerp(c.dusk, Math.sin(Math.PI * Math.min(1, dark * 1.6)) * 0.6).lerp(c.moon, Math.max(0, dark * 1.6 - 0.6));
    this.hemi.intensity = mix(0.9, 0.4);
    this.hemi.color.copy(c.sky).lerp(c.night, dark);
    this.hemi.groundColor.copy(c.ground).lerp(c.groundNight, dark);
    this.s3.environmentIntensity = mix(0.6, 0.12);
    this.s3.fog.color.copy(c.fog).lerp(c.fogNight, dark);
    if (this.sky) {
      const d = this.sunDir;
      const el = THREE.MathUtils.degToRad(mix(48, -6));
      this.sky.material.uniforms.sunPosition.value.setFromSphericalCoords(1, Math.PI / 2 - el, Math.atan2(d.x, d.z));
    }
  }

  // Each Veillée des légendes (src/render3d/veillee3d.js, src/sim/veillee.js): its lanterns lit in the evening; its
  // storyteller on the stage in the evening, her clip at the point the show is at (IdleBook while the visitors come
  // and go; then the story, turned to point at the arch while the spectre shows itself); the spectre, see-through,
  // under the arch and over the stage; and the visitors seated on its benches (an Idle pose seated, as in the Petit
  // Train). Not clickable.
  syncVeillees(dt) {
    this.veilleeCast ??= new Map(); // clearing id -> { teller, spectre } (each { obj, mixer, actions, current } once loaded)
    this.veilleeSeated ??= new Map(); // visitor id -> { e (once loaded), hipsY }
    const px = this.focus.x, pz = this.focus.z, r = this.viewPeople;
    const time = this.world.dayTime;
    const seen = new Set();
    const seated = new Map(); // visitor id -> { v, b }
    for (const vg of this.veillees3d ?? []) {
      const b = vg.b;
      const view = veilleeView(b, time);
      vg.g?.userData.setLit(view.lit);
      const at = tellerPlace(b, T, view.turn);
      if (Math.hypot(at.x - px, at.z - pz) > r) continue;
      for (const v of atVeillee(this.world.visitors, b)) if (v.veil?.phase === 'seated') seated.set(v.id, { v, b });
      seen.add(b.id);
      let e = this.veilleeCast.get(b.id);
      if (!e) {
        e = { teller: null, spectre: null };
        this.veilleeCast.set(b.id, e);
        this.spawn(TELLER_MODEL, TELLER_HEIGHT).then((body) => {
          if (this.veilleeCast.get(b.id) !== e) return;
          e.teller = body;
          this.s3.add(body.obj);
        }).catch((err) => console.error(err));
        this.spawn('spectre', SPECTRE_HEIGHT).then((body) => {
          if (this.veilleeCast.get(b.id) !== e) return;
          // see-through: its own materials
          body.mats = [];
          body.obj.traverse((o) => {
            if (!o.isMesh) return;
            o.material = o.material.clone();
            Object.assign(o.material, { transparent: true, depthWrite: false });
            o.castShadow = false;
            body.mats.push(o.material);
          });
          body.obj.visible = false;
          e.spectre = body;
          this.s3.add(body.obj);
        }).catch((err) => console.error(err));
        continue;
      }
      const tl = e.teller;
      if (tl) {
        tl.obj.visible = view.teller;
        tl.obj.position.set(at.x, at.y, at.z);
        tl.obj.rotation.y = at.rot;
        const act = tl.actions[view.clip];
        if (act) {
          if (tl.current !== view.clip) {
            for (const a of Object.values(tl.actions)) a.stop();
            act.reset().play();
            tl.current = view.clip;
          }
          const dur = act.getClip().duration;
          act.time = view.loop ? view.clipT % dur : Math.min(view.clipT, dur - 1e-3);
          tl.mixer.update(0);
        }
      }
      const sp = e.spectre;
      if (sp) {
        sp.obj.visible = !!view.spectre;
        if (view.spectre) {
          const p = veilleePoint(b, view.spectre, T);
          sp.obj.position.set(p.x, p.y - SPECTRE_HEIGHT / 2, p.z);
          sp.obj.rotation.y = audienceYaw(b);
          for (const m of sp.mats) m.opacity = 0.85 * view.spectre.alpha;
          this.play(sp, 'Haunt', 0);
          sp.mixer.update(dt);
        }
      }
    }
    for (const [id, e] of this.veilleeCast) {
      if (seen.has(id)) continue;
      if (e.teller) this.s3.remove(e.teller.obj);
      if (e.spectre) this.s3.remove(e.spectre.obj);
      this.veilleeCast.delete(id);
    }
    // the seated visitors: a body each, seated once, on its seat, looking at the stage
    // and those seated in a rain shelter (src/sim/refuge.js), looking out
    for (const v of this.world.visitors) {
      if (v.state !== 'sheltering' || !v.shelter?.seated || Math.hypot(v.pos.x * T - px, v.pos.y * T - pz) > r) continue;
      const b = this.world.builder.buildings.get(v.shelter.id);
      if (b) seated.set(v.id, { v, b, refuge: true });
    }
    // and those at a banquet's table (src/sim/banquet.js), and on a first-aid post's table (src/sim/firstaid.js)
    for (const v of this.world.visitors) {
      if (Math.hypot(v.pos.x * T - px, v.pos.y * T - pz) > r) continue;
      if (v.state === 'banquet') {
        const b = this.world.builder.buildings.get(v.feast?.id);
        const pose = feastPose(v, b);
        if (pose?.seated) seated.set(v.id, { v, b, feast: pose });
      } else if (v.state === 'firstAid' && v.aid?.pose && !v.aid.hidden) {
        const b = this.world.builder.buildings.get(v.aid.id);
        if (b) seated.set(`${v.id}:${v.aid.pose}`, { v, b, aid: v.aid.pose });
      }
    }
    for (const [id, { v, b, refuge, feast, aid }] of seated) {
      let p = this.veilleeSeated.get(id);
      if (!p) {
        p = { e: null, hipsY: 0.5 };
        this.veilleeSeated.set(id, p);
        // (the same body as when it walks: its own id)
        this.spawn(this.modelOf({ kind: 'visitor', id: v.id }), this.visitorHeight(v.id)).then((e) => {
          if (this.veilleeSeated.get(id) !== p) return;
          if (aid === 'lie') {
            // (lying on a care table: standing as modelled, laid down by layOnTable)
            if (e.actions.Idle) {
              e.actions.Idle.reset().play();
              e.mixer.update(0);
              e.actions.Idle.paused = true;
            }
            p.seat = { hipsY: 0.5, hipX: 0, hipZ: 0, animated: false };
          } else {
            // her own seated clip when she has one (src/render/visiteuse.js SEATED), else the Idle pose bent
            p.seat = seatBody(e, feast ? SEATED.banquet : refuge ? SEATED.refuge : aid ? SEATED.aid : SEATED.veillee);
          }
          p.hipsY = p.seat.hipsY;
          p.e = e;
          this.s3.add(e.obj);
        }).catch(() => { p.failed = true; });
        continue;
      }
      if (!p.e) continue;
      if (p.seat.animated) {
        // (her seated clip plays on; at the Veillée it follows the story: a cry at the spectre, applause at the bow)
        if (!feast && !refuge && !aid) seatedClip(p.e, veilleeSeatedClip(b.show?.phase === 'story' ? veilleeView(b, this.world.dayTime).clip : null));
        p.e.mixer.update(dt * (this.world.speed ?? 1));
      }
      if (feast) {
        placeSeated(p.e.obj, p.seat, feast.x * T - Math.sin(feast.face) * SEAT_BACK, feast.h + SEAT_HIP, feast.y * T - Math.cos(feast.face) * SEAT_BACK, feast.face);
        continue;
      }
      if (aid) {
        const q = tablePlace(b, T);
        if (aid === 'lie') layOnTable(p.e.obj, q, this.visitorHeight(v.id));
        else {
          placeSeated(p.e.obj, p.seat, q.x - Math.sin(q.faceOut) * SEAT_BACK, q.y + SEAT_HIP, q.z - Math.cos(q.faceOut) * SEAT_BACK, q.faceOut);
        }
        continue;
      }
      if (refuge) {
        const s = REFUGE_PLACES[v.shelter.place];
        const q = refugePoint(b, s);
        const yaw = quarterAngle(b.rot ?? 0); // (its front)
        placeSeated(p.e.obj, p.seat, q.x * T - Math.sin(yaw) * SEAT_BACK, q.h + SEAT_HIP, q.y * T - Math.cos(yaw) * SEAT_BACK, yaw);
        continue;
      }
      const s = SEATS[v.veil.seat];
      // a little back from the seat's middle, away from the rows' focus
      const dx = s.x - ROW_FOCUS.x, dz = s.z - ROW_FOCUS.z, d = Math.hypot(dx, dz);
      const at = veilleePoint(b, { x: s.x + (dx / d) * SEAT_BACK, y: s.y, z: s.z + (dz / d) * SEAT_BACK }, T);
      placeSeated(p.e.obj, p.seat, at.x, at.y + SEAT_HIP, at.z, v.veil.face ?? audienceYaw(b));
    }
    for (const [id, p] of this.veilleeSeated) {
      if (seated.has(id)) continue;
      if (p.e) this.s3.remove(p.e.obj);
      this.veilleeSeated.delete(id);
    }
  }

  // The park's services (src/render3d/services3d.js, parkmap3d.js): the toilets' doors as their cabins say, the
  // fountain's water at the post in use, the shelters' gargoyles spouting while it rains, their lanterns lit in the
  // evening; the park maps drawn again when the park changes; and the rain itself (src/render3d/rain3d.js).
  syncServices(dt) {
    const w = this.world;
    const lit = dayClock(w.dayTime).dark;
    const raining = w.weather?.left > 0;
    let drinking = null;
    const key = parkMapKey(w);
    // (an undo puts back another grid, whose count of changes may happen to be the same)
    const redraw = key !== this.mapKey || w.grid !== this.mapGrid;
    let cells = null;
    for (const s of this.services3d ?? []) {
      const g = s.g, b = s.b;
      if (!g) continue;
      g.userData.update?.(dt);
      if (b.type === 'toilets') {
        g.userData.setDoors(toiletsView(b).doors);
        g.userData.setLit(lit);
      } else if (b.type === 'firstAid') {
        const view = firstAidView(b);
        g.userData.setDoors(view);
        g.userData.setStore(view.store);
        g.userData.setLit(lit);
        // (the camera near: its roof hidden, to see inside)
        const cam = this.camera?.position;
        g.userData.setRoof(!cam || Math.hypot(cam.x - g.position.x, cam.y, cam.z - g.position.z) >= ROOF_HIDE_DIST);
      } else if (b.type === 'refuge') {
        g.userData.setRain(raining);
        g.userData.setLit(lit);
      } else if (b.type === 'fountain') {
        drinking ??= w.visitors.filter((v) => v.state === 'fountain' && v.fount?.phase === 'at');
        const at = drinking.filter((v) => v.fount.id === b.id);
        const bottle = at.find((v) => v.fount.post === 'bottle');
        g.userData.setFlow({ drink: at.some((v) => v.fount.post === 'drink'), bottle: bottle ? (bottle.fount.warm ? 'warm' : true) : false });
      } else if (b.type === 'parkMap' && redraw) {
        cells ??= parkMapCells(w);
        g.userData.redraw(cells, parkMapHere(w.grid, b));
      }
    }
    if (redraw && (this.services3d ?? []).every((s) => s.b.type !== 'parkMap' || s.g)) {
      this.mapKey = key;
      this.mapGrid = w.grid;
    }
    this.rain ??= createRain(this.s3);
    this.rain.update(dt, rainAmount(w.weather), this.focus);
  }

  // What a vendor does now (see syncVendors). A clip, once started, plays to its end.
  vendorAct(e, b, cx, cz) {
    const now = performance.now() / 1000;
    let buying = false, coming = false;
    for (const v of this.world.visitors) {
      if (v.target?.id !== b.id || !v.pos) continue;
      if (v.state === 'shopping') buying = true;
      else if (v.state === 'walking' && Math.hypot(v.pos.x * T - cx, v.pos.y * T - cz) < 2.2 * T) coming = true;
    }
    if (now < e.until) return;
    let next;
    if (buying) next = e.current === 'Serve' ? 'CashRegister' : 'Serve';
    else if (coming && e.current !== 'Greeting' && e.current !== 'CashRegister') next = 'Greeting';
    else if (e.current !== 'Idle') next = 'Idle';
    else next = VENDOR_CHORES[Math.floor(Math.random() * VENDOR_CHORES.length)];
    this.play(e, next, 0.35);
    const clip = e.actions[next]?.getClip();
    // idle: 4 to 10 s before the next chore; any other clip: until its end
    e.until = now + (next === 'Idle' ? 4 + Math.random() * 6 : (clip?.duration ?? 2) - 0.3);
  }

  // ---------------------------------------------------------------- picking

  // What is under a point of the screen (client pixels), seen by `camera`:
  // { tile: { tx, ty } (where the ray meets the ground) | null, hit: { entity: { id, kind } | null, buildingId | null } }
  pick(clientX, clientY, camera) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = (this.raycaster ??= new THREE.Raycaster());
    ray.setFromCamera(ndc, camera);
    const ground = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    const tile = ground ? { tx: Math.round(ground.x / T), ty: Math.round(ground.z / T) } : null;
    return { tile, hit: { entity: this.pickEntity(clientX - r.left, clientY - r.top, r, camera), buildingId: this.pickBuilding(ray) } };
  }

  // The monster or person drawn under the point (px, py inside the canvas): each body counts as the
  // screen segment from its feet to its head, a little thick; monsters first, then the nearest one.
  pickEntity(px, py, r, camera) {
    const toScreen = (v) => {
      v.project(camera);
      return { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height, z: v.z };
    };
    let best = null;
    for (const map of [this.monsters, this.people]) {
      for (const [id, e] of map) {
        if (!e.obj || !e.obj.visible || !e.kind) continue;
        const h = e.height ?? 1.7;
        const p = e.obj.position;
        const a = toScreen(new THREE.Vector3(p.x, p.y, p.z)), b = toScreen(new THREE.Vector3(p.x, p.y + h, p.z));
        if (a.z > 1 || b.z > 1) continue; // behind the camera
        // thickness: about 40 % of the height on screen, at least 8 px
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const side = toScreen(new THREE.Vector3(p.x, p.y + h / 2, p.z).add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(h * 0.25)));
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const rad = Math.max(8, Math.hypot(side.x - mid.x, side.y - mid.y));
        const t = len ? Math.max(0, Math.min(1, ((px - a.x) * (b.x - a.x) + (py - a.y) * (b.y - a.y)) / (len * len))) : 0;
        const d = Math.hypot(px - (a.x + t * (b.x - a.x)), py - (a.y + t * (b.y - a.y)));
        if (d > rad) continue;
        const depth = camera.position.distanceTo(p), rank = e.kind === 'monster' ? 0 : 1;
        if (!best || rank < best.rank || (rank === best.rank && depth < best.depth)) best = { id, kind: e.kind, depth, rank };
      }
    }
    return best ? { id: best.id, kind: best.kind } : null;
  }

  // The building whose model the ray meets first
  pickBuilding(ray) {
    if (!this.buildGroup) return null;
    for (const h of ray.intersectObject(this.buildGroup, true)) {
      const ids = h.object.userData.instanceIds;
      if (ids && h.instanceId !== undefined) return ids[h.instanceId];
      for (let o = h.object; o && o !== this.buildGroup; o = o.parent) {
        if (o.userData.buildingId) return o.userData.buildingId;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- placement preview

  // Coloured squares on the tiles of the preview: [{ tx, ty, ok }], green where possible, red if not.
  // What is being placed, seen as it will be, see-through (tinted red where it cannot go): `spec` is a building as
  // the builder would make it ({ type, x0, y0, x1, y1, rot, look, variant, onPath, inWater }) and `ok`; null: none.
  showPreview(spec) {
    const key = spec ? JSON.stringify(spec) : null;
    if (key === this.previewKey) return;
    this.previewKey = key;
    if (this.previewGroup) {
      this.s3.remove(this.previewGroup);
      this.previewGroup.traverse((o) => {
        if (!o.isMesh) return;
        if (o.userData.ghostMat) [o.material].flat().forEach((m) => m.dispose());
        if (o.userData.ownGeometry) o.geometry.dispose(); // (made for it alone: the winch's chain)
      });
    }
    this.previewGroup = null;
    if (!spec) return;
    const group = (this.previewGroup = new THREE.Group());
    const tint = new THREE.Color(spec.ok ? 0xffffff : 0xff3020);
    // each part as it comes (models load in their own time): see-through copies of its materials
    const ghost = (obj) => obj.traverse((o) => {
      if (!o.isMesh || o.userData.ghostMat) return;
      const one = (m) => {
        const g = m.clone();
        Object.assign(g, { transparent: true, opacity: spec.ok ? 0.6 : 0.5, depthWrite: false });
        if (g.color) g.color.multiply(tint);
        if (!spec.ok && g.emissive) g.emissive.setRGB(0.35, 0.02, 0);
        return g;
      };
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
      o.userData.ghostMat = true;
      o.castShadow = false;
      o.raycast = () => {}; // (not picked)
    });
    group.addEventListener('childadded', (e) => {
      ghost(e.child);
      e.child.addEventListener?.('childadded', (f) => ghost(f.child));
    });
    this.s3.add(group);
    // the station of the Petit Train ({ type: 'trainStation', x0, y0, rot, ok }): its model alone
    if (spec.type === 'trainStation') {
      this.model('train-station').then((m) => {
        if (this.previewGroup === group) group.add(buildStation(m, spec, T));
      }).catch((err) => console.error(err));
      return;
    }
    // a decoration or a shelter inside an enclosure: its model alone, as buildDecor draws it
    if (spec.type === 'enclosureDecor' || spec.type === 'shelter') {
      this.previewInEnclosure(group, spec);
      return;
    }
    const garden = new Map();
    this.addBuilding(group, { id: 'preview', ...spec }, { garden, lecterns: [], feedings: [], preview: true });
    this.addGarden(group, garden);
  }

  // The preview of a decoration ({ type: 'enclosureDecor', tx, ty, rot, decor, habitat }) or a shelter
  // ({ type: 'shelter', tx, ty, rot, family, n, habitat }) being placed in an enclosure, placed as buildDecor does.
  previewInEnclosure(group, spec) {
    const wet = WATERS[spec.habitat] !== undefined;
    const y = (wl) => (wet ? Math.max(-0.9, WATER_LEVEL - wl * T) : 0);
    if (spec.type === 'shelter') {
      const cx = spec.tx + (spec.n - 1) / 2, cy = spec.ty + (spec.n - 1) / 2;
      const k = (SHELTER_MODEL_SCALE[spec.family] ?? 0.55) * (spec.n / 3);
      const make = (node) => {
        if (this.previewGroup !== group) return;
        const obj = node ? node.clone(true) : seaCave((n, c) => this.tex(n, c));
        obj.position.set(cx * T, y(0), cy * T);
        obj.scale.setScalar(T * k);
        obj.rotation.y = quarterAngle(spec.rot ?? 0);
        group.add(obj);
      };
      if (spec.family === 'water') return make(null);
      this.shelterP ??= this.model('shelters').then((m) => prepareDecor(m.scene));
      this.shelterP.then((nodes) => {
        const node = nodes.get(`shelter-${spec.family}`);
        if (node) make(node);
      }).catch((err) => console.error(err));
      return;
    }
    if (!ENCLOSURE_DECOR[spec.decor]) return;
    const v = (spec.tx * 7 + spec.ty * 13) % 2;
    const rot = spec.rot != null ? quarterAngle(spec.rot) : v ? THREE.MathUtils.degToRad(140) : 0;
    this.decorNodes().then((nodes) => {
      const node = nodes.get(spec.decor);
      if (!node || this.previewGroup !== group) return;
      const wl = node.userData.waterline ?? 0;
      const matrix = place(spec.tx * T, y(wl), spec.ty * T, rot, T * (DECOR_SCALE[spec.decor] ?? 1));
      group.add(chunkedInstances(node, [{ x: spec.tx * T, z: spec.ty * T, matrix }], 40, { base: node.parent }));
    }).catch((err) => console.error(err));
  }

  // An arrow on the ground, from the centre of what is being placed toward its front (cells.arrow, GameScene).
  showArrow(a) {
    if (!this.arrow) {
      const s = new THREE.Shape();
      s.moveTo(-0.12, -0.35); s.lineTo(0.12, -0.35); s.lineTo(0.12, 0.05); s.lineTo(0.3, 0.05);
      s.lineTo(0, 0.45); s.lineTo(-0.3, 0.05); s.lineTo(-0.12, 0.05); s.closePath();
      const geo = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); // pointing toward -z: turned below
      geo.rotateY(Math.PI); // now toward +z (+y in tiles: a turn of 0)
      this.arrow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
      this.arrow.renderOrder = 5;
      this.s3.add(this.arrow);
    }
    this.arrow.visible = !!a;
    if (!a) return;
    this.arrow.position.set(a.x * T, 0.09, a.y * T);
    this.arrow.rotation.y = quarterAngle(a.q);
    this.arrow.scale.setScalar(T * Math.max(1, a.size * 0.8));
  }

  showGhost(cells) {
    const n = cells?.length ?? 0;
    if (!this.ghost || this.ghost.instanceMatrix.count < n) {
      if (this.ghost) {
        this.s3.remove(this.ghost);
        this.ghost.dispose();
      }
      const geo = this.ghostGeo ??= new THREE.PlaneGeometry(T * 0.94, T * 0.94).rotateX(-Math.PI / 2);
      const mat = this.ghostMat ??= new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, fog: false });
      this.ghost = new THREE.InstancedMesh(geo, mat, Math.max(64, n * 2));
      this.ghost.frustumCulled = false;
      this.ghost.renderOrder = 4;
      this.s3.add(this.ghost);
    }
    const m4 = new THREE.Matrix4(), bad = new THREE.Color(0xe63946);
    // (blue: a tunnel being dug, the path tool's underground mode)
    const good = new THREE.Color(cells?.under ? 0x3a9bdc : 0x52b788);
    for (let i = 0; i < n; i++) {
      const { tx, ty, ok } = cells[i];
      this.ghost.setMatrixAt(i, m4.makeTranslation(tx * T, 0.06, ty * T));
      this.ghost.setColorAt(i, ok ? good : bad);
    }
    this.ghost.count = n;
    this.showArrow(cells?.arrow ?? null);
    // the zipline being placed: its tower, platform and cable, see-through (src/render3d/zipline3d.js)
    if (cells?.zipline && !this.zipKit) this.ziplineKit().catch((err) => console.error(err));
    (this.zipGhost ??= new ZiplineGhost(this.s3)).show(this.zipKit, cells?.zipline ?? null, T);
    this.showPreview(cells?.preview ?? null);
    this.ghost.instanceMatrix.needsUpdate = true;
    if (this.ghost.instanceColor) this.ghost.instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------- loop

  // One step: rebuilds what changed, moves the monsters and people, animates the grounds.
  update(dt, time) {
    // the park changed (built, demolished): rebuild the static parts
    if (this.world.grid.version !== this.lastGrid) {
      this.lastGrid = this.world.grid.version;
      this.buildGround();
      this.buildWalls();
      this.buildBridges();
      this.buildBuildings();
      this.buildDecor();
    }
    this.syncMonsters(dt);
    this.syncPeople(dt);
    this.syncTrains(dt);
    this.syncVendors(dt);
    this.syncGolfCashiers(dt);
    this.syncVeillees(dt);
    this.syncServices(dt);
    this.daylight();
    this.syncFeeding(dt);
    for (const zg of this.ziplines3d ?? []) zg.update(this.world.time);
    this.updateLecterns();
    this.parking3d.update(dt);
    this.updateEggs(time);
    // living grounds: water ripples and flowing lava (flowing), glowing lava breathing
    if (this.flowTime) this.flowTime.value = time - (this.flowT0 ??= time); // from the start: small numbers for the shader
    if (this.fireTime) this.fireTime.value = time - (this.fireT0 ??= time);
    for (const m of this.lavaMats ?? []) m.emissiveIntensity = 3 + Math.sin(time * 1.3) * 0.5 + Math.sin(time * 3.1) * 0.15;
    // the sun's shadows cover the square around the focus
    const c = this.sun.shadow.camera, s = this.shadowSize;
    if (c.right !== s) {
      c.left = c.bottom = -s; c.right = c.top = s; c.far = 120 + s * 2;
      c.updateProjectionMatrix();
    }
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);
    this.sun.position.copy(this.sunDir).multiplyScalar(60 + s).add(this.sun.target.position);
  }

  render(camera) {
    this.camera = camera; // (syncServices: the first-aid posts' roofs)
    this.updateForest(camera);
    this.renderer.render(this.s3, camera);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.s3.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) m.dispose();
    });
    for (const tx of this.texCache.values()) tx.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
