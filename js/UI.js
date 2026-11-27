/* =====================================================================
   HORDA DEFENSE 3D — js/UI.js
   - UIManager:  telas, HUD (com cache para não reescrever o DOM à toa),
                 toasts, painel do bot, barra do chefe, fim de jogo
   - ShopScreen: loja de skins com pré-visualização 3D girável por toque
   ===================================================================== */

import * as THREE from 'three';
import { BOTS, POWERS, ENERGY_MAX, APP_VERSION } from './config.js';
import { getSkinsByCategory, getSkin } from './SkinCatalog.js';
import { MAP_LIST } from './Maps.js';
import { makeBot, makeBase } from './Models.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('pt-BR');

/* =====================================================================
   UIManager
   ===================================================================== */
export class UIManager {
  constructor({ save }) {
    this.save = save;
    this.screens = ['loading-screen', 'main-menu', 'shop-screen'];
    this.modals = ['settings-screen', 'pause-menu', 'gameover-screen'];
    this._cache = new Map();
    this.hud = $('hud');
    this.powerBtns = {
      meteor: $('power-meteor'),
      stasis: $('power-stasis'),
      overdrive: $('power-overdrive'),
    };
    this.botBtns = [...document.querySelectorAll('.bot-btn[data-bot]')];
    $('app-version').textContent = `v${APP_VERSION}`;

    // Botões de mapa (gerados a partir de js/Maps.js)
    const ms = $('map-selector');
    for (const m of MAP_LIST) {
      const b = document.createElement('button');
      b.className = 'map-btn';
      b.dataset.map = m.id;
      b.textContent = `${m.icon} ${m.name}`;
      ms.appendChild(b);
    }

    // Preços dos bots e custos de energia vêm do config.js
    for (const btn of this.botBtns) {
      const def = BOTS[btn.dataset.bot];
      btn.querySelector('.bot-cost b').textContent = def.cost;
      btn.querySelector('.bot-name').textContent = def.name;
      btn.querySelector('.bot-icon').textContent = def.icon;
    }
    for (const [name, btn] of Object.entries(this.powerBtns)) {
      btn.querySelector('.power-cost').textContent = `${POWERS[name].energy}⚡`;
    }
  }

  /** Escreve texto só se mudou (DOM é caro em 60 FPS). */
  _text(id, value) {
    const v = String(value);
    if (this._cache.get(id) === v) return;
    this._cache.set(id, v);
    $(id).textContent = v;
  }

  _style(el, key, prop, value) {
    if (this._cache.get(key) === value) return;
    this._cache.set(key, value);
    el.style.setProperty(prop, value);
  }

  _class(el, key, cls, on) {
    const k = `${key}:${cls}`;
    if (this._cache.get(k) === on) return;
    this._cache.set(k, on);
    el.classList.toggle(cls, on);
  }

  /* ---------- Telas ---------- */
  setLoading(frac, text) {
    $('loading-fill').style.width = `${Math.round(frac * 100)}%`;
    if (text) $('loading-text').textContent = text;
  }

  showScreen(id) {
    for (const s of this.screens) $(s).classList.toggle('active', s === id);
  }

  showModal(id, on) {
    $(id).classList.toggle('active', on);
  }

  hideModals() {
    for (const m of this.modals) $(m).classList.remove('active');
  }

  showMenu() {
    this.hideModals();
    this.hud.classList.add('hidden');
    this.showScreen('main-menu');
    this.refreshMenu();
  }

  refreshMenu() {
    const diff = this.save.getSetting('difficulty');
    $('menu-crystals').textContent = fmt(this.save.crystals);
    $('menu-record').textContent = this.save.getRecord(diff);
    document.querySelectorAll('.diff-btn').forEach((b) => b.classList.toggle('active', b.dataset.diff === diff));
    const map = this.save.getSetting('map');
    document.querySelectorAll('.map-btn').forEach((b) => b.classList.toggle('active', b.dataset.map === map));
  }

  openSettings() {
    const s = this.save.getSettings();
    $('opt-quality').value = s.quality;
    $('opt-sound').checked = s.sound;
    $('opt-haptics').checked = s.haptics;
    $('opt-fps').checked = s.showFps;
    this.showModal('settings-screen', true);
  }

  setFpsVisible(on) { $('fps-counter').classList.toggle('hidden', !on); }

  setFps(fps) {
    if (!$('fps-counter').classList.contains('hidden')) this._text('fps-counter', `${fps} FPS`);
  }

  /* ---------- HUD ---------- */
  onGameStart(game) {
    this.hideModals();
    this.showScreen(null);
    this.hud.classList.remove('hidden');
    this._cache.clear();
    this.hideBossBar();
    this.hideBotPanel();
    this.showTargetHint(false);
    this.setPlacing(null);
    this.showStartWave(true);
    this.setSpeed(game.speed);
    this.setFpsVisible(this.save.getSetting('showFps'));
    this.updateHud(game);
  }

  setSpeed(speed) {
    const b = $('btn-speed');
    b.textContent = `${speed}x`;
    b.classList.toggle('fast', speed === 2);
  }

  updateHud(game) {
    const base = game.base;
    this._text('hud-wave', game.state === 'prep' ? `${game.wave + 1} ⏱${Math.ceil(game.prepTimer)}s` : game.wave);
    this._text('hud-gold', fmt(game.gold));
    this._text('hud-base-level', base.level);
    this._text('hud-base-hp', Math.ceil(base.hp));
    this._text('hud-base-hpmax', base.maxHp);
    const hpFrac = base.hp / base.maxHp;
    this._style($('hud-base-hp-fill'), 'hpw', 'width', `${Math.round(hpFrac * 100)}%`);
    this._class($('hud-base-hp-fill'), 'hp', 'low', hpFrac < 0.3);
    this._text('hud-slots', `${game.bots.length}/${base.slots}`);
    this._style($('hud-energy-fill'), 'energy', 'width', `${Math.round((game.energy / ENERGY_MAX) * 100)}%`);

    if (game.state === 'prep') this._text('start-wave-bonus', `+${game.earlyBonus} 🪙`);

    // Poderes: anel de recarga, sem energia, ativo
    for (const [name, btn] of Object.entries(this.powerBtns)) {
      const cfg = POWERS[name];
      const cd = cfg.cooldown > 0 ? game.cooldowns[name] / cfg.cooldown : 0;
      this._style(btn, `cd_${name}`, '--cd', cd.toFixed(2));
      this._class(btn, name, 'no-energy', game.energy < cfg.energy);
      const active = (name === 'stasis' && game.stasisTimer > 0)
        || (name === 'overdrive' && game.overdriveTimer > 0)
        || (name === 'meteor' && game.targetingMeteor);
      this._class(btn, name, 'active', active);
    }

    // Botões de compra: esmaecidos se não der para comprar
    const full = game.bots.length >= base.slots;
    for (const btn of this.botBtns) {
      const def = BOTS[btn.dataset.bot];
      this._class(btn, `bot_${btn.dataset.bot}`, 'poor', full || game.gold < def.cost);
    }
    const upBtn = $('btn-base-upgrade');
    this._text('base-upgrade-cost', base.isMaxLevel ? 'MÁX' : fmt(base.upgradeCost));
    this._class(upBtn, 'baseup', 'poor', base.isMaxLevel || game.gold < base.upgradeCost);

    // Barra do chefe
    if (game.currentBoss) {
      this._style($('boss-hp-fill'), 'boss', 'width', `${Math.max(0, (game.currentBoss.hp / game.currentBoss.maxHp) * 100).toFixed(1)}%`);
    }

    // Painel do bot: atualiza se dá para evoluir
    if (game.selectedBot) {
      const cost = game.selectedBot.upgradeCost;
      $('btn-bot-upgrade').disabled = cost == null || game.gold < cost;
    }
  }

  showStartWave(on) { $('btn-start-wave').classList.toggle('hidden', !on); }

  showBossBar(name) {
    $('boss-name').textContent = name.toUpperCase();
    $('boss-hp-fill').style.width = '100%';
    this._cache.delete('boss');
    $('boss-bar').classList.remove('hidden');
  }

  hideBossBar() { $('boss-bar').classList.add('hidden'); }

  showBotPanel(bot, game) {
    const def = bot.def;
    $('bot-panel-title').textContent = `${def.icon} ${def.name} — Nv ${bot.level}${bot.isMaxLevel ? ' (MÁX)' : ''}`;
    $('bot-panel-stats').textContent =
      `Dano ${Math.round(bot.damage)} · Alcance ${bot.range.toFixed(1)} · ${Math.round(bot.dps)} DPS${def.splash ? ' · Área' : ''}${def.pierce ? ` · Perfura ${def.pierce}` : ''}`;
    const cost = bot.upgradeCost;
    $('bot-upgrade-cost').textContent = cost == null ? 'MÁX' : `${fmt(cost)} 🪙`;
    $('btn-bot-upgrade').disabled = cost == null || game.gold < cost;
    $('bot-sell-value').textContent = `+${fmt(bot.sellValue)} 🪙`;
    $('bot-panel').classList.remove('hidden');
  }

  hideBotPanel() { $('bot-panel').classList.add('hidden'); }

  setPlacing(type) {
    for (const btn of this.botBtns) btn.classList.toggle('selected', btn.dataset.bot === type);
  }

  showTargetHint(on) { $('target-hint').classList.toggle('hidden', !on); }

  showPause(on) { this.showModal('pause-menu', on); }

  showGameOver({ wave, isNewRecord, crystals }) {
    $('go-wave').textContent = wave;
    $('go-crystals').textContent = crystals;
    $('go-record').classList.toggle('hidden', !isNewRecord);
    this.hideBotPanel();
    this.showModal('gameover-screen', true);
  }

  /** Mensagem rápida no topo. type: '' | 'good' | 'bad' | 'boss' */
  toast(msg, type = '') {
    const box = $('toast-container');
    while (box.children.length >= 3) box.firstChild.remove();
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }
}

/* =====================================================================
   ShopScreen — pré-visualização 3D com renderer próprio
   ===================================================================== */
export class ShopScreen {
  constructor({ save, audio, ui }) {
    this.save = save;
    this.audio = audio;
    this.ui = ui;
    this.container = $('shop-preview');
    this.tab = 'bot';
    this.selectedId = null;
    this.renderer = null;
    this.model = null;
    this.rotY = 0.6;
    this.idle = 0;
    this.open_ = false;
    this._raf = 0;
    this._last = 0;

    $('shop-list').addEventListener('click', (e) => {
      const item = e.target.closest('.shop-item');
      if (item) { this.audio.play('click'); this.select(item.dataset.id); }
    });

    // Arrastar para girar o modelo
    let lastX = null;
    this.container.addEventListener('pointerdown', (e) => {
      lastX = e.clientX;
      try { this.container.setPointerCapture(e.pointerId); } catch (_) { /* ignora */ }
    });
    this.container.addEventListener('pointermove', (e) => {
      if (lastX == null) return;
      this.rotY += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
      this.idle = 0;
    });
    const end = () => { lastX = null; };
    this.container.addEventListener('pointerup', end);
    this.container.addEventListener('pointercancel', end);
    window.addEventListener('resize', () => this._resize());
  }

  _init() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x30305a, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(4, 8, 6);
    this.scene.add(sun);
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.5, 0.4, 8),
      new THREE.MeshLambertMaterial({ color: 0x2a3560, flatShading: true }),
    );
    pedestal.position.y = -0.2;
    this.scene.add(pedestal);
    this.turntable = new THREE.Group();
    this.scene.add(this.turntable);
  }

  open() {
    if (!this.renderer) this._init();
    this.open_ = true;
    this.setTab(this.tab);
    this._resize();
    this._last = performance.now();
    const loop = (now) => {
      if (!this.open_) return;
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this.idle += dt;
      if (this.idle > 2) this.rotY += dt * 0.5;
      this.turntable.rotation.y = this.rotY;
      if (this.model?.userData.core) this.model.userData.core.rotation.y += dt * 1.5;
      this.renderer.render(this.scene, this.camera);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  close() {
    this.open_ = false;
    cancelAnimationFrame(this._raf);
  }

  _resize() {
    if (!this.renderer || !this.open_) return;
    const w = this.container.clientWidth || 300;
    const h = this.container.clientHeight || 200;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setTab(tab) {
    this.tab = tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.select(this.save.getEquippedSkin(tab));
  }

  _renderList() {
    const list = $('shop-list');
    const equipped = this.save.getEquippedSkin(this.tab);
    list.innerHTML = '';
    for (const skin of getSkinsByCategory(this.tab)) {
      const owned = this.save.ownsSkin(this.tab, skin.id);
      const item = document.createElement('button');
      item.className = 'shop-item';
      item.dataset.id = skin.id;
      item.classList.toggle('selected', skin.id === this.selectedId);
      item.classList.toggle('equipped', skin.id === equipped);
      const a = `#${skin.primary.toString(16).padStart(6, '0')}`;
      const b = `#${skin.emissive.toString(16).padStart(6, '0')}`;
      item.innerHTML = `
        <span class="swatch" style="background:linear-gradient(135deg, ${a} 50%, ${b} 50%);color:${b}"></span>
        <span>${skin.name}</span>
        <span class="price">${skin.id === equipped ? '✔ Equipado' : owned ? 'Comprado' : `💎 ${skin.price}`}</span>`;
      list.appendChild(item);
    }
    $('shop-crystals').textContent = fmt(this.save.crystals);
  }

  select(id) {
    const skin = getSkin(id) || getSkinsByCategory(this.tab)[0];
    this.selectedId = skin.id;
    this._renderList();
    $('shop-item-name').textContent = skin.name;
    $('shop-item-desc').textContent = skin.desc;
    this._updateAction(skin);
    this._preview(skin);
  }

  _updateAction(skin) {
    const btn = $('btn-shop-action');
    const owned = this.save.ownsSkin(this.tab, skin.id);
    const equipped = this.save.getEquippedSkin(this.tab) === skin.id;
    if (equipped) {
      btn.textContent = '✔ Equipado';
      btn.disabled = true;
    } else if (owned) {
      btn.textContent = 'Equipar';
      btn.disabled = false;
    } else {
      btn.textContent = `Comprar por 💎 ${skin.price}`;
      btn.disabled = !this.save.canAfford(skin.price);
    }
  }

  _preview(skin) {
    if (!this.renderer) return;
    if (this.model) this.turntable.remove(this.model);
    if (this.tab === 'bot') {
      const g = new THREE.Group();
      const types = [['sniper', -1.9, -0.6], ['soldier', 0, 0.6], ['artillery', 1.9, -0.6]];
      for (const [type, x, z] of types) {
        const b = makeBot(type, skin);
        b.position.set(x, 0, z);
        b.userData.turret.rotation.y = 0.35;
        g.add(b);
      }
      g.scale.setScalar(1.0);
      this.model = g;
      this.camera.position.set(0, 5.2, 11.5);
      this.camera.lookAt(0, 0.7, 0);
    } else {
      this.model = makeBase(skin);
      this.model.position.x = 0;
      this.model.scale.setScalar(0.62);
      this.camera.position.set(0, 6.5, 12.5);
      this.camera.lookAt(0, 2.0, 0);
    }
    this.turntable.add(this.model);
  }

  /** Botão principal: comprar ou equipar. */
  action() {
    const skin = getSkin(this.selectedId);
    if (!skin) return;
    if (!this.save.ownsSkin(this.tab, skin.id)) {
      const res = this.save.buySkin(this.tab, skin.id, skin.price);
      if (res === 'bought') {
        this.save.equipSkin(this.tab, skin.id);
        this.audio.play('upgrade');
        this.audio.haptic();
        this.ui.toast(`${skin.name} comprada e equipada!`, 'good');
      } else if (res === 'insufficient') {
        this.audio.play('error');
        this.ui.toast('Cristais insuficientes 💎', 'bad');
      }
    } else {
      this.save.equipSkin(this.tab, skin.id);
      this.audio.play('click');
      this.ui.toast(`${skin.name} equipada!`, 'good');
    }
    this.select(skin.id);
  }
}
