/* =====================================================================
   HORDA DEFENSE 3D — js/Entities.js
   Entidades do jogo:
   - Enemy:      monstro que percorre a trilha (com pool)
   - Bot:        torre aliada com IA de mira e evolução
   - Projectile: bala teleguiada, tiro perfurante e míssil em arco (com pool)
   - Base:       base principal com níveis, vida, escudo e regeneração
   ===================================================================== */

import * as THREE from 'three';
import { ENEMIES, BOSS, BOTS, BOT_LEVELS, BASE_LEVELS, BASE_UPGRADE_HEAL, POWERS } from './config.js';
import { makeEnemy, makeBot, makeBase, setBotLevelVisual, PROJECTILE_GEO, glowMat } from './Models.js';

const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

/** Diferença angular no intervalo [-PI, PI]. */
export function angleDiff(a, b) {
  return ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

/* Altura do modelo (escala 1) e largura da barra de vida em unidades do mundo */
const MODEL_HEIGHT = { runner: 1.95, tank: 2.8, swarm: 1.0, boss: 4.4 };
const HPBAR_WIDTH = { runner: 1.1, tank: 1.7, swarm: 0.8, boss: 3.4 };
export const ENEMY_COLOR = { runner: 0x6dbb3c, tank: 0x9a968c, swarm: 0xb05be0, boss: 0xff4a2a };

/* =====================================================================
   Enemy
   ===================================================================== */
export class Enemy {
  constructor(kind) {
    this.kind = kind;
    this.def = ENEMIES[kind];
    this.group = makeEnemy(kind);
    this.group.scale.setScalar(this.def.scale);
    this.pos = this.group.position;
    this.dir = new THREE.Vector3(1, 0, 0);
    this.anim = this.group.userData.anim;
    this.hpBar = this.group.userData.hpBar;
    this.hpFill = this.group.userData.hpFill;
    this.hitY = MODEL_HEIGHT[kind] * this.def.scale * 0.5;
    this.hpBar.position.y = MODEL_HEIGHT[kind] + 0.25;
    this.hpBar.scale.setScalar(HPBAR_WIDTH[kind] / this.def.scale);
    this.alive = false;
  }

  get isBoss() { return this.kind === 'boss'; }

  /** (Re)inicia o monstro no começo da trilha. */
  spawn(path, hpMult, speedMult, lateral = 0) {
    this.path = path;
    this.maxHp = this.hp = this.def.hp * hpMult;
    this.baseSpeed = this.def.speed * speedMult * (0.92 + Math.random() * 0.16);
    this.speed = this.baseSpeed;
    this.dist = 0;
    this.lateral = lateral;
    this.alive = true;
    this.reachedBase = false;
    this.animT = Math.random() * 10;
    this.hitFlash = 0;
    this.shield = 0;
    this.shieldTimer = BOSS.shieldEvery * 0.6;
    this.enraged = false;
    this.hpBar.visible = false;
    this.hpFill.scale.x = 1;
    this.group.userData.ice.visible = false;
    if (this.group.userData.shield) this.group.userData.shield.visible = false;
    this._place();
    this.yaw = Math.atan2(this.dir.x, this.dir.z);
    this.group.rotation.y = this.yaw;
    this.group.scale.setScalar(this.def.scale);
  }

  _place() {
    this.path.getPointAt(this.dist, this.pos, this.dir);
    this.pos.x += -this.dir.z * this.lateral;
    this.pos.z += this.dir.x * this.lateral;
    this.pos.y = 0.06;
  }

  /** Aplica dano. Retorna true SOMENTE no golpe que mata. */
  takeDamage(amount, armorPierce = false) {
    if (!this.alive) return false;
    let dmg = amount * (armorPierce ? 1 : 1 - this.def.armor);
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      if (this.shield <= 0 && this.group.userData.shield) this.group.userData.shield.visible = false;
    }
    this.hp -= dmg;
    this.hitFlash = 0.1;
    this.hpBar.visible = true;
    this.hpFill.scale.x = Math.max(0.001, this.hp / this.maxHp);
    if (this.hp <= 0) {
      this.alive = false;
      return true;
    }
    if (this.isBoss && !this.enraged && this.hp / this.maxHp < BOSS.enrageAt) this.enraged = true;
    return false;
  }

  /** Posição prevista daqui a t segundos (para mirar mísseis). */
  predict(t, out) {
    this.path.getPointAt(this.dist + this.speed * t, out, _dir);
    out.x += -_dir.z * this.lateral;
    out.z += _dir.x * this.lateral;
    out.y = 0;
    return out;
  }

  /** Atualiza movimento/animação. Retorna true se chegou na base. */
  update(dt, game) {
    const slowed = game.stasisTimer > 0;
    const slow = slowed ? POWERS.stasis.slow * (this.isBoss ? BOSS.stasisResist : 1) : 0;
    this.speed = this.baseSpeed * (1 - slow) * (this.enraged ? BOSS.enrageSpeed : 1);
    this.group.userData.ice.visible = slowed;

    this.dist += this.speed * dt;
    if (this.dist >= this.path.length) {
      this.reachedBase = true;
      return true;
    }
    this._place();

    // Gira suavemente na direção da trilha
    const targetYaw = Math.atan2(this.dir.x, this.dir.z);
    this.yaw += angleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
    this.group.rotation.y = this.yaw;

    // Animação procedural de caminhada
    this.animT += dt * (this.speed / this.def.scale) * 3.2;
    const s = Math.sin(this.animT);
    const a = this.anim;
    if (a.crawl) {
      a.legL.rotation.y = s * 0.35;
      a.legR.rotation.y = -s * 0.35;
      a.body.position.y = Math.abs(s) * 0.05;
    } else {
      a.legL.rotation.x = s * 0.7;
      a.legR.rotation.x = -s * 0.7;
      if (a.armL) { a.armL.rotation.x = -s * 0.5; a.armR.rotation.x = s * 0.5; }
      a.body.position.y = Math.abs(s) * 0.06;
    }

    // Habilidades do chefe: escudo periódico + fúria
    if (this.isBoss) {
      this.shieldTimer -= dt;
      const sh = this.group.userData.shield;
      if (this.shieldTimer <= 0) {
        this.shieldTimer = BOSS.shieldEvery;
        this.shield = this.maxHp * BOSS.shieldFraction;
        sh.visible = true;
        game.effects.ring(this.pos, 5, 0x7fb8ff, 0.7);
      }
      if (sh.visible) {
        const p = 1 + Math.sin(game.time * 6) * 0.04;
        sh.scale.set(1.6 * p, 2.2 * p, 1.6 * p);
      }
      if (this.enraged) a.body.position.x = Math.sin(game.time * 40) * 0.03;
    }

    // Barra de vida virada para a câmera (billboard)
    if (this.hpBar.visible) {
      _q.setFromAxisAngle(UP, -this.yaw).multiply(game.engine.camera.quaternion);
      this.hpBar.quaternion.copy(_q);
    }

    // "Pulo" ao levar dano
    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      this.group.scale.setScalar(this.def.scale * (1 + Math.max(0, this.hitFlash) * 1.2));
    }
    return false;
  }
}

/* =====================================================================
   Bot
   ===================================================================== */
export class Bot {
  constructor(type, pad, skin) {
    this.type = type;
    this.def = BOTS[type];
    this.pad = pad;
    this.skin = skin;
    this.group = makeBot(type, skin);
    this.group.position.copy(pad.position);
    this.group.userData.bot = this;
    this.turret = this.group.userData.turret;
    this.recoil = this.group.userData.recoil;
    this.muzzle = this.group.userData.muzzle;
    this.level = 1;
    this.invested = this.def.cost;
    this.cooldown = Math.random() * 0.3;
    this.target = null;
    this.retarget = 0;
    this.recoilT = 0;
    this.yaw = Math.random() * TAU;
    this.turret.rotation.y = this.yaw;
    this.spawnT = 0;
    this.group.scale.setScalar(0.01);
  }

  get range() { return this.def.range * (1 + BOT_LEVELS.rangePerLevel * (this.level - 1)); }
  get damage() { return this.def.damage * (1 + BOT_LEVELS.damagePerLevel * (this.level - 1)); }
  get interval() { return this.def.interval / (1 + BOT_LEVELS.ratePerLevel * (this.level - 1)); }
  get dps() { return this.damage / this.interval; }
  get isMaxLevel() { return this.level >= BOT_LEVELS.maxLevel; }
  get upgradeCost() { return this.isMaxLevel ? null : Math.round(this.def.cost * BOT_LEVELS.upgradeCostMult * this.level); }
  get sellValue() { return Math.round(this.invested * BOT_LEVELS.sellRefund); }

  upgrade() {
    const cost = this.upgradeCost;
    if (cost == null) return;
    this.invested += cost;
    this.level++;
    setBotLevelVisual(this.group, this.level);
  }

  /** Escolhe alvo: o mais avançado na trilha (sniper prefere os mais resistentes). */
  findTarget(enemies) {
    const r2 = this.range * this.range;
    const px = this.pad.position.x, pz = this.pad.position.z;
    let best = null, bestScore = -Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      const dx = e.pos.x - px, dz = e.pos.z - pz;
      if (dx * dx + dz * dz > r2) continue;
      const score = this.def.prefersTough ? e.maxHp * 1000 + e.dist : e.dist;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  _inRange(e) {
    const dx = e.pos.x - this.pad.position.x, dz = e.pos.z - this.pad.position.z;
    return dx * dx + dz * dz <= this.range * this.range;
  }

  update(dt, game) {
    // animação de surgimento
    if (this.spawnT < 1) {
      this.spawnT = Math.min(1, this.spawnT + dt * 4);
      const t = this.spawnT;
      this.group.scale.setScalar(t < 1 ? Math.max(0.01, t * (1.2 - 0.2 * t)) : 1);
    }

    const mult = game.overdriveTimer > 0 ? POWERS.overdrive.mult : 1;
    this.retarget -= dt;
    if (!this.target || !this.target.alive || this.retarget <= 0 || !this._inRange(this.target)) {
      this.target = this.findTarget(game.enemies);
      this.retarget = 0.2;
    }

    let aligned = false;
    if (this.target) {
      const dx = this.target.pos.x - this.pad.position.x;
      const dz = this.target.pos.z - this.pad.position.z;
      const desired = Math.atan2(dx, dz);
      const d = angleDiff(this.yaw, desired);
      const step = dt * 9 * mult;
      this.yaw += Math.abs(d) <= step ? d : Math.sign(d) * step;
      this.turret.rotation.y = this.yaw;
      aligned = Math.abs(angleDiff(this.yaw, desired)) < 0.3;
    } else {
      // ocioso: gira devagar "vigiando"
      this.yaw += dt * 0.4;
      this.turret.rotation.y = this.yaw;
    }

    this.cooldown -= dt * mult;
    if (this.cooldown <= 0 && this.target && aligned) {
      this.cooldown = this.interval;
      this.muzzle.getWorldPosition(_v);
      game.spawnProjectile(this, _v, this.target, this.damage * mult);
      this.recoilT = 1;
      game.audio.play(this.type === 'soldier' ? 'shoot' : this.type === 'sniper' ? 'sniper' : 'launch');
      game.effects.flash(_v, this.skin.projectile, this.type === 'soldier' ? 0.45 : 0.9);
      if (this.type !== 'soldier') game.effects.sparks(_v, this.skin.projectile, 3, 3);
    }

    if (this.recoilT > 0) {
      this.recoilT = Math.max(0, this.recoilT - dt * 8);
      this.recoil.position.z = -this.recoilT * (this.type === 'soldier' ? 0.12 : 0.3);
    }
    // brilho de sobrecarga: torreta "treme"
    this.recoil.position.y = mult > 1 ? Math.sin(game.time * 50) * 0.02 : 0;
  }
}

/* =====================================================================
   Projectile — um objeto serve aos 3 tipos (troca a geometria)
   ===================================================================== */
export class Projectile {
  constructor() {
    this.mesh = new THREE.Mesh(PROJECTILE_GEO.bullet, glowMat(0xffffff));
    this.pos = this.mesh.position;
    this.start = new THREE.Vector3();
    this.end = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.hit = new Set();
    this.target = null;
  }

  launch(bot, from, target, damage) {
    const def = bot.def;
    this.type = def.projectile;
    this.damage = damage;
    this.armorPierce = !!def.armorPierce;
    this.bossBonus = def.bossBonus || 1;
    this.color = bot.skin.projectile;
    this.trail = bot.skin.trail;
    this.speed = def.projSpeed;
    this.target = target;
    this.pos.copy(from);
    this.mesh.material = glowMat(this.color);
    this.mesh.geometry = PROJECTILE_GEO[this.type];
    this.mesh.rotation.set(0, 0, 0);
    this.hit.clear();

    if (this.type === 'bullet') {
      this.end.copy(target.pos);
      this.end.y += target.hitY;
    } else if (this.type === 'pierce') {
      const flight = from.distanceTo(target.pos) / this.speed;
      target.predict(flight, this.end);
      this.dir.set(this.end.x - from.x, 0, this.end.z - from.z).normalize();
      this.traveled = 0;
      this.maxDist = bot.range * 1.35;
      this.pierceLeft = def.pierce;
      _v.copy(this.pos).add(this.dir);
      this.mesh.lookAt(_v);
    } else {
      // shell: arco balístico até a posição prevista
      const dist = Math.hypot(target.pos.x - from.x, target.pos.z - from.z);
      this.flight = THREE.MathUtils.clamp(dist / this.speed, 0.55, 1.5);
      target.predict(this.flight, this.end);
      this.start.copy(from);
      this.arc = 2 + dist * 0.28;
      this.t = 0;
      this.splash = def.splash;
    }
  }

  /** Retorna false quando o projétil terminou. */
  update(dt, game) {
    if (this.type === 'bullet') {
      if (this.target && this.target.alive) {
        this.end.copy(this.target.pos);
        this.end.y += this.target.hitY;
      }
      _v.copy(this.end).sub(this.pos);
      const d = _v.length();
      const step = this.speed * dt;
      if (d <= step + 0.15) {
        if (this.target && this.target.alive) {
          const dmg = this.damage * (this.target.isBoss ? this.bossBonus : 1);
          if (this.target.takeDamage(dmg, this.armorPierce)) game.killEnemy(this.target);
          game.effects.sparks(this.end, this.color, 2, 3);
        }
        return false;
      }
      this.pos.addScaledVector(_v, step / d);
      return true;
    }

    if (this.type === 'pierce') {
      this.prev.copy(this.pos);
      const step = this.speed * dt;
      this.pos.addScaledVector(this.dir, step);
      this.traveled += step;
      const ax = this.prev.x, az = this.prev.z, bx = this.pos.x - ax, bz = this.pos.z - az;
      const len2 = bx * bx + bz * bz || 1;
      for (const e of game.enemies) {
        if (!e.alive || this.hit.has(e)) continue;
        const t = Math.max(0, Math.min(1, ((e.pos.x - ax) * bx + (e.pos.z - az) * bz) / len2));
        const dx = e.pos.x - (ax + bx * t), dz = e.pos.z - (az + bz * t);
        const r = e.def.radius * e.def.scale + 0.35;
        if (dx * dx + dz * dz <= r * r) {
          this.hit.add(e);
          _v.set(e.pos.x, e.hitY, e.pos.z);
          game.effects.sparks(_v, this.color, 4, 4);
          if (e.takeDamage(this.damage * (e.isBoss ? this.bossBonus : 1), true)) game.killEnemy(e);
          if (--this.pierceLeft <= 0) return false;
        }
      }
      return this.traveled < this.maxDist;
    }

    // shell
    this.t += dt / this.flight;
    const t = Math.min(1, this.t);
    this.pos.lerpVectors(this.start, this.end, t);
    this.pos.y = THREE.MathUtils.lerp(this.start.y, 0.2, t) + this.arc * 4 * t * (1 - t);
    this.mesh.rotation.x += dt * 10;
    this.mesh.rotation.z += dt * 6;
    if (t >= 1) {
      const r = this.splash;
      for (const e of game.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - this.end.x, e.pos.z - this.end.z);
        if (d <= r + e.def.radius * e.def.scale * 0.5) {
          const falloff = 1 - 0.5 * Math.min(1, d / r);
          if (e.takeDamage(this.damage * falloff * (e.isBoss ? this.bossBonus : 1), false)) game.killEnemy(e);
        }
      }
      game.effects.explosion(this.end, r, this.trail, 8);
      game.audio.play('explosion');
      return false;
    }
    return true;
  }
}

/* =====================================================================
   Base
   ===================================================================== */
export class Base {
  constructor(scene, position, dir) {
    this.scene = scene;
    this.position = new THREE.Vector3();
    this.dir = new THREE.Vector3(1, 0, 0);
    this.place(position, dir);
    this.group = null;
    this.level = 1;
    this.hpMult = 1;
    this.maxHp = this.hp = BASE_LEVELS[0].hp;
    this.hitT = 0;
    this.popT = 0;
    this.time = 0;
    this.skinId = null;
  }

  get stats() { return BASE_LEVELS[this.level - 1]; }
  get regen() { return this.stats.regen; }
  get shield() { return this.stats.shield; }
  get slots() { return this.stats.slots; }
  get upgradeCost() { return this.stats.cost; }
  get isMaxLevel() { return this.level >= BASE_LEVELS.length; }

  /** Posiciona a base no fim da trilha, com o portão virado para os monstros. */
  place(pathEnd, dir) {
    if (dir) this.dir.copy(dir);
    this.position.copy(pathEnd).addScaledVector(this.dir, 1.2);
    if (this.group) {
      this.group.position.copy(this.position);
      this.group.rotation.y = Math.atan2(-this.dir.z, this.dir.x);
    }
  }

  setSkin(skin) {
    if (this.skinId === skin.id && this.group) return;
    if (this.group) this.scene.remove(this.group);
    this.group = makeBase(skin);
    this.group.position.copy(this.position);
    this.group.rotation.y = Math.atan2(-this.dir.z, this.dir.x);
    this.scene.add(this.group);
    this.skinId = skin.id;
  }

  reset(difficulty, skin) {
    this.setSkin(skin);
    this.level = 1;
    this.hpMult = difficulty.baseHpMult;
    this.maxHp = Math.round(this.stats.hp * this.hpMult);
    this.hp = this.maxHp;
    this.hitT = 0;
    this.group.scale.setScalar(1);
  }

  upgrade() {
    if (this.isMaxLevel) return;
    this.level++;
    const oldMax = this.maxHp;
    this.maxHp = Math.round(this.stats.hp * this.hpMult);
    this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - oldMax) + this.maxHp * BASE_UPGRADE_HEAL);
    this.popT = 1;
  }

  /** Aplica dano reduzido pelo escudo. Retorna true se a base caiu. */
  takeDamage(amount) {
    this.hp -= amount * (1 - this.shield);
    this.hitT = 1;
    if (this.hp <= 0) { this.hp = 0; return true; }
    return false;
  }

  update(dt, playing) {
    this.time += dt;
    if (playing && this.hp > 0) this.hp = Math.min(this.maxHp, this.hp + this.regen * dt);
    if (!this.group) return;
    const { core, coreBaseY } = this.group.userData;
    core.rotation.y += dt * 1.5;
    core.position.y = coreBaseY + Math.sin(this.time * 2) * 0.15;
    const levelScale = 1 + (this.level - 1) * 0.035;
    let pop = 0;
    if (this.popT > 0) { this.popT = Math.max(0, this.popT - dt * 2.5); pop = Math.sin(this.popT * Math.PI) * 0.12; }
    this.group.scale.setScalar(levelScale + pop);
    if (this.hitT > 0) {
      this.hitT = Math.max(0, this.hitT - dt * 4);
      this.group.position.x = this.position.x + Math.sin(this.time * 70) * this.hitT * 0.15;
    }
  }
}
