// 本編（完成版）: 主人公＋29人、3日×2戦（第5戦後に決勝）、毎日の自由行動、25結末。
// 規則は docs/rules.md R01〜R09。正本に無い値・手順は docs/implementation.md の F 番号に記録した実装選択。
import { COMP, ENDINGS, PARTICIPANTS, PLAYER, PRED, S, TRUST, VOTE } from '../core/data'
import { Rng } from '../core/rng'
import { band, clamp100, initialFear, invitePriority, majority, voteValue, wantsCall, wantsYes } from '../core/cpu'
import { NONE, UX, UZ } from '../core/dirs'
import { Prediction, PredKey, predictScore, publicView } from '../core/predict'
import { formTeams } from '../core/teams'
import type { Actor, Ev, Inp } from '../core/game'
import { MINIS, MiniCtx, groupSizes } from './minis'
import { EXPLORE_MS, FLOORS, JOBS, FLOOR_MOVE_MS, Floor, POOLS, STOP_ENDINGS, Tx, WIN_ENDINGS, passCount, playerStats, tx } from './meta'

export const STEP = 10
const L36_LEN = 150000, L36_LANE = 700, L36_HALF_W = 11000, CONTACT = 600, SPEED = 2
const L30_N = 7, L30_CELL = 2000
const ALL_IDS = Object.keys(PARTICIPANTS).sort()
const INFILTRATORS = ['P009', 'P031', 'P049', 'P051', 'P069', 'P070']
const playerFirst = (a: string, b: string) => (a === PLAYER ? -1 : b === PLAYER ? 1 : a < b ? -1 : a > b ? 1 : 0)

export interface FullDebug { playerTop?: boolean; noProposal?: boolean; forceVote?: { fear: number; trust: number }; autoPlayer?: boolean; schedule?: string[] }
export interface FullOpts { unlocks?: string[]; debug?: FullDebug }
export interface FState {
  version: 1; run: string; tick: number; rng: number; phase: string; scene: any; actors: Actor[]; inputs: Inp[]
  choices: { key: string; value: string | boolean; tick: number }[]; votes: { step: string; who: string; value: boolean }[]; events: Ev[]; rescueRemaining: number
}
/** 1周の進行表（R02・R08）。'comp:k' は k 番目の競技（0〜4 が第1〜5戦、5 が決勝）。 */
export const STEPS = ['create', 'letter', 'intro', 'comp:0', 'post', 'share', 'ally', 'comp:1', 'vote', 'explore:1',
  'morning:2', 'comp:2', 'vote', 'comp:3', 'vote', 'explore:2', 'morning:3', 'comp:4', 'vote', 'explore:3', 'call', 'comp:5', 'final']

export class FullGame {
  s: FState
  constructor(s: FState) { this.s = s }

  static create(seed: number, run = 'main-' + seed, opts: FullOpts = {}): FullGame {
    const rng = new Rng(seed)
    // R01: 100人から重複なしで29人。乱数消費は人物ID昇順。番号 001〜030 を無作為に割当。
    const roster = rng.shuffle(ALL_IDS.slice()).slice(0, 29).sort()
    const ids = [PLAYER, ...roster]
    const shuffled = rng.shuffle(ids.slice())
    const present = INFILTRATORS.filter(i => roster.includes(i))
    const infiltrators = rng.shuffle(present).slice(0, rng.int(0, Math.min(3, present.length)))
    // R08 抽選: L36固定 → 各枠1種 → 中間0〜2枠を入れ替え種目に置換 → 決勝1種
    let schedule = ['L36', ...[POOLS.s2, POOLS.s3, POOLS.s4, POOLS.s5].map(p => p[rng.int(0, p.length - 1)])]
    const nSwap = rng.int(0, 2), slots = rng.shuffle([1, 2, 3, 4]).slice(0, nSwap), swaps = rng.shuffle(POOLS.swap.slice())
    slots.forEach((sl, i) => { schedule[sl] = swaps[i] })
    schedule.push(POOLS.final[rng.int(0, 1)])
    const debug = __DEBUG__ ? opts.debug : undefined
    if (debug?.schedule) schedule = debug.schedule.slice()
    const actors: Actor[] = ids.map(id => ({
      id, num: shuffled.indexOf(id) + 1, alive: true, fear: id === PLAYER ? 0 : initialFear(id), fearLog: [],
      trust: Object.fromEntries(ids.filter(o => o !== id).map(o => [o, TRUST.initial])),
    }))
    const s: FState = {
      version: 1, run, tick: 0, rng: rng.s, phase: 'create',
      scene: {
        mode: 'main', seed, debug, unlocks: (opts.unlocks ?? []).filter(u => /^M\d\d$/.test(u)).sort(), await: null, options: [], log: [], seq: 0,
        si: -1, schedule, infiltrators, slot: -1, stage: null, flags: {}, hist: [], preds: {}, profile: { job: null, weak: null, boosts: [] }, pstats: Array(15).fill(50),
        grown: [], jointPairs: [], secretPairs: [], promises: [], companion: null, inviter: null, fallen: null, rescued: false,
        ex: null, floorsVisited: [], secretsFound: [], ach: [], playerOut: false, spectate: false, outcome: null, vote: null, lastResult: null, teams: null,
        pending: null, compsSeen: [], wonExtra: false, autoRng: (Math.imul(seed, 0x9e3779b1) ^ 0x2f6b3c1d) >>> 0, // 試験用。LCGの初回値は近い種で似るため攪拌
      },
      actors, inputs: [], choices: [], votes: [], events: [], rescueRemaining: 0,
    }
    const g = new FullGame(s)
    g.ev('start', { seed, numbers: Object.fromEntries(actors.map(a => [a.id, a.num])), schedule })
    g.next()
    return g
  }

  // ── 参照 ──
  get sc() { return this.s.scene }
  get stage() { return this.s.scene.stage }
  actor(id: string) { return this.s.actors.find(a => a.id === id)! }
  order(alive = true) { return this.s.actors.filter(a => !alive || a.alive).sort((a, b) => a.num - b.num).map(a => a.id) }
  byId(alive = true) { return this.s.actors.filter(a => !alive || a.alive).map(a => a.id).sort(playerFirst) }
  cpus(alive = true) { return this.byId(alive).filter(id => id !== PLAYER) }
  /** CPUの判断式で動かす人物（試験用 autoPlayer では本人も含む） */
  ais() { return this.sc.debug?.autoPlayer && this.actor(PLAYER).alive ? this.byId() : this.cpus() }
  numOf(id: string) { return this.actor(id).num }
  stats(id: string) { return id === PLAYER ? this.sc.pstats : PARTICIPANTS[id].stats }
  trust(from: string, to: string) { return this.actor(from).trust[to] ?? TRUST.initial }
  mutual(a: string, b: string) { return Math.min(this.trust(a, b), this.trust(b, a)) }
  addTrust(from: string, to: string, d: number) { const a = this.actor(from); a.trust[to] = clamp100((a.trust[to] ?? TRUST.initial) + d) }
  playerActive() { return this.actor(PLAYER).alive && !this.sc.playerOut }
  get ms(): number { return this.stage?.ms ?? 0 }
  get awaiting() { return this.sc.await as string | null }
  get done() { return ['end', 'spectate.end', 'retry'].includes(this.s.phase) }
  get step_(): string { return STEPS[this.sc.si] ?? '' }
  get day() { const i = this.sc.si; return i < STEPS.indexOf('morning:2') ? 1 : i < STEPS.indexOf('morning:3') ? 2 : 3 }
  get running() { const st = this.stage; return !!st && st.running && this.s.phase === st.id }
  publicPredictions() { return Object.values(this.sc.preds as Record<string, Prediction>).map(p => publicView(p)) }
  has(f: string) { return !!this.sc.flags[f] }
  ev(type: string, data: Record<string, unknown> = {}) { this.s.events.push({ tick: this.s.tick, type, ...data }) }
  note(t: Tx, extra: Record<string, unknown> = {}) { this.ev('note', { ja: t.ja, en: t.en, ...extra }) }
  rng<T>(f: (r: Rng) => T): T { const r = new Rng(this.s.rng); const v = f(r); this.s.rng = r.s; return v }
  private wait(phase: string, key: string | null, options: (string | boolean)[] = []) { this.s.phase = phase; this.sc.await = key; this.sc.options = options }
  private addFear(id: string, kind: 'nearMiss' | 'rescued' | 'loss') {
    const a = this.actor(id)
    if (id === PLAYER || a.fearLog.includes(kind)) return
    a.fearLog.push(kind); a.fear = clamp100(a.fear + VOTE[kind])
  }
  private achieve(id: string) { if (!this.sc.ach.includes(id)) { this.sc.ach.push(id); this.ev('achievement', { id }) } }

  // ── 入力 ──
  push(inp: { type: Inp['type'] | 'pick'; dir?: number; key?: string; value?: string | boolean; ms?: number; who?: string }): boolean {
    if (this.done) return false
    const i: any = { ms: inp.ms ?? this.ms, who: inp.who ?? PLAYER, seq: ++this.sc.seq, type: inp.type, dir: inp.dir, key: inp.key, value: inp.value }
    if (i.type === 'choice' && (this.sc.await !== i.key || !this.sc.options.some((o: unknown) => o === i.value))) return false
    if (i.type !== 'choice' && !this.running) return false
    this.s.inputs.push(i)
    return true
  }
  choose(key: string, value: string | boolean) { const ok = this.push({ type: 'choice', key, value }); if (ok) this.step(); return ok }
  pick(value: string) { return this.push({ type: 'pick', value }) }

  step(): boolean {
    if (this.done) return false
    if (this.sc.await) {
      const k = this.s.inputs.findIndex(i => i.type === 'choice')
      if (k < 0) return false
      const [c] = this.s.inputs.splice(k, 1)
      if (c.key !== this.sc.await || !this.sc.options.some((o: unknown) => o === c.value)) return false
      this.sc.log.push(c)
      this.s.choices.push({ key: c.key!, value: c.value!, tick: this.s.tick })
      this.ev('choice', { key: c.key, value: c.value })
      this.resolve(c.key!, c.value!)
      return false
    }
    if (!this.running) return false
    const st = this.stage, t0 = st.ms, t1 = t0 + STEP
    const due = this.s.inputs.filter(i => i.type !== 'choice' && i.ms < t1)
    this.s.inputs = this.s.inputs.filter(i => !(i.type !== 'choice' && i.ms < t1))
    for (const i of due) { if (i.ms < t0) i.ms = t0; this.sc.log.push(i) }
    due.sort((a, b) => a.ms - b.ms || this.numOf(a.who) - this.numOf(b.who) || a.seq - b.seq)
    const mine = due.filter(i => i.who === PLAYER && this.playerActive())
    if (st.id === 'L36') this.tickL36(t0, t1, mine)
    else if (st.id === 'L30') this.tickL30(t0, t1, mine)
    else if (st.id === 'L31') this.tickL31(t0, t1, mine)
    else this.tickMini(t0, t1, mine)
    this.s.tick++
    return true
  }
  runUntilAwait(maxTicks = 1e6) { let n = 0; while (!this.sc.await && !this.done && n++ < maxTicks) { if (!this.step()) break } return n }

  // ───────────────── 進行 ─────────────────
  private next(): void {
    for (;;) {
      this.sc.si++
      const step = STEPS[this.sc.si]
      if (!step) return
      const sp = this.sc.spectate || !this.playerActive()
      const [kind, arg] = step.split(':')
      if (kind === 'create') { this.sc.pending = 'job'; this.wait('create', 'job', Array.from({ length: 30 }, (_, i) => 'j' + i)); return }
      if (kind === 'letter') { this.wait('letter', 'letter', [true, false]); return }
      if (kind === 'intro') { this.wait('intro', 'ack', ['ok']); return }
      if (kind === 'comp') { this.sc.slot = +arg; return this.toRules() }
      if (kind === 'vote') return this.toVote()
      if (kind === 'final') return this.toFinal()
      if (sp) continue // 観戦中は本人の場面を飛ばす（投票はCPUだけで行う）
      if (kind === 'post') { if (this.sc.letterAccepted) { this.wait('post', 'post', [true, false]); return } continue }
      if (kind === 'share') { if (this.toShare()) return; continue }
      if (kind === 'ally') { if (this.sc.inviter) { this.makePrediction('ally', this.sc.inviter); this.wait('ally', 'ally', [true, false]); return } continue }
      if (kind === 'explore') return this.toExplore(+arg)
      if (kind === 'morning') { if (this.toMorning(+arg)) return; continue }
      if (kind === 'call') return this.toCall()
    }
  }

  private resolve(key: string, v: string | boolean): void {
    const sc = this.sc
    switch (key) {
      case 'job': sc.profile.job = +String(v).slice(1); this.wait('create', 'weak', ['none', ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 14].filter(i => i !== this.jobStat()).map(i => 's' + i)]); return this.applyStats()
      case 'weak': sc.profile.weak = v === 'none' ? null : +String(v).slice(1); this.applyStats(); return this.askBoost()
      case 'boost': if (v !== 'done') sc.profile.boosts.push(+String(v).slice(1)); this.applyStats(); return sc.profile.boosts.length >= 4 || v === 'done' ? this.next() : this.askBoost()
      case 'letter': sc.letterAccepted = v === true; return this.next()
      case 'ack': return this.afterAck()
      case 'rescue': return this.resolveRescue(v === true)
      case 'post': if (v === true) sc.flags.letter = true; this.ev(v ? 'letterPosted' : 'letterKept'); return this.next()
      case 'share': return this.resolveShare(v === true)
      case 'ally': return this.resolveAlly(v === true)
      case 'propose': case 'call': case 'yes': return this.voteStep(key, v === true)
      case 'morning': return this.resolveMorning(String(v))
      case 'act': return this.resolveExplore(String(v))
      case 'extra': return this.resolveExtra(v === true)
      case 'reason': sc.flags.reason = true; sc.reason = v; this.note(tx('理由を記録した。', 'Your reason was recorded.')); return this.offer(['M24'], 'explore')
      case 'callAct': return this.resolveCall(String(v))
      case 'out':
        if (v === 'retry') { this.wait('retry', null); return }
        sc.spectate = true; this.ev('spectate'); return this.afterOut()
      case 'ending': return this.resolveEnding(String(v))
    }
  }
  private jobStat() { return JOBS[this.sc.profile.job].stat }
  private applyStats() { const p = this.sc.profile; if (p.job !== null) this.sc.pstats = playerStats(p.job, p.weak, p.boosts) }
  private askBoost() {
    const p = this.sc.profile
    this.wait('create', 'boost', ['done', ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 14].filter(i => !p.boosts.includes(i)).map(i => 's' + i)])
  }

  // ───────────────── 競技の共通 ─────────────────
  private get compId(): string { return this.sc.schedule[this.sc.slot] }
  private toRules() {
    const id = this.compId
    if (!this.sc.compsSeen.includes(id)) this.sc.compsSeen.push(id)
    this.wait(id + '.rules', 'ack', ['ok'])
  }
  private afterAck(): void {
    const p = this.s.phase
    if (p === 'intro') return this.next()
    if (p.endsWith('.rules')) return this.startComp()
    if (p === 'vote.result') return this.afterVote()
    if (p.endsWith('.result')) {
      if (this.actor(PLAYER).out?.stage === this.compId && !this.sc.spectate) { this.wait('out', 'out', ['spectate', 'retry']); return }
      return this.next()
    }
    if (p === 'note' || p === 'explore.note') return this.backToExplore()
  }
  private afterOut() { this.next() }

  private startComp() {
    const id = this.compId
    this.ev('stageStart', { stage: id, slot: this.sc.slot })
    this.s.inputs = this.s.inputs.filter(i => i.type === 'choice') // 前の競技の未処理入力を持ち越さない
    if (id === 'L36') return this.startL36()
    if (id === 'L30') return this.startL30()
    if (id === 'L31') return this.startL31()
    const def = MINIS[id]
    const ids = this.order()
    let teams: string[][] = []
    if (def.sizes) {
      const comp = this.sc.companion && this.actor(this.sc.companion).alive && this.playerActive() ? this.sc.companion : null
      const res = this.rng(r => formTeams({ survivors: ids, trust: (a, b) => this.trust(a, b), playerInviter: comp, playerAccepted: !!comp, sizes: def.sizes!(ids.length) }, r))
      teams = res.teams
      for (const [a, b] of res.refusals.slice(0, 2)) this.ev('say', { who: b, when: 'refuse', to: a })
      this.sc.teams = teams; this.ev('teams', { teams })
    }
    this.sc.stage = { id, ms: 0, end: COMP[id].seconds * 1000, running: true, ids, teams, d: null }
    this.stage.d = def.start(this.ctx())
    this.wait(id, null)
  }
  ctx(): MiniCtx {
    const st = this.stage
    return {
      ids: st.ids, player: this.playerActive() && !this.sc.debug?.autoPlayer, num: id => this.numOf(id), stats: id => this.stats(id),
      rng: f => this.rng(f), teams: st.teams ?? [], ev: (t, d) => this.ev(t, d ?? {}),
    }
  }
  private tickMini(t0: number, t1: number, due: Inp[]) {
    const st = this.stage, def = MINIS[st.id]
    def.tick(this.ctx(), st.d, t0, t1, due as any)
    st.ms = t1
    if (t1 >= st.end || st.d.done) this.endMini()
  }
  idle(): boolean {
    const st = this.stage
    if (!st || !this.running) return false
    if (!this.playerActive() || this.sc.spectate || this.sc.debug?.autoPlayer || !st.ids.includes(PLAYER)) return true
    if (st.id === 'L36') { const a = st.actors[PLAYER]; return a.finished || a.frozen }
    if (st.id === 'L30' || st.id === 'L31') return false
    return MINIS[st.id].idle?.(this.ctx(), st.d, st.ms) ?? false
  }
  private endMini() {
    const st = this.stage, def = MINIS[st.id]
    st.running = false
    const res = def.result(this.ctx(), st.d)
    if (this.sc.debug?.autoPlayer && res[PLAYER]) res[PLAYER] = this.autoResult(st.id, res)
    const base = this.isBase(st.id)
    const rank = this.rankBy(st.ids as string[], (id: string) => [base ? (res[id].ok ? 0 : 1) : 0, ...res[id].key, this.numOf(id)])
    const achieved = (st.ids as string[]).filter(id => res[id].ok)
    // R06: 協力成功で相互+15（重複不可）。班で達成した組。
    if (st.teams?.length) for (const tm of st.teams as string[][]) if (res[tm[0]]?.ok) this.joint(tm)
    if (st.id === 'L07' && res[PLAYER] && -res[PLAYER].key[1] >= 30) this.achieve('A04')
    if (st.id === 'L13' && res[PLAYER]?.note?.startsWith('111')) this.achieve('A05')
    if (st.id === 'L18' && res[PLAYER] && -res[PLAYER].key[1] >= 10) this.achieve('A06')
    this.ev('stageEnd', { stage: st.id, achieved: achieved.length })
    this.applyResult(rank, achieved.length, res)
  }
  private isBase(id: string) { return ['L32', 'L03', 'L05', 'L06', 'L07', 'L33', 'L12', 'L13', 'L18', 'L19', 'L20', 'L22', 'L23'].includes(id) }
  /** 試験用: 本人をCPUと同じ確率で扱う（別系列の乱数。製品では使わない） */
  private autoResult(id: string, res: Record<string, any>) {
    const r = new Rng(this.sc.autoRng); const q = COMP[id].cpu, b = band(this.stats(PLAYER)[COMP[id].skill])
    const ok = r.next() < q.success[b]
    const pool = Object.keys(res).filter(k => k !== PLAYER && res[k].ok === ok)
    const pick = pool.length ? res[pool[r.int(0, pool.length - 1)]] : res[Object.keys(res).find(k => k !== PLAYER)!]
    this.sc.autoRng = r.s
    return { ...pick, key: [...pick.key] }
  }
  private joint(tm: string[]) {
    for (const a of tm) for (const b of tm) {
      if (a >= b) continue
      const k = [a, b].sort().join('-')
      if (this.sc.jointPairs.includes(k)) continue
      this.sc.jointPairs.push(k); this.addTrust(a, b, TRUST.joint); this.addTrust(b, a, TRUST.joint)
    }
  }
  private rankBy(ids: string[], key: (id: string) => number[]): string[] {
    const r = ids.slice().sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0 })
    if (this.sc.debug?.playerTop && r.includes(PLAYER)) { r.splice(r.indexOf(PLAYER), 1); r.unshift(PLAYER) }
    return r
  }
  private applyResult(rank: string[], achievers: number, res: Record<string, any> = {}) {
    const slot = this.sc.slot, id = this.compId
    const pass = passCount(slot, id, rank.length, achievers)
    this.ev('rank', { stage: id, rank, pass, achievers })
    rank.forEach((x, k) => { if (k === pass - 1) this.addFear(x, 'nearMiss') })
    const before = rank.slice()
    for (const x of rank.slice(pass)) this.eliminate(x, id, rank.indexOf(x) + 1)
    // C03: 同盟相手（同じ班・同行者）の脱落で loss
    for (const tm of (this.stage.teams ?? []) as string[][]) if (tm.some(x => !this.actor(x).alive)) for (const x of tm) if (this.actor(x).alive) this.addFear(x, 'loss')
    if (this.playerActive() && rank.includes(PLAYER)) {
      this.achieve('A01')
      if (slot === 0 && rank[0] === PLAYER) this.achieve('A02')
      if (slot === 4) this.sc.flags.after5 = true
      const sk = COMP[id].skill, key = this.day + ':' + sk // 成功した技能は1日1回+1（PDF A章）
      if ((res[PLAYER]?.ok ?? true) && !this.sc.grown.includes(key) && this.sc.pstats[sk] < 100) { this.sc.grown.push(key); this.sc.pstats[sk]++ }
    }
    this.sc.lastResult = { stage: id, rank: before, pass }
    this.wait(id + '.result', 'ack', ['ok'])
  }
  private eliminate(id: string, stage: string, rank: number) {
    const a = this.actor(id)
    if (!a.alive) return
    a.alive = false; a.out = { stage, rank }
    this.ev('out', { who: id, stage, rank })
    if (id === PLAYER && !this.sc.playerOut) { this.sc.playerOut = true; this.recordOutcome('OUT') }
  }

  // ───────────────── L36（試作と同じ判定。30人用にレーン幅を調整） ─────────────────
  private startL36() {
    const actors: Record<string, any> = {}
    const ids = this.order(), n = ids.length
    ids.forEach((id, k) => { actors[id] = { x: Math.round((k - (n - 1) / 2) * L36_LANE), z: 0, dir: NONE, lockUntil: 0, frozen: false, frozenAt: null, finished: false, finishMs: null, signalErr: 0, slowUntil: 0 } })
    const plan: Record<string, { ms: number; dir: number }[]> = {}
    this.rng(r => {
      for (const id of this.ais()) {
        const c = this.params('L36', id)
        const blocks = Array.from({ length: 6 }, () => ({ ok: r.next() < c.p, d: r.int(c.dmin, c.dmax) }))
        const ev: { ms: number; dir: number }[] = []
        for (let k = 0; k < 18; k++) { const gs = k * 10000, rs = gs + 5000, b = blocks[Math.floor(k / 3)]; ev.push({ ms: gs, dir: 0 }); ev.push({ ms: b.ok || k % 3 !== 2 ? rs - b.d : rs + b.d, dir: NONE }) }
        plan[id] = ev
      }
    })
    this.sc.stage = { id: 'L36', ms: 0, end: COMP.L36.seconds * 1000, running: true, ids, actors, plan, rescueAsked: false }
    this.wait('L36', null)
  }
  params(comp: string, id: string) { const c = COMP[comp], b = band(this.stats(id)[c.skill]); return { p: c.cpu.success[b], dmin: c.cpu.delayMs[b][0], dmax: c.cpu.delayMs[b][1] } }
  static l36Signal(ms: number) { const m = ms % 10000; return { red: m >= 5000, k: Math.floor(ms / 10000), left: m >= 5000 ? 10000 - m : 5000 - m } }
  private tickL36(t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    const changes: Record<string, { ms: number; dir: number }[]> = {}
    for (const i of due) if (i.type === 'move') (changes[i.who] ??= []).push({ ms: i.ms, dir: i.dir ?? NONE })
    for (const id of Object.keys(st.plan)) {
      const pl = st.plan[id] as { ms: number; dir: number }[]
      while (pl.length && pl[0].ms < t1) { const e = pl.shift()!; (changes[id] ??= []).push({ ms: Math.max(t0, e.ms), dir: e.dir }) }
    }
    for (const id of st.ids) {
      if (!this.actor(id).alive) continue
      const a = st.actors[id]; let cur = t0
      for (const c of (changes[id] ?? []).sort((x, y) => x.ms - y.ms)) { this.moveL36(id, a, cur, c.ms, a.dir); a.dir = c.dir; cur = c.ms }
      this.moveL36(id, a, cur, t1, a.dir)
    }
    const ids = st.ids.filter((id: string) => !st.actors[id].finished)
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = st.actors[ids[i]], b = st.actors[ids[j]]
      const dx = b.x - a.x, dz = b.z - a.z
      if (Math.abs(dz) < CONTACT && Math.abs(dx) < CONTACT) {
        const push = Math.ceil((CONTACT - Math.abs(dx)) / 2), sg = dx >= 0 ? 1 : -1
        a.x = Math.max(-L36_HALF_W, Math.min(L36_HALF_W, a.x - sg * push)); b.x = Math.max(-L36_HALF_W, Math.min(L36_HALF_W, b.x + sg * push))
        a.slowUntil = b.slowUntil = t1 + 500
      }
    }
    st.ms = t1
    const pl = st.actors[PLAYER]
    this.s.rescueRemaining = pl ? Math.max(0, pl.lockUntil - t1) : 0
    if (t1 === 10000 && !st.rescueAsked) {
      st.rescueAsked = true
      if (this.playerActive() && st.ids.includes(PLAYER)) {
        const p = st.actors[PLAYER]
        const cands = st.ids.filter((id: string) => id !== PLAYER && !st.actors[id].finished)
        const d2 = (id: string) => (st.actors[id].x - p.x) ** 2 + (st.actors[id].z - p.z) ** 2
        cands.sort((x: string, y: string) => d2(x) - d2(y) || this.numOf(x) - this.numOf(y))
        const f = cands[0]
        this.sc.fallen = f
        st.actors[f].lockUntil = t1 + PRED.rescueMs
        this.ev('fall', { who: f, ms: t1 })
        this.makePrediction('rescue', f)
        if (this.sc.debug?.autoPlayer) { this.resolveRescue(new Rng(this.sc.autoRng).next() < 0.5); return }
        this.wait('L36', 'rescue', [true, false])
        return
      }
    }
    const runners = st.ids.filter((id: string) => !st.actors[id].finished && !st.actors[id].frozen)
    if (t1 >= st.end || runners.length === 0) this.endL36()
  }
  private moveL36(id: string, a: any, from: number, to: number, dir: number) {
    if (to <= from || dir < 0 || a.finished || a.frozen) return
    from = Math.max(from, a.lockUntil)
    if (to <= from) return
    let vt: number | null = null
    for (let k = Math.floor(from / 10000) - 1; k <= Math.floor(to / 10000); k++) {
      if (k < 0) continue
      const rs = k * 10000 + 5000, re = rs + 5000
      if (from < re && to > rs) a.signalErr += Math.min(to, re) - Math.max(from, rs)
      if (vt === null && from < re && to > rs + 250) vt = Math.max(from, rs + 250)
    }
    const end = vt ?? to, h = end - from, slow = a.slowUntil > from ? 2 : 1
    const vz = SPEED * UZ[dir] / slow, need = L36_LEN - a.z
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
    const st = this.stage, f = this.sc.fallen
    this.answer('rescue', rescue)
    this.sc.rescued = rescue
    if (rescue) {
      this.sc.flags.rescued = true
      st.actors[PLAYER].lockUntil = st.ms + PRED.rescueMs
      this.s.rescueRemaining = PRED.rescueMs
      this.addTrust(f, PLAYER, TRUST.rescue)
      this.addFear(f, 'rescued')
      this.ev('rescue', { who: f }); this.ev('say', { who: f, when: 'rescued' })
      this.achieve('A07')
    } else this.ev('pass', { who: f })
    this.wait('L36', null)
  }
  private endL36(): void {
    const st = this.stage, A = st.actors
    st.running = false
    const fin = st.ids.filter((id: string) => A[id].finished)
    const rank = this.rankBy(st.ids, id => [A[id].finished ? 0 : 1, A[id].finished ? A[id].finishMs : -A[id].z, A[id].signalErr, this.numOf(id)])
    this.ev('stageEnd', { stage: 'L36', finishers: fin.length })
    const me = A[PLAYER]
    if (me && me.finished && !me.frozen && this.playerActive()) this.achieve('A03')
    this.applyResult(rank, fin.length)
  }

  // ───────────────── 1日目: 投函・共有・同盟 ─────────────────
  private toShare(): boolean {
    const alive = this.cpus(), f = this.sc.fallen
    let inv: string | null = null
    if (this.sc.rescued && f && alive.includes(f)) inv = f
    else inv = alive.filter(id => id !== f).sort((a, b) => this.trust(b, PLAYER) - this.trust(a, PLAYER) || this.numOf(a) - this.numOf(b))[0] ?? null
    this.sc.inviter = inv
    if (!inv) return false
    this.makePrediction('share', inv)
    this.wait('share', 'share', [true, false])
    return true
  }
  private resolveShare(v: boolean) {
    const t = this.sc.inviter
    this.answer('share', v)
    if (v) { this.addTrust(t, PLAYER, TRUST.secret); this.addTrust(PLAYER, t, TRUST.secret) }
    this.ev(v ? 'share' : 'noShare', { who: t })
    this.ev('say', { who: t, when: 'invite' })
    this.next()
  }
  private resolveAlly(v: boolean) {
    this.answer('ally', v)
    if (v) { this.sc.companion = this.sc.inviter; this.achieve('A08') }
    this.ev(v ? 'ally' : 'noAlly', { who: this.sc.inviter })
    this.next()
  }

  // ───────────────── 中止投票（R07: 本編は第2戦以降の各結果直後） ─────────────────
  private toVote(): void {
    this.sc.vote = { proposer: null, calls: [], yes: [], passed: false, held: false }
    if (this.sc.debug?.noProposal) return this.next()
    if (this.playerActive() && !this.sc.debug?.autoPlayer) { this.wait('vote', 'propose', [true, false]); return }
    this.voteStep('propose', false)
  }
  private voteVal(id: string, proposer: string) {
    const fv = this.sc.debug?.forceVote
    return voteValue(fv ? fv.fear : this.actor(id).fear, fv ? fv.trust : this.trust(id, proposer), this.stats(id)[S.ambition])
  }
  private voteStep(step: string, v: boolean): void {
    const vt = this.sc.vote, members = this.order(), n = members.length
    const human = this.playerActive() && !this.sc.debug?.autoPlayer
    if (step === 'propose') {
      if (v) vt.proposer = PLAYER
      else for (const id of members) { // CPUの提案は試作と同じ仮の式（I08）
        if (id === PLAYER) continue
        const others = members.filter(o => o !== id)
        const avg = Math.trunc(others.reduce((s, o) => s + this.trust(id, o), 0) / others.length)
        const fear = this.sc.debug?.forceVote?.fear ?? this.actor(id).fear
        if (wantsCall(voteValue(fear, avg, this.stats(id)[S.ambition]))) { vt.proposer = id; break }
      }
      if (!vt.proposer) { this.ev('noVote'); return this.next() }
      vt.held = true
      this.ev('proposal', { who: vt.proposer })
      vt.calls = [vt.proposer]
      for (const id of members) if (id !== PLAYER && id !== vt.proposer && wantsCall(this.voteVal(id, vt.proposer))) vt.calls.push(id)
      if (human && vt.proposer !== PLAYER) { this.wait('vote', 'call', [true, false]); return }
      return this.voteStep('call.done', false)
    }
    if (step === 'call') { if (v) vt.calls.push(PLAYER); return this.voteStep('call.done', false) }
    if (step === 'call.done') {
      for (const id of members) this.s.votes.push({ step: 'call', who: id, value: vt.calls.includes(id) })
      vt.callPassed = majority(vt.calls.length, n)
      this.ev('callResult', { count: vt.calls.length, n, passed: vt.callPassed })
      if (!vt.callPassed) { this.wait('vote.result', 'ack', ['ok']); return }
      vt.yes = members.filter(id => id !== PLAYER && (id === vt.proposer || wantsYes(this.voteVal(id, vt.proposer))))
      if (human) { this.wait('vote', 'yes', [true, false]); return }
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
      if (this.playerActive()) return this.offer(STOP_ENDINGS, 'stop')
      this.ev('spectateEnd', { result: 'M08' }); this.wait('spectate.end', null); return
    }
    this.next()
  }

  // ───────────────── 朝: 約束の履行・秘密・署名（R06: 2日目の競技前） ─────────────────
  private morningOptions(): string[] {
    const o: string[] = []
    for (const p of this.sc.promises) if (p.state === 'open' && this.actor(p.with).alive) o.push('keep:' + p.with, 'break:' + p.with)
    if (!o.length) o.push('go')
    return o
  }
  private toMorning(day: number): boolean {
    // 退場した相手との約束は履行も違反も記録しない（退場者は復活させない）
    for (const p of this.sc.promises) if (p.state === 'open' && !this.actor(p.with).alive) p.state = 'void'
    const o = this.morningOptions()
    if (o.length === 1 && o[0] === 'go') { this.ev('morning', { day }); return false }
    this.wait('morning', 'morning', o)
    return true
  }
  private resolveMorning(v: string) {
    const [k, id] = v.split(':')
    const p = this.sc.promises.find((x: any) => x.with === id && x.state === 'open')
    if (k === 'keep' && p) {
      p.state = 'kept'; this.addTrust(id, PLAYER, TRUST.promise); this.addTrust(PLAYER, id, TRUST.promise)
      this.sc.flags.fulfilled = true; this.achieve('A09')
      if (this.sc.promises.filter((x: any) => x.state === 'kept').length >= 2) this.sc.flags.twoPromises = true
      this.ev('promiseKept', { who: id }); this.ev('say', { who: id, when: 'invite' })
    }
    if (k === 'break' && p) { p.state = 'broken'; this.addTrust(id, PLAYER, TRUST.breakPromise); this.sc.flags.breach = true; this.ev('promiseBroken', { who: id }) }
    const o = this.morningOptions()
    if (o.length === 1 && o[0] === 'go') return this.next()
    this.wait('morning', 'morning', o)
  }

  // ───────────────── 自由行動（R08: 毎日600秒。F03〜F11） ─────────────────
  private toExplore(day: number) {
    this.sc.ex = { day, left: EXPLORE_MS, floor: '3F' as Floor, promisedToday: false, room031: false }
    this.visit('3F')
    if (day === 1) this.note(tx('夕食。最初の目撃者が声を掛けてきた。「さっきの競技、見ていたよ」', 'Dinner. The first witness speaks to you: “I saw you out there.”'))
    if (day === 2) this.note(tx('食堂で、別々に聞いた噂が食い違っている。', 'In the dining hall, the rumors you heard don’t match.'))
    if (day === 3) this.note(tx('最後の食事。23時31分に何かが起きるという。', 'The last meal. Something is said to happen at 23:31.'))
    this.backToExplore()
  }
  private visit(f: Floor) {
    const sc = this.sc
    if (!sc.floorsVisited.includes(f)) sc.floorsVisited.push(f)
    if (f === 'B1') this.achieve('A13')
    if (['6F', '5F', '4F', '3F', '2F', '1F', 'B1', 'B2', 'B3'].every(x => sc.floorsVisited.includes(x))) this.achieve('A16')
  }
  private secret(id: string) { if (!this.sc.secretsFound.includes(id)) { this.sc.secretsFound.push(id); if (this.sc.secretsFound.length >= 3) this.achieve('A18') } }
  /** 協力候補: 現役から良心＋忠誠−警戒の最大者（同点は番号順）と同行者（R06） */
  coopCandidates(): string[] {
    const alive = this.cpus()
    const v = (id: string) => { const s = this.stats(id); return s[S.conscience] + s[S.loyalty] - s[S.caution] }
    const best = alive.slice().sort((a, b) => v(b) - v(a) || this.numOf(a) - this.numOf(b))[0]
    const out = [this.sc.companion, best, this.sc.inviter].filter((x, i, a) => x && alive.includes(x) && a.indexOf(x) === i) as string[]
    return out
  }
  canEnter(f: Floor): boolean {
    const sc = this.sc
    switch (f) {
      case 'RF': return false
      case '6F': return this.day === 3 && this.has('after5')
      case '5F': return this.has('E02') // 02で5Fへ（PDF M章 TRUE END の経路）
      case 'B3': return this.has('E04') // 04でB3へ
      case 'B4': return this.has('map') || (this.has('E01') && this.has('E04') && this.has('after5'))
      default: return !!sc
    }
  }
  /** 現在地で選べる行動と所要時間（ms） */
  exActions(): { v: string; cost: number }[] {
    const sc = this.sc, ex = sc.ex, f = ex.floor as Floor, day = ex.day, out: { v: string; cost: number }[] = []
    const i = FLOORS.indexOf(f)
    const add = (v: string, cost: number, ok = true) => { if (ok && ex.left >= cost) out.push({ v, cost }) }
    const look = (e: string, cost = 60000, ok = true) => add('look:' + e, cost, ok && !this.has(e))
    if (f === '3F') {
      look('E01')
      for (const id of this.coopCandidates()) {
        const pk = [PLAYER, id].sort().join('-')
        add('joint:' + id, 120000, !sc.jointPairs.includes(pk))
        add('promise:' + id, 60000, sc.jointPairs.includes(pk) && !ex.promisedToday && !sc.promises.some((p: any) => p.with === id && p.state === 'open') && day < 3)
        add('secret:' + id, 60000, this.mutual(PLAYER, id) >= 60 && !sc.secretPairs.includes(pk))
        add('sign:' + id, 60000, day >= 2 && this.mutual(PLAYER, id) >= TRUST.sign && !this.has('signed'))
      }
    }
    if (f === '2F') { look('E07', 120000); add('query', 60000, this.has('E07')); add('rumor', 60000, day === 2 && !sc.rumor); add('verify', 60000, sc.rumor === 'heard') }
    if (f === '1F') {
      add('staffexit', 0, this.has('staffHelp')); add('mediate', 60000, day === 2 && !sc.mediated)
      // 決勝前夜の密告（TRUST.betray の本人側の行動。F46）。対象は現役の全員（この時点で決勝進出者）
      if (day === 3) for (const id of this.cpus()) add('betray:' + id, 60000, !(sc.betrayed ?? []).includes(id))
    }
    if (f === 'B1') { add('passage', 60000, this.has('map')); add('lost', 60000, day === 1 && !sc.staffMet); add('consult', 120000, day >= 2 && !!sc.staffMet && !this.has('staffHelp')); add('map', 120000, !this.has('map')); look('E06') }
    if (f === 'B2') { look('E02'); look('E03'); add('minutes', 180000, this.has('E02') && this.has('E03')); look('E08', 60000, sc.unlocks.includes('M11')); add('zero', 60000, this.has('E03') && this.has('E08')) }
    if (f === '5F') look('E04')
    if (f === 'B3') { look('E05'); add('replay', 60000, this.has('E05') && !!sc.preds.extra?.answered); add('persona', 60000, this.has('E05') && this.has('E07') && this.has('E09')) }
    if (f === 'B4') {
      add('passage', 60000, this.has('map')) // 非常通路で B1 へ戻る（F47）
      add('exit:alone', 0, this.has('map'))
      add('exit:partner', 0, this.has('map') && !!sc.companion && this.actor(sc.companion).alive && !ex.partnerRefused) // 断られたらその夜は出さない
      const canRoom = this.has('E01') && this.has('E04') && this.has('after5')
      add('room031', 60000, canRoom && !ex.room031)
      if (ex.room031) { look('E09', 60000, sc.unlocks.includes('M14')); add('stop031', 60000, this.has('E05') && this.has('E09')); add('ledger', 60000, this.has('E04') && this.has('E06') && this.has('E08')); add('return', 60000, true) }
    }
    if (f === '6F') add('mask', 60000)
    if (i > 0 && this.canEnter(FLOORS[i - 1])) add('up', FLOOR_MOVE_MS)
    if (i < FLOORS.length - 1 && this.canEnter(FLOORS[i + 1])) add('down', FLOOR_MOVE_MS)
    out.push({ v: 'end', cost: 0 })
    return out
  }
  private backToExplore() {
    if (this.sc.ex.left <= 0) return this.endExplore()
    this.wait('explore', 'act', this.exActions().map(a => a.v))
  }
  private endExplore() {
    const ex = this.sc.ex
    if (ex.left <= 0) this.achieve('A15')
    this.ev('exploreEnd', { day: ex.day })
    if (ex.day === 1) this.note(tx('深夜、放送が入る。「031、点呼に応答せよ」', 'Late at night, a broadcast: “031, answer roll call.”'))
    this.sc.ex = null
    this.next()
  }
  private spend(ms: number) { this.sc.ex.left = Math.max(0, this.sc.ex.left - ms) }
  private resolveExplore(v: string) {
    const sc = this.sc, ex = sc.ex
    const act = this.exActions().find(a => a.v === v)
    if (!act) return this.backToExplore()
    if (v === 'end') return this.endExplore()
    this.spend(act.cost)
    const [k, arg] = v.split(':')
    const pk = arg ? [PLAYER, arg].sort().join('-') : ''
    switch (k) {
      case 'up': case 'down': { const f = FLOORS[FLOORS.indexOf(ex.floor) + (k === 'up' ? -1 : 1)]; ex.floor = f; ex.room031 = false; this.visit(f); if (f === 'B4') this.secret('passage'); break }
      case 'look': return this.lookEvidence(arg)
      case 'joint': {
        const s = this.stats(arg)
        if (invitePriority(this.trust(arg, PLAYER), PLAYER) >= 60) {
          if (s[S.caution] >= 60) this.note(tx('相手は条件を確かめてから応じた。「記録は二人で照合する。それでいい？」', 'They set a condition first: “We check the records together. Deal?”'), { who: arg })
          sc.jointPairs.push(pk); this.addTrust(arg, PLAYER, TRUST.joint); this.addTrust(PLAYER, arg, TRUST.joint)
          this.ev('jointInvestigation', { who: arg }); this.ev('say', { who: arg, when: 'invite' })
        } else this.ev('say', { who: arg, when: 'refuse' })
        break
      }
      case 'passage': { const to = ex.floor === 'B1' ? 'B4' : 'B1'; ex.floor = to; ex.room031 = false; this.visit(to); if (to === 'B4') this.secret('passage'); break }
      case 'betray': (sc.betrayed ??= []).push(arg); this.addTrust(arg, PLAYER, TRUST.betray); this.ev('betray', { who: arg }); this.note(tx('投票所で、相手の秘密を名指しで告げた。', 'At the ballot room you named their secret out loud.'), { who: arg }); break
      case 'promise': sc.promises.push({ with: arg, day: ex.day, state: 'open' }); ex.promisedToday = true; this.ev('promise', { who: arg }); break
      case 'secret': sc.secretPairs.push(pk); this.addTrust(arg, PLAYER, TRUST.secret); this.addTrust(PLAYER, arg, TRUST.secret); this.ev('secretShared', { who: arg }); break
      case 'sign': sc.flags.signed = true; sc.signedWith = arg; this.ev('signed', { who: arg }); break
      case 'query': return this.offer(['M15'], 'explore')
      case 'rumor': sc.rumor = 'heard'; this.note(tx('「昨夜、誰かがB1の扉を開けた」という噂と「誰も出ていない」という噂。', 'One rumor says someone opened the B1 door last night; another says no one left.')); break
      case 'verify': sc.rumor = 'checked'; this.achieve('A11'); this.note(tx('目撃者に確かめた。伝言の途中で時刻が入れ替わっていただけだった。誤りを皆に伝えた。', 'You checked with the witness: the times had been swapped in passing. You corrected it for everyone.')); break
      case 'mediate': sc.mediated = true; this.achieve('A10'); this.note(tx('広場で言い争う二人の間に入り、互いの記録を見せ合わせた。', 'You stepped between two people arguing in the plaza and had them compare records.')); break
      case 'lost': sc.staffMet = true; this.note(tx('倉庫で落とし物を拾い、当直職員に返した。「……少し、話を聞いてくれないか」', 'You found a lost item and returned it to the night staffer. “...Would you hear me out?”')); break
      case 'consult': sc.flags.staffHelp = true; this.note(tx('当直職員の相談を最後まで聞いた。職員用扉の前で同行の許可が出る。', 'You heard the staffer out. They will escort you through the staff door.')); break
      case 'map': sc.flags.map = true; this.secret('map'); this.note(tx('設備室で非常通路の地図の一部を見つけた。B4へ降りられる。', 'In the utility room you found part of a map of the emergency passage. You can reach B4.')); break
      case 'minutes': sc.flags.minutesRead = true; return this.offer(['M12'], 'explore')
      case 'zero': return this.offer(['M23'], 'explore')
      case 'replay': return this.offer(['M14'], 'explore')
      case 'persona': return this.offer(['M22'], 'explore')
      case 'staffexit': return this.offer(['M09'], 'explore')
      case 'exit': {
        if (arg === 'alone') { sc.flags.alone = true; return this.offer(['M06'], 'explore') }
        const c = sc.companion, t = this.trust(c, PLAYER)
        if (t >= 70) { sc.flags.partner70 = true; sc.flags.consent = true; this.ev('say', { who: c, when: 'invite' }); return this.offer(['M07'], 'explore') }
        ex.partnerRefused = true; this.ev('say', { who: c, when: 'refuse' }); this.note(tx('同行者は首を横に振った。', 'Your companion shakes their head.'))
        break
      }
      case 'room031': ex.room031 = true; this.secret('room031'); this.note(tx('031の部屋。空のロッカーと同じ番号の札が壁に掛かっている。', 'Room 031. A tag with the same number as the empty locker hangs on the wall.')); break
      case 'stop031': sc.flags.both031 = true; return this.offer(['M19'], 'explore')
      case 'ledger': return this.offer(['M21'], 'explore')
      case 'return': return this.offer(['M25'], 'explore')
      case 'mask': if (this.has('E02') && this.has('E03') && this.has('E04')) return this.offer(['M13'], 'explore'); this.note(tx('主催者は黙っている。資料が足りない。', 'The organizer stays silent. You don’t have enough evidence.')); break
    }
    this.backToExplore()
  }
  private lookEvidence(e: string) {
    this.sc.flags[e] = true
    this.ev('evidence', { id: e })
    if (['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09'].filter(x => this.has(x)).length >= 3) this.achieve('A14')
    if (e === 'E08') this.secret('archive')
    if (e === 'E05') {
      // M24: 証拠05の後に追加の質問。予測は選択前に生成して封印（R05）
      const t = this.sc.companion && this.actor(this.sc.companion).alive ? this.sc.companion : this.cpus().sort((a, b) => this.trust(PLAYER, b) - this.trust(PLAYER, a) || this.numOf(a) - this.numOf(b))[0]
      this.sc.extraTarget = t
      this.makePrediction('extra', t)
      this.wait('explore.extra', 'extra', [true, false]); return
    }
    this.backToExplore()
  }
  private resolveExtra(v: boolean) {
    const p = this.sc.preds.extra as Prediction
    this.answer('extra', v)
    if (p.choice !== v) {
      this.sc.flags.diverged = true
      this.note(tx('記録の予測は、あなたの選択と違っていた。', 'The record’s prediction did not match your choice.'))
      this.wait('explore.reason', 'reason', ['r0', 'r1', 'r2']); return
    }
    this.note(tx('記録の予測どおりの選択だった。', 'Your choice matched the record’s prediction.'))
    this.backToExplore()
  }

  // ───────────────── 3日目 23時31分の通信 ─────────────────
  callOptions(): string[] {
    const o = ['talk']
    if (this.has('E01') && this.has('E02') && this.has('E04')) o.push('reply')
    if (this.has('E01') && this.has('E04')) o.push('anon')
    if (this.has('E03')) o.push('present03')
    if (this.has('E02') && this.has('E03') && this.has('E05')) o.push('accuse')
    o.push('final')
    return o
  }
  private toCall() { this.achieve('A17'); this.ev('call0331'); this.wait('call', 'callAct', this.callOptions()) }
  private resolveCall(v: string) {
    if (v === 'talk') { this.note(tx('031「あの空欄を作ったのは私だ。そこに、勝者が置き去りにした名前を書きたかった。」', '031: “I made that blank. I wanted to write the names the winners left behind.”')); this.wait('call', 'callAct', this.callOptions().filter(x => x !== 'talk')); return }
    if (v === 'reply') return this.offer(['M11'], 'call')
    if (v === 'anon') return this.offer(['M10'], 'call')
    if (v === 'present03') { this.sc.flags.finalCall = true; return this.offer(['M17'], 'call') }
    if (v === 'accuse') return this.offer(['M20'], 'call')
    return this.next()
  }

  // ───────────────── 決勝 L30（完成版: 判定間隔 180÷(N−1) 秒） ─────────────────
  static cellOf(x: number, z: number) { const cx = Math.max(0, Math.min(L30_N - 1, Math.floor(x / L30_CELL))), cz = Math.max(0, Math.min(L30_N - 1, Math.floor(z / L30_CELL))); return cz * L30_N + cx }
  static cellCenter(c: number) { return { x: (c % L30_N) * L30_CELL + L30_CELL / 2, z: Math.floor(c / L30_N) * L30_CELL + L30_CELL / 2 } }
  private enterFinal() {
    const fin = this.order()
    const others = fin.filter(id => id !== PLAYER)
    if (this.playerActive()) this.sc.flags.isolated = others.length > 0 && others.every(id => this.trust(id, PLAYER) < 30)
  }
  private startL30() {
    this.enterFinal()
    const grid: (string | null)[] = Array(L30_N * L30_N).fill(null)
    const starts = [0, L30_N - 1, L30_N * (L30_N - 1), L30_N * L30_N - 1, 24]
    const actors: Record<string, any> = {}, cum: Record<string, number> = {}
    const ids = this.order()
    ids.forEach((id, k) => { const c = FullGame.cellCenter(starts[k % 5]); actors[id] = { x: c.x, z: c.z, dir: NONE, target: null, pending: null }; grid[starts[k % 5]] = id; cum[id] = 1 })
    const interval = Math.floor(180000 / Math.max(1, ids.length - 1))
    this.sc.stage = { id: 'L30', ms: 0, end: 180000, running: true, ids, grid, cum, actors, elim: [], extra: null, interval }
    this.wait('L30', null)
    if (ids.length <= 1) this.endFinal()
  }
  counts() { const st = this.stage, c: Record<string, number> = {}; for (const id of this.order()) c[id] = 0; for (const o of st.grid) if (o && o in c) c[o]++; return c }
  private l30Decide(id: string, success: boolean): number | null {
    const st = this.stage, a = st.actors[id], here = FullGame.cellOf(a.x, a.z)
    const ok = (c: number) => success ? st.grid[c] !== null && st.grid[c] !== id && c !== here : (st.grid[c] === id || st.grid[c] === null)
    let best: number | null = null, bd = Infinity
    const pick = (f: (c: number) => boolean) => { for (let c = 0; c < 49; c++) { if (!f(c)) continue; const cc = FullGame.cellCenter(c), d = (cc.x - a.x) ** 2 + (cc.z - a.z) ** 2; if (d < bd) { bd = d; best = c } } }
    pick(ok); if (best === null) pick(c => c !== here)
    return best
  }
  static steer(a: { x: number; z: number }, c: number): number {
    const t = FullGame.cellCenter(c), dx = t.x - a.x, dz = t.z - a.z
    if (dx * dx + dz * dz < 300 * 300) return NONE
    let best = 0, bv = -Infinity
    for (let d = 0; d < 16; d++) { const v = dx * UX[d] + dz * UZ[d]; if (v > bv) { bv = v; best = d } }
    return best
  }
  private tickL30(t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    if (st.extra) return this.tickExtra(t0, t1, due)
    if (t0 % 15000 === 0 && t0 < st.end) this.rng(r => { for (const id of this.ais()) { const c = this.params('L30', id), ok = r.next() < c.p, d = r.int(c.dmin, c.dmax); st.actors[id].pending = { ms: t0 + d, ok } } })
    const changes: Record<string, { ms: number; dir: number }[]> = {}
    for (const i of due) if (i.type === 'move') (changes[i.who] ??= []).push({ ms: i.ms, dir: i.dir ?? NONE })
    for (const id of this.ais()) {
      const a = st.actors[id]
      if (a.pending && a.pending.ms < t1) { a.target = this.l30Decide(id, a.pending.ok); a.pending = null }
      const d = a.target === null ? NONE : FullGame.steer(a, a.target)
      if (d === NONE) a.target = null
      if (d !== a.dir) (changes[id] ??= []).push({ ms: t0, dir: d })
    }
    const occ: Record<number, string[]> = {}
    for (const id of this.order()) {
      const a = st.actors[id]; let cur = t0
      for (const c of (changes[id] ?? []).sort((x, y) => x.ms - y.ms)) { this.moveFlat(a, cur, c.ms, a.dir); a.dir = c.dir; cur = c.ms }
      this.moveFlat(a, cur, t1, a.dir)
      ;(occ[FullGame.cellOf(a.x, a.z)] ??= []).push(id)
    }
    for (const [cell, who] of Object.entries(occ)) { if (who.includes(st.grid[+cell])) continue; const w = who.sort((a, b) => this.numOf(a) - this.numOf(b))[0]; st.grid[+cell] = w; st.cum[w]++ }
    st.ms = t1
    if (t1 % st.interval === 0 && t1 <= st.end) {
      const c = this.counts(), alive = this.order()
      if (this.sc.debug?.playerTop && PLAYER in c) c[PLAYER] = 1e9
      const min = Math.min(...alive.map(id => c[id])), low = alive.filter(id => c[id] === min)
      if (low.length === 1 && alive.length > 1) this.finalOut(low[0], t1)
      else this.ev('l30Hold', { ms: t1, tied: low })
    }
    if (this.order().length === 1) return this.endFinal()
    if (t1 >= st.end) this.startExtra()
  }
  private moveFlat(a: any, from: number, to: number, dir: number) {
    if (to <= from || dir < 0) return
    const h = to - from, lim = L30_N * L30_CELL - 1
    a.x = Math.max(0, Math.min(lim, a.x + Math.trunc(SPEED * UX[dir] * h / 1000)))
    a.z = Math.max(0, Math.min(lim, a.z + Math.trunc(SPEED * UZ[dir] * h / 1000)))
  }
  /** R04: 180秒で複数なら30秒の追加戦。3つの合図に対する絶対誤差の合計。欠測は各1万ms。 */
  private startExtra() {
    const st = this.stage, presses: Record<string, (number | null)[]> = {}
    for (const id of this.order()) presses[id] = [null, null, null]
    this.rng(r => { for (const id of this.ais()) { const c = this.params(st.id, id); for (let k = 0; k < 3; k++) { const ok = r.next() < c.p, d = r.int(c.dmin, c.dmax); presses[id][k] = ok ? FullGame.extraSignal(k) + d : null } } })
    st.extra = { presses }
    if (st.actors) for (const id of this.order()) if (st.actors[id]) st.actors[id].dir = NONE
    this.ev('extraStart')
  }
  static extraSignal(k: number) { return 185000 + k * 10000 }
  private tickExtra(_t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    for (const i of due) { if (i.type !== 'press') continue; const k = Math.floor((i.ms - 180000) / 10000); if (k >= 0 && k < 3 && st.extra.presses[i.who]?.[k] === null) st.extra.presses[i.who][k] = i.ms }
    st.ms = t1
    if (t1 >= 210000) {
      const err = (id: string) => [0, 1, 2].reduce((s, k) => { const p = st.extra.presses[id][k]; return s + (p === null ? 10000 : Math.abs(p - FullGame.extraSignal(k))) }, 0)
      const tie = (id: string) => (st.id === 'L30' ? -st.cum[id] : -(st.moved?.[id] ?? 0))
      const r = this.rankBy(this.order(), id => [err(id), tie(id), this.numOf(id)])
      this.ev('extraResult', { errors: Object.fromEntries(r.map(id => [id, err(id)])) })
      if (r[0] === PLAYER) this.sc.wonExtra = true
      for (const id of r.slice(1).reverse()) this.finalOut(id, t1)
      this.endFinal()
    }
  }
  private finalOut(id: string, ms: number) {
    const st = this.stage
    st.elim.push(id)
    if (st.grid) st.grid = st.grid.map((o: string | null) => (o === id ? null : o))
    this.ev('finalOut', { who: id, ms })
    this.eliminate(id, st.id, this.order().length)
  }
  private endFinal() {
    const st = this.stage
    st.running = false
    const w = this.order()[0]
    this.ev('stageEnd', { stage: st.id, winner: w, elim: st.elim })
    this.sc.lastResult = { stage: st.id, winner: w }
    this.wait(st.id + '.result', 'ack', ['ok'])
  }

  // ───────────────── 決勝 L31 記録の輪（D03・R08） ─────────────────
  /** 8区画の輪。各回: 移動先を一斉に確定（変更不可）→ 区画に投票 → 最低評価の1人が退場（F15） */
  private startL31() {
    this.enterFinal()
    const ids = this.order(), n = ids.length
    const interval = Math.floor(180000 / Math.max(1, n - 1))
    const at: Record<string, number> = {}, passes: Record<string, number[][]> = {}, moved: Record<string, number> = {}
    ids.forEach((id, k) => { at[id] = (k * 3) % 8; passes[id] = []; moved[id] = 0 })
    const actors: Record<string, any> = {}
    for (const id of ids) actors[id] = { ...FullGame.ringPos(at[id]), dir: NONE }
    this.sc.stage = { id: 'L31', ms: 0, end: 180000, running: true, ids, interval, at, passes, moved, dest: {}, vote: {}, actors, elim: [], extra: null, round: 0, log: [] }
    this.wait('L31', null)
    if (ids.length <= 1) this.endFinal()
  }
  static ringPos(k: number) { const P = [[0, 4000], [2800, 2800], [4000, 0], [2800, -2800], [0, -4000], [-2800, -2800], [-4000, 0], [-2800, 2800]]; return { x: 7000 + P[k][0], z: 7000 + P[k][1] } }
  static ringPath(a: number, b: number): number[] { const cw = (b - a + 8) % 8, ccw = (a - b + 8) % 8; const out: number[] = []; if (cw <= ccw) for (let i = 1; i <= cw; i++) out.push((a + i) % 8); else for (let i = 1; i <= ccw; i++) out.push((a - i + 8) % 8); return out }
  l31Phase(ms: number) { const st = this.stage, local = ms % st.interval; return local < st.interval - 20000 ? 'dest' : local < st.interval - 5000 ? 'vote' : 'judge' }
  private tickL31(t0: number, t1: number, due: Inp[]) {
    const st = this.stage
    if (st.extra) return this.tickExtra(t0, t1, due)
    const lockDest = st.interval * (st.round + 1) - 20000, lockVote = st.interval * (st.round + 1) - 5000
    for (const i of due) {
      if (i.type !== 'pick') continue
      const [k, v] = String((i as any).value).split(':')
      if (k === 'dest' && i.ms < lockDest && st.dest[PLAYER] === undefined) st.dest[PLAYER] = +v
      if (k === 'vote' && i.ms >= lockDest && i.ms < lockVote && st.vote[PLAYER] === undefined) st.vote[PLAYER] = +v
    }
    if (t0 < lockDest && t1 >= lockDest) {
      // 移動先の一斉確定。CPU: 成功なら直近3区間で自分が最も通過した区画（同数は近い順）、失敗なら抽選
      this.rng(r => {
        for (const id of this.ais()) {
          const c = this.params('L31', id), ok = r.next() < c.p, rnd = r.int(0, 7)
          if (st.dest[id] !== undefined) continue
          if (ok) { const cnt = (k: number) => st.passes[id].slice(-3).flat().filter((x: number) => x === k).length; const ks = [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => cnt(b) - cnt(a) || FullGame.ringPath(st.at[id], a).length - FullGame.ringPath(st.at[id], b).length || a - b); st.dest[id] = ks[0] }
          else st.dest[id] = rnd
        }
      })
      for (const id of this.order()) {
        if (st.dest[id] === undefined) st.dest[id] = st.at[id] // 未確定は移動しない
        const path = FullGame.ringPath(st.at[id], st.dest[id])
        st.passes[id].push(path); st.moved[id] += path.length; st.at[id] = st.dest[id]
        st.actors[id] = { ...FullGame.ringPos(st.at[id]), dir: NONE }
      }
      this.ev('l31Dest', { dest: { ...st.dest } })
    }
    if (t0 < lockVote && t1 >= lockVote) {
      // 投票: 野心−忠誠が25超なら自分の区画、それ以外は最も信頼する現役の区画（C04 の裏切り条件を流用。F15）
      for (const id of this.ais()) {
        if (st.vote[id] !== undefined) continue
        const s = this.stats(id)
        if (s[S.ambition] - s[S.loyalty] > 25) st.vote[id] = st.at[id]
        else { const o = this.order().filter(x => x !== id).sort((a, b) => this.trust(id, b) - this.trust(id, a) || this.numOf(a) - this.numOf(b))[0]; st.vote[id] = o ? st.at[o] : st.at[id] }
      }
      this.ev('l31Vote', { vote: { ...st.vote } })
    }
    st.ms = t1
    if (t1 % st.interval === 0 && t1 <= st.end) {
      const alive = this.order()
      const votes = (k: number) => alive.filter(id => st.vote[id] === k).length
      const score = (id: string) => [votes(st.at[id]), st.passes[id].slice(-3).flat().filter((x: number) => x === st.at[id]).length, st.moved[id]]
      const rank = this.rankBy(alive, id => [...score(id).map(v => -v), this.numOf(id)])
      const last = rank[rank.length - 1]
      if (alive.length > 1) this.finalOut(last, t1)
      st.log.push({ round: st.round, scores: Object.fromEntries(alive.map(id => [id, score(id)])), out: last })
      st.round++; st.dest = {}; st.vote = {}
    }
    if (this.order().length === 1) return this.endFinal()
    if (t1 >= st.end) this.startExtra()
  }

  // ───────────────── 決着・結末（R09） ─────────────────
  private toFinal(): void {
    const w = this.order()[0]
    if (w === PLAYER && this.playerActive()) {
      this.sc.flags.win = true
      this.achieve('A19')
      if (!this.sc.companion) this.achieve('A20')
      if (this.compId === 'L30') this.achieve('A21')
      if (this.compId === 'L31') this.achieve('A22')
      if (this.sc.wonExtra) this.achieve('A23')
      this.sc.flags.noBreach = !this.has('breach')
      const pr = this.sc.preds
      this.sc.flags.predict3 = ['rescue', 'share', 'ally'].every(k => pr[k]?.answered && pr[k].actual === pr[k].choice)
      return this.offer(WIN_ENDINGS, 'win')
    }
    this.ev('spectateEnd', { result: 'winner', winner: w }); this.wait('spectate.end', null)
  }
  facts(): Set<string> { const f = this.sc.flags; return new Set(Object.keys(f).filter(k => f[k])) }
  eligible(id: string): boolean {
    const e = ENDINGS[id], facts = this.facts()
    return e.requires.every(r => this.sc.unlocks.includes(r)) && e.all.every(a => facts.has(a))
  }
  /** 候補成立後に本人が選び1件だけ記録。途中の結末は「続ける」も選べる */
  private offer(ids: string[], ctx: 'win' | 'stop' | 'explore' | 'call') {
    const ok = ids.filter(id => this.eligible(id))
    if (!ok.length) {
      this.note(tx('今はその条件がそろっていない。', 'The conditions are not met yet.'))
      if (ctx === 'explore') return this.backToExplore()
      if (ctx === 'call') { this.wait('call', 'callAct', this.callOptions()); return }
    }
    this.sc.offerCtx = ctx
    const opts: string[] = ctx === 'win' || ctx === 'stop' ? ok : [...ok, 'continue']
    if (ctx === 'win' && !ok.length) opts.push('M01')
    this.wait('ending', 'ending', opts)
  }
  private resolveEnding(v: string) {
    const ctx = this.sc.offerCtx
    if (v === 'continue') { this.sc.offerCtx = null; if (ctx === 'call') { this.wait('call', 'callAct', this.callOptions()); return } return this.backToExplore() }
    if (v === 'M07') this.achieve('A24')
    if (['M19', 'M20', 'M21', 'M22', 'M23', 'M24', 'M25'].includes(v)) this.achieve('A28')
    this.recordOutcome(v)
    this.ev('ending', { id: v })
    this.wait('end', null)
  }
  private recordOutcome(result: string) {
    if (this.sc.outcome) return
    this.sc.outcome = result
    // 相互信頼70以上の相手が5人（A12）
    if (this.cpus(false).filter(id => this.mutual(PLAYER, id) >= 70).length >= 5) this.achieve('A12')
    this.ev('outcome', { result })
  }

  // ───────────────── 予測（R05） ─────────────────
  private makePrediction(key: PredKey, target: string) {
    if (this.sc.preds[key]) return
    const score = predictScore(key, this.trust(PLAYER, target), this.stats(PLAYER)[S.coop], this.sc.hist)
    this.sc.preds[key] = { key, target, score, choice: score > 0, answered: false }
  }
  private answer(key: PredKey, v: boolean) {
    const p = this.sc.preds[key]
    if (p) { p.answered = true; p.actual = v }
    this.sc.hist.push(v ? 1 : -1)
  }

  snapshot(): string { return JSON.stringify(this.s) }
  static restore(json: string): FullGame { return new FullGame(JSON.parse(json)) }
}
export { groupSizes }
