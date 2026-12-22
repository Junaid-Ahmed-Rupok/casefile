// CASEFILE — audio manager. Every sound is synthesised with the Web Audio API.
export class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.scene = 'silent';
    this.layers = {};
    settings.addEventListener('change', () => this.applyVolumes());
  }

  // Called on the first click, tap or key press.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.connect(c.destination);
    this.music = c.createGain(); this.music.connect(this.master);
    this.fx = c.createGain(); this.fx.connect(this.master);
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * .1848) * .2; }
    this.applyVolumes();
    const s = this.scene; this.scene = 'silent'; this.setScene(s);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.get('mute') ? 0 : 1, t, .05);
    this.music.gain.setTargetAtTime(s.get('music') * .55, t, .1);
    this.fx.gain.setTargetAtTime(s.get('effects') * .8, t, .05);
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  noiseSource() { const n = this.ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; return n; }

  // ---------- Ambient layers ----------
  setScene(scene) {
    if (scene === this.scene) return;
    this.scene = scene;
    if (!this.ctx) return;
    const want = { menu: ['rain', 'score'], case: ['rainSoft', 'score'], interrogation: ['room', 'scoreLow'], silent: [] }[scene] || [];
    for (const k of Object.keys(this.layers)) if (!want.includes(k)) this.stopLayer(k);
    for (const k of want) if (!this.layers[k]) this.layers[k] = this['make_' + k]();
  }
  stopLayer(k) {
    const l = this.layers[k]; delete this.layers[k];
    if (!l) return;
    const t = this.ctx.currentTime;
    l.gain.gain.cancelScheduledValues(t); l.gain.gain.setTargetAtTime(0, t, .6);
    setTimeout(() => { l.stop(); l.gain.disconnect(); }, 2500);
  }
  fadeIn(g, v) { g.gain.value = 0; g.gain.setTargetAtTime(v, this.ctx.currentTime, 1.2); }

  make_rain(level = .5) {
    const c = this.ctx, g = c.createGain(); g.connect(this.music);
    const n = this.noiseSource(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350;
    n.connect(hp); hp.connect(f); f.connect(g); n.start();
    const lfo = c.createOscillator(); const lg = c.createGain(); lfo.frequency.value = .07; lg.gain.value = 500; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    this.fadeIn(g, level);
    let alive = true;
    const drip = () => { if (!alive || !this.ctx) return; this.blip(1800 + Math.random() * 2200, .02, .03 * level, 'sine', g); setTimeout(drip, 80 + Math.random() * 400); };
    drip();
    return { gain: g, stop: () => { alive = false; n.stop(); lfo.stop(); } };
  }
  make_rainSoft() { return this.make_rain(.22); }
  make_room() {
    const c = this.ctx, g = c.createGain(); g.connect(this.music);
    const hum = c.createOscillator(); hum.frequency.value = 50; const hg = c.createGain(); hg.gain.value = .05; hum.connect(hg); hg.connect(g); hum.start();
    const hum2 = c.createOscillator(); hum2.frequency.value = 100; const h2 = c.createGain(); h2.gain.value = .02; hum2.connect(h2); h2.connect(g); hum2.start();
    const n = this.noiseSource(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; const ng = c.createGain(); ng.gain.value = .5; n.connect(f); f.connect(ng); ng.connect(g); n.start();
    this.fadeIn(g, .6);
    return { gain: g, stop: () => { hum.stop(); hum2.stop(); n.stop(); } };
  }
  make_score(level = .35) {
    const c = this.ctx, g = c.createGain(); g.connect(this.music);
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900; filt.Q.value = 2; filt.connect(g);
    const chords = [[110, 130.81, 164.81], [98, 116.54, 146.83], [87.31, 110, 130.81], [82.41, 98, 123.47]];
    let i = 0, alive = true;
    const voices = [];
    const play = () => {
      if (!alive || !this.ctx) return;
      const t = c.currentTime, ch = chords[i++ % chords.length];
      for (const f of ch) for (const det of [-6, 5]) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(.05, t + 3); vg.gain.linearRampToValueAtTime(0, t + 9.5);
        o.connect(vg); vg.connect(filt); o.start(t); o.stop(t + 10); voices.push(o);
      }
      if (Math.random() < .7) { const note = ch[Math.floor(Math.random() * 3)] * 4; setTimeout(() => this.blip(note, 1.8, .035, 'triangle', g), 1500 + Math.random() * 3000); }
      setTimeout(play, 8000);
    };
    play();
    this.fadeIn(g, level);
    return { gain: g, stop: () => { alive = false; voices.forEach(o => { try { o.stop(); } catch (e) {} }); } };
  }
  make_scoreLow() { return this.make_score(.18); }

  // ---------- One-shot effects ----------
  blip(freq, dur, vol, type = 'sine', dest) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .005); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(dest || this.fx); o.start(t); o.stop(t + dur + .05);
  }
  noiseBurst(dur, vol, freq, q = 1, type = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, n = this.noiseSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.fx); n.start(t); n.stop(t + dur + .05);
  }
  play(name) {
    if (!this.ctx || this.settings.get('mute')) return;
    switch (name) {
      case 'button': this.blip(880, .05, .06, 'square'); break;
      case 'select': this.blip(660, .08, .08, 'triangle'); this.blip(990, .1, .05, 'sine'); break;
      case 'paper': this.noiseBurst(.18, .25, 2400, .7); break;
      case 'type': this.noiseBurst(.025, .05, 3500, 2, 'highpass'); break;
      case 'discover': this.blip(523.25, .2, .07, 'triangle'); setTimeout(() => this.blip(783.99, .3, .06, 'triangle'), 90); break;
      case 'thread': this.noiseBurst(.25, .15, 900, 3); this.blip(220, .25, .05, 'sine'); break;
      case 'wrong': this.blip(146.83, .35, .09, 'sawtooth'); this.blip(138.59, .35, .07, 'sawtooth'); break;
      case 'sting': { const c = this.ctx, t = c.currentTime; for (const f of [233.08, 246.94, 349.23, 466.16]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.07, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + 1.4); o.connect(g); g.connect(this.fx); o.start(t); o.stop(t + 1.5); } this.noiseBurst(.4, .3, 180, .8, 'lowpass'); break; }
      case 'closed': { this.noiseBurst(.3, .5, 120, .7, 'lowpass'); [261.63, 329.63, 392, 523.25].forEach((f, i) => setTimeout(() => this.blip(f, 2.2, .07, 'triangle'), 350 + i * 140)); break; }
      case 'achievement': [659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => this.blip(f, .4, .05, 'sine'), i * 110)); break;
      default: break;
    }
  }
}
