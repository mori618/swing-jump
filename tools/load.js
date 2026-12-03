// ブラウザ用スクリプトを Node で読み込む
const fs = require('fs'), vm = require('vm'), path = require('path');
module.exports = function load() {
  const ctx = { console, Math, Date }; vm.createContext(ctx);
  const src = ['js/config.js', 'js/world.js'].map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n')
    + '\n;globalThis.__x = { CFG, UPGRADES, ZONES, World, makeStats, upgradeCost, zoneAt };';
  vm.runInContext(src, ctx);
  return ctx.__x;
};
