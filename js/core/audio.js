// Every sound is synthesised here, including the original background tune.
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.sound = true;
    this.music = true;
    this.engineType = null;
  }

  // Must be called from a user gesture (iOS).
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);
    this.mus = c.createGain();
    this.mus.gain.value = 0.16;
    this.mus.connect(this.master);

    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.rainGain = this.loopNoise('highpass', 900, 0);
    this.cityGain = this.loopNoise('lowpass', 320, 0.09);
    this.waterGain = this.loopNoise('bandpass', 500, 0);

    // engine: two detuned oscillators through a filter, pulsed by an LFO
    this.engFilter = c.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engGain = c.createGain();
    this.engGain.gain.value = 0;
    this.engA = c.createOscillator();
    this.engB = c.createOscillator();
    this.engA.type = 'sawtooth';
    this.engB.type = 'square';
    this.lfo = c.createOscillator();
    this.lfoGain = c.createGain();
    this.lfo.connect(this.lfoGain).connect(this.engGain.gain);
    this.engA.connect(this.engFilter);
    this.engB.connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.sfx);
    this.engA.start(); this.engB.start(); this.lfo.start();

    this.setEnabled(this.sound, this.music);
    this.step = 0;
    this.nextNote = c.currentTime + 0.2;
    this.timer = setInterval(() => this.sequence(), 60);
    document.addEventListener('visibilitychange', () => (document.hidden ? c.suspend() : c.resume()));
  }

  setEnabled(sound, music) {
    this.sound = sound; this.music = music;
    if (!this.ctx) return;
    this.sfx.gain.value = sound ? 1 : 0;
    this.mus.gain.value = music ? 0.16 : 0;
  }

  loopNoise(type, freq, vol) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfx);
    src.start(0, Math.random());
    return g;
  }

  ambience(rain, water) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rain * 0.22, t, 0.5);
    this.waterGain.gain.setTargetAtTime(water * 0.3, t, 0.5);
  }

  engine(type, speed01, throttle) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // [base Hz, rev range, volume, filter Hz, pulse Hz]
    const P = {
      cng: [52, 90, 0.11, 700, 17], bike: [70, 190, 0.09, 1300, 26], saloon: [45, 130, 0.08, 800, 34],
      royce: [32, 80, 0.055, 420, 40], ferrari: [62, 360, 0.085, 2600, 48], bus: [30, 60, 0.12, 400, 14],
    }[type];
    if (!P) { this.engGain.gain.setTargetAtTime(0, t, 0.05); this.lfoGain.gain.setTargetAtTime(0, t, 0.05); return; }
    const [base, range, vol, cut, pulse] = P;
    const gear = type === 'cng' || type === 'bus' ? speed01 : (speed01 * 3.2) % 1 * 0.6 + speed01 * 0.4;
    const f = base + range * gear + throttle * 12;
    this.engA.frequency.setTargetAtTime(f, t, 0.06);
    this.engB.frequency.setTargetAtTime(f * 0.503, t, 0.06);
    this.engFilter.frequency.setTargetAtTime(cut * (0.6 + throttle * 0.8), t, 0.1);
    this.lfo.frequency.setTargetAtTime(pulse * (1 + speed01), t, 0.1);
    const v = vol * (0.55 + 0.45 * throttle);
    this.engGain.gain.setTargetAtTime(v, t, 0.08);
    this.lfoGain.gain.setTargetAtTime(v * 0.45, t, 0.08);
  }

  tone(freq, dur, { type = 'sine', vol = 0.2, at = 0, slide = 0, out } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out || this.sfx);
    o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, freq, vol, at = 0, out) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out || this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  horn(type, dist = 0) {
    const v = 0.16 / (1 + dist * 0.08);
    if (type === 'rickshaw') {
      for (let i = 0; i < 3; i++) { this.tone(2100, 0.18, { vol: v * 0.7, at: i * 0.09 }); this.tone(2780, 0.14, { vol: v * 0.4, at: i * 0.09 }); }
      return;
    }
    const notes = { cng: [620, 660], bike: [520, 540], bus: [220, 277], saloon: [400, 500], royce: [262, 330], ferrari: [480, 610] }[type] || [440, 550];
    for (const f of notes) this.tone(f, 0.35, { type: 'square', vol: v * 0.45 });
  }

  coin() { this.tone(988, 0.12, { type: 'triangle' }); this.tone(1319, 0.3, { type: 'triangle', at: 0.09 }); }
  fail() { this.tone(330, 0.3, { type: 'sawtooth', vol: 0.12 }); this.tone(233, 0.5, { type: 'sawtooth', vol: 0.12, at: 0.25 }); }
  win() { [523, 587, 698, 784, 1047].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', at: i * 0.11 })); }
  thud(force) { this.noise(0.22, 140, Math.min(0.7, force * 0.06)); }
  splash() { this.noise(0.4, 1200, 0.18); }
  bat() { this.noise(0.05, 900, 0.3); }
  thunder() { this.noise(2.6, 90, 0.9); this.noise(1.4, 200, 0.4, 0.3); }

  // Original tune: a slow pentatonic phrase over a drone with a soft hand-drum pattern.
  sequence() {
    const c = this.ctx;
    if (!c || c.state !== 'running' || !this.music) { if (c) this.nextNote = c.currentTime + 0.1; return; }
    const scale = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99];
    const phrases = [
      [0, -1, 2, 3, -1, 4, 3, -1], [2, -1, 1, 0, -1, -1, 3, -1],
      [4, 5, -1, 4, 3, -1, 2, -1], [1, -1, 2, -1, 0, -1, -1, -1],
      [5, -1, 6, 5, -1, 4, -1, 3], [4, -1, 3, 2, -1, 1, 0, -1],
    ];
    while (this.nextNote < c.currentTime + 0.25) {
      const s = this.step, at = this.nextNote - c.currentTime;
      const phrase = phrases[Math.floor(s / 8) % phrases.length];
      const n = phrase[s % 8];
      const rest = Math.floor(s / 48) % 3 === 2;   // leave space between verses
      if (n >= 0 && !rest) {
        this.tone(scale[n], 0.55, { type: 'triangle', vol: 0.3, at, out: this.mus });
        this.tone(scale[n] * 2.005, 0.3, { vol: 0.06, at, out: this.mus });
      }
      if (s % 8 === 0) { this.tone(146.83, 2.2, { vol: 0.22, at, out: this.mus }); this.tone(220, 2.2, { vol: 0.1, at, out: this.mus }); }
      if (s % 4 === 0) this.tone(130, 0.18, { vol: 0.35, at, slide: -60, out: this.mus });
      if (s % 4 === 2 || s % 8 === 7) this.noise(0.06, 2400, 0.12, at, this.mus);
      this.step++;
      this.nextNote += 0.27;
    }
  }
}
