/**
 * main.js — 画面遷移とボタン
 */
'use strict';

(function () {
  const $ = id => document.getElementById(id);
  const save = new Save();
  sound.setMuted(!!save.data.muted);

  const screens = ['title', 'shop', 'result', 'confirm'];
  function show(name) {
    for (const s of screens) $(s).classList.toggle('hidden', s !== name);
    const playing = name === null;
    $('hud').classList.toggle('hidden', !playing);
    $('controls').classList.toggle('hidden', !playing);
  }

  let shopReturn = 'title';
  const game = new Game($('game'), save, onFinish);
  window.__game = game; // 動作確認用

  // タイトル背景用に待機中のブランコを出しておく
  game.start(); game.stop();

  function refreshTitle() {
    $('tBest').textContent = Math.floor(save.best);
    $('tCoins').textContent = save.coins;
    $('btnSound').textContent = save.data.muted ? '音: OFF' : '音: ON';
  }

  function play() {
    sound.unlock();
    show(null);
    game.start();
  }

  function onFinish(r) {
    game.stop();
    const { earn, isNew } = save.record(r.dist, r.picked);
    const d = Math.max(0, r.dist);
    $('rDist').textContent = d.toFixed(1);
    $('rNew').classList.toggle('hidden', !isNew);
    $('rZone').textContent = `到達: ${zoneAt(d).name}`;
    const gl = { PERFECT: 'ナイス角度', GOOD: 'いい角度', OK: 'ふつう', BACK: 'うしろ向き' }[r.launchGrade] || '-';
    $('rLaunch').textContent = `${gl}（${Math.round(r.launchDeg)}度）`;
    $('rHeight').textContent = `${r.maxY.toFixed(1)} m`;
    $('rCombo').textContent = `${r.combo}`;
    $('rPicked').textContent = `${r.picked} 枚`;
    $('rEarn').textContent = earn;
    const nz = nextZone(d);
    $('rNext').textContent = nz ? `次のエリア「${nz.name}」まで あと ${Math.ceil(nz.at - d)} m` : '最果てに到達！';
    sound.result(isNew);
    show('result');
  }

  function renderShop() {
    $('sCoins').textContent = save.coins;
    const list = $('shopList');
    list.innerHTML = '';
    for (const u of UPGRADES) {
      const lv = save.lv(u.id);
      const maxed = lv >= u.max;
      const cost = maxed ? 0 : upgradeCost(u, lv);
      const row = document.createElement('div');
      row.className = 'up-row';
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      row.innerHTML = `
        <div class="up-info">
          <div class="up-name">${u.name}<span class="up-lv">Lv ${lv}</span></div>
          <div class="up-pips">${pips}</div>
          <div class="up-desc">${u.label} <b>${u.val(lv)}</b>${maxed ? '' : `<span class="up-next"> → ${u.val(lv + 1)}</span>`}</div>
        </div>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'up-btn';
      if (maxed) { btn.textContent = 'MAX'; btn.disabled = true; }
      else {
        btn.innerHTML = `<small>コイン</small>${cost}`;
        if (save.coins < cost) btn.classList.add('poor');
        btn.addEventListener('click', () => {
          sound.unlock();
          if (save.buy(u)) { sound.buy(); renderShop(); }
          else sound.click();
        });
      }
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  function openShop(from) {
    shopReturn = from;
    renderShop();
    show('shop');
  }

  // ===== ボタン =====
  $('btnPlay').addEventListener('click', play);
  $('btnShop').addEventListener('click', () => { sound.unlock(); openShop('title'); });
  $('btnShopBack').addEventListener('click', () => {
    if (shopReturn === 'result') show('result');
    else { refreshTitle(); show('title'); }
  });
  $('btnRetry').addEventListener('click', play);
  $('btnResultShop').addEventListener('click', () => openShop('result'));
  $('btnResultTitle').addEventListener('click', () => { refreshTitle(); game.start(); game.stop(); show('title'); });
  $('btnSound').addEventListener('click', () => {
    save.data.muted = !save.data.muted; save.write();
    sound.unlock(); sound.setMuted(save.data.muted); refreshTitle();
  });
  $('btnReset').addEventListener('click', () => show('confirm'));
  $('btnResetNo').addEventListener('click', () => openShop(shopReturn));
  $('btnResetOk').addEventListener('click', () => { save.reset(); refreshTitle(); show('title'); });

  // 操作ボタンは pointerdown で即反応させる
  function bindHold(el, down, up) {
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      sound.unlock();
      el.classList.add('pressed');
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* 古い端末 */ }
      down();
    });
    const end = e => { el.classList.remove('pressed'); if (up) up(); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  bindHold($('btnA'), () => game.pressA(), () => game.releaseA());
  bindHold($('btnB'), () => game.pressB(), () => game.releaseB());

  // PC用キー: Space/F = こぐ・はばたく、J/Enter = とぶ・グライド
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (!game.running) return;
    if (e.code === 'Space' || e.code === 'KeyF') { e.preventDefault(); game.pressA(); }
    if (e.code === 'KeyJ' || e.code === 'Enter') { e.preventDefault(); game.pressB(); }
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'Space' || e.code === 'KeyF') game.releaseA();
    if (e.code === 'KeyJ' || e.code === 'Enter') game.releaseB();
  });

  // スクロール・ダブルタップ拡大を防ぐ
  document.addEventListener('touchmove', e => { if (e.target.closest('.shop-list')) return; e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault());

  refreshTitle();
  show('title');
})();
