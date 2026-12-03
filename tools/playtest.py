# 画面の動作確認: python3 tools/playtest.py [出力フォルダ]
# 端のタイミングで自動的にこいで、いい角度で飛び、各場面のスクリーンショットを撮る
import asyncio, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')

STATE_JS = """() => { const w = window.__game.world; const toward = w.theta * w.omega > 0;
  const tgt = toward ? w.apexCount + 1 : w.apexCount;
  return { r: w.swingRatio(), toward, can: tgt !== w.lastPumpApex, amp: w.amplitude(), phase: w.phase,
           g: w.previewLaunch().grade, left: w.swingLeft, th: w.theta, bent: w.legsBent }; }"""

async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--allow-file-access-from-files'])
        pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type in ('error', 'warning') else None)
        url = 'file://' + os.path.join(ROOT, 'index.html')
        await pg.goto(url)
        if os.environ.get('MAXLV'):
            # 強化をすべて最大にした状態で確認する
            await pg.evaluate("""() => { const lv = {}; for (const u of UPGRADES) lv[u.id] = u.max;
              localStorage.setItem('swingjump_v2', JSON.stringify({ best: 0, coins: 0, lv, plays: 0, muted: true })); }""")
            await pg.goto(url)
        await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{OUT}/1_title.png')
        await pg.click('#btnPlay')
        await pg.wait_for_timeout(300)
        shot_swing = False
        shot_cue = False
        for _ in range(800):
            st = await pg.evaluate(STATE_JS)
            if st['phase'] != 'swing':
                break
            # 前の端で押す、後ろの端で離す
            if st['r'] < 0.15 and not st['bent'] and st['th'] > 0:
                await pg.evaluate('window.__game.pressA()')
            if st['r'] < 0.15 and st['bent'] and st['th'] < 0:
                await pg.evaluate('window.__game.releaseA()')
            if st['r'] < 0.3 and st['can'] and (st['th'] > 0) != st['bent'] and not shot_cue:
                await pg.screenshot(path=f'{OUT}/2a_cue.png'); shot_cue = True
            if not shot_swing and st['amp'] > 1.2:
                await pg.screenshot(path=f'{OUT}/2_swing.png'); shot_swing = True
            if st['amp'] > 1.9 and st['g'] == 'PERFECT' and st['th'] > 0:
                await pg.screenshot(path=f'{OUT}/2b_aim.png')
                await pg.evaluate('window.__game.pressB()')
                break
            await pg.wait_for_timeout(25)
        await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/3_fly.png')
        await pg.wait_for_timeout(1300)
        await pg.screenshot(path=f'{OUT}/4_fly2.png')
        n = 0
        for _ in range(400):
            if await pg.is_visible('#result'):
                break
            # 落ちてきたらはばたく・グライドする
            await pg.evaluate("""() => { const g = window.__game, w = g.world; if (w.phase !== 'fly') return;
              if (w.p.vy < -4 && w.p.y < 5) g.pressA(); if (w.p.vy < 0) g.pressB(); else g.releaseB(); }""")
            if n < 4 and _ % 15 == 14:
                await pg.screenshot(path=f'{OUT}/4_fly_{n}.png'); n += 1
            await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/5_result.png')
        await pg.click('#btnResultShop')
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=f'{OUT}/6_shop.png')
        print('errors:', errs)
        await b.close()

asyncio.run(main())
