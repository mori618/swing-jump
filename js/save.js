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
    this.data = this._default();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) Object.assign(this.data, JSON.parse(raw));
    } catch (e) { /* 読めなければ初期値 */ }
    for (const u of UPGRADES) if (typeof this.data.lv[u.id] !== 'number') this.data.lv[u.id] = 0;
    // 強化をまだ買っていない人の今までの記録は、強化なしの記録でもある
    if (typeof this.data.bestBase !== 'number') this.data.bestBase = this.owned ? 0 : this.data.best;
    if (!LOOKS.includes(this.data.look)) this.data.look = '';
  }

  _default() {
    const lv = {};
    for (const u of UPGRADES) lv[u.id] = 0;
    return { best: 0, coins: 0, lv, plays: 0, muted: false, off: false, look: '', name: '' };
  }

  write() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* 容量不足などは無視 */ }
  }

  get best() { return this.data.best; }
  get coins() { return this.data.coins; }
  lv(id) { return this.data.lv[id] || 0; }
  /** 1つでも強化を買っているか */
  get owned() { return UPGRADES.some(u => this.lv(u.id) > 0); }
  /** 次の回は強化なしか（買っていないか、使わない設定） */
  get plain() { return !!this.data.off || !this.owned; }
  playLv(id) { return this.plain ? 0 : this.lv(id); }
  /** 今の遊び方でのベスト。強化ありと強化なしで分ける */
  get bestNow() { return this.plain ? this.data.bestBase : this.data.best; }

  /** 結果を記録して獲得コインを返す */
  record(dist, picked, plain) {
    const d = Math.max(0, dist);
    const over = d > this.data.best;
    const isNew = plain ? d > this.data.bestBase : over;
    let earn = Math.floor(d / 2) + picked * 5;
    if (over && this.data.best > 0) earn += Math.floor((d - this.data.best) * 1.5);
    if (over) this.data.best = d;
    if (plain && isNew) this.data.bestBase = d;
    this.data.coins += earn;
    this.data.plays++;
    this.write();
    return { earn, isNew };
  }

  buy(u) {
    const lv = this.lv(u.id);
    if (lv >= u.max) return false;
    const cost = upgradeCost(u, lv);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.lv[u.id] = lv + 1;
    this.write();
    return true;
  }

  reset() {
    const { muted, look, name } = this.data;   // 音・たい焼き・ランキングの名前は記録ではないので残す
    this.data = { ...this._default(), bestBase: 0, muted, look, name };
    this.write();
  }
}
