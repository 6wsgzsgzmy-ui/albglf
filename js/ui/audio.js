// Sons synthétisés en direct (WebAudio) : aucun fichier, fonctionne hors ligne.
export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.amb = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.8 : 0;
  }

  env(g, t0, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  tone(freq, dur, type = 'sine', vol = 0.2, when = 0, glide = 0) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * glide), t0 + dur);
    this.env(g, t0, 0.004, vol, dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  burst(dur, filter, freq, vol = 0.3, when = 0, q = 1, sweepTo = 0, attack = 0.003) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t0);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g, t0, attack, vol, dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t0, Math.random() * 1.5);
    s.stop(t0 + dur + attack + 0.05);
  }

  play(name, k = 1) {
    if (!this.ctx || !this.enabled) return;
    switch (name) {
      case 'tick': this.tone(880, 0.05, 'sine', 0.08); break;
      case 'ui': this.tone(660, 0.06, 'triangle', 0.08); this.tone(990, 0.06, 'triangle', 0.06, 0.04); break;
      case 'meter': this.tone(520, 0.05, 'square', 0.03); break;
      case 'swing': this.burst(0.28, 'bandpass', 300, 0.25 * k, 0, 1.2, 2600, 0.12); break;
      case 'wood':
        this.burst(0.03, 'highpass', 3000, 0.5 * k);
        this.tone(1900, 0.16, 'sine', 0.12 * k, 0.002, 0.8);
        this.tone(160, 0.09, 'sine', 0.35 * k, 0, 0.5);
        break;
      case 'iron':
        this.burst(0.025, 'highpass', 2200, 0.45 * k);
        this.tone(230, 0.08, 'triangle', 0.3 * k, 0, 0.6);
        this.burst(0.08, 'bandpass', 1200, 0.15 * k, 0.01, 2);
        break;
      case 'putt':
        this.tone(950, 0.06, 'sine', 0.18 * k);
        this.burst(0.02, 'lowpass', 1500, 0.2 * k);
        break;
      case 'land': this.burst(0.07, 'lowpass', 500, Math.min(0.35, 0.08 + 0.02 * k)); break;
      case 'green': this.burst(0.05, 'lowpass', 900, Math.min(0.25, 0.06 + 0.015 * k)); break;
      case 'sand': this.burst(0.22, 'lowpass', 900, 0.25, 0, 0.7, 300, 0.01); break;
      case 'tree': this.tone(320, 0.08, 'triangle', 0.25, 0, 0.6); this.burst(0.12, 'bandpass', 2500, 0.15, 0.01, 0.6); break;
      case 'pin': this.tone(2400, 0.4, 'sine', 0.15); this.tone(3600, 0.25, 'sine', 0.06); break;
      case 'lip': this.tone(1500, 0.05, 'triangle', 0.1); this.tone(1100, 0.05, 'triangle', 0.08, 0.06); break;
      case 'cup':
        for (let i = 0; i < 3; i++) this.tone(1300 - i * 180, 0.05, 'triangle', 0.18 - i * 0.04, i * 0.07);
        this.tone(140, 0.2, 'sine', 0.3, 0.22, 0.7);
        break;
      case 'splash': this.burst(0.7, 'lowpass', 2500, 0.45, 0, 0.8, 250, 0.01); this.burst(0.3, 'highpass', 3000, 0.1, 0.05); break;
      case 'applause': {
        const n = Math.round(60 * k);
        for (let i = 0; i < n; i++) this.burst(0.03, 'bandpass', 1800 + Math.random() * 2500, 0.05 + Math.random() * 0.06, Math.random() * 2.4 * Math.min(1.4, k), 2.5);
        this.burst(2.6 * Math.min(1.3, k), 'bandpass', 1500, 0.06, 0, 0.5, 900, 0.3);
        break;
      }
      case 'aww': this.burst(0.9, 'bandpass', 500, 0.1, 0, 3, 300, 0.15); break;
      case 'perfect': this.tone(880, 0.08, 'sine', 0.12); this.tone(1320, 0.12, 'sine', 0.12, 0.07); break;
      case 'error': this.tone(200, 0.15, 'sawtooth', 0.08, 0, 0.7); break;
      case 'coin': this.tone(1320, 0.07, 'square', 0.06); this.tone(1760, 0.12, 'square', 0.06, 0.06); break;
      default: break;
    }
  }

  // Ambiance : vent + oiseaux (+ vagues en bord de mer)
  ambient(theme, wind) {
    if (!this.ctx) return;
    this.stopAmbient();
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = this.enabled ? 1 : 0;
    out.connect(this.master);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 250 + wind * 45;
    const g = ctx.createGain();
    g.gain.value = 0.015 + wind * 0.006;
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 0.13;
    lg.gain.value = g.gain.value * 0.6;
    lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(out);
    src.start();
    lfo.start();
    const nodes = [src, lfo];
    if (theme.coast) {
      const s2 = ctx.createBufferSource();
      s2.buffer = this.noise; s2.loop = true;
      const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 420;
      const g2 = ctx.createGain(); g2.gain.value = 0.02;
      const l2 = ctx.createOscillator(); l2.frequency.value = 0.09;
      const lg2 = ctx.createGain(); lg2.gain.value = 0.018;
      l2.connect(lg2).connect(g2.gain);
      s2.connect(f2).connect(g2).connect(out);
      s2.start(); l2.start();
      nodes.push(s2, l2);
    }
    const birds = setInterval(() => {
      if (!this.enabled || document.hidden) return;
      if (Math.random() < 0.5) return;
      const base = 2600 + Math.random() * 2200;
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const t0 = ctx.currentTime + i * 0.11;
        const o = ctx.createOscillator();
        const gg = ctx.createGain();
        o.frequency.setValueAtTime(base, t0);
        o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.3), t0 + 0.05);
        o.frequency.exponentialRampToValueAtTime(base * 0.9, t0 + 0.09);
        gg.gain.setValueAtTime(0.0001, t0);
        gg.gain.exponentialRampToValueAtTime(0.018, t0 + 0.01);
        gg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
        o.connect(gg).connect(out);
        o.start(t0);
        o.stop(t0 + 0.12);
      }
    }, 2600);
    this.amb = { out, nodes, birds };
  }

  stopAmbient() {
    if (!this.amb) return;
    clearInterval(this.amb.birds);
    for (const n of this.amb.nodes) { try { n.stop(); } catch (e) { /* */ } }
    this.amb.out.disconnect();
    this.amb = null;
  }
}
