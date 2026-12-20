// 25結末の到達可能性（ロジック上）。目標へ向かう試験用の主人公（GoalBot）で、各結末に至る経路があるかを確認する。
// 試験用設定: 解放権はすべて所持、本人は競技で首位（debug.playerTop）、可決が必要な結末だけ最後の投票を固定。
// 人の試遊での到達率・難易度は未測定。
import { expect, it } from 'vitest'
import { ENDINGS } from '../../src/core/data'
import { GoalBot } from '../../src/full/bot'
import { FullGame } from '../../src/full/game'

const EXTRA: Record<string, string[]> = {
  M06: ['B4'], M07: ['B4', 'social'], M09: ['staffHelp'], M18: ['staffHelp'], M19: ['B4', 'room031'], M21: ['B4', 'room031'], M25: ['room031', 'social'],
  M03: ['social'], M02: [], M24: ['diverged'], M22: ['B4', 'room031'],
}
it('全25結末に到達できる経路がある', () => {
  const all = Object.keys(ENDINGS), found: Record<string, number> = {}
  for (const target of all) {
    const need = [...ENDINGS[target].all, ...(EXTRA[target] ?? [])]
    for (let s = 0; s < 80 && !found[target]; s++) {
      const vote = ['M08', 'M18'].includes(target)
      const g = FullGame.create(30000 + s, 't', { unlocks: all, debug: { autoPlayer: true, playerTop: true, noProposal: !vote } })
      const bot = new GoalBot(s, target, need)
      for (let it = 0; it < 5e6 && !g.done; it++) {
        // M08・M18: 第5戦後の投票だけ可決に固定（それまでに条件を集める）
        if (vote) g.sc.debug.forceVote = target === 'M08' || g.sc.slot >= 4 ? { fear: 100, trust: 80 } : undefined
        if (g.awaiting) bot.choose(g); else if (!g.step()) break
      }
      if (g.sc.outcome === target) found[target] = s + 1
    }
  }
  console.log('到達（何回目の試行で到達）', found, '未到達', all.filter(e => !found[e]))
  expect(all.filter(e => !found[e])).toEqual([])
}, 900000)
