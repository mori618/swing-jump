/**
 * main.js — 画面遷移とボタン
 */
'use strict';

const VERSION = '2.0.0';   // 画面に出すバージョン番号。決めるのはここだけ

(function () {
  const $ = id => document.getElementById(id);
  const num = n => Math.floor(n).toLocaleString('en-US');
  const save = new Save();
  sound.setMuted(!!save.data.muted);
  $('ver').textContent = VERSION;
  if (document.fonts && document.fonts.load) document.fonts.load(`900 40px "Zen Maru Gothic"`, 'スウィングジャンプ').catch(() => {});

  const game = new Game($('game'), save, onFinish);
  window.__game = game; // 動作確認用

  // ===== 画面の切りかえ =====
  const screens = ['title', 'shop', 'result', 'rank', 'pick', 'confirm'];
  let home = 'title';   // 強化・ランキング・えらぶ画面から「もどる」で帰る画面（title か result）
  function show(name) {
    for (const s of screens) $(s).classList.toggle('hidden', s !== name);
    const playing = name === null;
    $('hud').classList.toggle('hidden', !playing);
    $('controls').classList.toggle('hidden', !playing);
    if (name === 'title' || name === 'result') home = name;
    game.view = name === 'title' ? viewTitle : name === 'result' ? viewResult : playing ? null : (g, W, H) => Scene.plain(g, W, H);
    for (const b of document.querySelectorAll('.start')) b.textContent = home === 'title' ? 'スタート' : 'もう一回';
  }

  // 絵の下にくる操作の高さ。絵はその上の空いた所に描く
  const wide = (W, H) => W > H && H <= 500;
  let safeTop = 0;
  const readSafe = () => { const v = getComputedStyle(document.querySelector('.tl')).top; safeTop = Math.max(0, (parseFloat(v) || 16) - 16); };
  function spot(menu, W, H) {
    if (wide(W, H)) return { w: W - 344, ground: H * 0.88 };
    return { w: W, ground: menu.getBoundingClientRect().top - 14 };
  }
  function viewTitle(g, W, H, t) {
    const s = spot($('titleMenu'), W, H), w = wide(W, H);
    const p = Scene.title(g, W, H, { ...s, top: safeTop + (w ? 14 : 20), wide: w, img: game.r.img, t });
    const put = (el, x, y) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };
    const gap = Math.min(p.cx - 34, p.half + 58);
    put($('pickPrev'), p.cx - gap, p.fishY); put($('pickNext'), p.cx + gap, p.fishY);
    put($('pickOpen'), p.cx, p.pillTop);
  }
  let last = null;   // 終わり画面に出している記録
  function viewResult(g, W, H) {
    if (!last) return;
    const s = spot($('resultMenu'), W, H), w = wide(W, H);
    Scene.result(g, W, H, { ...last, ...s, top: safeTop + (w ? 78 : 84), wide: w });
  }

  /** 買える強化があるときは、「強化する」のボタンを木の色にする */
  function markShop() {
    const can = UPGRADES.some(u => save.lv(u.id) < u.max && save.coins >= upgradeCost(u, save.lv(u.id)));
    for (const id of ['btnShop', 'btnResultShop']) $(id).classList.toggle('can', can);
  }

  // ===== タイトル =====
  function refreshTitle() {
    $('tBest').textContent = `ベスト ${num(save.bestNow)}m${save.data.off && save.owned ? '（強化なし）' : ''}`;
    $('tCoins').textContent = num(save.coins);
    markShop();
    $('btnSound').classList.toggle('mute', !!save.data.muted);
    $('btnSound').setAttribute('aria-pressed', String(!save.data.muted));
  }
  function goTitle() {
    dropRun(); refreshTitle(); show('title');
  }

  // ===== 遊ぶ =====
  let run = 0, token = null, waiting = false, board = BOARD.base;
  function dropRun() { run++; token = null; waiting = false; }
  function play() {
    sound.unlock();
    show(null);
    game.start();
    // 遊びはじめに札をもらう。札が届く前に終わったときは、届いてから名前の入力を出す
    const id = ++run; token = null; waiting = true; board = save.plain ? BOARD.base : BOARD.up;
    const done = t => { if (id !== run) return; token = t; waiting = false; if (last && last.run === id) rankForm(); };
    rankApi('start', { board }).then(r => done(r.token || null), () => done(null));
  }

  function onFinish(r) {
    game.stop();
    const plain = board === BOARD.base, before = plain ? save.data.bestBase : save.data.best;
    const { earn, isNew } = save.record(r.dist, r.picked, plain);
    const dist = Math.floor(Math.max(0, r.dist));
    const best = Math.floor(Math.max(before, r.dist));
    last = { run, dist, earn, isNew, plain, look: save.data.look, img: game.r.img, note: isNew ? 'ベスト更新' : `ベスト ${num(best)}m` };
    $('rSay').textContent = `${num(dist)}m。${last.note}。コイン ${earn}`;
    Share.make({ ...last, note: plain ? '強化なし' : '強化あり' });
    sound.result(isNew);
    rankForm(); markShop();
    show('result');
  }

  // ===== ランキングに送る =====
  function rankForm() {
    const ok = token && last.dist > 0;
    $('rankForm').classList.toggle('hidden', !ok);
    $('rankMsg').textContent = ok || waiting || last.dist <= 0 ? '' : 'ランキングにつながりませんでした';
    if (ok) { $('rankName').value = save.data.name || ''; $('rankSend').disabled = false; }
  }
  async function send() {
    const btn = $('rankSend'), msg = $('rankMsg'), id = run;
    if (!token || btn.disabled) return;
    const name = $('rankName').value.trim();
    btn.disabled = true; msg.textContent = '送っています…';
    save.data.name = name; save.write();
    try {
      const r = await rankApi('submit', { token, name, score: last.dist, look: last.look });
      if (id !== run) return;   // 返事を待つ間に次の回を始めていたら何もしない
      token = null;
      $('rankForm').classList.add('hidden');
      msg.textContent = r.rank <= 10 ? `${r.rank}位に入りました！` : `${r.rank}位でした`;
      if ($('result').classList.contains('hidden')) return;   // 待つ間にほかの画面を開いていたら、そのまま
      const top = r.top || [];
      view++; tab(last.plain ? 'base' : 'up'); show('rank'); $('rankScrMsg').textContent = msg.textContent;
      // 同じ距離の人がいるときは、あとから送った自分がいちばん下に並ぶ
      drawRank($('rankList'), top, top.map(t => t.score === last.dist && t.name === r.name).lastIndexOf(true));
    } catch (e) {
      if (id !== run) return;
      btn.disabled = false;
      msg.textContent = e.code === 'bad_time' ? 'この記録は送れませんでした' : '送れませんでした。もういちど押してみてください';
    }
  }

  // ===== ランキングの画面 =====
  let view = 0;
  function tab(k) {
    $('tabUp').setAttribute('aria-selected', String(k === 'up'));
    $('tabBase').setAttribute('aria-selected', String(k === 'base'));
  }
  async function openRank(k) {
    const id = ++view, msg = $('rankScrMsg'), list = $('rankList');   // 開きなおしたあとに届いた古い返事は捨てる
    tab(k); list.innerHTML = ''; msg.textContent = '読みこんでいます…'; show('rank');
    try {
      const r = await rankApi('top?board=' + encodeURIComponent(BOARD[k]));
      if (id !== view) return;
      msg.textContent = (r.top || []).length ? '' : 'まだ記録がありません';
      drawRank(list, r.top || []);
    } catch (e) { if (id === view) msg.textContent = 'ランキングにつながりませんでした'; }
  }
  const openMine = () => openRank((home === 'result' && last ? last.plain : save.plain) ? 'base' : 'up');

  // ===== 強化 =====
  function renderShop() {
    $('sCoins').textContent = num(save.coins);
    $('useRow').classList.toggle('hidden', !save.owned);
    $('useUp').checked = !save.data.off;
    const list = $('shopList');
    list.classList.toggle('off', save.owned && !!save.data.off);
    list.innerHTML = '';
    for (const u of UPGRADES) {
      const lv = save.lv(u.id), maxed = lv >= u.max, cost = maxed ? 0 : upgradeCost(u, lv);
      const row = document.createElement('div');
      row.className = 'up';
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      row.innerHTML = `<div><b>${u.name}</b><div class="pips" role="img" aria-label="レベル ${lv} / ${u.max}">${pips}</div>
        <p>${u.label} <span>${u.val(lv)}${maxed ? '' : `→${u.val(lv + 1)}`}</span></p></div>`;
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'buy';
      if (maxed) { btn.textContent = '最大'; btn.disabled = true; }
      else {
        btn.innerHTML = `<b>強化する</b><span><i class="coin"></i>${num(cost)}</span>`;
        btn.setAttribute('aria-label', `${u.name}を強化 コイン${cost}`);
        btn.disabled = save.coins < cost;
        btn.addEventListener('click', () => {
          sound.unlock();
          if (save.buy(u)) { const y = list.scrollTop; sound.buy(); renderShop(); list.scrollTop = y; }
        });
      }
      row.appendChild(btn);
      list.appendChild(row);
    }
    const reset = document.createElement('button');
    reset.type = 'button'; reset.className = 'reset'; reset.textContent = 'データ初期化';
    reset.addEventListener('click', () => show('confirm'));
    list.appendChild(reset);
  }
  function openShop() { sound.unlock(); renderShop(); $('shopList').scrollTop = 0; show('shop'); }

  // ===== たい焼きをえらぶ =====
  const imgs = {};
  function load(id) {
    if (!imgs[id]) { imgs[id] = new Image(); imgs[id].src = lookSrc(id); }
    return imgs[id];
  }
  const next = d => LOOKS[(LOOKS.indexOf(save.data.look) + d + LOOKS.length) % LOOKS.length];
  function setLook(id) {
    save.data.look = id; save.write();
    // 読みこめてから差しかえる。読みこめないときは前の絵のまま
    const im = load(id), use = () => { if (save.data.look === id) game.r.img = im; };
    if (im.complete && im.naturalWidth) use(); else im.addEventListener('load', use, { once: true });
    $('pickFish').src = lookSrc(id);
    for (const b of $('pickList').children) b.setAttribute('aria-pressed', String(b.dataset.look === id));
    load(next(1)); load(next(-1));   // 左右のボタンですぐ替わるように、となりを先に読む
  }
  function openPick() {
    const list = $('pickList');
    if (!list.children.length) LOOKS.forEach((id, i) => {
      const b = document.createElement('button'), im = document.createElement('img');
      b.type = 'button'; b.dataset.look = id; b.setAttribute('aria-label', `たい焼き ${i + 1}`); b.setAttribute('aria-pressed', String(id === save.data.look));
      im.alt = ''; im.src = lookSrc(id); b.appendChild(im); b.addEventListener('click', () => setLook(id)); list.appendChild(b);
    });
    show('pick');
    const on = list.querySelector('[aria-pressed=true]');
    if (on) list.scrollTop = on.offsetTop - list.offsetTop - (list.clientHeight - on.offsetHeight) / 2;
  }

  // ===== ボタン =====
  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('btnPlay', play); on('btnRetry', play);
  on('btnShop', openShop); on('btnResultShop', openShop);
  on('btnRank', openMine); on('btnResultRank', openMine);
  on('tabUp', () => openRank('up')); on('tabBase', () => openRank('base'));
  on('pickOpen', openPick); on('btnResultPick', openPick);
  on('pickPrev', () => setLook(next(-1))); on('pickNext', () => setLook(next(1)));
  on('btnResultTitle', goTitle);
  on('btnShare', () => Share.go());
  if (!Share.can) $('btnShare').textContent = '結果を保存';
  for (const b of document.querySelectorAll('.start')) b.addEventListener('click', play);
  for (const b of document.querySelectorAll('.back')) b.addEventListener('click', () => { view++; refreshTitle(); show(home); });
  on('btnSound', () => {
    save.data.muted = !save.data.muted; save.write();
    sound.unlock(); sound.setMuted(save.data.muted); refreshTitle();
  });
  $('useUp').addEventListener('change', e => { save.data.off = !e.target.checked; save.write(); renderShop(); });
  on('btnResetNo', openShop);
  on('btnResetOk', () => { save.reset(); goTitle(); });
  on('rankSend', send);
  $('rankName').addEventListener('keydown', e => {   // 変換を決める Enter では送らない
    e.stopPropagation();
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) send();
  });

  // 操作ボタンは pointerdown で即反応させる
  function bindHold(el, down, up) {
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      sound.unlock();
      el.classList.add('pressed');
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* 古い端末 */ }
      down();
    });
    const end = () => { el.classList.remove('pressed'); if (up) up(); };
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
  document.addEventListener('touchmove', e => { if (e.target.closest('.scroll')) return; e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault());

  window.addEventListener('resize', () => requestAnimationFrame(readSafe));
  setLook(save.data.look);
  refreshTitle();
  show('title');
  readSafe();
})();
