/**
 * rank.js — オンラインのランキングと、結果のシェア
 * サイトの /api/scores（Cloudflare Pages Functions）に飛んだ距離を送る。つながらなくてもゲームはそのまま遊べる
 */
'use strict';

const BOARD = { up: 'swing-jump:up', base: 'swing-jump:base' };   // 強化あり / 強化なし

async function rankApi(path, body) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 8000);
  try {
    const res = await fetch('/api/scores/' + path, body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal }
      : { signal: ac.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'http'), { code: data.error || res.status });
    return data;
  } finally { clearTimeout(to); }
}

/** 送った日時。見る人の端末の時間で「2026/12/24 09:25」の形にする */
function rankWhen(ms) {
  const d = new Date(Number(ms)), z = n => String(n).padStart(2, '0');
  return ms && !isNaN(d) ? `${d.getFullYear()}/${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}` : '';
}

function drawRank(list, rows, me = -1) {
  list.innerHTML = '';
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; };
  rows.forEach((r, i) => {
    const li = el('li', i === me ? 'me' : ''), who = el('span', 'who'), fish = el('img', '');
    who.append(el('span', 'nm', r.name), el('span', 'dt', rankWhen(r.created)));
    fish.alt = ''; fish.src = lookSrc(r.look || '');
    li.append(el('span', 'no', i + 1), fish, who, el('span', 'sc', Number(r.score).toLocaleString('en-US') + 'm'));
    list.appendChild(li);
  });
  const mine = list.querySelector('.me');   // 画面が低くて表が収まらないときも、自分の行が見えるように
  if (mine) list.scrollTop = mine.offsetTop + mine.offsetHeight + 6 - list.offsetTop - list.clientHeight;
}

/**
 * 結果のシェア。画像は結果を出すときに先に作っておく（iPhone は、押したその場で共有を開かないと止められるため）。
 * 画像の共有ができないブラウザでは、画像を保存する
 */
const Share = (() => {
  let file = null, text = '', n = 0, can = false;
  try { can = !!navigator.canShare && navigator.canShare({ files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] }); } catch (e) { /* 使えない */ }
  function keep() {
    const a = document.createElement('a'), u = URL.createObjectURL(file);
    a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  }
  return {
    can,
    /** o: Scene.result に渡す記録 */
    make(o) {
      const id = ++n, cv = document.createElement('canvas'), g = cv.getContext('2d'), S = 430;
      file = null; cv.width = cv.height = 1080; g.scale(1080 / S, 1080 / S);
      Scene.result(g, S, S, { ...o, w: S, top: 26, ground: 384, earn: null });
      Art.text(g, 'スウィングジャンプ', 20, 419, 20, '#fff', { align: 'left', edge: null });
      Art.text(g, 'yurand.com', S - 20, 419, 20, '#fff', { align: 'right', edge: null });
      text = `スウィングジャンプで${o.dist.toLocaleString('en-US')}m飛んだ\nhttps://yurand.com/games/swing-jump/`;
      cv.toBlob(b => { if (b && id === n) file = new File([b], 'swing-jump.jpg', { type: 'image/jpeg' }); }, 'image/jpeg', 0.92);
      return cv;
    },
    go() {
      if (!file) return;
      if (!can) { keep(); return; }
      navigator.share({ files: [file], text }).catch(e => { if (!e || e.name !== 'AbortError') keep(); });
    },
  };
})();
