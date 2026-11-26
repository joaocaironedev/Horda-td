/* =====================================================================
   HORDA DEFENSE 3D — js/config.js
   Todas as constantes de balanceamento num só lugar.
   Ajuste números aqui para deixar o jogo mais fácil/difícil.
   ===================================================================== */

export const APP_VERSION = '1.0.0';

/* ---------- Dificuldades ---------- */
export const DIFFICULTY = {
  easy:   { label: 'Fácil',   enemyHp: 0.75, enemySpeed: 0.9,  goldMult: 1.25, startGold: 350, baseHpMult: 1.3, crystalMult: 0.75 },
  normal: { label: 'Normal',  enemyHp: 1.0,  enemySpeed: 1.0,  goldMult: 1.0,  startGold: 300, baseHpMult: 1.0, crystalMult: 1.0 },
  hard:   { label: 'Difícil', enemyHp: 1.4,  enemySpeed: 1.12, goldMult: 0.85, startGold: 260, baseHpMult: 0.8, crystalMult: 1.6 },
};

/* ---------- Monstros ----------
   hp: vida base (horda 1, Normal) | speed: unidades/s | damage: dano na base
   gold/energy: recompensa ao morrer | armor: redução de dano (0-1), ignorada por tiros perfurantes
   radius: raio de colisão | scale: tamanho do modelo */
export const ENEMIES = {
  runner: { name: 'Goblin',  hp: 38,   speed: 3.3, damage: 6,   gold: 7,   energy: 2,  armor: 0,    radius: 0.45, scale: 0.9 },
  tank:   { name: 'Golem',   hp: 280,  speed: 1.15, damage: 22, gold: 22,  energy: 5,  armor: 0.3,  radius: 0.85, scale: 1.35 },
  swarm:  { name: 'Larva',   hp: 16,   speed: 2.4, damage: 2,   gold: 2,   energy: 1,  armor: 0,    radius: 0.32, scale: 0.6 },
  boss:   { name: 'Senhor da Horda', hp: 2600, speed: 0.85, damage: 120, gold: 250, energy: 35, armor: 0.35, radius: 1.5, scale: 1.6 },
};

/* Habilidades de resistência do chefe */
export const BOSS = {
  shieldEvery: 9,        // segundos entre escudos
  shieldFraction: 0.12,  // escudo absorve 12% da vida máxima
  stasisResist: 0.5,     // o chefe sofre só metade da lentidão
  enrageAt: 0.3,         // abaixo de 30% de vida fica furioso
  enrageSpeed: 1.45,
  crystals: 10,          // cristais por chefe derrotado (× multiplicador da dificuldade)
};

/* ---------- Hordas ---------- */
export const WAVES = {
  firstPrepTime: 20,     // segundos antes da 1ª horda
  prepTime: 12,          // intervalo entre hordas
  bossEvery: 5,
  hpGrowth: 1.11,        // vida × 1.11 a cada horda
  goldGrowth: 0.05,      // ouro por abate +5% a cada horda
  earlyBonusPerSec: 3,   // bônus por segundo adiantado (+0.5 por horda)
  clearReward: 30,       // ouro ao concluir horda (+6 por horda)
  clearRewardPerWave: 6,
};

/* ---------- Bots aliados ----------
   range: alcance | damage: dano por tiro | interval: segundos entre tiros
   projectile: bullet (teleguiado) | pierce (atravessa) | shell (arco + área) */
export const BOTS = {
  soldier: {
    name: 'Soldado', icon: '🔫', cost: 100,
    range: 7, damage: 11, interval: 0.28, projectile: 'bullet', projSpeed: 32,
    desc: 'Disparo rápido, alcance médio',
  },
  sniper: {
    name: 'Sniper', icon: '🎯', cost: 250,
    range: 14, damage: 95, interval: 1.7, projectile: 'pierce', projSpeed: 70, pierce: 3,
    armorPierce: true, prefersTough: true,
    desc: 'Longo alcance, tiro perfurante que ignora armadura',
  },
  artillery: {
    name: 'Artilheiro', icon: '💣', cost: 400,
    range: 10, damage: 48, interval: 2.3, projectile: 'shell', projSpeed: 13, splash: 2.8,
    desc: 'Mísseis explosivos com dano em área',
  },
};

export const BOT_LEVELS = {
  maxLevel: 5,
  damagePerLevel: 0.4,   // +40% de dano por nível
  rangePerLevel: 0.06,   // +6% de alcance
  ratePerLevel: 0.1,     // +10% cadência
  upgradeCostMult: 0.7,  // custo do upgrade = custo × 0.7 × nível atual
  sellRefund: 0.6,       // devolve 60% do total investido
};

/* ---------- Base ----------
   Cada linha é um nível. cost = preço para SUBIR para o próximo nível. */
export const BASE_LEVELS = [
  { hp: 200,  regen: 0,   shield: 0,    slots: 2,  cost: 250 },
  { hp: 300,  regen: 1,   shield: 0.05, slots: 3,  cost: 400 },
  { hp: 420,  regen: 2,   shield: 0.1,  slots: 4,  cost: 600 },
  { hp: 560,  regen: 3,   shield: 0.15, slots: 5,  cost: 850 },
  { hp: 720,  regen: 4,   shield: 0.2,  slots: 6,  cost: 1150 },
  { hp: 900,  regen: 5,   shield: 0.25, slots: 7,  cost: 1500 },
  { hp: 1100, regen: 7,   shield: 0.3,  slots: 8,  cost: 1900 },
  { hp: 1350, regen: 9,   shield: 0.35, slots: 10, cost: null }, // nível máximo
];
export const BASE_UPGRADE_HEAL = 0.3; // recupera 30% da vida máxima ao subir de nível

/* ---------- Poderes ---------- */
export const ENERGY_MAX = 100;
export const POWERS = {
  meteor:    { name: 'Bombardeio Orbital', energy: 30, cooldown: 18, radius: 4.2, damage: 320, damagePerWave: 45, fallTime: 0.7 },
  stasis:    { name: 'Campo de Estase',    energy: 25, cooldown: 24, duration: 5, slow: 0.7 },
  overdrive: { name: 'Sobrecarga',         energy: 35, cooldown: 30, duration: 8, mult: 2 },
};

/* ---------- Cristais no fim da partida ---------- */
export const CRYSTAL_REWARDS = {
  perFiveWaves: 2,       // 2 cristais a cada 5 hordas alcançadas
  perRecordWave: 3,      // 3 cristais por horda acima do recorde anterior
};

/* ---------- Gráficos ---------- */
export const QUALITY = {
  low:    { pixelRatio: 1,   shadows: false, shadowSize: 512,  antialias: false, decor: 40 },
  medium: { pixelRatio: 1.5, shadows: true,  shadowSize: 1024, antialias: true,  decor: 70 },
  high:   { pixelRatio: 2,   shadows: true,  shadowSize: 2048, antialias: true,  decor: 110 },
};

/* ---------- Câmera ---------- */
export const CAMERA = {
  fov: 50,
  pitch: 58 * Math.PI / 180, // inclinação (0 = horizontal, 90° = de cima)
  minDist: 13,
  maxDist: 46,
  startDist: 38,
  bounds: { minX: -28, maxX: 26, minZ: -14, maxZ: 12 },
  tapThreshold: 9,           // px de movimento para deixar de ser "toque"
};

/* ---------- Mapa ----------
   Trilha (x, z). Os monstros nascem no 1º ponto e a base fica no último. */
export const PATH_POINTS = [
  [-30, -10], [-16, -10], [-16, 8], [-4, 8], [-4, -8], [8, -8], [8, 6], [18, 6], [18, 0], [25, 0],
];
export const PATH_WIDTH = 2.6;
export const PAD = { spacing: 4.6, offset: 3.4, minPathDist: 2.5, max: 20 };
