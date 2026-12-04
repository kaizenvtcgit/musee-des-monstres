// The test mode's animation tester (opened from its panel, src/render/ui.js): the 40-animation visitor
// (src/config/visiteuse.js) alone on a small stage, in a window over the game, with a button for each of her clips.
// Its own renderer and scene, so the park is left as it is; everything is freed when it closes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { VISITEUSE_MODEL, VISITEUSE_CLIPS } from '../config/visiteuse.js';
import { t } from '../i18n/index.js';

const URLS = import.meta.glob('../assets/3d/visiteuse.glb.json', { eager: true, query: '?url', import: 'default' });
const FADE = 0.25; // s between two clips
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function loadVisiteuse() {
  const r = await fetch(URLS[`../assets/3d/${VISITEUSE_MODEL}.glb.json`]);
  if (!r.ok) throw new Error(`${VISITEUSE_MODEL}: HTTP ${r.status}`);
  const { glb } = await r.json();
  const bin = atob(glb), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new GLTFLoader().parseAsync(bytes.buffer, '');
}

// Opens the tester. Returns a function that closes it (also its Close button and Escape).
export function openAnimTester() {
  const root = document.createElement('div');
  root.id = 'animtest';
  const groups = Object.entries(VISITEUSE_CLIPS).map(([g, clips]) => `<h4>${esc(t(`animtest.group.${g}`))}</h4>`
    + `<div class="clips">${clips.map((c) => `<button data-clip="${esc(c)}">${esc(t(`anim.${c}`))}</button>`).join('')}</div>`).join('');
  root.innerHTML = `<div class="panel">
    <div class="side">
      <div class="head"><b>${esc(t('animtest.title'))}</b><button data-close>✕ ${esc(t('animtest.close'))}</button></div>
      <p class="help">${esc(t('animtest.help'))}</p>
      <div class="list">${groups}</div>
    </div>
    <div class="stage">
      <div class="view"></div>
      <div class="now">${esc(t('animtest.loading'))}</div>
      <div class="bar">
        <button data-pause>${esc(t('animtest.pause'))}</button>
        <button data-replay>${esc(t('animtest.replay'))}</button>
        <label><input type="checkbox" data-loop checked> ${esc(t('animtest.loop'))}</label>
        <label><input type="checkbox" data-inplace> ${esc(t('animtest.inPlace'))}</label>
        <label>${esc(t('animtest.speed'))} <input type="range" data-speed min="0.1" max="2" step="0.05" value="1"> <span class="sp">×1</span></label>
      </div>
    </div>
  </div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const view = $('.view'), now = $('.now');

  // the stage
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  view.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b2f36);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444a55, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2.5, 5, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(12, 24, 0x8a94a0, 0x6c7580);
  grid.position.y = 0.002;
  scene.add(grid);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  camera.position.set(1.6, 1.5, 3.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.9, 0);
  controls.enableDamping = true;
  controls.update();

  const resize = () => {
    const w = view.clientWidth || 1, h = view.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  // the visitor and her clips
  const st = { mixer: null, actions: {}, body: null, hips: null, current: null, paused: false, loop: true, inPlace: false, speed: 1, start: new THREE.Vector3() };
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();

  const showNow = () => {
    const a = st.actions[st.current];
    if (!a) return;
    now.textContent = t('animtest.now', { name: t(`anim.${st.current}`), sec: a.getClip().duration.toFixed(1) });
    for (const b of root.querySelectorAll('[data-clip]')) b.classList.toggle('active', b.dataset.clip === st.current);
  };
  // where her hips are when the clip begins: "stay in place" holds them there across the floor
  const markStart = () => {
    st.body.position.set(0, st.body.position.y, 0);
    st.body.updateMatrixWorld(true);
    st.hips?.getWorldPosition(st.start);
  };
  const setLoop = (a) => {
    a.setLoop(st.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !st.loop;
  };
  const play = (name) => {
    const next = st.actions[name];
    if (!next) return;
    const prev = st.actions[st.current];
    next.reset();
    setLoop(next);
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, FADE, false);
    st.current = name;
    st.paused = false;
    next.paused = false;
    $('[data-pause]').textContent = t('animtest.pause');
    st.mixer.update(0);
    markStart();
    showNow();
  };

  let alive = true;
  loadVisiteuse().then((g) => {
    if (!alive) return;
    const body = g.scene;
    body.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
      if (!st.hips && o.isBone && /Hips/.test(o.name)) st.hips = o;
    });
    const box = new THREE.Box3().setFromObject(body);
    body.position.y = -box.min.y;
    scene.add(body);
    st.body = body;
    st.mixer = new THREE.AnimationMixer(body);
    for (const clip of g.animations) st.actions[clip.name] = st.mixer.clipAction(clip);
    // a clip of the file not in the groups (a new one): shown at the end, under its own name
    const known = new Set(Object.values(VISITEUSE_CLIPS).flat());
    const extra = g.animations.map((c) => c.name).filter((n) => !known.has(n));
    if (extra.length) {
      $('.list').insertAdjacentHTML('beforeend', `<h4>?</h4><div class="clips">${extra.map((c) => `<button data-clip="${esc(c)}">${esc(c)}</button>`).join('')}</div>`);
    }
    for (const b of root.querySelectorAll('[data-clip]')) if (!st.actions[b.dataset.clip]) b.disabled = true;
    play('Idle');
  }).catch((err) => {
    console.error(err);
    now.textContent = t('animtest.failed');
  });

  const frame = () => {
    if (!alive) return;
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (st.mixer && !st.paused) {
      st.mixer.update(dt * st.speed);
      if (st.inPlace && st.hips) {
        st.body.position.x = 0; st.body.position.z = 0;
        st.body.updateMatrixWorld(true);
        st.hips.getWorldPosition(tmp);
        st.body.position.x = st.start.x - tmp.x;
        st.body.position.z = st.start.z - tmp.z;
      }
    }
    controls.update();
    renderer.render(scene, camera);
  };
  frame();

  // the buttons
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.clip) play(b.dataset.clip);
    if (b.dataset.close !== undefined) close();
    if (b.dataset.replay !== undefined && st.current) play(st.current);
    if (b.dataset.pause !== undefined && st.current) {
      st.paused = !st.paused;
      b.textContent = t(st.paused ? 'animtest.play' : 'animtest.pause');
    }
  });
  root.addEventListener('input', (e) => {
    const d = e.target.dataset;
    if (d.loop !== undefined) {
      st.loop = e.target.checked;
      if (st.actions[st.current]) play(st.current);
    }
    if (d.inplace !== undefined) {
      st.inPlace = e.target.checked;
      if (!st.inPlace && st.body) { st.body.position.x = 0; st.body.position.z = 0; }
      else if (st.body) markStart();
    }
    if (d.speed !== undefined) {
      st.speed = Number(e.target.value);
      $('.sp').textContent = `×${st.speed.toFixed(2).replace(/\.?0+$/, '')}`;
    }
  });
  // the game's keys do nothing while it is open; Escape closes it
  const onKey = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
  };
  window.addEventListener('keydown', onKey, true);
  // (the game below gets none of its pointer and wheel events)
  for (const ev of ['pointerdown', 'pointerup', 'wheel']) root.addEventListener(ev, (e) => e.stopPropagation());

  function close() {
    if (!alive) return;
    alive = false;
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKey, true);
    controls.dispose();
    scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material ?? [])) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
        m.dispose();
      }
    });
    renderer.dispose();
    root.remove();
  }
  return close;
}
