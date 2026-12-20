import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { Game } from '../../src/core/game'
import { Bot } from '../../src/core/bot'
import { loadSave } from '../../src/core/save'
import { PILOT, PLAYER } from '../../src/core/data'

/**
 * 工程04 / R13: 本番と同じコアで seed 4100〜5099 を実行。
 * 主人公は自動模擬（技能55、選択は別系列の乱数）。途中で保存→JSON→再生照合→復元し、中断なしと結果一致を確認。
 */
const digest = (g: Game) => JSON.stringify({ ev: g.s.events, rng: g.s.rng, tick: g.s.tick, phase: g.s.phase })

describe('R13 1,000周（seed 4100〜5099）', () => {
  it('停止0、決着または中止を一度だけ記録、中断前後で結果一致', () => {
    const stats = {
      runs: 0, outcome: {} as Record<string, number>, spectateEnd: {} as Record<string, number>,
      started: [0, 0, 0], eliminated: [0, 0, 0], l36Finishers: [] as number[], violations: 0,
      rescue: { offered: 0, chosen: 0 }, votesHeld: 0, votePassed: 0, extra: 0, restoreChecked: 0, maxTicks: 0,
      predictedRescueTrue: 0,
    }
    for (let seed = 4100; seed < 5100; seed++) {
      const g = Game.create(seed, 'sim-' + seed)
      const bot = new Bot(seed, { out: 'spectate' })
      bot.play(g)
      const outs = g.s.events.filter(e => e.type === 'outcome')
      expect(outs, 'seed ' + seed).toHaveLength(1)
      expect(['end', 'spectate.end']).toContain(g.s.phase)
      const o = outs[0].result as string
      expect([...PILOT.endings, 'OUT']).toContain(o)
      stats.runs++; stats.outcome[o] = (stats.outcome[o] ?? 0) + 1
      const se = g.s.events.find(e => e.type === 'spectateEnd'); if (se) stats.spectateEnd[String(se.result)] = (stats.spectateEnd[String(se.result)] ?? 0) + 1
      for (const e of g.s.events.filter(e => e.type === 'rank')) {
        const k = PILOT.stages.indexOf(e.stage as string); stats.started[k] += (e.rank as string[]).length; stats.eliminated[k] += (e.rank as string[]).length - (e.pass as number)
        if (e.stage === 'L36') stats.l36Finishers.push((e.achieved as string[]).length)
      }
      const l30 = g.s.events.find(e => e.type === 'stageStart' && e.stage === 'L30')
      if (l30) { stats.started[2] += 4; stats.eliminated[2] += 3 }
      stats.violations += g.s.events.filter(e => e.type === 'violation').length
      if (g.sc.preds.rescue) { stats.rescue.offered++; if (g.sc.preds.rescue.actual) stats.rescue.chosen++; if (g.sc.preds.rescue.choice) stats.predictedRescueTrue++ }
      if (g.s.events.some(e => e.type === 'proposal')) stats.votesHeld++
      if (g.sc.flags.votePassed) stats.votePassed++
      if (g.s.events.some(e => e.type === 'extraStart')) stats.extra++
      stats.maxTicks = Math.max(stats.maxTicks, g.s.tick)

      // 中断再開: 途中のステップで保存 → JSON → 再生照合つき読込 → 続行
      const g2 = Game.create(seed, 'sim-' + seed)
      const b2 = new Bot(seed, { out: 'spectate' })
      const stopAt = (seed * 7919) % Math.max(1, g.s.tick)
      let n = 0
      while (!g2.done && g2.s.tick < stopAt && n++ < 1e6) { if (g2.awaiting) b2.choose(g2); else { b2.act(g2); g2.step() } }
      const saved = g2.snapshot()
      const botState = JSON.stringify({ r: b2.r.s, planned: [...b2.planned], target: b2.target })
      const g3 = loadSave(saved, seed % 10 === 0) as Game // 再生照合は10周に1回（全体の所要時間のため）
      const b3 = new Bot(seed, { out: 'spectate' }); const bs = JSON.parse(botState); b3.r.s = bs.r; b3.planned = new Set(bs.planned); b3.target = bs.target
      b3.play(g3)
      expect(digest(g3), 'restore seed ' + seed).toBe(digest(g))
      stats.restoreChecked++
    }
    const drop = stats.started.map((s, k) => +(stats.eliminated[k] / Math.max(1, s) * 100).toFixed(1))
    const expected = [0, 1, 2].map(k => +((1 - PILOT.counts[k + 1] / PILOT.counts[k]) * 100).toFixed(1))
    for (let k = 0; k < 3; k++) expect(Math.abs(drop[k] - expected[k])).toBeLessThanOrEqual(10)
    const fins = stats.l36Finishers
    const summary = {
      ...stats, l36Finishers: { mean: +(fins.reduce((a, b) => a + b, 0) / fins.length).toFixed(2), min: Math.min(...fins), max: Math.max(...fins) },
      dropRatePct: drop, expectedDropPct: expected, playerId: PLAYER,
      note: '主人公は自動模擬（技能55・選択は乱数）。実プレイヤーの勝率や結末出現率ではない。',
    }
    writeFileSync(new URL('../sim-results.json', import.meta.url), JSON.stringify(summary, null, 1))
    console.log(JSON.stringify(summary))
  })
})
