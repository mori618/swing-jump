// バランス確認用: node tools/sim.js
const { World, makeStats, CFG } = require('./load')();
function run(lvl, skill, seed, flapAI = true) {
  const st = makeStats(id => lvl[id] || 0);
  const w = new World(st, seed); const dt = 1 / 60;
  let best = null, t = 0;
  // スキル: skill=PERFECT率の目安。端の近くで押す
  while (w.phase === 'swing' && t < 20) {
    const r = w.swingRatio();
    const towardApex = w.theta * w.omega > 0;
    const lim = skill >= 1 ? 0.15 : 0.38;
    if (!w.legsBent && w.theta > 0 && r < lim) w.setLegs(true);
    if (w.legsBent && w.theta < 0 && r < lim) w.setLegs(false);
    // 振れ幅が十分 & 前向きいい角度で飛ぶ
    const pv = w.previewLaunch();
    if (w.theta > 0 && w.amplitude() > CFG.maxAmp * 0.85 && pv.grade === 'PERFECT') w.launch();
    w.step(dt); t += dt; w.events.length = 0;
  }
  let steps = 0;
  while (w.phase !== 'done' && steps < 60 * 120) {
    if (flapAI && w.phase === 'fly' && w.p.vy < -3 && w.p.y < 4) w.flap();
    w.setGlide(w.phase === 'fly' && w.p.vy < 0);
    w.step(dt); w.animate(dt); steps++; w.events.length = 0;
  }
  return { dist: w.distance, amp: w._amp, grade: w.launchGrade, maxY: w.maxY, picked: w.picked, swingT: t };
}
const lvls = { zero: {}, mid: { pump: 2, jump: 4, flap: 2, bounce: 2, slide: 2, magnet: 1, glide: 1, luck: 1 }, max: { pump: 5, jump: 8, flap: 5, bounce: 5, slide: 5, magnet: 3, glide: 4, luck: 4 } };
for (const [k, l] of Object.entries(lvls)) for (const sk of [0.5, 1]) {
  const rs = []; for (let i = 0; i < 40; i++) rs.push(run(l, sk, i * 7919 + 1));
  const d = rs.map(r => r.dist).sort((a, b) => a - b);
  console.log(k, 'skill', sk, 'median', d[20].toFixed(0), 'p10', d[4].toFixed(0), 'p90', d[36].toFixed(0), 'swingT', (rs.reduce((a, r) => a + r.swingT, 0) / rs.length).toFixed(1), 'coins', (rs.reduce((a, r) => a + r.picked, 0) / rs.length).toFixed(1), 'maxY', (rs.reduce((a, r) => a + r.maxY, 0) / rs.length).toFixed(1));
}
