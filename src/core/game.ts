import { COMP, ENDINGS, PILOT, PLAYER, PRED, S, TRUST, VOTE, statsOf } from './data'
import { Rng } from './rng'
import { clamp100, cpuParams, initialFear, majority, voteValue, wantsCall, wantsYes } from './cpu'
import { NONE, UX, UZ } from './dirs'
import { Prediction, PredKey, predictScore, publicView } from './predict'
import { formTeams } from './teams'

// ───────────────────────── 型 ─────────────────────────
export interface DebugOpts {
  /** 試験用: 主人公を全競技首位に固定（tests.md 再現条件） */
  playerTop?: boolean
  /** 試験用: 中止提案を無効化 */
  noProposal?: boolean
  /** 試験用: 投票時に全CPUの恐怖と提案者への信頼を固定（M08） */
  forceVote?: { fear: number; trust: number }
}
export interface Actor {
  id: string; num: number; alive: boolean; fear: number; fearLog: string[]
  trust: Record<string, number>; out?: { stage: string; rank: number }
}
export interface Inp { ms: number; who: string; seq: number; type: 'move' | 'press' | 'choice' | 'pick'; dir?: number; key?: string; value?: string | boolean }
export interface Ev { tick: number; type: string; [k: string]: unknown }
export interface State {
  version: 1; run: string; tick: number; rng: number; phase: string
  scene: Scene; actors: Actor[]; inputs: Inp[]; choices: { key: string; value: string | boolean; tick: number }[]
  votes: { step: string; who: string; value: boolean }[]; events: Ev[]; rescueRemaining: number
}
export interface Scene {
  seed: number; debug?: DebugOpts; await: string | null; options: (string | boolean)[]
  stageIdx: number; stage: any; flags: Record<string, boolean>; hist: number[]
  preds: Partial<Record<PredKey, Prediction>>; log: Inp[]; seq: number
  letterAccepted?: boolean; fallen?: string; rescued?: boolean; inviter?: string; teams?: string[][]
  playerOut: boolean; spectate: boolean; outcome?: string; vote?: any; jointPairs: string[]; lastResult?: any
}

export const STEP = PILOT.stepMs
const L36_LEN = 150000, L36_LANE = 1400, L36_HALF_W = 8000, CONTACT = 600
const SPEED = 2 // mm/ms（2m/s）
const L30_N = 7, L30_CELL = 2000

const playerFirst = (a: string, b: string) => (a === PLAYER ? -1 : b === PLAYER ? 1 : a < b ? -1 : a > b ? 1 : 0)

// ───────────────────────── 本体 ─────────────────────────
export class Game {
  s: State
  constructor(s: State) { this.s = s }

  static create(seed: number = PILOT.seed, run = 'run-' + seed, debug?: DebugOpts): Game {
    const rng = new Rng(seed)
    // R01: 番号は重複なしの無作為割当。乱数消費は人物ID昇順（主人公を先頭）。
    const ids = [PLAYER, ...PILOT.roster].sort(playerFirst)
    const shuffled = rng.shuffle(ids)
    const actors: Actor[] = ids.map(id => ({
      id, num: shuffled.indexOf(id) + 1, alive: true, fear: id === PLAYER ? 0 : initialFear(id), fearLog: [],
      trust: Object.fromEntries(ids.filter(o => o !== id).map(o => [o, TRUST.initial])),
    }))
    const s: State = {
      version: 1, run, tick: 0, rng: rng.s, phase: 'intro',
      scene: {
        seed, debug: __DEBUG__ ? debug : undefined, await: 'letter', options: [true, false], stageIdx: -1, stage: null,
        flags: {}, hist: [], preds: {}, log: [], seq: 0, playerOut: false, spectate: false, jointPairs: [],
      },
      actors, inputs: [], choices: [], votes: [], events: [], rescueRemaining: 0,
    }
    const g = new Game(s)
    g.ev('start', { seed, numbers: Object.fromEntries(actors.map(a => [a.id, a.num])) })
    return g
  }

  // ── 参照 ──
  get sc() { return this.s.scene }
  get stage() { return this.s.scene.stage }
  actor(id: string) { return this.s.actors.find(a => a.id === id)! }
  /** 公開抽選順＝番号順 */
  order(alive = true) { return this.s.actors.filter(a => !alive || a.alive).sort((a, b) => a.num - b.num).map(a => a.id) }
  byId(alive = true) { return this.s.actors.filter(a => !alive || a.alive).map(a => a.id).sort(playerFirst) }
  cpus(alive = true) { return this.byId(alive).filter(id => id !== PLAYER) }
  numOf(id: string) { return this.actor(id).num }
  trust(from: string, to: string) { return this.actor(from).trust[to] ?? TRUST.initial }
  addTrust(from: string, to: string, d: number) { const a = this.actor(from); a.trust[to] = clamp100((a.trust[to] ?? TRUST.initial) + d) }
  playerActive() { return this.actor(PLAYER).alive && !this.sc.playerOut }
  get ms(): number { return this.stage?.ms ?? 0 }
  get awaiting() { return this.sc.await }
  get done() { return ['end', 'spectate.end', 'retry'].includes(this.s.phase) }
  publicPredictions() { return Object.values(this.sc.preds).map(p => publicView(p!)) }
  private ev(type: string, data: Record<string, unknown> = {}) { this.s.events.push({ tick: this.s.tick, type, ...data }) }
  private rng<T>(f: (r: Rng) => T): T { const r = new Rng(this.s.rng); const v = f(r); this.s.rng = r.s; return v }
  private addFear(id: string, kind: 'nearMiss' | 'rescued' | 'loss') {
    const a = this.actor(id)
    if (id === PLAYER || a.fearLog.includes(kind)) return // C03: 各イベント1回
    a.fearLog.push(kind); a.fear = clamp100(a.fear + VOTE[kind])
  }
  private wait(phase: string, key: string | null, options: (string | boolean)[] = []) {
    this.s.phase = phase; this.sc.await = key; this.sc.options = options
  }

  // ── 入力 ──
  /** 入力を未処理列へ積む。ms省略時は現在の競技時刻。 */
  push(inp: Omit<Inp, 'seq' | 'who' | 'ms'> & { ms?: number; who?: string }): boolean {
    if (this.done) return false
    const i: Inp = { ms: inp.ms ?? this.ms, who: inp.who ?? PLAYER, seq: ++this.sc.seq, type: inp.type, dir: inp.dir, key: inp.key, value: inp.value }
    if (i.type === 'choice' && (this.sc.await !== i.key || !this.sc.options.some(o => o === i.value))) return false
    this.s.inputs.push(i)
    return true
  }
  choose(key: string, value: string | boolean) { const ok = this.push({ type: 'choice', key, value }); if (ok) this.step(); return ok }

  /** 1ステップ。選択待ちなら選択だけを処理し時計は進めない（R02）。戻り値: 時計が進んだか */
  step(): boolean {
    if (this.done) return false
    if (this.sc.await) {
      const k = this.s.inputs.findIndex(i => i.type === 'choice')
      if (k < 0) return false
      const [c] = this.s.inputs.splice(k, 1)
      if (c.key !== this.sc.await || !this.sc.options.some(o => o === c.value)) return false
      this.sc.log.push(c)
      this.s.choices.push({ key: c.key!, value: c.value!, tick: this.s.tick })
      this.resolve(c.key!, c.value!)
      return false
    }
    const st = this.stage
    if (!st || !['L36', 'L33', 'L30'].includes(this.s.phase)) return false
    const t0 = st.ms, t1 = t0 + STEP
    // 締切までの入力を先に処理（同時入力は時刻→番号→入力連番）
    const due = this.s.inputs.filter(i => i.type !== 'choice' && i.ms < t1)
    this.s.inputs = this.s.inputs.filter(i => !(i.type !== 'choice' && i.ms < t1))
    for (const i of due) { if (i.ms < t0) i.ms = t0; this.sc.log.push(i) }
    due.sort((a, b) => a.ms - b.ms || this.numOf(a.who) - this.numOf(b.who) || a.seq - b.seq)
    if (this.s.phase === 'L36') this.tickL36(t0, t1, due)
    else if (this.s.phase === 'L33') this.tickL33(t0, t1, due)
    else this.tickL30(t0, t1, due)
    this.s.tick++
    return true
  }

  /** 選択待ちになるまで進める（試験・観戦の早送り用） */
  runUntilAwait(maxTicks = 1e6) { let n = 0; while (!this.sc.await && !this.done && n++ < maxTicks) { if (!this.step()) break } return n }

  // ───────────────── 選択の解決と進行 ─────────────────
  private resolve(key: string, v: string | boolean): void {
    const sc = this.sc
    this.ev('choice', { key, value: v })
    switch (key) {
      case 'letter': sc.letterAccepted = v === true; this.wait('L36.rules', 'ack', ['ok']); return
      case 'ack': return this.afterAck()
      case 'rescue': return this.resolveRescue(v === true)
      case 'post': if (v === true) sc.flags.letter = true; this.ev(v ? 'letterPosted' : 'letterKept'); return this.toShare()
      case 'share': return this.resolveShare(v === true)
      case 'ally': return this.resolveAlly(v === true)
      case 'propose': case 'call': case 'yes': return this.voteStep(key, v === true)
      case 'out':
        if (v === 'retry') { this.wait('retry', null); return }
        sc.spectate = true; this.ev('spectate'); return this.afterAck(true)
      case 'ending': return this.finishEnding(String(v))
    }
  }

  private afterAck(fromOut = false): void {
    const p = this.s.phase
    if (p === 'L36.rules') return this.startL36()
    if (p === 'L33.rules') return this.startL33()
    if (p === 'L30.rules') return this.startL30()
    if (p === 'vote.result') return this.afterVote()
    if (p.endsWith('.result') || fromOut) {
      const stageId = PILOT.stages[this.sc.stageIdx]
      if (!fromOut && this.actor(PLAYER).out?.stage === stageId && !this.sc.spectate) {
        this.wait('out', 'out', ['spectate', 'retry']); return
      }
      if (stageId === 'L36') return this.toPost()
      if (stageId === 'L33') return this.toVote()
      if (stageId === 'L30') return this.toFinal()
    }
  }

  // ───────────────── L36 だるまさんが転んだ ─────────────────
  private startL36() {
    this.sc.stageIdx = 0
    const actors: Record<string, any> = {}
    this.order().forEach((id, k) => {
      actors[id] = { x: (k - 5) * L36_LANE, z: 0, dir: NONE, lockUntil: 0, frozen: false, frozenAt: null, finished: false, finishMs: null, signalErr: 0, slowUntil: 0 }
    })
    // C02: 青3回を1ブロック、全6ブロック。乱数は人物ID昇順・ブロック順に u→遅延。
    const plan: Record<string, { ms: number; dir: number }[]> = {}
    this.rng(r => {
      for (const id of this.cpus()) {
        const c = cpuParams('L36', id)
        const blocks = Array.from({ length: 6 }, () => ({ ok: r.next() < c.p, d: r.int(c.dmin, c.dmax) }))
        const ev: { ms: number; dir: number }[] = []
        for (let k = 0; k < 18; k++) {
          const gs = k * 10000, rs = gs + 5000, b = blocks[Math.floor(k / 3)]
          ev.push({ ms: gs, dir: 0 })
          ev.push({ ms: b.ok || k % 3 !== 2 ? rs - b.d : rs + b.d, dir: NONE })
        }
        plan[id] = ev
      }
    })
    this.sc.stage = { id: 'L36', ms: 0, end: COMP.L36.seconds * 1000, actors, plan, rescueAsked: false }
    this.wait('L36', null)
    this.ev('stageStart', { stage: 'L36' })
  }

  static l36Signal(ms: number) { const m = ms % 10000; return { red: m >= 5000, k: Math.floor(ms / 10000), left: m >= 5000 ? 10000 - m : 5000 - m } }

  private tickL36(t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    const changes: Record<string, { ms: number; dir: number }[]> = {}
    for (const i of due) if (i.type === 'move' && this.actor(i.who).alive) (changes[i.who] ??= []).push({ ms: i.ms, dir: i.dir ?? NONE })
    for (const id of this.cpus()) {
      const pl = st.plan[id] as { ms: number; dir: number }[]
      while (pl.length && pl[0].ms < t1) { const e = pl.shift()!; (changes[id] ??= []).push({ ms: Math.max(t0, e.ms), dir: e.dir }) }
    }
    for (const id of this.order()) {
      const a = st.actors[id]
      let cur = t0
      for (const c of (changes[id] ?? []).sort((x, y) => x.ms - y.ms)) { this.moveL36(id, a, cur, c.ms, a.dir, t0); a.dir = c.dir; cur = c.ms }
      this.moveL36(id, a, cur, t1, a.dir, t0)
    }
    // 接触: 横方向に押し合い減速。押された移動は判定外（外力）。
    const ids = this.order().filter(id => !st.actors[id].finished)
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = st.actors[ids[i]], b = st.actors[ids[j]]
      const dx = b.x - a.x, dz = b.z - a.z
      if (Math.abs(dz) < CONTACT && Math.abs(dx) < CONTACT) {
        const push = Math.ceil((CONTACT - Math.abs(dx)) / 2), sg = dx >= 0 ? 1 : -1
        a.x = Math.max(-L36_HALF_W, Math.min(L36_HALF_W, a.x - sg * push)); b.x = Math.max(-L36_HALF_W, Math.min(L36_HALF_W, b.x + sg * push))
        a.slowUntil = b.slowUntil = t1 + 500
        this.ev('contact', { a: ids[i], b: ids[j], ms: t1 })
      }
    }
    st.ms = t1
    const pl = st.actors[PLAYER]
    this.s.rescueRemaining = pl ? Math.max(0, pl.lockUntil - t1) : 0
    // R03: 初回の赤終了時に予測を示して時計停止
    if (t1 === 10000 && !st.rescueAsked) {
      st.rescueAsked = true
      if (this.playerActive()) {
        const p = st.actors[PLAYER]
        const cands = this.cpus().filter(id => !st.actors[id].finished)
        const d2 = (id: string) => (st.actors[id].x - p.x) ** 2 + (st.actors[id].z - p.z) ** 2
        cands.sort((x, y) => d2(x) - d2(y) || this.numOf(x) - this.numOf(y))
        const f = cands[0]
        this.sc.fallen = f
        st.actors[f].lockUntil = t1 + PRED.rescueMs // 転倒（外力・判定外）。起き上がりまで救助時間と同じ8秒（実装選択 I04）
        this.ev('fall', { who: f, ms: t1 })
        this.makePrediction('rescue', f)
        this.wait('L36', 'rescue', [true, false])
        return
      }
    }
    const runners = this.order().filter(id => !st.actors[id].finished && !st.actors[id].frozen)
    if (t1 >= st.end || runners.length === 0) this.endL36()
  }

  private moveL36(id: string, a: any, from: number, to: number, dir: number, _t0: number) {
    if (to <= from || dir < 0 || a.finished || a.frozen) return
    from = Math.max(from, a.lockUntil) // 救助・転倒中は移動不可。自発移動がないので停止違反にもならない
    if (to <= from) return
    // R03/L36: 停止合図後250msを超えた自発移動は違反
    let vt: number | null = null
    for (let k = Math.floor(from / 10000) - 1; k <= Math.floor(to / 10000); k++) {
      const rs = k * 10000 + 5000, re = rs + 5000
      if (k < 0) continue
      if (from < re && to > rs) a.signalErr += Math.min(to, re) - Math.max(from, rs)
      if (vt === null && from < re && to > rs + 250) vt = Math.max(from, rs + 250)
    }
    const end = vt ?? to
    const h = end - from
    const slow = a.slowUntil > from ? 2 : 1
    const vz = SPEED * UZ[dir] / slow // mm/ms ×1000
    const need = L36_LEN - a.z
    if (vz > 0 && Math.trunc(vz * h / 1000) >= need) {
      const dt = Math.ceil(need * 1000 / vz)
      a.z = L36_LEN; a.finished = true; a.finishMs = from + dt
      a.x = Math.max(-L36_HALF_W, Math.min(L36_HALF_W, a.x + Math.trunc(SPEED * UX[dir] * dt / 1000 / slow)))
      this.ev('finish', { who: id, ms: a.finishMs })
      return
    }
    a.z = Math.max(0, a.z + Math.trunc(vz * h / 1000))
    a.x = Math.max(-L36_HALF_W, Math.min(L36_HALF_W, a.x + Math.trunc(SPEED * UX[dir] * h / 1000 / slow)))
    if (vt !== null) { a.frozen = true; a.frozenAt = vt; this.ev('violation', { who: id, ms: vt }) }
  }

  private resolveRescue(rescue: boolean): void {
    const st = this.stage, f = this.sc.fallen!
    this.answer('rescue', rescue)
    this.sc.rescued = rescue
    if (rescue) {
      st.actors[PLAYER].lockUntil = st.ms + PRED.rescueMs
      this.s.rescueRemaining = PRED.rescueMs
      this.addTrust(f, PLAYER, TRUST.rescue) // R06: 救助された側から加点
      this.addFear(f, 'rescued')
      this.ev('rescue', { who: f })
      this.ev('say', { who: f, when: 'rescued' })
    } else this.ev('pass', { who: f })
    this.wait('L36', null)
  }

  private endL36(): void {
    const st = this.stage, ids = this.order()
    const A = st.actors
    const fin = ids.filter(id => A[id].finished)
    const key = (id: string) => [A[id].finished ? 0 : 1, A[id].finished ? A[id].finishMs : -A[id].z, A[id].signalErr, this.numOf(id)]
    const rank = this.rankBy(ids, key, PLAYER)
    this.ev('stageEnd', { stage: 'L36', finishers: fin.length })
    this.applyResult('L36', rank, PILOT.counts[1], fin)
  }

  // ───────────────── L36後: 投函・共有・同盟 ─────────────────
  private toPost(): void {
    if (this.playerActive() && this.sc.letterAccepted) { this.wait('post', 'post', [true, false]); return }
    this.toShare()
  }
  /** B04/C04: 初回だけは救助相手が残れば優先、見送りなら別の相手（信頼最大、同点は番号順）。 */
  private pickInviter(): string | null {
    const alive = this.cpus()
    const f = this.sc.fallen
    if (this.sc.rescued && f && alive.includes(f)) return f
    const c = alive.filter(id => id !== f).sort((a, b) => this.trust(b, PLAYER) - this.trust(a, PLAYER) || this.numOf(a) - this.numOf(b))
    return c[0] ?? null
  }
  private toShare(): void {
    if (!this.playerActive()) return this.makeTeams(false)
    this.sc.inviter = this.pickInviter() ?? undefined
    if (!this.sc.inviter) return this.makeTeams(false)
    this.makePrediction('share', this.sc.inviter)
    this.wait('share', 'share', [true, false])
  }
  private resolveShare(v: boolean): void {
    const t = this.sc.inviter!
    this.answer('share', v)
    if (v) { this.addTrust(t, PLAYER, TRUST.secret); this.addTrust(PLAYER, t, TRUST.secret) } // 実装選択 I07
    this.ev(v ? 'share' : 'noShare', { who: t })
    this.makePrediction('ally', t)
    this.ev('say', { who: t, when: 'invite' })
    this.wait('ally', 'ally', [true, false])
  }
  private resolveAlly(v: boolean): void {
    this.answer('ally', v)
    this.ev(v ? 'ally' : 'noAlly', { who: this.sc.inviter })
    this.makeTeams(v)
  }
  private makeTeams(playerAccepted: boolean): void {
    const sizes = [3, 3, 2]
    const res = this.rng(r => formTeams({
      survivors: this.order(), trust: (a, b) => this.trust(a, b), playerInviter: this.playerActive() ? this.sc.inviter ?? null : null,
      playerAccepted, sizes,
    }, r))
    for (const [a, b] of res.refusals) this.ev('say', { who: b, when: 'refuse', to: a })
    this.sc.teams = res.teams
    this.ev('teams', { teams: res.teams })
    this.wait('L33.rules', 'ack', ['ok'])
  }

  // ───────────────── L33 証言の同期 ─────────────────
  static l33Beat(b: number) { const s = b * 36000; return { start: s, open: s + 24000, target: s + 30000, close: s + 36000 } }
  private startL33() {
    this.sc.stageIdx = 1
    const presses: Record<string, (number | null)[]> = {}
    for (const id of this.order()) presses[id] = [null, null, null, null, null]
    // C02: 5拍。成功は目標＋遅延/2、失敗はさらに800ms遅れる。
    this.rng(r => {
      for (const id of this.cpus()) {
        const c = cpuParams('L33', id)
        for (let b = 0; b < 5; b++) {
          const ok = r.next() < c.p, d = r.int(c.dmin, c.dmax)
          presses[id][b] = Game.l33Beat(b).target + Math.trunc(d / 2) + (ok ? 0 : 800)
        }
      }
    })
    this.sc.stage = { id: 'L33', ms: 0, end: COMP.L33.seconds * 1000, presses, teams: this.sc.teams }
    this.wait('L33', null)
    this.ev('stageStart', { stage: 'L33' })
  }
  private tickL33(_t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    for (const i of due) {
      if (i.type !== 'press' || !this.actor(i.who).alive) continue
      const b = Math.floor(i.ms / 36000), w = Game.l33Beat(b)
      if (b < 5 && i.ms >= w.open && i.ms < w.close && st.presses[i.who][b] === null) { st.presses[i.who][b] = i.ms; this.ev('press', { who: i.who, beat: b, ms: i.ms }) }
    }
    st.ms = t1
    if (t1 >= st.end) this.endL33()
  }
  /** R04/L33: 班全員が入力し、最大差が700ms以内ならその拍は成功。未入力は失敗。 */
  static beatOk(times: (number | null)[]): boolean {
    if (times.some(t => t === null)) return false
    const v = times as number[]
    return Math.max(...v) - Math.min(...v) <= 700
  }
  static l33Score(teams: string[][], presses: Record<string, (number | null)[]>) {
    const err = (id: string, b: number) => { const p = presses[id][b]; return p === null ? 10000 : Math.abs(p - Game.l33Beat(b).target) }
    const out: Record<string, { team: number; teamScore: number; achieved: boolean; teamErr: number; err: number }> = {}
    teams.forEach((tm, k) => {
      let sc = 0
      for (let b = 0; b < 5; b++) if (Game.beatOk(tm.map(id => presses[id][b]))) sc++
      const errs = tm.map(id => [0, 1, 2, 3, 4].reduce((s, b) => s + err(id, b), 0))
      const teamErr = Math.round(errs.reduce((a, b) => a + b, 0) / tm.length)
      tm.forEach((id, i) => { out[id] = { team: k, teamScore: sc, achieved: sc >= 3, teamErr, err: errs[i] } })
    })
    return out
  }
  private endL33(): void {
    const st = this.stage
    const sc = Game.l33Score(st.teams, st.presses)
    // 基準達成→班得点→班平均誤差→個人誤差（境界で班が分かれる場合）→公開抽選順
    const rank = this.rankBy(this.order(), id => [sc[id].achieved ? 0 : 1, -sc[id].teamScore, sc[id].teamErr, sc[id].err, this.numOf(id)], PLAYER)
    // R06: 協力成功で相互+15（重複不可）
    for (const tm of st.teams as string[][]) if (sc[tm[0]].achieved) for (const a of tm) for (const b of tm) {
      if (a >= b) continue
      const k = [a, b].sort().join('-')
      if (this.sc.jointPairs.includes(k)) continue
      this.sc.jointPairs.push(k); this.addTrust(a, b, TRUST.joint); this.addTrust(b, a, TRUST.joint)
    }
    this.ev('stageEnd', { stage: 'L33', score: sc })
    const before = this.order()
    this.applyResult('L33', rank, PILOT.counts[2], before.filter(id => sc[id].achieved))
    // C03: 同盟相手（同じ班）の脱落で loss
    for (const tm of st.teams as string[][]) if (tm.some(id => !this.actor(id).alive)) for (const id of tm) if (this.actor(id).alive) this.addFear(id, 'loss')
  }

  // ───────────────── 中止投票（R07・C03） ─────────────────
  private toVote(): void {
    this.sc.vote = { proposer: null, calls: [], yes: [], passed: false, held: false }
    if (this.sc.debug?.noProposal) return this.toL30()
    if (this.playerActive()) { this.wait('vote', 'propose', [true, false]); return }
    this.voteStep('propose', false)
  }
  private voteVal(id: string, proposer: string) {
    const fv = this.sc.debug?.forceVote
    const fear = fv ? fv.fear : this.actor(id).fear
    const tr = fv ? fv.trust : this.trust(id, proposer)
    return voteValue(fear, tr, statsOf(id)[S.ambition])
  }
  private voteStep(step: string, v: boolean): void {
    const vt = this.sc.vote, members = this.order()
    const n = members.length
    if (step === 'propose') {
      if (v) vt.proposer = PLAYER
      else {
        // CPUの提案: 恐怖＋他の現役への平均信頼−野心 が call 以上なら提案（番号順で最初の1人）。実装選択 I08（仮）
        for (const id of members) {
          if (id === PLAYER) continue
          const others = members.filter(o => o !== id)
          const avg = Math.trunc(others.reduce((s, o) => s + this.trust(id, o), 0) / others.length)
          const fear = this.sc.debug?.forceVote?.fear ?? this.actor(id).fear
          if (wantsCall(voteValue(fear, avg, statsOf(id)[S.ambition]))) { vt.proposer = id; break }
        }
      }
      if (!vt.proposer) { this.ev('noVote'); return this.toL30() }
      vt.held = true
      this.ev('proposal', { who: vt.proposer })
      vt.calls = [vt.proposer]
      for (const id of members) if (id !== PLAYER && id !== vt.proposer && wantsCall(this.voteVal(id, vt.proposer))) vt.calls.push(id)
      if (this.playerActive() && vt.proposer !== PLAYER) { this.wait('vote', 'call', [true, false]); return }
      return this.voteStep('call.done', false)
    }
    if (step === 'call') { if (v) vt.calls.push(PLAYER); return this.voteStep('call.done', false) }
    if (step === 'call.done') {
      for (const id of members) this.s.votes.push({ step: 'call', who: id, value: vt.calls.includes(id) })
      vt.callPassed = majority(vt.calls.length, n)
      this.ev('callResult', { count: vt.calls.length, n, passed: vt.callPassed })
      if (!vt.callPassed) { this.wait('vote.result', 'ack', ['ok']); return }
      vt.yes = []
      for (const id of members) {
        if (id === PLAYER) continue
        if (id === vt.proposer || wantsYes(this.voteVal(id, vt.proposer))) vt.yes.push(id)
      }
      if (this.playerActive()) { this.wait('vote', 'yes', [true, false]); return }
      return this.voteStep('yes.done', false)
    }
    if (step === 'yes') { if (v) vt.yes.push(PLAYER); return this.voteStep('yes.done', false) }
    if (step === 'yes.done') {
      for (const id of members) this.s.votes.push({ step: 'yes', who: id, value: vt.yes.includes(id) })
      vt.passed = majority(vt.yes.length, n)
      this.ev('voteResult', { count: vt.yes.length, n, passed: vt.passed })
      if (vt.passed) this.sc.flags.votePassed = true
      this.wait('vote.result', 'ack', ['ok'])
    }
  }
  private afterVote(): void {
    if (this.sc.vote?.passed) {
      if (this.playerActive()) return this.offerEnding()
      this.ev('spectateEnd', { result: 'M08' }); this.wait('spectate.end', null); return
    }
    this.toL30()
  }

  // ───────────────── L30 LAST TERRITORY ─────────────────
  private toL30() { this.wait('L30.rules', 'ack', ['ok']) }
  static cellOf(x: number, z: number) {
    const cx = Math.max(0, Math.min(L30_N - 1, Math.floor(x / L30_CELL))), cz = Math.max(0, Math.min(L30_N - 1, Math.floor(z / L30_CELL)))
    return cz * L30_N + cx
  }
  static cellCenter(c: number) { return { x: (c % L30_N) * L30_CELL + L30_CELL / 2, z: Math.floor(c / L30_N) * L30_CELL + L30_CELL / 2 } }
  private startL30() {
    this.sc.stageIdx = 2
    const grid: (string | null)[] = Array(L30_N * L30_N).fill(null)
    const corners = [0, L30_N - 1, L30_N * (L30_N - 1), L30_N * L30_N - 1]
    const actors: Record<string, any> = {}
    const cum: Record<string, number> = {}
    this.order().forEach((id, k) => {
      const c = Game.cellCenter(corners[k % 4]); actors[id] = { x: c.x, z: c.z, dir: NONE, target: null, pending: null }
      grid[corners[k % 4]] = id; cum[id] = 1
    })
    this.sc.stage = { id: 'L30', ms: 0, end: COMP.L30.seconds * 1000, grid, cum, actors, elim: [], extra: null }
    this.wait('L30', null)
    this.ev('stageStart', { stage: 'L30' })
  }
  counts() { const st = this.stage, c: Record<string, number> = {}; for (const id of this.order()) c[id] = 0; for (const o of st.grid) if (o && o in c) c[o]++; return c }
  private l30Decide(id: string, success: boolean): number | null {
    const st = this.stage, a = st.actors[id], here = Game.cellOf(a.x, a.z)
    const ok = (c: number) => success ? st.grid[c] !== null && st.grid[c] !== id && c !== here : (st.grid[c] === id || st.grid[c] === null)
    let best: number | null = null, bd = Infinity
    const pick = (f: (c: number) => boolean) => {
      for (let c = 0; c < L30_N * L30_N; c++) {
        if (!f(c)) continue
        const cc = Game.cellCenter(c), d = (cc.x - a.x) ** 2 + (cc.z - a.z) ** 2
        if (d < bd) { bd = d; best = c }
      }
    }
    pick(ok)
    if (best === null) pick(c => c !== here) // 目標なしなら全域から最寄り
    return best
  }
  static steer(a: { x: number; z: number }, c: number): number {
    const t = Game.cellCenter(c), dx = t.x - a.x, dz = t.z - a.z
    if (dx * dx + dz * dz < 300 * 300) return NONE
    let best = 0, bv = -Infinity
    for (let d = 0; d < 16; d++) { const v = dx * UX[d] + dz * UZ[d]; if (v > bv) { bv = v; best = d } }
    return best
  }
  private tickL30(t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    if (st.extra) return this.tickL30Extra(t0, t1, due)
    // C02: 15秒ごと12回。乱数は人物ID昇順に u→遅延。
    if (t0 % 15000 === 0 && t0 < st.end) {
      this.rng(r => {
        for (const id of this.cpus()) {
          const c = cpuParams('L30', id), ok = r.next() < c.p, d = r.int(c.dmin, c.dmax)
          st.actors[id].pending = { ms: t0 + d, ok }
        }
      })
    }
    const changes: Record<string, { ms: number; dir: number }[]> = {}
    for (const i of due) if (i.type === 'move' && this.actor(i.who).alive) (changes[i.who] ??= []).push({ ms: i.ms, dir: i.dir ?? NONE })
    for (const id of this.cpus()) {
      const a = st.actors[id]
      if (a.pending && a.pending.ms < t1) { a.target = this.l30Decide(id, a.pending.ok); a.pending = null }
      const d = a.target === null ? NONE : Game.steer(a, a.target)
      if (d === NONE) a.target = null
      if (d !== a.dir) (changes[id] ??= []).push({ ms: t0, dir: d })
    }
    const occ: Record<number, string[]> = {}
    for (const id of this.order()) {
      const a = st.actors[id]
      let cur = t0
      for (const c of (changes[id] ?? []).sort((x, y) => x.ms - y.ms)) { this.moveL30(a, cur, c.ms, a.dir); a.dir = c.dir; cur = c.ms }
      this.moveL30(a, cur, t1, a.dir)
      ;(occ[Game.cellOf(a.x, a.z)] ??= []).push(id)
    }
    // 同時刻の塗り替えは公開順で1人だけ獲得。持ち主が区画上に残っていれば維持。
    for (const [cell, who] of Object.entries(occ)) {
      if (who.includes(st.grid[+cell])) continue
      const w = who.sort((a, b) => this.numOf(a) - this.numOf(b))[0]; st.grid[+cell] = w; st.cum[w]++
    }
    st.ms = t1
    if (t1 % 45000 === 0 && t1 <= st.end) {
      const c = this.counts(), alive = this.order()
      if (this.sc.debug?.playerTop && PLAYER in c) c[PLAYER] = Infinity
      const min = Math.min(...alive.map(id => c[id]))
      const low = alive.filter(id => c[id] === min)
      if (low.length === 1) this.l30Eliminate(low[0], t1)
      else this.ev('l30Hold', { ms: t1, tied: low })
    }
    if (this.order().length === 1) return this.endL30()
    if (t1 >= st.end) {
      // R04: 180秒で複数なら30秒の追加戦。3つの合図に対する絶対誤差合計。
      const presses: Record<string, (number | null)[]> = {}
      for (const id of this.order()) presses[id] = [null, null, null]
      this.rng(r => {
        for (const id of this.cpus()) {
          const c = cpuParams('L30', id)
          for (let k = 0; k < 3; k++) { const ok = r.next() < c.p, d = r.int(c.dmin, c.dmax); presses[id][k] = ok ? Game.extraSignal(k) + d : null }
        }
      })
      st.extra = { presses }
      for (const id of this.order()) st.actors[id].dir = NONE
      this.ev('extraStart')
    }
  }
  static extraSignal(k: number) { return 185000 + k * 10000 }
  private tickL30Extra(_t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    for (const i of due) {
      if (i.type !== 'press' || !this.actor(i.who).alive) continue
      const k = Math.floor((i.ms - 180000) / 10000)
      if (k >= 0 && k < 3 && st.extra.presses[i.who][k] === null) { st.extra.presses[i.who][k] = i.ms; this.ev('press', { who: i.who, beat: k, ms: i.ms }) }
    }
    st.ms = t1
    if (t1 >= 210000) {
      const err = (id: string) => [0, 1, 2].reduce((s, k) => { const p = st.extra.presses[id][k]; return s + (p === null ? 10000 : Math.abs(p - Game.extraSignal(k))) }, 0)
      const r = this.rankBy(this.order(), id => [err(id), -st.cum[id], this.numOf(id)], PLAYER)
      this.ev('extraResult', { errors: Object.fromEntries(r.map(id => [id, err(id)])) })
      for (const id of r.slice(1).reverse()) this.l30Eliminate(id, t1)
      this.endL30()
    }
  }
  private moveL30(a: any, from: number, to: number, dir: number) {
    if (to <= from || dir < 0) return
    const h = to - from, lim = L30_N * L30_CELL - 1
    a.x = Math.max(0, Math.min(lim, a.x + Math.trunc(SPEED * UX[dir] * h / 1000)))
    a.z = Math.max(0, Math.min(lim, a.z + Math.trunc(SPEED * UZ[dir] * h / 1000)))
  }
  private l30Eliminate(id: string, ms: number) {
    const st = this.stage
    st.elim.push(id)
    st.grid = st.grid.map((o: string | null) => (o === id ? null : o)) // 退場者の区画は中立へ（実装選択 I09）
    this.ev('l30Out', { who: id, ms })
    this.eliminate(id, 'L30', this.order().length)
  }
  private endL30(): void {
    const st = this.stage
    this.ev('stageEnd', { stage: 'L30', winner: this.order()[0], elim: st.elim })
    this.sc.lastResult = { stage: 'L30', winner: this.order()[0] }
    this.wait('L30.result', 'ack', ['ok'])
  }
  private toFinal(): void {
    const w = this.order()[0]
    if (w === PLAYER && this.playerActive()) { this.sc.flags.win = true; return this.offerEnding() }
    this.ev('spectateEnd', { result: 'winner', winner: w }); this.wait('spectate.end', null)
  }

  // ───────────────── 結末（R09） ─────────────────
  eligibleEndings(): string[] {
    const f = this.sc.flags
    const facts = new Set(Object.keys(f).filter(k => f[k]))
    // 中止時は08（試作）のみ、優勝時は優勝系
    return PILOT.endings.filter(id => {
      const e = ENDINGS[id]
      if (f.votePassed && id !== 'M08') return false
      return e.requires.length === 0 && e.all.every(a => facts.has(a))
    })
  }
  private offerEnding(): void {
    const opts = this.eligibleEndings()
    this.wait('ending', 'ending', opts)
  }
  private finishEnding(id: string): void {
    this.recordOutcome(id)
    this.ev('ending', { id })
    this.wait('end', null)
  }
  /** 決着・中止・脱落を周回ごとに一度だけ記録する */
  private recordOutcome(result: string) {
    if (this.sc.outcome) return
    this.sc.outcome = result
    this.ev('outcome', { result })
  }

  // ───────────────── 共通: 順位・脱落・予測 ─────────────────
  private rankBy(ids: string[], key: (id: string) => number[], top: string): string[] {
    const r = ids.slice().sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0 })
    if (this.sc.debug?.playerTop && r.includes(top)) { r.splice(r.indexOf(top), 1); r.unshift(top) }
    return r
  }
  private applyResult(stage: string, rank: string[], pass: number, achieved: string[]) {
    this.ev('rank', { stage, rank, pass, achieved })
    rank.forEach((id, k) => { if (k === pass - 1) this.addFear(id, 'nearMiss') })
    for (const id of rank.slice(pass)) this.eliminate(id, stage, rank.indexOf(id) + 1)
    this.sc.lastResult = { stage, rank, pass }
    this.wait(stage + '.result', 'ack', ['ok'])
  }
  private eliminate(id: string, stage: string, rank: number) {
    const a = this.actor(id)
    if (!a.alive) return
    a.alive = false; a.out = { stage, rank }
    this.ev('out', { who: id, stage, rank })
    if (id === PLAYER && !this.sc.playerOut) { this.sc.playerOut = true; this.recordOutcome('OUT') } // R02: 脱落判定を先に保存
  }
  private makePrediction(key: PredKey, target: string) {
    if (this.sc.preds[key]) return // 選択前に1回だけ生成して固定
    const score = predictScore(key, this.trust(PLAYER, target), statsOf(PLAYER)[S.coop], this.sc.hist)
    this.sc.preds[key] = { key, target, score, choice: score > 0, answered: false }
  }
  private answer(key: PredKey, v: boolean) {
    const p = this.sc.preds[key]
    if (p) { p.answered = true; p.actual = v }
    this.sc.hist.push(v ? 1 : -1)
  }

  // ───────────────── 保存 ─────────────────
  snapshot(): string { return JSON.stringify(this.s) }
  static restore(json: string): Game { return new Game(JSON.parse(json)) }
}
