/* =====================================================================
   HORDA DEFENSE 3D — js/SkinCatalog.js
   Catálogo das skins vendidas na loja (preço em cristais 💎).
   Os IDs 'bot_default' e 'base_default' vêm grátis (ver SaveManager.DEFAULT_SKINS).

   Bot:  primary/secondary = cores do corpo | emissive = cor da peça que brilha
         projectile = cor dos tiros | trail = cor do rastro/explosão
   Base: style = formato da construção (tower | castle | bunker | crystal)
   ===================================================================== */

export const BOT_SKINS = [
  {
    id: 'bot_default', name: 'Padrão', price: 0,
    desc: 'O modelo de fábrica: confiável e direto ao ponto.',
    primary: 0x5b7bb5, secondary: 0x2b3a5c, emissive: 0x4fc3ff, projectile: 0xffe066, trail: 0xffa94d,
  },
  {
    id: 'bot_neon', name: 'Cibernético Neon', price: 40,
    desc: 'Chassi preto com circuitos neon em magenta e ciano.',
    primary: 0x1c1c2e, secondary: 0x0d0d18, emissive: 0xff2bd6, projectile: 0x2bf7ff, trail: 0xff2bd6,
  },
  {
    id: 'bot_gold', name: 'Dourado', price: 80,
    desc: 'Banhado a ouro. Os monstros param para admirar.',
    primary: 0xe8b923, secondary: 0x8a6510, emissive: 0xfff3b0, projectile: 0xfff07a, trail: 0xffc94d,
  },
  {
    id: 'bot_camo', name: 'Camuflado', price: 50,
    desc: 'Padrão militar de floresta, ideal para emboscadas.',
    primary: 0x56683a, secondary: 0x2f3a22, emissive: 0x9cff57, projectile: 0xc8ff8a, trail: 0x9cff57,
  },
  {
    id: 'bot_lava', name: 'Lava', price: 120,
    desc: 'Rocha vulcânica com núcleo derretido. Tiros incandescentes.',
    primary: 0x5a3328, secondary: 0x2a1812, emissive: 0xff5a1f, projectile: 0xff7b2e, trail: 0xff3d00,
  },
];

export const BASE_SKINS = [
  {
    id: 'base_default', name: 'Torre de Comando', price: 0, style: 'tower',
    desc: 'Torre padrão com núcleo de energia azul.',
    primary: 0x8a94a8, secondary: 0x4a5368, roof: 0x3d6fd1, emissive: 0x4fc3ff,
  },
  {
    id: 'base_medieval', name: 'Fortaleza Medieval', price: 60, style: 'castle',
    desc: 'Muralhas de pedra, torres com ameias e estandartes.',
    primary: 0xa39882, secondary: 0x6b6152, roof: 0xb03a2e, emissive: 0xffc04d,
  },
  {
    id: 'base_bunker', name: 'Bunker Futurista', price: 100, style: 'bunker',
    desc: 'Cúpula blindada com antenas e luzes de contenção.',
    primary: 0x5d6670, secondary: 0x2e343b, roof: 0x8fa3b5, emissive: 0x39ff88,
  },
  {
    id: 'base_crystal', name: 'Cidadela de Cristal', price: 150, style: 'crystal',
    desc: 'Torres de cristal que pulsam com energia arcana.',
    primary: 0x7fd8ff, secondary: 0x3a6f9e, roof: 0xc58bff, emissive: 0xe0a8ff,
  },
];

const BY_ID = new Map([...BOT_SKINS, ...BASE_SKINS].map((s) => [s.id, s]));

export function getSkin(id) {
  return BY_ID.get(id);
}

export function getBotSkin(id) {
  return BY_ID.get(id) && id.startsWith('bot_') ? BY_ID.get(id) : BOT_SKINS[0];
}

export function getBaseSkin(id) {
  return BY_ID.get(id) && id.startsWith('base_') ? BY_ID.get(id) : BASE_SKINS[0];
}

export function getSkinsByCategory(category) {
  return category === 'base' ? BASE_SKINS : BOT_SKINS;
}
