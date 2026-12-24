// 記録の幅の確認用: node tools/sim.js [上手|ふつう|はじめて]
// 1) 勢いごとの最高の距離  2) 人の操作のずれ（秒）をまねて、こいだ秒数ごとの距離
const { World, CFG } = require('./load')();
const K = CFG.swingG / CFG.ropeLen, dt = 1 / 120;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.PI * 2 * Math.random());
const at = (a, q) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * q)];
function fly(theta, drive) {
  const w = new World(); w.theta = theta;
  w.omega = Math.sqrt(Math.max(0, drive * drive - 2 * K * (1 - Math.cos(theta)))); w.launch();
  let t = 0; while (w.phase !== 'done') { w.step(1 / 60); t += 1 / 60; }
  return { m: w.distance, t };
}
if (!process.argv[2]) for (const d of [4, 6.7, 9, 12, 16, 20, 25, 30, 35, CFG.maxDrive]) {
  let best = { m: 0 }; for (let a = 15; a < 70; a++) { const r = fly(a * Math.PI / 180, d); if (r.m > best.m) best = r; }
  console.log(`勢い${d}（1秒に約${(d / 6.28).toFixed(1)}回転） 最高${Math.round(best.m)}m 飛んでから止まるまで${best.t.toFixed(1)}秒`);
}
// 次に押す・離すのにちょうどいい時刻までの秒数
function nextBest(w) {
  const side = w.legsBent ? -1 : 1, c = new World(); c.theta = w.theta; c.omega = w.omega; c.legsBent = w.legsBent;
  for (let u = 0; u < 4;) {
    const th = c.theta, om = c.omega; c.step(dt); u += dt;
    if (c.spinning ? th < side * Math.PI / 2 && c.theta >= side * Math.PI / 2 && Math.abs(c.theta - th) < 3
      : Math.sign(om) !== Math.sign(c.omega) && Math.sign(c.theta) === side) return u;
  }
  return 4;
}
function play(sigma, secs, gap) {
  const w = new World(); let t = 0, due = null, last = -9, turns = 0, first = null;
  while (t < secs) {
    if (due === null) due = Math.max(t + nextBest(w) + gauss() * sigma, last + gap);
    if (t >= due) { w.setLegs(!w.legsBent); last = t; due = null; }
    const a = w.theta; w.step(dt); t += dt;
    if (a > 2 && w.theta < -2) { turns++; first ??= t; }
  }
  const drive = w.drive(), best = CFG.idealLaunchDeg * Math.PI / 180;
  return { drive, turns, first, m: fly(best + gauss() * sigma * Math.sqrt(Math.max(1, drive * drive - 2 * K * 0.26)), drive).m };
}
for (const [name, sigma, gap] of [['上手', 0.03, 0.09], ['ふつう', 0.055, 0.12], ['はじめて', 0.1, 0.16]]) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  for (const secs of [5, 10, 20]) {
    const r = Array.from({ length: 40 }, () => play(sigma, secs, gap)), m = r.map(x => x.m);
    console.log(`${name} ${secs}秒こぐ 1秒に${(at(r.map(x => x.drive), 0.5) / 6.28).toFixed(1)}回転 回った数${at(r.map(x => x.turns), 0.5)} 初回転${at(r.map(x => x.first ?? 99), 0.5).toFixed(1)}秒 距離（下1割/まんなか/上1割）${[0.1, 0.5, 0.9].map(q => Math.round(at(m, q))).join('/')}m`);
  }
}
