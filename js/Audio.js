/* =====================================================================
   HORDA DEFENSE 3D — js/Audio.js
   Sons 100% sintetizados com Web Audio API (nenhum arquivo de áudio).
   No iOS o áudio só toca depois do primeiro toque do usuário:
   chame audio.unlock() dentro de um evento de toque.

   Também inclui haptic(): vibração leve. No iPhone usa o truque do
   <input type="checkbox" switch> (Safari 18+), pois navigator.vibrate
   não existe no iOS.
   ===================================================================== */

export class AudioManager {
  constructor() {
    this.enabled = true;
    this.hapticsEnabled = true;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this._last = {};
  }

  /** Cria/retoma o AudioContext. Precisa ser chamado num gesto do usuário. */
  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);

      // 1 segundo de ruído branco reutilizado em explosões/tiros
      const len = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Buffer silencioso: "destrava" o áudio no iOS
      const src = this.ctx.createBufferSource();
      src.buffer = this.ctx.createBuffer(1, 1, 22050);
      src.connect(this.ctx.destination);
      src.start(0);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setEnabled(v) { this.enabled = !!v; }

  /** Evita tocar o mesmo som muitas vezes por segundo (dezenas de bots atirando). */
  _ok(name, minGap) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return false;
    const t = this.ctx.currentTime;
    if (t - (this._last[name] ?? -1) < minGap) return false;
    this._last[name] = t;
    return true;
  }

  _tone({ type = 'square', f0 = 440, f1 = f0, dur = 0.1, vol = 0.1, delay = 0, attack = 0.005 }) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise({ dur = 0.3, vol = 0.3, type = 'lowpass', f0 = 2000, f1 = 200, q = 1, delay = 0 }) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  /** Toca um efeito sonoro pelo nome. */
  play(name) {
    switch (name) {
      case 'shoot':
        if (this._ok(name, 0.06)) this._tone({ type: 'square', f0: 900, f1: 420, dur: 0.05, vol: 0.05 });
        break;
      case 'sniper':
        if (this._ok(name, 0.1)) {
          this._noise({ dur: 0.12, vol: 0.25, type: 'highpass', f0: 3000, f1: 1200 });
          this._tone({ type: 'sawtooth', f0: 260, f1: 60, dur: 0.22, vol: 0.12 });
        }
        break;
      case 'launch':
        if (this._ok(name, 0.1)) this._tone({ type: 'sine', f0: 220, f1: 90, dur: 0.18, vol: 0.15 });
        break;
      case 'explosion':
        if (this._ok(name, 0.07)) {
          this._noise({ dur: 0.5, vol: 0.45, f0: 1400, f1: 90 });
          this._tone({ type: 'sine', f0: 110, f1: 40, dur: 0.35, vol: 0.25 });
        }
        break;
      case 'kill':
        if (this._ok(name, 0.04)) this._tone({ type: 'triangle', f0: 520, f1: 240, dur: 0.07, vol: 0.06 });
        break;
      case 'coin':
        if (this._ok(name, 0.05)) {
          this._tone({ type: 'sine', f0: 1320, f1: 1320, dur: 0.06, vol: 0.08 });
          this._tone({ type: 'sine', f0: 1760, f1: 1760, dur: 0.12, vol: 0.08, delay: 0.06 });
        }
        break;
      case 'build':
        if (this._ok(name, 0.05)) {
          this._tone({ type: 'square', f0: 300, f1: 600, dur: 0.12, vol: 0.1 });
          this._noise({ dur: 0.15, vol: 0.15, f0: 800, f1: 200 });
        }
        break;
      case 'upgrade':
        if (this._ok(name, 0.05)) {
          [523, 659, 784, 1046].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.12, vol: 0.09, delay: i * 0.06 }));
        }
        break;
      case 'sell':
        if (this._ok(name, 0.05)) this._tone({ type: 'triangle', f0: 800, f1: 300, dur: 0.18, vol: 0.09 });
        break;
      case 'wave':
        if (this._ok(name, 0.3)) {
          this._tone({ type: 'sawtooth', f0: 220, f1: 440, dur: 0.35, vol: 0.12 });
          this._tone({ type: 'sawtooth', f0: 330, f1: 660, dur: 0.35, vol: 0.08, delay: 0.12 });
        }
        break;
      case 'boss':
        if (this._ok(name, 1)) {
          this._tone({ type: 'sawtooth', f0: 90, f1: 55, dur: 1.4, vol: 0.3, attack: 0.1 });
          this._tone({ type: 'square', f0: 135, f1: 80, dur: 1.4, vol: 0.12, attack: 0.1, delay: 0.1 });
        }
        break;
      case 'baseHit':
        if (this._ok(name, 0.15)) this._tone({ type: 'triangle', f0: 160, f1: 55, dur: 0.25, vol: 0.2 });
        break;
      case 'meteor':
        if (this._ok(name, 0.2)) this._noise({ dur: 0.75, vol: 0.35, type: 'bandpass', f0: 3000, f1: 200, q: 2 });
        break;
      case 'stasis':
        if (this._ok(name, 0.2)) {
          this._tone({ type: 'sine', f0: 1600, f1: 300, dur: 0.7, vol: 0.15 });
          this._tone({ type: 'sine', f0: 2400, f1: 500, dur: 0.6, vol: 0.06, delay: 0.05 });
        }
        break;
      case 'overdrive':
        if (this._ok(name, 0.2)) this._tone({ type: 'square', f0: 180, f1: 900, dur: 0.5, vol: 0.12 });
        break;
      case 'waveClear':
        if (this._ok(name, 0.3)) [659, 784, 988].forEach((f, i) => this._tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.1, delay: i * 0.09 }));
        break;
      case 'gameover':
        if (this._ok(name, 1)) {
          this._tone({ type: 'sawtooth', f0: 400, f1: 70, dur: 1.6, vol: 0.2, attack: 0.05 });
          this._noise({ dur: 1.2, vol: 0.3, f0: 900, f1: 60 });
        }
        break;
      case 'click':
        if (this._ok(name, 0.03)) this._tone({ type: 'sine', f0: 660, f1: 660, dur: 0.035, vol: 0.06 });
        break;
      case 'error':
        if (this._ok(name, 0.15)) this._tone({ type: 'square', f0: 170, f1: 140, dur: 0.14, vol: 0.08 });
        break;
      default:
        break;
    }
  }

  /** Vibração curta (no iPhone: truque do switch do Safari 18+). */
  haptic() {
    if (!this.hapticsEnabled) return;
    try {
      if (navigator.vibrate) { navigator.vibrate(12); return; }
      if (!this._hapticLabel) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('switch', '');
        label.appendChild(input);
        label.style.display = 'none';
        document.body.appendChild(label);
        this._hapticLabel = label;
      }
      this._hapticLabel.click();
    } catch (_) { /* sem suporte: ignora */ }
  }
}

export const audio = new AudioManager();
export default audio;
