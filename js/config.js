/* =====================================================================
   HORDA DEFENSE 3D — js/config.js
   Todas as constantes de balanceamento num só lugar.
   Ajuste números aqui para deixar o jogo mais fácil/difícil.
   (Os mapas ficam em js/Maps.js)
   ===================================================================== */

export const APP_VERSION = '1.1.1';

/* ---------- Dificuldades ---------- */
export const DIFFICULTY = {
  easy:   { label: 'Fácil',   enemyHp: 0.75, enemySpeed: 0.9,  goldMult: 1.25, startGold: 380, baseHpMult: 1.3, crystalMult: 0.75 },
  normal: { label: 'Normal',  enemyHp: 1.0,  enemySpeed: 1.0,  goldMult: 1.0,  startGold: 300, baseHpMult: 1.0, crystalMult: 1.0 },
  hard:   { label: 'Difícil', enemyHp: 1.4,  enemySpeed: 1.12, goldMult: 0.85, startGold: 260, baseHpMult: 0.8, crystalMult: 1.6 },
};

/* ---------- Monstros ----------
   hp: vida base (horda 1, Normal) | speed: unidades/s | damage: dano na base
   gold/energy: recompensa ao morrer | armor: redução de dano (0-1), ignorada por tiros perfurantes
   radius: raio de colisão | scale: tamanho do modelo */
export const ENEMIES = {
  runner: { name: 'Goblin',  hp: 120,  speed: 3.3,  damage: 6,   gold: 10,  energy: 1,   armor: 0,    radius: 0.45, scale: 0.9 },
  tank:   { name: 'Golem',   hp: 950,  speed: 1.15, damage: 22,  gold: 35,  energy: 3,   armor: 0.3,  radius: 0.85, scale: 1.35 },
  swarm:  { name: 'Larva',   hp: 45,   speed: 2.4,  damage: 2,   gold: 3,   energy: 0.3, armor: 0,    radius: 0.32, scale: 0.6 },
  boss:   { name: 'Senhor da Horda', hp: 8000, speed: 0.85, damage: 90, gold: 400, energy: 25, armor: 0.2, radius: 1.5, scale: 1.6 },
};

/* Habilidades de resistência do chefe */
export const BOSS = {
  shieldEvery: 12,       // segundos entre escudos
  shieldFraction: 0.06,  // escudo absorve 6% da vida máxima
  stasisResist: 0.6,     // o chefe sofre 60% da lentidão
  enrageAt: 0.25,        // abaixo de 25% de vida fica furioso
  enrageSpeed: 1.25,
  growthPerBoss: 0.3,    // cada novo chefe tem +30% de vida extra (além do crescimento da horda)
  crystals: 10,          // cristais por chefe derrotado (× multiplicador da dificuldade)
};

/* ---------- Hordas ---------- */
export const WAVES = {
  firstPrepTime: 20,     // segundos antes da 1ª horda
  prepTime: 12,          // intervalo entre hordas
  bossEvery: 5,
  hpGrowth: 1.17,        // vida × 1.17 a cada horda
  goldGrowth: 0.02,      // ouro por abate +2% a cada horda
  earlyBonusPerSec: 4,   // bônus por segundo adiantado (+0.5 por horda)
  clearReward: 30,       // ouro ao concluir horda (+5 por horda)
  clearRewardPerWave: 5,
  runnerBase: 6,         // goblins na horda 1
  runnerPerWave: 1.6,    // +goblins por horda
  swarmBase: 7,          // larvas por enxame
  swarmPerWave: 1.2,     // +larvas por enxame a cada horda
  tankFrom: 3,           // golens a partir desta horda
};

/* ---------- Bots aliados ----------
   range: alcance | damage: dano por tiro | interval: segundos entre tiros
   projectile: bullet (teleguiado) | pierce (atravessa) | shell (arco + área)
   bossBonus: multiplicador de dano contra chefes */
export const BOTS = {
  soldier: {
    name: 'Soldado', icon: '🔫', cost: 100,
    range: 7.5, damage: 12, interval: 0.13, projectile: 'bullet', projSpeed: 38,
    desc: 'Rajada muito rápida, alcance médio',
  },
  sniper: {
    name: 'Sniper', icon: '🎯', cost: 250,
    range: 16, damage: 260, interval: 1.25, projectile: 'pierce', projSpeed: 80, pierce: 4,
    armorPierce: true, prefersTough: true, bossBonus: 2.5,
    desc: 'Longo alcance, perfura, ignora armadura e causa 2,5x de dano em chefes',
  },
  artillery: {
    name: 'Artilheiro', icon: '💣', cost: 400,
    range: 11, damage: 130, interval: 1.8, projectile: 'shell', projSpeed: 14, splash: 4.3,
    desc: 'Mísseis com explosão grande e dano em área',
  },
};

export const BOT_LEVELS = {
  maxLevel: 10,
  damagePerLevel: 0.35,  // +35% de dano por nível
  rangePerLevel: 0.04,   // +4% de alcance
  ratePerLevel: 0.08,    // +8% cadência
  upgradeCostMult: 1.2,  // custo do upgrade = custo × 1.2 × nível atual
  sellRefund: 0.6,       // devolve 60% do total investido
};

/* ---------- Base ----------
   Cada linha é um nível (até o 10). Cada nível libera +2 slots de torre.
   cost = preço para SUBIR para o próximo nível. */
export const BASE_LEVELS = [
  { hp: 200,  regen: 0,  shield: 0,    slots: 2,  cost: 250 },
  { hp: 300,  regen: 1,  shield: 0.04, slots: 4,  cost: 450 },
  { hp: 420,  regen: 2,  shield: 0.08, slots: 6,  cost: 700 },
  { hp: 560,  regen: 3,  shield: 0.12, slots: 8,  cost: 1000 },
  { hp: 720,  regen: 4,  shield: 0.16, slots: 10, cost: 1400 },
  { hp: 900,  regen: 5,  shield: 0.2,  slots: 12, cost: 1900 },
  { hp: 1100, regen: 7,  shield: 0.24, slots: 14, cost: 2500 },
  { hp: 1350, regen: 9,  shield: 0.28, slots: 16, cost: 3200 },
  { hp: 1650, regen: 11, shield: 0.32, slots: 18, cost: 4000 },
  { hp: 2000, regen: 14, shield: 0.36, slots: 20, cost: null }, // nível máximo
];
export const BASE_UPGRADE_HEAL = 0.3; // recupera 30% da vida máxima ao subir de nível

/* ---------- Poderes ----------
   cooldown: tempo de recarga (s) | energy: custo de energia */
export const ENERGY_MAX = 100;
export const START_ENERGY = 40;
export const POWERS = {
  meteor:    { name: 'Bola de Fogo Orbital', energy: 40, cooldown: 5, radius: 6.5, damage: 750, damagePerWave: 100, fallTime: 0.6 },
  stasis:    { name: 'Campo de Estase',      energy: 30, cooldown: 5, duration: 5, slow: 0.7 },
  overdrive: { name: 'Sobrecarga',           energy: 45, cooldown: 5, duration: 8, mult: 2 },
};

/* ---------- Cristais no fim da partida ---------- */
export const CRYSTAL_REWARDS = {
  perFiveWaves: 2,       // 2 cristais a cada 5 hordas alcançadas
  perRecordWave: 3,      // 3 cristais por horda acima do recorde anterior
};

/* ---------- Gráficos ---------- */
export const QUALITY = {
  low:    { pixelRatio: 1,   shadows: false, shadowSize: 512,  antialias: false, decor: 45,  particles: 60 },
  medium: { pixelRatio: 1.5, shadows: true,  shadowSize: 1024, antialias: true,  decor: 80,  particles: 140 },
  high:   { pixelRatio: 2,   shadows: true,  shadowSize: 2048, antialias: true,  decor: 120, particles: 240 },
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

/* ---------- Trilha e slots ---------- */
export const PATH_WIDTH = 2.6;
export const PAD = { spacing: 4.0, offset: 3.4, minPathDist: 2.5, minGap: 3.4, max: 30 };
