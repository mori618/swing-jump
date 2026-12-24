/**
 * config.js — 調整用の数値と定義
 * 単位はすべてメートル・秒。y は上向きが正。
 */
'use strict';

const CFG = {
  // ブランコ
  swingG: 24,           // ブランコにかかる重力。大きいほどきびきび揺れる
  pivotY: 3.4,          // ブランコ支点の高さ
  ropeLen: 2.5,         // ロープの長さ
  swingDamping: 0.05,   // 何もしないときの減衰
  startAmp: 0.5,        // 開始時の振れ幅（rad）
  maxDrive: 60,         // いちばん下での角速度の上限（rad/s）。計算を壊さないための値で、手でこいでも届かない

  // こぐ（端・横に合わせて押す・離すほど、いちばん下での角速度が増える）
  perfectRatio: 0.35,   // 揺れているとき: |角速度| / いちばん下での角速度（0=端で止まる瞬間）
  goodRatio: 0.65,
  perfectTime: 0.07,    // 回っているとき: 真横を通る時刻とのずれ（秒）
  spinGain: 0.7,        // 回っているときの伸びの倍率（だんだん速くなるように）
  pumpPerfect: 1.1,     // 1回で増える角速度（rad/s）
  pumpGood: 0.75,
  pumpMiss: -0.6,       // 外れたタイミングの押す・離す（連打は損）
  comboBonus: 0.05,     // 連続PERFECTごとの上乗せ率
  comboBonusMax: 0.5,

  // とぶ
  idealLaunchDeg: 42,
  perfectLaunchDeg: 9,  // 理想角 ± これ以内で PERFECT
  goodLaunchDeg: 22,
  perfectLaunchMul: 1.12,
  launchMul: 2.6,       // 飛び出しの勢い（座席の速さの何倍か）

  // 空中
  g: 30,
  bodyR: 0.45,

  // 地面
  bounce: 0.25,         // 着地のはね返り
  friction: 0.75,
  bounceMinVy: 3.5,
  stopSpeed: 0.25,
};

/** ゾーン（距離で背景が変わる）。一回転できるようになると約80m、その先は回る速さしだい（node tools/sim.js） */
const ZONES = [
  { at: 0,    name: '公園',     sky: ['#bfe3dc', '#f3f3cf'], far: '#d3e8bd', near: '#8fc77a', ground: '#4a9441', grass: '#5fa84c', mark: '#ffffff' },
  { at: 80,   name: '住宅街',   sky: ['#a9d8ea', '#f4efd6'], far: '#c3dcc0', near: '#d99a6c', ground: '#5c8f4a', grass: '#77ad58', mark: '#ffffff' },
  { at: 250,   name: '海辺',     sky: ['#8fd0ea', '#e6f6ee'], far: '#a5d9e6', near: '#5fb4d6', ground: '#e3c383', grass: '#f0dfae', mark: '#6b4a1e' },
  { at: 600,  name: '山',       sky: ['#f3b98a', '#fbe6c0'], far: '#dbb4a4', near: '#8a9f70', ground: '#5f7f47', grass: '#7ba05a', mark: '#ffffff' },
  { at: 1200,  name: '雲の上',   sky: ['#8fa3e6', '#f7d9e6'], far: '#dcd0ef', near: '#f4edfa', ground: '#d9cdee', grass: '#ffffff', mark: '#54467e' },
  { at: 2500,  name: '宇宙',     sky: ['#141a44', '#3a3a86'], far: '#2b3070', near: '#4b4f9c', ground: '#3a3d80', grass: '#8f92d6', mark: '#ffffff' },
];

function zoneAt(x) {
  let z = ZONES[0];
  for (const zz of ZONES) if (x >= zz.at) z = zz;
  return z;
}
function nextZone(x) {
  return ZONES.find(z => z.at > x) || null;
}
