// Klänge der Oberfläche und der Wertung, synthetisch wie die Aufprallgeräusche (keine Dateien).
// Nutzt den AudioContext von DiceAudio, damit Stummschalten und Freigabe an einer Stelle bleiben.
const PENTA = [0, 2, 4, 7, 9]; // Dur-Pentatonik: Jede Tonfolge klingt stimmig, egal wie viele Boni kommen

export class GameSounds {
  constructor(audio) { this.audio = audio; }

  get ready() { return this.audio.enabled && this.audio.ctx?.state === 'running'; }

  /** @param {number} f Frequenz in Hz */
  _note(f, { at = 0, dur = 0.18, vol = 0.2, type = 'sine', to = f } = {}) {
    const { ctx, master } = this.audio;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _hiss({ at = 0, dur = 0.25, vol = 0.2, freq = 5000, q = 0.7 } = {}) {
    const { ctx, master, noise } = this.audio;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  /** Ton Nummer n einer steigenden Leiter (ab c″, höchstens drei Oktaven). */
  scale(n) { const k = Math.min(n, 14); return 523.25 * 2 ** ((PENTA[k % 5] + 12 * Math.floor(k / 5)) / 12); }

  /** Ein Wertungsschritt; kind wie in scoring.js, n = wievielter Schritt. */
  step(kind, n) {
    if (!this.ready) return;
    const f = this.scale(n);
    this._note(f, { dur: 0.22, vol: 0.2 });
    this._note(f * 4, { dur: 0.05, vol: 0.06 });      // Anschlag wie bei einem Marimbaphon
    if (kind === 'mult') this._note(f * 1.5, { at: 0.03, dur: 0.24, vol: 0.12, type: 'triangle' });
    if (kind === 'xmult') { this._note(f / 2, { dur: 0.35, vol: 0.2, type: 'triangle' }); this._note(f * 1.5, { at: 0.05, dur: 0.3, vol: 0.14, type: 'triangle' }); this._hiss({ dur: 0.18, vol: 0.12 }); }
    if (kind === 'coins') this.coin();
  }

  coin() {
    if (!this.ready) return;
    this._note(1318.5, { dur: 0.08, vol: 0.12, type: 'triangle' });
    this._note(1975.5, { at: 0.07, dur: 0.28, vol: 0.12, type: 'triangle' });
  }

  /** Endsumme; tier 0 (klein) … 3 (riesig). */
  total(tier) {
    if (!this.ready) return;
    this._note(150, { to: 50, dur: 0.35, vol: 0.35 + tier * 0.12 });
    [0, 4, 7, 12, 16].slice(0, 2 + tier).forEach((s, i) => this._note(523.25 * 2 ** (s / 12), { at: i * 0.035, dur: 0.5 + tier * 0.15, vol: 0.13, type: 'triangle' }));
    if (tier >= 2) this._hiss({ dur: 0.6 + tier * 0.15, vol: 0.12, freq: 7000 });
  }

  win() {
    if (!this.ready) return;
    [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => this._note(392 * 2 ** (s / 12), { at: i * 0.09, dur: 0.35, vol: 0.15, type: 'triangle' }));
  }

  lose() {
    if (!this.ready) return;
    [0, -2, -5, -9].forEach((s, i) => this._note(330 * 2 ** (s / 12), { at: i * 0.17, dur: 0.4, vol: 0.15, type: 'triangle' }));
  }

  boss() {
    if (!this.ready) return;
    this._note(82.4, { to: 77.8, dur: 1.3, vol: 0.28, type: 'sawtooth' });
    this._note(123.5, { to: 110, dur: 1.2, vol: 0.16, type: 'triangle' });
    this._note(65.4, { at: 0.02, to: 40, dur: 0.5, vol: 0.5 });
  }

  shatter() {
    if (!this.ready) return;
    this._hiss({ dur: 0.35, vol: 0.35, freq: 6500, q: 1.5 });
    [2637, 3520, 4186].forEach((f, i) => this._note(f, { at: i * 0.04, dur: 0.2, vol: 0.07 }));
  }
}
