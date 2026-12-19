// Synthesized impact sounds (Web Audio, no sound files).
// Volume and timbre depend on impact strength and material.
export class DiceAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.last = 0;
  }

  /** Must be called once from a user gesture (browser requirement). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate * 0.2);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /** @param {{strength:number, kind:'die'|'floor'|'wall'}} imp  strength = change in velocity in cm/s */
  impact({ strength, kind }) {
    const ctx = this.ctx;
    if (!this.enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.last < 0.012) return;
    this.last = now;
    const vol = Math.min(1, Math.max(0.03, Math.log10(strength / 6) * 0.5));
    const preset = {
      die: { freq: 3400 + Math.random() * 1400, q: 2.2, decay: 0.035, tone: 2600 + Math.random() * 900, toneVol: 0.35, gain: 0.9 },
      floor: { freq: 700 + Math.random() * 300, q: 0.8, decay: 0.05, tone: 180, toneVol: 0.25, gain: 0.55 },
      wall: { freq: 1100 + Math.random() * 300, q: 3.5, decay: 0.07, tone: 320 + Math.random() * 60, toneVol: 0.5, gain: 0.8 },
    }[kind] ?? { freq: 1500, q: 1, decay: 0.04, tone: 600, toneVol: 0.2, gain: 0.6 };

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = preset.freq;
    bp.Q.value = preset.q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * preset.gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + preset.decay);
    src.connect(bp).connect(g).connect(this.master);
    src.start(now, Math.random() * 0.1, preset.decay + 0.02);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(preset.tone, now);
    osc.frequency.exponentialRampToValueAtTime(preset.tone * 0.7, now + preset.decay * 1.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(vol * preset.toneVol * preset.gain, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + preset.decay * 1.5);
    osc.connect(og).connect(this.master);
    osc.start(now);
    osc.stop(now + preset.decay * 1.5 + 0.02);
  }
}
