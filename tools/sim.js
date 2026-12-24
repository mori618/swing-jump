// 記録の幅の確認用: node tools/sim.js
// こぐ秒数ごとに、飛ぶ瞬間だけを1/240秒ずつずらして、いちばん遠くまで飛べる距離と、その近くに入る時間の幅を出す
const { World } = require('./load')();
const dt = 1 / 240;
function pump(w) {   // 端の近くで押す・離す（上手な人）
  const r = w.swingRatio();
  if (!w.legsBent && w.theta > 0 && r < 0.15) w.setLegs(true);
  if (w.legsBent && w.theta < 0 && r < 0.15) w.setLegs(false);
}
function fly(theta, omega) {
  const w = new World(); w.theta = theta; w.omega = omega; w.launch();
  for (let i = 0; w.phase !== 'done' && i < 1e5; i++) w.step(dt);
  return w.distance;
}
for (const secs of [6, 10, 15, 25, 40, 60, 120]) {
  const w = new World(); let t = 0;
  while (t < secs || !(w.omega > 0 && w.theta < 0 && w.theta > -0.6)) { pump(w); w.step(dt); t += dt; }
  const amp = Math.round(w.amplitude() * 180 / Math.PI), d = [];
  while (w.omega > 0) { d.push(fly(w.theta, w.omega)); w.step(dt); }
  const best = Math.max(...d), ms = k => Math.round(d.filter(x => x >= best * k).length * dt * 1000);
  console.log(`${secs}秒こぐ 振れ幅${amp}度 最高${best.toFixed(1)}m 9割以上の幅${ms(0.9)}ms 半分以上の幅${ms(0.5)}ms`);
}
