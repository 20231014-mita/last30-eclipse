import { it, expect } from 'vitest'
import { FullGame } from '../../src/full/game'
import { FullBot } from '../../src/full/bot'
it('smoke', () => {
  const out: Record<string, number> = {}
  for (let s = 0; s < 20; s++) {
    const g = FullGame.create(7000 + s, 'r' + s, { debug: { autoPlayer: true } })
    const t = Date.now()
    const r = new FullBot(s).play(g)
    const key = (r.stalled ? 'STALL@' + g.s.phase + ':' + g.awaiting : g.sc.outcome ?? g.s.phase)
    out[key] = (out[key] ?? 0) + 1
    console.log(s, key, g.sc.schedule.join(','), g.s.tick, Date.now() - t, 'ms', g.order(false).filter(i => g.actor(i).alive).length)
  }
  console.log(out)
  expect(Object.keys(out).some(k => k.startsWith('STALL'))).toBe(false)
}, 600000)
