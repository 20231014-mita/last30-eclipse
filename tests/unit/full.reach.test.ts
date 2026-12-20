// 25結末の到達可能性（ロジック上）。自動の主人公が目標の結末を優先し、他の途中結末は「続ける」。
// 人の試遊での到達率・難易度は未測定。
import { expect, it } from 'vitest'
import { ENDINGS } from '../../src/core/data'
import { FullBot } from '../../src/full/bot'
import { FullGame } from '../../src/full/game'

it('全25結末に到達できる経路がある（解放権あり・試験用設定）', () => {
  const all = Object.keys(ENDINGS), found: Record<string, number> = {}
  for (const target of all) {
    for (let s = 0; s < 400 && !found[target]; s++) {
      const debug: any = { autoPlayer: true, playerTop: true, noProposal: !['M08', 'M18'].includes(target) }
      if (['M08', 'M18'].includes(target)) debug.forceVote = { fear: 100, trust: 80 }
      const g = FullGame.create(20000 + s, 't', { unlocks: all, debug })
      new FullBot(s, { ending: target, endings: false, explore: 0.85 }).play(g)
      if (g.sc.outcome === target) found[target] = s + 1
    }
  }
  console.log('到達（試行回数）', found, '未到達', all.filter(e => !found[e]))
  expect(all.filter(e => !found[e])).toEqual([])
}, 600000)
