// 本編（完成版）の製品ロジック試験。正本の規則（R01〜R09）と実装選択（F番号）を確認する。
import { describe, expect, it } from 'vitest'
import { ENDINGS, PLAYER } from '../../src/core/data'
import { Rng } from '../../src/core/rng'
import { loadSave, verifyReplay } from '../../src/core/save'
import { FullBot } from '../../src/full/bot'
import { FullGame, STEPS } from '../../src/full/game'
import { ACHIEVEMENTS, HOWTO, JOBS, PASS_RANGE, POOLS, passCount, playerStats } from '../../src/full/meta'
import { MINIS } from '../../src/full/minis'
import { MemKV, Store } from '../../src/storage/store'

/** 人の操作の代わり: 乱数で移動・合図・選択を入れ、画面の選択は FullBot が決める */
function playHuman(g: FullGame, seed: number, maxIter = 3e6) {
  const r = new Rng(seed), bot = new FullBot(seed)
  for (let it = 0; it < maxIter && !g.done; it++) {
    if (g.awaiting) { bot.choose(g); continue }
    if (g.running && g.playerActive()) {
      const st = g.stage, u = r.next()
      if (u < 0.01) g.push({ type: 'move', dir: r.int(-1, 15) })
      else if (u < 0.02) g.push({ type: 'press' })
      else if (u < 0.03) {
        if (st.id === 'L31') g.pick((r.next() < 0.5 ? 'dest:' : 'vote:') + r.int(0, 7))
        else if (MINIS[st.id]) { const v = MINIS[st.id].view(g.ctx(), st.d, st.ms); if (v.t === 'choice') { const o = v.opts.filter(x => !x.dis); if (o.length) g.pick(o[r.int(0, o.length - 1)].v) } }
      }
    }
    if (!g.step() && !g.awaiting && !g.done) return false
  }
  return g.done
}

describe('本編 R01 抽選・番号', () => {
  it('100人から重複なしで29人＋主人公、番号1〜30は重複なし。種で変わる', () => {
    const rosters = new Set<string>()
    for (let s = 1; s <= 30; s++) {
      const g = FullGame.create(s)
      const ids = g.s.actors.map(a => a.id)
      expect(ids).toHaveLength(30); expect(new Set(ids).size).toBe(30); expect(ids[0]).toBe(PLAYER)
      expect(g.s.actors.map(a => a.num).sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1))
      for (const id of g.sc.infiltrators) expect(ids).toContain(id)
      expect(g.sc.infiltrators.length).toBeLessThanOrEqual(3)
      rosters.add(ids.join())
    }
    expect(rosters.size).toBe(30)
  })
})

describe('本編 R08 競技の抽選と進行表', () => {
  it('第1戦はL36、各枠は対応する候補か入れ替え種目（0〜2枠）、決勝はL30かL31', () => {
    const seen = new Set<string>()
    for (let s = 1; s <= 300; s++) {
      const sch = FullGame.create(s).sc.schedule as string[]
      expect(sch).toHaveLength(6); expect(sch[0]).toBe('L36'); expect(POOLS.final).toContain(sch[5])
      const pools = [POOLS.s2, POOLS.s3, POOLS.s4, POOLS.s5]
      let swaps = 0
      for (let k = 1; k <= 4; k++) { if (POOLS.swap.includes(sch[k])) swaps++; else expect(pools[k - 1]).toContain(sch[k]) }
      expect(swaps).toBeLessThanOrEqual(2)
      expect(new Set(sch).size).toBe(6)
      sch.forEach(x => seen.add(x))
    }
    // 31種目すべてが抽選に現れる（L01・L02・L08・L14 は正本で欠番扱い）
    expect(seen.size).toBe(31)
    for (const id of seen) expect(HOWTO[id]).toBeTruthy()
    for (const id of seen) if (!['L36', 'L30', 'L31'].includes(id)) expect(MINIS[id]).toBeTruthy()
  })
  it('進行表: 3日・5戦＋決勝、投票は第2戦以降の結果の後、自由行動は毎晩', () => {
    expect(STEPS.filter(s => s.startsWith('comp:'))).toHaveLength(6)
    expect(STEPS.filter(s => s === 'vote')).toHaveLength(4)
    expect(STEPS.filter(s => s.startsWith('explore:'))).toHaveLength(3)
    expect(STEPS.indexOf('vote')).toBeGreaterThan(STEPS.indexOf('comp:1'))
  })
  it('通過人数: 枠ごとの範囲内、基準型は達成者数、1人以上かつ全員通過しない', () => {
    for (let slot = 0; slot < 5; slot++) for (const n of [30, 25, 18, 12, 8, 5, 3]) for (const a of [0, 1, 5, 20, 30]) {
      const p = passCount(slot, 'L36', n, Math.min(a, n))
      expect(p).toBeGreaterThanOrEqual(1); expect(p).toBeLessThanOrEqual(Math.max(1, n - 1))
      if (n > PASS_RANGE[slot][1]) expect(p).toBeLessThanOrEqual(PASS_RANGE[slot][1])
    }
  })
})

describe('本編 主人公の作成（F02）', () => {
  it('職業+10・苦手−10・自由配分+5×4。人格5項目は変えない', () => {
    const s = playerStats(19, 2, [3, 4, 5, 8])
    expect(s[JOBS[19].stat]).toBe(60 + (JOBS[19].stat === 5 ? 5 : 0)); expect(s[2]).toBe(40)
    expect([9, 10, 11, 12, 13].map(i => s[i])).toEqual([50, 50, 50, 50, 50])
    const g = FullGame.create(11)
    g.choose('job', 'j19'); g.choose('weak', 's2')
    for (const b of ['s3', 's4', 's5', 's8']) g.choose('boost', b)
    expect(g.sc.pstats).toEqual(s)
    expect(g.awaiting).toBe('letter')
  })
})

describe('本編 1周の完走と再現', () => {
  it('人の操作に近い入力で完走し、保存を読み込むと再生検証が一致する（選択・移動・合図・選ぶ入力）', () => {
    for (const seed of [101, 202, 303, 404]) {
      const g = FullGame.create(seed)
      expect(playHuman(g, seed)).toBe(true)
      expect(g.sc.outcome).toBeTruthy()
      const s = JSON.parse(g.snapshot())
      expect(verifyReplay(s)).toBe(true)
      expect(loadSave(g.snapshot())).toBeInstanceOf(FullGame)
      // 改ざん（脱落の取り消し）は検出される
      const bad = JSON.parse(g.snapshot()); bad.actors[0].alive = !bad.actors[0].alive; bad.events.push({ tick: 0, type: 'out', who: 'P001' })
      expect(verifyReplay(bad)).toBe(false)
    }
  }, 120000)
  it('途中保存（競技の途中）からも再生検証が一致する', () => {
    const g = FullGame.create(555)
    const r = new Rng(9), bot = new FullBot(9)
    let n = 0
    while (!g.done && n < 2e5) {
      if (g.awaiting) bot.choose(g)
      else { if (g.running && r.next() < 0.02) g.push({ type: 'move', dir: r.int(0, 15) }); g.step() }
      if (g.running && g.sc.slot === 1 && g.ms > 30000) break
      n++
    }
    expect(verifyReplay(JSON.parse(g.snapshot()))).toBe(true)
  })
  it('同じ種・同じ入力なら同じ結果（決定的）', () => {
    const a = FullGame.create(808, 'x', { debug: { autoPlayer: true } }), b = FullGame.create(808, 'x', { debug: { autoPlayer: true } })
    new FullBot(3).play(a); new FullBot(3).play(b)
    expect(a.snapshot()).toBe(b.snapshot())
  })
  it('200周の自動模擬で停止なし。結末は正本の25件の範囲', () => {
    const out: Record<string, number> = {}
    for (let s = 0; s < 200; s++) {
      const g = FullGame.create(9000 + s, 'r' + s, { debug: { autoPlayer: true } })
      const r = new FullBot(s).play(g)
      expect(r.stalled).toBe(false)
      const o = g.sc.outcome ?? 'none'
      out[o] = (out[o] ?? 0) + 1
      if (o !== 'OUT' && o !== 'none') expect(ENDINGS[o]).toBeTruthy()
    }
    console.log('本編 200周', out)
  }, 300000)
})

describe('本編 R09 結末の条件', () => {
  it('解放が必要な結末（M19〜M25 の一部）は解放権がなければ候補に出ない', () => {
    const g = FullGame.create(1)
    for (const f of ['after5', 'signed', 'rescued', 'fulfilled', 'E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09']) g.sc.flags[f] = true
    expect(g.eligible('M25')).toBe(false)
    const h = FullGame.create(1, 'u', { unlocks: ['M11', 'M14', 'M21', 'M24'] })
    Object.assign(h.sc.flags, g.sc.flags)
    expect(h.eligible('M25')).toBe(true)
    expect(h.eligible('M10')).toBe(true) // E01+E04
    expect(h.eligible('M08')).toBe(false)
  })
  it('勝者の結末は条件を満たすものだけ。未成立なら M01', () => {
    const g = FullGame.create(2)
    g.sc.flags.win = true
    expect(['M01', 'M02', 'M03', 'M04', 'M05', 'M16'].filter(id => g.eligible(id))).toEqual(['M01'])
    g.sc.flags.letter = true
    expect(g.eligible('M04')).toBe(true)
  })
  it('実績は30件、結末は25件', () => {
    expect(ACHIEVEMENTS).toHaveLength(30); expect(Object.keys(ENDINGS)).toHaveLength(25)
  })
})

describe('本編 L31 記録の輪（F15）', () => {
  it('移動先は締切前の1回だけ、投票は移動確定後から締切前まで', () => {
    const g = FullGame.create(31, 'l31', { debug: { schedule: ['L36', 'L06', 'L33', 'L21', 'L25', 'L31'], playerTop: true, noProposal: true } })
    const bot = new FullBot(31, { endings: false })
    while (!g.done && !(g.running && g.stage.id === 'L31')) { if (g.awaiting) bot.choose(g); else g.step() }
    expect(g.stage.id).toBe('L31')
    const st = g.stage, lock = st.interval - 20000
    g.pick('vote:3') // 投票は移動確定前は無効
    g.pick('dest:5'); g.pick('dest:2') // 2回目は無効
    while (g.ms < lock + 1000) g.step()
    expect(st.at[PLAYER]).toBe(5)
    g.pick('vote:6'); g.step()
    expect(st.vote[PLAYER]).toBe(6)
  })
})

describe('本編 端末保存（main: の領域）', () => {
  it('本編は main: に保存し、試作の領域を変えない。結末で解放権と図鑑を更新', async () => {
    const kv = new MemKV(), st = new Store(kv)
    const g = FullGame.create(4242, 'm1', { debug: { playerTop: true, noProposal: true } })
    new FullBot(1, { endings: true }).play(g)
    await st.saveGame(g)
    expect(await kv.get('main:save')).toBeTruthy(); expect(await kv.get('pilot:save')).toBeNull()
    expect((await st.history('main')).map(h => h.result)).toEqual([g.sc.outcome])
    expect(await st.history()).toEqual([])
    const cx = await st.codex()
    expect(cx.met.length).toBe(29); expect(cx.comps).toEqual(g.sc.compsSeen)
    if (/^M\d\d$/.test(g.sc.outcome)) expect(await st.unlocks()).toContain(g.sc.outcome)
    // 同じ周の再保存で二重に記録しない
    await st.saveGame(g); expect(await st.history('main')).toHaveLength(1)
    const r = await st.loadGame('main'); expect(r.game).toBeInstanceOf(FullGame)
    // 控えの書出し → 別の端末へ読込
    const text = await st.exportAll()
    const b = new Store(new MemKV())
    expect((await b.importAll(text)).ok).toBe(true)
    expect(await b.history('main')).toHaveLength(1); expect(await b.unlocks()).toEqual(await st.unlocks())
    // 本編データの消去は main: だけ
    await kv.set('pilot:history', '[{"run":"p","result":"OUT"}]')
    await st.wipeMain()
    expect(await st.hasSave('main')).toBe(false); expect(await st.history()).toHaveLength(1)
  }, 60000)
})
