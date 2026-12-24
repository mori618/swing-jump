// こぐ部分の確認: node tools/swing-sim.js
// 上手な人・連打・押しっぱなし・何もしない で勢い（いちばん下での角速度）がどう伸びるかを比べる
const { World } = require('./load')();
const dt = 1 / 60;
function run(policy, secs = 15) {
  const w = new World();
  let t = 0, f = 0; const grades = { PERFECT: 0, GOOD: 0, MISS: 0 };
  while (t < secs) {
    policy(w, f++);
    w.step(dt); t += dt;
    for (const e of w.events) if (e.type === 'pump') grades[e.grade]++;
    w.events.length = 0;
    if (w.phase !== 'swing') break;
  }
  return { 勢い: +w.drive().toFixed(1), ...grades };
}
const nearApex = (w, lim) => w.spinning ? Math.abs(Math.abs(w.theta) - Math.PI / 2) < lim * 2 : w.swingRatio() < lim;
const policies = {
  上手: w => { if (!w.legsBent && w.theta > 0 && nearApex(w, 0.15)) w.setLegs(true); if (w.legsBent && w.theta < 0 && nearApex(w, 0.15)) w.setLegs(false); },
  そこそこ: w => { if (!w.legsBent && w.theta > 0 && nearApex(w, 0.38)) w.setLegs(true); if (w.legsBent && w.theta < 0 && nearApex(w, 0.38)) w.setLegs(false); },
  連打: (w, f) => { if (f % 6 === 0) w.setLegs(!w.legsBent); },
  ゆっくり連打: (w, f) => { if (f % 20 === 0) w.setLegs(!w.legsBent); },
  押しっぱなし: w => w.setLegs(true),
  何もしない: () => {},
  逆: w => { if (!w.legsBent && w.theta < 0 && nearApex(w, 0.15)) w.setLegs(true); if (w.legsBent && w.theta > 0 && nearApex(w, 0.15)) w.setLegs(false); },
};
for (const [k, p] of Object.entries(policies)) for (const s of [5, 10, 15]) console.log(k, s + '秒', JSON.stringify(run(p, s)));
