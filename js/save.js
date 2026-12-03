/**
 * save.js — localStorage への保存
 */
'use strict';

const SAVE_KEY = 'swingjump_v2';

class Save {
  constructor() {
    this.data = this._default();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) Object.assign(this.data, JSON.parse(raw));
    } catch (e) { /* 読めなければ初期値 */ }
    for (const u of UPGRADES) if (typeof this.data.lv[u.id] !== 'number') this.data.lv[u.id] = 0;
  }

  _default() {
    const lv = {};
    for (const u of UPGRADES) lv[u.id] = 0;
    return { best: 0, coins: 0, lv, plays: 0, muted: false };
  }

  write() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* 容量不足などは無視 */ }
  }

  get best() { return this.data.best; }
  get coins() { return this.data.coins; }
  lv(id) { return this.data.lv[id] || 0; }

  /** 結果を記録して獲得コインを返す */
  record(dist, picked) {
    const d = Math.max(0, dist);
    const isNew = d > this.data.best;
    let earn = Math.floor(d / 2) + picked * 5;
    if (isNew && this.data.best > 0) earn += Math.floor((d - this.data.best) * 1.5);
    if (isNew) this.data.best = d;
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
    const muted = this.data.muted;
    this.data = this._default();
    this.data.muted = muted;
    this.write();
  }
}
