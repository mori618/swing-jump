/**
 * render.js — キャンバス描画
 * ワールド座標（m, 上が正）→ 画面座標への変換はカメラが持つ。
 */
'use strict';

function lerp(a, b, t) { return a + (b - a) * t; }
function parseColor(c) {
  if (c[0] === '#') { const v = parseInt(c.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  return c.match(/\d+/g).slice(0, 3).map(Number);
}
function lerpColor(a, b, t) {
  const pa = parseColor(a), pb = parseColor(b);
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',')})`;
}

class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 0; this.H = 0; this.dpr = 1;
    this.cam = { x: 0.8, y: 2.4, ppm: 60 };
    this.stars = [];
    const R = mulberry32(42);
    for (let i = 0; i < 120; i++) this.stars.push({ x: R(), y: R(), s: R() * 1.6 + 0.4 });
    this.resize();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * this.dpr);
    this.cv.height = Math.round(this.H * this.dpr);
  }

  /** 画面の「ブランコ時」の基準スケール */
  basePPM() { return Math.min(this.W / 7.6, this.H / 9); }

  sx(x) { return this.W / 2 + (x - this.cam.x) * this.cam.ppm; }
  sy(y) { return this.H * 0.5 - (y - this.cam.y) * this.cam.ppm; }

  updateCamera(world, dt) {
    const c = this.cam, base = this.basePPM();
    let tx, ty, tp;
    if (world.phase === 'swing') {
      tx = 0; ty = 3.2; tp = base;
    } else {
      const p = world.p;
      const speed = Math.hypot(p.vx, p.vy);
      tp = Math.max(base * 0.22, Math.min(base, (this.H * 0.75) / (7 + p.y * 1.15 + speed * 0.12)));
      // プレイヤーを画面左寄りに置いて前を広く見せる
      tx = p.x + (this.W * 0.18) / tp;
      // 地面は画面下 25% あたりを基本に、高く飛んだら追いかける
      const groundLine = (this.H * 0.5 - this.H * 0.7) / -tp; // y=0 を画面70%（ボタンの少し上）に置くための cam.y
      ty = Math.max(groundLine, p.y - (this.H * 0.1) / tp);
    }
    const k = 1 - Math.pow(0.0005, dt);
    c.ppm += (tp - c.ppm) * Math.min(1, k * 0.9);
    c.x += (tx - c.x) * Math.min(1, k * 1.6);
    c.y += (ty - c.y) * Math.min(1, k * 1.2);
    if (world.phase !== 'swing') {
      // 置いていかれないように最低限の追従
      const p = world.p, margin = 60;
      const psx = this.sx(p.x);
      if (psx > this.W - margin) c.x += (psx - (this.W - margin)) / c.ppm;
      if (psx < margin) c.x -= (margin - psx) / c.ppm;
      const psy = this.sy(p.y);
      if (psy < margin * 1.5) c.y += (margin * 1.5 - psy) / c.ppm;
    }
  }

  draw(game) {
    const ctx = this.ctx, W = this.W, H = this.H, w = game.world;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // ゾーンの色（境目はなめらかに）
    const x = w.p ? w.p.x : 0;
    const z = zoneAt(x), nz = nextZone(x);
    let t = 0;
    if (nz) t = Math.max(0, Math.min(1, (x - (nz.at - 40)) / 40));
    const col = key => nz && t > 0 ? lerpColor(z[key], nz[key], t) : z[key];
    const sky = k => nz && t > 0 ? lerpColor(z.sky[k], nz.sky[k], t) : z.sky[k];

    // 空（高く上がるほど濃く）
    const hFac = Math.min(1, Math.max(0, this.cam.y / 60));
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, lerpColor(sky(0), '#1b2350', hFac * 0.7));
    g.addColorStop(1, sky(1));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // 星（宇宙・高高度）
    const starA = Math.max(hFac * 0.8, z.name === '宇宙' ? 1 : (nz && nz.name === '宇宙' ? t : 0));
    if (starA > 0.02) {
      ctx.fillStyle = `rgba(255,255,255,${starA})`;
      for (const s of this.stars) {
        const px = ((s.x * W * 2 - this.cam.x * 2) % W + W) % W;
        ctx.fillRect(px, s.y * H * 0.8, s.s, s.s);
      }
    }

    // 太陽
    const sunX = W * 0.8 - this.cam.x * 0.3 % (W * 3), sunY = H * 0.18 + this.cam.y * 0.5;
    if (sunY < H * 0.7 && z.name !== '宇宙') {
      ctx.fillStyle = 'rgba(255,240,170,0.35)';
      ctx.beginPath(); ctx.arc(((sunX % (W * 1.4)) + W * 1.4) % (W * 1.4), sunY, 46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath(); ctx.arc(((sunX % (W * 1.4)) + W * 1.4) % (W * 1.4), sunY, 30, 0, Math.PI * 2); ctx.fill();
    }

    // 遠景・中景（パララックス）
    this._hills(col('far'), 0.08, 90, 0.55, 1.3);
    this._skyline(z, nz, t, col('near'));

    // 遠くの雲
    this._bgClouds();

    // 地面
    const gy = this.sy(0);
    if (gy < H) {
      ctx.fillStyle = col('ground'); ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = col('grass'); ctx.fillRect(0, gy, W, Math.max(4, this.cam.ppm * 0.18));
      this._distanceMarks(gy);
    }

    // オブジェクト
    this._objects(w);

    // ブランコ
    this._swing(w, game);

    // プレイヤー
    if (w.p) this._player(w, game);

    // エフェクト
    this._fx(game);

    // ブランコ中のガイド
    if (w.phase === 'swing') this._swingGuide(w, game);
  }

  _hills(color, par, amp, base, freq) {
    const ctx = this.ctx, W = this.W, H = this.H;
    const off = this.cam.x * this.cam.ppm * par;
    const by = H * base + (this.cam.y - 2.6) * this.cam.ppm * 0.15;
    if (by > H + amp) return;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let px = 0; px <= W + 20; px += 20) {
      const wx = (px + off) / 180 * freq;
      ctx.lineTo(px, by - (Math.sin(wx) * 0.5 + Math.sin(wx * 2.3 + 1) * 0.3 + 0.8) * amp * 0.6);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }

  /** ゾーンごとの中景シルエット */
  _skyline(z, nz, t, color) {
    const ctx = this.ctx, W = this.W, H = this.H;
    const par = 0.25, off = this.cam.x * this.cam.ppm * par;
    const by = H * 0.72 + (this.cam.y - 2.6) * this.cam.ppm * 0.3;
    if (by > H + 200) return;
    const kind = (nz && t > 0.5 ? nz : z).name;
    ctx.fillStyle = color;
    const step = 70;
    const start = Math.floor(off / step) - 1;
    for (let i = start; i < start + W / step + 3; i++) {
      const px = i * step - off;
      const r = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      if (kind === '公園') {
        // 木
        const h = 40 + r * 40;
        ctx.fillRect(px + 30, by - h * 0.4, 8, h * 0.4 + 300);
        ctx.beginPath(); ctx.arc(px + 34, by - h * 0.55, 18 + r * 12, 0, Math.PI * 2); ctx.fill();
      } else if (kind === '住宅街') {
        const h = 50 + r * 70, w = 50;
        ctx.fillRect(px, by - h, w, h + 300);
        ctx.beginPath(); ctx.moveTo(px - 6, by - h); ctx.lineTo(px + w / 2, by - h - 24); ctx.lineTo(px + w + 6, by - h); ctx.fill();
      } else if (kind === '海辺') {
        ctx.fillRect(px, by - 6, step + 1, 300);
        if (r > 0.75) { ctx.fillRect(px + 20, by - 60, 6, 60); ctx.beginPath(); ctx.arc(px + 23, by - 62, 16, Math.PI, 0); ctx.fill(); }
      } else if (kind === '山') {
        const h = 60 + r * 110;
        ctx.beginPath(); ctx.moveTo(px - 40, by + 300); ctx.lineTo(px + 35, by - h); ctx.lineTo(px + 110, by + 300); ctx.fill();
      } else if (kind === '雲の上') {
        ctx.beginPath(); ctx.arc(px + 35, by - 10 - r * 20, 30 + r * 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(px, by, step + 1, 300);
      } else {
        // 宇宙: 浮かぶ岩
        if (r > 0.6) { ctx.beginPath(); ctx.arc(px + 35, by - 80 - r * 120, 8 + r * 20, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillRect(px, by, step + 1, 300);
      }
    }
  }

  _bgClouds() {
    const ctx = this.ctx, W = this.W, H = this.H;
    const off = this.cam.x * this.cam.ppm * 0.15;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 6; i++) {
      const px = ((i * 260 - off) % (W + 300) + W + 300) % (W + 300) - 150;
      const py = H * (0.12 + (i % 3) * 0.1) + (this.cam.y - 2.6) * this.cam.ppm * 0.2;
      if (py < -60 || py > H) continue;
      ctx.beginPath();
      ctx.ellipse(px, py, 60, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(px + 30, py - 10, 34, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _distanceMarks(gy) {
    const ctx = this.ctx, ppm = this.cam.ppm;
    let step = 5;
    if (ppm < 30) step = 10;
    if (ppm < 14) step = 25;
    if (ppm < 7) step = 50;
    const x0 = Math.floor((this.cam.x - this.W / 2 / ppm) / step) * step;
    const x1 = this.cam.x + this.W / 2 / ppm;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    for (let m = x0; m <= x1; m += step) {
      if (m < 0) continue;
      const px = this.sx(m);
      ctx.fillRect(px, gy, 2, 14);
      if (m % (step * 2) === 0) ctx.fillText(`${m}m`, px + 4, gy + 26);
    }
  }

  _objects(w) {
    const ctx = this.ctx, ppm = this.cam.ppm;
    const left = this.cam.x - this.W / 2 / ppm - 3, right = this.cam.x + this.W / 2 / ppm + 3;
    for (const o of w.objs) {
      if (o.dead || o.x < left || o.x > right) continue;
      const X = this.sx(o.x), Y = this.sy(o.y);
      if (Y < -50 || Y > this.H + 50) continue;
      if (o.type === 'coin') {
        const r = Math.max(4, 0.32 * ppm);
        ctx.fillStyle = '#f5b301'; ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd95a'; ctx.beginPath(); ctx.arc(X - r * 0.15, Y - r * 0.15, r * 0.65, 0, Math.PI * 2); ctx.fill();
      } else if (o.type === 'balloon') {
        const r = Math.max(8, 0.62 * ppm), by = Y + Math.sin(o.ph) * r * 0.15;
        ctx.strokeStyle = 'rgba(60,60,80,0.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(X, by + r); ctx.quadraticCurveTo(X + r * 0.3, by + r * 1.8, X, by + r * 2.4); ctx.stroke();
        ctx.fillStyle = o.color; ctx.beginPath(); ctx.ellipse(X, by, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(X - r * 0.3, by - r * 0.35, r * 0.18, r * 0.3, -0.5, 0, Math.PI * 2); ctx.fill();
      } else if (o.type === 'ring') {
        const r = Math.max(12, 1.05 * ppm);
        ctx.lineWidth = Math.max(3, r * 0.18);
        ctx.strokeStyle = 'rgba(80,220,255,0.9)';
        ctx.beginPath(); ctx.ellipse(X, Y, r * 0.45, r, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(1, r * 0.06);
        ctx.beginPath(); ctx.ellipse(X, Y, r * 0.45, r, 0, 0, Math.PI * 2); ctx.stroke();
        // 矢印
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.moveTo(X + r * 0.7, Y); ctx.lineTo(X + r * 0.35, Y - r * 0.22); ctx.lineTo(X + r * 0.35, Y + r * 0.22); ctx.fill();
      } else if (o.type === 'bird') {
        const s = Math.max(8, 0.55 * ppm), f = Math.sin(o.ph) * 0.6;
        ctx.fillStyle = '#3b3f58';
        ctx.beginPath(); ctx.ellipse(X, Y, s * 0.7, s * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(X - s * 0.2, Y); ctx.lineTo(X + s * 0.3, Y - s * (0.2 + f)); ctx.lineTo(X + s * 0.5, Y); ctx.fill();
        ctx.fillStyle = '#f2a33a'; ctx.beginPath(); ctx.moveTo(X - s * 0.65, Y - s * 0.05); ctx.lineTo(X - s * 0.95, Y + s * 0.05); ctx.lineTo(X - s * 0.65, Y + s * 0.12); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X - s * 0.4, Y - s * 0.1, s * 0.1, 0, Math.PI * 2); ctx.fill();
      } else if (o.type === 'cloud') {
        const w = o.w * ppm, h = Math.max(10, 0.8 * ppm), sq = (o.hit || 0) * 0.3;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(X, Y + h * sq * 0.3, w / 2, h * (0.5 - sq * 0.2), 0, 0, Math.PI * 2);
        ctx.ellipse(X - w * 0.18, Y - h * 0.3, w * 0.2, h * 0.5, 0, 0, Math.PI * 2);
        ctx.ellipse(X + w * 0.15, Y - h * 0.35, w * 0.24, h * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(160,190,230,0.5)';
        ctx.beginPath(); ctx.ellipse(X, Y + h * 0.25, w * 0.45, h * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      } else if (o.type === 'tramp') {
        const w = o.w * ppm, h = Math.max(6, 0.45 * ppm), sq = (o.hit || 0);
        ctx.fillStyle = '#2f3550';
        ctx.fillRect(X - w / 2, Y - h, w * 0.08, h); ctx.fillRect(X + w / 2 - w * 0.08, Y - h, w * 0.08, h);
        ctx.fillStyle = '#ff5d7a';
        ctx.beginPath(); ctx.moveTo(X - w / 2, Y - h); ctx.quadraticCurveTo(X, Y - h + sq * h * 1.2, X + w / 2, Y - h);
        ctx.lineTo(X + w / 2, Y - h * 0.75); ctx.quadraticCurveTo(X, Y - h * 0.75 + sq * h * 1.2, X - w / 2, Y - h * 0.75); ctx.fill();
      }
    }
  }

  _swing(w, game) {
    const ctx = this.ctx, ppm = this.cam.ppm;
    const px = this.sx(0), py = this.sy(CFG.pivotY), gy = this.sy(0);
    if (px < -200 || px > this.W + 200) return;
    // 支柱
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#d0573f'; ctx.lineWidth = Math.max(4, 0.16 * ppm);
    const spread = 1.5 * ppm;
    ctx.beginPath(); ctx.moveTo(px - spread, gy); ctx.lineTo(px - 0.15 * ppm, py); ctx.lineTo(px + 0.15 * ppm, py); ctx.lineTo(px + spread, gy); ctx.stroke();
    ctx.strokeStyle = '#a8402e'; ctx.lineWidth = Math.max(3, 0.12 * ppm);
    ctx.beginPath(); ctx.moveTo(px - 0.5 * ppm, py); ctx.lineTo(px + 0.5 * ppm, py); ctx.stroke();

    // ロープと座席（飛んだ後は空の座席が揺れ続ける）
    const th = w.phase === 'swing' ? w.theta : game.emptySeat.theta;
    const L = CFG.ropeLen;
    const sxp = this.sx(L * Math.sin(th)), syp = this.sy(CFG.pivotY - L * Math.cos(th));
    ctx.strokeStyle = '#6b7088'; ctx.lineWidth = Math.max(2, 0.05 * ppm);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(sxp, syp); ctx.stroke();
    ctx.save(); ctx.translate(sxp, syp); ctx.rotate(-th);
    ctx.fillStyle = '#7a4a2b'; ctx.fillRect(-0.35 * ppm, -0.03 * ppm, 0.7 * ppm, 0.12 * ppm);
    ctx.restore();
    ctx.fillStyle = '#3a3f55'; ctx.beginPath(); ctx.arc(px, py, Math.max(3, 0.08 * ppm), 0, Math.PI * 2); ctx.fill();

    if (w.phase === 'swing') this._kid(sxp, syp, -th, game, true);
  }

  /** キャラクター。onSwing のときは座った姿勢 */
  _kid(X, Y, ang, game, onSwing, flyPose = 0) {
    const ctx = this.ctx, s = this.cam.ppm;
    ctx.save();
    ctx.translate(X, Y); ctx.rotate(ang);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const lw = Math.max(3, 0.13 * s);
    if (onSwing) {
      // 押している間は足を曲げて前かがみ、離すと足を伸ばして体を反らす
      const bent = game.world && game.world.legsBent;
      const t = game.legT; // 0=伸ばす 1=曲げる（なめらかに）
      const lean = lerp(-0.3, 0.25, t);
      ctx.strokeStyle = '#2c3e70'; ctx.lineWidth = lw;
      const knee = { x: lerp(0.42, 0.38, t) * s, y: lerp(-0.08, 0, t) * s };
      const foot = { x: lerp(0.86, 0.12, t) * s, y: lerp(-0.2, 0.4, t) * s };
      ctx.beginPath(); ctx.moveTo(0, -0.05 * s); ctx.lineTo(knee.x, knee.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
      ctx.fillStyle = '#e8553e'; ctx.beginPath(); ctx.ellipse(foot.x + 0.04 * s, foot.y, 0.1 * s, 0.06 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.rotate(lean);
      ctx.fillStyle = '#ffb02e';
      roundRect(ctx, -0.18 * s, -0.62 * s, 0.36 * s, 0.6 * s, 0.14 * s); ctx.fill();
      // 腕（ロープをつかむ）
      ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = lw * 0.85;
      ctx.beginPath(); ctx.moveTo(0, -0.5 * s); ctx.lineTo(0.05 * s, -0.75 * s); ctx.stroke();
      this._head(0, -0.85 * s, s, bent ? 1 : 0);
      ctx.restore();
    } else {
      // 飛行中: 手足を広げる
      const spread = flyPose;
      ctx.strokeStyle = '#2c3e70'; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(-0.05 * s, 0.05 * s); ctx.lineTo(-0.2 * s - spread * 0.1 * s, 0.5 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.05 * s, 0.05 * s); ctx.lineTo(0.22 * s + spread * 0.12 * s, 0.48 * s); ctx.stroke();
      ctx.fillStyle = '#ffb02e';
      roundRect(ctx, -0.18 * s, -0.5 * s, 0.36 * s, 0.6 * s, 0.14 * s); ctx.fill();
      ctx.strokeStyle = '#f2c9a0'; ctx.lineWidth = lw * 0.85;
      const armUp = 0.3 + spread * 0.5;
      ctx.beginPath(); ctx.moveTo(-0.12 * s, -0.35 * s); ctx.lineTo(-0.45 * s, -0.35 * s - armUp * 0.4 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.12 * s, -0.35 * s); ctx.lineTo(0.45 * s, -0.35 * s - armUp * 0.4 * s); ctx.stroke();
      this._head(0, -0.72 * s, s, 2);
    }
    ctx.restore();
  }

  _head(x, y, s, face) {
    const ctx = this.ctx;
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath(); ctx.arc(x, y, 0.22 * s, 0, Math.PI * 2); ctx.fill();
    // 帽子
    ctx.fillStyle = '#3a7bd5';
    ctx.beginPath(); ctx.arc(x, y - 0.03 * s, 0.23 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    ctx.fillRect(x, y - 0.08 * s, 0.3 * s, 0.06 * s);
    // 目と口
    ctx.fillStyle = '#2a2a3a';
    ctx.beginPath(); ctx.arc(x + 0.1 * s, y + 0.02 * s, 0.03 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2a2a3a'; ctx.lineWidth = Math.max(1, 0.025 * s);
    ctx.beginPath();
    if (face === 2) { ctx.arc(x + 0.08 * s, y + 0.1 * s, 0.05 * s, 0, Math.PI * 2); }
    else if (face === 1) { ctx.arc(x + 0.08 * s, y + 0.08 * s, 0.06 * s, 0.1, Math.PI - 0.1); }
    else { ctx.moveTo(x + 0.04 * s, y + 0.1 * s); ctx.lineTo(x + 0.12 * s, y + 0.1 * s); }
    ctx.stroke();
  }

  _player(w, game) {
    const ctx = this.ctx, p = w.p, s = this.cam.ppm;
    const X = this.sx(p.x), Y = this.sy(p.y);
    // 影
    const gy = this.sy(0);
    if (gy < this.H) {
      const a = Math.max(0, 0.35 - p.y * 0.02);
      ctx.fillStyle = `rgba(0,0,0,${a})`;
      ctx.beginPath(); ctx.ellipse(X, gy + 2, 0.45 * s, 0.1 * s, 0, 0, Math.PI * 2); ctx.fill();
    }
    // グライダー
    if (w.gliding && w.glideLeft > 0 && p.vy <= 0 && w.phase === 'fly') {
      ctx.fillStyle = '#7b5cff';
      ctx.beginPath();
      ctx.moveTo(X - 1.0 * s, Y - 0.9 * s); ctx.quadraticCurveTo(X, Y - 1.6 * s, X + 1.0 * s, Y - 0.9 * s);
      ctx.quadraticCurveTo(X, Y - 1.2 * s, X - 1.0 * s, Y - 0.9 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(60,60,80,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X - 0.9 * s, Y - 0.9 * s); ctx.lineTo(X, Y - 0.3 * s); ctx.lineTo(X + 0.9 * s, Y - 0.9 * s); ctx.stroke();
    }
    if (w.phase === 'fly') {
      const rot = w.gliding && w.glideLeft > 0 ? 0 : p.rot;
      this._kid(X, Y, rot, game, false, game.flapAnim);
    } else {
      // 地面ですべる・止まる
      this._kid(X, Y - 0.1 * s, w.phase === 'done' ? 0 : -Math.PI / 2 * Math.min(1, Math.abs(p.vx) / 3), game, false, 0);
    }
  }

  _fx(game) {
    const ctx = this.ctx, s = this.cam.ppm;
    for (const f of game.fx) {
      const X = this.sx(f.x), Y = this.sy(f.y);
      const a = Math.max(0, f.life / f.max);
      if (f.kind === 'dot') {
        ctx.fillStyle = f.color; ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(X, Y, f.size * (0.5 + a * 0.5), 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === 'ringfx') {
        ctx.strokeStyle = f.color; ctx.globalAlpha = a; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(X, Y, (1 - a) * f.size * s + 4, 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === 'text') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.font = `900 ${f.size}px sans-serif`; ctx.textAlign = 'center';
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,30,60,0.8)';
        const yy = f.screen ? f.y - (1 - a) * 30 : Y - (1 - a) * 40;
        const xx = f.screen ? f.x : X;
        ctx.strokeText(f.text, xx, yy);
        ctx.fillStyle = f.color; ctx.fillText(f.text, xx, yy);
      } else if (f.kind === 'line') {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.globalAlpha = a; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - f.len * s, Y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** こぐタイミングと飛び出し方向のガイド */
  _swingGuide(w, game) {
    const ctx = this.ctx, s = this.cam.ppm;
    const sp = w.seatPos();
    const X = this.sx(sp.x), Y = this.sy(sp.y + 0.5);
    const r = w.swingRatio();
    const towardApex = w.theta * w.omega > 0;
    const target = towardApex ? w.apexCount + 1 : w.apexCount;
    const canPump = target !== w.lastPumpApex;

    // タイミングリング: 正しい側の端に近づいたときだけ出す
    //   前側で足を伸ばしている → 「押す」、後ろ側で足を曲げている → 「離す」
    const wantPress = !w.legsBent && w.theta > 0;
    const wantRelease = w.legsBent && w.theta < 0;
    const nearApex = towardApex || r <= CFG.goodRatio;
    if (canPump && (wantPress || wantRelease) && nearApex && Math.abs(w.theta) > 0.12) {
      // 外側の輪が縮んできて、目標の輪にぴったり重なる瞬間 = 端で止まる瞬間（PERFECT の真ん中）。
      // 端を過ぎた後（遅れ気味）は輪は重なったまま薄くなっていく。
      const inPerfect = r <= CFG.perfectRatio, inGood = r <= CFG.goodRatio;
      const R0 = 0.6 * s;
      const rad = towardApex ? R0 + r * 1.8 * s : R0;
      const fade = towardApex ? 1 : Math.max(0, 1 - r / CFG.goodRatio);
      // 目標の輪（PERFECT 中は塗って光らせる）
      ctx.lineWidth = Math.max(3, 0.07 * s);
      ctx.strokeStyle = 'rgba(255,225,77,0.85)';
      ctx.beginPath(); ctx.arc(X, Y, R0, 0, Math.PI * 2); ctx.stroke();
      if (inPerfect) {
        ctx.fillStyle = `rgba(255,225,77,${0.18 * fade})`;
        ctx.beginPath(); ctx.arc(X, Y, R0, 0, Math.PI * 2); ctx.fill();
      }
      // 縮んでくる輪
      if (towardApex) {
        ctx.lineWidth = Math.max(3, 0.08 * s);
        ctx.strokeStyle = inPerfect ? '#ffe14d' : inGood ? 'rgba(130,230,140,0.95)' : 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(X, Y, rad, 0, Math.PI * 2); ctx.stroke();
      }
      if (inGood) {
        const label = wantPress ? '押す' : '離す';
        ctx.globalAlpha = Math.max(0.3, fade);
        ctx.font = `900 ${Math.max(14, 0.32 * s)}px sans-serif`; ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(30,30,60,0.8)';
        ctx.strokeText(label, X, Y - rad - 8);
        ctx.fillStyle = inPerfect ? '#ffe14d' : '#9be8a5'; ctx.fillText(label, X, Y - rad - 8);
        ctx.globalAlpha = 1;
      }
    }

    // 飛び出し矢印（前に振れているときだけ）
    const pv = w.previewLaunch();
    if (pv.vx > 0.5 && w.theta > 0 && pv.speed > 3) {
      const len = Math.min(3, pv.speed * 0.12) * s;
      const ang = Math.atan2(pv.vy, pv.vx);
      const col = pv.grade === 'PERFECT' ? '#ffe14d' : pv.grade === 'GOOD' ? '#7fe08a' : 'rgba(255,255,255,0.6)';
      ctx.save(); ctx.translate(X, Y); ctx.rotate(-ang);
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(3, 0.08 * s);
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(0.3 * s, 0); ctx.lineTo(len, 0); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(len + 12, 0); ctx.lineTo(len - 4, -9); ctx.lineTo(len - 4, 9); ctx.fill();
      ctx.restore();
    }
    // 理想角のライン（うっすら）
    const ia = CFG.idealLaunchDeg * Math.PI / 180;
    const px = this.sx(0), py = this.sy(CFG.pivotY);
    const L = CFG.ropeLen * s;
    ctx.strokeStyle = 'rgba(255,225,77,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.sin(ia) * L * 1.15, py + Math.cos(ia) * L * 1.15); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

