// Apex Valley GP — synthesized sound (no audio files): a two-oscillator engine
// whose pitch follows road speed, tyre squeal from lateral slip, thuds for
// scrapes and bumps, countdown beeps and a finish jingle. Everything is
// created lazily on the first user gesture and fails silent where WebAudio
// is unavailable.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
  }

  /** Create the context and the always-on engine/skid voices. Safe to call often. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const ctx = this.ctx;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      const sub = ctx.createOscillator();
      sub.type = 'square';
      sub.frequency.value = 30;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.5;
      this.engineOsc.connect(filter);
      sub.connect(subGain);
      subGain.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
      sub.start();
      this.engineSub = sub;

      // Looped noise through a bandpass for tyre squeal.
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 950;
      band.Q.value = 1.4;
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      src.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(ctx.destination);
      src.start();
      this.noiseBuffer = noise;
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.engineGain) {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      this.skidGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return this.muted;
  }

  /** Per-frame engine/skid update. speed01 = |speed| / top speed. */
  update(speed01, slip, offRoad) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speed01 * 185;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.05 + speed01 * 0.05, t, 0.08);
    const skid = Math.min(0.16, Math.max(0, (slip - 55) / 500)) + (offRoad ? 0.02 : 0);
    this.skidGain.gain.setTargetAtTime(skid, t, 0.05);
  }

  /** Short square-wave beep (countdown, UI). */
  beep(freq = 440, dur = 0.12, gain = 0.12) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  /** Noise burst for wall scrapes and car bumps. */
  thud(strength = 0.2) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(strength, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 700;
    src.connect(low);
    low.connect(g);
    g.connect(ctx.destination);
    src.start();
    src.stop(ctx.currentTime + 0.2);
  }

  /** Three-note finish jingle. */
  jingle() {
    [523, 659, 784].forEach((f, i) => setTimeout(() => this.beep(f, 0.22, 0.1), i * 140));
  }
}
