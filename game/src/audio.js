// WebAudio engine sounds: synthesized, no audio files, no network.
// Engine hum follows speed, skid noise follows drift, plus countdown beeps and a finish jingle.

export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skid = null;
    this.skidGain = null;
    this.started = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: two detuned sawtooths through a low-pass filter.
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 2;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc1.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc1.start();
    this.engineOsc2.start();
    // Skid: looped filtered noise.
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skid = this.ctx.createBufferSource();
    this.skid.buffer = buf;
    this.skid.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.8;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skid.connect(bp);
    bp.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    this.skid.start();
    this.started = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.ctx.suspend();
    if (!m && this.ctx) this.ctx.resume();
  }

  // Called every frame while racing: speed 0..1, drifting bool, nitro bool.
  update(speedNorm, drifting, nitro, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + speedNorm * 165 + (nitro ? 28 : 0);
    this.engineOsc1.frequency.setTargetAtTime(rpm, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.06);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speedNorm * 0.06 : 0.0, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, t, 0.08);
  }

  beep(freq, dur, when = 0, type = 'sine', vol = 0.16) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  countdown() {
    this.beep(440, 0.16, 0, 'square', 0.1);
    this.beep(440, 0.16, 0.7, 'square', 0.1);
    this.beep(440, 0.16, 1.4, 'square', 0.1);
    this.beep(880, 0.4, 2.1, 'square', 0.14);
  }

  finishJingle() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.22, i * 0.14, 'triangle', 0.18));
  }

  stopEngine() {
    if (!this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    this.skidGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }
}
