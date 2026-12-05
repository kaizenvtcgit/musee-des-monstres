import './ui.css';
import { t } from '../i18n/index.js';
import { BALANCE } from '../config/balance.js';
import { SPECIES, LOCATIONS, HABITATS } from '../config/species.js';
import { OBJECTIVES } from '../sim/objectives.js';
import { resolveMonsterTexture, realKey, buildingImage } from './sprites.js';
import { DECORATION_VARIANTS } from '../sim/build.js';
import { capacity, canBreed } from '../sim/breeding.js';

// Bottom bar: Sélection | categories | Démolir. A category opens a drawer of cards above the bar.
// A card either picks a build tool (tool), runs an action (action) or shows a static line.
// cost: price shown on the card and checked against the money (grey when too expensive).
const perTile = (n) => ({ cost: n, price: () => t('tool.perTile', { n }) });
const once = (n) => ({ cost: n, price: () => t('tool.price', { n }) });
const CATEGORIES = [
  { id: 'build', icon: { raw: 'tile-path' }, items: () => [
    { key: 'path', label: t('tool.path'), icon: { raw: 'tile-path' }, tool: { type: 'path' }, ...perTile(BALANCE.pathCost) },
    ...HABITATS.map((h) => ({
      key: `enclosure-${h}`, label: t('menu.enclosure', { h: t(`habitat.${h}`) }), icon: { raw: `tile-${h}` },
      tool: { type: 'enclosure', habitat: h }, ...perTile(BALANCE.enclosureCostPerTile),
    })),
  ] },
  { id: 'decor', icon: { building: ['decoration', 'bush'] }, items: () => DECORATION_VARIANTS.map((v) => ({
    key: `decoration-${v}`, label: t(`decor.${v}`), icon: { building: ['decoration', v] }, tip: t('menu.comfort'),
    tool: { type: 'decoration', variant: v }, ...once(BALANCE.decorationCost),
  })) },
  { id: 'services', icon: { building: ['bench'] }, items: () => [
    ['bench', BALANCE.benchCost], ['lamp', BALANCE.lampCost], ['bin', BALANCE.binCost], ['toilets', BALANCE.toiletsCost],
  ].map(([type, n]) => ({
    key: type, label: t(`building.${type}`), icon: { building: [type] }, tip: t('menu.comfort'), tool: { type }, ...once(n),
  })) },
  { id: 'shops', icon: { building: ['snack'] }, items: () => [
    { key: 'snack', label: t('tool.snack'), icon: { building: ['snack'] }, tool: { type: 'snack' }, ...once(BALANCE.snackCost) },
    { key: 'souvenir', label: t('tool.souvenir'), icon: { building: ['souvenir'] }, tool: { type: 'souvenir' }, ...once(BALANCE.souvenirCost) },
  ] },
  { id: 'staff', icon: { raw: 'keeper' }, items: (ui) => [
    { key: 'hire', label: t('menu.hire'), icon: { raw: 'keeper' }, action: 'hire', ...once(BALANCE.keeperHireCost) },
    { key: 'staffCount', text: t('menu.staffCount', { n: ui.world.keepers.length, s: BALANCE.keeperSalaryPerMin }) },
  ] },
  { id: 'monsters', icon: { raw: 'egg' }, items: () => [
    { key: 'expeditions', label: t('menu.expeditions'), icon: { building: ['expeditionBase'] }, action: 'openBuilding:expeditionBase' },
    { key: 'hatchery', label: t('building.hatchery'), icon: { building: ['hatchery'] }, action: 'openBuilding:hatchery' },
    { key: 'bestiary', label: t('menu.bestiary'), icon: { raw: 'egg' }, action: 'bestiary' },
  ] },
  { id: 'objectives', icon: { text: '★' }, items: null },
];

const LOCATION_HABITAT = { volcano: 'lava', lagoon: 'water', crypt: 'dark', ancientForest: 'forest', glacier: 'ice', enchantedGlade: 'forest' };

const fmt = (n) => Math.floor(n).toLocaleString('fr-FR');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function bar(pct, invert = false) {
  const v = Math.max(0, Math.min(100, pct));
  const good = invert ? 100 - v : v;
  const cls = good < 25 ? 'bad' : good < 50 ? 'warn' : '';
  return `<div class="bar ${cls}"><div style="width:${v}%"></div></div>`;
}

export function createUI(world) {
  return new UI(world);
}

class UI {
  constructor(world) {
    this.world = world;
    this.scene = null;
    this.selection = null;
    this.lastRefresh = 0;
    this.imgCache = new Map();
    this.root = document.getElementById('ui');
    this.root.innerHTML = `
      <div id="hud" class="card"></div>
      <div id="toasts"></div>
      <div id="panel" class="card"></div>
      <div id="drawer" class="card"></div>
      <div id="toolbar" class="card"></div>
      <div id="hint" class="card" style="display:none"></div>
      <div id="help" class="card">${esc(t('hud.help'))}</div>`;
    this.el = (id) => this.root.querySelector(`#${id}`);
    this.el('hud').addEventListener('pointerdown', (e) => this.onHud(e));
    this.el('panel').addEventListener('pointerdown', (e) => this.onPanel(e));
    this.el('toolbar').addEventListener('pointerdown', (e) => this.onToolbar(e));
    this.el('drawer').addEventListener('pointerdown', (e) => this.onDrawer(e));
    this.category = null; // open drawer
    for (const id of ['hud', 'panel', 'toolbar', 'drawer']) {
      this.el(id).addEventListener('wheel', (e) => e.stopPropagation());
    }
  }

  bindScene(scene) {
    this.scene = scene;
    this.renderToolbar();
    this.setTool({ type: 'select' });
    this.refresh(true);
  }

  img(rawKey) {
    return this.texImg(realKey(this.scene, rawKey)); // prefer the realistic Blender render
  }

  // Data URL of a loaded texture (cached: the menus are re-rendered several times a second).
  texImg(key) {
    if (!this.imgCache.has(key)) this.imgCache.set(key, this.scene.textures.getBase64(key));
    return this.imgCache.get(key);
  }

  // Same, cropped to the visible pixels: the Blender renders have wide transparent margins.
  iconImg(key) {
    const ck = `crop:${key}`;
    if (this.imgCache.has(ck)) return this.imgCache.get(ck);
    let url = this.texImg(key);
    const src = this.scene.textures.get(key).getSourceImage();
    if (src && src.width) {
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      const g = c.getContext('2d');
      g.drawImage(src, 0, 0);
      const { data } = g.getImageData(0, 0, c.width, c.height);
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
          if (data[(y * c.width + x) * 4 + 3] > 16) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 >= x0) {
        const out = document.createElement('canvas');
        out.width = x1 - x0 + 1;
        out.height = y1 - y0 + 1;
        out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
        url = out.toDataURL();
      }
    }
    this.imgCache.set(ck, url);
    return url;
  }

  // ---- tools -------------------------------------------------------------

  // Picture of a menu icon: { raw: texture key } | { building: [type, variant] } | { text }.
  iconHtml(icon, size) {
    if (icon.text) return `<span class="glyph" style="font-size:${size - 2}px">${esc(icon.text)}</span>`;
    const key = icon.building ? buildingImage(this.scene, ...icon.building).key : realKey(this.scene, icon.raw);
    return `<img src="${this.iconImg(key)}" style="max-height:${size}px">`;
  }

  renderToolbar() {
    const cats = CATEGORIES.map((c) => `
      <button data-cat="${c.id}" title="${esc(t(`menu.${c.id}`))}">${this.iconHtml(c.icon, 24)}<div>${esc(t(`menu.${c.id}`))}</div></button>`).join('');
    this.el('toolbar').innerHTML = `
      <button data-tool="select">${this.iconHtml({ text: '➤' }, 24)}<div>${esc(t('tool.select'))}</div></button>
      <span class="sep"></span>${cats}<span class="sep"></span>
      <button data-tool="demolish"><span class="glyph" style="font-size:20px">✖</span><div>${esc(t('tool.demolish'))}</div></button>`;
  }

  // Key of the drawer card matching the current tool.
  toolKey(tool) {
    if (tool.type === 'enclosure') return `enclosure-${tool.habitat}`;
    if (tool.type === 'decoration') return `decoration-${tool.variant}`;
    return tool.type;
  }

  setTool(tool) {
    this.tool = tool;
    if (this.scene) this.scene.setTool(tool);
    if (tool.type === 'select' || tool.type === 'demolish' || tool.type === 'placeMonster') this.category = null;
    this.renderDrawer();
    this.hint(tool.type === 'placeMonster' ? t('hatchery.pickEnclosure', { habitat: t(`habitat.${tool.habitat}`).toLowerCase() }) : null);
  }

  openCategory(id) {
    this.category = this.category === id ? null : id;
    if (this.tool.type !== 'select' && this.tool.type !== 'placeMonster') {
      this.tool = { type: 'select' };
      if (this.scene) this.scene.setTool(this.tool);
    }
    this.renderDrawer();
  }

  onToolbar(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.cat) this.openCategory(btn.dataset.cat);
    else if (btn.dataset.tool) this.setTool({ type: btn.dataset.tool });
  }

  renderDrawer() {
    const toolbar = this.el('toolbar');
    for (const b of toolbar.querySelectorAll('button')) {
      const on = b.dataset.cat ? b.dataset.cat === this.category : b.dataset.tool === this.tool.type && !this.category;
      b.classList.toggle('active', on);
    }
    const drawer = this.el('drawer');
    drawer.classList.toggle('open', !!this.category);
    if (!this.category || !this.scene) return this.setHtml('drawer', '');
    const cat = CATEGORIES.find((c) => c.id === this.category);
    const head = `<h3>${esc(t(`menu.${cat.id}`))}</h3>`;
    if (!cat.items) return this.setHtml('drawer', `${head}${this.renderObjectives()}`);
    const money = this.world.wallet.money;
    const active = this.toolKey(this.tool);
    const cards = cat.items(this).map((it) => {
      if (it.text) return `<div class="note">${esc(it.text)}</div>`;
      const poor = it.cost !== undefined && money < it.cost;
      const tip = [it.label, it.tip].filter(Boolean).join(' — ');
      return `<button class="item ${it.tool && this.toolKey(it.tool) === active ? 'active' : ''} ${poor ? 'poor' : ''}"
        data-item="${it.key}" title="${esc(tip)}">
        <span class="pic">${this.iconHtml(it.icon, 44)}</span><div>${esc(it.label)}</div>${it.price ? `<small>${esc(it.price())}</small>` : ''}</button>`;
    }).join('');
    this.setHtml('drawer', `${head}<div class="items">${cards}</div>`);
  }

  onDrawer(e) {
    const btn = e.target.closest('button[data-item]');
    if (!btn) return;
    const cat = CATEGORIES.find((c) => c.id === this.category);
    const it = cat && cat.items && cat.items(this).find((x) => x.key === btn.dataset.item);
    if (!it) return;
    if (it.tool) {
      this.setTool({ ...it.tool });
      return;
    }
    if (it.action === 'hire') {
      const r = this.world.hireKeeper();
      if (r.ok) this.toast(t('event.keeperHired', { n: BALANCE.keeperSalaryPerMin }), 'good');
      else this.error(r.reason);
    } else if (it.action === 'bestiary') {
      this.select({ kind: 'bestiary' });
    } else if (it.action.startsWith('openBuilding:')) {
      const type = it.action.split(':')[1];
      const b = [...this.world.builder.buildings.values()].find((x) => x.type === type);
      if (b) this.select({ kind: 'building', id: b.id, type });
    }
    this.renderDrawer();
  }

  // ---- hud ---------------------------------------------------------------

  onHud(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.speed !== undefined) this.world.setSpeed(Number(btn.dataset.speed));
    if (btn.dataset.ticket) this.world.setTicketPrice(this.world.ticketPrice + Number(btn.dataset.ticket));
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
      <span class="stat" style="${moneyColor}">${esc(t('hud.money', { n: fmt(w.wallet.money) }))}</span>
      <span class="stat">${esc(t('hud.visitors', { n: w.visitors.length }))}</span>
      <span><span class="label">${esc(t('hud.reputation'))}</span><span class="stars">${starText}</span></span>
      <span class="group">${speedBtn(0, '❚❚')}${speedBtn(1, 'x1')}${speedBtn(2, 'x2')}${speedBtn(3, 'x3')}</span>
      <span class="group"><button data-ticket="-5">−</button><span class="stat">${esc(t('hud.ticket', { n: w.ticketPrice }))}</span><button data-ticket="5">+</button></span>`;
  }

  renderObjectives() {
    const w = this.world;
    return `<ul class="objectives">${OBJECTIVES.map((o) => `
      <li class="${w.completedObjectives.has(o.id) ? 'done' : ''}">${w.completedObjectives.has(o.id) ? '✔' : '○'} ${esc(t(`objective.${o.id}`, { n: Object.keys(SPECIES).length }))}</li>`).join('')}</ul>`;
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
      return `${close}<h3><img class="portrait" src="${this.img(resolveMonsterTexture(this.scene, m).key)}">${esc(this.monsterName(m))}</h3>
        <div class="row">${esc(t('monster.habitat', { h: t(`habitat.${SPECIES[m.speciesId].habitat}`) }))}</div>
        <div class="row">${esc(t('monster.happiness', { n: Math.round(m.happiness) }))}${bar(m.happiness)}</div>
        <div class="row">${esc(t('monster.hunger', { n: Math.round(m.hunger) }))}${bar(m.hunger, true)}</div>
        ${body}
        <div class="row"><button data-action="feed" data-id="${m.id}">${esc(t('monster.feed', { n: BALANCE.feedCost }))}</button></div>`;
    }

    if (sel.kind === 'visitor') {
      const v = w.visitors.find((x) => x.id === sel.id);
      if (!v) return null;
      return `${close}<h3><img class="portrait" src="${this.img(`visitor-${v.variant}`)}">${esc(t('visitor.title'))}</h3>
        <div class="row">${esc(t(`visitor.mood.${v.mood}`))}</div>
        <div class="row">${esc(t('visitor.satisfaction', { n: Math.round(v.satisfaction * 100) }))}${bar(v.satisfaction * 100)}</div>`;
    }

    if (sel.kind === 'enclosure') {
      const e = w.builder.enclosures.get(sel.id);
      if (!e) return null;
      const head = `${close}<h3><img class="portrait" src="${this.img(`tile-${e.habitat}`)}">${esc(t('tool.enclosure'))} ${esc(t(`habitat.${e.habitat}`))}</h3>
        <div class="row">${esc(t('enclosure.size', { n: e.area }))}</div>`;
      if (!e.monsterIds.length) return `${head}<div class="row">${esc(t('enclosure.empty'))}</div>`;
      const max = capacity(e, e.speciesId);
      const list = e.monsterIds.map((id) => w.monsters.get(id)).filter(Boolean).map((m) => `
        <button data-action="open" data-id="${m.id}"><img src="${this.img(resolveMonsterTexture(this.scene, m).key)}">
          <span>${esc(this.monsterName(m))} · ${Math.round(m.happiness)} %${m.state === 'escaped' ? ` · <span style="color:var(--bad)">${esc(t('monster.escapedShort'))}</span>` : ''}</span></button>`).join('');
      const pending = w.hatchery.eggs.filter((egg) => egg.parentEnclosureId === e.id).length;
      let nest;
      if (pending) nest = `<div class="row">${esc(t('enclosure.nestEgg'))}</div>`;
      else if (canBreed(e, w.monsters, 0)) {
        nest = `<div class="row">${esc(t('enclosure.nest', { s: Math.ceil(BALANCE.breedTimeSec - e.breedTimer) }))}${bar(100 * e.breedTimer / BALANCE.breedTimeSec)}</div>`;
      } else if (e.monsterIds.length >= max) nest = `<div class="row">${esc(t('enclosure.nestFull'))}</div>`;
      else nest = `<div class="row">${esc(t('enclosure.nestWaiting'))}</div>`;
      return `${head}<div class="row">${esc(t('enclosure.places', { n: e.monsterIds.length, max }))}</div>
        <div class="list">${list}</div>${nest}`;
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
        <button data-action="place" data-id="${m.id}"><img src="${this.img(resolveMonsterTexture(this.scene, m).key)}"><span>${esc(this.monsterName(m))} — ${esc(t('hatchery.place'))}</span></button>`).join('');
      return `${close}<h3><img class="portrait" src="${this.img('hatchery')}">${esc(t('building.hatchery'))}</h3>
        ${eggs || (h.stored.length ? '' : `<div class="row">${esc(t('hatchery.empty'))}</div>`)}
        <div class="row">${esc(t('hatchery.stored', { n: h.stored.length, max: BALANCE.hatcheryCapacity }))}</div>
        <div class="list">${stored}</div>`;
    }

    if (sel.kind === 'bestiary') {
      const count = {};
      for (const m of w.monsters.values()) count[m.speciesId] = (count[m.speciesId] || 0) + 1;
      const rows = Object.values(SPECIES).map((sp) => {
        const loc = Object.values(LOCATIONS).find((l) => l.species.includes(sp.id));
        const n = count[sp.id] || 0;
        const key = resolveMonsterTexture(this.scene, { speciesId: sp.id, rare: false }).key;
        return `<div class="beast ${n ? '' : 'unknown'}"><img src="${this.iconImg(key)}">
          <div><b>${esc(t(`species.${sp.id}`))}</b>
          <small>${esc(t('bestiary.where', { h: t(`habitat.${sp.habitat}`), place: loc ? t(`location.${loc.id}`) : '—' }))}</small>
          <small>${esc(n ? t('bestiary.owned', { n }) : t('bestiary.none'))}</small></div></div>`;
      }).join('');
      return `${close}<h3>${esc(t('menu.bestiary'))}</h3>${rows}`;
    }

    if (sel.kind === 'building') {
      const b = w.builder.buildings.get(sel.id);
      if (!b) return null;
      const look = buildingImage(this.scene, b.type, b.variant);
      const name = b.variant ? t(`decor.${b.variant}`) : t(`building.${b.type}`);
      return `${close}<h3><img class="portrait" src="${this.iconImg(look.key)}">${esc(name)}</h3>`;
    }
    return null;
  }

  onPanel(e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    const w = this.world;
    if (action === 'close') this.selection = null;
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
    this.refresh(true);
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

  hint(text) {
    const el = this.el('hint');
    el.style.display = text ? 'block' : 'none';
    if (text) el.textContent = text;
  }

  onEvent(e) {
    const name = (speciesId, rare) => {
      const n = t(`species.${speciesId}`);
      return rare ? t('monster.rare', { name: n }) : n;
    };
    if (e.type === 'escape') this.toast(t('event.escape', { name: name(e.speciesId) }), 'error');
    if (e.type === 'eggReady') this.toast(t('event.eggReady'), 'good');
    if (e.type === 'hatched') this.toast(t('event.hatched', { name: name(e.speciesId, e.rare) }), 'good');
    if (e.type === 'objective') this.toast(t('event.objective', { name: t(`objective.${e.id}`, { n: Object.keys(SPECIES).length }) }), 'good');
    if (e.type === 'laid') this.toast(t('event.laid', { name: name(e.speciesId) }), 'good');
    if (e.type === 'caught') this.toast(t('event.caught', { name: name(e.speciesId) }), 'good');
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
    this.setHtml('hud', this.renderHud());
    if (this.category) this.renderDrawer();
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
