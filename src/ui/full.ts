// 本編（完成版）の画面。core（src/full/game.ts）の状態を読むだけで、入力は push / pick / choose で渡す。
// 文言の多くは実装側の仮文（docs/implementation.md F40〜）。結果には影響しない。
import { ENDINGS, PARTICIPANTS, PLAYER } from '../core/data'
import { FullGame } from '../full/game'
import { MINIS, View } from '../full/minis'
import { ACHIEVEMENTS, ALLOC, ENDING_EN, FLOOR_NAME, FLOORS, Floor, GENERIC_LINES, HOWTO, JOBS, STAT_NAMES, Tx, compTitle } from '../full/meta'
import { OWNER } from '../view/world'
import type { App } from './app'
import { Lang, label, lineText, tr } from './i18n'

const $ = (id: string) => document.getElementById(id) as HTMLElement
const esc = (s: string) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')

export const EVIDENCE: Record<string, Tx> = {
  E01: { ja: '空のロッカー', en: 'The empty locker' }, E02: { ja: '優勝者名簿', en: 'Winners’ roster' }, E03: { ja: '創設写真', en: 'Founding photograph' },
  E04: { ja: '二重通信', en: 'Double transmission' }, E05: { ja: '予測記録', en: 'Prediction record' }, E06: { ja: '移送票', en: 'Transfer slip' },
  E07: { ja: '経歴照合', en: 'Background check' }, E08: { ja: '第零回記録', en: 'Record of Round Zero' }, E09: { ja: '同意書', en: 'Consent form' },
}

/** 本編の画面文言（日英） */
export const FT = {
  ja: {
    mainNew: '本編：はじめから', mainCont: '本編：続きから', codex: '図鑑・結末・実績', pilotNew: '試作1：はじめから', pilotCont: '試作1：続きから',
    mainHist: '本編の記録', wipeMain: '本編データを消去', wipeMainQ: '本編の保存・履歴・図鑑・解放済みの結末を消去します。元に戻せません。',
    sub: '30人・31競技・25結末　（本編は試作終了後の拡張。数値の一部は仮）',
    jobQ: '受付で職業を記入する。職業に対応する能力が +10 になる。', weakQ: '苦手な能力を1つ選ぶ（−10）。選ばなくてもよい。', boostQ: (n: number) => `自由に伸ばす能力を選ぶ（+5、あと${n}回）。`, boostDone: '配分を終える', noWeak: '苦手はない',
    intro: (num: string) => `目が覚めると、白い宿舎の3階にいた。腕の時計に「${num}」と表示されている。\n集められたのは30人。3日間で5つの競技と決勝。最後の1人だけが100億円を手にする。\n競技は当日まで発表されない。毎晩の自由時間には、建物を調べることができる。\n\n操作　移動：WASD／矢印　左下スティック　｜　決定・合図：Space／Enter　右下ボタン　｜　一時停止：Esc／P\n音は使いません。合図は色と形と文字で表示します。`,
    letterQ: '名前を伏せた元参加者から、島の外へ届ける手紙を預かってほしいと頼まれた。第1戦の後に投函口が開く。',
    you: 'あなた', day: (d: number) => `${d}日目`, round: (k: number) => (k >= 5 ? '決勝' : `第${k + 1}戦`), roster: '参加者',
    pass: '通過', out: '脱落', passN: (p: number, n: number) => `通過 ${p}人／${n}人`, winner: (w: string) => `勝者：${w}`,
    teamOf: (k: number) => `班${k + 1}`, controls: '操作', time: '残り時間', floor: '現在地', evidence: '資料', none: 'なし', companion: '同行者', promises: '約束',
    exploreTitle: (d: number) => `${d}日目の夜　自由時間`, cost: (s: number) => (s ? `${s >= 60 ? s / 60 + '分' : s + '秒'}` : ''),
    up: (f: string) => `上の階へ：${f}`, down: (f: string) => `下の階へ：${f}`, look: (e: string) => `調べる：${e}`, joint: (n: string) => `共同調査に誘う：${n}`, promise: (n: string) => `明日の約束をする：${n}`,
    secret: (n: string) => `秘密を打ち明ける：${n}`, betray: (n: string) => `密告する：${n}`, sign: (n: string) => `連名で署名する：${n}`,
    acts: {
      query: '経歴照合の結果を職員に問いただす', rumor: '食堂の噂を聞く', verify: '噂を目撃者に確かめる', mediate: '広場の言い争いを仲裁する', staffexit: '職員用扉から外へ出る',
      lost: '倉庫の落とし物を届ける', consult: '当直職員の相談を聞く', map: '設備室で非常通路の地図を探す', minutes: '名簿と写真を照らして議事録を読む', zero: '第零回の記録と写真を照合する',
      replay: '予測記録を再生する', persona: '人格記録を照合する', 'exit:alone': '非常通路から一人で出る', 'exit:partner': '同行者と非常通路から出る', room031: '031の部屋に入る',
      passage: '非常通路を通る（B1⇄B4）', stop031: '031の装置を止める', ledger: '移送の台帳を開く', return: '031を連れて地上へ戻る', mask: '主催者室の扉を叩く', end: '今夜はここまでにする',
    } as Record<string, string>,
    morningQ: '朝。昨夜の約束の相手が待っている。', keep: (n: string) => `約束を果たす：${n}`, brk: (n: string) => `約束を破る：${n}`, go: '競技へ向かう',
    extraQ: (n: string) => `${n} が、予測記録に自分の名前があるか見せてほしいと言っている。見せるか。`, extraYes: '見せる', extraNo: '見せない',
    reasonQ: '予測と違う選択をした理由を記録する。', reasons: ['相手を信じたかった', '記録に決められたくなかった', 'その場の気持ちで決めた'],
    callQ: '23時31分。腕時計が鳴り、031からの通信が入った。',
    call: { talk: '031の話を聞く', reply: '名簿と通信記録を示して返信する', anon: '匿名で記録を外へ送る', present03: '創設写真を示す', accuse: '主催者の不正を告発する', final: '通信を切って決勝へ向かう' } as Record<string, string>,
    endingQ: '結末を選ぶ', cont: 'まだ続ける', ending: '結末', after: 'その後', achv: 'この周の実績', theEnd: '— 終 —', backTitle: 'タイトルへ', retry: 'もう一度',
    spectateEnd: (s: string) => `観戦終了。${s}`, voteEnd: '中止投票が可決され、大会は終わった。', youOut: 'あなたは脱落した。観戦を続けるか、最初からやり直せる。', spectate: '観戦する',
    rulesHint: '準備ができたら「進む」。', skip: '結果まで進める', lockDest: '移動先を選ぶ', voteTile: '残す区画に投票', judging: '判定中', dest: '移動先', voted: '投票済み', ringNo: (k: number) => `区画${k + 1}`,
    extraRound: '追加戦：3つの合図に Space', cut: '次の判定', counts: '区画数',
    codexTitle: '図鑑・結末・実績', met: '出会った参加者', comps: '経験した競技', endings: '到達した結末', achs: '実績', locked: '？？？', close: '閉じる', unlocked: '解放済みの結末（周回の条件）',
    found: (e: string) => `資料を見つけた：${e}`, achGot: (a: string) => `実績：${a}`, outMsg: (n: string) => `${n} 脱落`, joinedT: '班分け', refused: '断られた。',
    fallHole: '穴に落ちた。旗の位置へ戻る。', caught: '捕まった。', proposal: (n: string) => `${n} が中止投票を提案した。`, kept: (n: string) => `${n} との約束を果たした。`, broke: (n: string) => `${n} との約束を破った。`,
    signedM: (n: string) => `${n} と連名で署名した。`, jointM: (n: string) => `${n} と共同調査を行った。`, secretM: (n: string) => `${n} に秘密を打ち明けた。`, promiseM: (n: string) => `${n} と明日の約束をした。`,
  },
  en: {
    mainNew: 'Main game: new', mainCont: 'Main game: continue', codex: 'Codex · Endings · Achievements', pilotNew: 'Pilot 1: new', pilotCont: 'Pilot 1: continue',
    mainHist: 'Main game record', wipeMain: 'Erase main-game data', wipeMainQ: 'This erases main-game saves, history, codex and unlocked endings. This cannot be undone.',
    sub: '30 players · 31 games · 25 endings  (main game is the post-pilot expansion; some values are provisional)',
    jobQ: 'Write your occupation at the desk. The matching ability gets +10.', weakQ: 'Choose one weakness (−10), or none.', boostQ: (n: number) => `Choose an ability to raise (+5, ${n} left).`, boostDone: 'Finish', noWeak: 'No weakness',
    intro: (num: string) => `You wake on the 3rd floor of a white dormitory. Your watch reads “${num}”.\nThirty people have been gathered. Three days, five games and a final. Only the last one standing takes the ten billion yen.\nGames are announced on the day. Each night you are free to search the building.\n\nControls  Move: WASD / arrows, lower-left stick  |  Act / signal: Space / Enter, lower-right button  |  Pause: Esc / P\nNo sound is used. Signals are shown by color, shape and text.`,
    letterQ: 'A former participant who will not give a name asks you to carry a letter off the island. The mail slot opens after the first game.',
    you: 'You', day: (d: number) => `Day ${d}`, round: (k: number) => (k >= 5 ? 'Final' : `Game ${k + 1}`), roster: 'Players',
    pass: 'Pass', out: 'Out', passN: (p: number, n: number) => `${p} of ${n} pass`, winner: (w: string) => `Winner: ${w}`,
    teamOf: (k: number) => `Team ${k + 1}`, controls: 'Controls', time: 'Time left', floor: 'Location', evidence: 'Evidence', none: 'none', companion: 'Companion', promises: 'Promises',
    exploreTitle: (d: number) => `Night of day ${d} — free time`, cost: (s: number) => (s ? `${s >= 60 ? s / 60 + ' min' : s + ' s'}` : ''),
    up: (f: string) => `Go up: ${f}`, down: (f: string) => `Go down: ${f}`, look: (e: string) => `Examine: ${e}`, joint: (n: string) => `Investigate with ${n}`, promise: (n: string) => `Promise ${n} for tomorrow`,
    secret: (n: string) => `Share a secret with ${n}`, betray: (n: string) => `Denounce ${n}`, sign: (n: string) => `Co-sign with ${n}`,
    acts: {
      query: 'Press the staff about the background check', rumor: 'Listen to the dining-hall rumors', verify: 'Check the rumor with the witness', mediate: 'Mediate the argument in the plaza', staffexit: 'Leave through the staff door',
      lost: 'Return the lost item in storage', consult: 'Hear out the night staffer', map: 'Search the utility room for the passage map', minutes: 'Read the minutes against the roster and photo', zero: 'Match the Round Zero record to the photo',
      replay: 'Replay the prediction record', persona: 'Match the persona records', 'exit:alone': 'Take the emergency passage alone', 'exit:partner': 'Take the passage with your companion', room031: 'Enter room 031',
      passage: 'Take the emergency passage (B1⇄B4)', stop031: 'Shut down 031’s device', ledger: 'Open the transfer ledger', return: 'Bring 031 back above ground', mask: 'Knock on the organizer’s door', end: 'Call it a night',
    } as Record<string, string>,
    morningQ: 'Morning. The person you made a promise to is waiting.', keep: (n: string) => `Keep the promise: ${n}`, brk: (n: string) => `Break the promise: ${n}`, go: 'Head to the game',
    extraQ: (n: string) => `${n} asks whether their name appears in the prediction record. Show them?`, extraYes: 'Show', extraNo: 'Don’t show',
    reasonQ: 'Record why you chose against the prediction.', reasons: ['I wanted to trust them', 'I refused to be decided by a record', 'I decided in the moment'],
    callQ: '23:31. Your watch chimes — a transmission from 031.',
    call: { talk: 'Listen to 031', reply: 'Reply with the roster and the transmission log', anon: 'Send the records out anonymously', present03: 'Show the founding photograph', accuse: 'Accuse the organizers', final: 'Cut the line and head to the final' } as Record<string, string>,
    endingQ: 'Choose an ending', cont: 'Keep going', ending: 'Ending', after: 'Afterward', achv: 'Achievements this run', theEnd: '— END —', backTitle: 'Back to title', retry: 'Try again',
    spectateEnd: (s: string) => `Spectating ended. ${s}`, voteEnd: 'The stop vote passed and the tournament ended.', youOut: 'You have been eliminated. Keep watching, or start over.', spectate: 'Spectate',
    rulesHint: 'Press Continue when ready.', skip: 'Skip to result', lockDest: 'Choose a destination', voteTile: 'Vote for a tile to keep', judging: 'Judging', dest: 'Destination', voted: 'Voted', ringNo: (k: number) => `Tile ${k + 1}`,
    extraRound: 'Extra round: press Space at each of 3 signals', cut: 'Next cut', counts: 'Tiles',
    codexTitle: 'Codex · Endings · Achievements', met: 'Players met', comps: 'Games played', endings: 'Endings reached', achs: 'Achievements', locked: '???', close: 'Close', unlocked: 'Unlocked endings (carry over between runs)',
    found: (e: string) => `Evidence found: ${e}`, achGot: (a: string) => `Achievement: ${a}`, outMsg: (n: string) => `${n} is out`, joinedT: 'Teams', refused: 'Refused.',
    fallHole: 'You fell in a hole. Back to the flag.', caught: 'Caught.', proposal: (n: string) => `${n} proposed a stop vote.`, kept: (n: string) => `You kept your promise to ${n}.`, broke: (n: string) => `You broke your promise to ${n}.`,
    signedM: (n: string) => `You co-signed with ${n}.`, jointM: (n: string) => `You investigated with ${n}.`, secretM: (n: string) => `You shared a secret with ${n}.`, promiseM: (n: string) => `You promised to meet ${n} tomorrow.`,
  },
}
export const ft = (lang: Lang) => FT[lang] as typeof FT['ja']
const tl = (lang: Lang, t: Tx | string | undefined) => (t === undefined ? '' : typeof t === 'string' ? t : t[lang])
export const endingText = (lang: Lang, id: string) => (lang === 'en' && ENDING_EN[id] ? ENDING_EN[id] : ENDINGS[id])

/** 本編の進行・描画・入力を受け持つ。App は本編中この部品へ委ねる。 */
export class FullUI {
  f: FullGame | null = null
  paused = false; ff = false; evSeen = 0; lastSaveMs = 0; dialogKey = ''; sel: string | boolean | null = null; miniKey = ''
  subs: { html: string; until: number }[] = []
  log: string[] = []
  cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D
  constructor(public app: App) {
    let el = document.getElementById('mini')
    if (!el) { el = document.createElement('div'); el.id = 'mini'; el.hidden = true; el.innerHTML = '<canvas id="miniCv"></canvas><div id="miniInfo"></div><div id="miniUi"></div>'; document.body.insertBefore(el, $('dialog')) }
    this.cv = $('miniCv') as HTMLCanvasElement; this.ctx = this.cv.getContext('2d')!
    $('miniUi').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button[data-v]') as HTMLButtonElement | null
      if (!b || !this.f || this.paused || b.disabled) return
      this.f.pick(b.dataset.v!)
    })
  }
  get lang() { return this.app.lang }
  get t() { return ft(this.lang) }
  inputMs() { return this.f ? this.f.ms + this.app.driver.sub() : 0 }
  nm(id: string) { return esc(label(this.lang, id, this.f!.numOf(id))) }
  plain(id: string) { return label(this.lang, id, this.f!.numOf(id)) }

  start(f: FullGame) {
    this.f = f; this.evSeen = f.s.events.length; this.subs = []; this.log = []; this.ff = false; this.paused = false; this.dialogKey = ''; this.miniKey = ''
    this.lastSaveMs = f.ms; this.app.driver.speed = 1; this.app.driver.resume()
    $('title').hidden = true; $('topbar').hidden = false
    this.app.input.releaseAll()
    this.app.world.setMode('dorm')
  }
  stop() { this.f = null; $('mini').hidden = true; this.miniKey = '' }

  // ── 入力 ──
  onDir(d: number) { const f = this.f; if (f && !f.awaiting && !this.paused) f.push({ type: 'move', dir: d, ms: this.inputMs() }) }
  onPress() { const f = this.f; if (f && !f.awaiting && !this.paused) f.push({ type: 'press', ms: this.inputMs() }) }
  pause(on: boolean) { this.paused = on; on ? this.app.driver.pause() : this.app.driver.resume(); this.app.input.releaseAll(); this.dialogKey = '' }
  togglePause() { const f = this.f; if (!f || f.done) return; this.pause(!this.paused); if (this.paused) void this.app.save() }
  canFF() { const f = this.f; return !!f && !f.awaiting && !f.done && f.idle() }
  canSkip() { const f = this.f; return !!f && !f.awaiting && !f.done && f.running && (!f.playerActive() || f.sc.spectate) }
  toggleFF() {
    if (this.canSkip()) { this.f!.runUntilAwait(); void this.app.save(); return }
    if (this.canFF()) this.ff = !this.ff
  }

  // ── 毎フレーム ──
  frame(dt: number) {
    const f = this.f!, app = this.app
    if (!this.paused) {
      if (this.ff && !this.canFF()) this.ff = false
      app.driver.speed = (this.ff ? 8 : 1) * (__DEBUG__ ? Number(new URLSearchParams(location.search).get('speed')) || 1 : 1)
      const n = app.driver.advance(dt * 1000)
      for (let i = 0; i < n && !f.awaiting && !f.done; i++) if (!f.step()) break
      if (f.ms - this.lastSaveMs >= 5000 || f.ms < this.lastSaveMs) { this.lastSaveMs = f.ms; void app.save() }
    }
    const p = f.s.phase, st = f.stage, live = st && p === st.id
    const mode = live && p === 'L36' ? 'L36' : live && p === 'L30' ? 'L30' : live && p === 'L31' ? 'L31' : live ? 'hall' : 'dorm'
    app.world.setMode(mode, f)
    app.world.update(f, dt)
    this.collect()
    this.render()
  }

  collect() {
    const f = this.f!, t = this.t, now = performance.now(), L = this.lang
    for (; this.evSeen < f.s.events.length; this.evSeen++) {
      const e = f.s.events[this.evSeen] as any
      const who = e.who && f.s.actors.some(a => a.id === e.who) ? this.nm(e.who) : ''
      let html = '', keep = false
      if (e.type === 'say') { const tx = lineText(L, e.who, e.when) || tl(L, GENERIC_LINES[e.when]); if (tx) { html = `<b>${who}</b>${esc(tx)}`; keep = true } }
      if (e.type === 'note') { html = esc(e[L]); keep = true }
      if (e.type === 'evidence') { html = esc(t.found(EVIDENCE[e.id]?.[L] ?? e.id)); keep = true }
      if (e.type === 'achievement') { const a = ACHIEVEMENTS.find(x => x.id === e.id); html = esc(t.achGot(a ? a.name[L] : e.id)); keep = true }
      if (e.type === 'violation') html = `<b>${who}</b>${esc(tr(L).frozen)}`
      if (e.type === 'fall') html = `<b>${who}</b>${esc(tr(L).fallLine)}`
      if (e.type === 'finish' && e.who === PLAYER) html = `<b>${who}</b>${esc(tr(L).finished)}`
      if (e.type === 'finalOut' || (e.type === 'out' && e.who === PLAYER)) html = esc(t.outMsg(this.plain(e.who)))
      if (e.type === 'extraStart') html = esc(t.extraRound)
      if (e.type === 'fallHole') html = esc(t.fallHole)
      if (e.type === 'proposal') { html = esc(t.proposal(this.plain(e.who))); keep = true }
      if (e.type === 'promiseKept') { html = esc(t.kept(this.plain(e.who))); keep = true }
      if (e.type === 'promiseBroken') { html = esc(t.broke(this.plain(e.who))); keep = true }
      if (e.type === 'signed') { html = esc(t.signedM(this.plain(e.who))); keep = true }
      if (e.type === 'jointInvestigation') { html = esc(t.jointM(this.plain(e.who))); keep = true }
      if (e.type === 'secretShared') { html = esc(t.secretM(this.plain(e.who))); keep = true }
      if (e.type === 'promise') { html = esc(t.promiseM(this.plain(e.who))); keep = true }
      if (!html) continue
      if (keep) this.log.push(html)
      if (!f.awaiting) this.subs.push({ html, until: now + 4000 })
    }
    this.log = this.log.slice(-40)
    this.subs = this.subs.filter(s => s.until > now).slice(-3)
  }

  // ── 描画 ──
  render() {
    const f = this.f!, app = this.app
    $('subs').innerHTML = this.subs.map(s => `<p>${s.html}</p>`).join('')
    const view = this.miniView()
    const running = !f.awaiting && !f.done && f.running
    const playing = running && f.playerActive() && !f.sc.spectate && (f.stage.ids as string[]).includes(PLAYER)
    const needsPad = playing && (!view || view.t === 'needle' || view.t === 'beat' || view.t === 'arena') && !(f.stage.id === 'L31' && !f.stage.extra)
    $('touch').hidden = !needsPad || this.paused || !app.touchUI
    app.input.enabled = running && !this.paused
    const ffb = $('ffBtn'), sk = this.canSkip()
    ffb.hidden = !(sk || this.canFF()); ffb.textContent = sk ? this.t.skip : this.ff ? tr(this.lang).ffOn : tr(this.lang).ff
    $('cover').hidden = !this.paused; $('coverText').textContent = tr(this.lang).paused
    this.renderHud(f)
    this.renderMini(f, view, running)
    if (this.paused) { this.renderPause(); return }
    if (f.awaiting || f.done) this.renderDialog(f)
    else if (!$('dialog').hidden) { $('dialog').hidden = true; this.dialogKey = '' }
  }
  miniView(): View | null {
    const f = this.f!, st = f.stage
    if (!st || f.s.phase !== st.id || !MINIS[st.id]) return null
    return MINIS[st.id].view(f.ctx(), st.d, st.ms)
  }

  renderHud(f: FullGame) {
    const t = this.t, T = tr(this.lang), st = f.stage, el = $('hud'), L = this.lang
    if (!st || f.s.phase !== st.id) { el.hidden = true; return }
    el.hidden = false
    const sec = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1)
    let h = `<span class="stage">${esc(t.round(f.sc.slot))}　${st.id} ${esc(compTitle(st.id, L))}</span>`
    if (st.id === 'L36') {
      const s = FullGame.l36Signal(st.ms), a = st.actors[PLAYER]
      h += `<span class="time">${T.remain} ${sec(st.end - st.ms)}</span><span class="sig ${s.red ? 'stop' : 'go'}">${s.red ? '■ ' + T.stop : '● ' + T.go}</span><span class="bar"><i style="width:${(s.left / 5000) * 100}%"></i></span>`
      if (a && f.actor(PLAYER).alive) {
        h += `<span>${T.dist} ${(a.z / 1000).toFixed(1)} / 150m</span>`
        if (a.lockUntil > st.ms) h += `<span class="tag">${T.locked} ${sec(a.lockUntil - st.ms)}</span>`
        if (a.frozen) h += `<span class="tag bad">${T.frozen}</span>`
        if (a.finished) h += `<span class="tag">${T.finished} ${sec(a.finishMs)}s</span>`
      }
      const v = Object.values(st.actors) as any[]
      h += `<span class="tag">${T.finishers} ${v.filter(x => x.finished).length}</span><span class="tag">${T.violations} ${v.filter(x => x.frozen).length}</span>`
    } else if (st.id === 'L30' || st.id === 'L31') {
      const ids = f.order(false).filter(id => st.actors[id]).sort((a, b) => f.numOf(a) - f.numOf(b))
      if (st.extra) {
        const k = Math.max(0, Math.min(2, Math.floor((st.ms - 180000) / 10000))), at = FullGame.extraSignal(k)
        h += `<span class="time">${esc(t.extraRound)}</span><span class="sig ${st.ms >= at ? 'stop' : 'go'}">${k + 1}/3 ${st.ms >= at ? '■' : sec(at - st.ms)}</span>`
      } else h += `<span class="time">${T.remain} ${sec(st.end - st.ms)}</span><span class="tag">${esc(t.cut)} ${sec(st.interval - (st.ms % st.interval))}</span>`
      if (st.id === 'L30') {
        const c = f.counts()
        h += `<span class="counts">${ids.map((id, k) => `<span style="${f.actor(id).alive ? '' : 'opacity:.4;text-decoration:line-through'}"><i class="sw" style="background:${hex(OWNER[k % OWNER.length])}"></i>${String(f.numOf(id)).padStart(3, '0')}${id === PLAYER ? '★' : ''} ${c[id] ?? 0}</span>`).join('')}</span>`
      } else {
        h += `<span class="counts">${ids.map(id => `<span style="${f.actor(id).alive ? '' : 'opacity:.4;text-decoration:line-through'}">${String(f.numOf(id)).padStart(3, '0')}${id === PLAYER ? '★' : ''} ${esc(t.ringNo(st.at[id]))}</span>`).join('')}</span>`
      }
    } else {
      h += `<span class="time">${T.remain} ${sec(st.end - st.ms)}</span>`
      if (st.teams?.length && st.ids.includes(PLAYER)) { const tm = (st.teams as string[][]).find(x => x.includes(PLAYER)); if (tm) h += `<span class="tag">${tm.map(id => String(f.numOf(id)).padStart(3, '0')).join('・')}</span>` }
    }
    el.innerHTML = h
  }

  /** 競技の2D表示（針・拍・選択・俯瞰）。L31は区画ボタン。 */
  renderMini(f: FullGame, v: View | null, running: boolean) {
    const box = $('mini'), ui = $('miniUi'), info = $('miniInfo'), L = this.lang, st = f.stage
    const l31 = running && st?.id === 'L31' && !st.extra && f.playerActive() && !f.sc.spectate
    if (!running || (!v && !l31) || (f.sc.spectate && !v)) { if (!box.hidden) { box.hidden = true; this.miniKey = ''; ui.innerHTML = ''; info.innerHTML = '' } return }
    box.hidden = false
    if (l31) { this.cv.hidden = true; return this.renderL31(f, ui, info) }
    v = v!
    info.innerHTML = v.info.map(x => `<span>${esc(tl(L, x))}</span>`).join('')
    if (v.t === 'choice' || v.t === 'wait') {
      this.cv.hidden = true
      const key = JSON.stringify(v) + L
      if (key === this.miniKey) return
      this.miniKey = key
      if (v.t === 'wait') { ui.innerHTML = ''; return }
      const body = v.body.map(b => ('svg' in b ? `<div class="glyph">${b.svg}</div>` : `<p>${esc(tl(L, b as Tx))}</p>`)).join('')
      ui.innerHTML = `<p class="prompt">${esc(tl(L, v.prompt))}</p>${body}<div class="grid" style="grid-template-columns:repeat(${v.cols ?? Math.min(4, v.opts.length)},1fr)">${v.opts.map(o => `<button data-v="${esc(o.v)}" class="${o.on ? 'sel' : ''}" ${o.dis || f.sc.spectate || !f.playerActive() ? 'disabled' : ''}>${o.glyph ? o.glyph.svg : ''}${esc(tl(L, o.label))}</button>`).join('')}</div>`
      return
    }
    if (this.miniKey || ui.innerHTML) { ui.innerHTML = ''; this.miniKey = '' }
    this.cv.hidden = false
    this.draw(v)
  }
  renderL31(f: FullGame, ui: HTMLElement, info: HTMLElement) {
    const st = f.stage, t = this.t, ph = f.l31Phase(st.ms), me = st.at[PLAYER]
    const local = st.ms % st.interval, left = ph === 'dest' ? st.interval - 20000 - local : ph === 'vote' ? st.interval - 5000 - local : st.interval - local
    info.innerHTML = `<span>${esc(ph === 'dest' ? t.lockDest : ph === 'vote' ? t.voteTile : t.judging)}　${Math.ceil(left / 1000)}s</span><span>${esc(t.ringNo(me))}★${st.dest[PLAYER] !== undefined ? '　' + esc(t.dest) + ' ' + esc(t.ringNo(st.dest[PLAYER])) : ''}${st.vote[PLAYER] !== undefined ? '　' + esc(t.voted) + ' ' + esc(t.ringNo(st.vote[PLAYER])) : ''}</span>`
    const key = `L31|${ph}|${st.round}|${st.dest[PLAYER]}|${st.vote[PLAYER]}|${this.lang}`
    if (key === this.miniKey) return
    this.miniKey = key
    const occ = (k: number) => f.order().filter(id => st.at[id] === k).map(id => String(f.numOf(id)).padStart(3, '0')).join(' ')
    const pos = [[1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1], [0, 0]] // 区画0を上に時計回り
    const cells: string[] = Array(9).fill('<span></span>')
    pos.forEach(([c, r], k) => {
      const dis = ph === 'judge' || (ph === 'dest' && st.dest[PLAYER] !== undefined) || (ph === 'vote' && st.vote[PLAYER] !== undefined)
      const on = (ph === 'dest' && st.dest[PLAYER] === k) || (ph === 'vote' && st.vote[PLAYER] === k)
      cells[r * 3 + c] = `<button data-v="${ph === 'vote' ? 'vote' : 'dest'}:${k}" class="${on ? 'sel' : ''}" ${dis ? 'disabled' : ''}>${esc(t.ringNo(k))}${k === me ? '★' : ''}<small>${occ(k)}</small></button>`
    })
    ui.innerHTML = `<div class="grid ring">${cells.join('')}</div>`
  }

  draw(v: View) {
    const cv = this.cv, c = this.ctx, dpr = Math.min(2, devicePixelRatio || 1)
    const W = Math.min(innerWidth * 0.94, 640), H = v.t === 'arena' ? Math.min(innerHeight * 0.55, W * (v.h / v.w)) : 120
    const ww = v.t === 'arena' ? Math.min(W, H * (v.w / v.h)) : W
    if (cv.width !== Math.round(ww * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(ww * dpr); cv.height = Math.round(H * dpr); cv.style.width = ww + 'px'; cv.style.height = H + 'px' }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, ww, H)
    const CR = '#b3123a', WH = '#f1f1f3', SI = '#a7abb3', GO = '#6fd6c4', DK = '#2a2c34'
    c.fillStyle = '#0d0d11cc'; c.fillRect(0, 0, ww, H)
    if (v.t === 'needle') {
      const cx = ww / 2, half = ww * 0.45
      c.fillStyle = DK; c.fillRect(cx - half, H / 2 - 10, half * 2, 20)
      c.fillStyle = v.active ? GO : SI; c.fillRect(cx - half * v.win, H / 2 - 14, half * v.win * 2, 28)
      c.fillStyle = CR; c.fillRect(cx - 1, H / 2 - 30, 2, 60)
      c.fillStyle = WH; c.fillRect(cx + v.pos * half - 3, H / 2 - 36, 6, 72)
      return
    }
    if (v.t === 'beat') {
      const x0 = ww * 0.1, x1 = ww * 0.8, y = H / 2, fr = Math.max(0, Math.min(1, v.frac))
      c.strokeStyle = SI; c.lineWidth = 2; c.beginPath(); c.moveTo(x0, y); c.lineTo(ww * 0.95, y); c.stroke()
      c.fillStyle = CR; c.fillRect(x1 - 2, y - 40, 4, 80)
      c.fillStyle = v.active ? (fr > 0.85 ? GO : WH) : SI
      if (v.kind === 'bar') { const hi = v.bar === 'high'; c.fillRect(x0 + (x1 - x0) * fr - 8, hi ? y - 44 : y + 4, 16, 40); c.fillStyle = WH; c.font = 'bold 18px system-ui'; c.fillText(hi ? '▼' : '▲', ww * 0.88, y + 6) }
      else if (v.kind === 'metro') { const a = (fr - 0.5) * 1.6; c.save(); c.translate(x1, H - 8); c.rotate(a); c.fillRect(-3, -H + 20, 6, H - 20); c.restore() }
      else { c.beginPath(); c.arc(x0 + (x1 - x0) * fr, y, 12, 0, Math.PI * 2); c.fill() }
      return
    }
    if (v.t === 'arena') {
      const s = ww / v.w, cell = v.cell
      for (let z = 0; z < v.h; z++) for (let x = 0; x < v.w; x++) {
        const ch = v.cells[z * v.w + x], X = x * s, Y = H - (z + 1) * s
        c.fillStyle = ch === '#' ? WH : ch === ' ' ? '#000' : ch === 'o' ? '#000' : ch === 'x' ? CR : ch === 'G' ? GO : ch === 'F' ? SI : DK
        c.fillRect(X + 0.5, Y + 0.5, s - 1, s - 1)
        if (ch === 'o') { c.strokeStyle = CR; c.lineWidth = 2; c.strokeRect(X + 3, Y + 3, s - 6, s - 6) }
      }
      const P = (x: number, z: number) => [x / cell * s, H - z / cell * s]
      const path = (v as any).path as number[][] | undefined
      if (path) { c.strokeStyle = SI; c.lineWidth = Math.max(2, s * 1.2); c.globalAlpha = 0.5; c.beginPath(); path.forEach((q, i) => { const [a, b] = P(q[0], q[1]); i ? c.lineTo(a, b) : c.moveTo(a, b) }); c.stroke(); c.globalAlpha = 1 }
      for (const e of v.ents) {
        const [x, y] = P(e.x, e.z), r = e.r ? e.r / cell * s : s * 0.35
        if (e.k === 'patrol') { c.fillStyle = '#b3123a44'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, -(e.a ?? 0) - 0.61, -(e.a ?? 0) + 0.61); c.closePath(); c.fill(); c.fillStyle = CR; c.beginPath(); c.arc(x, y, s * 0.35, 0, 7); c.fill(); continue }
        if (e.k === 'chaser') { c.fillStyle = CR; c.beginPath(); c.arc(x, y, s * 0.4, 0, 7); c.fill(); continue }
        if (e.k === 'gap') { c.fillStyle = '#000'; c.fillRect(x - s * 2, y - s * 0.3, s * 4, s * 0.6); c.strokeStyle = CR; c.strokeRect(x - s * 2, y - s * 0.3, s * 4, s * 0.6); continue }
        if (e.k.startsWith('seat')) { c.fillStyle = e.k === 'seatMe' ? CR : e.k === 'seatTaken' ? DK : SI; c.fillRect(x - s * 0.5, y - s * 0.5, s, s); c.fillStyle = WH; c.font = `${Math.max(10, s * 0.5)}px system-ui`; c.textAlign = 'center'; c.fillText(e.label ?? '', x, y - s * 0.6); continue }
        if (e.k === 'mark' || e.k === 'markDone') { c.strokeStyle = e.k === 'mark' ? GO : SI; c.lineWidth = 3; c.strokeRect(x - s * 0.35, y - s * 0.35, s * 0.7, s * 0.7); continue }
        if (e.k === 'goal') { c.fillStyle = GO; c.beginPath(); c.arc(x, y, s * 0.4, 0, 7); c.fill(); continue }
        if (e.k === 'ring') { c.strokeStyle = CR; c.lineWidth = 3; c.beginPath(); c.arc(x, y, Math.max(4, r), 0, 7); c.stroke(); continue }
        if (e.k === 'ball') { c.fillStyle = WH; c.beginPath(); c.arc(x, y, Math.max(6, r), 0, 7); c.fill(); continue }
        c.fillStyle = e.k === 'me' ? CR : SI; c.beginPath(); c.arc(x, y, Math.max(5, s * 0.35), 0, 7); c.fill()
        if (e.k === 'me') { c.strokeStyle = WH; c.lineWidth = 2; c.stroke() }
      }
    }
  }

  renderPause() {
    const T = tr(this.lang), app = this.app
    if (this.dialogKey === 'pause') return
    this.dialogKey = 'pause'
    app.openDialog(`<h2>${T.paused}</h2><div class="opts"><button class="primary" id="pRes">${T.resume}</button><button id="pExp">${T.exportBk}</button><button id="pTitle">${T.toTitle}</button></div>`)
    $('pRes').onclick = () => { $('dialog').hidden = true; this.pause(false) }
    $('pExp').onclick = async () => { await app.save(); await app.exportBackup() }
    $('pTitle').onclick = async () => { await app.save(); this.dialogKey = ''; this.stop(); void app.showTitle() }
  }

  statTable() {
    const s = this.f!.sc.pstats as number[], L = this.lang
    return `<table class="stats"><tr>${ALLOC.map(i => `<th>${esc(STAT_NAMES[i][L])}</th>`).join('')}</tr><tr>${ALLOC.map(i => `<td>${s[i]}</td>`).join('')}</tr></table>`
  }
  watch(key: string, text: (c: boolean) => string) {
    const T = tr(this.lang), p = this.f!.publicPredictions().find(x => x.key === key)
    if (!p) return ''
    if (p.sealed) return `<div class="watch"><b>${T.watch}</b>${T.sealed}</div>`
    return `<div class="watch"><b>${T.watch}</b>${esc(text(p.choice))}${p.actual !== undefined ? `　（${p.actual === p.choice ? T.predHit : T.predMiss}）` : ''}</div>`
  }

  /** 選択画面。決定が重い選択は「選ぶ」→「決定」の2段階、移動・進むは1段階。 */
  renderDialog(f: FullGame) {
    const key = `${f.s.phase}|${f.awaiting}|${f.s.choices.length}|${this.lang}|${(f.sc.options ?? []).join(',')}`
    if (key === this.dialogKey) return
    this.dialogKey = key; this.sel = null
    const t = this.t, T = tr(this.lang), k = f.awaiting, sc = f.sc, L = this.lang, app = this.app
    let body = '', opts: [string | boolean, string][] = [], title = '', two = true, cols = 0
    if (f.done) return this.renderEnd(f)
    const p = f.s.phase
    if (k === 'job') { title = t.jobQ; cols = 3; opts = JOBS.map((j, i) => ['j' + i, `${j.name[L]}（${STAT_NAMES[j.stat][L]}+10）`]) }
    if (k === 'weak') { title = t.weakQ; body = this.statTable(); opts = (sc.options as string[]).map(v => [v, v === 'none' ? t.noWeak : STAT_NAMES[+v.slice(1)][L] + ' −10']) }
    if (k === 'boost') { title = t.boostQ(4 - sc.profile.boosts.length); body = this.statTable(); two = false; opts = (sc.options as string[]).map(v => [v, v === 'done' ? t.boostDone : STAT_NAMES[+v.slice(1)][L] + ' +5']) }
    if (k === 'letter') { title = 'LAST 30 / ECLIPSE'; body = `<p>${esc(t.intro(String(f.numOf(PLAYER)).padStart(3, '0')))}</p><p>${esc(t.letterQ)}</p>`; opts = [[true, T.accept], [false, T.decline]] }
    if (k === 'ack') {
      two = false; opts = [['ok', T.ok]]
      if (p === 'intro') { title = t.roster; body = `<p class="roster">${f.order().map(id => `<span class="${id === PLAYER ? 'me' : ''}">${this.nm(id)}</span>`).join('')}</p>` }
      else if (p.endsWith('.rules')) {
        const id = p.slice(0, 3), st = id
        title = `${esc(t.day(f.day))}　${esc(t.round(sc.slot))}　${st} ${esc(compTitle(st, L))}`
        body = `<p>${esc(HOWTO[st]?.[L] ?? '')}</p><p class="note">${esc(t.passN(this.passPreview(f), f.order().length))}　${esc(t.rulesHint)}</p>`
        if (!f.playerActive() || sc.spectate) body += `<p class="note">${esc(t.spectate)}</p>`
      } else if (p === 'vote.result') {
        title = T.result
        const cr = [...f.s.events].reverse().find(e => e.type === 'callResult') as any, vr = sc.vote?.callPassed ? [...f.s.events].reverse().find(e => e.type === 'voteResult') as any : null
        body = `<p>${cr ? esc(T.callResult(cr.count, cr.n, cr.passed)) : ''}${vr ? '\n' + esc(T.voteResult(vr.count, vr.n, vr.passed)) : ''}</p>`
      } else if (p.endsWith('.result')) {
        const r = sc.lastResult, id = r.stage
        title = `${esc(t.round(sc.slot))}　${id} ${esc(compTitle(id, L))}　${T.result}`
        if (r.rank) body = `<p>${esc(t.passN(r.pass, r.rank.length))}</p><table>${(r.rank as string[]).map((x, i) => `<tr class="${x === PLAYER ? 'me' : ''} ${i >= r.pass ? 'cut' : ''}"><td>${i + 1}</td><td>${this.nm(x)}</td><td>${i < r.pass ? t.pass : t.out}</td></tr>`).join('')}</table>`
        else body = `<p>${esc(t.winner(this.plain(r.winner)))}</p>`
      }
    }
    if (k === 'rescue') { title = 'L36'; body = `<p>${esc(T.rescueQ(this.plain(sc.fallen)))}</p>${this.watch('rescue', T.predRescue)}`; opts = [[true, T.rescueYes], [false, T.rescueNo]] }
    if (k === 'post') { body = `<p>${esc(T.postQ)}</p>`; opts = [[true, T.postYes], [false, T.postNo]] }
    if (k === 'share') { body = `<p>${esc(T.shareQ(this.plain(sc.inviter)))}</p>${this.watch('rescue', T.predRescue)}${this.watch('share', T.predShare)}`; opts = [[true, T.shareYes], [false, T.shareNo]] }
    if (k === 'ally') {
      const inv = sc.inviter, line = lineText(L, inv, 'invite') || GENERIC_LINES.invite[L]
      body = `<p><b>${this.nm(inv)}</b>　${esc(line)}</p><p>${esc(T.allyQ(this.plain(inv)))}</p>${this.watch('share', T.predShare)}${this.watch('ally', T.predAlly)}`
      opts = [[true, T.allyYes], [false, T.allyNo]]
    }
    if (k === 'propose') { body = `<p>${esc(T.voteProposeQ)}</p><p class="roster">${f.order().map(id => `<span>${this.nm(id)}</span>`).join('')}</p>`; opts = [[true, T.propose], [false, T.noPropose]] }
    if (k === 'call') { body = `<p>${esc(T.voteCallQ(this.plain(sc.vote.proposer)))}</p>`; opts = [[true, T.callYes], [false, T.callNo]] }
    if (k === 'yes') { const cr = [...f.s.events].reverse().find(e => e.type === 'callResult') as any; body = `<p>${cr ? esc(T.callResult(cr.count, cr.n, cr.passed)) : ''}\n${esc(T.voteYesQ)}</p>`; opts = [[true, T.yes], [false, T.no2]] }
    if (k === 'out') { body = `<p>${esc(t.youOut)}</p>`; opts = [['spectate', t.spectate], ['retry', t.retry]] }
    if (k === 'morning') { title = t.day(f.day); body = `<p>${esc(t.morningQ)}</p>`; opts = (sc.options as string[]).map(v => { const [a, id] = v.split(':'); return [v, a === 'keep' ? t.keep(this.plain(id)) : a === 'break' ? t.brk(this.plain(id)) : t.go] }) }
    if (k === 'act') { two = false; title = t.exploreTitle(sc.ex.day); body = this.exploreBody(f); opts = f.exActions().map(a => [a.v, this.actLabel(a.v, a.cost)]) }
    if (k === 'extra') { body = `${this.recent()}<p>${esc(t.extraQ(this.plain(sc.extraTarget)))}</p>${this.watch('extra', c => (c ? t.extraYes : t.extraNo))}`; opts = [[true, t.extraYes], [false, t.extraNo]] }
    if (k === 'reason') { body = `${this.recent()}<p>${esc(t.reasonQ)}</p>`; opts = t.reasons.map((r, i) => ['r' + i, r]) }
    if (k === 'callAct') { title = '23:31'; body = `${this.recent()}<p>${esc(t.callQ)}</p>`; opts = (sc.options as string[]).map(v => [v, t.call[v] ?? v]) }
    if (k === 'ending') {
      title = t.endingQ
      body = this.recent() + (sc.options as string[]).filter(v => v !== 'continue').map(id => { const e = endingText(L, id); return `<p><b>${id}　${esc(e.title)}</b>　${esc(e.description)}</p>` }).join('')
      opts = (sc.options as string[]).map(v => [v, v === 'continue' ? t.cont : `${v} ${endingText(L, v).title}`])
    }
    app.openDialog(`${title ? `<h2>${title}</h2>` : ''}${body}<div class="opts${cols ? ' cols' : ''}">${opts.map(([v, l], i) => `<button data-i="${i}" class="${two ? '' : 'primary'}" ${k === 'act' && v === 'end' ? 'data-end="1"' : ''}>${esc(l)}</button>`).join('')}</div>${two ? `<div class="confirm"><span>${T.select}</span><button id="dOk" class="primary" disabled>${T.confirm}</button></div>` : ''}`)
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
  passPreview(f: FullGame) {
    // 規則画面での目安（基準型は達成者数で変わるため上限側を表示）
    const n = f.order().length, slot = f.sc.slot
    if (slot >= 5) return 1
    const R = [[18, 24], [12, 18], [8, 12], [4, 10], [2, 5]][slot]
    return Math.max(1, Math.min(n - 1, R[1]))
  }
  recent(n = 3) { const l = this.log.slice(-n); return l.length ? `<div class="log">${l.map(x => `<p>${x}</p>`).join('')}</div>` : '' }
  exploreBody(f: FullGame) {
    const sc = f.sc, ex = sc.ex, t = this.t, L = this.lang
    const ev = ['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09'].filter(e => f.has(e)).map(e => EVIDENCE[e][L])
    const mm = Math.floor(ex.left / 60000), ss = Math.floor((ex.left % 60000) / 1000)
    const comp = sc.companion && f.actor(sc.companion).alive ? this.plain(sc.companion) : t.none
    const pr = (sc.promises as any[]).filter(p => p.state === 'open').map(p => this.plain(p.with))
    return `<div class="exstat"><span>${esc(t.floor)}：<b>${ex.floor} ${esc(FLOOR_NAME[ex.floor as Floor][L])}</b></span><span>${esc(t.time)}：<b>${mm}:${String(ss).padStart(2, '0')}</b></span><span>${esc(t.companion)}：${esc(comp)}</span>${pr.length ? `<span>${esc(t.promises)}：${esc(pr.join('、'))}</span>` : ''}<span>${esc(t.evidence)}：${ev.length ? esc(ev.join('、')) : esc(t.none)}</span></div>${this.recent(4)}`
  }
  actLabel(v: string, cost: number) {
    const t = this.t, L = this.lang, [a, arg] = v.split(':'), f = this.f!
    const c = cost ? `（${t.cost(cost / 1000)}）` : ''
    const fl = (d: number) => { const g = FLOORS[FLOORS.indexOf(f.sc.ex.floor) + d]; return `${g} ${FLOOR_NAME[g][L]}` }
    if (a === 'up') return t.up(fl(-1)) + c
    if (a === 'down') return t.down(fl(1)) + c
    if (a === 'look') return t.look(EVIDENCE[arg]?.[L] ?? arg) + c
    if (a === 'joint') return t.joint(this.plain(arg)) + c
    if (a === 'promise') return t.promise(this.plain(arg)) + c
    if (a === 'secret') return t.secret(this.plain(arg)) + c
    if (a === 'sign') return t.sign(this.plain(arg)) + c
    if (a === 'betray') return t.betray(this.plain(arg)) + c
    return (t.acts[v] ?? v) + c
  }
  commit(k: string, v: string | boolean) {
    const f = this.f!, app = this.app
    if (k === 'out' && v === 'retry') { f.choose(k, v); void app.save().then(() => app.newMain()); return }
    f.choose(k, v)
    this.dialogKey = ''
    app.driver.resume()
    void app.save()
  }
  renderEnd(f: FullGame) {
    const t = this.t, sc = f.sc, L = this.lang, T = tr(L), app = this.app
    if (f.s.phase === 'retry') { void app.save().then(() => app.newMain()); return }
    let title = '', body = ''
    if (f.s.phase === 'end') {
      const id = sc.outcome, e = endingText(L, id)
      title = `${t.ending} ${id}　${esc(e.title)}`
      body = `<p>${esc(e.description)}</p><p><b>${t.after}</b>　${esc(e.after)}</p>${this.watch('rescue', T.predRescue)}${this.watch('share', T.predShare)}${this.watch('ally', T.predAlly)}`
    } else {
      const e = [...f.s.events].reverse().find(x => x.type === 'spectateEnd') as any
      body = `<p>${esc(t.spectateEnd(e?.result === 'M08' ? t.voteEnd : t.winner(e?.winner ? this.plain(e.winner) : '')))}</p>`
    }
    const ach = (sc.ach as string[]).map(id => ACHIEVEMENTS.find(a => a.id === id)).filter(Boolean).map(a => `<span>${a!.id} ${esc(a!.name[L])}</span>`).join('')
    if (ach) body += `<p class="note">${t.achv}</p><p class="roster">${ach}</p>`
    app.openDialog(`<h2>${title}</h2>${body}<p>${t.theEnd}</p><div class="opts"><button class="primary" id="dEnd">${t.backTitle}</button><button id="dAgain">${t.retry}</button></div>`)
    $('dEnd').onclick = () => { this.stop(); void app.showTitle() }
    $('dAgain').onclick = () => { this.stop(); void app.newMain() }
    void app.save()
  }

  /** 図鑑・結末・実績（端末内の記録だけを表示） */
  async openCodex() {
    const app = this.app, t = this.t, L = this.lang, cx = await app.store.codex(), un = await app.store.unlocks()
    const ends = Object.keys(ENDINGS).map(id => { const got = cx.endings.includes(id); return `<tr class="${got ? 'me' : 'cut'}"><td>${id}</td><td>${got ? esc(endingText(L, id).title) : t.locked}</td></tr>` }).join('')
    const achs = ACHIEVEMENTS.map(a => `<tr class="${cx.ach.includes(a.id) ? 'me' : 'cut'}"><td>${a.id}</td><td>${esc(a.name[L])}</td><td>${esc(a.how[L])}</td></tr>`).join('')
    const comps = ['L36', 'L32', 'L03', 'L04', 'L05', 'L06', 'L07', 'L33', 'L09', 'L10', 'L11', 'L12', 'L13', 'L34', 'L15', 'L16', 'L17', 'L18', 'L19', 'L20', 'L21', 'L22', 'L23', 'L24', 'L25', 'L26', 'L27', 'L28', 'L29', 'L30', 'L31']
      .map(id => `<span class="${cx.comps.includes(id) ? 'me' : 'cut'}">${id} ${cx.comps.includes(id) ? esc(compTitle(id, L)) : t.locked}</span>`).join('')
    const met = Object.keys(PARTICIPANTS).filter(id => cx.met.includes(id)).map(id => `<span>${esc(L === 'ja' ? PARTICIPANTS[id].name : label(L, id, 0).slice(4))}</span>`).join('')
    app.openDialog(`<h2>${t.codexTitle}</h2>
      <p class="note">${t.endings} ${cx.endings.length}/25　${t.achs} ${cx.ach.length}/30　${t.comps} ${cx.comps.length}/31　${t.met} ${cx.met.length}/100</p>
      <p class="note">${t.unlocked}：${un.length ? un.join(' ') : t.none}</p>
      <h3>${t.endings}</h3><table>${ends}</table><h3>${t.achs}</h3><table>${achs}</table><h3>${t.comps}</h3><p class="roster">${comps}</p><h3>${t.met}</h3><p class="roster">${met || t.none}</p>
      <div class="opts"><button class="primary" id="cxClose">${t.close}</button></div>`)
    $('cxClose').onclick = () => { $('dialog').hidden = true }
  }
}
