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
    this.flapAnim = 0;
    this.emptySeat = { theta: 0, omega: 0 };
    this.shake = 0;
    this.lastZone = '';
    this.zoneTimer = 0;
    this.last = 0;
    this.airT = 0;
    this.view = null;   // タイトルなど、ゲーム以外の画面を描く関数（null ならゲームを描く）

    this.el = {
      dist: document.getElementById('hudDist'),
      best: document.getElementById('hudBest'),
      coins: document.getElementById('hudCoins'),
      timerWrap: document.getElementById('timerWrap'),
      timer: document.getElementById('timerBar'),
      air: document.getElementById('airInfo'),
      flap: document.getElementById('flapLeft'),
      glideInfo: document.getElementById('glideInfo'),
      glide: document.getElementById('glideBar'),
      zone: document.getElementById('zoneLabel'),
      aLabel: document.getElementById('btnALabel'),
      bLabel: document.getElementById('btnBLabel'),
      btnA: document.getElementById('btnA'),
      btnB: document.getElementById('btnB'),
    };

    window.addEventListener('resize', () => this.r.resize());
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  start() {
    const stats = makeStats(id => this.save.playLv(id));   // 強化を使わないときは全部0
    this.world = new World(stats, (Date.now() ^ (this.save.data.plays * 2654435761)) >>> 0);
    this.fx = [];
    this.legT = 0;
    this.airT = 0;
    this.finished = false;
    this.lastZone = '';
    this.r.cam = { x: 0, y: 3.2, ppm: this.r.basePPM() };
    this.el.best.textContent = Math.floor(this.save.bestNow).toLocaleString('en-US');
    this.el.coins.textContent = 0;
    this.el.air.classList.add('hidden');
    this.el.timerWrap.classList.remove('hidden');
    this.el.zone.classList.remove('show');
    this._setButtons();
    this.running = true;
    this.picked = 0;
  }

  stop() { this.running = false; }

  // ===== 入力 =====
  pressA() {
    const w = this.world; if (!this.running || !w) return;
    if (w.phase === 'swing') w.setLegs(true);
    else if (w.phase === 'fly') w.flap();
  }
  releaseA() {
    const w = this.world; if (!this.running || !w) return;
    if (w.phase === 'swing') w.setLegs(false);
  }
  pressB() {
    const w = this.world; if (!this.running || !w) return;
    if (w.phase === 'swing') w.launch();
    else if (w.phase === 'fly') w.setGlide(true);
  }
  releaseB() {
    const w = this.world; if (!w) return;
    w.setGlide(false);
  }

  _setButtons() {
    const w = this.world;
    const fly = w && w.phase !== 'swing';
    this.el.aLabel.textContent = fly ? 'はばたく' : 'こぐ';
    this.el.bLabel.textContent = fly ? 'グライド' : 'とぶ';
    const glideOk = fly && w.s.glide > 0;
    this.el.btnB.classList.toggle('disabled', fly && !glideOk);
    this.el.btnA.classList.toggle('disabled', fly && w.flapsLeft <= 0);
    this.el.glideInfo.classList.toggle('hidden', !(w && w.s.glide > 0));
  }

  // ===== 演出 =====
  text(x, y, text, color = '#fff', size = 22, screen = false) {
    if (!screen) this.fx = this.fx.filter(f => f.kind !== 'text' || f.text !== text || f.screen);   // 同じ言葉は出し直す（連打で積み重ならない）
    // 出たばかりの言葉と重ならないように、すぐ上にずらす
    if (!screen) for (const f of this.fx) if (f.kind === 'text' && !f.screen && f.life > 0.6 && Math.abs(f.x - x) < 5 && Math.abs(f.y - y) < 1.4) y = f.y + 1.5;
    this.fx.push({ kind: 'text', x, y, text, color, size, life: 1.1, max: 1.1, screen });
  }
  burst(x, y, color, n = 10, spd = 4, size = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = spd * (0.4 + Math.random() * 0.8);
      this.fx.push({ kind: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, size: size * (0.6 + Math.random() * 0.8), life: 0.6, max: 0.6, g: 6 });
    }
  }
  ringFx(x, y, color, size = 1.5) { this.fx.push({ kind: 'ringfx', x, y, color, size, life: 0.45, max: 0.45 }); }

  _handleEvents() {
    const w = this.world, W = this.r.W, H = this.r.H;
    for (const e of w.events) {
      switch (e.type) {
        case 'pump': {
          const sp = w.seatPos();
          const col = e.grade === 'PERFECT' ? '#ffe14d' : e.grade === 'GOOD' ? '#ffffff' : '#ff9b8a';
          const word = { PERFECT: 'ぴったり', GOOD: 'いい感じ', MISS: 'ずれた' }[e.grade];
          const label = e.grade === 'PERFECT' && e.combo > 1 ? `${word} ${e.combo}` : word;
          this.fx = this.fx.filter(f => !f.pumpText);
          this.text(W / 2, W > H ? H * 0.25 : Math.max(H * 0.25, 176), label, col, e.grade === 'PERFECT' ? 30 + Math.min(e.combo, 8) : 24, true);
          this.fx[this.fx.length - 1].pumpText = true;
          if (e.grade !== 'MISS') this.ringFx(sp.x, sp.y + 0.5, col, 1.2);
          if (e.grade === 'PERFECT') this.burst(sp.x, sp.y + 0.5, '#ffe14d', 8 + Math.min(e.combo, 8) * 2, 3, 3);
          sound.pump(e.grade, e.combo);
          if (navigator.vibrate && e.grade === 'PERFECT') navigator.vibrate(12);
          break;
        }
        case 'timeUp':
          this.text(W / 2, W > H ? H * 0.28 : Math.max(H * 0.28, 190), 'タイムアップ', '#ffb27a', 28, true);
          break;
        case 'launch': {
          const p = w.p;
          const label = { PERFECT: 'ナイス角度！', GOOD: 'いい角度', OK: '', BACK: 'うしろ向き' }[e.grade];
          if (label) this.text(p.x, p.y + 1.5, label, e.grade === 'BACK' ? '#ff7a7a' : '#ffe14d', 26);
          this.burst(p.x, p.y, '#ffffff', 14, 5, 4);
          sound.launch(e.grade === 'PERFECT');
          this.emptySeat = { theta: w.theta, omega: w.omega * 0.6 };
          this.el.timerWrap.classList.add('hidden');
          this.el.air.classList.remove('hidden');
          this._setButtons();
          break;
        }
        case 'flap':
          this.flapAnim = 1;
          this.burst(w.p.x, w.p.y - 0.4, 'rgba(255,255,255,0.9)', 8, 3, 3);
          sound.flap();
          this._setButtons();
          break;
        case 'noFlap':
          this.text(w.p.x, w.p.y + 1.2, 'もうはばたけない', '#ff9b9b', 16);
          break;
        case 'coin':
          this.burst(e.x, e.y, '#ffd95a', 4, 2, 2.5);
          this.el.coins.textContent = w.picked;
          sound.coin();
          break;
        case 'balloon':
          this.burst(e.x, e.y, e.color, 14, 5, 4);
          this.text(e.x, e.y + 1, 'パン！', '#fff', 20);
          sound.pop();
          break;
        case 'ring':
          this.ringFx(e.x, e.y, '#ee6a25', 2.5);
          this.text(e.x, e.y + 1.4, '加速！', '#ffb27a', 22);
          sound.ring();
          this.shake = 0.15;
          break;
        case 'bird':
          this.burst(e.x, e.y, '#c9cde0', 10, 4, 3);
          this.text(e.x, e.y + 1, 'ふみ台', '#fff', 18);
          sound.bird();
          break;
        case 'cloud':
          this.burst(e.x, e.y + 0.3, '#ffffff', 12, 4, 5);
          sound.boing();
          break;
        case 'tramp':
          this.text(e.x, 2.5, 'ボヨーン', '#ffb3b3', 24);
          sound.boing();
          this.shake = 0.2;
          break;
        case 'bounce':
          this.burst(e.x, 0.1, 'rgba(255,243,214,0.9)', 10, 3, 4);
          sound.thud();
          this.shake = Math.min(0.25, e.power * 0.02);
          break;
        case 'landed':
          this.burst(w.p.x, 0.1, 'rgba(255,243,214,0.9)', 8, 2, 4);
          sound.thud();
          this._setButtons();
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
    setTimeout(() => {
      this.onFinish({
        dist: w.distance,
        maxY: w.maxY,
        combo: w.maxCombo,
        picked: w.picked,
        launchGrade: w.launchGrade,
        launchDeg: w.launchDeg,
      });
    }, 500);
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
    w.animate(dt);
    this._handleEvents();

    this.legT += ((w.legsBent ? 1 : 0) - this.legT) * Math.min(1, dt * 18);
    this.flapAnim = Math.max(0, this.flapAnim - dt * 2.5);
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
    if (w.phase === 'swing') {
      this.el.timer.style.transform = `scaleX(${w.swingLeft / CFG.swingTime})`;
      this.el.timer.classList.toggle('low', w.swingLeft < 3);
    } else {
      this.el.flap.textContent = w.flapsLeft;
      if (w.s.glide > 0) this.el.glide.style.transform = `scaleX(${w.glideLeft / w.s.glide})`;
      this.el.btnA.classList.toggle('disabled', w.flapsLeft <= 0 || w.phase !== 'fly');
    }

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
