import './ui.css';
import { t } from '../i18n/index.js';
import { BALANCE } from '../config/balance.js';
import { SPECIES, LOCATIONS, HABITAT_FAMILIES, offeredHabitatsOfFamily } from '../config/species.js';
import { ENCLOSURE_DECOR, decorForHabitat, SHELTERS } from '../config/decor.js';
import { standOf } from '../config/stands.js';
import { PATH_GARDEN } from '../sim/pathfurniture.js';
import { OBJECTIVES } from '../sim/objectives.js';
import { realKey } from './sprites.js';
import { PLACES } from '../sim/parking.js';
import { monsterTextureKey } from './textures.js';
import { capacity, canBreed } from '../sim/breeding.js';
import { ROTATABLE_BUILDINGS } from '../sim/build.js';
import { lecternEnclosure, lecternSpecies } from '../sim/lectern.js';
import { platformEnclosure, showState, showIssue } from '../sim/feeding.js';
import { inLabyrinth } from '../sim/labyrinth.js';
import { onMinigolf } from '../sim/minigolf.js';
import { atVeillee } from '../sim/veillee.js';
import { untilEvening } from '../sim/daytime.js';
import { temperatureOf, heatOf, setTestHeat } from '../sim/temperature.js';
import { setTestHour, setTestRain, hurtSomeone, addVisitors, testPlaces, sendTestVisitor } from '../sim/testcontrols.js';
import { visiteuseTest } from '../render3d/visiteuse3d.js';
import { eraseGame } from '../save/storage.js';
import { geometryOf, rideProfile } from '../sim/zipline.js';
import { SEATS_TOTAL } from '../sim/train-model.js';
import { stationLayout, buildCurve } from '../sim/train-track.js';
import { cabinsOf } from '../sim/toilets.js';
import { postsOf, fountainTile } from '../sim/fountain.js';
import { placesOf } from '../sim/refuge.js';
import { careOf } from '../sim/firstaid.js';
import { seatsOf, shelterOf, fountainOf } from '../sim/banquet.js';
import { parkMapKey, parkMapCells, parkMapHere } from '../sim/parkmap.js';
import { drawParkMap } from '../render3d/parkmap3d.js';
import { TOILETS_CABINS } from '../config/services.js';

const TOOLS = [
  { type: 'select', label: 'tool.select', icon: 'visitor-0' },
  { type: 'path', label: 'tool.path', icon: 'tile-path', price: () => t('tool.perTile', { n: BALANCE.pathCost }) },
  { type: 'enclosure', label: 'tool.enclosure', icon: 'tile-forest', price: () => t('tool.perTile', { n: BALANCE.enclosureCostPerTile }) },
  { type: 'decoration', label: 'tool.decoration', icon: 'decoration', price: () => t('tool.from', { n: 100 }) },
  { type: 'furniture', label: 'tool.furniture', icon: 'furniture', price: () => t('tool.from', { n: BALANCE.decorationCost }) },
  { type: 'snack', label: 'tool.snack', icon: 'snack', price: () => t('tool.price', { n: BALANCE.snackCost }) },
  { type: 'souvenir', label: 'tool.souvenir', icon: 'souvenir', price: () => t('tool.price', { n: BALANCE.souvenirCost }) },
  { type: 'activity', label: 'tool.activity', icon: 'activity', price: () => t('tool.from', { n: BALANCE.feedingShowCost }) },
  { type: 'parking', label: 'tool.parking', icon: 'parking', price: () => t('tool.price', { n: BALANCE.parkingCost }) },
  { type: 'staff', label: 'staff.title', icon: 'keeper' },
  { type: 'demolish', label: 'tool.demolish', icon: null },
];

// The Furniture menu: the garden decorations (one look each: src/render3d/park-scene.js GARDEN) and the cash
// machine; the Snack menu: its two stands; the Activities menu: the kraken feeding platform, the labyrinth, the
// mini-golf, the Veillée, the Banquet des Chapardeurs, the zipline and the three tools of the Petit Train (its
// station, its track, its observation points).
// (the park's services: the drinking fountain, the park map, the toilets, the rain shelter, the first-aid post in the
// Furniture menu; the banquet, a service too (its card), in the Activities menu)
const SERVICES = ['fountain', 'parkMap', 'toilets', 'refuge', 'firstAid', 'banquet'];
const FURNITURE = ['parkBench', 'trashCan', 'streetLamp', 'pottedPlant', 'shrubClump', 'flowerBox', 'mossRocks', 'atm', 'lectern', ...SERVICES.filter((k) => k !== 'banquet')];
const TRAIN_TOOLS = ['trainStation', 'trainTrack', 'trainViewpoint'];
const ACTIVITIES = ['feedingPlatform', 'labyrinth', 'minigolf', 'veillee', 'banquet', 'zipline', ...TRAIN_TOOLS];
const TRAIN_TICKET_MAX = 30; // (src/sim/world.js setTrainTicket)
const SNACKS = ['waffles', 'grill'];

const NEW_GAME_CONFIRM_MS = 3000;
const SAVED_BADGE_MS = 1800;

const LOCATION_HABITAT = { volcano: 'lava', lagoon: 'water', crypt: 'dark', ancientForest: 'forest', glacier: 'ice' };

const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function bar(pct, invert = false) {
  const v = Math.max(0, Math.min(100, pct));
  const good = invert ? 100 - v : v;
  const cls = good < 25 ? 'bad' : good < 50 ? 'warn' : '';
  return `<div class="bar ${cls}"><div style="width:${v}%"></div></div>`;
}

export function createUI(world, opts = {}) {
  return new UI(world, opts);
}

class UI {
  constructor(world, { resumed = false, testMode = false } = {}) {
    this.world = world;
    this.resumed = resumed;
    this.testMode = testMode;
    this.confirmNewGameUntil = 0;
    this.scene = null;
    this.selection = null;
    this.lastRefresh = 0;
    this.imgCache = new Map();
    this.root = document.getElementById('ui');
    this.root.innerHTML = `
      <div id="hud" class="card"></div>
      <div id="objectives" class="card"></div>
      <div id="toasts"></div>
      <div id="panel" class="card"></div>
      <div id="habitats" class="card"></div>
      <div id="decors" class="card"></div>
      <div id="shop" class="card"></div>
      <div id="toolbar" class="card"></div>
      <div id="hint" class="card" style="display:none"></div>
      <button id="rotate" class="card" style="display:none" title="R">↻ ${esc(t('tool.rotate'))}</button>
      <div id="pathmenu" class="card"></div>
      <div id="pathwidth" class="card" style="display:none"></div>
      <div id="help" class="card">${esc(t('hud.help'))}</div>
      ${testMode ? `<div id="testbadge" class="card"><span class="testgrip" title="${esc(t('test.help'))} ${esc(t('test.drag'))}">⠿ ${esc(t('test.badge'))}</span><span id="testctl"></span></div>` : ''}`;
    this.el = (id) => this.root.querySelector(`#${id}`);
    this.el('hud').addEventListener('pointerdown', (e) => this.onHud(e));
    this.el('panel').addEventListener('pointerdown', (e) => this.onPanel(e));
    this.el('toolbar').addEventListener('pointerdown', (e) => this.onToolbar(e));
    this.el('habitats').addEventListener('pointerdown', (e) => this.onHabitat(e));
    this.el('decors').addEventListener('pointerdown', (e) => this.onDecor(e));
    this.el('shop').addEventListener('pointerdown', (e) => this.onShop(e));
    this.el('rotate').addEventListener('pointerdown', (e) => { e.stopPropagation(); this.rotateTool(); });
    this.el('pathmenu').addEventListener('pointerdown', (e) => this.onPathMenu(e));
    this.el('pathwidth').addEventListener('pointerdown', (e) => this.onPathWidth(e));
    this.el('testbadge')?.addEventListener('pointerdown', (e) => this.onTestControls(e));
    if (testMode) this.floatTestBadge();
    for (const id of ['hud', 'panel', 'toolbar', 'habitats', 'decors', 'shop', 'objectives', 'pathmenu']) {
      this.el(id).addEventListener('wheel', (e) => e.stopPropagation());
    }
  }

  // the 3D view (src/render3d/park3d.js), which shows the park
  bindView3d(view) {
    this.view3d = view;
  }

  bindScene(scene) {
    this.scene = scene;
    this.view3d?.setScene(scene);
    this.renderToolbar();
    // habitats grouped by the monster that lives there (without its name)
    this.el('habitats').innerHTML = HABITAT_FAMILIES.map((f) => `<div class="group">
      ${offeredHabitatsOfFamily(f).map((h) => `<button data-habitat="${h}"><img src="${this.img(`tile-${h}`)}" width="40"><small>${esc(t(`habitat.${h}`))}</small></button>`).join('')}</div>`).join('');
    this.renderDecorPicker();
    this.setTool({ type: 'select' });
    this.refresh(true);
    if (this.resumed) this.toast(t('save.resumed'), 'good');
  }

  // the 3D view (src/render3d/park3d.js), which shows the park and draws the portraits
  // (portraits of the 3D models: monsters, visitors, keepers; a flat drawing until it is ready)
  monsterImg(m) {
    return this.view3d?.portrait({ kind: 'monster', id: m.id, speciesId: m.speciesId }) ?? this.img(monsterTextureKey(m));
  }

  visitorImg(v) {
    return this.view3d?.portrait({ kind: 'visitor', id: v.id }) ?? this.img(`visitor-${v.variant}`);
  }

  keeperImg(k) {
    return this.view3d?.portrait({ kind: 'keeper', id: k.id }) ?? this.img('keeper');
  }

  // The game cannot be shown (no 3D in this browser): a message instead.
  fatal(text) {
    this.root.insertAdjacentHTML('beforeend', `<div class="card fatal">${esc(text)}</div>`);
  }

  img(rawKey) {
    const key = realKey(this.scene, rawKey); // prefer the icon (Blender render)
    if (!this.imgCache.has(key)) this.imgCache.set(key, this.scene.textures.getBase64(key));
    return this.imgCache.get(key);
  }

  // ---- tools -------------------------------------------------------------

  renderToolbar() {
    this.el('toolbar').innerHTML = TOOLS.map((tool) => `
      <button data-tool="${tool.type}">
        ${tool.icon ? `<img src="${this.img(tool.icon)}" height="22">` : '<span style="font-size:20px">✖</span>'}
        <div>${esc(t(tool.label))}</div>
        ${tool.price ? `<small>${esc(tool.price())}</small>` : ''}
      </button>`).join('');
  }

  setTool(tool) {
    this.tool = tool;
    if (this.scene) this.scene.setTool(tool);
    const DECOR_TOOLS = ['pickDecor', 'decor', 'shelter'];
    let active = tool.type === 'enclosure' || tool.type === 'pickHabitat' ? 'enclosure' : tool.type;
    if (['pickPath', 'bridge'].includes(tool.type)) active = 'path';
    if (DECOR_TOOLS.includes(tool.type)) active = 'decoration';
    if (['pickFurniture', 'decoration', 'atm', 'lectern', ...SERVICES].includes(tool.type)) active = 'furniture';
    if (tool.type === 'pickSnack') active = 'snack';
    if (['pickActivity', ...ACTIVITIES].includes(tool.type)) active = 'activity';
    // the Furniture, Snack and Activities menus (they close once something is chosen, like the decorations)
    const shop = tool.type === 'pickFurniture' || tool.type === 'pickSnack' || tool.type === 'pickActivity';
    this.el('shop').classList.toggle('open', shop);
    if (shop) this.renderShop();
    // the picker closes once a decoration is chosen, so it does not hide the map while placing it
    this.el('decors').classList.toggle('open', tool.type === 'pickDecor');
    for (const b of this.el('decors').querySelectorAll('button')) {
      b.classList.toggle('active', tool.type === 'decor' ? b.dataset.decor === tool.decor : tool.type === 'decoration' && b.dataset.garden !== undefined);
    }
    for (const b of this.el('toolbar').querySelectorAll('button')) b.classList.toggle('active', b.dataset.tool === active);
    this.el('habitats').classList.toggle('open', tool.type === 'pickHabitat' || tool.type === 'enclosure');
    for (const b of this.el('habitats').querySelectorAll('button')) b.classList.toggle('active', b.dataset.habitat === tool.habitat);
    let hint = null;
    if (tool.type === 'placeMonster') hint = t('hatchery.pickEnclosure', { habitat: this.habitatNames(tool.habitat).toLowerCase() });
    if (tool.type === 'shelter') hint = t('shelter.hint', { name: t(`shelter.${SHELTERS[tool.family]}`), habitat: this.habitatNames(tool.family).toLowerCase() });
    if (tool.type === 'parking') hint = t('parking.hint');
    if (tool.type === 'assignKeeper') hint = t('staff.pickEnclosure');
    if (tool.type === 'decoration' && tool.look) hint = t(PATH_GARDEN.has(tool.look) ? 'furniture.pathHint' : 'furniture.hint', { name: t(`furniture.${tool.look}`) });
    if (tool.type === 'atm') hint = t('atm.hint');
    if (tool.type === 'lectern') hint = t('lectern.hint');
    if (tool.type === 'feedingPlatform') hint = t('feeding.hint');
    if (tool.type === 'zipline') hint = t('zipline.hintStart');
    if (tool.type === 'labyrinth') hint = t('labyrinth.hint');
    if (tool.type === 'minigolf') hint = t('minigolf.hint');
    if (tool.type === 'veillee') hint = t('veillee.hint');
    if (SERVICES.includes(tool.type)) hint = t(`${tool.type}.hint`);
    if (tool.type === 'trainStation') hint = t('train.stationHint');
    if (tool.type === 'trainTrack') hint = t('train.trackHint');
    if (tool.type === 'trainViewpoint') hint = t('train.viewpointHint');
    if (tool.type === 'snack' && tool.look) hint = t('furniture.hint', { name: t(`snack.${tool.look}`) });
    if (tool.type === 'decor') hint = t('decor.hint', { habitat: t(`habitat.${tool.habitat}`).toLowerCase(), name: t(`decor.${tool.decor}`) });
    if (tool.type === 'snack' && tool.variant) hint = t('stand.hint', { name: t(`stand.${tool.variant}`) });
    // what is being placed can be turned: by dragging from where it goes toward where it should face, or R, or
    // this button
    const turns = !!this.scene?.constructor.ROTATABLE?.has(tool.type);
    this.el('rotate').style.display = turns ? 'block' : 'none';
    if (turns) this.placeAboveTool(this.el('rotate'));
    if (turns) hint = hint ? `${hint} · ${t('tool.dragToTurn')}` : t('tool.dragToTurn');
    // the Path button's little menu (path, bridge, tunnel), open just above it while choosing
    this.renderPathMenu(tool.type === 'pickPath');
    this.renderPathWidth(tool.type === 'path' && !tool.under);
    if (tool.type === 'path' && tool.under) hint = t('tool.tunnelHint');
    this.hint(hint);
  }

  // The little menu over the Path button: a path, a bridge over an enclosure, a tunnel under a basin (src/sim/bridge.js,
  // src/sim/tunnel.js), each with its price per tile. `open`: shown (just above the button) or not.
  renderPathMenu(open) {
    const menu = this.el('pathmenu');
    menu.classList.toggle('open', open);
    if (!open) return;
    const items = [
      ['path', 'tile-path', t('tool.path'), BALANCE.pathCost, t('path.pathHelp')],
      ['bridge', 'bridge', t('tool.bridge'), BALANCE.bridgeCostPerTile, t('tool.bridgeHint')],
      ['tunnel', 'tunnel', t('path.tunnel'), BALANCE.tunnelCostPerTile, t('tool.tunnelHint')],
    ];
    menu.innerHTML = items.map(([k, icon, name, n, help]) => `
      <button data-way="${k}" title="${esc(help)}"><img src="${this.img(icon)}" height="30"><small>${esc(name)}</small><small class="price">${esc(t('tool.perTile', { n }))}</small></button>`).join('');
    // just above the Path button
    const btn = this.el('toolbar').querySelector('button[data-tool="path"]');
    if (btn) {
      const r = btn.getBoundingClientRect(), root = this.root.getBoundingClientRect();
      menu.style.left = `${r.left + r.width / 2 - root.left}px`;
      menu.style.bottom = `${root.bottom - r.top + 14}px`;
    }
  }

  onPathMenu(e) {
    const btn = e.target.closest('button[data-way]');
    if (!btn) return;
    e.stopPropagation();
    const way = btn.dataset.way;
    if (way === 'tunnel') this.setTool({ type: 'path', under: true });
    else if (way === 'path') this.setTool({ type: 'path', width: this.pathWidth ?? 1 });
    else this.setTool({ type: way });
  }

  // While laying paths: how wide (1, 2 or 3 tiles), to leave room for the train's track beside the visitors.
  renderPathWidth(open) {
    const box = this.el('pathwidth');
    box.style.display = open ? 'flex' : 'none';
    if (!open) return;
    const w = this.tool.width ?? 1;
    this.placeAboveTool(box);
    box.innerHTML = `<span>${esc(t('path.width'))}</span>${[1, 2, 3].map((n) => `
      <button data-width="${n}" class="${n === w ? 'active' : ''}" title="${esc(t('path.widthHelp', { n }))}">${n}</button>`).join('')}`;
  }

  // Puts a small box of the tool being used (the path's width, the Turn button) just above its button in
  // the toolbar, where the eye already is.
  placeAboveTool(el) {
    const btn = this.el('toolbar').querySelector('button.active');
    if (!btn) return;
    const r = btn.getBoundingClientRect(), root = this.root.getBoundingClientRect();
    // (kept inside the screen at its edges)
    const half = el.offsetWidth / 2 + 8;
    const x = Math.min(Math.max(r.left + r.width / 2 - root.left, half), root.width - half);
    el.style.left = `${x}px`;
    let bottom = root.bottom - r.top + 14;
    // above the hint when it is there under it (a narrow window: the hint runs across the screen)
    const hint = this.el('hint');
    if (hint.style.display !== 'none') {
      const h = hint.getBoundingClientRect(), left = root.left + x - half, right = root.left + x + half;
      if (h.left < right && h.right > left) bottom = Math.max(bottom, root.bottom - h.top + 6);
    }
    el.style.bottom = `${bottom}px`;
  }

  onPathWidth(e) {
    e.stopPropagation();
    const btn = e.target.closest('button[data-width]');
    if (!btn) return;
    this.pathWidth = Number(btn.dataset.width);
    this.setTool({ ...this.tool, width: this.pathWidth });
  }

  // The path tool's underground mode on or off (U, or Tunnel in the Path menu); false when the tool is not the path.
  toggleUnderground() {
    if (this.tool?.type !== 'path') return false;
    this.setTool({ ...this.tool, under: !this.tool.under });
    return true;
  }

  // A quarter turn more for what is being placed (R or the "Tourner" button); false when the tool turns nothing.
  rotateTool() {
    if (!this.scene?.constructor.ROTATABLE?.has(this.tool?.type)) return false;
    this.setTool({ ...this.tool, rot: this.scene.nextTurns() });
    return true;
  }

  onToolbar(e) {
    const btn = e.target.closest('button[data-tool]');
    if (!btn) return;
    const type = btn.dataset.tool;
    if (type === 'staff') {
      // the Staff menu: the keepers, hired and assigned to an enclosure there
      this.setTool({ type: 'select' });
      this.select(this.selection?.kind === 'staff' ? null : { kind: 'staff' });
      return;
    }
    if (type === 'path') this.setTool({ type: this.tool?.type === 'pickPath' ? 'select' : 'pickPath' });
    else if (type === 'enclosure') this.setTool({ type: 'pickHabitat' });
    else if (type === 'decoration') this.setTool({ type: 'pickDecor' });
    else if (type === 'furniture') this.setTool({ type: 'pickFurniture' });
    else if (type === 'snack') this.setTool({ type: 'pickSnack' });
    else if (type === 'activity') this.setTool({ type: 'pickActivity' });
    else this.setTool({ type });
  }

  // The Furniture, Snack or Activities menu: what can be placed, with a picture of its 3D model (a drawing until ready).
  serviceCard(sel) {
    const w = this.world, b = w.builder.buildings.get(sel.id);
    const head = `<h3><img class="portrait" src="${this.view3d?.thingPortrait(sel.type) ?? this.img('decoration')}">${esc(t(`furniture.${sel.type}`))}</h3>`;
    if (!b) return head;
    const ctx = w.ctx;
    if (sel.type === 'toilets') {
      // its three cabins: free or taken, and how many wait in front of each (src/sim/toilets.js)
      const cabins = cabinsOf(ctx, b);
      return head + cabins.map((c, i) => `<div class="row">${esc(t('toilets.cabin', { name: t(`toilets.kind.${TOILETS_CABINS[i].kind}`), state: t(c.who ? 'toilets.taken' : 'toilets.free'), n: c.queue.length }))}</div>`).join('')
        + `<div class="row muted">${esc(t('toilets.card'))}</div>`;
    }
    if (sel.type === 'fountain') {
      const p = postsOf(ctx, b);
      const n = [p.drink, p.bottle].filter(Boolean).length;
      return head + `<div class="row">${esc(t('fountain.posts', { n }))}</div>`
        + (fountainTile(w.grid, b) ? '' : `<div class="row bad">${esc(t('fountain.noPath'))}</div>`)
        + `<div class="row muted">${esc(t('fountain.card'))}</div>`;
    }
    if (sel.type === 'firstAid') {
      // the one in care and why, how many wait, where the nurse is (src/sim/firstaid.js)
      const c = careOf(ctx, b);
      const p = c.patient && w.visitors.find((v) => v.id === c.patient);
      return head + `<div class="row">${esc(p?.hurt ? t('firstAid.patient', { kind: t(`firstAid.kind.${p.hurt.kind}`) }) : t('firstAid.noPatient'))}</div>`
        + `<div class="row">${esc(t('firstAid.queue', { n: c.queue.length }))}</div>`
        + `<div class="row">${esc(t(['idle', 'back'].includes(c.phase) ? 'firstAid.nurse.desk' : 'firstAid.nurse.care'))}</div>`
        + `<div class="row muted">${esc(t('firstAid.card'))}</div>`;
    }
    if (sel.type === 'banquet') {
      // its places taken, its fountain, its shelter in the rain (src/sim/banquet.js)
      const seats = seatsOf(ctx, b);
      const raining = w.weather?.left > 0;
      return head + `<div class="row">${esc(t('banquet.seats', { n: seats.filter(Boolean).length, total: seats.length }))}</div>`
        + `<div class="row">${esc(t(fountainOf(ctx, b) ? 'banquet.fountainTaken' : 'banquet.fountainFree'))}</div>`
        + (raining ? `<div class="row">${esc(t('banquet.shelter', { n: shelterOf(ctx, b).filter(Boolean).length, total: BALANCE.banquetShelter }))}</div>` : '')
        + `<div class="row muted">${esc(t('banquet.card'))}</div>`;
    }
    if (sel.type === 'refuge') {
      const n = placesOf(ctx, b).filter(Boolean).length;
      return head + `<div class="row">${esc(t('refuge.places', { n, total: b.places?.length ?? 12 }))}</div>`
        + `<div class="row">${esc(w.weather?.left > 0 ? t('refuge.raining') : t('refuge.dry', { n: Math.ceil((w.weather?.next ?? 0) / 60) }))}</div>`;
    }
    // the park map: its page, large (src/render3d/parkmap3d.js), drawn again when the park changes
    const key = `${b.id}|${parkMapKey(w)}`;
    if (this.mapCard?.key !== key) {
      const c = document.createElement('canvas');
      c.width = c.height = 320;
      drawParkMap(c.getContext('2d'), parkMapCells(w), parkMapHere(w.grid, b), 320);
      this.mapCard = { key, url: c.toDataURL() };
    }
    return head + `<img class="parkmap" src="${this.mapCard.url}" style="width:100%;border-radius:6px"><div class="row muted">${esc(t('parkMap.card'))}</div>`;
  }

  renderShop() {
    const snack = this.tool.type === 'pickSnack', activity = this.tool.type === 'pickActivity';
    const keys = snack ? SNACKS : activity ? ACTIVITIES : FURNITURE;
    this.shopMissing = false;
    const PRICES = {
      atm: BALANCE.atmCost, lectern: BALANCE.lecternCost, feedingPlatform: BALANCE.feedingShowCost, labyrinth: BALANCE.labyrinthCost,
      minigolf: BALANCE.minigolfCost, veillee: BALANCE.veilleeCost,
      fountain: BALANCE.fountainCost, parkMap: BALANCE.parkMapCost, toilets: BALANCE.toiletsCost, refuge: BALANCE.refugeCost,
      firstAid: BALANCE.firstAidCost, banquet: BALANCE.banquetCost,
      zipline: BALANCE.ziplineCost, trainStation: BALANCE.trainStationCost, trainViewpoint: BALANCE.trainViewpointCost,
    };
    const HELP = {
      atm: () => t('atm.effect', { n: Math.round((BALANCE.atmSpendBonus - 1) * 100) }),
      lectern: () => t('lectern.help'), feedingPlatform: () => t('feeding.help'), labyrinth: () => t('labyrinth.help'),
      minigolf: () => t('minigolf.help', { n: BALANCE.minigolfTicketPrice }),
      veillee: () => t('veillee.help'),
      fountain: () => t('fountain.help'), parkMap: () => t('parkMap.help'), toilets: () => t('toilets.help'), refuge: () => t('refuge.help'),
      firstAid: () => t('firstAid.help'), banquet: () => t('banquet.help'),
      zipline: () => t('zipline.help'),
      trainStation: () => t('train.stationHelp'), trainTrack: () => t('train.trackHelp'), trainViewpoint: () => t('train.viewpointHelp'),
    };
    // (no 3D picture of the track nor of an observation point: a drawing)
    const DRAWN = { trainTrack: 'tile-path', trainViewpoint: 'activity' };
    const item = (k) => {
      const pic = DRAWN[k] ? this.img(DRAWN[k]) : this.view3d?.thingPortrait(k);
      if (!pic) this.shopMissing = true;
      const name = snack ? t(`snack.${k}`) : activity && !SERVICES.includes(k) ? t(TRAIN_TOOLS.includes(k) ? `tool.${k}` : `activity.${k}`) : t(`furniture.${k}`);
      const price = snack ? BALANCE.snackCost : PRICES[k] ?? BALANCE.decorationCost;
      // (the track: its price per tile)
      const priceText = k === 'trainTrack' ? t('tool.perTile', { n: BALANCE.trainTrackCost }) : t('tool.price', { n: price });
      const help = snack ? t('snack.help') : HELP[k]?.() ?? t(PATH_GARDEN.has(k) ? 'decor.gardenPathHelp' : 'decor.gardenHelp');
      const fallback = snack ? 'snack' : activity ? 'activity' : k === 'atm' ? 'atm' : 'decoration';
      return `<button data-thing="${k}" title="${esc(help)}"><img src="${pic ?? this.img(fallback)}"><small>${esc(name)}</small><small class="price">${esc(priceText)}</small></button>`;
    };
    const title = snack ? 'snack.title' : activity ? 'activity.title' : 'furniture.title';
    const html = `<h4>${esc(t(title))}</h4><div class="items">${keys.map(item).join('')}</div>`;
    if (this.el('shop').innerHTML !== html) this.el('shop').innerHTML = html;
  }

  onShop(e) {
    const btn = e.target.closest('button[data-thing]');
    if (!btn) return;
    const k = btn.dataset.thing;
    // a snack: one of the stands of src/config/stands.js (its vendor, its fire), picked by its look
    if (SNACKS.includes(k)) this.setTool({ type: 'snack', look: k, variant: standOf({ look: k }).id });
    else if (['atm', 'lectern', ...SERVICES, 'feedingPlatform', 'labyrinth', 'minigolf', 'veillee', 'zipline', ...TRAIN_TOOLS].includes(k)) this.setTool({ type: k });
    else this.setTool({ type: 'decoration', look: k });
  }

  // The decoration picker: three per habitat (inside the enclosures) and the shelter.
  renderDecorPicker() {
    const item = (id) => `
      <button data-decor="${id}" title="${esc(t('decor.enclosureHelp'))}">
        <img src="${this.decorImg(id)}"><small>${esc(t(`decor.${id}`))}</small><small class="price">${esc(t('tool.price', { n: ENCLOSURE_DECOR[id].price }))}</small>
      </button>`;
    // a tab per monster family, then its three habitats with their decorations
    this.decorFamily ??= 'lava';
    const tabs = HABITAT_FAMILIES.map((f) => `<button data-family="${f}" class="${f === this.decorFamily ? 'active' : ''}">${esc(this.familySpecies(f))}</button>`).join('');
    this.el('decors').innerHTML = `
      <div class="tabs">${tabs}</div>
      <div class="cols">
        <div class="group"><h4>${esc(t('shelter.title'))}</h4>
          <button data-shelter="${this.decorFamily}" title="${esc(t('shelter.help'))}"><img src="${this.shelterImg(this.decorFamily)}"><small>${esc(t(`shelter.${SHELTERS[this.decorFamily]}`))}</small><small class="price">${esc(t('tool.price', { n: BALANCE.shelterCost }))}</small></button>
        </div>
        ${offeredHabitatsOfFamily(this.decorFamily).map((h) => `<div class="group"><h4>${esc(t(`habitat.${h}`))}</h4>${decorForHabitat(h).map((d) => item(d.id)).join('')}</div>`).join('')}
      </div>`;
  }

  // "Lave, Champ de cendres ou Canyon de basalte": the habitats of a family.
  habitatNames(family) {
    const names = offeredHabitatsOfFamily(family).map((h) => t(`habitat.${h}`));
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} ${t('habitat.or')} ${names.at(-1)}` : names[0];
  }

  // Name of the monster living in a habitat family ("Dragonnet" for lava).
  familySpecies(family) {
    const sp = Object.values(SPECIES).find((s) => s.habitat === family);
    return sp ? t(`species.${sp.id}`) : t(`habitat.${family}`);
  }

  // Icon of a decoration: its first image, cropped around the object.
  decorImg(id) {
    const key = `decor-${id}`;
    const atlas = 'img-decor-atlas';
    if (!this.scene.textures.exists(atlas)) return '';
    if (!this.imgCache.has(key)) {
      // its first image in the atlas, cropped to a square around the visible pixels
      const f = this.scene.textures.getFrame(atlas, Object.keys(ENCLOSURE_DECOR).indexOf(id) * 2);
      const full = document.createElement('canvas');
      full.width = f.cutWidth; full.height = f.cutHeight;
      const g = full.getContext('2d', { willReadFrequently: true });
      g.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
      const a = g.getImageData(0, 0, full.width, full.height).data;
      let x0 = full.width, y0 = full.height, x1 = 0, y1 = 0;
      for (let y = 0; y < full.height; y++) {
        for (let x = 0; x < full.width; x++) {
          if (a[(y * full.width + x) * 4 + 3] < 24) continue;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
      const side = Math.max(x1 - x0, y1 - y0) + 6;
      const c = document.createElement('canvas');
      c.width = c.height = side;
      c.getContext('2d').drawImage(full, (x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side, side, 0, 0, side, side);
      this.imgCache.set(key, c.toDataURL());
    }
    return this.imgCache.get(key);
  }

  // Icon of the shelter of a family, cropped around it.
  shelterImg(family) {
    const key = `img-shelter-${family}`;
    if (!this.scene.textures.exists(key)) return '';
    if (!this.imgCache.has(key)) {
      const src = this.scene.textures.get(key).getSourceImage();
      const c = document.createElement('canvas');
      c.width = 200; c.height = 170;
      const s = src.width / 288; // crop made for the 288 px images; the remodelled 3 x 3 ones are bigger
      c.getContext('2d').drawImage(src, 44 * s, 90 * s, 200 * s, 170 * s, 0, 0, 200, 170);
      this.imgCache.set(key, c.toDataURL());
    }
    return this.imgCache.get(key);
  }

  onDecor(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.shelter) {
      this.setTool({ type: 'shelter', family: btn.dataset.shelter });
      return;
    }
    if (btn.dataset.family) {
      this.decorFamily = btn.dataset.family;
      this.renderDecorPicker();
      return;
    }
    if (btn.dataset.garden !== undefined) this.setTool({ type: 'decoration' });
    else this.setTool({ type: 'decor', decor: btn.dataset.decor, habitat: ENCLOSURE_DECOR[btn.dataset.decor].habitat });
  }

  onHabitat(e) {
    const btn = e.target.closest('button[data-habitat]');
    if (btn) this.setTool({ type: 'enclosure', habitat: btn.dataset.habitat });
  }

  // ---- hud ---------------------------------------------------------------

  // The test mode's controls (src/sim/testcontrols.js): the hour, the rain, the temperature held as chosen until put
  // back on auto; a visitor hurt at will.
  onTestControls(e) {
    e.stopPropagation();
    const btn = e.target.closest('button');
    if (!btn) return;
    const w = this.world, d = btn.dataset;
    const pick = (v) => (v === 'auto' ? null : v);
    if (d.hour !== undefined) setTestHour(w.weather, pick(d.hour));
    if (d.rain !== undefined) setTestRain(w.weather, pick(d.rain));
    if (d.heat !== undefined) setTestHeat(w.weather, pick(d.heat));
    if (d.hurt !== undefined) {
      const v = hurtSomeone(w, d.hurt);
      this.hint(t(v ? `test.hurt.done.${d.hurt}` : 'test.hurt.none'), !v);
    }
    // the 40-animation visitor alone on a stage, a button per clip (loaded only when asked for)
    if (d.visiteuse !== undefined) visiteuseTest.all = d.visiteuse === 'all';
    if (d.addvis !== undefined) this.hint(t('test.visitors.added', { n: addVisitors(w, Number(d.addvis)) }));
    // the test visitor (drawn as the 40-animation visitor) put at a place of the park, the camera on her
    if (d.sendopen !== undefined) this.testSendOpen = !this.testSendOpen;
    if (d.send !== undefined) {
      const [kind, id] = d.send.split('|');
      const r = sendTestVisitor(w, kind, id);
      visiteuseTest.ids.add(r.v.id);
      if (r.ok) this.view3d?.lookAtVisitor?.(r.v.id);
      this.hint(t(r.ok ? 'test.send.done' : `test.send.${r.why}`), !r.ok);
    }
    if (d.follow !== undefined) this.view3d?.followVisitor?.(this.view3d.followId ? null : w.testVisitorId ?? null);
    if (d.anims !== undefined) import('../render3d/animtester.js').then((m) => m.openAnimTester());
    this.refresh();
  }

  // The test mode's panel floats: dragged by its title anywhere on the screen, and found where it was left
  // (remembered in this browser).
  floatTestBadge() {
    const box = this.el('testbadge'), grip = box.querySelector('.testgrip');
    const KEY = 'musee-test-panel';
    const put = (x, y) => {
      const w = box.offsetWidth, h = box.offsetHeight;
      x = Math.max(0, Math.min(window.innerWidth - w, x));
      y = Math.max(0, Math.min(window.innerHeight - Math.min(h, 40), y));
      Object.assign(box.style, { left: `${x}px`, top: `${y}px`, right: 'auto' });
      return { x, y };
    };
    try {
      const at = JSON.parse(localStorage.getItem(KEY));
      if (at) put(at.x, at.y);
    } catch { /* (no position kept) */ }
    let drag = null;
    grip.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const r = box.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      try { grip.setPointerCapture(e.pointerId); } catch { /* (a pointer already gone) */ }
      box.classList.add('dragging');
    });
    grip.addEventListener('pointermove', (e) => {
      if (drag) put(e.clientX - drag.dx, e.clientY - drag.dy);
    });
    const drop = (e) => {
      if (!drag) return;
      drag = null;
      box.classList.remove('dragging');
      const r = box.getBoundingClientRect();
      try { localStorage.setItem(KEY, JSON.stringify(put(r.left, r.top))); } catch { /* (private browsing) */ }
      if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
    };
    grip.addEventListener('pointerup', drop);
    grip.addEventListener('pointercancel', drop);
    // (the window made smaller: kept on screen)
    window.addEventListener('resize', () => {
      if (box.style.left) { const r = box.getBoundingClientRect(); put(r.left, r.top); }
    });
  }

  // The places the test visitor can be sent to (src/sim/testcontrols.js testPlaces), shown on demand.
  renderTestPlaces() {
    const following = !!this.view3d?.followId;
    let html = `<div class="testrow"><span>${esc(t('test.send'))}</span>`
      + `<button data-sendopen class="${this.testSendOpen ? 'active' : ''}">${esc(t(this.testSendOpen ? 'test.send.close' : 'test.send.open'))}</button>`
      + `<button data-follow class="${following ? 'active' : ''}">${esc(t('test.follow'))}</button></div>`;
    if (!this.testSendOpen) return html;
    const places = testPlaces(this.world);
    if (!places.length) return `${html}<div class="testrow testplaces"><i>${esc(t('test.send.none'))}</i></div>`;
    const many = (kind) => places.filter((p) => p.kind === kind).length > 1;
    html += '<div class="testrow testplaces">';
    for (const p of places) {
      let label = t(`test.place.${p.kind}`);
      if (p.species) label += ` · ${t(`species.${p.species}`)}`;
      if (many(p.kind)) label += ` ${p.n}`;
      html += `<button data-send="${esc(`${p.kind}|${p.id}`)}">${esc(label)}</button>`;
    }
    return `${html}</div>`;
  }

  renderTestControls() {
    const wx = this.world.weather ?? {};
    const row = (key, now, values) => `<div class="testrow"><span>${esc(t(`test.${key}`))}</span>`
      + values.map((v) => `<button data-${key}="${v}" class="${(now ?? 'auto') === v ? 'active' : ''}">${esc(t(`test.${key}.${v}`))}</button>`).join('')
      + '</div>';
    return row('hour', wx.testHour, ['auto', 'morning', 'noon', 'evening', 'night'])
      + row('rain', wx.testRain, ['auto', 'on', 'off'])
      + row('heat', wx.testHeat, ['auto', 'hot', 'mild', 'cold'])
      + `<div class="testrow"><span>${esc(t('test.hurt'))}</span><button data-hurt="bobo">${esc(t('test.hurt.bobo'))}</button><button data-hurt="malaise">${esc(t('test.hurt.malaise'))}</button></div>`
      + `<div class="testrow"><span>${esc(t('test.visitors'))}</span>`
      + `<button data-visiteuse="mixed" class="${visiteuseTest.all ? '' : 'active'}">${esc(t('test.visitors.mixed'))}</button>`
      + `<button data-visiteuse="all" class="${visiteuseTest.all ? 'active' : ''}">${esc(t('test.visitors.all'))}</button>`
      + `<button data-addvis="5">${esc(t('test.visitors.add'))}</button></div>`
      + this.renderTestPlaces()
      + `<div class="testrow"><span>${esc(t('test.anims'))}</span><button data-anims>${esc(t('test.anims.open'))}</button></div>`;
  }

  onHud(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.undo !== undefined) this.scene?.undoLast();
    if (btn.dataset.speed !== undefined) this.world.setSpeed(Number(btn.dataset.speed));
    if (btn.dataset.ticket) this.world.setTicketPrice(this.world.ticketPrice + Number(btn.dataset.ticket));
    if (btn.dataset.mute !== undefined && this.scene?.sounds) this.scene.sounds.setMuted(!this.scene.sounds.muted);
    // walk <-> view from above
    if (btn.dataset.visit !== undefined) this.view3d?.toggleWalk();
    if (btn.dataset.newgame !== undefined) {
      // first click asks for confirmation, a second click within a few seconds starts over
      if (performance.now() < this.confirmNewGameUntil) {
        eraseGame();
        window.location.reload();
        return;
      }
      this.confirmNewGameUntil = performance.now() + NEW_GAME_CONFIRM_MS;
      setTimeout(() => this.refresh(true), NEW_GAME_CONFIRM_MS + 50);
    }
    this.refresh(true);
  }

  renderHud() {
    const w = this.world;
    const stars = Math.round(w.reputation * 2) / 2;
    const full = Math.floor(stars);
    const starText = '★'.repeat(full) + (stars > full ? '½' : '') + '<span style="opacity:.3">' + '★'.repeat(5 - Math.ceil(stars)) + '</span>';
    const speedBtn = (s, label) => `<button data-speed="${s}" class="${w.speed === s ? 'active' : ''}">${label}</button>`;
    const moneyColor = w.wallet.money < 0 ? 'color:var(--bad)' : '';
    return `
      <span class="stat" style="${moneyColor}">${esc(t('hud.money', { n: w.wallet.unlimited ? '∞' : fmt(w.wallet.money) }))}</span>
      <span class="stat">${esc(t('hud.visitors', { n: w.visitors.length }))}</span>
      ${w.weather?.left > 0 ? `<span class="stat" title="${esc(t('hud.rainHelp'))}">${esc(t('hud.rain'))}</span>` : ''}
      ${this.renderTemperature()}
      <span><span class="label">${esc(t('hud.reputation'))}</span><span class="stars">${starText}</span></span>
      <span class="group">${speedBtn(0, '❚❚')}${speedBtn(1, 'x1')}${speedBtn(2, 'x2')}${speedBtn(3, 'x3')}</span>
      <span class="group"><button data-ticket="-5">−</button><span class="stat">${esc(t('hud.ticket', { n: w.ticketPrice }))}</span><button data-ticket="5">+</button></span>
      <span class="group">${this.renderSaveButtons()}</span>`;
  }

  // The temperature now, its sign by the kind of day, what it does to the visitors in its tooltip (src/sim/temperature.js).
  renderTemperature() {
    const w = this.world;
    if (!w.weather) return '';
    const deg = temperatureOf(w.weather, w.dayTime);
    const heat = heatOf(deg);
    return `<span class="stat" title="${esc(t(`hud.temp.${heat}Help`))}">${esc(t(`hud.temp.${heat}`, { n: deg }))}</span>`;
  }

  renderSaveButtons() {
    const confirming = performance.now() < this.confirmNewGameUntil;
    const saved = performance.now() - (this.savedAt ?? -1e9) < SAVED_BADGE_MS;
    const muted = this.scene?.sounds?.muted;
    const walking = this.view3d?.mode === 'walk';
    return `<span class="saved ${saved ? 'show' : ''}" title="${esc(t('save.autosave'))}">✓ ${esc(t('save.saved'))}</span>
      <button data-undo title="${esc(t('undo.help'))}" ${this.scene?.undo?.canUndo ? '' : 'disabled'}>${esc(t('undo.button'))}</button>
      <button data-visit title="${esc(t(walking ? 'view.top.help' : 'visit.button.help'))}">${esc(t(walking ? 'view.top' : 'visit.button'))}</button>
      <button data-mute title="${esc(t(muted ? 'sound.unmute' : 'sound.mute'))}">${muted ? '🔇' : '🔊'}</button>
      <button data-newgame class="${confirming ? 'danger' : ''}" title="${esc(t('save.newGameHelp'))}">${esc(t(confirming ? 'save.confirmNewGame' : 'save.newGame'))}</button>`;
  }

  // called by the autosave (src/save/storage.js)
  onSaved() {
    this.savedAt = performance.now();
    this.refresh(true);
    setTimeout(() => this.refresh(true), SAVED_BADGE_MS + 50);
  }

  renderObjectives() {
    const w = this.world;
    return `<h3>${esc(t('objective.title'))}</h3><ul>${OBJECTIVES.map((o) => `
      <li class="${w.completedObjectives.has(o.id) ? 'done' : ''}">${w.completedObjectives.has(o.id) ? '✔' : '○'} ${esc(t(`objective.${o.id}`))}</li>`).join('')}</ul>`;
  }

  // ---- panel -------------------------------------------------------------

  select(sel) {
    this.selection = sel;
    this.refresh(true);
  }

  monsterName(m) {
    const name = t(`species.${m.speciesId}`);
    return m.rare ? t('monster.rare', { name }) : name;
  }

  renderPanel() {
    const sel = this.selection;
    const w = this.world;
    if (!sel) return null;
    const close = '<button class="close" data-action="close">✕</button>';

    if (sel.kind === 'monster') {
      const m = w.monsters.get(sel.id);
      if (!m) return null;
      let body = '';
      if (m.state === 'stored') {
        body = `<div class="row">${esc(t('monster.inHatchery'))}</div>
          <button data-action="place" data-id="${m.id}">${esc(t('hatchery.place'))}</button>`;
      } else if (m.state === 'escaped') {
        body = `<div class="row" style="color:var(--bad)">${esc(t('monster.escaped'))}</div>
          <button data-action="catch" data-id="${m.id}">${esc(t('monster.catch'))}</button>`;
      }
      return `${close}<h3><img class="portrait" src="${this.monsterImg(m)}">${esc(this.monsterName(m))}</h3>
        <div class="row">${esc(t('monster.habitat', { h: this.habitatNames(SPECIES[m.speciesId].habitat) }))}</div>
        <div class="row">${esc(t('monster.happiness', { n: Math.round(m.happiness) }))}${bar(m.happiness)}</div>
        <div class="row">${esc(t('monster.hunger', { n: Math.round(m.hunger) }))}${bar(m.hunger, true)}</div>
        ${body}
        <div class="row"><button data-action="feed" data-id="${m.id}">${esc(t('monster.feed', { n: BALANCE.feedCost }))}</button></div>`;
    }

    if (sel.kind === 'visitor') {
      const v = w.visitors.find((x) => x.id === sel.id);
      if (!v) return null;
      return `${close}<h3><img class="portrait" src="${this.visitorImg(v)}">${esc(t('visitor.title'))}</h3>
        <div class="row">${esc(t(`visitor.mood.${v.mood}`))}</div>
        <div class="row">${esc(t('visitor.satisfaction', { n: Math.round(v.satisfaction * 100) }))}${bar(v.satisfaction * 100)}</div>`;
    }

    if (sel.kind === 'zipline') return this.ziplineCard(sel, close);
    if (sel.kind === 'train') return this.trainCard(sel, close);
    if (sel.kind === 'parking') {
      const p = w.parking;
      if (!p) return null;
      const used = p.cars.filter((c) => c.state !== 'leaving').length;
      return `${close}<h3><img class="portrait" src="${this.img('parking')}">${esc(t('parking.title'))}</h3>
        <div class="row">${esc(t('parking.places', { n: used, max: PLACES }))}${bar((used / PLACES) * 100)}</div>
        <div class="row">${esc(t('parking.bonus', { n: Math.round((BALANCE.parkingVisitorBonus - 1) * 100) }))}</div>
        <div class="row"><button data-action="demolishParking">${esc(t('parking.demolish', { n: Math.round(p.price * BALANCE.demolishRefund) }))}</button></div>`;
    }

    if (sel.kind === 'staff') {
      const rows = w.keepers.map((k) => {
        const enclosure = w.builder.enclosures.get(k.enclosureId);
        const status = k.state === 'chasing' ? 'chasing' : enclosure ? k.careStatus || 'travel' : 'patrol';
        const assignment = enclosure
          ? t('staff.enclosure', { habitat: t(`habitat.${enclosure.habitat}`), n: enclosure.id.slice(3) })
          : t('staff.unassigned');
        return `<div class="staff-member">
          <strong>${esc(t('staff.keeperName', { n: k.id.slice(3) }))}</strong>
          <div class="row">${esc(assignment)} · ${esc(t(`staff.status.${status}`))}</div>
          <button data-action="assignKeeper" data-id="${k.id}">${esc(t(enclosure ? 'staff.change' : 'staff.assign'))}</button>
          ${enclosure ? `<button data-action="unassignKeeper" data-id="${k.id}">${esc(t('staff.unassign'))}</button>` : ''}
        </div>`;
      }).join('');
      return `${close}<h3><img class="portrait" src="${this.img('keeper')}">${esc(t('staff.title'))}</h3>
        <div class="row">${esc(t('staff.payroll', { n: fmt(w.keepers.length * BALANCE.keeperSalaryPerMin) }))}</div>
        <button data-action="hireKeeper">${esc(t('staff.hire', { cost: BALANCE.keeperHireCost }))}</button>
        <div class="row">${esc(t('staff.costs', { salary: BALANCE.keeperSalaryPerMin, food: BALANCE.feedCost }))}</div>
        ${rows || `<div class="row">${esc(t('staff.empty'))}</div>`}`;
    }

    if (sel.kind === 'keeper') {
      const k = w.keepers.find((x) => x.id === sel.id);
      if (!k) return null;
      const target = k.state === 'chasing' && w.monsters.get(k.targetMonsterId);
      return `${close}<h3><img class="portrait" src="${this.keeperImg(k)}">${esc(t('keeper.title'))}</h3>
        <div class="row">${esc(target ? t('keeper.chasing', { name: this.monsterName(target) }) : t('keeper.patrol'))}</div>
        <div class="row">${esc(t('keeper.salary', { n: BALANCE.keeperSalaryPerMin }))}</div>`;
    }

    if (sel.kind === 'enclosure') {
      const e = w.builder.enclosures.get(sel.id);
      if (!e) return null;
      const head = `${close}<h3><img class="portrait" src="${this.img(`tile-${e.habitat}`)}">${esc(t('tool.enclosure'))} ${esc(t(`habitat.${e.habitat}`))}</h3>
        <div class="row">${esc(t('enclosure.size', { n: e.area }))}</div>`;
      if (!e.monsterIds.length) return `${head}<div class="row">${esc(t('enclosure.empty'))}</div>${this.shelterRow(e)}${this.decorRow(e)}`;
      const max = capacity(e, e.speciesId);
      const list = e.monsterIds.map((id) => w.monsters.get(id)).filter(Boolean).map((m) => `
        <button data-action="open" data-id="${m.id}"><img src="${this.monsterImg(m)}">
          <span>${esc(this.monsterName(m))} · ${Math.round(m.happiness)} %${m.state === 'escaped' ? ` · <span style="color:var(--bad)">${esc(t('monster.escapedShort'))}</span>` : ''}</span></button>`).join('');
      const pending = w.hatchery.eggs.filter((egg) => egg.parentEnclosureId === e.id).length;
      let nest;
      if (pending) nest = `<div class="row">${esc(t('enclosure.nestEgg'))}</div>`;
      else if (canBreed(e, w.monsters, 0)) {
        nest = `<div class="row">${esc(t('enclosure.nest', { s: Math.ceil(BALANCE.breedTimeSec - e.breedTimer) }))}${bar(100 * e.breedTimer / BALANCE.breedTimeSec)}</div>`;
      } else if (e.monsterIds.length >= max) nest = `<div class="row">${esc(t('enclosure.nestFull'))}</div>`;
      else nest = `<div class="row">${esc(t('enclosure.nestWaiting'))}</div>`;
      return `${head}<div class="row">${esc(t('enclosure.places', { n: e.monsterIds.length, max }))}</div>
        <div class="list">${list}</div>${nest}${this.shelterRow(e)}${this.decorRow(e)}`;
    }

    if (sel.kind === 'building' && sel.type === 'expeditionBase') {
      const a = w.expeditionBase.active;
      let body;
      if (a) {
        const pct = 100 * (1 - a.remainingSec / a.durationSec);
        body = `<div class="row">${esc(t('expedition.running', { place: t(`location.${a.locationId}`), s: Math.ceil(a.remainingSec) }))}${bar(pct)}</div>`;
      } else {
        body = `<div class="row">${esc(t('expedition.choose'))}</div><div class="list">${Object.values(LOCATIONS).map((l) => `
          <button data-action="expedition" data-loc="${l.id}">
            <img src="${this.img(`tile-${LOCATION_HABITAT[l.id]}`)}">
            <span>${esc(t('expedition.go', { place: t(`location.${l.id}`), s: l.durationSec, n: BALANCE.expeditionCost }))}</span>
          </button>`).join('')}</div>`;
      }
      return `${close}<h3><img class="portrait" src="${this.img('expeditionBase')}">${esc(t('building.expeditionBase'))}</h3>${body}`;
    }

    if (sel.kind === 'building' && sel.type === 'hatchery') {
      const h = w.hatchery;
      const eggs = h.eggs.map((egg) => `<div class="row"><img src="${this.img('egg')}" height="20"> ${
        egg.ready ? esc(t('hatchery.eggReady')) : esc(t('hatchery.egg', { place: t(`location.${egg.locationId}`), s: Math.ceil(egg.remainingSec) }))}</div>`).join('');
      const stored = h.stored.map((m) => `
        <button data-action="place" data-id="${m.id}"><img src="${this.monsterImg(m)}"><span>${esc(this.monsterName(m))} — ${esc(t('hatchery.place'))}</span></button>`).join('');
      return `${close}<h3><img class="portrait" src="${this.img('hatchery')}">${esc(t('building.hatchery'))}</h3>
        ${eggs || (h.stored.length ? '' : `<div class="row">${esc(t('hatchery.empty'))}</div>`)}
        <div class="row">${esc(t('hatchery.stored', { n: h.stored.length, max: BALANCE.hatcheryCapacity }))}</div>
        <div class="list">${stored}</div>`;
    }

    if (sel.kind === 'building' && sel.type === 'atm') {
      return `${close}<h3><img class="portrait" src="${this.img('atm')}">${esc(t('building.atm'))}</h3>
        <div class="row">${esc(t('atm.effect', { n: Math.round((BALANCE.atmSpendBonus - 1) * 100) }))}</div>`;
    }
    if (sel.kind === 'building' && sel.type === 'lectern') return this.lecternCard(sel, close);
    if (sel.kind === 'building' && sel.type === 'feedingPlatform') return this.feedingCard(sel, close);
    if (sel.kind === 'building' && sel.type === 'labyrinth') {
      // the minotaur's labyrinth (src/sim/labyrinth.js): who is in it, who has been through it
      const b = w.builder.buildings.get(sel.id);
      const inside = b ? inLabyrinth(w.visitors, b).length : 0;
      return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('labyrinth') ?? this.img('activity')}">${esc(t('building.labyrinth'))}</h3>
        <div class="row">${esc(t('labyrinth.inside', { n: inside }))}</div>
        <div class="row">${esc(t('labyrinth.done', { n: b?.visitorsDone ?? 0 }))}</div>
        <div class="row muted">${esc(t('labyrinth.minotaur'))}</div>`;
    }
    if (sel.kind === 'building' && sel.type === 'minigolf') {
      // the mini-golf of the monsters (src/sim/minigolf.js): who waits at its window, who plays, who has played
      const b = w.builder.buildings.get(sel.id);
      const here = b ? onMinigolf(w.visitors, b) : [];
      const playing = here.filter((v) => v.golf?.phase === 'course').length;
      return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('minigolf') ?? this.img('activity')}">${esc(t('building.minigolf'))}</h3>
        <div class="row">${esc(t('minigolf.queue', { n: here.length - playing }))}</div>
        <div class="row">${esc(t('minigolf.playing', { n: playing }))}</div>
        <div class="row">${esc(t('minigolf.done', { n: b?.playersDone ?? 0 }))}</div>
        <div class="row">${esc(t('minigolf.takings', { n: b?.takings ?? 0, price: BALANCE.minigolfTicketPrice }))}</div>
        <div class="row muted">${esc(t('minigolf.cashier'))}</div>`;
    }
    if (sel.kind === 'building' && SERVICES.includes(sel.type)) return close + this.serviceCard(sel);
    if (sel.kind === 'building' && sel.type === 'veillee') {
      // the Veillée des légendes (src/sim/veillee.js): what it does now, its seats taken, its shows so far
      const b = w.builder.buildings.get(sel.id);
      const phase = b?.show?.phase ?? 'closed';
      const seated = b ? atVeillee(w.visitors, b).filter((v) => v.veil?.phase === 'seated').length : 0;
      const wait = phase === 'closed' ? ` (${t('veillee.nextEvening', { n: Math.ceil(untilEvening(w.dayTime)) })})` : '';
      return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('veillee') ?? this.img('activity')}">${esc(t('building.veillee'))}</h3>
        <div class="row">${esc(t(`veillee.phase.${phase}`) + wait)}</div>
        <div class="row">${esc(t('veillee.seated', { n: seated, total: b?.show?.seats.length ?? 24 }))}</div>
        <div class="row">${esc(t('veillee.shows', { n: b?.show?.shows ?? 0, last: b?.show?.lastAudience ?? 0 }))}</div>`;
    }
    if (sel.kind === 'building' && sel.type === 'snack') {
      const b = w.builder.buildings.get(sel.id);
      const stand = b ? standOf(b) : null;
      const pic = (stand && this.view3d?.park?.portrait(stand.model)) || this.img('snack');
      return `${close}<h3><img class="portrait" src="${pic}">${esc(stand ? t(`stand.${stand.id}`) : t('building.snack'))}</h3>
        <div class="row">${esc(t('building.snack'))}</div>${this.rotateRow(sel)}`;
    }
    if (sel.kind === 'building') {
      // a garden decoration: the one picked in the Furniture menu
      const look = w.builder.buildings.get(sel.id)?.look;
      const name = look ? t(`furniture.${look}`) : t(`building.${sel.type}`);
      const pic = (look && this.view3d?.thingPortrait(look)) || this.img(sel.type);
      return `${close}<h3><img class="portrait" src="${pic}">${esc(name)}</h3>${this.rotateRow(sel)}`;
    }
    return null;
  }

  // The card of a kraken feeding platform (src/sim/feeding.js): its basin, the next show, why it may not happen.
  feedingCard(sel, close) {
    const w = this.world;
    const b = w.builder.buildings.get(sel.id);
    const enc = b ? platformEnclosure(w.builder, b) : null;
    const rows = [];
    if (!enc) rows.push(`<div class="row muted">${esc(t('feeding.noBasin'))}</div>`);
    else if (b) {
      const s = showState(b);
      const when = s.phase === 'show' ? t('feeding.running') : s.phase === 'soon' ? t('feeding.inSeconds', { n: Math.ceil(s.left) }) : t('feeding.in', { time: this.feedingDelay(s.left) });
      rows.push(`<div class="row"><b>${esc(t('feeding.next'))}</b> ${esc(when)}</div>`);
      // (while waiting, why the next one would not happen is judged now; once announced, what the show met)
      const issue = s.phase === 'wait' ? showIssue(w.ctx, b) : b.status;
      if (issue === 'noKraken') rows.push(`<div class="row muted">${esc(t('feeding.noKraken'))}</div>`);
      else if (issue === 'noMoney') rows.push(`<div class="row muted">${esc(t('feeding.noMoney'))}</div>`);
      rows.push(`<div class="row">${esc(t('feeding.spectators', { n: b.lastSpectators ?? 0 }))}</div>`);
    }
    return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('feedingPlatform') ?? this.img('decoration')}">${esc(t('building.feedingPlatform'))}</h3>${rows.join('')}`;
  }

  // The card of a zipline (src/sim/zipline.js): its tower, its cable, its ride.
  ziplineCard(sel, close) {
    const z = this.world.builder.ziplines.get(sel.id);
    if (!z) return null;
    const g = geometryOf(z);
    this.rides ??= new WeakMap(); // (worked out once per zipline, not saved)
    if (!this.rides.has(z)) this.rides.set(z, rideProfile(g));
    const ride = this.rides.get(z);
    const m1 = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('zipline') ?? this.img('decoration')}">${esc(t('building.zipline'))}</h3>
      <div class="row">${esc(t('zipline.tower', { h: m1(g.A.h - g.groundStart) }))}</div>
      <div class="row">${esc(t('zipline.cable', { d: m1(g.dist), drop: m1(g.drop), p: Math.round(g.slope * 100) }))}</div>
      <div class="row">${esc(t('zipline.ride', { s: m1(ride.duration), v: Math.round(ride.maxSpeed * 3.6) }))}</div>
      <div class="row"><button data-action="demolishZipline" data-id="${z.id}">${esc(t('zipline.demolish', { n: Math.round(z.price * BALANCE.demolishRefund) }))}</button></div>`;
  }

  // The card of the Petit Train (src/sim/train.js), opened from its station or its track: its state, its loop, its
  // settings (seats sold per tour, ticket), its queue, its last tours, and a warning when it cuts the park in two.
  trainCard(sel, close) {
    const w = this.world;
    const train = w.builder.trains.get(sel.id);
    if (!train) return null;
    const rows = [];
    const status = train.status ?? 'incomplete';
    const color = status === 'running' ? '' : ' style="color:var(--bad)"';
    rows.push(`<div class="row"${color}><b>${esc(t(`train.status.${status}`))}</b></div>`);
    rows.push(`<div class="row muted">${esc(t(`train.statusHelp.${status}`))}</div>`);
    if (status === 'incomplete') rows.push(`<div class="row"><button data-action="trainEnd" data-id="${train.id}">${esc(t('train.seeEnd'))}</button></div>`);
    if (status === 'blocked' && train.bad?.[0]) {
      rows.push(`<div class="row muted">${esc(t(`error.${train.bad[0].reason}`))}</div>`);
      rows.push(`<div class="row"><button data-action="trainBad" data-id="${train.id}">${esc(t('train.seeProblem'))}</button></div>`);
    }
    rows.push(`<div class="row">${esc(t('train.length', { m: Math.round(this.trainLength(train)) }))} · ${esc(t('train.viewpoints', { n: train.viewpoints.length }))}</div>`);
    const step = (action, d, off) => `<button data-action="${action}" data-id="${train.id}" data-d="${d}"${off ? ' disabled' : ''}>${d < 0 ? '−' : '+'}</button>`;
    rows.push(`<div class="row">${step('trainSeats', -1, train.capacity <= 1)} ${esc(t('train.capacity', { n: train.capacity, max: SEATS_TOTAL }))} ${step('trainSeats', 1, train.capacity >= SEATS_TOTAL)}</div>`);
    rows.push(`<div class="row">${step('trainTicket', -1, train.ticketPrice <= 0)} ${esc(t('train.ticket', { n: train.ticketPrice }))} ${step('trainTicket', 1, train.ticketPrice >= TRAIN_TICKET_MAX)}</div>`);
    rows.push(`<div class="row">${esc(t('train.queue', { n: train.queue.length, max: BALANCE.trainQueueMax }))}</div>`);
    if (train.stats.length) {
      rows.push(`<div class="row"><b>${esc(t('train.lastTours'))}</b></div>`);
      for (const s of train.stats) {
        const g = Math.round(s.avgGain * 100);
        rows.push(`<div class="row">${esc(t('train.tour', { riders: s.riders, seen: s.monstersSeen, gain: `${g > 0 ? '+' : ''}${g}` }))}</div>`);
      }
    } else rows.push(`<div class="row muted">${esc(t('train.noTours'))}</div>`);
    if (this.trainCutsPark()) rows.push(`<div class="row" style="color:var(--bad)">${esc(t('train.cutOff'))}</div>`);
    const paid = train.price + train.tiles.length * BALANCE.trainTrackCost + train.viewpoints.reduce((n, v) => n + v.price, 0);
    rows.push(`<div class="row"><button data-action="demolishTrain" data-id="${train.id}">${esc(t('train.demolish', { n: fmt(paid * BALANCE.demolishRefund) }))}</button></div>`);
    return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('trainStation') ?? this.img('activity')}">${esc(t('train.title'))}</h3>${rows.join('')}`;
  }

  // The length of the loop in metres (closed: its curve; open: the quay and the track laid, 2.5 m a tile).
  trainLength(train) {
    this.trainLengths ??= new WeakMap(); // (worked out again when the track changes)
    const key = `${train.tiles.length}`;
    const hit = this.trainLengths.get(train);
    if (hit?.key === key) return hit.m;
    const curve = buildCurve(train);
    const m = curve ? curve.length : (stationLayout(train.station).quay.length + train.tiles.length) * 2.5;
    this.trainLengths.set(train, { key, m });
    return m;
  }

  // Whether an enclosure or a building can no longer be reached on foot from the entrance because of the track (it
  // would be if the track's tiles could be walked on): a path drawn over the track makes a level crossing there.
  // Worked out again only when the map changes.
  trainCutsPark() {
    const w = this.world;
    if (this.cutCheck?.version === w.grid.version) return this.cutCheck.cut;
    const { grid } = w;
    const flood = (overTrack) => {
      const seen = new Set();
      const key = (tx, ty) => ty * grid.w + tx;
      const todo = [{ tx: w.entrance.tx, ty: w.entrance.ty }];
      seen.add(key(w.entrance.tx, w.entrance.ty));
      while (todo.length) {
        const c = todo.pop();
        for (const n of grid.neighbors4(c.tx, c.ty)) {
          const k = key(n.tx, n.ty);
          if (seen.has(k)) continue;
          const t = grid.getTile(n.tx, n.ty);
          if (!grid.isWalkable(n.tx, n.ty) && !(overTrack && t.track && t.occupant === null)) continue;
          seen.add(k);
          todo.push(n);
        }
      }
      return (tx, ty) => seen.has(key(tx, ty));
    };
    const now = flood(false), without = flood(true);
    const places = [...w.builder.enclosures.values(), ...[...w.builder.buildings.values()].filter((b) => !b.onPath)];
    const cut = places.some((p) => {
      const near = this.pathsAround(p.x0, p.y0, p.x1, p.y1);
      return near.some((c) => without(c.tx, c.ty)) && !near.some((c) => now(c.tx, c.ty));
    });
    this.cutCheck = { version: w.grid.version, cut };
    return cut;
  }

  // The walkable tiles along the sides of the rectangle x0..x1, y0..y1.
  pathsAround(x0, y0, x1, y1) {
    const { grid } = this.world;
    const out = [];
    for (let x = x0; x <= x1; x++) out.push({ tx: x, ty: y0 - 1 }, { tx: x, ty: y1 + 1 });
    for (let y = y0; y <= y1; y++) out.push({ tx: x0 - 1, ty: y }, { tx: x1 + 1, ty: y });
    return out.filter((c) => grid.isWalkable(c.tx, c.ty));
  }

  // 80 -> "1 min 20", 45 -> "45 s".
  feedingDelay(sec) {
    const s = Math.ceil(sec);
    return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60}` : `${s} s`;
  }

  // The card of an information lectern (src/sim/lectern.js): the monster of the enclosure beside it, as in a zoo.
  lecternCard(sel, close) {
    const w = this.world;
    const b = w.builder.buildings.get(sel.id);
    const species = b ? lecternSpecies(w.builder, w.monsters, b) : null;
    const rows = (pairs) => pairs.map(([label, value]) => `<div class="row lectern-row"><b>${esc(label)}</b> ${esc(value)}</div>`).join('');
    if (!species) {
      const why = b && lecternEnclosure(w.builder, b) ? t('lectern.empty') : t('lectern.noEnclosure');
      return `${close}<h3><img class="portrait" src="${this.view3d?.thingPortrait('lectern') ?? this.img('decoration')}">${esc(t('building.lectern'))}</h3>
        <div class="row">${esc(t('lectern.soon'))}</div><div class="row muted">${esc(why)}</div>${this.rotateRow(sel)}`;
    }
    const pic = this.view3d?.park?.portrait(species) || this.img('decoration');
    const f = (k) => t(`lectern.${species}.${k}`);
    return `${close}<h3><img class="portrait" src="${pic}">${esc(t('species.' + species))}</h3>
      <div class="row muted">${esc(t('building.lectern'))}</div>
      ${rows([
        [t('lectern.habitats'), this.habitatNames(SPECIES[species].habitat)],
        [t('lectern.size'), f('size')],
        [t('lectern.weight'), f('weight')],
        [t('lectern.diet'), f('diet')],
        [t('lectern.life'), f('life')],
        [t('lectern.behavior'), f('behavior')],
      ])}
      <div class="row lectern-fact"><b>${esc(t('lectern.fact'))}</b> ${esc(f('fact'))}</div>
      <div class="row muted">${esc(t('lectern.effect', { n: Math.round(BALANCE.lecternWatch * 100) }))}</div>${this.rotateRow(sel)}`;
  }

  // The "Tourner" button of a stand, the shop or a garden decoration (a quarter turn each click).
  rotateRow(sel) {
    if (!ROTATABLE_BUILDINGS.has(sel.type)) return '';
    return `<div class="row"><button data-action="rotate" data-id="${sel.id}">↻ ${esc(t('building.rotate'))}</button></div>`;
  }

  onPanel(e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    // what changes the park can be taken back (Ctrl+Z)
    if (['demolishZipline', 'demolishTrain', 'demolishParking', 'rotate'].includes(btn.dataset.action) && this.scene?.undo) {
      this.scene.undo.record(() => this.panelAction(btn));
    } else this.panelAction(btn);
    this.refresh(true);
  }

  panelAction(btn) {
    const { action, id } = btn.dataset;
    const w = this.world;
    if (action === 'close') {
      if (this.tool.type === 'assignKeeper') this.setTool({ type: 'select' });
      this.selection = null;
    }
    if (action === 'hireKeeper') {
      const r = w.hireKeeper();
      if (r.ok) this.toast(t('event.keeperHired', { n: BALANCE.keeperSalaryPerMin }), 'good');
      else this.error(r.reason);
    }
    if (action === 'assignKeeper') this.setTool({ type: 'assignKeeper', keeperId: id });
    if (action === 'unassignKeeper') {
      this.setTool({ type: 'select' });
      const r = w.assignKeeper(id, null);
      if (!r.ok) this.error(r.reason);
    }
    if (action === 'demolishZipline') {
      w.builder.removeZipline(id);
      this.selection = null;
    }
    if (action === 'demolishTrain') {
      // (by its station's tile, as the bulldozer: refused while the rame is out on the track)
      const st = w.builder.trains.get(id)?.station;
      const r = st ? w.builder.demolish(st.x0, st.y0) : { ok: false, reason: 'nothing' };
      if (r.ok) this.selection = null;
      else this.error(r.reason);
    }
    if (action === 'trainSeats') w.setTrainCapacity(id, (w.builder.trains.get(id)?.capacity ?? 1) + Number(btn.dataset.d));
    if (action === 'trainTicket') w.setTrainTicket(id, (w.builder.trains.get(id)?.ticketPrice ?? 0) + Number(btn.dataset.d));
    if (action === 'trainEnd' || action === 'trainBad') {
      // the camera over the free end of the track, or over what blocks the loop
      const train = w.builder.trains.get(id);
      const end = train && (train.tiles[train.tiles.length - 1] ?? stationLayout(train.station).exit);
      const at = action === 'trainBad' ? train?.bad?.[0] : end;
      if (at) this.view3d?.lookAtTile(at.tx, at.ty);
    }
    if (action === 'demolishParking') {
      w.demolishParking();
      this.selection = null;
    }
    if (action === 'feed') {
      const r = w.feedMonster(id);
      if (!r.ok) this.error(r.reason);
    }
    if (action === 'catch') {
      const m = w.monsters.get(id);
      w.catchMonster(id);
      this.onEvent({ type: 'caught', speciesId: m.speciesId });
    }
    if (action === 'expedition') {
      const r = w.startExpedition(btn.dataset.loc);
      if (!r.ok) this.error(r.reason);
    }
    if (action === 'place') {
      const m = w.monsters.get(id);
      this.setTool({ type: 'placeMonster', monsterId: id, speciesId: m.speciesId, habitat: SPECIES[m.speciesId].habitat });
    }
    if (action === 'open') {
      this.selection = { kind: 'monster', id };
    }
    if (action === 'rotate') {
      const r = w.builder.rotateBuilding(id);
      if (!r.ok) this.error(r.reason);
    }
  }

  // The shelter of an enclosure, and who is in it.
  shelterRow(e) {
    if (!e.shelter) return `<div class="row muted">${esc(t('enclosure.shelterNone'))}</div>`;
    const m = e.shelter.occupant && this.world.monsters.get(e.shelter.occupant);
    const who = m && m.shelter ? ` · ${esc(t(m.shelter === 'inside' ? 'shelter.inside' : 'shelter.entrance', { name: this.monsterName(m) }))}` : '';
    return `<div class="row">${esc(t(`shelter.${SHELTERS[e.shelter.family]}`))} · ${esc(t('enclosure.shelterBonus', { h: BALANCE.shelterHappiness }))}${who}</div>`;
  }

  // Decorations of an enclosure and what they bring (only the first BALANCE.decorMaxCount count).
  decorRow(e) {
    const n = (e.decor ?? []).length;
    if (!n) return `<div class="row muted">${esc(t('enclosure.decorNone'))}</div>`;
    const k = Math.min(n, BALANCE.decorMaxCount);
    return `<div class="row">${esc(t('enclosure.decor', { n, h: k * BALANCE.decorHappiness, a: Math.round(k * BALANCE.decorAppeal * 100) }))}</div>`;
  }

  // ---- messages ----------------------------------------------------------

  toast(text, kind = '') {
    const box = this.el('toasts');
    const div = document.createElement('div');
    div.className = `toast card ${kind}`;
    div.textContent = text;
    box.appendChild(div);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => { div.style.opacity = '0'; }, 2600);
    setTimeout(() => div.remove(), 3100);
  }

  error(reason) {
    const now = performance.now();
    if (this.lastError === reason && now - this.lastErrorAt < 800) return;
    this.lastError = reason;
    this.lastErrorAt = now;
    this.toast(t(`error.${reason}`), 'error');
  }

  // `bad`: shown in red (a price the player cannot pay)
  hint(text, bad = false) {
    const el = this.el('hint');
    el.style.display = text ? 'block' : 'none';
    el.classList.toggle('bad', !!text && bad);
    if (text) el.textContent = text;
    // the boxes over the tool's button stay clear of it
    for (const id of ['rotate', 'pathwidth']) if (this.el(id).style.display !== 'none') this.placeAboveTool(this.el(id));
  }

  onEvent(e) {
    const name = (speciesId, rare) => {
      const n = t(`species.${speciesId}`);
      return rare ? t('monster.rare', { name: n }) : n;
    };
    if (e.type === 'feedingSoon') this.toast(t('feeding.soon', { n: BALANCE.feedingShowWarnSec }), 'good');
    if (e.type === 'feedingCancelled' && e.reason === 'noMoney') this.toast(t('feeding.cancelled'), 'error');
    if (e.type === 'escape') this.toast(t('event.escape', { name: name(e.speciesId) }), 'error');
    if (e.type === 'eggReady') this.toast(t('event.eggReady'), 'good');
    if (e.type === 'hatched') this.toast(t('event.hatched', { name: name(e.speciesId, e.rare) }), 'good');
    if (e.type === 'objective') this.toast(t('event.objective', { name: t(`objective.${e.id}`) }), 'good');
    if (e.type === 'laid') this.toast(t('event.laid', { name: name(e.speciesId) }), 'good');
    if (e.type === 'caught') this.toast(t('event.caught', { name: name(e.speciesId) }), 'good');
    // the Petit Train stops for a monster on the loose near it, and goes again (their sounds: GameScene.eventSound)
    if (e.type === 'trainSuspended') this.toast(t('train.suspended'), 'error');
    if (e.type === 'trainResumed') this.toast(t('train.resumed'), 'good');
  }

  // ---- refresh -----------------------------------------------------------

  update() {
    const now = performance.now();
    if (now - this.lastRefresh < 200) return;
    this.refresh();
  }

  refresh() {
    this.lastRefresh = performance.now();
    if (!this.scene) return;
    if (this.shopMissing && this.el('shop').classList.contains('open')) this.renderShop();
    this.setHtml('hud', this.renderHud());
    this.setHtml('objectives', this.renderObjectives());
    if (this.testMode) this.setHtml('testctl', this.renderTestControls());
    const panel = this.renderPanel();
    this.el('panel').classList.toggle('open', !!panel);
    if (!panel) this.selection = null;
    this.setHtml('panel', panel || '');
  }

  setHtml(id, html) {
    const el = this.el(id);
    if (el._html !== html) {
      el._html = html;
      el.innerHTML = html;
    }
  }
}
