/* =====================================================================
   HORDA DEFENSE 3D — js/Maps.js
   Definição dos mapas: trilha + tema visual (cores, céu, luz, decoração,
   partículas, lago/lava e postes de luz).

   path: pontos [x, z]. Os monstros nascem no 1º ponto e a base fica no
   último. Mantenha x entre -30 e 26 e z entre -13 e 13, e pelo menos
   ~8 unidades entre trechos paralelos da trilha (para caber slots).
   ===================================================================== */

export const MAPS = {
  forest: {
    id: 'forest', name: 'Floresta', icon: '🌲',
    desc: 'Trilha clássica entre árvores e um lago.',
    path: [[-30, -10], [-16, -10], [-16, 8], [-4, 8], [-4, -8], [8, -8], [8, 6], [18, 6], [18, 0], [25, 0]],
    ground: { a: 0x5fa646, b: 0x4f9139, c: 0x74b852, hill: 0x467f35, edge: 0x9c8a55 },
    road: { top: 0xc49d5e, border: 0x8a6a3c, stones: [0x9e9a90, 0x7f7b72] },
    sky: { top: 0x3f8fd8, bottom: 0xcfeaff },
    fog: { color: 0xbfe2f7, near: 70, far: 150 },
    light: { sky: 0xe3f3ff, ground: 0x4a6b3a, hemi: 1.7, sun: 0xfff1d6, sunI: 2.6 },
    decor: [['tree', 0.35], ['roundTree', 0.3], ['rock', 0.15], ['flowers', 0.2]],
    grass: 'grass',
    lakes: [{ kind: 'water', color: 0x3f8fd0, shore: 0xd8c48a, r: 4.2 }],
    particles: { mode: 'fireflies', color: 0xfff27a, size: 0.28 },
    clouds: 0xffffff,
    lantern: { post: 0x5a4630, glow: 0xffd36b },
    pad: 0x56627a,
  },

  desert: {
    id: 'desert', name: 'Deserto', icon: '🏜️',
    desc: 'Dunas, cactos e um oásis. Caminho em zigue-zague.',
    path: [[-30, 0], [-20, 0], [-20, -11], [-8, -11], [-8, 11], [6, 11], [6, -11], [16, -11], [16, 4], [25, 4]],
    ground: { a: 0xe2c27a, b: 0xd6b26a, c: 0xeccf8c, hill: 0xd9b064, edge: 0xc49a58 },
    road: { top: 0xb98a4e, border: 0x8c6332, stones: [0xc9b08a, 0xa58a62] },
    sky: { top: 0x4c9be0, bottom: 0xffe6b8 },
    fog: { color: 0xf3dfb5, near: 65, far: 145 },
    light: { sky: 0xfff4dc, ground: 0xb08a50, hemi: 1.6, sun: 0xffe2b0, sunI: 3.0 },
    decor: [['cactus', 0.35], ['dryBush', 0.25], ['sandRock', 0.3], ['palm', 0.1]],
    grass: 'dryGrass',
    lakes: [{ kind: 'water', color: 0x2fa4c8, shore: 0x7fb25a, r: 3.6 }],
    particles: { mode: 'dust', color: 0xf5deaa, size: 0.22 },
    clouds: 0xfff8ec,
    lantern: { post: 0x6b4a2b, glow: 0xff9a3c },
    pad: 0x8a7a62,
  },

  snow: {
    id: 'snow', name: 'Neve', icon: '❄️',
    desc: 'Espiral congelada: a base fica no centro do mapa.',
    path: [[-30, 12], [-24, 12], [-24, -11], [22, -11], [22, 10], [-14, 10], [-14, -2], [10, -2], [10, 3]],
    ground: { a: 0xeaf1f8, b: 0xdce7f2, c: 0xf6f9fc, hill: 0xd4e2ef, edge: 0xb8c8d8 },
    road: { top: 0x9fb2c6, border: 0x6f8196, stones: [0xc8d4e0, 0x8e9caa] },
    sky: { top: 0x6f9fd0, bottom: 0xeef5ff },
    fog: { color: 0xe4eef8, near: 55, far: 135 },
    light: { sky: 0xf0f6ff, ground: 0x8fa3b8, hemi: 1.8, sun: 0xe8f0ff, sunI: 2.3 },
    decor: [['snowPine', 0.5], ['snowRock', 0.25], ['iceCrystal', 0.25]],
    grass: 'snowTuft',
    lakes: [{ kind: 'ice', color: 0xbfe4ff, shore: 0xffffff, r: 3.8 }],
    particles: { mode: 'snow', color: 0xffffff, size: 0.26 },
    clouds: 0xf2f6fb,
    lantern: { post: 0x4d5b6b, glow: 0x8fe0ff },
    pad: 0x6f7f94,
  },

  volcano: {
    id: 'volcano', name: 'Vulcão', icon: '🌋',
    desc: 'Terra queimada e lava. A trilha mais longa (e difícil).',
    path: [[-30, -12], [-10, -12], [-10, -2], [-24, -2], [-24, 10], [0, 10], [0, -6], [12, -6], [12, 10], [20, 10], [20, -4], [25, -4]],
    ground: { a: 0x4a3a33, b: 0x3e3130, c: 0x58463c, hill: 0x2e2423, edge: 0x6a4230 },
    road: { top: 0x86604a, border: 0x3a2620, stones: [0x2a2222, 0xc0501a] },
    sky: { top: 0x1e0f14, bottom: 0xa8432a },
    fog: { color: 0x5a2a1e, near: 45, far: 120 },
    light: { sky: 0xffc0a0, ground: 0x3a2018, hemi: 1.75, sun: 0xffa868, sunI: 2.7 },
    decor: [['deadTree', 0.35], ['obsidian', 0.4], ['lavaRock', 0.25]],
    grass: 'ashTuft',
    lakes: [
      { kind: 'lava', color: 0xff5a1a, shore: 0x2a1a16, r: 3.6 },
      { kind: 'lava', color: 0xff7a1a, shore: 0x2a1a16, r: 2.6 },
    ],
    particles: { mode: 'embers', color: 0xff8a2a, size: 0.24 },
    clouds: 0x3a2a2a,
    lantern: { post: 0x2a2222, glow: 0xff6a1a },
    pad: 0x5a4a48,
  },
};

export const MAP_LIST = Object.values(MAPS);

export function getMap(id) {
  return MAPS[id] || MAPS.forest;
}
