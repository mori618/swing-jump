/**
 * scenery.js — 遠くの景色と地面の絵。タイトル・終わり・遊んでいる画面で同じものを使う
 * 手前の木とたい焼きには輪郭をつけ、遠くの景色には輪郭をつけない（主役が見分けやすいように）
 */
'use strict';

/** 番号から決まる 0〜1 の数。同じ場所にはいつも同じ絵が出る */
const rndAt = (i, k) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1;

/** 色を明るく（+）・暗く（−）する。1度作った色は使い回す */
const tint = (() => {
  const memo = {};
  return (c, a) => memo[c + a] || (memo[c + a] = lerpColor(c, a > 0 ? '#ffffff' : '#1c3a3a', Math.abs(a)));
})();

const Scenery = {
  /** 丸をつないだかたまり。list は [横, 縦, 半径]（r を1とした値） */
  puff(g, x, y, r, list, color) {
    g.fillStyle = color; g.beginPath();
    for (const [a, b, c] of list) { g.moveTo(x + a * r + c * r, y + b * r); g.arc(x + a * r, y + b * r, c * r, 0, Math.PI * 2); }
    g.fill();
  },
  /** なだらかな丘。wave は波の細かさ、o は横のずれ */
  hill(g, W, H, y, h, wave, o, color) {
    if (y - h * 2 > H) return;
    g.fillStyle = color; g.beginPath(); g.moveTo(-4, H);
    for (let x = -4; x <= W + 14; x += 14) g.lineTo(x, y - Math.sin((x + o) / wave) * h - Math.sin((x + o) / wave * 0.43 + 1) * h * 0.7);
    g.lineTo(W + 14, H); g.fill();
  },

  /** もこもこの列（遠くの森・雲の海）。上のふちだけ明るくする */
  bank(g, each, down, yy, p, step, h, r0, list, color, rim) {
    const row = (dx, dy, c) => each(p, step, (i, x, y, r) => { const q = r0 * (1 + r(2) * 0.4); this.puff(g, x + step / 2 + dx, y - h - r(1) * r0 * 0.5 + dy, q, list, c); });
    row(0, 0, rim); row(-r0 * 0.07, r0 * 0.12, color); down(yy(p) - h, color);
  },

  CROWN: [[0, 0, 0.78], [-0.62, 0.22, 0.5], [0.62, 0.2, 0.52], [-0.4, -0.42, 0.52], [0.36, -0.46, 0.54], [0, 0.4, 0.5]],
  LIGHT: [[0.12, -0.14, 0.62], [0.58, 0.02, 0.36], [0.38, -0.5, 0.42], [-0.26, -0.5, 0.36]],
  /** 遠くの木。kind 0=丸い木 1=背の高い木 2=しげみ */
  tree(g, x, y, r, kind, color, stem) {
    if (kind === 2) {
      this.puff(g, x, y - r * 0.15, r, [[0, 0, 0.6], [-0.7, 0.15, 0.45], [0.7, 0.15, 0.45]], color);
      this.puff(g, x, y - r * 0.2, r, [[0.12, -0.06, 0.42], [0.72, 0.1, 0.28]], tint(color, 0.16));
      return;
    }
    const cy = y - r * (kind ? 2 : 1.75);
    g.fillStyle = stem; g.beginPath();
    g.moveTo(x - r * 0.12, cy); g.lineTo(x - r * 0.2, y + 4); g.lineTo(x + r * 0.2, y + 4); g.lineTo(x + r * 0.12, cy); g.fill();
    if (kind) {
      g.fillStyle = color; g.beginPath(); g.ellipse(x, cy, r * 0.62, r * 1.35, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = tint(color, 0.16); g.beginPath(); g.ellipse(x + r * 0.14, cy - r * 0.16, r * 0.38, r * 1.02, 0, 0, Math.PI * 2); g.fill();
    } else {
      this.puff(g, x, cy, r, this.CROWN, color); this.puff(g, x, cy, r, this.LIGHT, tint(color, 0.16));
    }
  },
  /** もみの木 */
  fir(g, x, y, h, color) {
    g.fillStyle = tint(color, -0.45); g.fillRect(x - h * 0.05, y - h * 0.16, h * 0.1, h * 0.18);
    for (const [c, k] of [[color, 1], [tint(color, 0.14), 0]]) {
      g.fillStyle = c; g.beginPath();
      for (const [b, w] of [[0.12, 0.3], [0.36, 0.24], [0.6, 0.17]]) {
        g.moveTo(x, y - h * (b + 0.4)); g.lineTo(x + h * w, y - h * b);
        if (k) g.quadraticCurveTo(x, y - h * (b - 0.05), x - h * w, y - h * b); else g.quadraticCurveTo(x + h * w * 0.5, y - h * (b - 0.02), x + h * 0.02, y - h * b);
      }
      g.fill();
    }
  },
  house(g, x, y, i) {
    const r = k => rndAt(i, k), w = 58 + r(1) * 16, h = 40 + (r(2) > 0.55 ? 34 : 0) + r(3) * 10;
    const wall = ['#efd0a4', '#e6b48c', '#f2dfc0', '#d9a57c'][Math.floor(r(4) * 4)], roof = ['#b0614a', '#6b8fa8', '#8a6f5c'][Math.floor(r(5) * 3)];
    const top = y - h, rh = 24 + r(6) * 8;
    if (r(7) > 0.5) { g.fillStyle = tint(roof, -0.25); g.fillRect(x + w * 0.68, top - rh, 9, rh); }
    g.fillStyle = wall; g.fillRect(x, top, w, h + 6);
    g.fillStyle = tint(wall, -0.14); g.fillRect(x, top, w * 0.2, h + 6); g.fillRect(x, top, w, 5);
    g.fillStyle = roof; g.beginPath(); g.moveTo(x - 7, top + 2); g.lineTo(x + w * 0.2, top - rh); g.lineTo(x + w * 0.8, top - rh); g.lineTo(x + w + 7, top + 2); g.fill();
    g.strokeStyle = tint(roof, -0.2); g.lineWidth = 2; g.beginPath(); g.moveTo(x, top - rh * 0.42); g.lineTo(x + w, top - rh * 0.42); g.stroke();
    const win = (a, b) => {
      g.fillStyle = '#fff6e0'; g.fillRect(a - 2, b - 2, 17, 17); g.fillStyle = '#9cc7d6'; g.fillRect(a, b, 13, 13);
      g.fillStyle = '#fff6e0'; g.fillRect(a + 5.7, b, 1.6, 13);
    };
    for (let b = top + 13; b < y - 34; b += 32) { win(x + w * 0.24, b); win(x + w * 0.64, b); }
    g.fillStyle = tint(roof, -0.1); g.fillRect(x + w * 0.22, y - 26, 15, 30); win(x + w * 0.62, y - 24);
  },
  boat(g, x, y) {
    g.fillStyle = '#fffaf0'; g.beginPath(); g.moveTo(x + 2, y - 50); g.quadraticCurveTo(x + 24, y - 28, x + 30, y - 8); g.lineTo(x + 2, y - 8); g.fill();
    g.fillStyle = '#f0d9b8'; g.beginPath(); g.moveTo(x - 2, y - 42); g.quadraticCurveTo(x - 16, y - 24, x - 20, y - 8); g.lineTo(x - 2, y - 8); g.fill();
    g.fillStyle = '#7a4a28'; g.fillRect(x - 1.5, y - 54, 3, 50);
    g.fillStyle = '#b8643f'; g.beginPath(); g.moveTo(x - 28, y - 5); g.lineTo(x + 34, y - 5); g.quadraticCurveTo(x + 28, y + 9, x + 18, y + 9); g.lineTo(x - 16, y + 9); g.quadraticCurveTo(x - 25, y + 6, x - 28, y - 5); g.fill();
    g.fillStyle = '#fffaf0'; g.fillRect(x - 27, y - 5, 60, 3);
  },
  mountain(g, x, y, w, h, color, snow) {
    const t = y - h, lx = x - w * 0.5, rx = x + w * 0.5;
    g.fillStyle = color; g.beginPath(); g.moveTo(lx, y); g.lineTo(x - w * 0.16, y - h * 0.62); g.lineTo(x - w * 0.12, y - h * 0.64); g.lineTo(x, t); g.lineTo(x + w * 0.17, y - h * 0.6); g.lineTo(x + w * 0.22, y - h * 0.58); g.lineTo(rx, y); g.fill();
    // 日の当たらない面
    g.fillStyle = tint(color, -0.12); g.beginPath(); g.moveTo(lx, y); g.lineTo(x - w * 0.16, y - h * 0.62); g.lineTo(x - w * 0.12, y - h * 0.64); g.lineTo(x, t);
    g.lineTo(x - w * 0.03, y - h * 0.7); g.lineTo(x + w * 0.04, y - h * 0.46); g.lineTo(x - w * 0.06, y - h * 0.2); g.lineTo(x, y); g.fill();
    g.fillStyle = snow; g.beginPath(); g.moveTo(x, t); g.lineTo(x + w * 0.105, y - h * 0.75); g.lineTo(x + w * 0.06, y - h * 0.71); g.lineTo(x + w * 0.02, y - h * 0.77);
    g.lineTo(x - w * 0.03, y - h * 0.69); g.lineTo(x - w * 0.06, y - h * 0.75); g.lineTo(x - w * 0.092, y - h * 0.72); g.fill();
    g.fillStyle = tint(snow, -0.12); g.beginPath(); g.moveTo(x, t); g.lineTo(x - w * 0.01, y - h * 0.82); g.lineTo(x - w * 0.03, y - h * 0.69); g.lineTo(x - w * 0.06, y - h * 0.75); g.lineTo(x - w * 0.092, y - h * 0.72); g.fill();
  },
  planet(g, x, y, q, color, ring) {
    const arc = (a, b) => { g.strokeStyle = '#f3e2c4'; g.lineWidth = Math.max(3, q * 0.16); g.beginPath(); g.ellipse(x, y, q * 1.7, q * 0.42, -0.28, a, b); g.stroke(); };
    if (ring) arc(Math.PI, Math.PI * 2);
    g.fillStyle = tint(color, -0.28); g.beginPath(); g.arc(x, y, q, 0, Math.PI * 2); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(x + q * 0.1, y - q * 0.1, q * 0.86, 0, Math.PI * 2); g.fill();
    g.fillStyle = tint(color, 0.25); for (const [a, b, c] of [[0.45, -0.35, 0.2], [0.62, 0.12, 0.12], [0.1, -0.66, 0.1]]) { g.beginPath(); g.arc(x + a * q, y + b * q, c * q, 0, Math.PI * 2); g.fill(); }
    if (ring) arc(0, Math.PI);
  },

  /**
   * ゾーンの遠景と中景。hy=地平線の高さ、camX=カメラの位置（m）、lift=カメラが上がったぶん（m）
   */
  draw(g, W, H, z, hy, camX, lift) {
    const n = z.name, off = p => camX * 56 * p, yy = p => hy + lift * 56 * p * 0.8;
    const each = (p, step, fn) => { const o = off(p), y = yy(p); if (y > H + 330) return; for (let i = Math.floor(o / step) - 1; i * step - o < W + step; i++) fn(i, i * step - o, y, k => rndAt(i, k)); };
    const down = (y, c) => { if (y < H) { g.fillStyle = c; g.fillRect(0, y, W, H - y); } };
    const stem = tint(z.near, -0.35);
    if (n === '公園' || n === '住宅街') {
      this.hill(g, W, H, yy(0.05) - 132, 24, 120, off(0.05), tint(z.far, 0.3));
      this.bank(g, each, down, yy, 0.08, 74, 78, 40, this.CROWN, z.far, tint(z.far, 0.3));
      if (n === '公園') {
        this.hill(g, W, H, yy(0.16) - 34, 9, 74, off(0.16), tint(z.near, 0.34));
        each(0.16, 112, (i, x, y, r) => this.tree(g, x + 20 + r(1) * 70, y - 26, 22 + r(2) * 9, r(3) > 0.62 ? 1 : 0, tint(z.near, 0.2), tint(stem, 0.3)));
        each(0.25, 172, (i, x, y, r) => this.tree(g, x + 20 + r(4) * 110, y - 10, 33 + r(5) * 12, r(6) > 0.7 ? 1 : 0, z.near, stem));
        this.hill(g, W, H, yy(0.25) - 14, 5, 60, off(0.25), tint(z.near, 0.08));
        each(0.25, 128, (i, x, y, r) => this.tree(g, x + 20 + r(7) * 80, y - 6, 20 + r(8) * 10, 2, z.near, stem));
      } else {
        each(0.25, 104, (i, x, y, r) => { if (r(9) > 0.45) this.tree(g, x + 92, y - 2, 21 + r(5) * 8, r(6) > 0.6 ? 1 : 0, '#8fb87a', '#8a6f5c'); this.house(g, x + 12, y - 8, i); });
        down(yy(0.25) - 8, '#8fb87a');
        each(0.25, 104, (i, x, y, r) => this.tree(g, x + 88 + r(7) * 12, y - 2, 17 + r(8) * 6, 2, '#7ba968', stem));
      }
    } else if (n === '海辺') {
      const y1 = yy(0.08);
      each(0.05, 260, (i, x, y, r) => {
        const w = 74 + r(1) * 50, bx = x + 60 + r(2) * 90, by = y - 112 + (yy(0.08) - y);
        const isle = (cx, v, h, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(cx - v, by); g.quadraticCurveTo(cx - v * 0.55, by - h * 0.35, cx - v * 0.25, by - h * 0.85); g.quadraticCurveTo(cx, by - h * 1.15, cx + v * 0.28, by - h * 0.7); g.quadraticCurveTo(cx + v * 0.55, by - h * 0.3, cx + v, by); g.fill(); };
        isle(bx, w, 48 + r(3) * 22, tint(z.far, -0.07)); isle(bx + w * 0.45, w * 0.7, 26 + r(4) * 8, tint(z.far, -0.16));
      });
      down(y1 - 112, tint(z.near, 0.34)); down(yy(0.16) - 84, tint(z.near, 0.16)); down(yy(0.25) - 46, z.near);
      const wave = (p, step, h0, h1, len, c) => { g.strokeStyle = c; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); each(p, step, (i, x, y, r) => { const a = x + r(1) * step, b = y - h0 + r(2) * h1; g.moveTo(a, b); g.lineTo(a + len, b); if (len > 20) { g.moveTo(a + len * 0.5, b + 6); g.lineTo(a + len * 1.3, b + 6); } }); g.stroke(); };
      wave(0.08, 62, 104, 18, 16, 'rgba(255,255,255,.4)'); wave(0.16, 70, 74, 22, 24, 'rgba(255,255,255,.5)');
      each(0.25, 236, (i, x, y, r) => this.boat(g, x + 60 + r(1) * 110, y - 58 + r(2) * 10));
      wave(0.25, 78, 36, 28, 34, 'rgba(255,255,255,.7)');
    } else if (n === '山') {
      each(0.05, 170, (i, x, y, r) => this.mountain(g, x + 85, y - 40, 300, 190 + r(1) * 80, tint(z.far, 0.24), '#fff6e6'));
      down(yy(0.05) - 42, tint(z.far, 0.2));
      each(0.08, 210, (i, x, y, r) => this.mountain(g, x + 60 + r(2) * 60, y, 320, 170 + r(1) * 90, z.far, '#fff6e6'));
      down(yy(0.08) - 2, z.far);
      this.hill(g, W, H, yy(0.16) - 62, 16, 88, off(0.16), tint(z.near, 0.3));
      each(0.16, 46, (i, x, y, r) => this.fir(g, x + r(1) * 30, y - 48 + r(3) * 8, 34 + r(2) * 18, tint(z.near, 0.16)));
      this.hill(g, W, H, yy(0.25) - 26, 9, 64, off(0.25), z.near);
      each(0.25, 88, (i, x, y, r) => this.fir(g, x + r(1) * 60, y - 14 + r(3) * 8, 56 + r(2) * 32, tint(z.near, -0.16)));
      this.hill(g, W, H, yy(0.25) - 2, 4, 50, off(0.25) + 90, tint(z.near, -0.08));
    } else if (n === '雲の上') {
      const P = [[0, 0, 0.8], [-0.8, 0.3, 0.55], [0.8, 0.28, 0.6], [0.3, -0.35, 0.55]];
      const bank = (p, step, h, r0, c) => this.bank(g, each, down, yy, p, step, h, r0, P, c, tint(c, 0.55));
      bank(0.05, 150, 130, 74, tint(z.far, -0.06)); bank(0.12, 118, 64, 54, tint(z.far, 0.2)); bank(0.25, 92, 8, 38, z.near);
    } else {
      each(0.05, 210, (i, x, y, r) => { if (r(1) > 0.3) this.planet(g, x + 40 + r(2) * 130, y - 210 - r(3) * 250, 20 + r(4) * 28, ['#e9a36b', '#8fc1d9', '#c79be0', '#e0c06b'][((i % 4) + 4) % 4], r(6) > 0.5); });
      this.hill(g, W, H, yy(0.1) - 56, 20, 96, off(0.1), z.far);
      each(0.1, 96, (i, x, y, r) => { g.fillStyle = tint(z.far, -0.25); g.beginPath(); g.ellipse(x + r(1) * 60, y - 22 + r(2) * 14, 14 + r(3) * 12, 5, 0, 0, Math.PI * 2); g.fill(); });
      this.hill(g, W, H, yy(0.25) - 18, 12, 66, off(0.25), z.near);
      each(0.25, 90, (i, x, y, r) => {
        const a = x + r(1) * 50, b = y - 4 + r(2) * 8, q = 13 + r(3) * 11;
        g.fillStyle = tint(z.near, 0.16); g.beginPath(); g.ellipse(a, b, q, q * 0.36, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = tint(z.near, -0.3); g.beginPath(); g.ellipse(a, b + 1.5, q * 0.8, q * 0.24, 0, 0, Math.PI * 2); g.fill();
      });
    }
  },

  /** 草の株。葉を3枚 */
  tuft(g, x, y, s) {
    g.moveTo(x - s * 0.5, y + 1); g.quadraticCurveTo(x - s * 0.55, y - s * 0.5, x - s * 0.85, y - s * 0.75); g.quadraticCurveTo(x - s * 0.2, y - s * 0.55, x - s * 0.1, y - s * 0.2);
    g.quadraticCurveTo(x - s * 0.05, y - s * 0.7, x + s * 0.1, y - s * 1.1); g.quadraticCurveTo(x + s * 0.25, y - s * 0.6, x + s * 0.2, y - s * 0.2);
    g.quadraticCurveTo(x + s * 0.4, y - s * 0.55, x + s * 0.85, y - s * 0.65); g.quadraticCurveTo(x + s * 0.6, y - s * 0.35, x + s * 0.5, y + 1); g.closePath();
  },
  flower(g, x, y, s, color) {
    g.fillStyle = color; g.beginPath();
    for (let k = 0; k < 5; k++) { const a = k * 1.2566 - 1.57; g.moveTo(x + Math.cos(a) * s + s * 0.72, y + Math.sin(a) * s); g.arc(x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.72, 0, Math.PI * 2); }
    g.fill(); g.fillStyle = '#f2b632'; g.beginPath(); g.arc(x, y, s * 0.6, 0, Math.PI * 2); g.fill();
  },
  /** 地面の上の小物。at(x)=その横位置の地面の高さ、o=横のずれ（px）、s=大きさ（遊ぶ画面は 1m の px）。
   *  edge=true は地面のふちの草だけ（下に文字やボタンが重なる画面で使う） */
  ground(g, W, H, z, at, o, s, grass, edge) {
    const n = z.name, step = s * 0.62, each = fn => { for (let i = Math.floor(o / step) - 1; i * step - o < W + step; i++) { const x = (i + rndAt(i, 11) * 0.7) * step - o; fn(x, at(x), k => rndAt(i, k)); } };
    if (n === '公園' || n === '住宅街' || n === '山') {
      g.fillStyle = grass; g.beginPath(); each((x, y, r) => { if (r(1) > 0.4) this.tuft(g, x, y + 1, s * (0.12 + r(2) * 0.1)); }); g.fill();
      if (edge) return;
      g.beginPath(); each((x, y, r) => { if (r(3) > 0.66) this.tuft(g, x, y + s * (0.95 + r(4) * 2.4), s * 0.15); }); g.fill();
      if (n === '山') each((x, y, r) => { if (r(5) > 0.8) { const q = s * (0.1 + r(6) * 0.1); g.fillStyle = '#a9a294'; g.beginPath(); g.ellipse(x, y, q, q * 0.75, 0, Math.PI, 0); g.fill(); g.fillStyle = '#c9c2b2'; g.beginPath(); g.ellipse(x + q * 0.25, y - q * 0.12, q * 0.5, q * 0.42, 0, Math.PI, 0); g.fill(); } });
      else each((x, y, r) => { if (r(5) > 0.74) this.flower(g, x, y + s * (1 + r(6) * 2.5), Math.max(1.6, s * 0.042), r(7) > 0.5 ? '#ffffff' : '#ffd9e0'); });
    } else if (n === '海辺') {
      each((x, y, r) => {
        g.fillStyle = 'rgba(176,132,66,.35)'; g.beginPath(); g.ellipse(x, y + s * (0.9 + r(1) * 2.8), s * (0.05 + r(2) * 0.18), s * 0.022, 0, 0, Math.PI * 2); g.fill();
        if (r(3) > 0.84) { const q = s * 0.11, b = y + s * (0.95 + r(4) * 1.6); g.fillStyle = r(5) > 0.5 ? '#fff4e2' : '#f7cdb8'; g.beginPath(); g.moveTo(x - q * 0.25, b + q * 0.8); g.lineTo(x - q, b); g.arc(x, b, q, Math.PI, 0); g.lineTo(x + q * 0.25, b + q * 0.8); g.closePath(); g.fill(); g.strokeStyle = 'rgba(150,96,60,.55)'; g.lineWidth = 1.2; g.beginPath(); for (const k of [-0.5, 0, 0.5]) { g.moveTo(x, b + q * 0.6); g.lineTo(x + q * k, b - q * 0.7); } g.stroke(); }
      });
    } else if (n === '雲の上') {
      g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath();
      each((x, y, r) => { if (r(1) > 0.5) { const b = y + s * (0.95 + r(2) * 2.6), q = s * (0.18 + r(3) * 0.24); g.moveTo(x + q, b); g.ellipse(x, b, q, q * 0.2, 0, 0, Math.PI * 2); g.moveTo(x + q * 1.3, b - q * 0.16); g.ellipse(x + q * 0.6, b - q * 0.16, q * 0.7, q * 0.17, 0, 0, Math.PI * 2); } });
      g.fill();
    } else {
      each((x, y, r) => { if (r(1) > 0.55) { const b = y + s * (0.95 + r(2) * 2.6), q = s * (0.12 + r(3) * 0.2); g.fillStyle = 'rgba(143,146,214,.45)'; g.beginPath(); g.ellipse(x, b, q, q * 0.4, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(24,26,66,.55)'; g.beginPath(); g.ellipse(x, b + q * 0.07, q * 0.78, q * 0.26, 0, 0, Math.PI * 2); g.fill(); } });
    }
  },
};
