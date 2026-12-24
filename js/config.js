/**
 * config.js — 調整用の数値と定義
 * 単位はすべてメートル・秒。y は上向きが正。
 */
'use strict';

const CFG = {
  g: 9.8,
  pivotY: 3.4,          // ブランコ支点の高さ
  ropeLen: 2.5,         // ロープの長さ
  swingDamping: 0.06,   // 何もしないときの減衰
  startAmp: 0.35,       // 開始時の振れ幅（rad）
  maxAmp: 2.75,         // 振れ幅の上限（約158度）
  swingTime: 15,        // 漕げる時間（秒）。切れたら自動で飛ぶ

  // こぐ判定: |角速度| / その振れ幅での最大角速度（0=端で止まる瞬間）
  perfectRatio: 0.22,
  goodRatio: 0.45,
  pumpPerfect: 0.24,    // PERFECTで増える振れ幅（rad）
  pumpGood: 0.15,
  pumpMiss: -0.08,      // 外れたタイミングの押す・離す（連打は損）
  comboBonus: 0.12,     // 連続PERFECTごとの上乗せ率
  comboBonusMax: 0.6,

  // とぶ
  idealLaunchDeg: 42,
  perfectLaunchDeg: 9,  // 理想角 ± これ以内で PERFECT
  goodLaunchDeg: 22,
  perfectLaunchMul: 1.12,

  // 空中
  airDrag: 0.012,
  bodyR: 0.45,
  maxVx: 70,
  maxVy: 45,
  flapVy: 7.5,
  flapVx: 1.5,
  glideFall: -1.6,      // グライド中の落下速度
  glidePush: 2.2,

  // 地面
  bounceMinVy: 3.5,
  stopSpeed: 0.25,

  // オブジェクト
  chunk: 40,
  firstChunkX: 14,
};

/** 強化（レベル制） */
const UPGRADES = [
  { id: 'pump',   name: 'こぎ力',     max: 5, base: 60,  grow: 1.7, label: 'こいだときの伸び',     val: lv => `${100 + lv * 20}%` },
  { id: 'jump',   name: 'ジャンプ力', max: 8, base: 80,  grow: 1.6, label: '飛び出しの勢い',       val: lv => `x${(2.0 + lv * 0.3).toFixed(1)}` },
  { id: 'flap',   name: 'はばたき',   max: 5, base: 100, grow: 1.8, label: '空中ではばたける回数', val: lv => `${1 + lv}回` },
  { id: 'bounce', name: 'バウンド',   max: 5, base: 90,  grow: 1.7, label: '着地のはね返り',       val: lv => `${Math.round((0.25 + lv * 0.1) * 100)}%` },
  { id: 'slide',  name: 'すべり',     max: 5, base: 70,  grow: 1.7, label: '地面の摩擦',           val: lv => `${Math.round(slideFriction(lv) * 100)}%` },
  { id: 'magnet', name: '磁石',       max: 3, base: 150, grow: 2.0, label: 'コインを吸い寄せる範囲', val: lv => `${(0.6 + lv * 1.2).toFixed(1)}m` },
  { id: 'glide',  name: 'グライダー', max: 4, base: 250, grow: 1.8, label: '空中で滑空できる時間', val: lv => lv === 0 ? 'なし' : `${(lv * 1.5).toFixed(1)}秒` },
  { id: 'luck',   name: 'ラッキー',   max: 4, base: 200, grow: 1.9, label: '空に出るアイテムの量', val: lv => `${100 + lv * 25}%` },
];

function slideFriction(lv) { return 0.75 - lv * 0.11; }

function upgradeCost(u, lv) { return Math.round(u.base * Math.pow(u.grow, lv) / 10) * 10; }

/** ゾーン（距離で背景が変わる） */
const ZONES = [
  { at: 0,    name: '公園',     sky: ['#bfe3dc', '#f3f3cf'], far: '#d3e8bd', near: '#8fc77a', ground: '#4a9441', grass: '#5fa84c', mark: '#ffffff' },
  { at: 80,   name: '住宅街',   sky: ['#a9d8ea', '#f4efd6'], far: '#c3dcc0', near: '#d99a6c', ground: '#5c8f4a', grass: '#77ad58', mark: '#ffffff' },
  { at: 250,  name: '海辺',     sky: ['#8fd0ea', '#e6f6ee'], far: '#a5d9e6', near: '#5fb4d6', ground: '#e3c383', grass: '#f0dfae', mark: '#6b4a1e' },
  { at: 600,  name: '山',       sky: ['#f3b98a', '#fbe6c0'], far: '#dbb4a4', near: '#8a9f70', ground: '#5f7f47', grass: '#7ba05a', mark: '#ffffff' },
  { at: 1200, name: '雲の上',   sky: ['#8fa3e6', '#f7d9e6'], far: '#dcd0ef', near: '#f4edfa', ground: '#d9cdee', grass: '#ffffff', mark: '#54467e' },
  { at: 2500, name: '宇宙',     sky: ['#141a44', '#3a3a86'], far: '#2b3070', near: '#4b4f9c', ground: '#3a3d80', grass: '#8f92d6', mark: '#ffffff' },
];

function zoneAt(x) {
  let z = ZONES[0];
  for (const zz of ZONES) if (x >= zz.at) z = zz;
  return z;
}
function nextZone(x) {
  return ZONES.find(z => z.at > x) || null;
}
