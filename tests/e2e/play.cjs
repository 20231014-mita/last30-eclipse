// 製品の動作試験（ブラウザ）。node tests/e2e/play.cjs  ※事前に npm run build と npm run build:debug
// 実機ではなくコンテナ内の Chromium（ソフトウェア描画）。FPSや実機固有の挙動は測定しない。
const { chromium, devices } = require('playwright')
const fs = require('fs'), path = require('path'), assert = require('assert')
const ROOT = path.resolve(__dirname, '../..'), SHOTS = path.join(ROOT, 'tests/e2e/shots')
fs.mkdirSync(SHOTS, { recursive: true })
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const sleep = ms => new Promise(r => setTimeout(r, ms))

const http = require('http')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }
function serve(dir, port) { // 静的配信のみ（外部サービスなし）
  const base = path.join(ROOT, dir)
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const f = path.join(base, u === '/' ? 'index.html' : u)
    if (!f.startsWith(base) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res)
  })
  return new Promise(r => srv.listen(port, () => r({ kill: () => srv.close() })))
}
const S = page => page.evaluate(() => { const g = window.__app.g; if (!g) return null; const st = g.stage; return { phase: g.s.phase, aw: g.awaiting, ms: g.ms, done: g.done, outcome: g.sc.outcome, z: st && st.id === 'L36' && st.actors.PLAYER ? st.actors.PLAYER.z : null, alive: g.actor('PLAYER').alive, rescue: g.s.rescueRemaining, paused: window.__app.paused } })
async function until(page, f, ms = 60000, what = '') { const t = Date.now(); for (;;) { const s = await S(page); if (await f(s)) return s; if (Date.now() - t > ms) throw new Error('timeout ' + what + ' ' + JSON.stringify(s)); await sleep(40) } }
async function choose(page, idx) { // 2段階: 選ぶ → 決定
  await page.locator('#dialog .opts button').nth(idx).click()
  if (await page.locator('#dOk').count()) { assert(await page.locator('#dOk').isEnabled()); await page.locator('#dOk').click() }
  await sleep(120)
}
async function ack(page) { await page.locator('#dialog .opts button').first().click(); await sleep(120) }
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); log('shot', name) }
/** 人の操作に近い L36 制御: 青で押し、赤の300ms前に離す */
async function runL36(page, untilFn, maxMs = 200000) {
  let down = false; const t0 = Date.now()
  for (;;) {
    const s = await S(page)
    if (!s || s.aw || s.phase !== 'L36' || (untilFn && untilFn(s)) || Date.now() - t0 > maxMs) { if (down) await page.keyboard.up('KeyW'); return s }
    const m = s.ms % 10000, want = m < 4600
    if (want !== down) { want ? await page.keyboard.down('KeyW') : await page.keyboard.up('KeyW'); down = want }
    await sleep(25)
  }
}

;(async () => {
  const prod = await serve('dist', 4173), dbg = await serve('dist-debug', 4174)
  const browser = await chromium.launch()
  const results = {}
  try {
    // ── A: 製品ビルド・PC ──
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'ja-JP' })
      const page = await ctx.newPage()
      const ext = []; page.on('request', r => { if (!r.url().startsWith('http://localhost:4173')) ext.push(r.url()) })
      const errors = []; page.on('pageerror', e => errors.push(String(e)))
      await page.goto('http://localhost:4173/'); await page.waitForSelector('#tNew')
      assert.equal(await page.locator('.dbg').count(), 0, '製品ビルドにデバッグ欄がない')
      await shot(page, 'pc-title')
      await page.click('#tNew'); await until(page, s => s && s.aw === 'letter')
      await shot(page, 'pc-intro')
      assert(await page.locator('#dOk').isDisabled(), '選ぶ前は決定不可')
      await choose(page, 0); await until(page, s => s.phase === 'L36.rules'); await shot(page, 'pc-l36-rules'); await ack(page)
      await until(page, s => s.phase === 'L36' && !s.aw)
      await runL36(page, s => s.ms > 3000); await shot(page, 'pc-l36-run')
      const sR = await runL36(page)
      assert.equal(sR.aw, 'rescue'); assert.equal(sR.ms, 10000)
      const watch = await page.locator('#dialog .watch').innerText()
      assert(watch.includes('先を急ぐ'), '救助の予測を事前表示: ' + watch)
      await shot(page, 'pc-rescue')
      await choose(page, 0)
      const sA = await S(page); assert(sA.rescue > 6500 && sA.rescue <= 8000, 'rescue ' + sA.rescue)
      await runL36(page, s => s.ms > 16000)
      await page.keyboard.press('Escape'); await sleep(300)
      const p1 = await S(page); assert(p1.paused); assert(await page.locator('#cover').isVisible())
      await shot(page, 'pc-pause')
      await sleep(2000); const p2 = await S(page); assert.equal(p2.ms, p1.ms, '停止中は時計が進まない')
      // 中断→再読込→続きから
      await page.reload(); await page.waitForSelector('#tCont'); await page.click('#tCont')
      const p3 = await until(page, s => s && s.phase === 'L36'); assert.equal(p3.ms, p1.ms, '保存時刻から再開'); assert(p3.paused, '再開直後は停止')
      await page.locator('#pRes').click()
      const fin = await runL36(page)
      log('L36 end', fin)
      await until(page, s => s.aw === 'ack' && s.phase === 'L36.result', 30000)
      await shot(page, 'pc-l36-result')
      const sres = await S(page); results.pcL36 = sres
      await ack(page)
      const after = await until(page, s => ['post', 'out'].includes(s.aw))
      if (after.aw === 'post') { await choose(page, 0); await until(page, s => s.aw === 'share'); await shot(page, 'pc-share-sealed')
        assert((await page.locator('#dialog').innerText()).includes('封印'))
        await choose(page, 0); await until(page, s => s.aw === 'ally'); await shot(page, 'pc-ally'); await choose(page, 0)
        await until(page, s => s.phase === 'L33.rules'); await shot(page, 'pc-l33-rules') }
      else await shot(page, 'pc-out')
      results.pcErrors = errors; results.pcExternalRequests = ext
      assert.deepEqual(errors, []); assert.deepEqual(ext, [])
      await ctx.close()
    }
    // ── B: デバッグビルド 10倍速・固定入力で M04 まで（素材読込後に切断）──
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ja-JP' })
      const page = await ctx.newPage()
      const reqs = []; page.on('request', r => reqs.push(r.url()))
      const errors = []; page.on('pageerror', e => errors.push(String(e)))
      await page.goto('http://localhost:4174/?speed=10'); await page.waitForSelector('#tNew')
      await ctx.setOffline(true) // B08
      const nReq = reqs.length
      await page.check('#dTop'); await page.check('#dNoProp')
      await page.click('#tNew'); await until(page, s => s && s.aw === 'letter'); await choose(page, 0)
      await ack(page)
      await until(page, s => s.aw === 'rescue', 30000); await choose(page, 1)
      await until(page, s => s.phase === 'L36.result', 60000); await ack(page)
      await until(page, s => s.aw === 'post'); await choose(page, 0)
      await until(page, s => s.aw === 'share'); await choose(page, 1)
      await until(page, s => s.aw === 'ally'); await choose(page, 1)
      await until(page, s => s.phase === 'L33.rules'); await ack(page)
      await until(page, s => s.phase === 'L33' && s.ms > 26500, 60000); await page.keyboard.press('Space'); await sleep(200); await shot(page, 'dbg-l33')
      await until(page, s => s.phase === 'L33.result', 90000); await shot(page, 'dbg-l33-result'); await ack(page)
      await until(page, s => s.phase === 'L30.rules'); await shot(page, 'dbg-l30-rules'); await ack(page)
      await until(page, s => s.phase === 'L30' && s.ms > 20000, 30000)
      await page.keyboard.down('KeyD'); await sleep(400); await page.keyboard.up('KeyD'); await page.keyboard.down('KeyW'); await sleep(600); await page.keyboard.up('KeyW')
      await shot(page, 'dbg-l30')
      await until(page, s => s.phase === 'L30.result', 120000); await shot(page, 'dbg-l30-result'); await ack(page)
      await until(page, s => s.aw === 'ending', 30000); await shot(page, 'dbg-ending-choice')
      assert(!(await page.locator('#toast').textContent()).includes('保存できません'), '保存エラーなし')
      const opts = await page.locator('#dialog .opts button').allInnerTexts(); assert.equal(opts.length, 2, String(opts))
      await choose(page, 1)
      const e = await until(page, s => s.done); assert.equal(e.outcome, 'M04')
      await shot(page, 'dbg-ending-M04')
      results.offlineNewRequests = reqs.slice(nReq); assert.deepEqual(errors, [])
      // M08: 恐怖100・信頼80・主人公が要求し賛成
      await page.locator('#dEnd').click(); await page.waitForSelector('#tNew')
      await page.check('#dTop'); await page.check('#dVote')
      await page.click('#tNew'); await until(page, s => s && s.aw === 'letter'); await choose(page, 1); await ack(page)
      await until(page, s => s.aw === 'rescue', 30000); await choose(page, 0)
      await until(page, s => s.phase === 'L36.result', 60000); await ack(page)
      await until(page, s => s.aw === 'share'); await choose(page, 0); await until(page, s => s.aw === 'ally'); await choose(page, 0)
      await until(page, s => s.phase === 'L33.rules'); await ack(page)
      await until(page, s => s.phase === 'L33.result', 120000); await ack(page)
      await until(page, s => s.aw === 'propose'); await shot(page, 'dbg-vote'); await choose(page, 0)
      await until(page, s => s.aw === 'yes'); await choose(page, 0)
      await until(page, s => s.phase === 'vote.result'); await shot(page, 'dbg-vote-result'); await ack(page)
      await until(page, s => s.aw === 'ending'); await choose(page, 0)
      const m8 = await until(page, s => s.done); assert.equal(m8.outcome, 'M08')
      const text = await page.locator('#dialog').innerText()
      assert(!text.includes('返還'), 'M08では記録返還を表示しない'); await shot(page, 'dbg-ending-M08')
      results.offlineNewRequests = reqs.slice(nReq)
      assert.deepEqual(results.offlineNewRequests, [], '切断後の外部要求なし')
      // R18 アンケート（任意・端末内のみ）→ タイトルへ
      await page.locator('#dSurvey').click(); await page.waitForSelector('#sv')
      await page.check('#sv input[name=reason][value=help]'); await page.check('#sv input[name=read][value=yes]'); await page.check('#sv input[name=reveal][value=no]')
      await page.fill('#sv textarea[name=comment]', 'e2e'); await shot(page, 'dbg-survey')
      await page.locator('#sSave').click(); await page.waitForSelector('#tNew')
      results.titleHistory = await page.locator('#pHist').innerText()
      assert(results.titleHistory.includes('救助を選んだ周 1/2') && results.titleHistory.includes('アンケート 1件'), results.titleHistory)
      assert.deepEqual(reqs.slice(nReq), [], 'アンケート保存で外部要求なし')
      // 実機計測の保存（短縮2秒。実測は60秒）
      await ctx.setOffline(false)
      await page.goto('http://localhost:4174/?benchSec=2'); await page.waitForSelector('#tNew')
      await page.fill('#dDev', 'e2e-headless'); await page.click('#dBAll')
      await page.waitForFunction(() => Array.isArray(window.__bench) && window.__bench.length === 2, null, { timeout: 30000 }); await page.waitForSelector('#tNew')
      results.benchRows = await page.locator('#title .bench tr').count(); assert.equal(results.benchRows, 2)
      await shot(page, 'dbg-bench')
      const dl = page.waitForEvent('download'); await page.click('#tExp'); const file = await (await dl).path()
      const bk = JSON.parse(fs.readFileSync(file, 'utf8'))
      assert.equal(bk.bench.length, 2); assert.equal(bk.survey.length, 1); assert.equal(bk.history.length, 2)
      fs.writeFileSync(path.join(ROOT, 'test-results/e2e-backup.json'), JSON.stringify(bk))
      results.dbNames = (await page.evaluate(() => indexedDB.databases())).map(d => d.name)
      assert.deepEqual(results.dbNames, ['last30-eclipse-test'], '試験版は製品版と別DB')
      await ctx.close()
    }
    // ── C: 製品ビルド・スマホ相当（タッチ）──
    {
      const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'ja-JP' })
      const page = await ctx.newPage()
      const errors = []; page.on('pageerror', e => errors.push(String(e)))
      await page.goto('http://localhost:4173/'); await page.waitForSelector('#tNew')
      await page.locator('#tLang').tap()
      await page.waitForFunction(() => document.getElementById('tNew')?.innerText.includes('Pilot 1'), null, { timeout: 5000 }) // 英語へ切替
      await page.reload(); await page.waitForFunction(() => document.getElementById('tNew')?.innerText.includes('Pilot 1'), null, { timeout: 5000 }) // 再起動後も英語
      await shot(page, 'mobile-title-en')
      await page.locator('#tNew').tap(); await until(page, s => s && s.aw === 'letter')
      await shot(page, 'mobile-intro')
      await page.locator('#dialog .opts button').nth(1).tap(); await page.locator('#dOk').tap(); await sleep(150)
      await page.locator('#dialog .opts button').first().tap()
      await until(page, s => s.phase === 'L36' && !s.aw)
      assert(await page.locator('#touch').isVisible(), 'タッチ操作を表示')
      const b = await page.locator('#stickBase').boundingBox()
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2
      await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy - 50, { steps: 4 })
      await sleep(1500); await shot(page, 'mobile-l36')
      await page.mouse.up()
      const s1 = await S(page); assert(s1.z > 1500, 'スティックで前進 z=' + s1.z)
      await until(page, s => s.aw === 'rescue', 20000); await shot(page, 'mobile-rescue')
      results.mobileErrors = errors; assert.deepEqual(errors, [])
      await ctx.close()
    }
    results.ok = true
  } catch (e) { results.ok = false; results.error = String(e && e.stack || e); console.error(e) }
  finally {
    await browser.close(); prod.kill(); dbg.kill()
    fs.writeFileSync(path.join(ROOT, 'tests/e2e/result.json'), JSON.stringify(results, null, 1))
    log(JSON.stringify(results)); process.exit(results.ok ? 0 : 1)
  }
})()
