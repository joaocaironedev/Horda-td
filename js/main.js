/* =====================================================================
   HORDA DEFENSE 3D — js/main.js
   Ponto de entrada: carrega os sistemas, liga os botões e controla a
   navegação entre Menu → Loja → Partida.
   ===================================================================== */

import { saveManager as save } from './SaveManager.js';
import { audio } from './Audio.js';
import { Engine } from './Engine.js';
import { World, Effects } from './World.js';
import { Game } from './Game.js';
import { UIManager, ShopScreen } from './UI.js';
import { getBaseSkin } from './SkinCatalog.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (_) {
    return false;
  }
}

/** Liga um evento de clique com som de interface. */
function on(id, fn, sound = true) {
  $(id).addEventListener('click', (e) => {
    if (sound) audio.play('click');
    fn(e);
  });
}

async function boot() {
  const ui = new UIManager({ save });
  ui.setLoading(0.1, 'Preparando...');

  if (!webglAvailable()) {
    ui.setLoading(1, 'Seu navegador não suporta WebGL 😢');
    return;
  }

  // Bloqueia gestos nativos do Safari (zoom por pinça na página, duplo toque)
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  // O iOS só libera áudio depois de um toque
  document.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

  audio.setEnabled(save.getSetting('sound'));
  audio.hapticsEnabled = save.getSetting('haptics');
  await nextFrame();

  const quality = save.getSetting('quality');
  const engine = new Engine($('game-container'), quality);
  ui.setLoading(0.35, 'Construindo o mapa...');
  await nextFrame();

  const world = new World(engine, quality, save.getSetting('map'));
  const effects = new Effects(engine.scene);
  ui.setLoading(0.65, 'Invocando monstros...');
  await nextFrame();

  const game = new Game({ engine, world, effects, audio, ui, save });
  const shop = new ShopScreen({ save, audio, ui });
  ui.setLoading(0.9, 'Quase lá...');
  await nextFrame();

  // Câmera do menu: orbita o mapa ao fundo
  engine.camCtrl.setOrbit(true);
  engine.camCtrl.target.copy(engine.camCtrl.goal);
  engine.camCtrl.dist = engine.camCtrl.goalDist;
  engine.onFps = (fps) => ui.setFps(fps);
  engine.start();

  bindMenu({ ui, game, shop, engine });
  bindHud({ ui, game });

  ui.setLoading(1, 'Pronto!');
  await sleep(250);
  ui.showMenu();

  // Pausa automaticamente ao sair do app
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') game.pause();
  });

  // Acesso pelo console (depuração)
  window.__game = game;
}

/* ---------- Menu, loja e opções ---------- */
function bindMenu({ ui, game, shop, engine }) {
  document.querySelectorAll('.diff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.play('click');
      save.setSetting('difficulty', btn.dataset.diff);
      ui.refreshMenu();
    });
  });

  document.querySelectorAll('.map-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.play('click');
      save.setSetting('map', btn.dataset.map);
      game.loadMap(btn.dataset.map);
      ui.refreshMenu();
    });
  });

  on('btn-play', () => game.start(save.getSetting('difficulty'), save.getSetting('map')));

  on('btn-shop', () => {
    ui.showScreen('shop-screen');
    engine.stop(); // economiza bateria: só a loja renderiza
    shop.open();
  });
  on('btn-shop-back', () => {
    shop.close();
    game.base.setSkin(getBaseSkin(save.getEquippedSkin('base')));
    engine.start();
    ui.showMenu();
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => { audio.play('click'); shop.setTab(btn.dataset.tab); });
  });
  on('btn-shop-action', () => { shop.action(); }, false);

  // Opções
  on('btn-settings', () => ui.openSettings());
  on('btn-settings-close', () => ui.showModal('settings-screen', false));
  $('opt-quality').addEventListener('change', (e) => {
    save.setSetting('quality', e.target.value);
    engine.setQuality(e.target.value);
    ui.toast('Qualidade alterada (a decoração muda ao reabrir o app)', '');
  });
  $('opt-sound').addEventListener('change', (e) => { save.setSetting('sound', e.target.checked); audio.setEnabled(e.target.checked); });
  $('opt-haptics').addEventListener('change', (e) => { save.setSetting('haptics', e.target.checked); audio.hapticsEnabled = e.target.checked; });
  $('opt-fps').addEventListener('change', (e) => { save.setSetting('showFps', e.target.checked); ui.setFpsVisible(e.target.checked); });
  on('btn-export-save', () => save.downloadBackup());
  on('btn-import-save', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const ok = await save.importBackupFile(e.target.files[0]);
    ui.toast(ok ? 'Progresso importado!' : 'Arquivo inválido', ok ? 'good' : 'bad');
    e.target.value = '';
    ui.refreshMenu();
    ui.openSettings();
  });
  on('btn-reset-save', () => {
    if (confirm('Apagar TODO o progresso (cristais, skins e recordes)?')) {
      save.reset();
      ui.toast('Progresso apagado', 'bad');
      ui.refreshMenu();
      ui.openSettings();
    }
  });

  // Pausa
  on('btn-resume', () => game.resume());
  on('btn-restart', () => {
    const diff = game.diffKey;
    game.resume();
    game.quitToMenu();
    game.start(diff, game.mapId);
  });
  on('btn-quit', () => {
    game.resume();
    game.quitToMenu();
    ui.showMenu();
  });

  // Fim de jogo
  on('btn-go-retry', () => {
    const diff = game.diffKey;
    game.quitToMenu();
    game.start(diff, game.mapId);
  });
  on('btn-go-menu', () => {
    game.quitToMenu();
    ui.showMenu();
  });
}

/* ---------- HUD de batalha ---------- */
function bindHud({ ui, game }) {
  on('btn-speed', () => ui.setSpeed(game.toggleSpeed()));
  on('btn-pause', () => game.pause());
  $('btn-start-wave').addEventListener('click', () => game.startWave(true));

  document.querySelectorAll('.power-btn').forEach((btn) => {
    btn.addEventListener('click', () => game.activatePower(btn.dataset.power));
  });
  document.querySelectorAll('.bot-btn[data-bot]').forEach((btn) => {
    btn.addEventListener('click', () => game.chooseBotType(btn.dataset.bot));
  });
  $('btn-base-upgrade').addEventListener('click', () => game.upgradeBase());

  $('btn-bot-upgrade').addEventListener('click', () => game.upgradeSelected());
  $('btn-bot-sell').addEventListener('click', () => game.sellSelected());
  on('btn-bot-close', () => game.deselect());
  on('btn-cancel-target', () => game.cancelTargeting());
}

boot().catch((err) => {
  console.error(err);
  const t = document.getElementById('loading-text');
  if (t) t.textContent = `Erro ao iniciar: ${err.message}`;
});
