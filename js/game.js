/**
 * game.js — ループ・入力・演出・HUD
 */
'use strict';

class Game {
  constructor(canvas, save, onFinish) {
    this.save = save;
    this.onFinish = onFinish;
    this.r = new Renderer(canvas);
    this.world = null;
    this.running = false;
    this.fx = [];
    this.legT = 0;
    this.held = false;  // こぐボタンを押している間
    this.squash = 0;    // たい焼きの潰れぐあい（0〜1）
    this.emptySeat = { theta: 0, omega: 0 };
    this.shake = 0;
    this.lastZone = '';
    this.last = 0;
    this.airT = 0;
    this.view = null;   // タイトルなど、ゲーム以外の画面を描く関数（null ならゲームを描く）

    this.el = {
      dist: document.getElementById('hudDist'),
      best: document.getElementById('hudBest'),
      zone: document.getElementById('zoneLabel'),
      controls: document.getElementById('controls'),
    };

    window.addEventListener('resize', () => this.r.resize());
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  start() {
    this.world = new World();
    this.fx = [];
    this.legT = 0;
    this.held = false; this.squash = 0;
    this.airT = 0;
    this.finished = false;
    this.lastZone = '';
    this.r.cam = { x: 0, y: 3.2, ppm: this.r.basePPM() };
    this.el.best.textContent = Math.floor(this.save.best).toLocaleString('en-US');
    this.el.zone.classList.remove('show');
    this.el.controls.classList.remove('hidden');
    this.running = true;
  }

  stop() { this.running = false; }

  // ===== 入力 =====
  pressA() {
    const w = this.world; if (!this.running || !w || w.phase !== 'swing') return;
    this.held = true;
    w.setLegs(true);
  }
  releaseA() {
    this.held = false;
    const w = this.world; if (!this.running || !w) return;
    w.setLegs(false);
  }
  pressB() {
    const w = this.world; if (!this.running || !w || w.phase !== 'swing') return;
    w.launch();
  }

  // ===== 演出 =====
  burst(x, y, color, n = 10, spd = 4, size = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = spd * (0.4 + Math.random() * 0.8);
      this.fx.push({ kind: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, size: size * (0.6 + Math.random() * 0.8), life: 0.6, max: 0.6, g: 6 });
    }
  }

  _handleEvents() {
    const w = this.world;
    for (const e of w.events) {
      switch (e.type) {
        case 'pump': {
          const sp = w.seatPos();
          if (e.grade === 'PERFECT') this.burst(sp.x, sp.y + 0.5, '#ffe14d', 8 + Math.min(e.combo, 8) * 2, 3, 3);
          sound.pump(e.grade, e.combo);
          if (navigator.vibrate && e.grade === 'PERFECT') navigator.vibrate(12);
          break;
        }
        case 'launch': {
          const p = w.p;
          this.burst(p.x, p.y, '#ffffff', 14, 5, 4);
          sound.launch(e.grade === 'PERFECT');
          this.emptySeat = { theta: w.theta, omega: w.omega * 0.6 };
          this.held = false;
          this.el.controls.classList.add('hidden');
          break;
        }
        case 'bounce':
          this.burst(e.x, 0.1, 'rgba(255,243,214,0.9)', 10, 3, 4);
          sound.thud();
          this.shake = Math.min(0.25, e.power * 0.02);
          break;
        case 'landed':
          this.burst(w.p.x, 0.1, 'rgba(255,243,214,0.9)', 8, 2, 4);
          sound.thud();
          break;
        case 'done':
          this._finish();
          break;
      }
    }
    w.events.length = 0;
  }

  _finish() {
    if (this.finished) return;
    this.finished = true;
    const w = this.world;
    setTimeout(() => this.onFinish(w.distance), 500);
  }

  // ===== ループ =====
  _loop(ts) {
    const dt = Math.min(0.05, this.last ? (ts - this.last) / 1000 : 0.016);
    this.last = ts;
    if (this.view && !this.running) {
      this.view(this.r.begin(), this.r.W, this.r.H, ts / 1000);
    } else if (this.world) {
      if (this.running) this._update(dt);
      this.r.updateCamera(this.world, dt);
      // 画面揺れ
      if (this.shake > 0) {
        this.shake -= dt;
        this.r.cam.x += (Math.random() - 0.5) * this.shake * 0.4;
        this.r.cam.y += (Math.random() - 0.5) * this.shake * 0.4;
      }
      this.r.draw(this);
    }
    requestAnimationFrame(this._loop);
  }

  _update(dt) {
    const w = this.world;
    w.step(dt);
    this._handleEvents();

    this.legT += ((w.legsBent ? 1 : 0) - this.legT) * Math.min(1, dt * 18);
    this.squash += ((this.held ? 1 : 0) - this.squash) * Math.min(1, dt * 18);
    if (w.phase !== 'swing') this.airT += dt;

    // 空になったブランコは揺れ続けて止まる
    if (w.phase !== 'swing') {
      const s = this.emptySeat;
      s.omega += (-(CFG.g / CFG.ropeLen) * Math.sin(s.theta) - 0.4 * s.omega) * dt;
      s.theta += s.omega * dt;
    }

    // スピード線
    if (w.p && w.phase === 'fly' && w.p.vx > 14 && Math.random() < 0.5) {
      const p = w.p;
      this.fx.push({ kind: 'line', x: p.x - 0.6, y: p.y + (Math.random() - 0.5) * 1.6, len: 0.6 + Math.random(), life: 0.25, max: 0.25 });
    }
    // 滑っているときの砂ぼこり
    if (w.p && w.phase === 'ground' && Math.abs(w.p.vx) > 1 && Math.random() < 0.5) {
      this.fx.push({ kind: 'dot', x: w.p.x, y: 0.1, vx: -w.p.vx * 0.15, vy: 1 + Math.random(), color: 'rgba(255,243,214,0.8)', size: 4, life: 0.5, max: 0.5, g: 3 });
    }

    for (const f of this.fx) {
      f.life -= dt;
      if (f.kind === 'dot') { f.vy -= (f.g || 0) * dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    }
    this.fx = this.fx.filter(f => f.life > 0);

    // HUD
    const d = Math.max(0, w.distance);
    this.el.dist.textContent = Math.floor(d).toLocaleString('en-US');

    // ゾーン到達
    const z = zoneAt(d);
    if (z.name !== this.lastZone) {
      if (this.lastZone) {
        this.el.zone.textContent = z.name;
        this.el.zone.classList.remove('show'); void this.el.zone.offsetWidth;
        this.el.zone.classList.add('show');
        sound.ring();
      }
      this.lastZone = z.name;
    }
  }
}
