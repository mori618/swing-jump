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

  // こぐ判定: |角速度| / その振れ幅での最大角速度（0=端で止まる瞬間）
  perfectRatio: 0.22,
  goodRatio: 0.45,
  pumpPerfect: 0.48,    // PERFECTで増える振れ幅（rad）
  pumpGood: 0.3,
  pumpMiss: -0.08,      // 外れたタイミングの押す・離す（連打は損）
  comboBonus: 0.12,     // 連続PERFECTごとの上乗せ率
  comboBonusMax: 0.6,

  // とぶ
  idealLaunchDeg: 42,
  perfectLaunchDeg: 9,  // 理想角 ± これ以内で PERFECT
  goodLaunchDeg: 22,
  perfectLaunchMul: 1.12,
  launchMul: 4.4,       // 飛び出しの勢い（座席の速さの何倍か）

  // 空中
  airDrag: 0.012,
  bodyR: 0.45,
  maxVx: 70,
  maxVy: 45,

  // 地面
  bounce: 0.25,         // 着地のはね返り
  friction: 0.75,
  bounceMinVy: 3.5,
  stopSpeed: 0.25,
};

/** ゾーン（距離で背景が変わる）。いちばん上手に飛んで約230m（node tools/sim.js） */
const ZONES = [
  { at: 0,    name: '公園',     sky: ['#bfe3dc', '#f3f3cf'], far: '#d3e8bd', near: '#8fc77a', ground: '#4a9441', grass: '#5fa84c', mark: '#ffffff' },
  { at: 40,   name: '住宅街',   sky: ['#a9d8ea', '#f4efd6'], far: '#c3dcc0', near: '#d99a6c', ground: '#5c8f4a', grass: '#77ad58', mark: '#ffffff' },
  { at: 80,   name: '海辺',     sky: ['#8fd0ea', '#e6f6ee'], far: '#a5d9e6', near: '#5fb4d6', ground: '#e3c383', grass: '#f0dfae', mark: '#6b4a1e' },
  { at: 125,  name: '山',       sky: ['#f3b98a', '#fbe6c0'], far: '#dbb4a4', near: '#8a9f70', ground: '#5f7f47', grass: '#7ba05a', mark: '#ffffff' },
  { at: 170,  name: '雲の上',   sky: ['#8fa3e6', '#f7d9e6'], far: '#dcd0ef', near: '#f4edfa', ground: '#d9cdee', grass: '#ffffff', mark: '#54467e' },
  { at: 215,  name: '宇宙',     sky: ['#141a44', '#3a3a86'], far: '#2b3070', near: '#4b4f9c', ground: '#3a3d80', grass: '#8f92d6', mark: '#ffffff' },
];

function zoneAt(x) {
  let z = ZONES[0];
  for (const zz of ZONES) if (x >= zz.at) z = zz;
  return z;
}
function nextZone(x) {
  return ZONES.find(z => z.at > x) || null;
}
