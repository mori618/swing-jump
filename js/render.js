/**
 * render.js — キャンバス描画
 * ワールド座標（m, 上が正）→ 画面座標への変換はカメラが持つ。
 */
'use strict';

const INK = '#2f170b';                 // 輪郭の色
const FONT = '"Zen Maru Gothic","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';
const FISH_M = 1.65;                   // たい焼きの絵の大きさ（m）。当たり判定は CFG.bodyR のまま

function lerp(a, b, t) { return a + (b - a) * t; }
function parseColor(c) {
  if (c[0] === '#') { const v = parseInt(c.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  return c.match(/\d+/g).slice(0, 3).map(Number);
}
function lerpColor(a, b, t) {
  const pa = parseColor(a), pb = parseColor(b);
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',')})`;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ===== 絵の部品（どの画面でも同じものを使う） ===== */
const Art = {
  /** 輪郭つきの線（柱・枝など） */
  bar(g, x1, y1, x2, y2, w, color, edge = 3) {
    g.lineCap = 'round';
    g.strokeStyle = INK; g.lineWidth = w + edge * 2;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.strokeStyle = color; g.lineWidth = w; g.stroke();
  },
  rope(g, x1, y1, x2, y2, w) {
    this.bar(g, x1, y1, x2, y2, w, '#e2b777', Math.max(1.2, w * 0.42));
    g.save(); g.lineCap = 'butt'; g.strokeStyle = '#b07f3f'; g.lineWidth = w;
    g.setLineDash([Math.max(1, w * 0.4), Math.max(3, w * 1.4)]); g.stroke(); g.restore();
  },
  /** 葉のかたまり。丸を重ねて作る */
  leaf(g, x, y, r, color) {
    g.fillStyle = color; g.beginPath();
    for (const [a, b, c] of [[0, 0, 1], [0.95, 0.25, 0.8], [-0.95, 0.2, 0.82], [0.35, -0.6, 0.75], [-0.45, -0.55, 0.7]]) {
      g.moveTo(x + a * r + c * r, y + b * r); g.arc(x + a * r, y + b * r, c * r, 0, Math.PI * 2);
    }
    g.fill();
  },
  cloud(g, x, y, r, color) {
    g.fillStyle = color; g.beginPath();
    for (const [a, b, c] of [[0, 0, 1], [1, 0.25, 0.78], [-1, 0.3, 0.7]]) {
      g.moveTo(x + a * r + c * r, y + b * r); g.arc(x + a * r, y + b * r, c * r, 0, Math.PI * 2);
    }
    // 下のふち。重なりがすけて見えないように、丸と同じひとつの形にまとめて塗る
    const q = r * 0.325, by = y + r * 0.675;
    for (const ex of [x - r * 1.33, x + r * 1.43]) { g.moveTo(ex + q, by); g.arc(ex, by, q, 0, Math.PI * 2); }
    g.rect(x - r * 1.33, by - q, r * 2.76, q * 2);
    g.fill();
  },
  trunk(g, x, w, y0, y1) {
    g.fillStyle = '#9a6238'; g.strokeStyle = INK; g.lineWidth = Math.max(2, w * 0.055); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x, y0); g.lineTo(x - w * 0.06, y1); g.lineTo(x + w * 1.08, y1); g.lineTo(x + w, y0); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#70421f'; g.lineWidth = Math.max(2, w * 0.05); g.lineCap = 'round';
    const h = y1 - y0;
    for (const [a, b, c] of [[0.3, 0.12, 0.3], [0.66, 0.34, 0.56], [0.36, 0.6, 0.78]]) {
      g.beginPath(); g.moveTo(x + w * a, y0 + h * b); g.quadraticCurveTo(x + w * (a + 0.06), y0 + h * (b + c) / 2, x + w * (a - 0.02), y0 + h * c); g.stroke();
    }
  },
  plank(g, x, y, w, h) {
    roundRect(g, x - w / 2, y - h / 2, w, h, h * 0.35);
    g.fillStyle = '#b86f35'; g.fill(); g.strokeStyle = INK; g.lineWidth = h * 0.32; g.stroke();
  },
  board(g, x, y, w, h) {
    const e = Math.max(4, h * 0.036);
    roundRect(g, x, y, w, h, h * 0.11);
    g.fillStyle = '#c9803f'; g.fill(); g.strokeStyle = INK; g.lineWidth = e; g.stroke();
    g.strokeStyle = '#a5642c'; g.lineWidth = e * 0.66; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x + w * 0.08, y + h * 0.085); g.lineTo(x + w * 0.34, y + h * 0.085);
    g.moveTo(x + w * 0.62, y + h * 0.92); g.lineTo(x + w * 0.92, y + h * 0.92); g.stroke();
  },
  /** たい焼き。絵は左向きなので反転して右へ向ける */
  fish(g, img, x, y, size, rot = 0) {
    if (!img || !img.complete || !img.naturalWidth) return;
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(-1, 1);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, -size / 2, -size / 2, size, size); g.restore();
  },
  text(g, s, x, y, size, color, { align = 'center', edge = INK, ew = 0.24 } = {}) {
    g.font = `900 ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    if (edge) { g.strokeStyle = edge; g.lineWidth = size * ew; g.strokeText(s, x, y); }
    g.fillStyle = color; g.fillText(s, x, y);
  },
  coin(g, x, y, r) {
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = '#ffd24a'; g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(1.5, r * 0.3); g.stroke();
    g.strokeStyle = '#b8791a'; g.lineWidth = Math.max(1.2, r * 0.26); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y - r * 0.4); g.lineTo(x, y + r * 0.4); g.stroke();
  },
  balloon(g, x, y, r, color) {
    const lw = Math.max(1.5, r * 0.16);
    g.strokeStyle = INK; g.lineWidth = lw * 0.7; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x, y + r * 1.1); g.quadraticCurveTo(x + r * 0.35, y + r * 1.8, x, y + r * 2.5); g.stroke();
    g.fillStyle = color; g.lineWidth = lw;
    g.beginPath(); g.moveTo(x - r * 0.18, y + r * 1.22); g.lineTo(x, y + r * 0.95); g.lineTo(x + r * 0.18, y + r * 1.22); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(x, y, r * 0.88, r, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  },
  /** 風のリング。half: 0=奥の半分 1=手前の半分（たい焼きがくぐって見えるように分けて描く） */
  ring(g, x, y, r, half) {
    const a0 = half ? -Math.PI / 2 : Math.PI / 2;
    g.lineCap = 'butt';
    for (const [c, w] of [[INK, 0.33], ['#ee6a25', 0.18]]) {
      g.strokeStyle = c; g.lineWidth = r * w;
      g.beginPath(); g.ellipse(x, y, r * 0.46, r, 0, a0 - 0.03, a0 + Math.PI + 0.03); g.stroke();
    }
  },
  bird(g, x, y, s, flap) {
    g.strokeStyle = INK; g.lineWidth = Math.max(1.5, s * 0.13); g.lineJoin = 'round';
    g.fillStyle = '#ee6a25'; g.beginPath(); g.moveTo(x - s * 0.62, y - s * 0.12); g.lineTo(x - s * 1.02, y + s * 0.03); g.lineTo(x - s * 0.6, y + s * 0.18); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff3d6'; g.beginPath(); g.ellipse(x, y, s * 0.74, s * 0.56, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#7cc3d9'; g.beginPath(); g.moveTo(x - s * 0.16, y); g.quadraticCurveTo(x + s * 0.3, y - s * (0.55 + flap), x + s * 0.7, y - s * (0.35 + flap)); g.quadraticCurveTo(x + s * 0.6, y + s * 0.1, x - s * 0.16, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(x - s * 0.38, y - s * 0.12, s * 0.09, 0, Math.PI * 2); g.fill();
  },
  glider(g, x, y, w) {
    const P = (a, b) => [x + a * w, y + b * w];
    g.strokeStyle = INK; g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = w * 0.024;
    g.beginPath(); g.moveTo(...P(-0.4, 0.05)); g.lineTo(...P(-0.04, 0.27)); g.moveTo(...P(0.4, 0.05)); g.lineTo(...P(0.04, 0.27)); g.stroke();
    g.lineWidth = w * 0.03;
    g.fillStyle = '#4a9441'; g.beginPath(); g.moveTo(...P(-0.5, 0.07));
    g.quadraticCurveTo(...P(-0.42, -0.22), ...P(0, -0.23)); g.quadraticCurveTo(...P(0.42, -0.22), ...P(0.5, 0.07));
    g.quadraticCurveTo(...P(0.33, -0.02), ...P(0.17, 0.06)); g.quadraticCurveTo(...P(0, -0.03), ...P(-0.17, 0.06)); g.quadraticCurveTo(...P(-0.33, -0.02), ...P(-0.5, 0.07));
    g.fill(); g.stroke();
    g.fillStyle = '#fff3d6'; g.beginPath(); g.moveTo(...P(-0.17, 0.06));
    g.quadraticCurveTo(...P(-0.15, -0.15), ...P(0, -0.23)); g.quadraticCurveTo(...P(0.15, -0.15), ...P(0.17, 0.06)); g.quadraticCurveTo(...P(0, -0.03), ...P(-0.17, 0.06));
    g.fill(); g.stroke();
  },
  sky(g, W, H, c0, c1) {
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, c0); s.addColorStop(1, c1);
    g.fillStyle = s; g.fillRect(0, 0, W, H);
  },
  /** ゆるく波うつ草の地面 */
  grass(g, W, H, y, color = '#4a9441') {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, y + 10);
    g.bezierCurveTo(W * 0.25, y - 12, W * 0.4, y - 4, W * 0.52, y + 2); g.bezierCurveTo(W * 0.7, y + 10, W * 0.86, y + 2, W, y - 8);
    g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
  },
};

/* ===== タイトル・終わり・そのほかの画面の背景 ===== */
const Scene = {
  back(g, W, H) {
    const z = ZONES[0];
    Art.sky(g, W, H, z.sky[0], z.sky[1]);
    const r = Math.min(W, H) * 0.17;
    Art.leaf(g, W * 0.9, H * 0.34, r, z.far); Art.leaf(g, W * 0.1, H * 0.58, r * 1.1, z.far); Art.leaf(g, W * 0.86, H * 0.76, r, z.far);
  },
  /** 題字の看板とブランコ。戻り値は、たい焼きとボタンの位置決めに使う */
  title(g, W, H, o) {
    const w = o.w, cx = w / 2, T = o.top, yG = o.ground;
    this.back(g, W, H);
    const total = yG - T, bh = clamp(total * 0.32, 88, 190), bw = Math.min(bh * 1.84, w - 44), h = bw / 1.84;
    const by = T + (o.wide ? 26 : clamp(total * 0.12, 42, 80)), pillTop = yG - 62, plankY = pillTop - 18;
    const tw = Math.min(110, w * 0.24);
    Art.trunk(g, -tw * 0.36, tw, -10, yG + 24);
    Art.bar(g, tw * 0.4, by - 34, cx + bw * 0.56, by - 48, 18, '#9a6238');
    Art.leaf(g, cx + bw * 0.42, by - 76, 48, '#5fa84c'); Art.leaf(g, 56, by - 84, 56, '#4a9441'); Art.leaf(g, cx, by - 94, 40, '#5fa84c');
    for (const s of [-0.32, 0.32]) Art.rope(g, cx + bw * s, by - 40, cx + bw * s, by + 6, 6);
    // 看板の下のブランコ。ゆっくりゆれる
    const sb = by + h, len = plankY - sb, size = Math.min(170, len * 0.86, w * 0.44), dx = Math.sin(o.t * 1.5) * Math.min(9, len * 0.06);
    const half = size * 0.52;
    for (const s of [-1, 1]) Art.rope(g, cx + half * s, sb - 6, cx + half * s + dx, plankY, 6);
    Art.fish(g, o.img, cx + dx, plankY - 6 - size * 0.36, size, -dx * 0.004);
    Art.plank(g, cx + dx, plankY, half * 2 + 28, 15);
    Art.board(g, cx - bw / 2, by, bw, h);
    const fs = bw * 0.183;
    Art.text(g, 'スウィング', cx, by + h * 0.445, fs, '#fff3d6', { ew: 0.34 });
    Art.text(g, 'ジャンプ', cx, by + h * 0.85, fs, '#fff3d6', { ew: 0.34 });
    Art.grass(g, W, H, yG);
    return { cx, fishY: plankY - 6 - size * 0.36, half, pillTop };
  },
  /** 記録の看板。シェアする画像にも使う */
  result(g, W, H, o) {
    const w = o.w, cx = w / 2, yG = o.ground;
    this.back(g, W, H);
    const top = o.top, total = yG - top, bh = clamp(total * 0.34, 96, 180), bw = Math.min(334, w - 44), by = yG - 24 - bh;
    const s = Math.min(1, bw / 334, bh / 176);
    Art.bar(g, -20, top, w + (o.wide ? 0 : 20), top, 18, '#9a6238');
    Art.leaf(g, 18, top - 10, 40, '#4a9441'); Art.leaf(g, w - 16, top - 10, 40, '#5fa84c');
    for (const k of [-0.33, 0.33]) Art.rope(g, cx + bw * k, top + 8, cx + bw * k, by + 6, 6);
    const size = Math.min(210, (by - top - 16) / 0.76, bw * 0.62);
    if (size > 30) Art.fish(g, o.img, cx, by - 4 - size * 0.37, size, -0.03);
    Art.board(g, cx - bw / 2, by, bw, bh);
    // 記録
    const num = o.dist.toLocaleString('en-US'), fs = 78 * s;
    g.font = `900 ${fs}px ${FONT}`; const nw = g.measureText(num).width; g.font = `900 ${fs * 0.45}px ${FONT}`; const mw = g.measureText('m').width;
    const x0 = cx - (nw + mw + 4) / 2, ny = by + bh * 0.57;
    Art.text(g, num, x0, ny, fs, '#fff3d6', { align: 'left' }); Art.text(g, 'm', x0 + nw + 4, ny, fs * 0.45, '#fff3d6', { align: 'left' });
    const ry = by + bh * 0.85, rs = Math.max(14, 19 * s);
    if (o.earn == null) Art.text(g, o.note, cx, ry, rs, '#ffe08a');
    else {
      Art.text(g, o.note, cx - bw * 0.42, ry, rs, o.isNew ? '#ffe08a' : '#fff3d6', { align: 'left' });
      Art.text(g, `+${o.earn.toLocaleString('en-US')}`, cx + bw * 0.42, ry, rs, '#fff3d6', { align: 'right' });
      Art.coin(g, cx + bw * 0.42 - g.measureText(`+${o.earn.toLocaleString('en-US')}`).width - rs * 0.95, ry - rs * 0.36, rs * 0.58);
    }
    Art.grass(g, W, H, yG);
  },
  /** 強化・ランキング・えらぶ画面の背景 */
  plain(g, W, H) {
    this.back(g, W, H);
    Art.leaf(g, W * 0.04, -6, 60, '#4a9441'); Art.leaf(g, W * 0.94, -10, 54, '#5fa84c');
  },
};

class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 0; this.H = 0; this.dpr = 1;
    this.img = null;            // 今えらんでいるたい焼き
    this.cam = { x: 0, y: 3.2, ppm: 60 };
    this.stars = [];
    const R = mulberry32(42);
    for (let i = 0; i < 90; i++) this.stars.push({ x: R(), y: R(), s: R() * 1.6 + 0.6 });
    this.resize();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * this.dpr);
    this.cv.height = Math.round(this.H * this.dpr);
  }

  /** 画面の「ブランコ時」の基準スケール */
  basePPM() { return Math.min(this.W / 6.9, this.H / 9); }

  sx(x) { return this.W / 2 + (x - this.cam.x) * this.cam.ppm; }
  sy(y) { return this.H * 0.5 - (y - this.cam.y) * this.cam.ppm; }
  fishSize() { return Math.max(FISH_M * this.cam.ppm, 58); }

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

  begin() { this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); return this.ctx; }

  draw(game) {
    const ctx = this.begin(), W = this.W, H = this.H, w = game.world;

    // ゾーンの色（境目はなめらかに）
    const x = w.p ? w.p.x : 0;
    const z = zoneAt(x), nz = nextZone(x);
    let t = 0;
    if (nz) t = Math.max(0, Math.min(1, (x - (nz.at - 40)) / 40));
    const mix = (a, b) => nz && t > 0 ? lerpColor(a, b, t) : a;
    const col = key => mix(z[key], (nz || z)[key]);

    // 空（高く上がるほど濃く）
    const hFac = Math.min(1, Math.max(0, (this.cam.y - 18) / 60));
    Art.sky(ctx, W, H, lerpColor(mix(z.sky[0], (nz || z).sky[0]), '#27549c', hFac * 0.7), mix(z.sky[1], (nz || z).sky[1]));

    // 星（宇宙・高高度）
    const starA = Math.max(hFac * 0.7, z.name === '宇宙' ? 1 : (nz && nz.name === '宇宙' ? t : 0));
    if (starA > 0.02) {
      ctx.fillStyle = `rgba(255,255,255,${starA})`;
      for (const s of this.stars) {
        const px = ((s.x * W * 2 - this.cam.x * 2) % W + W) % W;
        ctx.beginPath(); ctx.arc(px, s.y * H * 0.8, s.s, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (z.name !== '宇宙') this._bgClouds(1 - starA);
    // 遠景・中景（パララックス）。となりのゾーンとは重ねてなじませる
    this._scenery(z, 1);
    if (nz && t > 0) this._scenery(nz, t);

    // 地面
    const gy = this.sy(0);
    if (gy < H) {
      ctx.fillStyle = col('ground'); ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = col('grass'); ctx.fillRect(0, gy, W, Math.max(5, this.cam.ppm * 0.2));
      this._distanceMarks(gy, (t > 0.5 ? nz : z).mark);
    }

    this._tree(gy);
    this._objects(w, 0);
    this._swing(w, game);
    this._fx(game, true);
    if (w.p) this._player(w, game);
    this._objects(w, 1);
    this._fx(game);
    if (w.phase === 'swing') this._aim(w);
  }

  /** 遠くと中くらいの景色。ゾーンごとに形を変える */
  _scenery(z, alpha) {
    const ctx = this.ctx, W = this.W, H = this.H;
    if (alpha <= 0.01) return;
    ctx.globalAlpha = alpha;
    const rnd = (i, k) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1;
    const layer = (par, step, base, fn) => {
      const off = this.cam.x * 56 * par, by = H * 0.7 + (this.cam.y - 2.6) * 56 * par * 0.35 + base;
      if (by > H + 260) return;
      const start = Math.floor(off / step) - 1;
      for (let i = start; i < start + W / step + 3; i++) fn(i, i * step - off, by, k => rnd(i, k));
    };
    const fillDown = (x, y, w) => { if (y < H) ctx.fillRect(x, y, w, H - y); };
    const n = z.name;
    // 遠景
    layer(0.08, 150, 0, (i, x, by, r) => {
      ctx.fillStyle = z.far;
      if (n === '公園' || n === '住宅街') { Art.leaf(ctx, x + 60, by - 105 - r(1) * 60, 50 + r(2) * 26, z.far); fillDown(x - 1, by - 100, 152); }
      else if (n === '海辺') { ctx.fillRect(x - 1, by - 120, 152, 1000); if (r(1) > 0.6) { ctx.beginPath(); ctx.ellipse(x + 70, by - 120, 70, 26, 0, Math.PI, 0); ctx.fill(); } }
      else if (n === '山') { ctx.beginPath(); ctx.moveTo(x - 90, by + 20); ctx.lineTo(x + 75, by - 190 - r(1) * 90); ctx.lineTo(x + 240, by + 20); ctx.fill(); fillDown(x - 1, by + 18, 152); }
      else if (n === '雲の上') { ctx.beginPath(); ctx.arc(x + 70, by - 80 - r(1) * 30, 70 + r(2) * 24, 0, Math.PI * 2); ctx.fill(); fillDown(x - 1, by - 80, 152); }
      else if (r(1) > 0.45) { const y = by - 200 - r(2) * 260, q = 18 + r(3) * 26; ctx.fillStyle = ['#e9a36b', '#8fc1d9', '#c79be0'][Math.floor(r(4) * 3)]; ctx.beginPath(); ctx.arc(x + 70, y, q, 0, Math.PI * 2); ctx.fill(); if (r(5) > 0.5) { ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x + 70, y, q * 1.6, q * 0.42, -0.25, 0, Math.PI * 2); ctx.stroke(); } }
    });
    // 中景
    const step = 84;
    layer(0.25, step, 0, (i, x, by, r) => {
      ctx.fillStyle = z.near;
      if (n === '公園') { Art.leaf(ctx, x + 42, by - 14 - r(1) * 26, 34 + r(2) * 16, z.near); fillDown(x - 1, by - 8, step + 2); }
      else if (n === '住宅街') {
        const h = 54 + r(1) * 62, hw = 62; ctx.fillStyle = r(3) > 0.5 ? z.near : '#e0b183';
        ctx.fillRect(x + 8, by - h, hw, h + 4); ctx.fillStyle = r(3) > 0.5 ? '#a8593f' : '#6b8fa8';
        ctx.beginPath(); ctx.moveTo(x, by - h + 2); ctx.lineTo(x + 8 + hw / 2, by - h - 30); ctx.lineTo(x + hw + 16, by - h + 2); ctx.fill();
        ctx.fillStyle = '#fff3d6'; ctx.fillRect(x + 19, by - h + 16, 14, 15); ctx.fillRect(x + 45, by - h + 16, 14, 15);
        ctx.fillStyle = '#8fb87a'; fillDown(x - 1, by, step + 2);
      }
      else if (n === '海辺') {
        fillDown(x - 1, by - 74, step + 2);
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x + r(1) * 50, by - 52 + r(2) * 40, 26, 3);
        if (r(4) > 0.72) { ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.moveTo(x + 40, by - 128); ctx.lineTo(x + 40, by - 82); ctx.lineTo(x + 74, by - 82); ctx.fill(); ctx.fillStyle = '#9a6238'; ctx.beginPath(); ctx.moveTo(x + 24, by - 78); ctx.lineTo(x + 80, by - 78); ctx.lineTo(x + 68, by - 64); ctx.lineTo(x + 34, by - 64); ctx.fill(); }
      }
      else if (n === '山') {
        const h = 70 + r(1) * 90; ctx.beginPath(); ctx.moveTo(x - 50, by + 4); ctx.lineTo(x + 42, by - h); ctx.lineTo(x + 134, by + 4); ctx.fill();
        ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.moveTo(x + 42, by - h); ctx.lineTo(x + 42 - 20, by - h * 0.78); ctx.lineTo(x + 36, by - h * 0.72); ctx.lineTo(x + 46, by - h * 0.8); ctx.lineTo(x + 58, by - h * 0.72); ctx.lineTo(x + 62, by - h * 0.78); ctx.fill();
        ctx.fillStyle = z.near; fillDown(x - 1, by, step + 2);
      }
      else if (n === '雲の上') { ctx.beginPath(); ctx.arc(x + 42, by - 10 - r(1) * 18, 36 + r(2) * 18, 0, Math.PI * 2); ctx.fill(); fillDown(x - 1, by - 10, step + 2); }
      else { ctx.beginPath(); ctx.arc(x + 42, by + 14, 40 + r(1) * 26, 0, Math.PI * 2); ctx.fill(); fillDown(x - 1, by, step + 2); }
    });
    ctx.globalAlpha = 1;
  }

  _bgClouds(a) {
    const ctx = this.ctx, W = this.W, H = this.H;
    if (a <= 0) return;
    ctx.globalAlpha = 0.75 * a;
    const off = this.cam.x * 56 * 0.12;
    for (let i = 0; i < 4; i++) {
      const span = W + 260, px = ((i * 230 + 250 - off) % span + span) % span - 130;
      const py = H * (0.2 + (i % 3) * 0.1) + (this.cam.y - 2.6) * 9;
      if (py < -60 || py > H) continue;
      Art.cloud(ctx, px, py, 18 + (i % 2) * 6, '#ffffff');
    }
    ctx.globalAlpha = 1;
  }

  _distanceMarks(gy, color) {
    const ctx = this.ctx, ppm = this.cam.ppm;
    let step = 5;
    if (ppm < 30) step = 10;
    if (ppm < 14) step = 25;
    if (ppm < 7) step = 50;
    const x0 = Math.floor((this.cam.x - this.W / 2 / ppm) / step) * step;
    const x1 = this.cam.x + this.W / 2 / ppm;
    ctx.fillStyle = color; ctx.globalAlpha = 0.8;
    ctx.font = `900 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const top = gy + Math.max(5, ppm * 0.2);
    for (let m = x0; m <= x1; m += step) {
      if (m < 0) continue;
      const px = this.sx(m);
      ctx.fillRect(px - 1.5, top, 3, 10);
      if (m % (step * 2) === 0) ctx.fillText(`${m}m`, px, top + 27);
    }
    ctx.globalAlpha = 1;
  }

  /** スタート地点の大きな木 */
  _tree(gy) {
    const ppm = this.cam.ppm, X = x => this.sx(x), Y = y => this.sy(y);
    if (X(4) < -50) return;
    const ctx = this.ctx, tw = 1.0 * ppm, top = 13;
    Art.trunk(ctx, X(-3.75), tw, Y(top), gy + 2);
    Art.leaf(ctx, X(-3.3), Y(top + 0.6), 2.3 * ppm, '#4a9441'); Art.leaf(ctx, X(-1.6), Y(top - 0.4), 1.4 * ppm, '#5fa84c');
    Art.bar(ctx, X(-3.0), Y(CFG.pivotY), X(1.0), Y(CFG.pivotY), 0.28 * ppm, '#9a6238', Math.max(2, 0.055 * ppm));
    Art.leaf(ctx, X(1.2), Y(CFG.pivotY + 0.12), 0.46 * ppm, '#5fa84c');
    Art.leaf(ctx, X(-3.1), Y(CFG.pivotY + 0.5), 0.62 * ppm, '#4a9441');
  }

  /** layer 0 = たい焼きの後ろ、1 = 手前 */
  _objects(w, layer) {
    const ctx = this.ctx, ppm = this.cam.ppm;
    const left = this.cam.x - this.W / 2 / ppm - 3, right = this.cam.x + this.W / 2 / ppm + 3;
    for (const o of w.objs) {
      if (o.dead || o.x < left || o.x > right) continue;
      if (layer === 1 && o.type !== 'ring') continue;
      const X = this.sx(o.x), Y = this.sy(o.y);
      if (Y < -80 || Y > this.H + 50) continue;
      if (o.type === 'coin') Art.coin(ctx, X, Y, Math.max(5, 0.32 * ppm));
      else if (o.type === 'balloon') { const r = Math.max(9, 0.62 * ppm); Art.balloon(ctx, X, Y + Math.sin(o.ph) * r * 0.15, r, o.color); }
      else if (o.type === 'ring') Art.ring(ctx, X, Y, Math.max(14, 1.05 * ppm), layer);
      else if (o.type === 'bird') Art.bird(ctx, X, Y, Math.max(9, 0.58 * ppm), Math.sin(o.ph) * 0.35);
      else if (o.type === 'cloud') {
        // 乗って跳ねられる雲は、背景の雲と見分けられるように輪郭をつける
        const cw = o.w * ppm, h = Math.max(10, 0.8 * ppm), sq = (o.hit || 0) * 0.3;
        ctx.save(); ctx.translate(X, Y); ctx.scale(1, 1 - sq);
        const path = () => { ctx.beginPath(); for (const [a, b, r] of [[-0.3, 0.05, 0.2], [-0.08, -0.12, 0.25], [0.2, -0.02, 0.23], [0.38, 0.1, 0.13]]) { ctx.moveTo((a + r) * cw, b * h); ctx.ellipse(a * cw, b * h, r * cw, r * h * 2.3, 0, 0, Math.PI * 2); } };
        ctx.strokeStyle = INK; ctx.lineWidth = Math.max(3, 0.12 * ppm); path(); ctx.stroke();
        ctx.fillStyle = '#fff'; path(); ctx.fill(); ctx.restore();
      } else if (o.type === 'tramp') {
        const tw = o.w * ppm, h = Math.max(8, 0.55 * ppm), sq = o.hit || 0, e = Math.max(1.5, 0.055 * ppm);
        for (const s of [-0.42, 0.42]) Art.bar(ctx, X + s * tw, Y - h, X + s * tw * 0.86, Y, Math.max(2, 0.12 * ppm), '#9a6238', e);
        ctx.fillStyle = '#e8505b'; ctx.strokeStyle = INK; ctx.lineWidth = e * 1.6; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(X - tw / 2, Y - h - h * 0.16); ctx.quadraticCurveTo(X, Y - h + sq * h * 1.3, X + tw / 2, Y - h - h * 0.16);
        ctx.lineTo(X + tw / 2, Y - h + h * 0.26); ctx.quadraticCurveTo(X, Y - h + h * 0.4 + sq * h * 1.3, X - tw / 2, Y - h + h * 0.26); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }

  /** 押している間の潰れ。上下を縮めて、横へ少し広げる */
  _squash(q) { this.ctx.scale(1 + q * 0.1, 1 - q * 0.2); }

  _swing(w, game) {
    const ctx = this.ctx, ppm = this.cam.ppm;
    const px = this.sx(0), py = this.sy(CFG.pivotY);
    if (px < -200 || px > this.W + 200) return;
    // 飛んだ後は空の座席が揺れ続ける
    const on = w.phase === 'swing', th = on ? w.theta : game.emptySeat.theta, L = CFG.ropeLen * ppm;
    ctx.save(); ctx.translate(px, py); ctx.rotate(-th);
    Art.rope(ctx, 0, 0, 0, L, Math.max(3, 0.1 * ppm));
    if (on) {
      // 押している間は前かがみ、離すと体を反らす（たい焼きの足のかわり）
      const size = this.fishSize();
      ctx.translate(0, L); ctx.rotate(lerp(-0.24, 0.22, game.legT));
      // 押している間は、板に乗ったまま上下に潰れる
      const base = -0.05 * ppm;
      ctx.save(); ctx.translate(0, base); this._squash(game.squash);
      Art.fish(ctx, this.img, 0, -size * 0.36, size); ctx.restore();
      Art.plank(ctx, 0, 0, size * 0.92, Math.max(6, 0.24 * ppm));
    } else Art.plank(ctx, 0, L, FISH_M * 0.92 * ppm, Math.max(5, 0.24 * ppm));
    ctx.restore();
  }

  _player(w, game) {
    const ctx = this.ctx, p = w.p, s = this.cam.ppm, size = this.fishSize();
    const X = this.sx(p.x);
    // 飛び出した直後は、座っていた高さからなめらかにつなぐ
    let Y = this.sy(p.y) - Math.max(0, 1 - game.airT / 0.2) * 0.4 * s;
    const gy = this.sy(0);
    // 絵は当たり判定より大きいので、地面に近いときは足もとが地面に合うように持ち上げる
    const low = size * 0.36, room = gy - Y;
    if (room < low) Y = gy - low;
    if (gy < this.H) {
      ctx.fillStyle = `rgba(47,23,11,${Math.max(0, 0.3 - p.y * 0.02)})`;
      ctx.beginPath(); ctx.ellipse(X, gy + 3, size * 0.34, size * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    }
    const gliding = w.gliding && w.glideLeft > 0 && w.phase === 'fly';
    if (gliding && p.vy <= 0) Art.glider(ctx, X, Y - size * 0.62, size * 1.2);
    const tilt = gliding ? 0.06 : w.phase === 'fly' ? p.rot : w.phase === 'done' ? 0 : 0.2 * Math.min(1, Math.abs(p.vx) / 3);
    ctx.save(); ctx.translate(X, Y); ctx.rotate(tilt); this._squash(game.squash);
    Art.fish(ctx, this.img, 0, 0, size); ctx.restore();
  }

  /** back=true は風の線だけ（たい焼きの後ろに描く） */
  _fx(game, back = false) {
    const ctx = this.ctx, s = this.cam.ppm;
    for (const f of game.fx) {
      if ((f.kind === 'line') !== back) continue;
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
        const yy = f.screen ? f.y - (1 - a) * 30 : Y - (1 - a) * 40;
        const half = f.text.length * f.size * 0.5 + 12, xx = f.screen ? f.x : clamp(X, half, this.W - half);
        Art.text(ctx, f.text, xx, yy, f.size, f.color);
      } else if (f.kind === 'line') {
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.globalAlpha = a; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - f.len * s, Y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 飛び出す向きの矢印（前に振れているときだけ）。いい角度のときは黄色になる */
  _aim(w) {
    const pv = w.previewLaunch();
    if (!(pv.vx > 0.5 && w.theta > 0 && pv.speed > 3)) return;
    const ctx = this.ctx, s = this.cam.ppm, sp = w.seatPos(), size = this.fishSize();
    const X = this.sx(sp.x) - Math.sin(w.theta) * size * 0.36, Y = this.sy(sp.y) - Math.cos(w.theta) * size * 0.36;
    const len = Math.min(3, pv.speed * 0.12) * s, r0 = size * 0.56, lw = Math.max(5, 0.13 * s), h = lw * 2.1;
    ctx.save(); ctx.translate(X, Y); ctx.rotate(-Math.atan2(pv.vy, pv.vx));
    ctx.fillStyle = pv.grade === 'PERFECT' ? '#ffe14d' : '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(4, lw * 0.7); ctx.lineJoin = 'round';
    const e = r0 + len * 0.6;
    ctx.beginPath(); ctx.moveTo(r0, -lw / 2); ctx.lineTo(e, -lw / 2); ctx.lineTo(e, -h); ctx.lineTo(e + h * 1.3, 0); ctx.lineTo(e, h); ctx.lineTo(e, lw / 2); ctx.lineTo(r0, lw / 2); ctx.closePath();
    ctx.stroke(); ctx.fill(); ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
