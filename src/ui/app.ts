import { Game } from '../core/game'
import { ENDINGS, PILOT, PLAYER } from '../core/data'
import { Driver } from '../core/driver'
import { NONE } from '../core/dirs'
import { BenchRow, Store } from '../storage/store'
import { World } from '../view/world'
import { Input } from './input'
import { Lang, label, lineText, nameOf, stageTitle, tr } from './i18n'
import { FullGame } from '../full/game'
import { FullUI, ft } from './full'

const $ = (id: string) => document.getElementById(id) as HTMLElement
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export class App {
  lang: Lang = 'ja'
  g: Game | null = null
  world: World
  driver = new Driver()
  input: Input
  paused = false
  ff = false
  evSeen = 0
  subs: { html: string; until: number }[] = []
  lastSaveMs = 0
  dialogKey = ''
  sel: string | boolean | null = null
  last = performance.now()
  debug: any = {}
  fu!: FullUI
  touchUI = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0

  constructor(public store: Store) {
    this.world = new World($('world'))
    this.input = new Input($('stickZone'), $('stickKnob'), $('actBtn'))
    this.fu = new FullUI(this)
    this.input.onDir = d => { if (this.fu.f) return this.fu.onDir(d); if (this.g) this.g.push({ type: 'move', dir: d, ms: this.inputMs() }) }
    this.input.onPress = () => { if (this.fu.f) return this.fu.onPress(); if (this.g && !this.g.awaiting && !this.paused) this.g.push({ type: 'press', ms: this.inputMs() }) }
    this.input.onPause = () => { if (this.fu.f) { if ($('title').hidden) this.fu.togglePause(); return } if (this.g && $('title').hidden) this.togglePause() }
    this.input.onFF = () => (this.fu.f ? this.fu.toggleFF() : this.toggleFF())
    $('pauseBtn').onclick = () => (this.fu.f ? this.fu.togglePause() : this.togglePause())
    $('ffBtn').onclick = () => (this.fu.f ? this.fu.toggleFF() : this.toggleFF())
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return
      if (this.fu.f && !this.fu.f.done) { if (!this.fu.paused) this.fu.pause(true); void this.save() }
      else if (this.g && !this.g.done) { this.pause(true); void this.save() }
    })
    addEventListener('pagehide', () => { if (this.g || this.fu.f) void this.save() })
    $('fileIn').onchange = async e => {
      const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''
      if (!f) return
      const r = await this.store.importAll(await f.text())
      this.toast(r.ok ? this.t.imported : this.t.importFail)
      void this.showTitle()
    }
    requestAnimationFrame(t => this.frame(t))
  }
  get t() { return tr(this.lang) }
  inputMs() { return this.g ? this.g.ms + this.driver.sub() : 0 }

  async init() {
    this.lang = (await this.store.lang()) ?? (navigator.language?.startsWith('ja') ? 'ja' : 'en')
    document.documentElement.lang = this.lang
    await this.showTitle()
  }

  // ───────────── タイトル ─────────────
  async showTitle() {
    this.g = null; this.paused = false; this.fu.stop()
    $('hud').hidden = true; $('touch').hidden = true; $('topbar').hidden = true; $('dialog').hidden = true; $('cover').hidden = true
    this.world.setMode('dorm')
    const t = this.t, F = ft(this.lang), hist = await this.store.history(), has = await this.store.hasSave(), surveys = await this.store.surveys()
    const mHist = await this.store.history('main'), mHas = await this.store.hasSave('main')
    const mCounts: Record<string, number> = {}
    for (const h of mHist) mCounts[h.result] = (mCounts[h.result] ?? 0) + 1
    const resc = hist.filter(h => typeof h.rescue === 'boolean'), benches = __DEBUG__ ? await this.store.benches() : []
    const el = $('title'); el.hidden = false
    const counts: Record<string, number> = {}
    for (const h of hist) counts[h.result] = (counts[h.result] ?? 0) + 1
    el.innerHTML = `<h1>LAST 30 <b>/</b> ECLIPSE</h1><div class="sub">${esc(F.sub)}</div>
      <div class="menu">
        <button class="primary" id="mNew">${F.mainNew}</button>
        <button id="mCont" ${mHas ? '' : 'disabled'}>${F.mainCont}</button>
        <button id="mCodex">${F.codex}</button>
        <button id="tNew">${F.pilotNew}</button>
        <button id="tCont" ${has ? '' : 'disabled'}>${F.pilotCont}</button>
        <button id="tExp">${t.exportBk}</button>
        <button id="tImp">${t.importBk}</button>
        <button id="tLang">${t.lang}</button>
        <button id="tWipe">${t.wipe}</button>
        <button id="mWipe">${F.wipeMain}</button>
      </div>
      <div class="hist">${F.mainHist}：${mHist.length ? Object.entries(mCounts).map(([k, v]) => `${k}×${v}`).join('　') : t.noHistory}</div>
      <div class="hist" id="pHist">${t.history}：${hist.length ? Object.entries(counts).map(([k, v]) => `${k}×${v}`).join('　') : t.noHistory}${resc.length ? `<br>${t.rescueRate(resc.filter(h => h.rescue).length, resc.length)}` : ''}${surveys.length ? `　${t.surveyCount(surveys.length)}` : ''}</div>
      ${__DEBUG__ ? `<div class="dbg">DEBUG BUILD（製品ビルドには含まれない）
        <label>seed <input id="dSeed" type="number" value="${PILOT.seed}"></label>
        <label><input type="checkbox" id="dTop"> playerTop（全競技首位）</label>
        <label><input type="checkbox" id="dNoProp"> noProposal（中止提案無効）</label>
        <label><input type="checkbox" id="dVote"> forceVote 恐怖100・信頼80（M08）</label>
        <label>本編の競技順（例 L36,L06,L33,L21,L25,L30）<input id="dSched" placeholder="空欄で抽選"></label>
        <label><input type="checkbox" id="dAuto"> autoPlayer（本人もCPU式・本編）</label>
        <label>端末名 <input id="dDev" placeholder="例 iPhone 13 / iPad Air / PC Chrome"></label>
        <div><button id="dBAll">FPS計測 11人→30人（各60秒）</button> <button id="dB11">11人のみ</button> <button id="dB30">30人のみ</button></div><div id="dOut"></div>
        <table class="bench">${benches.slice(-8).map(b => `<tr><td>${esc(b.device || '-')}</td><td>${b.n}人</td><td>平均${b.avg.toFixed(1)}</td><td>下位1%${b.low1.toFixed(1)}</td><td>${b.w}×${b.h}@${b.dpr}</td></tr>`).join('')}</table></div>` : ''}`
    $('tNew').onclick = () => this.newGame()
    $('tCont').onclick = () => this.continueGame()
    $('tExp').onclick = () => this.exportBackup()
    $('tImp').onclick = () => $('fileIn').click()
    $('tLang').onclick = async () => { this.lang = this.lang === 'ja' ? 'en' : 'ja'; document.documentElement.lang = this.lang; await this.store.setLang(this.lang); void this.showTitle() }
    $('tWipe').onclick = () => this.confirmWipe()
    $('mNew').onclick = () => this.newMain()
    $('mCont').onclick = () => this.continueMain()
    $('mCodex').onclick = () => this.fu.openCodex()
    $('mWipe').onclick = () => this.confirmWipe(true)
    if (__DEBUG__) {
      const dev = $('dDev') as HTMLInputElement
      dev.value = localStorage.getItem('last30-bench-device') ?? ''
      const run = (ns: number[]) => {
        const device = dev.value.trim(); localStorage.setItem('last30-bench-device', device)
        const seconds = Number(new URLSearchParams(location.search).get('benchSec')) || 60
        el.hidden = true
        const next = (i: number, out: BenchRow[]) => {
          if (i >= ns.length) { (window as any).__bench = out; void this.showTitle().then(() => { $('dOut').textContent = '保存しました: ' + out.map(r => `${r.n}人 平均${r.avg.toFixed(1)}`).join(' / ') }); return }
          this.world.bench(ns[i], seconds, async r => {
            const row: BenchRow = { at: new Date().toISOString(), device, n: r.n, seconds, avg: r.avg, low1: r.low1, frames: r.frames, ua: navigator.userAgent, dpr: devicePixelRatio, w: innerWidth, h: innerHeight }
            await this.store.addBench(row); next(i + 1, [...out, row])
          })
        }
        next(0, [])
      }
      $('dBAll').onclick = () => run([11, 30]); $('dB11').onclick = () => run([11]); $('dB30').onclick = () => run([30])
    }
  }
  /** R18 試遊アンケート。端末内にだけ保存（外部送信なし）。 */
  openSurvey(g: Game, leave: () => unknown) {
    const t = this.t, rescue = g.sc.preds.rescue?.actual ?? null
    const radios = (name: string, o: Record<string, string>) => Object.entries(o).map(([k, v]) => `<label><input type="radio" name="${name}" value="${k}"> ${esc(v)}</label>`).join('')
    this.openDialog(`<h2>${t.surveyTitle}</h2><form id="sv" class="survey">
      ${rescue === null ? '' : `<fieldset><legend>${esc(t.sRescueQ(rescue))}</legend>${radios('reason', t.sReasons)}<input name="other" placeholder="${esc(t.sOther)}" maxlength="200"></fieldset>`}
      <fieldset><legend>${esc(t.sReadQ)}</legend>${radios('read', t.sRead)}</fieldset>
      <fieldset><legend>${esc(t.sRevealQ)}</legend>${radios('reveal', t.sReveal)}</fieldset>
      <label>${esc(t.sComment)}<textarea name="comment" rows="3" maxlength="1000"></textarea></label>
      <p class="note">${esc(t.surveyNote)}</p></form>
      <div class="opts"><button class="primary" id="sSave">${t.sSave}</button><button id="sSkip">${t.skip}</button></div>`)
    const f = $('sv') as HTMLFormElement
    const val = (n: string) => { const v = (f.elements.namedItem(n) as RadioNodeList | HTMLInputElement | null)?.value; return typeof v === 'string' ? v.trim() : '' }
    $('sSave').onclick = async () => {
      await this.store.addSurvey({ run: g.s.run, at: new Date().toISOString(), rescue, reason: val('reason'), reasonOther: val('other'), readPred: val('read'), noticedReveal: val('reveal'), comment: val('comment') })
      this.toast(t.sSaved); leave()
    }
    $('sSkip').onclick = () => leave()
  }
  confirmWipe(main = false) {
    const t = this.t
    this.openDialog(`<p>${esc(main ? ft(this.lang).wipeMainQ : t.wipeConfirm)}</p><div class="opts"><button id="wNo">${t.cancel}</button><button id="wYes" class="primary">${t.wipeBtn}</button></div>`)
    $('wNo').onclick = () => { $('dialog').hidden = true }
    $('wYes').onclick = async () => { await (main ? this.store.wipeMain() : this.store.wipe()); $('dialog').hidden = true; void this.showTitle() }
  }
  async exportBackup() {
    const text = await this.store.exportAll()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    a.download = `LAST30-ECLIPSE-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
    this.toast(this.t.exported)
  }
  async newGame() {
    const n = await this.store.runCount()
    let seed = PILOT.seed + (n % 1000), debug: any
    if (__DEBUG__) {
      seed = Number(($('dSeed') as HTMLInputElement).value) || seed
      debug = { playerTop: ($('dTop') as HTMLInputElement).checked, noProposal: ($('dNoProp') as HTMLInputElement).checked, forceVote: ($('dVote') as HTMLInputElement).checked ? { fear: 100, trust: 80 } : undefined }
    }
    this.start(Game.create(seed, 'r' + Date.now().toString(36), debug))
    await this.save()
  }
  async continueGame() {
    const r = await this.store.loadGame()
    if (!r.game) { this.toast(this.t.loadFail); return }
    if (r.source === 'previous') this.toast(this.t.loadedPrev)
    this.start(r.game as Game)
    if (!r.game.awaiting && !r.game.done) this.pause(true) // 復帰直後は停止して盤面を覆う
  }
  /** 本編の開始。乱数の種は端末の乱数から決めて状態に保存する（F40）。 */
  async newMain() {
    let seed = Math.floor(Math.random() * 2 ** 31), debug: any
    if (__DEBUG__ && $('dSeed')) {
      seed = Number(($('dSeed') as HTMLInputElement).value) || seed
      const sched = ($('dSched') as HTMLInputElement).value.split(/[\s,]+/).filter(Boolean)
      debug = { playerTop: ($('dTop') as HTMLInputElement).checked, noProposal: ($('dNoProp') as HTMLInputElement).checked, forceVote: ($('dVote') as HTMLInputElement).checked ? { fear: 100, trust: 80 } : undefined, autoPlayer: ($('dAuto') as HTMLInputElement).checked, schedule: sched.length === 6 ? sched : undefined }
    }
    const f = FullGame.create(seed, 'm' + Date.now().toString(36), { unlocks: await this.store.unlocks(), debug })
    this.g = null; $('dialog').hidden = true
    this.fu.start(f)
    await this.save()
  }
  async continueMain() {
    const r = await this.store.loadGame('main')
    if (!r.game || !(r.game instanceof FullGame)) { this.toast(this.t.loadFail); return }
    if (r.source === 'previous') this.toast(this.t.loadedPrev)
    this.g = null
    this.fu.start(r.game)
    if (!r.game.awaiting && !r.game.done) this.fu.pause(true)
  }
  start(g: Game) {
    this.g = g; this.evSeen = g.s.events.length; this.subs = []; this.ff = false; this.driver.speed = 1; this.paused = false
    this.lastSaveMs = g.ms
    $('title').hidden = true; $('topbar').hidden = false
    this.input.releaseAll()
    this.world.setMode('dorm')
  }
  private saving: Promise<void> = Promise.resolve()
  /** 保存は直列化（並行書込で前の版の退避と読み返し確認が競合しないように） */
  save(): Promise<void> {
    const g = this.fu.f ?? this.g
    if (!g) return this.saving
    this.saving = this.saving.then(() => this.store.saveGame(g)).catch(() => this.toast(this.t.saveError))
    return this.saving
  }

  // ───────────── 一時停止・早送り ─────────────
  pause(on: boolean) { this.paused = on; on ? this.driver.pause() : this.driver.resume(); this.input.releaseAll(); this.render() }
  togglePause() {
    if (!this.g || this.g.done) return
    this.pause(!this.paused)
    if (this.paused) void this.save()
  }
  canFF() {
    const g = this.g; if (!g || g.awaiting || g.done) return false
    const st = g.stage; if (!st) return false
    if (!g.actor(PLAYER).alive || g.sc.spectate) return true
    if (st.id === 'L36') { const a = st.actors[PLAYER]; return a.finished || a.frozen }
    if (st.id === 'L33') { const w = Game.l33Beat(Math.min(4, Math.floor(st.ms / 36000))); return st.ms < w.open - 2000 || st.presses[PLAYER][Math.floor(st.ms / 36000)] !== null }
    return false
  }
  toggleFF() { if (this.canFF()) this.ff = !this.ff }

  // ───────────── メインループ ─────────────
  frame(now: number) {
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now
    if (this.fu.f) {
      this.fu.frame(dt)
      this.world.render()
      requestAnimationFrame(t => this.frame(t))
      return
    }
    const g = this.g
    if (g && !this.paused) {
      if (this.ff && !this.canFF()) this.ff = false
      this.driver.speed = (this.ff ? 8 : 1) * (__DEBUG__ ? Number(new URLSearchParams(location.search).get('speed')) || 1 : 1)
      const n = this.driver.advance(dt * 1000)
      for (let i = 0; i < n && !g.awaiting && !g.done; i++) g.step()
      if (g.ms - this.lastSaveMs >= 5000 || g.ms < this.lastSaveMs) { this.lastSaveMs = g.ms; void this.save() } // 定期保存
    }
    if (g) {
      const p = g.s.phase
      const mode = p.startsWith('L36') && p !== 'L36.rules' ? 'L36' : p.startsWith('L33') && p !== 'L33.rules' ? 'L33' : p.startsWith('L30') && p !== 'L30.rules' ? 'L30' : 'dorm'
      this.world.setMode(mode, g)
      this.world.update(g, dt)
      this.collectEvents()
      this.render()
    }
    this.world.render()
    requestAnimationFrame(t => this.frame(t))
  }

  collectEvents() {
    const g = this.g!, t = this.t, now = performance.now()
    for (; this.evSeen < g.s.events.length; this.evSeen++) {
      const e = g.s.events[this.evSeen] as any
      const who = e.who ? label(this.lang, e.who, g.numOf(e.who)) : ''
      let html = ''
      if (e.type === 'say') { const tx = lineText(this.lang, e.who, e.when); if (tx) html = `<b>${esc(who)}</b>${esc(tx)}` }
      if (e.type === 'violation') html = `<b>${esc(who)}</b>${t.frozen}`
      if (e.type === 'fall') html = `<b>${esc(who)}</b>${t.fallLine}`
      if (e.type === 'finish' && e.who === PLAYER) html = `<b>${esc(who)}</b>${t.finished}`
      if (e.type === 'l30Out') html = `<b>${esc(who)}</b>${t.out}`
      if (e.type === 'extraStart') html = t.extra
      if (html) this.subs.push({ html, until: now + 4000 })
    }
    this.subs = this.subs.filter(s => s.until > now).slice(-3)
  }

  // ───────────── 画面（HUD・字幕・選択） ─────────────
  render() {
    const g = this.g; if (!g) return
    const t = this.t
    $('subs').innerHTML = this.subs.map(s => `<p>${s.html}</p>`).join('')
    const running = !g.awaiting && !g.done && ['L36', 'L33', 'L30'].includes(g.s.phase)
    $('touch').hidden = !running || this.paused || !g.actor(PLAYER).alive || !this.touchUI
    this.input.enabled = running && !this.paused
    const ffb = $('ffBtn'); ffb.hidden = !this.canFF(); ffb.textContent = this.ff ? t.ffOn : t.ff
    $('cover').hidden = !(this.paused || (g.awaiting && running === false && ['L36', 'L33', 'L30'].includes(g.s.phase)))
    $('coverText').textContent = this.paused ? t.paused : t.cover
    this.renderHud(g)
    if (this.paused) { this.renderPause(); return }
    if (g.awaiting || g.done) this.renderDialog(g)
    else if (!$('dialog').hidden) { $('dialog').hidden = true; this.dialogKey = '' }
  }

  renderHud(g: Game) {
    const t = this.t, st = g.stage, el = $('hud')
    if (!st || !['L36', 'L33', 'L30'].includes(g.s.phase)) { el.hidden = true; return }
    el.hidden = false
    const sec = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1)
    let h = `<span class="stage">${st.id} ${esc(stageTitle(this.lang, st.id))}</span>`
    if (st.id === 'L36') {
      const s = Game.l36Signal(st.ms), a = st.actors[PLAYER]
      h += `<span class="time">${t.remain} ${sec(st.end - st.ms)}</span>`
      h += `<span class="sig ${s.red ? 'stop' : 'go'}">${s.red ? '■ ' + t.stop : '● ' + t.go}</span><span class="bar"><i style="width:${(s.left / 5000) * 100}%"></i></span>`
      if (a) {
        h += `<span>${t.dist} ${(a.z / 1000).toFixed(1)} / 150m</span>`
        if (a.lockUntil > st.ms) h += `<span class="tag">${t.locked} ${sec(a.lockUntil - st.ms)}</span>`
        if (a.frozen) h += `<span class="tag bad">${t.frozen}</span>`
        if (a.finished) h += `<span class="tag">${t.finished} ${sec(a.finishMs)}s</span>`
      }
      const fin = Object.values(st.actors).filter((x: any) => x.finished).length, vio = Object.values(st.actors).filter((x: any) => x.frozen).length
      h += `<span class="tag">${t.finishers} ${fin}</span><span class="tag">${t.violations} ${vio}</span>`
    }
    if (st.id === 'L33') {
      const b = Math.min(4, Math.floor(st.ms / 36000)), w = Game.l33Beat(b)
      const u = Math.max(0, Math.min(1, (st.ms - w.open) / (w.close - w.open)))
      h += `<span class="time">${t.beat} ${b + 1}/5</span>`
      h += st.ms >= w.open ? `<span class="gauge"><b></b><i style="left:${u * 100}%"></i></span>` : `<span class="tag">${sec(w.open - st.ms)}</span>`
      h += `<span>${t.gaugeHint}</span>`
      const teams: string[][] = st.teams
      h += `<span class="teams">${teams.map((tm, k) => `<span>${t.team}${k + 1}: ${tm.map(id => { const p = st.presses[id][b]; const shown = p !== null && p <= st.ms; return `${String(g.numOf(id)).padStart(3, '0')}${shown ? '✓' : st.ms >= w.close ? '×' : '·'}` }).join(' ')}</span>`).join('')}</span>`
    }
    if (st.id === 'L30') {
      const ids = g.order(false).filter(id => st.actors[id]).sort((a, b) => g.numOf(a) - g.numOf(b))
      const sw = ['#b3123a', '#f1f1f3', '#a7abb3', '#4a4d57']
      const c = g.counts()
      if (st.extra) {
        const k = Math.max(0, Math.min(2, Math.floor((st.ms - 180000) / 10000))), sigAt = Game.extraSignal(k)
        h += `<span class="time">${t.extra}</span><span class="sig ${st.ms >= sigAt ? 'stop' : 'go'}">${t.signal} ${k + 1}/3 ${st.ms >= sigAt ? '■' : sec(sigAt - st.ms)}</span>`
      } else {
        h += `<span class="time">${t.remain} ${sec(st.end - st.ms)}</span><span class="tag">${t.nextCut} ${sec(45000 - (st.ms % 45000))}</span>`
      }
      h += `<span class="counts">${ids.map((id, k) => `<span style="${g.actor(id).alive ? '' : 'opacity:.4;text-decoration:line-through'}"><i class="sw" style="background:${sw[k % 4]}"></i>${String(g.numOf(id)).padStart(3, '0')}${id === PLAYER ? '★' : ''} ${c[id] ?? 0}</span>`).join('')}</span>`
    }
    el.innerHTML = h
  }

  renderPause() {
    const t = this.t
    if (this.dialogKey === 'pause') return
    this.dialogKey = 'pause'
    this.openDialog(`<h2>${t.paused}</h2><div class="opts"><button class="primary" id="pRes">${t.resume}</button><button id="pExp">${t.exportBk}</button><button id="pTitle">${t.toTitle}</button></div>`)
    $('pRes').onclick = () => { this.dialogKey = ''; $('dialog').hidden = true; this.pause(false) }
    $('pExp').onclick = async () => { await this.save(); await this.exportBackup() }
    $('pTitle').onclick = async () => { await this.save(); this.dialogKey = ''; void this.showTitle() }
  }

  openDialog(html: string) { const d = $('dialog'); d.innerHTML = html; d.hidden = false; (d.querySelector('button.primary, button') as HTMLElement | null)?.focus() }

  /** 選択肢は「選ぶ」→「決定」の2段階（タッチの誤操作防止）。進むだけの画面は1段階。 */
  renderDialog(g: Game) {
    const key = `${g.s.phase}|${g.awaiting}|${g.s.choices.length}|${this.lang}`
    if (key === this.dialogKey) return
    this.dialogKey = key; this.sel = null
    const t = this.t, k = g.awaiting, sc = g.sc
    const nm = (id: string) => esc(label(this.lang, id, g.numOf(id)))
    let body = '', opts: [string | boolean, string][] = [], title = ''
    const pred = (key: string) => g.publicPredictions().find(p => p.key === key)
    const watch = (key: string, text: (c: boolean) => string) => {
      const p = pred(key); if (!p) return ''
      if (p.sealed) return `<div class="watch"><b>${t.watch}</b>${t.sealed}</div>`
      return `<div class="watch"><b>${t.watch}</b>${esc(text(p.choice))}${p.actual !== undefined ? `　（${p.actual === p.choice ? t.predHit : t.predMiss}）` : ''}</div>`
    }
    if (g.done) {
      if (g.s.phase === 'end') {
        const id = sc.outcome!, e = ENDINGS[id], en = t.endings[id]
        title = `${t.ending} ${id}　${esc(en?.title ?? e.title)}`
        body = `<p>${esc(en?.description ?? e.description)}</p><p><b>${t.after}</b>　${esc(en?.after ?? e.after)}</p>${watch('rescue', t.predRescue)}${watch('share', t.predShare)}${watch('ally', t.predAlly)}<p>${t.theEnd}</p>`
      } else if (g.s.phase === 'spectate.end') {
        const e = g.s.events.find(x => x.type === 'spectateEnd') as any
        body = `<p>${esc(t.spectateEnd(e?.result === 'M08' ? t.voteEnd : t.winnerIs(nameOf(this.lang, e?.winner ?? '') && label(this.lang, e.winner, g.numOf(e.winner)))))}</p>`
      } else body = `<p>${t.youOut}</p>`
      const leave = () => (g.s.phase === 'retry' ? this.newGame() : this.showTitle())
      this.openDialog(`<h2>${title}</h2>${body}<div class="opts"><button class="primary" id="dEnd">${g.s.phase === 'retry' ? t.retry : t.backTitle}</button><button id="dSurvey">${t.surveyBtn}</button></div>`)
      $('dEnd').onclick = leave
      $('dSurvey').onclick = () => this.openSurvey(g, leave)
      void this.save()
      return
    }
    const p = g.s.phase
    if (k === 'letter') { title = 'LAST 30 / ECLIPSE'; body = `<p>${esc(t.intro)}</p><p>${esc(t.letterQ)}</p>`; opts = [[true, t.accept], [false, t.decline]] }
    if (k === 'ack') {
      opts = [['ok', t.ok]]
      if (p.endsWith('.rules')) {
        const id = p.slice(0, 3); title = `${id} ${esc(stageTitle(this.lang, id))}`; body = `<p>${esc(t.rules[id])}</p>`
        if (id === 'L33' && sc.teams) body += `<table>${sc.teams.map((tm, i) => `<tr class="${tm.includes(PLAYER) ? 'me' : ''}"><th>${t.team}${i + 1}</th><td>${tm.map(nm).join('　')}</td></tr>`).join('')}</table>`
        if (id === 'L30') body += `<p>${g.order().map(nm).join('　')}</p>`
      } else if (p === 'vote.result') {
        title = t.result
        const cr = g.s.events.find(e => e.type === 'callResult') as any, vr = g.s.events.find(e => e.type === 'voteResult') as any
        body = `<p>${cr ? esc(t.callResult(cr.count, cr.n, cr.passed)) : ''}${vr ? '\n' + esc(t.voteResult(vr.count, vr.n, vr.passed)) : ''}</p>`
      } else if (p.endsWith('.result')) {
        const r = sc.lastResult, id = p.slice(0, 3); title = `${id} ${t.result}`
        if (r?.rank) body = `<table><tr><th>${t.rank}</th><th></th><th></th></tr>${(r.rank as string[]).map((x, i) => `<tr class="${x === PLAYER ? 'me' : ''} ${i >= r.pass ? 'cut' : ''}"><td>${i + 1}</td><td>${nm(x)}</td><td>${i < r.pass ? t.pass : t.out}</td></tr>`).join('')}</table>`
        else if (r?.winner) body = `<p>${esc(t.winnerIs(label(this.lang, r.winner, g.numOf(r.winner))))}</p>`
      }
    }
    if (k === 'rescue') { title = 'L36'; body = `<p>${esc(t.rescueQ(label(this.lang, sc.fallen!, g.numOf(sc.fallen!))))}</p>${watch('rescue', t.predRescue)}`; opts = [[true, t.rescueYes], [false, t.rescueNo]] }
    if (k === 'post') { body = `<p>${esc(t.postQ)}</p>`; opts = [[true, t.postYes], [false, t.postNo]] }
    if (k === 'share') { body = `<p>${esc(t.shareQ(label(this.lang, sc.inviter!, g.numOf(sc.inviter!))))}</p>${watch('rescue', t.predRescue)}${watch('share', t.predShare)}`; opts = [[true, t.shareYes], [false, t.shareNo]] }
    if (k === 'ally') {
      const inv = sc.inviter!
      body = `<p><b>${nm(inv)}</b>　${esc(lineText(this.lang, inv, 'invite'))}</p><p>${esc(t.allyQ(label(this.lang, inv, g.numOf(inv))))}</p>${watch('share', t.predShare)}${watch('ally', t.predAlly)}`
      opts = [[true, t.allyYes], [false, t.allyNo]]
    }
    if (k === 'propose') { body = `<p>${esc(t.voteProposeQ)}</p><p>${g.order().map(nm).join('　')}</p>`; opts = [[true, t.propose], [false, t.noPropose]] }
    if (k === 'call') { body = `<p>${esc(t.voteCallQ(label(this.lang, sc.vote.proposer, g.numOf(sc.vote.proposer))))}</p>`; opts = [[true, t.callYes], [false, t.callNo]] }
    if (k === 'yes') { const cr = g.s.events.find(e => e.type === 'callResult') as any; body = `<p>${cr ? esc(t.callResult(cr.count, cr.n, cr.passed)) : ''}\n${esc(t.voteYesQ)}</p>`; opts = [[true, t.yes], [false, t.no2]] }
    if (k === 'out') { body = `<p>${esc(t.youOut)}</p>`; opts = [['spectate', t.spectate], ['retry', t.retry]] }
    if (k === 'ending') {
      title = t.endingQ
      body = (sc.options as string[]).map(id => `<p><b>${id}　${esc(t.endings[id]?.title ?? ENDINGS[id].title)}</b>　${esc(t.endings[id]?.description ?? ENDINGS[id].description)}</p>`).join('')
      opts = (sc.options as string[]).map(id => [id, `${id} ${t.endings[id]?.title ?? ENDINGS[id].title}`])
    }
    const two = k !== 'ack'
    this.openDialog(`${title ? `<h2>${title}</h2>` : ''}${body}<div class="opts">${opts.map(([v, l], i) => `<button data-i="${i}" class="${two ? '' : 'primary'}">${esc(l)}</button>`).join('')}</div>${two ? `<div class="confirm"><span>${t.select}</span><button id="dOk" class="primary" disabled>${t.confirm}</button></div>` : ''}`)
    const d = $('dialog')
    d.querySelectorAll<HTMLButtonElement>('.opts button').forEach(b => {
      b.onclick = () => {
        const v = opts[+b.dataset.i!][0]
        if (!two) return this.commit(k!, v)
        this.sel = v; d.querySelectorAll('.opts button').forEach(x => x.classList.toggle('sel', x === b)); ($('dOk') as HTMLButtonElement).disabled = false; $('dOk').focus()
      }
    })
    if (two) $('dOk').onclick = () => { if (this.sel !== null) this.commit(k!, this.sel) }
  }
  commit(k: string, v: string | boolean) {
    const g = this.g!
    if (k === 'out' && v === 'retry') { g.choose(k, v); void this.save().then(() => this.newGame()); return }
    g.choose(k, v)
    this.dialogKey = ''
    this.driver.resume()
    void this.save() // 重要操作の直後に保存
  }

  toast(s: string) { const el = $('toast'); el.textContent = s; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 2600) }
}
