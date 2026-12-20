import { Game, DebugOpts } from '../../src/core/game'
import { Bot, Policy } from '../../src/core/bot'

export function toStage(g: Game, phase: string, bot?: Bot) {
  let guard = 0
  while (g.s.phase !== phase) {
    if (guard++ > 3_000_000) throw new Error('never reached ' + phase)
    if (g.awaiting) { (bot ?? new Bot(1)).choose(g); continue }
    bot?.act(g)
    if (!g.step()) throw new Error('stalled at ' + g.s.phase)
  }
}
export function fresh(seed = 4100, debug?: DebugOpts) { return Game.create(seed, 'test-' + seed, debug) }
export function playAll(seed: number, policy: Policy = {}, debug?: DebugOpts) {
  const g = fresh(seed, debug); new Bot(seed, policy).play(g); return g
}
export const outcomes = (g: Game) => g.s.events.filter(e => e.type === 'outcome').map(e => e.result as string)
