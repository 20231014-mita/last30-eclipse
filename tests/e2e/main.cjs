// 本編（完成版）の動作試験（ブラウザ）。node tests/e2e/main.cjs  ※事前に npm run build と npm run build:debug
// コンテナ内の Chromium（ソフトウェア描画）。実機・人の試遊・FPSは測定しない（未測定）。
const { chromium } = require('playwright')
const fs = require('fs'), path = require('path'), assert = require('assert'), http = require('http')
const ROOT = path.resolve(__dirname, '../..'), SHOTS = path.join(ROOT, 'tests/e2e/shots')
fs.mkdirSync(SHOTS, { recursive: true })
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
function serve(dir, port) {
  const base = path.join(ROOT, dir)
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const f = path.join(base, u === '/' ? 'index.html' : u)
    if (!f.startsWith(base) || !fs.existsSync(f)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res)
  })
  return new Promise(r => srv.listen(port, () => r({ kill: () => srv.close() })))
}
const S = page => page.evaluate(() => {
  const f = window.__app.fu.f; if (!f) return null
  const st = f.stage
  return { phase: f.s.phase, aw: f.awaiting, ms: f.ms, done: f.done, outcome: f.sc.outcome, stage: st && st.id, running: f.running, active: f.playerActive(), spect: f.sc.spectate, slot: f.sc.slot, paused: window.__app.fu.paused }
})
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); log('shot', name) }
const dkey = page => page.evaluate(() => window.__app.fu.dialogKey + '|' + (window.__app.fu.f ? window.__app.fu.f.s.choices.length : ''))
async function dialogPick(page, pref) {
  const before = await dkey(page)
  const btns = page.locator('#dialog .opts button')
  const n = await btns.count(); if (!n) return false
  const texts = await btns.allInnerTexts()
  let i = 0
  if (pref) { const j = texts.findIndex(t => pref.some(p => t.includes(p))); if (j >= 0) i = j }
  if (process.env.E2E_TRACE) log('pick', before.slice(0, 30), texts[i])
  const two = (await page.locator('#dOk').count()) > 0 // 押す前に2段階かを判定（押した後は次の画面に替わり得る）
  await btns.nth(i).click()
  if (two) await page.locator('#dOk').click()
  for (let k = 0; k < 80; k++) { const d = await dkey(page); if (d !== before && !d.startsWith('|')) break; await sleep(25) } // 次の画面が描かれるまで待つ
  return texts[i]
}

async function playRun(page, tag, opts) {
  const seen = { stages: [], dialogs: new Set(), explore: 0, minis: new Set() }
  let lastStage = null, t0 = Date.now(), dir = 0, keyDown = null
  for (;;) {
    if (Date.now() - t0 > opts.limit) throw new Error(tag + ' timeout ' + JSON.stringify(await S(page)))
    const s = await S(page)
    if (!s) throw new Error('no game')
    if (s.done) { await shot(page, tag + '-end'); return { s, seen } }
    if (s.stage !== lastStage && s.running) { lastStage = s.stage; seen.stages.push(s.stage); await sleep(300); await shot(page, `${tag}-${s.slot}-${s.stage}`) }
    if (!(await page.locator('#dialog').isHidden())) {
      if (keyDown) { await page.keyboard.up(keyDown); keyDown = null }
      seen.dialogs.add(s.aw || s.phase)
      if (s.aw === 'act') {
        seen.explore++
        if (seen.explore === 1) await shot(page, tag + '-explore')
        // 下の階へ降りて資料を調べ、時間が少なくなったら休む
        const r = await dialogPick(page, seen.explore > 14 ? ['今夜はここまで', 'Call it'] : ['調べる', 'Examine', '下の階', 'Go down', '地図', 'map', '共同調査', 'Investigate', '今夜はここまで'])
        continue
      }
      if (s.aw === 'ending') { await shot(page, tag + '-ending'); await dialogPick(page, opts.endPref ?? []) ; continue }
      if (s.aw === 'out') { await dialogPick(page, ['観戦', 'Spectate']); continue }
      if (s.aw === 'propose') { await dialogPick(page, ['提案しない', 'Don']); continue }
      await dialogPick(page, opts.pref ?? [])
      continue
    }
    if (s.running) {
      if (await page.locator('#ffBtn').isVisible() && (await page.locator('#ffBtn').innerText()).match(/結果|Skip/)) { await page.locator('#ffBtn').click(); await sleep(50); continue }
      const ui = page.locator('#miniUi button:not([disabled])')
      if (s.stage) seen.minis.add(s.stage)
      if (await ui.count()) { await ui.nth(Math.floor(Math.random() * (await ui.count()))).click({ timeout: 2000 }).catch(() => {}); await sleep(60); continue }
      if (s.stage === 'L36') {
        const m = s.ms % 10000, want = m < 4600
        if (want && keyDown !== 'KeyW') { keyDown = 'KeyW'; await page.keyboard.down('KeyW') }
        if (!want && keyDown) { await page.keyboard.up(keyDown); keyDown = null }
        await sleep(25); continue
      }
      // 俯瞰・拍・針: 方向を時々変え、合図を押す
      const keys = ['KeyW', 'KeyD', 'KeyS', 'KeyA']
      if (Math.random() < 0.08) { if (keyDown) await page.keyboard.up(keyDown); keyDown = keys[dir++ % 4]; await page.keyboard.down(keyDown) }
      if (Math.random() < 0.15) await page.keyboard.press('Space')
      await sleep(40)
      continue
    }
    await sleep(40)
  }
}

;(async () => {
  const errors = []
  const sv = await serve('dist-debug', 4180), sp = await serve('dist', 4181)
  const browser = await chromium.launch()
  const result = {}
  try {
    // 1) 製品版: タイトルに本編の項目、作成画面、保存と再開
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push('product: ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('product console: ' + m.text()) })
      await page.goto('http://localhost:4181/')
      await page.waitForSelector('#mNew')
      assert.equal(await page.locator('.dbg').count(), 0, 'product has no debug panel')
      await shot(page, 'main-title')
      await page.click('#mNew'); await page.waitForSelector('#dialog .opts button')
      await shot(page, 'main-job')
      await dialogPick(page, ['医師', 'Doctor']) // 職業
      await dialogPick(page, ['苦手はない', 'No weakness'])
      for (let i = 0; i < 4; i++) await dialogPick(page, ['反射', '精密', '記憶', '判断', 'Reflex', 'Precision', 'Memory', 'Judgment'].slice(i))
      const prof = await page.evaluate(() => window.__app.fu.f.sc.profile)
      assert.equal(prof.boosts.length, 4)
      await dialogPick(page, ['預かる', 'Accept'])
      await shot(page, 'main-intro')
      await dialogPick(page) // 参加者一覧
      const st = await S(page)
      assert.ok(st.phase.endsWith('.rules'), 'rules after intro ' + st.phase)
      await shot(page, 'main-rules')
      await page.evaluate(() => window.__app.save())
      await page.reload(); await page.waitForSelector('#mCont:not([disabled])')
      await page.click('#mCont'); await sleep(300)
      const st2 = await S(page)
      assert.equal(st2.phase, st.phase, 'continue restores phase')
      result.product = { profile: prof, phase: st2.phase }
      await ctx.close()
    }
    // 2) 試験版: 指定の競技順で1周（本人首位で通過、探索、決勝 L31）
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      const page = await ctx.newPage()
      page.on('pageerror', e => errors.push('debug1: ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('debug1 console: ' + m.text()) })
      await page.goto('http://localhost:4180/?speed=24')
      await page.waitForSelector('#dSched')
      await page.fill('#dSeed', '4242'); await page.fill('#dSched', 'L36,L32,L33,L21,L28,L31'); await page.check('#dTop'); await page.check('#dNoProp')
      await page.click('#mNew')
      const r = await playRun(page, 'mainA', { limit: 420000, pref: ['手を貸す', '見せる', '組む', '投函する'], endPref: ['M0', 'M1'] })
      log('run A', r.s, r.seen.stages, [...r.seen.dialogs])
      assert.deepEqual(r.seen.stages, ['L36', 'L32', 'L33', 'L21', 'L28', 'L31'])
      assert.ok(r.s.outcome && /^M\d\d$/.test(r.s.outcome), 'ending reached ' + r.s.outcome)
      result.runA = { outcome: r.s.outcome, stages: r.seen.stages, explore: r.seen.explore }
      await page.click('#dEnd'); await page.waitForSelector('#mCodex')
      await page.click('#mCodex'); await sleep(200); await shot(page, 'main-codex')
      const cx = await page.evaluate(() => window.__app.store.codex())
      assert.ok(cx.endings.includes(r.s.outcome)); assert.ok(cx.comps.length >= 6)
      result.codex = { endings: cx.endings, comps: cx.comps.length, ach: cx.ach.length, met: cx.met.length }
      await page.click('#cxClose')
      // 3) 2周目: 別の競技群と L30、脱落したら観戦（結果まで進める）
      await page.fill('#dSeed', '777'); await page.fill('#dSched', 'L36,L06,L18,L25,L27,L30'); await page.uncheck('#dTop')
      await page.click('#mNew')
      const r2 = await playRun(page, 'mainB', { limit: 420000, pref: ['先を急ぐ', '見せない', '断る', '今は投函しない'] })
      log('run B', r2.s, r2.seen.stages)
      result.runB = { phase: r2.s.phase, outcome: r2.s.outcome, stages: r2.seen.stages, spectated: r2.s.spect }
      const hist = await page.evaluate(() => window.__app.store.history('main'))
      assert.ok(hist.length >= 2, 'main history')
      await ctx.close()
    }
  } finally { await browser.close(); sv.kill(); sp.kill() }
  log(JSON.stringify({ ok: errors.length === 0, errors, result }, null, 1))
  if (errors.length) process.exit(1)
})().catch(e => { console.error(e); process.exit(1) })
