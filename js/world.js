/**
 * world.js — 物理とゲームの中身（描画なし。Node でもテストできる）
 */
'use strict';

class World {
  constructor() {
    this.events = [];          // 描画・音側が拾うイベント
    this.phase = 'swing';      // swing → fly → ground → done

    // ブランコ
    this.theta = CFG.startAmp;
    this.omega = 0;
    this.combo = 0;
    this.apexCount = 0;        // 端を通過した回数
    this.lastPumpApex = -1;    // 1つの端につき1回だけこげる
    this.legsBent = false;     // こぐボタンを押している間は足を曲げる
    this.lastOmegaSign = 0;

    // プレイヤー（飛行中）
    this.p = null;
    this.restTimer = 0;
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

    if (gain > 0) {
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

  /** 今飛んだらどうなるか */
  previewLaunch() {
    const v = this.seatVel();
    const speed = Math.hypot(v.vx, v.vy) * CFG.launchMul;
    const deg = Math.atan2(v.vy, v.vx) * 180 / Math.PI;
    return { vx: v.vx * CFG.launchMul, vy: v.vy * CFG.launchMul, speed, deg, grade: this.gradeLaunch(v.vx, deg) };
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
    this.phase = 'fly';
    this.emit('launch', { grade: pv.grade });
  }

  // ===== 更新 =====
  step(dt) {
    if (this.phase === 'swing') this._stepSwing(dt);
    else if (this.phase === 'fly' || this.phase === 'ground') this._stepPlayer(dt);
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
      if (this.lastOmegaSign !== 0) this.apexCount++;
      this.lastOmegaSign = sgn;
    }
  }

  _stepPlayer(dt) {
    const sub = 3, h = dt / sub;
    for (let i = 0; i < sub; i++) this._substep(h);
  }

  _substep(h) {
    const p = this.p;
    if (this.phase === 'fly') {
      p.vy -= CFG.g * h;
      // 空気抵抗（速いほど効く）
      const sp = Math.hypot(p.vx, p.vy);
      const drag = CFG.airDrag * sp * h;
      p.vx -= p.vx * drag * 0.1; p.vy -= p.vy * drag * 0.1;
      p.vx = Math.max(-CFG.maxVx, Math.min(CFG.maxVx, p.vx));
      p.vy = Math.max(-CFG.maxVy, Math.min(CFG.maxVy, p.vy));
      p.x += p.vx * h; p.y += p.vy * h;
      p.rot += p.spin * h;

      if (p.y <= CFG.bodyR) {
        p.y = CFG.bodyR;
        if (-p.vy > CFG.bounceMinVy) {
          p.vy = -p.vy * CFG.bounce;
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
      const dec = CFG.friction * CFG.g * h;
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

  get distance() { return this.p ? this.p.x : 0; }
}

if (typeof module !== 'undefined') module.exports = { World };
