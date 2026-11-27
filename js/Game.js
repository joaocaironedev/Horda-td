/* =====================================================================
   HORDA DEFENSE 3D — js/Game.js
   Sessão de jogo: hordas, economia (ouro/cristais), energia e poderes,
   construção/evolução/venda de bots, evolução da base, toque no mapa,
   pausa, velocidade 1x/2x e fim de jogo.

   Estados: 'idle' (menu) | 'prep' (intervalo) | 'wave' (horda ativa) | 'over'
   ===================================================================== */

import * as THREE from 'three';
import { DIFFICULTY, ENEMIES, BOSS, WAVES, BOTS, POWERS, ENERGY_MAX, START_ENERGY, CRYSTAL_REWARDS } from './config.js';
import { Enemy, Bot, Projectile, Base, ENEMY_COLOR } from './Entities.js';
import { Pool } from './World.js';
import { getBotSkin, getBaseSkin } from './SkinCatalog.js';
import { PROJECTILE_GEO, glowMat } from './Models.js';

const _v = new THREE.Vector3();

export class Game {
  constructor({ engine, world, effects, audio, ui, save }) {
    this.engine = engine;
    this.world = world;
    this.effects = effects;
    this.audio = audio;
    this.ui = ui;
    this.save = save;
    this.scene = engine.scene;

    this.state = 'idle';
    this.paused = false;
    this.speed = 1;
    this.time = 0;

    this.enemies = [];
    this.bots = [];
    this.projectiles = [];
    this.meteors = [];

    // Object Pools (pré-aquecidos para evitar engasgos na 1ª horda)
    this.enemyPools = {};
    const prewarm = { runner: 12, tank: 4, swarm: 24, boss: 1 };
    for (const kind of Object.keys(ENEMIES)) {
      this.enemyPools[kind] = new Pool(() => new Enemy(kind), prewarm[kind] || 0);
    }
    this.projPool = new Pool(() => new Projectile(), 40);
    this.meteorPool = new Pool(() => new THREE.Mesh(PROJECTILE_GEO.meteor, glowMat(0xff7a1a)), 1);

    this.base = new Base(this.scene, world.basePosition, world.baseDir);
    this.base.setSkin(getBaseSkin(save.getEquippedSkin('base')));

    this.cooldowns = { meteor: 0, stasis: 0, overdrive: 0 };
    this.stasisTimer = 0;
    this.overdriveTimer = 0;
    this.energy = 0;
    this.gold = 0;
    this.wave = 0;

    this.placingType = null;
    this.selectedBot = null;
    this.targetingMeteor = false;
    this.currentBoss = null;

    engine.addUpdater((dt) => this.update(dt));
    engine.input.onTap = (x, y) => this.handleTap(x, y);
  }

  get isPlaying() { return this.state === 'prep' || this.state === 'wave'; }

  /* =================================================================
     Início / limpeza
     ================================================================= */
  /** Troca o mapa (fora de partida). */
  loadMap(mapId) {
    if (this.world.mapId === mapId) return;
    this.clear();
    this.world.load(mapId);
    this.base.place(this.world.basePosition, this.world.baseDir);
  }

  get mapId() { return this.world.mapId; }

  start(difficultyKey, mapId) {
    if (mapId) this.loadMap(mapId);
    this.clear();
    this.diffKey = DIFFICULTY[difficultyKey] ? difficultyKey : 'normal';
    this.diff = DIFFICULTY[this.diffKey];
    this.gold = this.diff.startGold;
    this.wave = 0;
    this.energy = START_ENERGY;
    this.kills = 0;
    this.bossesKilled = 0;
    this.crystalsEarned = 0;
    this.playTime = 0;
    this.cooldowns = { meteor: 0, stasis: 0, overdrive: 0 };
    this.stasisTimer = 0;
    this.overdriveTimer = 0;
    this.spawnQueue = [];
    this.spawnClock = 0;
    this.paused = false;
    this.speed = this.save.getSetting('gameSpeed') === 2 ? 2 : 1;

    this.botSkin = getBotSkin(this.save.getEquippedSkin('bot'));
    this.base.reset(this.diff, getBaseSkin(this.save.getEquippedSkin('base')));
    this.world.resetPads();

    this.state = 'prep';
    this.prepTimer = WAVES.firstPrepTime;
    this.engine.camCtrl.setOrbit(false);
    this.engine.input.enabled = true;
    this.ui.onGameStart(this);
    this.ui.toast('Toque num slot ⬡ e escolha um bot', 'good');
  }

  /** Remove tudo da cena e devolve aos pools. */
  clear() {
    for (const e of this.enemies) { this.scene.remove(e.group); this.enemyPools[e.kind].release(e); }
    for (const p of this.projectiles) { this.scene.remove(p.mesh); this.projPool.release(p); }
    for (const m of this.meteors) { this.scene.remove(m.mesh); this.meteorPool.release(m.mesh); }
    for (const b of this.bots) this.scene.remove(b.group);
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.meteors.length = 0;
    this.bots.length = 0;
    this.effects.clear();
    this.deselect();
    this.currentBoss = null;
    this.targetingMeteor = false;
  }

  /** Volta ao menu (encerra a partida contando recorde/cristais). */
  quitToMenu() {
    if (this.isPlaying) this._finish(false);
    this.clear();
    this.world.resetPads();
    this.state = 'idle';
    this.paused = false;
    this.base.setSkin(getBaseSkin(this.save.getEquippedSkin('base')));
    this.base.reset(DIFFICULTY.normal, getBaseSkin(this.save.getEquippedSkin('base')));
    this.engine.camCtrl.setOrbit(true);
  }

  /* =================================================================
     Loop principal
     ================================================================= */
  update(rawDt) {
    this.world.update(rawDt);
    const frozen = !this.isPlaying || this.paused;
    const dt = frozen ? 0 : rawDt * this.speed;
    this.time += dt;
    this.effects.update(this.paused ? 0 : rawDt * (this.isPlaying ? this.speed : 1));
    this.base.update(this.paused ? 0 : rawDt * this.speed, this.isPlaying);
    if (this.state === 'over') this._updateMeteors(rawDt);
    if (frozen) return;

    this.playTime += dt;
    for (const k in this.cooldowns) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    this.stasisTimer = Math.max(0, this.stasisTimer - dt);
    this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);

    // ----- Fluxo das hordas -----
    if (this.state === 'prep') {
      this.prepTimer -= dt;
      if (this.prepTimer <= 0) this.startWave(false);
    } else if (this.state === 'wave') {
      this.spawnClock += dt;
      while (this.spawnQueue.length && this.spawnQueue[0].t <= this.spawnClock) this._spawnEnemy(this.spawnQueue.shift());
    }

    // ----- Monstros -----
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.update(dt, this)) {
        e.alive = false;
        this._enemyReachedBase(e);
        if (this.state === 'over') return;
      }
    }

    // ----- Bots -----
    for (const b of this.bots) b.update(dt, this);

    // ----- Projéteis -----
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p.update(dt, this)) {
        this.scene.remove(p.mesh);
        this.projPool.release(p);
        this.projectiles[i] = this.projectiles[this.projectiles.length - 1];
        this.projectiles.pop();
      }
    }

    this._updateMeteors(dt);

    // ----- Limpa monstros mortos -----
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.scene.remove(e.group);
        this.enemyPools[e.kind].release(e);
        this.enemies[i] = this.enemies[this.enemies.length - 1];
        this.enemies.pop();
      }
    }

    if (this.state === 'wave' && !this.spawnQueue.length && this.enemies.length === 0) this._waveCleared();

    this.ui.updateHud(this);
  }

  /* =================================================================
     Hordas
     ================================================================= */
  /** Bônus por iniciar a horda antes do tempo. */
  get earlyBonus() {
    if (this.state !== 'prep') return 0;
    return Math.round(this.prepTimer * (WAVES.earlyBonusPerSec + this.wave * 0.5) * this.diff.goldMult);
  }

  startWave(early) {
    if (this.state !== 'prep') return;
    if (early) {
      const bonus = this.earlyBonus;
      if (bonus > 0) {
        this.gold += bonus;
        this.ui.toast(`Bônus por adiantar: +${bonus} 🪙`, 'good');
        this.audio.play('coin');
      }
    }
    this.wave++;
    this.spawnQueue = this._buildWave(this.wave);
    this.spawnClock = 0;
    this.state = 'wave';
    this.ui.showStartWave(false);
    const isBoss = this.wave % WAVES.bossEvery === 0;
    if (isBoss) {
      this.ui.toast('⚠ UM CHEFE SE APROXIMA ⚠', 'boss');
      this.audio.play('boss');
    } else {
      this.ui.toast(`Horda ${this.wave}`, '');
      this.audio.play('wave');
    }
  }

  /** Monta a lista de monstros da horda n: [{ kind, t (segundos), lateral }] */
  _buildWave(n) {
    const list = [];
    const isBoss = n % WAVES.bossEvery === 0;
    const gap = Math.max(0.38, 1.0 - n * 0.025);
    const runners = Math.round((WAVES.runnerBase + n * WAVES.runnerPerWave) * (isBoss ? 0.6 : 1));
    for (let i = 0; i < runners; i++) list.push({ kind: 'runner', t: i * gap, lateral: (Math.random() - 0.5) * 1.0 });

    const tanks = n >= WAVES.tankFrom ? Math.floor((n - WAVES.tankFrom) / 2) + 1 : 0;
    for (let i = 0; i < tanks; i++) list.push({ kind: 'tank', t: 2.5 + i * 3.2, lateral: (Math.random() - 0.5) * 0.6 });

    const groups = n >= 2 ? 1 + Math.floor(n / 4) : 0;
    const size = Math.round(WAVES.swarmBase + n * WAVES.swarmPerWave);
    const span = Math.max(4, runners * gap);
    for (let g = 0; g < groups; g++) {
      const t0 = ((g + 1) * span) / (groups + 1);
      for (let i = 0; i < size; i++) list.push({ kind: 'swarm', t: t0 + i * 0.12, lateral: (Math.random() - 0.5) * 1.7 });
    }

    if (isBoss) list.push({ kind: 'boss', t: span * 0.4, lateral: 0 });
    list.sort((a, b) => a.t - b.t);
    return list;
  }

  _spawnEnemy(entry) {
    const n = this.wave;
    let hpMult = this.diff.enemyHp * Math.pow(WAVES.hpGrowth, n - 1);
    if (entry.kind === 'boss') hpMult *= 1 + BOSS.growthPerBoss * (n / WAVES.bossEvery - 1);
    const speedMult = this.diff.enemySpeed * (1 + Math.min(0.25, n * 0.01));
    const e = this.enemyPools[entry.kind].get();
    e.spawn(this.world.path, hpMult, speedMult, entry.lateral);
    this.scene.add(e.group);
    this.enemies.push(e);
    if (e.isBoss) {
      this.currentBoss = e;
      this.ui.showBossBar(`${e.def.name} — Horda ${n}`);
      this.engine.camCtrl.shake(0.6);
    }
  }

  _waveCleared() {
    const reward = Math.round((WAVES.clearReward + this.wave * WAVES.clearRewardPerWave) * this.diff.goldMult);
    this.gold += reward;
    this.state = 'prep';
    this.prepTimer = WAVES.prepTime;
    this.audio.play('waveClear');
    this.ui.toast(`Horda ${this.wave} concluída! +${reward} 🪙`, 'good');
    this.ui.showStartWave(true);
  }

  /* =================================================================
     Monstros: morte e chegada na base
     ================================================================= */
  killEnemy(e) {
    const def = e.def;
    const gold = Math.round(def.gold * this.diff.goldMult * (1 + WAVES.goldGrowth * (this.wave - 1)));
    this.gold += gold;
    this.energy = Math.min(ENERGY_MAX, this.energy + def.energy);
    this.kills++;
    _v.set(e.pos.x, e.hitY, e.pos.z);
    this.effects.sparks(_v, ENEMY_COLOR[e.kind], e.kind === 'swarm' ? 3 : 6, 4);
    this.effects.sparks(_v, 0xffd23f, e.kind === 'swarm' ? 1 : 3, 3); // moedinhas
    this.audio.play('kill');

    if (e.isBoss) {
      const c = Math.round(BOSS.crystals * this.diff.crystalMult);
      this.save.addCrystals(c);
      this.crystalsEarned += c;
      this.bossesKilled++;
      this.currentBoss = null;
      this.ui.hideBossBar();
      this.effects.explosion(_v, 6, 0xff5a2a, 24);
      this.effects.ring(e.pos, 8, 0xffd23f, 0.8);
      this.engine.camCtrl.shake(1);
      this.audio.play('explosion');
      this.ui.toast(`Chefe derrotado! +${c} 💎`, 'good');
      this.audio.haptic();
    } else if (e.kind === 'tank') {
      this.effects.explosion(_v, 1.5, 0x9a968c, 6);
    }
  }

  _enemyReachedBase(e) {
    if (e === this.currentBoss) { this.currentBoss = null; this.ui.hideBossBar(); }
    _v.copy(this.base.group.position);
    _v.y = 2;
    this.effects.explosion(_v, 1.6 + e.def.scale, 0xff3b3b, 6);
    this.audio.play('baseHit');
    this.engine.camCtrl.shake(e.isBoss ? 1.2 : 0.35);
    if (this.base.takeDamage(e.def.damage)) this._gameOver();
  }

  /* =================================================================
     Fim de jogo
     ================================================================= */
  /** Calcula recorde, cristais e estatísticas. Retorna o resumo. */
  _finish(showScreen) {
    const wave = this.wave;
    const perFive = Math.floor(wave / 5) * CRYSTAL_REWARDS.perFiveWaves;
    const rec = this.save.submitWave(wave, this.diffKey);
    const recordBonus = rec.isNewRecord ? (wave - rec.previous) * CRYSTAL_REWARDS.perRecordWave : 0;
    const crystals = Math.round((perFive + recordBonus) * this.diff.crystalMult);
    if (crystals > 0) this.save.addCrystals(crystals);
    this.crystalsEarned += crystals;
    this.save.addStats({
      gamesPlayed: 1,
      totalKills: this.kills,
      bossesKilled: this.bossesKilled,
      totalPlayTimeSec: Math.round(this.playTime),
    });
    this.save.saveNow();
    const summary = { wave, isNewRecord: rec.isNewRecord && wave > 0, crystals: this.crystalsEarned, kills: this.kills };
    if (showScreen) this.ui.showGameOver(summary);
    return summary;
  }

  _gameOver() {
    this.state = 'over';
    this.deselect();
    this.targetingMeteor = false;
    this.ui.showTargetHint(false);
    this.ui.hideBossBar();
    _v.copy(this.base.group.position);
    _v.y = 2.5;
    this.effects.explosion(_v, 7, 0xff6a2a, 30);
    this.effects.ring(this.base.group.position, 10, 0xff3b3b, 1);
    this.engine.camCtrl.shake(1.2);
    this.engine.camCtrl.focus(this.base.group.position.x - 4, this.base.group.position.z);
    this.audio.play('gameover');
    this.ui.updateHud(this);
    setTimeout(() => {
      if (this.state === 'over') this._finish(true);
    }, 1400);
  }

  /* =================================================================
     Projéteis
     ================================================================= */
  spawnProjectile(bot, from, target, damage) {
    const p = this.projPool.get();
    p.launch(bot, from, target, damage);
    this.scene.add(p.mesh);
    this.projectiles.push(p);
  }

  /* =================================================================
     Toque no mapa
     ================================================================= */
  handleTap(x, y) {
    this.audio.unlock();
    if (!this.isPlaying || this.paused) return;

    if (this.targetingMeteor) {
      const p = this.engine.groundPoint(x, y, new THREE.Vector3());
      if (p) this._castMeteor(p);
      return;
    }

    const targets = this.world.padMeshes.concat(this.bots.map((b) => b.group));
    const hits = this.engine.raycast(x, y, targets, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.bot && !o.userData.pad) o = o.parent;
      if (!o) continue;
      if (o.userData.bot) { this.selectBot(o.userData.bot); return; }
      const pad = o.userData.pad;
      if (pad.bot) { this.selectBot(pad.bot); return; }
      if (this.placingType) { this.tryBuild(this.placingType, pad); return; }
      this.selectPad(pad);
      return;
    }
    this.deselect();
  }

  /* =================================================================
     Bots
     ================================================================= */
  selectPad(pad) {
    this.hideBotSelection();
    this.world.selectPad(pad);
    this.selectedPad = pad;
    this.world.showRange(pad.position, BOTS.soldier.range, 0x8fd3ff);
    this.ui.toast('Escolha um bot na barra inferior →', '');
    this.audio.play('click');
  }

  /** Chamado pelos botões de compra do HUD. */
  chooseBotType(type) {
    if (!this.isPlaying || this.paused) return;
    this.audio.unlock();
    if (this.selectedPad && !this.selectedPad.bot) {
      this.tryBuild(type, this.selectedPad);
      return;
    }
    if (this.placingType === type) { this.cancelPlacing(); return; }
    this.hideBotSelection();
    this.placingType = type;
    this.world.setPadHighlight(true);
    this.ui.setPlacing(type);
    this.ui.toast(`Toque num slot livre para colocar o ${BOTS[type].name}`, '');
    this.audio.play('click');
  }

  cancelPlacing() {
    this.placingType = null;
    this.world.setPadHighlight(false);
    this.ui.setPlacing(null);
  }

  tryBuild(type, pad) {
    const def = BOTS[type];
    if (pad.bot) return false;
    if (this.bots.length >= this.base.slots) {
      this.ui.toast('Sem slots livres! Evolua a base 🏰', 'bad');
      this.audio.play('error');
      return false;
    }
    if (this.gold < def.cost) {
      this.ui.toast(`Ouro insuficiente (${def.cost} 🪙)`, 'bad');
      this.audio.play('error');
      return false;
    }
    this.gold -= def.cost;
    const bot = new Bot(type, pad, this.botSkin);
    this.scene.add(bot.group);
    pad.bot = bot;
    pad.top.visible = false;
    this.bots.push(bot);
    this.effects.ring(pad.position, 2.2, this.botSkin.emissive, 0.5);
    this.effects.sparks(pad.position, this.botSkin.emissive, 8, 4);
    this.audio.play('build');
    this.audio.haptic();
    this.cancelPlacing();
    this.world.selectPad(null);
    this.selectedPad = null;
    this.world.hideRange();
    this.ui.updateHud(this);
    return true;
  }

  selectBot(bot) {
    this.cancelPlacing();
    this.world.selectPad(null);
    this.selectedPad = null;
    this.selectedBot = bot;
    this.world.showRange(bot.pad.position, bot.range, bot.skin.emissive);
    this.ui.showBotPanel(bot, this);
    this.audio.play('click');
  }

  hideBotSelection() {
    this.selectedBot = null;
    this.ui.hideBotPanel();
    this.world.hideRange();
  }

  deselect() {
    this.cancelPlacing();
    this.hideBotSelection();
    this.world.selectPad(null);
    this.selectedPad = null;
  }

  upgradeSelected() {
    const bot = this.selectedBot;
    if (!bot || !this.isPlaying) return;
    const cost = bot.upgradeCost;
    if (cost == null) { this.ui.toast('Nível máximo!', ''); return; }
    if (this.gold < cost) { this.ui.toast(`Ouro insuficiente (${cost} 🪙)`, 'bad'); this.audio.play('error'); return; }
    this.gold -= cost;
    bot.upgrade();
    this.effects.ring(bot.pad.position, 2.5, bot.skin.emissive, 0.5);
    this.effects.sparks(bot.pad.position, bot.skin.emissive, 10, 5);
    this.audio.play('upgrade');
    this.audio.haptic();
    this.world.showRange(bot.pad.position, bot.range, bot.skin.emissive);
    this.ui.showBotPanel(bot, this);
    this.ui.updateHud(this);
  }

  sellSelected() {
    const bot = this.selectedBot;
    if (!bot || !this.isPlaying) return;
    this.gold += bot.sellValue;
    this.scene.remove(bot.group);
    bot.pad.bot = null;
    bot.pad.top.visible = true;
    this.bots.splice(this.bots.indexOf(bot), 1);
    this.effects.sparks(bot.pad.position, 0xffd23f, 10, 4);
    this.audio.play('sell');
    this.ui.toast(`Bot vendido: +${bot.sellValue} 🪙`, '');
    this.hideBotSelection();
    this.ui.updateHud(this);
  }

  /* =================================================================
     Base
     ================================================================= */
  upgradeBase() {
    if (!this.isPlaying || this.paused) return;
    this.audio.unlock();
    const cost = this.base.upgradeCost;
    if (cost == null) { this.ui.toast('A base já está no nível máximo!', ''); return; }
    if (this.gold < cost) { this.ui.toast(`Ouro insuficiente (${cost} 🪙)`, 'bad'); this.audio.play('error'); return; }
    this.gold -= cost;
    const oldSlots = this.base.slots;
    this.base.upgrade();
    const pos = this.base.group.position;
    this.effects.ring(pos, 7, 0x4fc3ff, 0.7);
    _v.set(pos.x, 3, pos.z);
    this.effects.sparks(_v, 0x8fe0ff, 16, 6);
    this.audio.play('upgrade');
    this.audio.haptic();
    const extra = this.base.slots - oldSlots;
    this.ui.toast(`Base nível ${this.base.level}!${extra > 0 ? ` +${extra} slot` : ''} ❤ recuperada`, 'good');
    this.ui.updateHud(this);
  }

  /* =================================================================
     Poderes
     ================================================================= */
  powerReady(name) {
    return this.cooldowns[name] <= 0 && this.energy >= POWERS[name].energy;
  }

  activatePower(name) {
    if (!this.isPlaying || this.paused) return;
    this.audio.unlock();
    const cfg = POWERS[name];
    if (name === 'meteor' && this.targetingMeteor) {
      this.targetingMeteor = false;
      this.ui.showTargetHint(false);
      return;
    }
    if (this.cooldowns[name] > 0) { this.ui.toast('Recarregando...', ''); this.audio.play('error'); return; }
    if (this.energy < cfg.energy) { this.ui.toast(`Energia insuficiente (${cfg.energy} ⚡)`, 'bad'); this.audio.play('error'); return; }

    if (name === 'meteor') {
      this.deselect();
      this.targetingMeteor = true;
      this.ui.showTargetHint(true);
      this.audio.play('click');
      return;
    }

    this.energy -= cfg.energy;
    this.cooldowns[name] = cfg.cooldown;
    this.audio.haptic();
    if (name === 'stasis') {
      this.stasisTimer = cfg.duration;
      const p = new THREE.Vector3(), d = new THREE.Vector3();
      for (let s = 0; s < this.world.path.length; s += 14) {
        this.world.path.getPointAt(s, p, d);
        this.effects.ring(p, 7, 0x9be7ff, 0.9);
      }
      this.audio.play('stasis');
      this.ui.toast('❄ Campo de Estase!', '');
    } else if (name === 'overdrive') {
      this.overdriveTimer = cfg.duration;
      for (const b of this.bots) this.effects.sparks(b.pad.position, 0xffd23f, 6, 4);
      this.audio.play('overdrive');
      this.ui.toast('⚡ Sobrecarga: bots 2x por 8s!', '');
    }
  }

  cancelTargeting() {
    this.targetingMeteor = false;
    this.ui.showTargetHint(false);
  }

  _castMeteor(point) {
    const cfg = POWERS.meteor;
    this.energy -= cfg.energy;
    this.cooldowns.meteor = cfg.cooldown;
    this.targetingMeteor = false;
    this.ui.showTargetHint(false);
    const mesh = this.meteorPool.get();
    const from = new THREE.Vector3(point.x + 10, 28, point.z + 8);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.meteors.push({ mesh, from, to: point.clone(), t: 0 });
    this.effects.ring(point, cfg.radius, 0xff3b3b, cfg.fallTime);
    this.audio.play('meteor');
    this.audio.haptic();
  }

  _updateMeteors(dt) {
    const cfg = POWERS.meteor;
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t += dt / cfg.fallTime;
      const t = Math.min(1, m.t);
      m.mesh.position.lerpVectors(m.from, m.to, t * t);
      m.mesh.rotation.x += dt * 6;
      m.mesh.rotation.y += dt * 4;
      if (Math.random() < 0.6) this.effects.sparks(m.mesh.position, 0xffa13c, 1, 2);
      if (t >= 1) {
        const dmg = cfg.damage + cfg.damagePerWave * this.wave;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.pos.x - m.to.x, e.pos.z - m.to.z);
          if (d <= cfg.radius + e.def.radius * e.def.scale * 0.5) {
            if (e.takeDamage(dmg * (1 - 0.4 * Math.min(1, d / cfg.radius)), true)) this.killEnemy(e);
          }
        }
        this.effects.explosion(m.to, cfg.radius, 0xff7a1a, 20);
        this.effects.ring(m.to, cfg.radius * 1.6, 0xffc24d, 0.6);
        this.engine.camCtrl.shake(0.9);
        this.audio.play('explosion');
        this.scene.remove(m.mesh);
        this.meteorPool.release(m.mesh);
        this.meteors.splice(i, 1);
      }
    }
  }

  /* =================================================================
     Pausa e velocidade
     ================================================================= */
  toggleSpeed() {
    this.speed = this.speed === 1 ? 2 : 1;
    this.save.setSetting('gameSpeed', this.speed);
    return this.speed;
  }

  pause() {
    if (!this.isPlaying || this.paused) return;
    this.paused = true;
    this.engine.input.enabled = false;
    this.ui.showPause(true);
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.engine.input.enabled = true;
    this.ui.showPause(false);
  }
}
