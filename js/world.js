/**
 * world.js — 物理とゲームの中身（描画なし。Node でもテストできる）
 */
'use strict';

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** 実行1回ぶんの能力値（強化レベルから計算） */
function makeStats(lvOf) {
  return {
    pumpMul: 1 + lvOf('pump') * 0.2,
    jumpMul: 2.0 + lvOf('jump') * 0.3,
    flaps: 1 + lvOf('flap'),
    bounce: 0.25 + lvOf('bounce') * 0.1,
    friction: slideFriction(lvOf('slide')),
    magnet: 0.6 + lvOf('magnet') * 1.2,
    glide: lvOf('glide') * 1.5,
    luck: 1 + lvOf('luck') * 0.25,
  };
}

class World {
  /**
   * @param {object} stats makeStats の結果
   * @param {number} seed  オブジェクト配置の乱数
   */
  constructor(stats, seed = Date.now()) {
    this.s = stats;
    this.rand = mulberry32(seed >>> 0);
    this.events = [];          // 描画・音側が拾うイベント
    this.phase = 'swing';      // swing → fly → ground → done
    this.t = 0;

    // ブランコ
    this.theta = CFG.startAmp;
    this.omega = 0;
    this.swingLeft = CFG.swingTime;
    this.combo = 0;
    this.maxCombo = 0;
    this.apexCount = 0;        // 端を通過した回数
    this.lastPumpApex = -1;    // 1つの端につき1回だけこげる
    this.legsBent = false;     // こぐボタンを押している間は足を曲げる
    this.timerStarted = false; // 時間は最初に漕いだときから減り始める
    this.lastOmegaSign = 0;

    // プレイヤー（飛行中）
    this.p = null;
    this.flapsLeft = stats.flaps;
    this.glideLeft = stats.glide;
    this.gliding = false;
    this.maxY = 0;
    this.picked = 0;
    this.launchGrade = '';
    this.launchDeg = 0;
    this.restTimer = 0;

    // オブジェクト
    this.objs = [];
    this.genUntil = CFG.firstChunkX;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  // ===== ブランコ =====
  seatPos() {
    const L = CFG.ropeLen;
    return { x: L * Math.sin(this.theta), y: CFG.pivotY - L * Math.cos(this.theta) };
  }
  seatVel() {
    const L = CFG.ropeLen;
    return { vx: L * this.omega * Math.cos(this.theta), vy: L * this.omega * Math.sin(this.theta) };
  }
  /** 今の振れ幅（エネルギーから計算） */
  amplitude() {
    const c = Math.cos(this.theta) - CFG.ropeLen * this.omega * this.omega / (2 * CFG.g);
    return Math.acos(Math.max(-1, Math.min(1, c)));
  }
  peakOmega(amp) {
    return Math.sqrt(2 * CFG.g * (1 - Math.cos(amp)) / CFG.ropeLen);
  }
  /** 0=端（止まる瞬間） 1=真下（最速） */
  swingRatio() {
    const pk = this.peakOmega(this.amplitude());
    return pk < 1e-4 ? 0 : Math.min(1, Math.abs(this.omega) / pk);
  }
  setAmplitude(amp) {
    amp = Math.max(0.05, Math.min(CFG.maxAmp, amp));
    // 今の角度が新しい振れ幅の外なら角度を内側へ寄せる
    if (Math.abs(this.theta) > amp) this.theta = Math.sign(this.theta) * amp;
    const w2 = 2 * CFG.g * (Math.cos(this.theta) - Math.cos(amp)) / CFG.ropeLen;
    const w = Math.sqrt(Math.max(0, w2));
    // 向き: 今動いている向き。ほぼ止まっていれば真下へ向かう向き
    let dir = Math.sign(this.omega);
    if (Math.abs(this.omega) < 0.15) dir = this.theta >= 0 ? -1 : 1;
    if (dir === 0) dir = -1;
    this.omega = dir * w;
  }

  /**
   * こぐボタン。押す = 足を曲げる、離す = 足を伸ばす。
   *   前の端（theta > 0）で押す → 後ろへ加速
   *   後ろの端（theta < 0）で離す → 前へ加速
   * それ以外のタイミングの押す・離すは勢いを失う（連打は損）。
   */
  setLegs(bent) {
    if (this.phase !== 'swing' || bent === this.legsBent) return;
    this.legsBent = bent;
    this.timerStarted = true;
    // 押すのは前側、離すのは後ろ側が正解
    const rightSide = bent ? this.theta > 0 : this.theta < 0;
    // 端へ向かっている途中なら「次の端」、端を過ぎた直後なら「今の端」のぶん
    const target = (this.theta * this.omega > 0) ? this.apexCount + 1 : this.apexCount;
    const r = this.swingRatio();
    const amp = this.amplitude();
    let grade, gain;
    if (!rightSide || r > CFG.goodRatio) { grade = 'MISS'; gain = CFG.pumpMiss; }
    else if (target === this.lastPumpApex) { grade = 'MISS'; gain = CFG.pumpMiss; }
    else if (r <= CFG.perfectRatio) { grade = 'PERFECT'; gain = CFG.pumpPerfect; }
    else { grade = 'GOOD'; gain = CFG.pumpGood; }
    if (grade !== 'MISS') this.lastPumpApex = target;

    if (grade === 'PERFECT') this.combo++;
    else if (grade === 'MISS') this.combo = 0;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    if (gain > 0) {
      gain *= this.s.pumpMul;
      gain *= 1 + Math.min(CFG.comboBonusMax, Math.max(0, this.combo - 1) * CFG.comboBonus);
      // 上限に近いほど伸びにくい
      gain *= Math.max(0.25, 1 - Math.pow(amp / CFG.maxAmp, 3));
    }
    this.setAmplitude(amp + gain);
    this.emit('pump', { grade, combo: this.combo, bent });
  }

  /** 今のボタン状態が振れの向きと合っているか（後ろへ振れる間は曲げ、前へ振れる間は伸ばす） */
  inRhythm() {
    return this.legsBent ? this.omega < 0 : this.omega > 0;
  }

  /** 今飛んだらどうなるか（矢印表示用） */
  previewLaunch() {
    const v = this.seatVel();
    const speed = Math.hypot(v.vx, v.vy) * this.s.jumpMul;
    const deg = Math.atan2(v.vy, v.vx) * 180 / Math.PI;
    return { vx: v.vx * this.s.jumpMul, vy: v.vy * this.s.jumpMul, speed, deg, grade: this.gradeLaunch(v.vx, deg) };
  }
  gradeLaunch(vx, deg) {
    if (vx <= 0.2) return 'BACK';
    const d = Math.abs(deg - CFG.idealLaunchDeg);
    if (d <= CFG.perfectLaunchDeg) return 'PERFECT';
    if (d <= CFG.goodLaunchDeg) return 'GOOD';
    return 'OK';
  }

  launch() {
    if (this.phase !== 'swing') return;
    const pv = this.previewLaunch();
    const sp = this.seatPos();
    let { vx, vy } = pv;
    if (pv.grade === 'PERFECT') { vx *= CFG.perfectLaunchMul; vy *= CFG.perfectLaunchMul; }
    // 低速すぎるときの最低保証（その場でぽろっと落ちないように少し上へ）
    if (Math.hypot(vx, vy) < 2) vy += 2;
    this.p = { x: sp.x, y: sp.y + 0.3, vx, vy, rot: 0, spin: Math.max(-12, Math.min(12, vx * 0.25)) };
    this.launchGrade = pv.grade;
    this.launchDeg = pv.deg;
    this.phase = 'fly';
    this.emit('launch', { grade: pv.grade });
  }

  // ===== 空中の操作 =====
  flap() {
    if (this.phase !== 'fly' || !this.p) return;
    if (this.flapsLeft <= 0) { this.emit('noFlap'); return; }
    this.flapsLeft--;
    this.p.vy = Math.max(this.p.vy, 0) + CFG.flapVy;
    this.p.vx += CFG.flapVx;
    this.emit('flap');
  }
  setGlide(on) { this.gliding = on; }

  // ===== 更新 =====
  step(dt) {
    this.t += dt;
    if (this.phase === 'swing') this._stepSwing(dt);
    else if (this.phase === 'fly' || this.phase === 'ground') this._stepPlayer(dt);
    if (this.p) this._genObjects(this.p.x + 90);
    else this._genObjects(60);
  }

  _stepSwing(dt) {
    const sub = 4, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      // 足の状態が振れと合っていれば勢いが落ちにくく、逆なら落ちやすい
      const damp = this.inRhythm() ? CFG.swingDamping * 0.2 : CFG.swingDamping * 3;
      const acc = -(CFG.g / CFG.ropeLen) * Math.sin(this.theta) - damp * this.omega;
      this.omega += acc * h;
      this.theta += this.omega * h;
    }
    // 向きが変わった = 端を通過 → 次の半周期でまたこげる
    const sgn = Math.sign(this.omega);
    if (sgn !== 0 && sgn !== this.lastOmegaSign) {
      if (this.lastOmegaSign !== 0) { this.apexCount++; this.emit('apex'); }
      this.lastOmegaSign = sgn;
    }
    if (!this.timerStarted) {
      // まだ一度も漕いでいない: 時間は止めておく
    } else if (this.swingLeft > 0) {
      this.swingLeft -= dt;
      if (this.swingLeft <= 0) { this.swingLeft = 0; this.emit('timeUp'); }
    } else {
      // 時間切れ: 次に前へ振れていい角度になったところで自動で飛ぶ
      const v = this.seatVel();
      const ampDeg = this.amplitude() * 180 / Math.PI;
      const deg = Math.atan2(v.vy, v.vx) * 180 / Math.PI;
      if (this.omega > 0 && this.theta > 0 && v.vx > 0 && deg >= Math.min(CFG.idealLaunchDeg, ampDeg * 0.8)) this.launch();
    }
  }

  _stepPlayer(dt) {
    const sub = 3, h = dt / sub;
    for (let i = 0; i < sub; i++) this._substep(h);
    this.maxY = Math.max(this.maxY, this.p.y);
    this._collide();
  }

  _substep(h) {
    const p = this.p, s = this.s;
    if (this.phase === 'fly') {
      p.vy -= CFG.g * h;
      // 空気抵抗（速いほど効く）
      const sp = Math.hypot(p.vx, p.vy);
      const drag = CFG.airDrag * sp * h;
      p.vx -= p.vx * drag * 0.1; p.vy -= p.vy * drag * 0.1;
      // グライド
      if (this.gliding && this.glideLeft > 0 && p.vy < 0) {
        this.glideLeft = Math.max(0, this.glideLeft - h);
        p.vy += (CFG.glideFall - p.vy) * Math.min(1, 7 * h);
        p.vx += CFG.glidePush * h;
      }
      p.vx = Math.max(-CFG.maxVx, Math.min(CFG.maxVx, p.vx));
      p.vy = Math.max(-CFG.maxVy, Math.min(CFG.maxVy, p.vy));
      p.x += p.vx * h; p.y += p.vy * h;
      p.rot += p.spin * h;

      if (p.y <= CFG.bodyR) {
        p.y = CFG.bodyR;
        const tramp = this._trampolineAt(p.x);
        if (tramp) {
          p.vy = Math.max(14, -p.vy * 0.9);
          p.vx = Math.max(p.vx, 6) * 1.05;
          tramp.hit = 1;
          this.emit('tramp', { x: p.x });
        } else if (-p.vy > CFG.bounceMinVy && s.bounce > 0.05) {
          p.vy = -p.vy * s.bounce;
          p.vx *= 0.85;
          p.spin *= 0.6;
          this.emit('bounce', { x: p.x, power: p.vy });
          if (p.vy < CFG.bounceMinVy * 0.6) { p.vy = 0; this.phase = 'ground'; this.emit('landed'); }
        } else {
          p.vy = 0;
          this.phase = 'ground';
          this.emit('landed');
        }
      }
    } else if (this.phase === 'ground') {
      p.y = CFG.bodyR;
      const tramp = this._trampolineAt(p.x);
      if (tramp && Math.abs(p.vx) > 1) {
        p.vy = 12; p.vx = Math.max(p.vx, 6); tramp.hit = 1; this.phase = 'fly';
        this.emit('tramp', { x: p.x });
        return;
      }
      const dec = s.friction * CFG.g * h;
      if (Math.abs(p.vx) <= dec) p.vx = 0; else p.vx -= Math.sign(p.vx) * dec;
      p.x += p.vx * h;
      p.rot += p.vx * h / CFG.bodyR * 0.5;
      p.spin = 0;
      if (Math.abs(p.vx) < CFG.stopSpeed) {
        p.vx = 0;
        this.restTimer += h;
        if (this.restTimer > 0.7 && this.phase !== 'done') { this.phase = 'done'; this.emit('done'); }
      }
    }
  }

  _trampolineAt(x) {
    for (const o of this.objs) {
      if (o.type === 'tramp' && Math.abs(o.x - x) < o.w / 2) return o;
    }
    return null;
  }

  _collide() {
    const p = this.p;
    for (const o of this.objs) {
      if (o.dead || o.type === 'tramp') continue;
      const dx = o.x - p.x, dy = o.y - p.y;
      if (Math.abs(dx) > 8) continue;
      const d = Math.hypot(dx, dy);
      if (o.type === 'coin') {
        if (d < this.s.magnet + 0.6) { o.pull = true; }
        if (o.pull) { o.x -= dx * 0.25; o.y -= dy * 0.25; }
        if (d < CFG.bodyR + 0.35) { o.dead = true; this.picked++; this.emit('coin', { x: o.x, y: o.y }); }
        continue;
      }
      if (this.phase !== 'fly') continue;
      if (o.type === 'balloon' && d < CFG.bodyR + 0.7) {
        o.dead = true;
        p.vy = Math.max(p.vy, 0) + 11;
        p.vx += 1;
        this.emit('balloon', { x: o.x, y: o.y, color: o.color });
      } else if (o.type === 'ring' && d < CFG.bodyR + 1.1) {
        o.dead = true;
        p.vx = Math.max(p.vx, 4) + 7;
        p.vy = Math.max(p.vy, 0) + 4;
        this.emit('ring', { x: o.x, y: o.y });
      } else if (o.type === 'bird' && d < CFG.bodyR + 0.6) {
        o.dead = true;
        p.vy = Math.max(p.vy, 0) + 8;
        p.vx += 2;
        this.emit('bird', { x: o.x, y: o.y });
      } else if (o.type === 'cloud') {
        // 上から落ちてきたら跳ねる
        if (p.vy < 0 && Math.abs(dx) < o.w / 2 && p.y - CFG.bodyR <= o.y + 0.35 && p.y - CFG.bodyR >= o.y - 0.6) {
          p.y = o.y + 0.35 + CFG.bodyR;
          p.vy = Math.max(10, -p.vy * 0.95);
          p.vx += 2;
          o.hit = 1;
          this.emit('cloud', { x: p.x, y: o.y });
        }
      }
    }
    // 古いものを捨てる
    if (this.objs.length > 400) this.objs = this.objs.filter(o => o.x > p.x - 40);
  }

  _genObjects(untilX) {
    while (this.genUntil < untilX) {
      const x0 = this.genUntil, x1 = x0 + CFG.chunk;
      const R = this.rand;
      const hTop = Math.min(70, 8 + x0 * 0.035);
      const n = Math.round((2.5 + R() * 2) * this.s.luck);
      for (let i = 0; i < n; i++) {
        const x = x0 + R() * CFG.chunk;
        const y = 2.2 + R() * hTop;
        const r = R();
        if (r < 0.34) {
          // コインの列
          const k = 4 + Math.floor(R() * 4), slope = (R() - 0.5) * 0.6;
          for (let j = 0; j < k; j++) this.objs.push({ type: 'coin', x: x + j * 0.9, y: Math.max(1.2, y + j * slope) });
        } else if (r < 0.58) {
          const colors = ['#ff6b6b', '#ffb84d', '#5cc8ff', '#a77bff', '#5fd38a'];
          this.objs.push({ type: 'balloon', x, y, color: colors[Math.floor(R() * colors.length)], ph: R() * 6 });
        } else if (r < 0.76) {
          this.objs.push({ type: 'ring', x, y });
        } else if (r < 0.9) {
          this.objs.push({ type: 'bird', x, y, ph: R() * 6, vx: -1 - R() });
        } else if (y > 6) {
          this.objs.push({ type: 'cloud', x, y, w: 4 + R() * 2 });
        }
      }
      if (R() < 0.28 * this.s.luck) this.objs.push({ type: 'tramp', x: x0 + 5 + R() * (CFG.chunk - 10), y: 0, w: 2.6 });
      this.genUntil = x1;
    }
  }

  /** 鳥などの見た目の動き（当たり判定にも反映） */
  animate(dt) {
    for (const o of this.objs) {
      if (o.type === 'bird' && !o.dead) { o.x += o.vx * dt; o.ph += dt * 10; }
      if (o.type === 'balloon') o.ph += dt * 2;
      if (o.hit) o.hit = Math.max(0, o.hit - dt * 3);
    }
  }

  get distance() { return this.p ? this.p.x : 0; }
}

if (typeof module !== 'undefined') module.exports = { World, makeStats, mulberry32 };
