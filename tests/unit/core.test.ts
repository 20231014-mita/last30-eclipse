import { describe, expect, it } from 'vitest'
import { Rng, lcgNext } from '../../src/core/rng'
import { predictScore, publicView } from '../../src/core/predict'
import { majority, voteValue, wantsCall, wantsYes, initialFear, band } from '../../src/core/cpu'
import { Game } from '../../src/core/game'
import { PLAYER, PILOT, PARTICIPANTS, S, VOTE } from '../../src/core/data'
import { NONE, dirFromKeys, dirFromVector } from '../../src/core/dirs'
import { Driver } from '../../src/core/driver'
import { Bot } from '../../src/core/bot'
import { fresh, toStage, playAll, outcomes } from './helpers'

describe('01 共通時計・乱数', () => {
  it('LCGは仕様式と一致（BigIntで独立計算）', () => {
    let big = 4100n
    const r = new Rng(4100)
    for (let i = 0; i < 1000; i++) {
      big = (1664525n * big + 1013904223n) % 4294967296n
      expect(r.next()).toBe(Number(big) / 4294967296)
    }
    expect(lcgNext(0xffffffff)).toBe(Number((1664525n * 0xffffffffn + 1013904223n) % 4294967296n))
  })
  it('B05 残り20秒で停止し5秒後復帰 → 残り20秒のまま再開', () => {
    const g = fresh(); toStage(g, 'L36')
    const d = new Driver()
    while (g.ms < 160000) { if (g.awaiting) g.choose(g.awaiting, g.sc.options[1]); else g.step() }
    expect(g.stage.end - g.ms).toBe(20000)
    d.pause()
    for (let i = 0; i < 300; i++) for (let k = d.advance(1000 / 60); k > 0; k--) g.step() // 5秒間の描画フレーム
    expect(g.stage.end - g.ms).toBe(20000)
    d.resume()
    let n = 0; for (let i = 0; i < 6; i++) n += d.advance(1000 / 60)
    expect(n).toBe(10) // 100msぶんだけ進む。停止時間は取り戻さない
    const d2 = new Driver(); expect(d2.advance(5000)).toBe(25) // 非表示からの復帰も最大250msで打ち切り
  })
})

describe('02 予測', () => {
  it('C01 信頼40・協調50・履歴なし → 救助−6、共有4、同盟−2', () => {
    expect(['rescue', 'share', 'ally'].map(k => predictScore(k as any, 40, 50, []))).toEqual([-6, 4, -2])
  })
  it('C01 共有・同盟は回答前に封印、回答後に開示。救助は事前表示', () => {
    const mk = (key: any, score: number, answered: boolean) => publicView({ key, target: 'P001', score, choice: score > 0, answered })
    expect(mk('share', 4, false)).toEqual(mk('share', -1, false))
    expect(JSON.stringify(mk('ally', -2, false))).not.toMatch(/choice|score|-2/)
    expect(mk('share', 4, true)).not.toEqual(mk('share', -1, true))
    expect(mk('rescue', -6, false)).toMatchObject({ sealed: false, choice: false })
  })
  it('本編の封印値は公開APIに出ない（L36→共有の実データ）', () => {
    const g = fresh(); const bot = new Bot(1, { letter: false, rescue: true }); toStage(g, 'share', bot)
    const pub = JSON.stringify(g.publicPredictions())
    expect(g.publicPredictions().find(p => p.key === 'share')).toEqual({ key: 'share', sealed: true })
    expect(pub).not.toMatch(/score/)
    g.choose('share', true)
    expect(g.publicPredictions().find(p => p.key === 'share')).toMatchObject({ sealed: false, actual: true })
    expect(g.publicPredictions().find(p => p.key === 'ally')).toEqual({ key: 'ally', sealed: true })
  })
  it('L16はT項を除く', () => { expect(predictScore('rescue', 90, 50, [], 'L16')).toBe(-6) })
  it('履歴は直近3件・重み8', () => { expect(predictScore('share', 40, 50, [1, 1, 1, -1])).toBe(4 + 8) })
})

describe('03 CPU・恐怖・投票', () => {
  it('C03 招集は50以上、賛成は40以上', () => {
    expect([49, 50].map(wantsCall)).toEqual([false, true])
    expect([39, 40].map(wantsYes)).toEqual([false, true])
    expect(voteValue(60, 40, 51)).toBe(49)
  })
  it('B06 4人中2人の要求は過半数未満で続行、同数は続行', () => {
    expect(majority(2, 4)).toBe(false); expect(majority(3, 4)).toBe(true)
  })
  it('初期恐怖は小数部を0方向へ切り捨て・0〜100', () => {
    const s = PARTICIPANTS.P001.stats
    expect(initialFear('P001')).toBe(VOTE.base + Math.trunc((s[S.caution] - s[S.courage]) * VOTE.weight))
    expect(initialFear('P002')).toBe(51) // (52−49)×0.5=1.5→1
  })
  it('技能帯', () => { expect([49, 50, 59, 60].map(band)).toEqual([0, 1, 1, 2]) })
})

describe('06 L36 だるまさんが転んだ', () => {
  const runRelease = (releaseAfterRed: number) => {
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: false }))
    g.push({ type: 'move', dir: 0, ms: 0 })
    g.push({ type: 'move', dir: NONE, ms: 5000 + releaseAfterRed })
    while (g.ms < 7000) g.step()
    return g.s.events.filter(e => e.type === 'violation' && e.who === PLAYER)
  }
  it('停止合図の250ms後までは許容、251msは失敗', () => {
    expect(runRelease(250)).toHaveLength(0)
    expect(runRelease(251)).toHaveLength(1)
  })
  it('赤の猶予後に押し直すと即失敗。押されただけなら判定外', () => {
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: false }))
    while (g.ms < 5300) g.step()
    const st = g.stage, me = st.actors[PLAYER]
    const other = g.order().find(id => id !== PLAYER)!
    me.x = st.actors[other].x + 100; me.z = st.actors[other].z // 重なり → 押し合い
    g.step()
    expect(g.s.events.some(e => e.type === 'contact')).toBe(true)
    expect(g.s.events.filter(e => e.type === 'violation' && (e.who === PLAYER || e.who === other))).toHaveLength(0)
    g.push({ type: 'move', dir: 0 }); g.step()
    expect(g.s.events.filter(e => e.type === 'violation' && e.who === PLAYER)).toHaveLength(1)
  })
  it('最大2m/s・150mの到達時刻、救助中は移動不可で違反にならない', () => {
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: false }))
    g.push({ type: 'move', dir: 0, ms: 0 }); g.push({ type: 'move', dir: NONE, ms: 5000 })
    while (g.ms < 5000) g.step()
    expect(g.stage.actors[PLAYER].z).toBe(10000)
    g.push({ type: 'move', dir: 0, ms: 7000 }) // 赤で押す → 違反
    while (!g.awaiting) g.step()
    expect(g.awaiting).toBe('rescue')
  })
  it('救助: 8秒移動不可・救助された側から+20・赤で押しても違反なし', () => {
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: false }))
    while (!g.awaiting) g.step()
    const f = g.sc.fallen!
    g.choose('rescue', true)
    expect(g.trust(f, PLAYER)).toBe(60)
    expect(g.s.rescueRemaining).toBe(8000)
    g.push({ type: 'move', dir: 0 }) // 10000〜18000は動けない（15000〜は赤）
    while (g.ms < 17990) g.step()
    expect(g.stage.actors[PLAYER].z).toBe(0)
    expect(g.s.rescueRemaining).toBe(10)
    expect(g.s.events.some(e => e.type === 'violation' && e.who === PLAYER)).toBe(false)
  })
  it('通過は8人。到達者は時刻順、未到達は距離順', () => {
    const g = playAll(4101, { letter: false, rescue: false })
    const r = g.s.events.find(e => e.type === 'rank' && e.stage === 'L36') as any
    expect(r.rank).toHaveLength(11); expect(r.pass).toBe(8)
  })
})

describe('07 L33・L30', () => {
  it('L33 班3・3・2で差700msは成功、701msは失敗', () => {
    const t = Game.l33Beat(0).target
    expect(Game.beatOk([t, t + 350, t + 700])).toBe(true)
    expect(Game.beatOk([t, t + 350, t + 701])).toBe(false)
    expect(Game.beatOk([t, t + 700])).toBe(true)
    expect(Game.beatOk([t, t + 701])).toBe(false)
    expect(Game.beatOk([t, null, t])).toBe(false) // 未入力は失敗
    const teams = [['A', 'B', 'C'], ['D', 'E', 'F'], ['G', 'H']]
    const pr: Record<string, (number | null)[]> = {}
    const mk = (d: number) => [0, 1, 2, 3, 4].map(b => Game.l33Beat(b).target + d)
    for (const id of ['A', 'B', 'D', 'E', 'G']) pr[id] = mk(0)
    pr.C = mk(700); pr.F = mk(701); pr.H = mk(701)
    const sc = Game.l33Score(teams, pr)
    expect([sc.A.teamScore, sc.D.teamScore, sc.G.teamScore]).toEqual([5, 0, 0])
    expect(sc.A.achieved).toBe(true); expect(sc.D.achieved).toBe(false)
  })
  it('L33 試合では誘い相手を先に同じ班へ、班は3・3・2', () => {
    const g = fresh(); toStage(g, 'L33.rules', new Bot(2, { letter: false, rescue: true, share: true, ally: true }, ), )
    const teams = g.sc.teams!
    expect(teams.map(t => t.length)).toEqual([3, 3, 2])
    if (g.actor(PLAYER).alive) expect(teams[0].slice(0, 2)).toEqual([g.sc.inviter, PLAYER])
  })
  it('L30 4人で45・90・135秒に単独最下位 → 順に3・2・1人、最後に即確定', () => {
    const g = fresh(4100, { playerTop: true, noProposal: true })
    toStage(g, 'L30', new Bot(3, { letter: false }))
    expect(g.order()).toHaveLength(4)
    const alive = () => g.order()
    const rig = () => { // 最下位予定者は立っている1区画だけ、他は大差
      const st = g.stage, ids = alive(), loser = ids.filter(i => i !== PLAYER).pop()!
      st.grid = st.grid.map(() => null)
      let c = 0
      for (const id of ids) if (id !== loser) for (let k = 0; k < 8; k++) st.grid[c++] = id
      const a = st.actors[loser]; st.grid[Game.cellOf(a.x, a.z)] = loser
      return loser
    }
    const at: Record<number, number> = {}
    for (const t of [45000, 90000, 135000]) {
      while (g.ms < t - 10) g.step()
      const loser = rig()
      g.step()
      at[t] = alive().length
      expect(g.actor(loser).alive).toBe(false)
    }
    expect(at).toEqual({ 45000: 3, 90000: 2, 135000: 1 })
    expect(g.s.phase).toBe('L30.result')
    expect(g.ms).toBe(135000)
  })
  it('L30 同点最下位は全員残す', () => {
    const g = fresh(4100, { playerTop: true, noProposal: true })
    toStage(g, 'L30', new Bot(3, { letter: false }))
    while (g.ms < 44990) g.step()
    const st = g.stage; st.grid = st.grid.map(() => null)
    for (const id of g.order()) { const a = st.actors[id]; st.grid[Game.cellOf(a.x, a.z)] = id }
    for (const id of g.order()) { st.actors[id].target = null; st.actors[id].pending = null }
    g.step()
    expect(g.order()).toHaveLength(4)
    expect(g.s.events.some(e => e.type === 'l30Hold')).toBe(true)
  })
})

describe('08 信頼・投票・結末（固定入力 seed 4100）', () => {
  it('M01 依頼辞退・中止提案無効・優勝 → 通常優勝のみ', () => {
    const g = fresh(4100, { playerTop: true, noProposal: true })
    const bot = new Bot(4100, { letter: false })
    toStage(g, 'ending', bot)
    expect(g.sc.options).toEqual(['M01'])
    g.choose('ending', 'M01')
    expect(outcomes(g)).toEqual(['M01']); expect(g.s.phase).toBe('end')
  })
  it('M04 依頼受領・1戦後に投函・優勝して手紙を選ぶ → M04だけ記録', () => {
    const g = fresh(4100, { playerTop: true, noProposal: true })
    toStage(g, 'post', new Bot(4100, { letter: true }))
    expect(g.sc.stageIdx).toBe(0) // 1戦後
    g.choose('post', true)
    toStage(g, 'ending', new Bot(4100))
    expect(g.sc.options).toEqual(['M01', 'M04'])
    g.choose('ending', 'M04')
    expect(g.choose('ending', 'M01')).toBe(false) // 二重確定不可
    expect(outcomes(g)).toEqual(['M04'])
  })
  it('M08 4人・恐怖100・信頼80・主人公が要求し賛成 → 招集し中止', () => {
    const g = fresh(4100, { playerTop: true, forceVote: { fear: 100, trust: 80 } })
    toStage(g, 'vote', new Bot(4100, { letter: false }))
    expect(g.order()).toHaveLength(4)
    g.choose('propose', true); g.choose('yes', true)
    expect(g.s.events.find(e => e.type === 'callResult')).toMatchObject({ count: 4, n: 4, passed: true })
    expect(g.s.events.find(e => e.type === 'voteResult')).toMatchObject({ count: 4, passed: true })
    g.choose('ack', 'ok')
    expect(g.sc.options).toEqual(['M08'])
    g.choose('ending', 'M08')
    expect(outcomes(g)).toEqual(['M08'])
  })
  it('B06 実ゲームの投票: 要求2/4は不成立で続行', () => {
    const g = fresh(4100, { playerTop: true })
    toStage(g, 'vote', new Bot(4100, { letter: false }))
    const cpus = g.order().filter(i => i !== PLAYER)
    for (const id of cpus) g.actor(id).fear = 0 // 誰も要求しない
    g.actor(cpus[0]).fear = 100; g.actor(cpus[0]).trust[PLAYER] = 100
    g.choose('propose', true) // 主人公＋1人=2人
    expect(g.s.events.find(e => e.type === 'callResult')).toMatchObject({ count: 2, n: 4, passed: false })
    g.choose('ack', 'ok')
    expect(g.s.phase).toBe('L30.rules')
  })
  it('B04 救助する／見送るを同じ乱数で実行 → 同じ生存者なら次の誘い手が変わる', () => {
    let compared = 0
    for (let seed = 4100; seed < 4140; seed++) {
      const run = (rescue: boolean) => { const g = fresh(seed, { playerTop: true }); toStage(g, 'share', new Bot(seed, { letter: false, rescue })); return g }
      const a = run(true), b = run(false)
      if (JSON.stringify(a.order()) !== JSON.stringify(b.order())) continue
      compared++
      expect(a.sc.fallen).toBe(b.sc.fallen)
      if (a.actor(a.sc.fallen!).alive) expect(a.sc.inviter).toBe(a.sc.fallen)
      expect(b.sc.inviter).not.toBe(b.sc.fallen)
      expect(a.sc.inviter === b.sc.inviter).toBe(!a.actor(a.sc.fallen!).alive)
    }
    expect(compared).toBeGreaterThan(30)
  })
  it('観戦時は本人に結末を付与しない（脱落を先に記録）', () => {
    for (let seed = 4100; seed < 4120; seed++) {
      const g = playAll(seed, { out: 'spectate' })
      const o = outcomes(g)
      expect(o).toHaveLength(1)
      if (o[0] === 'OUT') expect(g.s.events.some(e => e.type === 'ending')).toBe(false)
    }
  })
})

describe('B16 入力の同一性', () => {
  it('キーボードとタッチの方向番号が一致', () => {
    expect(dirFromKeys(true, false, false, false)).toBe(dirFromVector(0, 1))
    expect(dirFromKeys(true, false, false, true)).toBe(dirFromVector(0.7, 0.7))
    expect(dirFromKeys(false, true, true, false)).toBe(dirFromVector(-0.6, -0.6))
    expect(dirFromKeys(false, false, false, false)).toBe(dirFromVector(0.1, 0.05))
  })
  it('同じ移動列をタッチとPCで入力 → 同じ時刻の停止違反判定', () => {
    const seq = [[0, 'k', 1, 0, 0, 0], [4800, 'k', 0, 0, 0, 0], [10000, 'k', 1, 0, 0, 1], [15400, 'k', 0, 0, 0, 0]] as const
    const run = (touch: boolean) => {
      const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: false }))
      for (const [ms, , up, dn, l, r] of seq) {
        const dir = touch ? dirFromVector((r ? 0.8 : 0) - (l ? 0.8 : 0), (up ? 0.8 : 0) - (dn ? 0.8 : 0)) : dirFromKeys(!!up, !!dn, !!l, !!r)
        g.push({ type: 'move', dir, ms })
      }
      while (g.ms < 20000) { if (g.awaiting) g.choose('rescue', false); else g.step() }
      return JSON.stringify(g.s.events.filter(e => e.type === 'violation' || e.type === 'fall'))
    }
    const a = run(false)
    expect(a).toBe(run(true))
    expect(a).toMatch(/"who":"PLAYER","ms":15250/)
  })
})

describe('R01 番号', () => {
  it('11人に重複なしの番号1〜11', () => {
    for (const seed of [4100, 4101, 5099]) {
      const g = fresh(seed)
      expect(g.s.actors.map(a => a.num).sort((a, b) => a - b)).toEqual([...Array(11)].map((_, i) => i + 1))
      expect(g.s.actors).toHaveLength(PILOT.counts[0])
    }
  })
})
