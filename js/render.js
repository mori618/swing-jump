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
  LEAF: { dark: ['#3d8638', '#4f9d43', '#72b856'], light: ['#4a9640', '#62ad4e', '#8cc968'] },
  /** 手前の木の葉。輪郭・影・日なたの3段で塗り、葉のすじを少し入れる */
  leaf(g, x, y, r, tone = 'dark', edge = Math.min(4, Math.max(1.6, r * 0.055))) {
    const [c0, c1, c2] = this.LEAF[tone];
    const all = (list, dx, dy, k) => {
      g.beginPath();
      for (const [a, b, c] of list) { const X = x + (a + dx) * r, Y = y + (b + dy) * r, q = c * k * r; g.moveTo(X + q, Y); g.arc(X, Y, q, 0, Math.PI * 2); }
    };
    const body = [[0, 0, 0.8], [0.72, -0.12, 0.5], [1.12, 0.24, 0.42], [0.62, 0.4, 0.46], [0, 0.52, 0.46], [-0.62, 0.42, 0.46], [-1.12, 0.2, 0.42], [-0.74, -0.18, 0.5], [-0.32, -0.6, 0.46], [0.36, -0.62, 0.48]];
    all(body, 0, 0, 1); g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = edge * 2; g.stroke(); g.fillStyle = c0; g.fill();
    all(body.slice(0, 4).concat(body.slice(6)), 0.05, -0.1, 0.84); g.fillStyle = c1; g.fill();
    all([[0.52, -0.42, 0.34], [0.9, -0.16, 0.26], [0.16, -0.7, 0.26], [1.18, 0.12, 0.2], [-0.42, -0.62, 0.24], [-0.74, -0.3, 0.2]], 0, 0, 1); g.fillStyle = c2; g.fill();
    if (r < 14) return;
    g.strokeStyle = c0; g.lineWidth = Math.max(1.5, r * 0.045); g.lineCap = 'round'; g.beginPath();
    for (const [a, b] of [[0.2, -0.1], [-0.42, 0.02], [0.72, 0.16], [-0.86, 0.12]]) { g.moveTo(x + (a - 0.13) * r, y + b * r); g.quadraticCurveTo(x + a * r, y + (b + 0.16) * r, x + (a + 0.13) * r, y + b * r); }
    g.stroke();
  },
  cloud(g, x, y, r, color) {
    const by = y + r * 0.72;
    const shape = (dy, k) => {
      g.beginPath();
      for (const [a, b, c] of [[0, 0, 0.92], [0.92, 0.2, 0.62], [-0.9, 0.24, 0.58], [1.55, 0.46, 0.34], [-1.5, 0.48, 0.32]]) { g.moveTo(x + a * r + c * r * k, y + b * r + dy); g.arc(x + a * r, y + b * r + dy, c * r * k, 0, Math.PI * 2); }
    };
    // 下をまっすぐ切って、そこだけ少し影にする
    g.save(); g.beginPath(); g.rect(x - r * 2, y - r, r * 4, by - y + r); g.clip();
    shape(0, 1); g.fillStyle = tint(color, -0.1); g.fill(); shape(-r * 0.13, 0.98); g.fillStyle = color; g.fill(); g.restore();
  },
  BARK: ['#8a5530', '#a86c3e', '#6d3f1d'],
  /** 大きな木の幹。根もとが広がる。x〜x+w が幹、y0 が上、y1 が地面 */
  trunk(g, x, w, y0, y1) {
    const [dark, mid, line] = this.BARK, X = a => x + w * a, h = Math.min(y1 - y0, w * 9), Y = a => y1 - h * a, e = Math.max(2, w * 0.055);
    const side = () => { g.lineTo(X(0.96), y0); g.quadraticCurveTo(X(0.9), Y(0.45), X(0.97), Y(0.2)); g.quadraticCurveTo(X(1.04), Y(0.05), X(1.5), Y(0.008)); g.quadraticCurveTo(X(1.62), Y(-0.012), X(1.4), Y(-0.014)); };
    g.beginPath(); g.moveTo(X(0.04), y0); side(); g.quadraticCurveTo(X(1.05), Y(0.004), X(0.9), Y(-0.022)); g.quadraticCurveTo(X(0.72), Y(-0.04), X(0.5), Y(-0.016));
    g.quadraticCurveTo(X(0.2), Y(-0.03), X(-0.5), Y(-0.01)); g.quadraticCurveTo(X(-0.02), Y(0.05), X(0.02), Y(0.22)); g.quadraticCurveTo(X(0.1), Y(0.5), X(0.04), y0); g.closePath();
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = e * 2; g.stroke(); g.fillStyle = dark; g.fill();
    // 日の当たる側
    g.fillStyle = mid; g.beginPath(); g.moveTo(X(0.46), y0); side(); g.quadraticCurveTo(X(0.92), Y(0.03), X(0.74), Y(0.1)); g.quadraticCurveTo(X(0.56), Y(0.3), X(0.6), Y(0.5)); g.quadraticCurveTo(X(0.62), Y(0.8), X(0.46), y0); g.fill();
    // 木の皮のすじと、ふし
    g.strokeStyle = line; g.lineWidth = Math.max(1.6, w * 0.035); g.lineCap = 'round'; g.beginPath();
    for (const [a, b, c, d] of [[0.34, 0.03, 0.17, 0.05], [0.76, 0.06, 0.2, -0.06], [0.42, 0.24, 0.33, 0.03], [0.82, 0.3, 0.4, 0.02], [0.24, 0.36, 0.5, -0.03], [0.7, 0.47, 0.56, 0.04], [0.4, 0.56, 0.7, 0.02], [0.8, 0.63, 0.78, -0.03], [0.26, 0.76, 0.9, 0.03], [0.62, 0.82, 0.96, -0.03]]) {
      g.moveTo(X(a), Y(b)); g.quadraticCurveTo(X(a + d * 1.6), Y((b + c) / 2), X(a + d * 0.3), Y(c));
    }
    g.stroke();
    const kx = X(0.6), ky = Y(0.385);
    g.fillStyle = line; g.beginPath(); g.ellipse(kx, ky, w * 0.13, w * 0.19, 0.12, 0, Math.PI * 2); g.fill();
    g.strokeStyle = dark; g.beginPath(); g.ellipse(kx + w * 0.01, ky, w * 0.06, w * 0.1, 0.12, 0, Math.PI * 2); g.stroke();
  },
  /** 幹から出る枝。根もとが太く、先へ細くなる。w=根もとの太さ */
  branch(g, x1, y1, x2, y2, w) {
    const [dark, mid, line] = this.BARK, L = x2 - x1, e = Math.max(2, w * 0.17), at = t => y1 + (y2 - y1) * t, t0 = w * 0.62, t1 = w * 0.36;
    // 幹とのつなぎ目には輪郭を出さない
    g.save(); g.beginPath(); g.rect(x1 + e, Math.min(y1, y2) - w * 4, L + w * 4, w * 8 + Math.abs(y2 - y1)); g.clip();
    g.beginPath(); g.moveTo(x1, at(0) - t0 * 1.5); g.quadraticCurveTo(x1 + L * 0.08, at(0.08) - t0, x1 + L * 0.3, at(0.3) - t0 * 0.8); g.quadraticCurveTo(x1 + L * 0.7, at(0.7) - t0 * 0.85, x2, at(1) - t1);
    g.quadraticCurveTo(x2 + t1 * 1.6, at(1), x2, at(1) + t1); g.quadraticCurveTo(x1 + L * 0.6, at(0.6) + t0 * 0.55, x1 + L * 0.3, at(0.3) + t0 * 0.8); g.quadraticCurveTo(x1 + L * 0.08, at(0.08) + t0 * 1.3, x1, at(0) + t0 * 2.6); g.closePath();
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = e * 2; g.stroke(); g.fillStyle = dark; g.fill();
    g.fillStyle = mid; g.beginPath(); g.moveTo(x1, at(0) - t0 * 1.5); g.quadraticCurveTo(x1 + L * 0.08, at(0.08) - t0, x1 + L * 0.3, at(0.3) - t0 * 0.8); g.quadraticCurveTo(x1 + L * 0.7, at(0.7) - t0 * 0.85, x2, at(1) - t1);
    g.quadraticCurveTo(x2 + t1, at(1), x2, at(1) + t1 * 0.2); g.quadraticCurveTo(x1 + L * 0.5, at(0.5) + t0 * 0.1, x1, at(0) + t0 * 0.5); g.fill();
    g.strokeStyle = line; g.lineWidth = Math.max(1.4, w * 0.09); g.lineCap = 'round'; g.beginPath();
    for (const [a, b, c] of [[0.2, 0.36, 0.1], [0.46, 0.6, -0.2], [0.68, 0.8, 0.12]]) { g.moveTo(x1 + L * a, at(a) + w * c); g.quadraticCurveTo(x1 + L * (a + b) / 2, at((a + b) / 2) + w * (c + 0.07), x1 + L * b, at(b) + w * c); }
    g.stroke(); g.restore();
  },
  /** 枝に巻いた縄 */
  knot(g, x, y, w, h) {
    g.fillStyle = '#e2b777'; g.strokeStyle = INK; g.lineWidth = Math.max(2, w * 0.24); roundRect(g, x - w, y - h / 2, w * 2, h, w * 0.6); g.stroke(); g.fill();
    g.strokeStyle = '#b07f3f'; g.lineWidth = Math.max(1.2, w * 0.22); g.lineCap = 'butt'; g.beginPath(); g.moveTo(x - w * 0.1, y - h / 2 + 1); g.lineTo(x + w * 0.1, y + h / 2 - 1); g.stroke();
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
  sky(g, W, H, c0, c1) {
    const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, c0); s.addColorStop(1, c1);
    g.fillStyle = s; g.fillRect(0, 0, W, H);
  },
  /** ゆるく波うつ草の地面。ふちに、遊ぶ画面と同じ草を生やす */
  grass(g, W, H, y) {
    const z = ZONES[0], at = x => y + Math.sin(x / W * 5.6 + 2.5) * 8 - 1;
    const layer = (d, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, at(x) + d); g.lineTo(W, H); g.fill(); };
    layer(0, z.grass); layer(11, z.ground);
    Scenery.ground(g, W, H, z, at, 0, 54, z.grass, true);
  },
};

/* ===== タイトル・終わり・そのほかの画面の背景 ===== */
const Scene = {
  /** 空・雲・公園の景色。hy は地面の高さ */
  back(g, W, H, hy) {
    const z = ZONES[0];
    Art.sky(g, W, H, z.sky[0], z.sky[1]);
    g.globalAlpha = 0.85; Art.cloud(g, W * (W > H ? 0.52 : 0.82), hy * 0.42, 24, '#ffffff'); Art.cloud(g, W * 0.3, hy * 0.56, 17, '#ffffff'); g.globalAlpha = 1;
    Scenery.draw(g, W, H, z, hy, 6, 0);
  },
  /** 題字の看板とブランコ。戻り値は、たい焼きとボタンの位置決めに使う */
  title(g, W, H, o) {
    const w = o.w, cx = w / 2, T = o.top, yG = o.ground;
    this.back(g, W, H, yG + 6);
    const total = yG - T, bh = clamp(total * 0.32, 88, 190), bw = Math.min(bh * 1.84, w - 44), h = bw / 1.84;
    const by = T + (o.wide ? 26 : clamp(total * 0.12, 42, 80)), pillTop = yG - 62, plankY = pillTop - 18;
    const tw = Math.min(110, w * 0.24), brY = x => by - 34 - 14 * (x - tw * 0.4) / (cx + bw * 0.56 - tw * 0.4);
    Art.trunk(g, -tw * 0.36, tw, -10, yG + 12);
    Art.branch(g, tw * 0.4, by - 34, cx + bw * 0.56, by - 48, 24);
    Art.leaf(g, cx + bw * 0.52, by - 72, 34, 'light'); Art.leaf(g, cx + bw * 0.1, by - 100, 44, 'dark'); Art.leaf(g, cx + bw * 0.36, by - 104, 46, 'light');
    Art.leaf(g, cx - bw * 0.16, by - 98, 40, 'light'); Art.leaf(g, 30, by - 88, 52, 'dark');
    if (!o.wide) Art.leaf(g, w - 14, T + 6, 46, 'dark');   // 右上のバージョン番号の下じき
    for (const s of [-0.32, 0.32]) { const x = cx + bw * s; Art.rope(g, x, brY(x), x, by + 6, 6); Art.knot(g, x, brY(x), 7, 27); }
    // 看板の下のブランコ。ゆっくりゆれる
    const sb = by + h, len = plankY - sb, size = Math.min(170, len * 0.86, w * 0.44), dx = Math.sin(o.t * 1.5) * Math.min(9, len * 0.06);
    const half = size * 0.52;
    for (const s of [-1, 1]) Art.rope(g, cx + half * s, sb - 6, cx + half * s + dx, plankY, 6);
    Art.fish(g, o.img, cx + dx, plankY - 6 - size * 0.36, size, -dx * 0.004);
    Art.plank(g, cx + dx, plankY, half * 2 + 28, 15);
    Art.board(g, cx - bw / 2, by, bw, h);
    const fs = bw * 0.205;
    Art.text(g, 'たい焼き', cx, by + h * 0.46, fs, '#fff3d6', { ew: 0.3 });
    Art.text(g, 'ジャンプ', cx, by + h * 0.86, fs, '#fff3d6', { ew: 0.3 });
    Art.grass(g, W, H, yG);
    return { cx, fishY: plankY - 6 - size * 0.36, half, pillTop };
  },
  /** 記録の看板。シェアする画像にも使う */
  result(g, W, H, o) {
    const w = o.w, cx = w / 2, yG = o.ground;
    this.back(g, W, H, yG + 6);
    const top = o.top, total = yG - top, bh = clamp(total * 0.34, 96, 180), bw = Math.min(334, w - 44), by = yG - 24 - bh;
    const s = Math.min(1, bw / 334, bh / 176);
    Art.branch(g, -30, top, w - 14, top, 22);
    Art.leaf(g, 6, top - 14, 40, 'dark'); Art.leaf(g, w - 12, top - 10, 34, 'light');
    for (const k of [-0.33, 0.33]) { const x = cx + bw * k; Art.rope(g, x, top, x, by + 6, 6); Art.knot(g, x, top, 7, 25); }
    const size = Math.min(210, (by - top - 16) / 0.76, bw * 0.62);
    if (size > 30) Art.fish(g, o.img, cx, by - 4 - size * 0.37, size, -0.03);
    Art.board(g, cx - bw / 2, by, bw, bh);
    // 記録
    const num = o.dist.toLocaleString('en-US'), fs = 78 * s;
    g.font = `900 ${fs}px ${FONT}`; const nw = g.measureText(num).width; g.font = `900 ${fs * 0.45}px ${FONT}`; const mw = g.measureText('m').width;
    const x0 = cx - (nw + mw + 4) / 2, ny = by + bh * (o.note ? 0.57 : 0.68);
    Art.text(g, num, x0, ny, fs, '#fff3d6', { align: 'left' }); Art.text(g, 'm', x0 + nw + 4, ny, fs * 0.45, '#fff3d6', { align: 'left' });
    const ry = by + bh * 0.85, rs = Math.max(14, 19 * s);
    if (o.note) Art.text(g, o.note, cx, ry, rs, o.isNew ? '#ffe08a' : '#fff3d6');
    Art.grass(g, W, H, yG);
  },
  /** ランキング・えらぶ画面の背景 */
  plain(g, W, H) {
    const y = H * 0.86;
    this.back(g, W, H, y + 6); Art.grass(g, W, H, y);
    Art.leaf(g, W * 0.04, -6, 52, 'dark'); Art.leaf(g, W * 0.94, -10, 46, 'light');
  },
};

/** 毎回同じ並びになる乱数（星の位置に使う） */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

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
    // 飛んでいる間は動いたぶんだけ先に動かす（速くても画面の端へ置いていかれない）
    if (world.phase !== 'swing' && this.lastT) { c.x += tx - this.lastT.x; c.y += ty - this.lastT.y; }
    this.lastT = world.phase === 'swing' ? null : { x: tx, y: ty };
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

    // ゾーンの色（次の景色の手前で切り替える。遠い景色ほど速く飛んでいるので、幅を広げる）
    const x = w.p ? w.p.x : 0;
    const z = zoneAt(x), nz = nextZone(x);
    let t = 0;
    if (nz) { const w = Math.max(8, nz.at * 0.05); t = Math.max(0, Math.min(1, (x - nz.at) / w + 1)); }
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
    this._scenery(ctx, z);
    if (nz && t > 0.01) this._fadeIn(nz, t);

    // 地面
    const gy = this.sy(0);
    if (gy < H) {
      const near = t > 0.5 ? nz : z, ppm = this.cam.ppm;
      ctx.fillStyle = col('ground'); ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = col('grass'); ctx.fillRect(0, gy, W, Math.max(5, ppm * 0.2));
      // 草や花は、近くで見ているときだけ（遠くからは小さすぎてちらつく）
      const a = clamp((ppm - 20) / 14, 0, 1);
      if (a > 0) { ctx.globalAlpha = a; Scenery.ground(ctx, W, H, near, () => gy, this.cam.x * ppm - W / 2, ppm, col('grass')); ctx.globalAlpha = 1; }
      this._distanceMarks(gy, near.mark);
    }

    this._tree(gy);
    this._swing(w, game);
    this._fx(game, true);
    if (w.p) this._player(w, game);
    this._fx(game);
  }

  _scenery(ctx, z) { Scenery.draw(ctx, this.W, this.H, z, this.H * 0.7, this.cam.x, this.cam.y - 2.6); }

  /** 次のゾーンの景色を、1枚の絵にしてから重ねる（形どうしがすけて見えないように） */
  _fadeIn(z, alpha) {
    const c = this.tmp || (this.tmp = document.createElement('canvas'));
    if (c.width !== this.cv.width || c.height !== this.cv.height) { c.width = this.cv.width; c.height = this.cv.height; }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._scenery(g, z);
    this.ctx.globalAlpha = alpha; this.ctx.drawImage(c, 0, 0, this.W, this.H); this.ctx.globalAlpha = 1;
  }

  _bgClouds(a) {
    const ctx = this.ctx, W = this.W, H = this.H;
    if (a <= 0) return;
    ctx.globalAlpha = 0.85 * a;
    const off = this.cam.x * 56 * 0.12;
    for (let i = 0; i < 4; i++) {
      const span = W + 260, px = (((i + rndAt(i, 3) * 0.4) * span / 4 + 60 - off) % span + span) % span - 130;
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
    const e = Math.max(1.5, 0.05 * ppm), leaf = (x, y, r, tone) => Art.leaf(ctx, X(x), Y(y), r * ppm, tone, e);
    Art.trunk(ctx, X(-3.75), tw, Y(top), gy + 2);
    leaf(-0.9, top - 2.0, 1.15, 'dark'); leaf(-5.8, top - 2.2, 1.8, 'dark'); leaf(-2.6, top + 0.9, 1.9, 'light'); leaf(-5.0, top + 0.8, 1.8, 'dark');
    leaf(0.5, top - 0.6, 1.05, 'light'); leaf(-3.2, top - 2.3, 1.4, 'light'); leaf(-1.0, top + 0.2, 1.3, 'dark');
    Art.branch(ctx, X(-3.0), Y(CFG.pivotY), X(1.0), Y(CFG.pivotY), 0.34 * ppm);
    leaf(1.25, CFG.pivotY + 0.14, 0.4, 'light');
    leaf(-3.1, CFG.pivotY + 0.62, 0.52, 'dark');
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
    Art.knot(ctx, px, py, 0.1 * ppm, 0.42 * ppm);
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
    const tilt = w.phase === 'fly' ? p.rot : w.phase === 'done' ? 0 : 0.2 * Math.min(1, Math.abs(p.vx) / 3);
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
      } else if (f.kind === 'line') {
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.globalAlpha = a; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - f.len * s, Y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
