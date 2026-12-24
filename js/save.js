/**
 * save.js — localStorage への保存
 */
'use strict';

const SAVE_KEY = 'swingjump_v2';

// えらべるたい焼き。番号は画像の名前で、ランキングにもこの番号で残る（あとから変えない）。空はいつものたい焼き
const LOOKS = [''];
for (let i = 2; i <= 40; i++) if (![25, 26, 27, 35].includes(i)) LOOKS.push('t' + String(i).padStart(2, '0'));
const lookSrc = id => `img/${LOOKS.indexOf(id) > 0 ? id : 'main'}.webp`;

class Save {
  constructor() {
    this.data = { bestSwing: 0, plays: 0, muted: false, look: '', name: '' };
    try {
      // 1.0.0 のデータ（best・coins・lv）は使わないが、消さずにそのまま残す。
      // 1.0.0 の best は強化や風船で伸びた記録で、今の遊び方では届かないので、bestSwing に数え直す
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) Object.assign(this.data, JSON.parse(raw));
    } catch (e) { /* 読めなければ初期値 */ }
    if (!LOOKS.includes(this.data.look)) this.data.look = '';
  }

  write() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* 容量不足などは無視 */ }
  }

  get best() { return this.data.bestSwing; }

  /** 結果を記録して、ベスト更新かどうかを返す */
  record(dist) {
    const d = Math.max(0, dist), isNew = d > this.best;
    if (isNew) this.data.bestSwing = d;
    this.data.plays++;
    this.write();
    return isNew;
  }
}
