/**
 * audio.js — Web Audio で効果音を合成する（音源ファイルなし）
 */
'use strict';

class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // 裏で流している YouTube などを止めないよう、ほかの音と混ざる種類にする（iPhone はマナーモードだと鳴らない）
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* 対応していないブラウザ */ }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  tone(freq, dur, { type = 'sine', vol = 0.3, to = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, { vol = 0.3, freq = 1200, q = 1, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  }

  pump(grade, combo) {
    if (grade === 'PERFECT') {
      const base = 660 * Math.pow(1.06, Math.min(combo, 10));
      this.tone(base, 0.12, { type: 'triangle', vol: 0.35 });
      this.tone(base * 1.5, 0.15, { type: 'sine', vol: 0.2, delay: 0.05 });
    } else if (grade === 'GOOD') {
      this.tone(520, 0.1, { type: 'triangle', vol: 0.28 });
    } else {
      this.tone(200, 0.15, { type: 'square', vol: 0.12, to: 140 });
    }
  }
  launch(perfect) {
    this.noise(0.35, { vol: 0.35, freq: 900, q: 0.7 });
    this.tone(300, 0.3, { type: 'sawtooth', vol: 0.12, to: 900 });
    if (perfect) this.tone(1046, 0.25, { type: 'triangle', vol: 0.25, delay: 0.08 });
  }
  flap() { this.noise(0.15, { vol: 0.3, freq: 600, q: 1.5 }); this.tone(420, 0.12, { type: 'triangle', vol: 0.15, to: 620 }); }
  coin() { this.tone(988, 0.07, { type: 'square', vol: 0.1 }); this.tone(1319, 0.12, { type: 'square', vol: 0.1, delay: 0.06 }); }
  pop() { this.noise(0.12, { vol: 0.45, freq: 2500, q: 0.8 }); this.tone(700, 0.2, { type: 'sine', vol: 0.2, to: 1400 }); }
  ring() { this.tone(523, 0.3, { type: 'sine', vol: 0.2, to: 1046 }); this.noise(0.3, { vol: 0.2, freq: 3000, q: 0.5 }); }
  bird() { this.tone(1800, 0.08, { type: 'sine', vol: 0.15, to: 2400 }); this.tone(2000, 0.08, { type: 'sine', vol: 0.15, to: 2600, delay: 0.1 }); }
  boing() { this.tone(180, 0.35, { type: 'sine', vol: 0.4, to: 520 }); }
  thud() { this.noise(0.18, { vol: 0.45, freq: 220, q: 0.8 }); }
  result(isNew) {
    const notes = isNew ? [523, 659, 784, 1046] : [523, 659, 784];
    notes.forEach((n, i) => this.tone(n, 0.25, { type: 'triangle', vol: 0.25, delay: i * 0.1 }));
  }
  buy() { this.tone(784, 0.1, { type: 'triangle', vol: 0.25 }); this.tone(1175, 0.18, { type: 'triangle', vol: 0.25, delay: 0.08 }); }
  click() { this.tone(880, 0.05, { type: 'triangle', vol: 0.15 }); }
}

const sound = new Sound();
