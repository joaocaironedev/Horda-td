/* =====================================================================
   HORDA DEFENSE 3D — js/Models.js
   Fábrica de modelos 3D 100% procedurais (sem arquivos .glb).

   Técnica de desempenho: cada modelo é montado com várias geometrias
   simples (caixas, esferas, cones...) que são MESCLADAS numa única
   BufferGeometry com cores por vértice. Assim um monstro inteiro custa
   1 a 3 draw calls em vez de 10-15 — essencial para 60 FPS no iPhone.

   Todas as geometrias ficam em cache e são compartilhadas entre
   instâncias (o Object Pooling reutiliza os grupos inteiros).
   ===================================================================== */

import * as THREE from 'three';

/* ---------- Temporários reutilizáveis (evitam lixo para o GC) ---------- */
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/* ---------- Geometrias base (tamanho unitário) ---------- */
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.IcosahedronGeometry(1, 1),
  sphereLo: new THREE.IcosahedronGeometry(1, 0),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  cylTaper: new THREE.CylinderGeometry(0.7, 1, 1, 8),
  cone: new THREE.ConeGeometry(1, 1, 6),
  cone4: new THREE.ConeGeometry(1, 1, 4),
  dodeca: new THREE.DodecahedronGeometry(1, 0),
  octa: new THREE.OctahedronGeometry(1, 0),
  torus: new THREE.TorusGeometry(1, 0.22, 6, 14),
};

/**
 * Descreve uma peça do modelo.
 * @param geo   geometria base (G.box, G.sphere...)
 * @param c     cor hex
 * @param p     posição [x,y,z]
 * @param s     escala (número ou [x,y,z])
 * @param r     rotação em radianos [x,y,z]
 */
const P = (geo, c, p = [0, 0, 0], s = 1, r = [0, 0, 0]) => ({ geo, c, p, s, r });

/** Mescla várias peças numa única BufferGeometry com cores por vértice. */
export function mergeParts(parts) {
  const list = [];
  let count = 0;
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    const s = Array.isArray(part.s) ? part.s : [part.s, part.s, part.s];
    _e.set(part.r[0], part.r[1], part.r[2]);
    _q.setFromEuler(_e);
    _m.compose(_p.set(part.p[0], part.p[1], part.p[2]), _q, _s.set(s[0], s[1], s[2]));
    g.applyMatrix4(_m);
    list.push({ g, c: part.c });
    count += g.attributes.position.count;
  }

  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  let o = 0;
  for (const { g, c } of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    _c.set(c);
    for (let i = 0; i < n; i++) {
      const k = (o + i) * 3;
      col[k] = _c.r; col[k + 1] = _c.g; col[k + 2] = _c.b;
    }
    o += n;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/* ---------- Materiais compartilhados ---------- */
export const MAT = {
  /** Material principal: cores por vértice, sombreamento facetado (low-poly). */
  vc: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  hpBg: new THREE.MeshBasicMaterial({ color: 0x220000, depthWrite: false }),
  hpFg: new THREE.MeshBasicMaterial({ color: 0x3ee05a, depthWrite: false }),
  hpFgBoss: new THREE.MeshBasicMaterial({ color: 0xff3b3b, depthWrite: false }),
  ice: new THREE.MeshBasicMaterial({ color: 0x9be7ff, transparent: true, opacity: 0.55, depthWrite: false }),
  shield: new THREE.MeshBasicMaterial({ color: 0x7fb8ff, transparent: true, opacity: 0.28, depthWrite: false }),
};

const glowCache = new Map();
/** Material "brilhante" (sem iluminação), cacheado por cor. */
export function glowMat(color) {
  if (!glowCache.has(color)) glowCache.set(color, new THREE.MeshBasicMaterial({ color }));
  return glowCache.get(color);
}

const geoCache = new Map();
function cached(key, build) {
  if (!geoCache.has(key)) geoCache.set(key, build());
  return geoCache.get(key);
}

function mesh(geo, mat = MAT.vc, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = false;
  return m;
}

/** Cria um "pivô" para membros animados: o mesh fica pendurado abaixo do ponto de articulação. */
function limb(geo, pivotPos, shadow = false) {
  const pivot = new THREE.Group();
  pivot.position.set(pivotPos[0], pivotPos[1], pivotPos[2]);
  pivot.add(mesh(geo, MAT.vc, shadow));
  return pivot;
}

/* =====================================================================
   MONSTROS — todos olham para +Z, pés em y=0. A escala final vem do config.
   Retornam Group com userData.anim = { legL, legR, armL, armR, body }
   ===================================================================== */

function buildRunner() {
  const skin = 0x6dbb3c, dark = 0x3f7a22, cloth = 0x7a4b2a, eye = 0xffe14d;
  const body = cached('runner_body', () => mergeParts([
    P(G.sphereLo, skin, [0, 0.95, 0], [0.42, 0.5, 0.36]),
    P(G.box, cloth, [0, 0.72, 0], [0.62, 0.18, 0.5]),
    P(G.sphere, skin, [0, 1.55, 0.05], 0.36),
    P(G.cone, skin, [0.42, 1.62, 0], [0.11, 0.48, 0.11], [0, 0, -1.25]),
    P(G.cone, skin, [-0.42, 1.62, 0], [0.11, 0.48, 0.11], [0, 0, 1.25]),
    P(G.sphereLo, eye, [0.14, 1.6, 0.31], 0.075),
    P(G.sphereLo, eye, [-0.14, 1.6, 0.31], 0.075),
    P(G.cone4, 0xffffff, [0.08, 1.38, 0.32], [0.04, 0.1, 0.04], [Math.PI, 0, 0]),
    P(G.cone4, 0xffffff, [-0.08, 1.38, 0.32], [0.04, 0.1, 0.04], [Math.PI, 0, 0]),
    P(G.box, dark, [0.45, 1.0, 0.1], [0.12, 0.45, 0.12], [0.5, 0, 0.3]),
    P(G.box, dark, [-0.45, 1.0, 0.1], [0.12, 0.45, 0.12], [0.5, 0, -0.3]),
    P(G.box, 0xb8c0c8, [0.5, 0.82, 0.38], [0.06, 0.06, 0.42]), // adaga
  ]));
  const leg = cached('runner_leg', () => mergeParts([
    P(G.box, dark, [0, -0.25, 0], [0.17, 0.5, 0.17]),
    P(G.box, cloth, [0, -0.5, 0.06], [0.2, 0.08, 0.3]),
  ]));
  const g = new THREE.Group();
  const b = mesh(body);
  const legL = limb(leg, [0.16, 0.55, 0]);
  const legR = limb(leg, [-0.16, 0.55, 0]);
  g.add(b, legL, legR);
  g.userData.anim = { body: b, legL, legR };
  return g;
}

function buildTank() {
  const rock = 0x82807a, rock2 = 0x5f5d58, moss = 0x4e8a3a, eye = 0xff8a1f;
  const body = cached('tank_body', () => mergeParts([
    P(G.dodeca, rock, [0, 1.45, 0], [0.85, 0.9, 0.72]),
    P(G.dodeca, rock2, [0, 0.85, 0], [0.6, 0.4, 0.5]),
    P(G.dodeca, rock, [0, 2.35, 0.18], 0.38),
    P(G.box, eye, [0.13, 2.4, 0.5], [0.12, 0.07, 0.05]),
    P(G.box, eye, [-0.13, 2.4, 0.5], [0.12, 0.07, 0.05]),
    P(G.dodeca, moss, [0.35, 2.05, -0.3], 0.28),
    P(G.dodeca, moss, [-0.45, 1.6, 0.35], 0.2),
    P(G.dodeca, rock2, [0.55, 2.0, 0], 0.35),
    P(G.dodeca, rock2, [-0.55, 2.0, 0], 0.35),
  ]));
  const arm = cached('tank_arm', () => mergeParts([
    P(G.dodeca, rock2, [0, -0.35, 0], [0.28, 0.42, 0.28]),
    P(G.dodeca, rock, [0, -0.95, 0.05], 0.36),
  ]));
  const leg = cached('tank_leg', () => mergeParts([
    P(G.cyl6, rock2, [0, -0.35, 0], [0.26, 0.7, 0.26]),
  ]));
  const g = new THREE.Group();
  const b = mesh(body);
  const armL = limb(arm, [0.85, 2.0, 0], true);
  const armR = limb(arm, [-0.85, 2.0, 0], true);
  const legL = limb(leg, [0.32, 0.7, 0]);
  const legR = limb(leg, [-0.32, 0.7, 0]);
  g.add(b, armL, armR, legL, legR);
  g.userData.anim = { body: b, armL, armR, legL, legR };
  return g;
}

function buildSwarm() {
  const shell = 0x8a3fb5, dark = 0x4a1f63, eye = 0xff2a2a;
  const body = cached('swarm_body', () => mergeParts([
    P(G.sphere, shell, [0, 0.5, -0.05], [0.5, 0.36, 0.6]),
    P(G.sphere, dark, [0, 0.47, 0.5], 0.27),
    P(G.sphereLo, eye, [0.1, 0.56, 0.72], 0.06),
    P(G.sphereLo, eye, [-0.1, 0.56, 0.72], 0.06),
    P(G.sphereLo, eye, [0.18, 0.5, 0.66], 0.045),
    P(G.sphereLo, eye, [-0.18, 0.5, 0.66], 0.045),
    P(G.cone, 0xd28bff, [0, 0.85, -0.1], [0.12, 0.3, 0.12]),
  ]));
  const legs = cached('swarm_legs', () => mergeParts([
    P(G.box, dark, [0.45, 0.2, 0.3], [0.5, 0.06, 0.06], [0, -0.4, -0.6]),
    P(G.box, dark, [0.48, 0.2, 0], [0.55, 0.06, 0.06], [0, 0, -0.6]),
    P(G.box, dark, [0.45, 0.2, -0.3], [0.5, 0.06, 0.06], [0, 0.4, -0.6]),
  ]));
  const legsMirror = cached('swarm_legs_m', () => mergeParts([
    P(G.box, dark, [-0.45, 0.2, 0.3], [0.5, 0.06, 0.06], [0, 0.4, 0.6]),
    P(G.box, dark, [-0.48, 0.2, 0], [0.55, 0.06, 0.06], [0, 0, 0.6]),
    P(G.box, dark, [-0.45, 0.2, -0.3], [0.5, 0.06, 0.06], [0, -0.4, 0.6]),
  ]));
  const g = new THREE.Group();
  const b = mesh(body);
  const legL = mesh(legs, MAT.vc, false);
  const legR = mesh(legsMirror, MAT.vc, false);
  g.add(b, legL, legR);
  g.userData.anim = { body: b, legL, legR, crawl: true };
  return g;
}

function buildBoss() {
  const red = 0x8e1f1f, red2 = 0x5a1010, belly = 0xc0503a, bone = 0xe8dcc0, dark = 0x2a0a0a;
  const body = cached('boss_body', () => mergeParts([
    P(G.dodeca, red, [0, 2.05, 0], [1.0, 1.1, 0.8]),
    P(G.dodeca, belly, [0, 1.85, 0.42], [0.62, 0.7, 0.4]),
    P(G.box, dark, [0, 1.1, 0], [1.3, 0.35, 0.9]),
    P(G.sphere, red, [0, 3.35, 0.15], 0.58),
    P(G.box, dark, [0, 3.1, 0.62], [0.5, 0.12, 0.1]), // boca
    P(G.cone, bone, [0.52, 3.95, 0], [0.16, 0.8, 0.16], [0.2, 0, -0.55]),
    P(G.cone, bone, [-0.52, 3.95, 0], [0.16, 0.8, 0.16], [0.2, 0, 0.55]),
    P(G.cone, bone, [0.95, 3.0, -0.1], [0.14, 0.5, 0.14], [0, 0, -0.9]),
    P(G.cone, bone, [-0.95, 3.0, -0.1], [0.14, 0.5, 0.14], [0, 0, 0.9]),
    P(G.cone, bone, [0, 2.7, -0.75], [0.14, 0.55, 0.14], [-1.1, 0, 0]),
    P(G.cone, bone, [0, 2.1, -0.85], [0.12, 0.45, 0.12], [-1.2, 0, 0]),
    P(G.box, red2, [0.95, 2.75, 0], [0.55, 0.35, 0.55]),
    P(G.box, red2, [-0.95, 2.75, 0], [0.55, 0.35, 0.55]),
  ]));
  const eyes = cached('boss_eyes', () => mergeParts([
    P(G.sphereLo, 0xffe14d, [0.2, 3.45, 0.66], 0.1),
    P(G.sphereLo, 0xffe14d, [-0.2, 3.45, 0.66], 0.1),
  ]));
  const arm = cached('boss_arm', () => mergeParts([
    P(G.dodeca, red2, [0, -0.5, 0], [0.3, 0.6, 0.3]),
    P(G.dodeca, red, [0, -1.2, 0.1], 0.35),
    P(G.cone, bone, [0.12, -1.55, 0.3], [0.06, 0.3, 0.06], [2.4, 0, 0]),
    P(G.cone, bone, [-0.12, -1.55, 0.3], [0.06, 0.3, 0.06], [2.4, 0, 0]),
  ]));
  const leg = cached('boss_leg', () => mergeParts([
    P(G.cyl6, red2, [0, -0.5, 0], [0.32, 1.0, 0.32]),
    P(G.box, dark, [0, -1.0, 0.15], [0.5, 0.15, 0.7]),
  ]));
  const g = new THREE.Group();
  const b = mesh(body);
  const glow = mesh(eyes, glowMat(0xffe14d), false);
  const armL = limb(arm, [1.15, 2.6, 0], true);
  const armR = limb(arm, [-1.15, 2.6, 0], true);
  const legL = limb(leg, [0.45, 1.05, 0], true);
  const legR = limb(leg, [-0.45, 1.05, 0], true);
  g.add(b, glow, armL, armR, legL, legR);
  g.userData.anim = { body: b, armL, armR, legL, legR };
  return g;
}

const ENEMY_BUILDERS = { runner: buildRunner, tank: buildTank, swarm: buildSwarm, boss: buildBoss };

/** Cria o grupo visual de um monstro do tipo indicado. */
export function makeEnemy(kind) {
  const g = ENEMY_BUILDERS[kind]();

  // Barra de vida (billboard) — fica invisível até o monstro tomar dano
  const hp = new THREE.Group();
  const bg = new THREE.Mesh(cached('hp_plane', () => new THREE.PlaneGeometry(1, 0.13)), MAT.hpBg);
  const fgGeo = cached('hp_plane_fg', () => {
    const p = new THREE.PlaneGeometry(1, 0.1);
    p.translate(0.5, 0, 0.001); // âncora à esquerda para escalar só para a direita
    return p;
  });
  const fg = new THREE.Mesh(fgGeo, kind === 'boss' ? MAT.hpFgBoss : MAT.hpFg);
  fg.position.x = -0.5;
  bg.renderOrder = 10; fg.renderOrder = 11;
  hp.add(bg, fg);
  hp.visible = false;
  g.add(hp);
  g.userData.hpBar = hp;
  g.userData.hpFill = fg;

  // Anel de gelo (visível quando o monstro está lento pela Estase)
  const ice = new THREE.Mesh(cached('ice_ring', () => {
    const r = new THREE.RingGeometry(0.6, 0.95, 16);
    r.rotateX(-Math.PI / 2);
    return r;
  }), MAT.ice);
  ice.position.y = 0.05;
  ice.visible = false;
  g.add(ice);
  g.userData.ice = ice;

  // Bolha de escudo do chefe
  if (kind === 'boss') {
    const shield = new THREE.Mesh(G.sphere, MAT.shield);
    shield.scale.set(1.6, 2.2, 1.6);
    shield.position.y = 2.2;
    shield.visible = false;
    g.add(shield);
    g.userData.shield = shield;
  }
  return g;
}

/* =====================================================================
   BOTS — base fixa + torreta giratória (olha para +Z) + ponto de disparo
   Retornam Group com userData = { turret, muzzle, pips, recoil, type }
   ===================================================================== */

function botBaseGeo(skin) {
  return cached(`botbase_${skin.id}`, () => mergeParts([
    P(G.cyl6, skin.secondary, [0, 0.15, 0], [0.9, 0.3, 0.9]),
    P(G.cylTaper, skin.primary, [0, 0.48, 0], [0.62, 0.4, 0.62]),
    P(G.box, skin.secondary, [0, 0.36, 0.72], [0.5, 0.12, 0.2]),
  ]));
}

const TURRETS = {
  soldier: (s) => ({
    body: [
      P(G.box, s.primary, [0, 0.32, 0], [0.82, 0.55, 0.72]),
      P(G.box, s.secondary, [0, 0.64, -0.05], [0.6, 0.12, 0.55]),
      P(G.cyl, s.secondary, [0.22, 0.3, 0.62], [0.08, 0.7, 0.08], [Math.PI / 2, 0, 0]),
      P(G.cyl, s.secondary, [-0.22, 0.3, 0.62], [0.08, 0.7, 0.08], [Math.PI / 2, 0, 0]),
      P(G.box, s.secondary, [0.48, 0.32, 0], [0.14, 0.4, 0.5]),
      P(G.box, s.secondary, [-0.48, 0.32, 0], [0.14, 0.4, 0.5]),
    ],
    glow: [P(G.box, s.emissive, [0, 0.45, 0.37], [0.55, 0.1, 0.03])],
    muzzle: [0, 0.3, 1.0],
  }),
  sniper: (s) => ({
    body: [
      P(G.box, s.primary, [0, 0.35, -0.1], [0.5, 0.55, 0.95]),
      P(G.cyl, s.secondary, [0, 0.36, 1.05], [0.065, 1.5, 0.065], [Math.PI / 2, 0, 0]),
      P(G.cyl, s.secondary, [0, 0.36, 1.78], [0.1, 0.18, 0.1], [Math.PI / 2, 0, 0]),
      P(G.cyl, s.secondary, [0, 0.74, 0.05], [0.09, 0.55, 0.09], [Math.PI / 2, 0, 0]),
      P(G.box, s.secondary, [0, 0.12, -0.55], [0.4, 0.2, 0.3]),
    ],
    glow: [P(G.cyl, s.emissive, [0, 0.74, 0.34], [0.07, 0.04, 0.07], [Math.PI / 2, 0, 0])],
    muzzle: [0, 0.36, 1.9],
  }),
  artillery: (s) => ({
    body: [
      P(G.cyl, s.primary, [0, 0.3, 0], [0.62, 0.5, 0.62]),
      P(G.box, s.secondary, [0.55, 0.45, -0.1], [0.25, 0.5, 0.6]),
      P(G.box, s.secondary, [-0.55, 0.45, -0.1], [0.25, 0.5, 0.6]),
      P(G.cyl, s.secondary, [0, 0.88, 0.41], [0.22, 0.9, 0.22], [0.75, 0, 0]),
      P(G.cyl, s.primary, [0, 1.2, 0.71], [0.26, 0.14, 0.26], [0.75, 0, 0]),
    ],
    glow: [P(G.torus, s.emissive, [0, 0.58, 0], [0.5, 0.5, 0.5], [Math.PI / 2, 0, 0])],
    muzzle: [0, 1.26, 0.78],
  }),
};

/** Geometria dos "pips" de nível: até 5 por fileira, 2 fileiras (nível 1 a 10). */
function pipsGeo(level, color) {
  return cached(`pips_${level}_${color}`, () => {
    const parts = [];
    const w = 0.12, gap = 0.05;
    for (let row = 0; row < 2; row++) {
      const n = Math.max(0, Math.min(5, level - row * 5));
      if (!n) continue;
      const total = n * w + (n - 1) * gap;
      for (let i = 0; i < n; i++) {
        parts.push(P(G.box, row ? 0xffffff : color, [-total / 2 + w / 2 + i * (w + gap), 0.3 + row * 0.13, 0.86], [w, 0.08, 0.04]));
      }
    }
    return mergeParts(parts);
  });
}

/** Cria um bot do tipo indicado com a skin indicada. */
export function makeBot(type, skin) {
  const def = TURRETS[type](skin);
  const g = new THREE.Group();
  g.add(mesh(botBaseGeo(skin)));

  const turret = new THREE.Group();
  turret.position.y = 0.68;
  const recoil = new THREE.Group(); // recebe o "coice" do disparo
  recoil.add(mesh(cached(`turret_${type}_${skin.id}`, () => mergeParts(def.body))));
  recoil.add(mesh(cached(`turretglow_${type}_${skin.id}`, () => mergeParts(def.glow)), glowMat(skin.emissive), false));
  turret.add(recoil);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(def.muzzle[0], def.muzzle[1], def.muzzle[2]);
  recoil.add(muzzle);
  g.add(turret);

  const pips = new THREE.Mesh(pipsGeo(1, skin.emissive), glowMat(skin.emissive));
  g.add(pips);

  g.userData = { turret, recoil, muzzle, pips, type, skin };
  return g;
}

/** Atualiza os pips de nível de um bot. */
export function setBotLevelVisual(botGroup, level) {
  const { pips, skin, turret } = botGroup.userData;
  pips.geometry = pipsGeo(level, skin.emissive);
  const s = 1 + (level - 1) * 0.035;
  turret.scale.setScalar(s);
}

/* =====================================================================
   BASE PRINCIPAL — 4 estilos. Retorna Group com userData.core (gira/pulsa)
   ===================================================================== */

function baseParts(skin) {
  const { primary: a, secondary: b, roof: r } = skin;
  switch (skin.style) {
    case 'castle': {
      const parts = [
        P(G.box, b, [0, 0.15, 0], [4.6, 0.3, 4.6]),
        P(G.box, a, [0, 0.9, 2.0], [4.0, 1.5, 0.45]),
        P(G.box, a, [0, 0.9, -2.0], [4.0, 1.5, 0.45]),
        P(G.box, a, [2.0, 0.9, 0], [0.45, 1.5, 4.0]),
        P(G.box, a, [-2.0, 0.9, 0], [0.45, 1.5, 4.0]),
        P(G.box, b, [-2.0, 0.65, 0], [0.5, 1.0, 1.1]), // portão
        P(G.box, a, [0, 1.9, 0], [1.8, 3.2, 1.8]),
        P(G.box, b, [0, 3.6, 0], [2.1, 0.3, 2.1]),
      ];
      for (const [x, z] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
        parts.push(P(G.cyl, a, [x, 1.3, z], [0.6, 2.6, 0.6]));
        parts.push(P(G.cone, r, [x, 3.15, z], [0.75, 1.1, 0.75]));
      }
      for (let i = -1; i <= 1; i++) {
        parts.push(P(G.box, a, [i * 1.2, 1.82, 2.0], [0.4, 0.35, 0.5]));
        parts.push(P(G.box, a, [i * 1.2, 1.82, -2.0], [0.4, 0.35, 0.5]));
      }
      parts.push(P(G.cyl, 0x5a4630, [0, 4.4, 0], [0.05, 1.6, 0.05]));
      parts.push(P(G.box, r, [0.35, 4.85, 0], [0.7, 0.45, 0.04]));
      return { parts, core: [0, 4.0, 0], coreGeo: 'octa', coreScale: 0.35 };
    }
    case 'bunker': {
      const parts = [
        P(G.cyl, b, [0, 0.25, 0], [2.6, 0.5, 2.6]),
        P(G.sphere, a, [0, 0.4, 0], [2.2, 1.7, 2.2]),
        P(G.box, b, [-2.1, 0.7, 0], [0.8, 0.9, 1.2]),
        P(G.cyl, r, [0, 2.1, 0], [0.7, 0.3, 0.7]),
        P(G.cyl, b, [1.2, 2.3, 0.6], [0.05, 1.8, 0.05]),
        P(G.cyl, b, [-0.9, 2.1, -1.0], [0.05, 1.4, 0.05]),
        P(G.box, b, [0, 1.2, 2.05], [1.6, 0.3, 0.2]),
        P(G.box, b, [0, 1.2, -2.05], [1.6, 0.3, 0.2]),
      ];
      return { parts, core: [0, 3.0, 0], coreGeo: 'torus', coreScale: 0.6 };
    }
    case 'crystal': {
      const parts = [
        P(G.dodeca, b, [0, 0.2, 0], [2.6, 0.6, 2.6]),
        P(G.octa, a, [0, 2.4, 0], [0.8, 2.4, 0.8]),
        P(G.octa, a, [1.3, 1.3, 0.7], [0.45, 1.4, 0.45], [0.2, 0, -0.35]),
        P(G.octa, a, [-1.2, 1.2, -0.8], [0.45, 1.3, 0.45], [-0.2, 0, 0.35]),
        P(G.octa, r, [0.6, 1.0, -1.4], [0.35, 1.0, 0.35], [-0.35, 0, -0.2]),
        P(G.octa, r, [-0.9, 1.0, 1.3], [0.35, 1.0, 0.35], [0.35, 0, 0.2]),
      ];
      return { parts, core: [0, 5.4, 0], coreGeo: 'octa', coreScale: 0.4 };
    }
    case 'tower':
    default: {
      const parts = [
        P(G.box, b, [0, 0.4, 0], [3.4, 0.8, 3.4]),
        P(G.box, a, [0, 1.05, 0], [2.8, 0.5, 2.8]),
        P(G.cyl, a, [0, 2.6, 0], [1.0, 3.0, 1.0]),
        P(G.cyl, b, [0, 4.15, 0], [1.25, 0.25, 1.25]),
        P(G.cone, r, [0, 4.95, 0], [1.3, 1.4, 1.3]),
        P(G.box, 0x1a2133, [0, 2.6, 0.98], [0.35, 0.6, 0.1]),
        P(G.box, 0x1a2133, [0.98, 3.2, 0], [0.1, 0.5, 0.3]),
        P(G.box, 0x1a2133, [-0.98, 3.2, 0], [0.1, 0.5, 0.3]),
        P(G.box, b, [-1.75, 0.55, 0], [0.4, 1.1, 1.2]),
      ];
      for (const [x, z] of [[1.55, 1.55], [1.55, -1.55], [-1.55, 1.55], [-1.55, -1.55]]) {
        parts.push(P(G.box, a, [x, 1.5, z], [0.4, 0.5, 0.4]));
      }
      return { parts, core: [0, 6.3, 0], coreGeo: 'octa', coreScale: 0.42 };
    }
  }
}

/** Cria a base principal com a skin indicada. */
export function makeBase(skin) {
  const def = baseParts(skin);
  const g = new THREE.Group();
  const body = mesh(cached(`base_${skin.id}`, () => mergeParts(def.parts)));
  body.receiveShadow = true;
  g.add(body);

  const coreGeo = def.coreGeo === 'torus' ? G.torus : G.octa;
  const core = new THREE.Mesh(coreGeo, glowMat(skin.emissive));
  core.scale.setScalar(def.coreScale);
  core.position.set(def.core[0], def.core[1], def.core[2]);
  if (def.coreGeo === 'torus') core.rotation.x = Math.PI / 2;
  g.add(core);

  // Luz pontual da skin (só ilumina arredores — barata, sem sombra)
  const light = new THREE.PointLight(skin.emissive, 6, 9, 2);
  light.position.copy(core.position);
  g.add(light);

  g.userData = { core, body, coreBaseY: def.core[1], skin };
  return g;
}

/* =====================================================================
   CENÁRIO E PROJÉTEIS
   ===================================================================== */

export function treeGeo() {
  return cached('tree', () => mergeParts([
    P(G.cyl6, 0x6b4a2b, [0, 0.5, 0], [0.18, 1.0, 0.18]),
    P(G.cone, 0x2f7d3b, [0, 1.5, 0], [0.9, 1.4, 0.9]),
    P(G.cone, 0x3a9447, [0, 2.3, 0], [0.65, 1.1, 0.65]),
  ]));
}

export function roundTreeGeo() {
  return cached('tree_round', () => mergeParts([
    P(G.cyl6, 0x7a5532, [0, 0.55, 0], [0.16, 1.1, 0.16]),
    P(G.dodeca, 0x4c9a3a, [0, 1.6, 0], 0.75),
    P(G.dodeca, 0x5cae46, [0.3, 1.95, 0.2], 0.45),
  ]));
}

export function rockGeo() {
  return cached('rock', () => mergeParts([
    P(G.dodeca, 0x8d8a83, [0, 0.3, 0], [0.7, 0.5, 0.6]),
    P(G.dodeca, 0x76736c, [0.45, 0.2, 0.2], [0.35, 0.3, 0.35]),
  ]));
}

function tuft(key, c1, c2, c3) {
  return cached(key, () => mergeParts([
    P(G.cone4, c1, [0, 0.2, 0], [0.08, 0.4, 0.08], [0, 0, 0.2]),
    P(G.cone4, c2, [0.12, 0.17, 0.05], [0.07, 0.34, 0.07], [0, 0, -0.3]),
    P(G.cone4, c3, [-0.1, 0.15, -0.05], [0.07, 0.3, 0.07], [0.2, 0, 0.3]),
  ]));
}

export function grassTuftGeo() { return tuft('grass', 0x6fbf4a, 0x5aa83a, 0x7fcf55); }

/** Decoração por tema. Cada função devolve uma geometria mesclada (cacheada). */
export const DECOR = {
  tree: treeGeo,
  roundTree: roundTreeGeo,
  rock: rockGeo,
  grass: grassTuftGeo,
  dryGrass: () => tuft('dryGrass', 0xc8a85a, 0xb39248, 0xd8bb6c),
  snowTuft: () => tuft('snowTuft', 0xffffff, 0xdfeaf5, 0xc9d9e8),
  ashTuft: () => tuft('ashTuft', 0x5a4a44, 0x4a3c38, 0x8a3a1a),
  flowers: () => cached('flowers', () => mergeParts([
    P(G.cone4, 0x5aa83a, [0, 0.12, 0], [0.05, 0.25, 0.05]),
    P(G.sphereLo, 0xff6fa8, [0, 0.28, 0], 0.11),
    P(G.cone4, 0x5aa83a, [0.22, 0.1, 0.1], [0.05, 0.2, 0.05]),
    P(G.sphereLo, 0xffe14d, [0.22, 0.23, 0.1], 0.1),
    P(G.cone4, 0x5aa83a, [-0.18, 0.1, -0.12], [0.05, 0.2, 0.05]),
    P(G.sphereLo, 0xb18cff, [-0.18, 0.23, -0.12], 0.1),
    P(G.cone4, 0x5aa83a, [0.05, 0.1, -0.25], [0.05, 0.2, 0.05]),
    P(G.sphereLo, 0xffffff, [0.05, 0.22, -0.25], 0.09),
  ])),
  cactus: () => cached('cactus', () => mergeParts([
    P(G.cyl6, 0x4f9a46, [0, 0.9, 0], [0.28, 1.8, 0.28]),
    P(G.sphereLo, 0x4f9a46, [0, 1.8, 0], 0.28),
    P(G.cyl6, 0x5aab50, [0.45, 1.05, 0], [0.16, 0.6, 0.16]),
    P(G.cyl6, 0x5aab50, [0.33, 0.8, 0], [0.4, 0.16, 0.16], [0, 0, Math.PI / 2]),
    P(G.cyl6, 0x5aab50, [-0.42, 1.3, 0], [0.15, 0.55, 0.15]),
    P(G.cyl6, 0x5aab50, [-0.3, 1.05, 0], [0.36, 0.15, 0.15], [0, 0, Math.PI / 2]),
    P(G.sphereLo, 0xff6f91, [0, 2.05, 0], 0.1),
  ])),
  dryBush: () => cached('dryBush', () => mergeParts([
    P(G.dodeca, 0x9c8a4a, [0, 0.3, 0], [0.5, 0.35, 0.5]),
    P(G.dodeca, 0x8a7840, [0.3, 0.25, 0.15], 0.25),
    P(G.dodeca, 0xb09a58, [-0.25, 0.22, -0.1], 0.22),
  ])),
  sandRock: () => cached('sandRock', () => mergeParts([
    P(G.dodeca, 0xc9965a, [0, 0.5, 0], [0.9, 0.8, 0.75]),
    P(G.dodeca, 0xb5824a, [0.3, 1.1, 0.1], [0.55, 0.45, 0.5]),
    P(G.dodeca, 0xd6a668, [-0.6, 0.25, 0.3], 0.35),
  ])),
  palm: () => cached('palm', () => {
    const parts = [P(G.cylTaper, 0x8a6a42, [0, 1.3, 0], [0.16, 2.6, 0.16], [0, 0, 0.12])];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push(P(G.box, i % 2 ? 0x3f9a3a : 0x52b04a, [Math.sin(a) * 0.7 + 0.15, 2.55, Math.cos(a) * 0.7], [0.35, 0.06, 1.4], [0.35 * Math.cos(a), a, 0.35 * -Math.sin(a)]));
    }
    parts.push(P(G.sphereLo, 0x6b4a2a, [0.2, 2.45, 0.1], 0.14));
    return mergeParts(parts);
  }),
  snowPine: () => cached('snowPine', () => mergeParts([
    P(G.cyl6, 0x5a4030, [0, 0.4, 0], [0.18, 0.8, 0.18]),
    P(G.cone, 0x2f6a4a, [0, 1.3, 0], [1.0, 1.4, 1.0]),
    P(G.cone, 0xffffff, [0, 1.62, 0], [0.75, 0.75, 0.75]),
    P(G.cone, 0x3a7a56, [0, 2.15, 0], [0.7, 1.1, 0.7]),
    P(G.cone, 0xffffff, [0, 2.45, 0], [0.45, 0.5, 0.45]),
  ])),
  snowRock: () => cached('snowRock', () => mergeParts([
    P(G.dodeca, 0x8e9aa8, [0, 0.35, 0], [0.75, 0.55, 0.65]),
    P(G.dodeca, 0xffffff, [0, 0.7, 0], [0.6, 0.22, 0.5]),
    P(G.dodeca, 0x7d8a98, [0.5, 0.2, 0.25], 0.3),
  ])),
  iceCrystal: () => cached('iceCrystal', () => mergeParts([
    P(G.octa, 0xa8e4ff, [0, 0.9, 0], [0.35, 1.0, 0.35]),
    P(G.octa, 0xc8f0ff, [0.35, 0.55, 0.1], [0.2, 0.6, 0.2], [0, 0, -0.4]),
    P(G.octa, 0x8fd6ff, [-0.3, 0.5, -0.15], [0.18, 0.55, 0.18], [0.3, 0, 0.35]),
  ])),
  deadTree: () => cached('deadTree', () => mergeParts([
    P(G.cylTaper, 0x2a1e1a, [0, 1.0, 0], [0.18, 2.0, 0.18]),
    P(G.cyl6, 0x2a1e1a, [0.35, 1.6, 0], [0.07, 0.9, 0.07], [0, 0, -0.8]),
    P(G.cyl6, 0x2a1e1a, [-0.3, 1.3, 0.1], [0.06, 0.7, 0.06], [0.2, 0, 0.9]),
    P(G.cyl6, 0x2a1e1a, [0.05, 2.1, -0.2], [0.05, 0.6, 0.05], [-0.6, 0, 0]),
  ])),
  obsidian: () => cached('obsidian', () => mergeParts([
    P(G.octa, 0x1a1418, [0, 0.6, 0], [0.5, 1.1, 0.45], [0.1, 0, 0.1]),
    P(G.octa, 0x241c22, [0.45, 0.35, 0.2], [0.3, 0.7, 0.3], [0, 0, -0.3]),
    P(G.dodeca, 0x2a2224, [-0.4, 0.2, -0.2], 0.3),
  ])),
  lavaRock: () => cached('lavaRock', () => mergeParts([
    P(G.dodeca, 0x2a2020, [0, 0.4, 0], [0.75, 0.55, 0.65]),
    P(G.box, 0xff6a1a, [0, 0.62, 0.3], [0.6, 0.05, 0.08], [0, 0.4, 0]),
    P(G.box, 0xff8a2a, [0.2, 0.5, -0.3], [0.4, 0.05, 0.06], [0, -0.6, 0]),
    P(G.dodeca, 0x3a2a26, [0.5, 0.2, 0.3], 0.3),
  ])),
};

/** Nuvem low-poly (mesclada). */
export function cloudGeo(variant = 0) {
  return cached(`cloud_${variant}`, () => {
    const rnd = (i) => (Math.sin(i * 12.9898 + variant * 78.233) * 43758.5453) % 1;
    const parts = [];
    const n = 4 + (variant % 3);
    for (let i = 0; i < n; i++) {
      const r = 1.6 + Math.abs(rnd(i)) * 1.6;
      parts.push(P(G.dodeca, 0xffffff, [i * 2.2 - n, Math.abs(rnd(i + 9)) * 1.2, (rnd(i + 3)) * 1.5], [r, r * 0.7, r]));
    }
    return mergeParts(parts);
  });
}

/** Poste de luz à beira da trilha: retorna { post, glow } (geometrias). */
export function lanternGeo(postColor, glowColor) {
  return {
    post: cached(`lantern_post_${postColor}`, () => mergeParts([
      P(G.cyl6, postColor, [0, 0.12, 0], [0.22, 0.24, 0.22]),
      P(G.cyl6, postColor, [0, 0.9, 0], [0.07, 1.6, 0.07]),
      P(G.box, postColor, [0, 1.72, 0], [0.32, 0.06, 0.32]),
      P(G.cone4, postColor, [0, 2.12, 0], [0.26, 0.22, 0.26], [0, Math.PI / 4, 0]),
    ])),
    glow: cached(`lantern_glow_${glowColor}`, () => mergeParts([
      P(G.box, glowColor, [0, 1.9, 0], [0.22, 0.3, 0.22]),
    ])),
  };
}

/** Portal de onde os monstros saem. */
export function makePortal() {
  const g = new THREE.Group();
  const frame = mesh(cached('portal_frame', () => mergeParts([
    P(G.box, 0x3b3346, [0, 0.2, 0], [1.0, 0.4, 4.2]),
    P(G.box, 0x4a4058, [0, 1.8, 1.95], [0.7, 3.6, 0.6]),
    P(G.box, 0x4a4058, [0, 1.8, -1.95], [0.7, 3.6, 0.6]),
    P(G.box, 0x4a4058, [0, 3.75, 0], [0.8, 0.5, 4.6]),
    P(G.cone, 0x2a2333, [0, 4.3, 1.9], [0.25, 0.7, 0.25]),
    P(G.cone, 0x2a2333, [0, 4.3, -1.9], [0.25, 0.7, 0.25]),
  ])));
  const swirl = new THREE.Mesh(cached('portal_swirl', () => new THREE.CircleGeometry(1.6, 16)),
    new THREE.MeshBasicMaterial({ color: 0x9b30ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  swirl.rotation.y = Math.PI / 2;
  swirl.position.y = 1.85;
  swirl.scale.set(1, 1.05, 1);
  g.add(frame, swirl);
  g.userData.swirl = swirl;
  return g;
}

export const PROJECTILE_GEO = {
  bullet: new THREE.IcosahedronGeometry(0.12, 0),
  pierce: (() => { const b = new THREE.BoxGeometry(0.09, 0.09, 1.4); return b; })(),
  shell: new THREE.IcosahedronGeometry(0.26, 0),
  meteor: new THREE.DodecahedronGeometry(1.1, 0),
  spark: new THREE.BoxGeometry(0.16, 0.16, 0.16),
  blast: new THREE.IcosahedronGeometry(1, 1),
  ring: (() => { const r = new THREE.RingGeometry(0.85, 1, 32); r.rotateX(-Math.PI / 2); return r; })(),
};
