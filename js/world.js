/**
 * world.js — 物理とゲームの中身（描画なし。Node でもテストできる）
 */
'use strict';

const SWING_K = CFG.swingG / CFG.ropeLen;
const TOP_DRIVE = 2 * Math.sqrt(SWING_K);   // ちょうどてっぺんに届く勢い

class World {
  constructor() {
    this.events = [];          // 描画・音側が拾うイベント
    this.phase = 'swing';      // swing → fly → ground → done

    // ブランコ
    this.theta = CFG.startAmp;
    this.omega = 0;
    this.combo = 0;
    this.pumped = false;       // 前側・後ろ側それぞれで1回だけこげる
    this.legsBent = false;     // こぐボタンを押している間は足を曲げる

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
  /** 勢い = いちばん下を通るときの角速度（エネルギーから計算） */
  drive() {
    return Math.sqrt(this.omega * this.omega + 2 * SWING_K * (1 - Math.cos(this.theta)));
  }
  /** てっぺんを越えて回り続けられる勢いがあるか */
  get spinning() { return this.drive() > TOP_DRIVE; }
  /** 今の振れ幅。回っているときは π */
  amplitude() {
    const d = this.drive();
    return d >= TOP_DRIVE ? Math.PI : Math.acos(1 - d * d / (2 * SWING_K));
  }
  /** 0=端（止まる瞬間） 1=真下（最速） */
  swingRatio() {
    const d = this.drive();
    return d < 1e-4 ? 0 : Math.min(1, Math.abs(this.omega) / d);
  }
  /** 勢いを変える。位置はそのままで角速度だけ変わる */
  addDrive(gain) {
    // 向き: 今動いている向き。ほぼ止まっていれば真下へ向かう向き
    let dir = Math.sign(this.omega);
    if (Math.abs(this.omega) < 0.3) dir = this.theta >= 0 ? -1 : 1;
    const now = this.drive();
    let d = Math.max(0.2, Math.min(CFG.maxDrive, now + gain));
    if (gain > 0) {
      // 回るのは前向きだけ。後ろへ振れている間は、てっぺんの手前まで
      if (dir < 0) d = Math.min(d, Math.max(now, TOP_DRIVE * 0.97));
      // 越えるときは、てっぺんで止まりそうにならない勢いまで上げる
      else if (d > TOP_DRIVE * 0.97) d = Math.max(d, TOP_DRIVE * 1.08);
    }
    this.omega = dir * Math.sqrt(Math.max(0, d * d - 2 * SWING_K * (1 - Math.cos(this.theta))));
  }

  /**
   * こぐボタン。押す = 足を曲げる、離す = 足を伸ばす。
   *   前側（theta > 0）で押す、後ろ側（theta < 0）で離す。
   *   揺れているときは端、回っているときは真横に近いほどよい。
   * それ以外のタイミングの押す・離すは勢いを失う（連打は損）。
   */
  setLegs(bent) {
    if (this.phase !== 'swing' || bent === this.legsBent) return;
    this.legsBent = bent;
    const grade = this.gradePump(bent);
    let gain = { PERFECT: CFG.pumpPerfect, GOOD: CFG.pumpGood, MISS: CFG.pumpMiss }[grade];
    if (grade === 'MISS') this.combo = 0;
    else {
      this.pumped = true;
      if (grade === 'PERFECT') this.combo++;
      if (this.spinning) gain *= CFG.spinGain;
      gain *= 1 + Math.min(CFG.comboBonusMax, Math.max(0, this.combo - 1) * CFG.comboBonus);
    }
    this.addDrive(gain);
    this.emit('pump', { grade, combo: this.combo, bent });
  }
  gradePump(bent) {
    const rightSide = bent ? this.theta > 0 : this.theta < 0;
    if (!rightSide || this.pumped) return 'MISS';
    if (this.spinning) {
      const off = Math.abs(Math.abs(this.theta) - Math.PI / 2);
      return off < 0.5 || off / this.drive() < CFG.perfectTime ? 'PERFECT' : 'GOOD';
    }
    const r = this.swingRatio();
    return r <= CFG.perfectRatio ? 'PERFECT' : r <= CFG.goodRatio ? 'GOOD' : 'MISS';
  }

  /** 今のボタン状態が振れの向きと合っているか（後ろへ振れる間は曲げ、前へ振れる間は伸ばす） */
  inRhythm() {
    return this.spinning || (this.legsBent ? this.omega < 0 : this.omega > 0);
  }

  /** 今飛んだらどうなるか */
  previewLaunch() {
    const v = this.seatVel(), speed = Math.hypot(v.vx, v.vy) * CFG.launchMul;
    let deg = Math.atan2(v.vy, v.vx) * 180 / Math.PI;
    // 速く回るほど、角度のずれを小さく数える。飛ぶタイミングの難しさ（秒）は、回り始めと同じになる
    const slow = TOP_DRIVE / this.drive();
    if (this.omega > 0 && slow < 1) {
      let off = deg - CFG.idealLaunchDeg;
      if (off < -180) off += 360;
      deg = CFG.idealLaunchDeg + off * slow;
    }
    const a = deg * Math.PI / 180, vx = Math.cos(a) * speed, vy = Math.sin(a) * speed;
    return { vx, vy, speed, deg, grade: this.gradeLaunch(vx, deg) };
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
    // 速く回っても1回で進む角度が大きくなりすぎないように刻む
    const sub = Math.max(4, Math.ceil(Math.abs(this.omega) * dt / 0.05)), h = dt / sub;
    for (let i = 0; i < sub; i++) {
      // 足の状態が振れと合っていれば勢いが落ちにくく、逆なら落ちやすい
      const damp = this.inRhythm() ? CFG.swingDamping * 0.2 : CFG.swingDamping * 3;
      const side = Math.sign(this.theta);
      this.omega += (-SWING_K * Math.sin(this.theta) - damp * this.omega) * h;
      this.theta += this.omega * h;
      if (this.theta > Math.PI) this.theta -= Math.PI * 2;
      else if (this.theta < -Math.PI) this.theta += Math.PI * 2;
      // 前側と後ろ側が入れ替わったら、またこげる
      if (Math.sign(this.theta) !== side) this.pumped = false;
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
