/* =====================================================================
   HORDA DEFENSE 3D — js/SaveManager.js
   Persistência offline via localStorage.
   Guarda: cristais, recorde de hordas (por dificuldade), skins compradas,
   skins equipadas, configurações e estatísticas.

   Uso (ES module):
     import { saveManager } from './SaveManager.js';
     saveManager.addCrystals(10);
     saveManager.equipSkin('bot', 'bot_neon');
     saveManager.on('crystals', (valor) => atualizarUI(valor));

   Notas iOS:
   - O app instalado na Tela de Início tem localStorage SEPARADO do Safari.
     Use exportBackup()/importBackup() para levar o progresso entre os dois.
   - Em modo privado ou com armazenamento cheio, setItem pode lançar erro:
     o SaveManager continua funcionando em memória e avisa via evento 'error'.
   ===================================================================== */

const STORAGE_KEY = 'hordaTD_save';
const SCHEMA_VERSION = 1;
const SAVE_DEBOUNCE_MS = 400;

export const DIFFICULTIES = ['easy', 'normal', 'hard'];
export const SKIN_CATEGORIES = ['bot', 'base'];

/** Skins que todo jogador já possui. Os IDs batem com js/data/SkinCatalog.js. */
export const DEFAULT_SKINS = {
  bot: 'bot_default',
  base: 'base_default',
};

/** Estrutura padrão de um save novo. */
function createDefaultSave() {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: Date.now(),
    updatedAt: Date.now(),

    crystals: 0,

    // Recorde de horda alcançada por dificuldade
    records: { easy: 0, normal: 0, hard: 0 },

    skins: {
      owned: { bot: [DEFAULT_SKINS.bot], base: [DEFAULT_SKINS.base] },
      equipped: { bot: DEFAULT_SKINS.bot, base: DEFAULT_SKINS.base },
    },

    settings: {
      difficulty: 'normal',
      map: 'forest',
      quality: 'medium',   // low | medium | high
      sound: true,
      haptics: true,
      showFps: false,
      gameSpeed: 1,        // última velocidade usada (1 ou 2)
    },

    stats: {
      gamesPlayed: 0,
      totalKills: 0,
      bossesKilled: 0,
      totalCrystalsEarned: 0,
      totalPlayTimeSec: 0,
    },
  };
}

/** Testa se o localStorage está realmente disponível (falha no modo privado antigo). */
function storageAvailable() {
  try {
    const k = '__hordaTD_test__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch (_) {
    return false;
  }
}

/** Mescla profunda: preenche no `target` as chaves que faltarem a partir de `defaults`. */
function deepMergeDefaults(target, defaults) {
  if (typeof target !== 'object' || target === null || Array.isArray(target)) return structuredClone(defaults);
  const out = { ...target };
  for (const key of Object.keys(defaults)) {
    const dv = defaults[key];
    if (!(key in out)) {
      out[key] = structuredClone(dv);
    } else if (dv && typeof dv === 'object' && !Array.isArray(dv)) {
      out[key] = deepMergeDefaults(out[key], dv);
    }
  }
  return out;
}

const clampInt = (v, min = 0) => Math.max(min, Math.floor(Number(v) || 0));

export class SaveManager {
  constructor() {
    this.available = storageAvailable();
    this.data = createDefaultSave();
    this._saveTimer = null;
    this._listeners = new Map(); // evento -> Set<callback>
    this.load();

    // Garante gravação quando o app vai para segundo plano / é fechado (iOS)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.saveNow();
      });
      window.addEventListener('pagehide', () => this.saveNow());
    }
  }

  /* ------------------------------------------------------------------
     Eventos simples: 'crystals', 'records', 'skins', 'settings', 'stats',
     'reset', 'loaded', 'error'
     ------------------------------------------------------------------ */
  on(event, cb) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(cb);
    return () => this.off(event, cb); // retorna função para remover
  }

  off(event, cb) {
    this._listeners.get(event)?.delete(cb);
  }

  _emit(event, payload) {
    this._listeners.get(event)?.forEach((cb) => {
      try { cb(payload); } catch (e) { console.error(`[SaveManager] listener '${event}':`, e); }
    });
  }

  /* ------------------------------------------------------------------
     Carregar / Salvar
     ------------------------------------------------------------------ */
  load() {
    if (!this.available) {
      console.warn('[SaveManager] localStorage indisponível — progresso apenas em memória.');
      this._emit('error', { type: 'unavailable' });
      return this.data;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.data = this._sanitize(this._migrate(parsed));
      }
    } catch (e) {
      console.error('[SaveManager] Save corrompido, criando um novo.', e);
      // Guarda o save corrompido para eventual recuperação manual
      try { window.localStorage.setItem(`${STORAGE_KEY}_corrupt_${Date.now()}`, window.localStorage.getItem(STORAGE_KEY)); } catch (_) {}
      this.data = createDefaultSave();
      this._emit('error', { type: 'corrupt', error: e });
    }
    this._emit('loaded', this.data);
    return this.data;
  }

  /** Agenda gravação (debounce) para não escrever no disco a cada abate. */
  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), SAVE_DEBOUNCE_MS);
  }

  /** Grava imediatamente. Retorna true se gravou no localStorage. */
  saveNow() {
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    if (!this.available) return false;
    try {
      this.data.updatedAt = Date.now();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch (e) {
      console.error('[SaveManager] Falha ao salvar (armazenamento cheio?)', e);
      this._emit('error', { type: 'write', error: e });
      return false;
    }
  }

  /** Converte saves de versões antigas para o formato atual. */
  _migrate(save) {
    let s = save || {};
    const from = Number(s.schemaVersion) || 0;
    // Exemplo para o futuro:
    // if (from < 2) { s.novoCampo = ...; }
    if (from !== SCHEMA_VERSION) s.schemaVersion = SCHEMA_VERSION;
    return deepMergeDefaults(s, createDefaultSave());
  }

  /** Corrige valores inválidos (evita NaN, negativos, skins inexistentes equipadas). */
  _sanitize(s) {
    s.crystals = clampInt(s.crystals);
    for (const d of DIFFICULTIES) s.records[d] = clampInt(s.records[d]);

    for (const cat of SKIN_CATEGORIES) {
      if (!Array.isArray(s.skins.owned[cat])) s.skins.owned[cat] = [];
      s.skins.owned[cat] = [...new Set(s.skins.owned[cat].filter((id) => typeof id === 'string'))];
      if (!s.skins.owned[cat].includes(DEFAULT_SKINS[cat])) s.skins.owned[cat].unshift(DEFAULT_SKINS[cat]);
      if (!s.skins.owned[cat].includes(s.skins.equipped[cat])) s.skins.equipped[cat] = DEFAULT_SKINS[cat];
    }

    if (!DIFFICULTIES.includes(s.settings.difficulty)) s.settings.difficulty = 'normal';
    if (typeof s.settings.map !== 'string' || !s.settings.map) s.settings.map = 'forest';
    if (!['low', 'medium', 'high'].includes(s.settings.quality)) s.settings.quality = 'medium';
    s.settings.gameSpeed = s.settings.gameSpeed === 2 ? 2 : 1;
    s.settings.sound = !!s.settings.sound;
    s.settings.haptics = !!s.settings.haptics;
    s.settings.showFps = !!s.settings.showFps;

    for (const k of Object.keys(s.stats)) s.stats[k] = clampInt(s.stats[k]);
    return s;
  }

  /* ------------------------------------------------------------------
     Cristais (moeda permanente)
     ------------------------------------------------------------------ */
  get crystals() { return this.data.crystals; }

  addCrystals(amount) {
    const n = clampInt(amount);
    if (n <= 0) return this.data.crystals;
    this.data.crystals += n;
    this.data.stats.totalCrystalsEarned += n;
    this.save();
    this._emit('crystals', this.data.crystals);
    return this.data.crystals;
  }

  canAfford(amount) { return this.data.crystals >= clampInt(amount); }

  /** Gasta cristais. Retorna false (sem alterar nada) se não houver saldo. */
  spendCrystals(amount) {
    const n = clampInt(amount);
    if (this.data.crystals < n) return false;
    this.data.crystals -= n;
    this.save();
    this._emit('crystals', this.data.crystals);
    return true;
  }

  /* ------------------------------------------------------------------
     Recordes de hordas
     ------------------------------------------------------------------ */
  getRecord(difficulty = this.data.settings.difficulty) {
    return this.data.records[difficulty] ?? 0;
  }

  getBestRecord() {
    return Math.max(...DIFFICULTIES.map((d) => this.data.records[d]));
  }

  /**
   * Registra a horda alcançada. Retorna { isNewRecord, previous, current }.
   * A recompensa em cristais por recorde é decidida pelo Economy.js.
   */
  submitWave(wave, difficulty = this.data.settings.difficulty) {
    const w = clampInt(wave);
    const previous = this.getRecord(difficulty);
    const isNewRecord = w > previous;
    if (isNewRecord) {
      this.data.records[difficulty] = w;
      this.save();
      this._emit('records', { difficulty, wave: w, previous });
    }
    return { isNewRecord, previous, current: Math.max(w, previous) };
  }

  /* ------------------------------------------------------------------
     Skins
     ------------------------------------------------------------------ */
  _checkCategory(category) {
    if (!SKIN_CATEGORIES.includes(category)) throw new Error(`[SaveManager] Categoria de skin inválida: ${category}`);
  }

  ownsSkin(category, skinId) {
    this._checkCategory(category);
    return this.data.skins.owned[category].includes(skinId);
  }

  getOwnedSkins(category) {
    this._checkCategory(category);
    return [...this.data.skins.owned[category]];
  }

  getEquippedSkin(category) {
    this._checkCategory(category);
    return this.data.skins.equipped[category];
  }

  /**
   * Compra uma skin. Retorna:
   *  'bought' | 'already_owned' | 'insufficient'
   */
  buySkin(category, skinId, price) {
    this._checkCategory(category);
    if (this.ownsSkin(category, skinId)) return 'already_owned';
    if (!this.spendCrystals(price)) return 'insufficient';
    this.data.skins.owned[category].push(skinId);
    this.save();
    this._emit('skins', { action: 'buy', category, skinId });
    return 'bought';
  }

  /** Equipa uma skin já comprada. Retorna true se equipou. */
  equipSkin(category, skinId) {
    this._checkCategory(category);
    if (!this.ownsSkin(category, skinId)) return false;
    this.data.skins.equipped[category] = skinId;
    this.save();
    this._emit('skins', { action: 'equip', category, skinId });
    return true;
  }

  /* ------------------------------------------------------------------
     Configurações
     ------------------------------------------------------------------ */
  getSetting(key) { return this.data.settings[key]; }

  getSettings() { return { ...this.data.settings }; }

  setSetting(key, value) {
    if (!(key in this.data.settings)) {
      console.warn(`[SaveManager] Configuração desconhecida: ${key}`);
      return;
    }
    this.data.settings[key] = value;
    this._sanitize(this.data);
    this.save();
    this._emit('settings', { key, value: this.data.settings[key] });
  }

  /* ------------------------------------------------------------------
     Estatísticas
     ------------------------------------------------------------------ */
  getStats() { return { ...this.data.stats }; }

  /** Soma valores às estatísticas. Ex.: addStats({ totalKills: 12, bossesKilled: 1 }) */
  addStats(partial) {
    for (const [k, v] of Object.entries(partial || {})) {
      if (k in this.data.stats) this.data.stats[k] += clampInt(v);
    }
    this.save();
    this._emit('stats', this.getStats());
  }

  /* ------------------------------------------------------------------
     Backup (exportar/importar) — útil para trocar entre Safari e app instalado
     ------------------------------------------------------------------ */
  exportBackup() {
    this.saveNow();
    return JSON.stringify({ app: 'hordaTD', exportedAt: Date.now(), save: this.data }, null, 2);
  }

  /** Baixa o backup como arquivo .json (no iOS abre a folha de compartilhar/salvar). */
  downloadBackup() {
    const blob = new Blob([this.exportBackup()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `horda-td-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** Importa um backup (string JSON). Retorna true se deu certo. */
  importBackup(json) {
    try {
      const parsed = typeof json === 'string' ? JSON.parse(json) : json;
      const incoming = parsed?.app === 'hordaTD' ? parsed.save : parsed;
      if (!incoming || typeof incoming !== 'object') throw new Error('Formato inválido');
      this.data = this._sanitize(this._migrate(incoming));
      this.saveNow();
      this._emit('loaded', this.data);
      this._emit('crystals', this.data.crystals);
      this._emit('skins', { action: 'import' });
      return true;
    } catch (e) {
      console.error('[SaveManager] Falha ao importar backup', e);
      this._emit('error', { type: 'import', error: e });
      return false;
    }
  }

  /** Lê um File (de <input type="file">) e importa. */
  async importBackupFile(file) {
    if (!file) return false;
    const text = await file.text();
    return this.importBackup(text);
  }

  /* ------------------------------------------------------------------
     Reset
     ------------------------------------------------------------------ */
  reset() {
    this.data = createDefaultSave();
    this.saveNow();
    this._emit('reset', this.data);
    this._emit('crystals', this.data.crystals);
  }
}

/** Instância única compartilhada por todo o jogo. */
export const saveManager = new SaveManager();

// Acesso pelo console do Safari (Web Inspector) para depuração
if (typeof window !== 'undefined') window.__saveManager = saveManager;

export default saveManager;
