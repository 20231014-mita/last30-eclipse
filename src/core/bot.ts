import { PLAYER } from './data'
import { cpuParams } from './cpu'
import { Game } from './game'
import { NONE } from './dirs'
import { Rng } from './rng'

/** 自動模擬・固定入力用の主人公。ゲームの乱数を消費しない（別系列の乱数）。製品画面からは使わない。 */
export type Policy = Partial<Record<'letter' | 'rescue' | 'post' | 'share' | 'ally' | 'propose' | 'call' | 'yes', boolean>> & {
  ending?: string; out?: 'spectate' | 'retry'
}

export class Bot {
  r: Rng; policy: Policy; planned = new Set<string>(); target: number | null = null
  constructor(seed: number, policy: Policy = {}) { this.r = new Rng((seed ^ 0x5bd1e995) >>> 0); this.policy = policy }

  choose(g: Game) {
    const k = g.awaiting!
    const opts = g.sc.options
    let v: string | boolean
    if (k === 'ack') v = 'ok'
    else if (k === 'out') v = this.policy.out ?? 'spectate'
    else if (k === 'ending') v = this.policy.ending && opts.includes(this.policy.ending) ? this.policy.ending : opts[Math.floor(this.r.next() * opts.length)]
    else v = (this.policy as Record<string, unknown>)[k] as boolean ?? this.r.next() < 0.5
    if (!g.choose(k, v)) throw new Error('bot choice rejected ' + k + ' ' + String(v))
  }

  /** 競技中の入力。主人公の技能（全項目55）でCPUと同じ判断式を使う。 */
  act(g: Game) {
    const st = g.stage
    if (!st || !g.actor(PLAYER).alive || g.sc.playerOut) return
    const key = st.id + (st.extra ? 'x' : '')
    if (st.id === 'L36' && !this.planned.has(key)) {
      this.planned.add(key)
      const c = cpuParams('L36', PLAYER)
      for (let b = 0; b < 6; b++) {
        const ok = this.r.next() < c.p, d = this.r.int(c.dmin, c.dmax)
        for (let k = b * 3; k < b * 3 + 3; k++) {
          const rs = k * 10000 + 5000
          g.push({ type: 'move', dir: 0, ms: k * 10000 })
          g.push({ type: 'move', dir: NONE, ms: ok || k % 3 !== 2 ? rs - d : rs + d })
        }
      }
    }
    if (st.id === 'L33' && !this.planned.has(key)) {
      this.planned.add(key)
      const c = cpuParams('L33', PLAYER)
      for (let b = 0; b < 5; b++) {
        const ok = this.r.next() < c.p, d = this.r.int(c.dmin, c.dmax)
        g.push({ type: 'press', ms: Game.l33Beat(b).target + Math.trunc(d / 2) + (ok ? 0 : 800) })
      }
    }
    if (st.id === 'L30' && !st.extra) {
      const a = st.actors[PLAYER]
      if (st.ms % 15000 === 0) {
        const here = Game.cellOf(a.x, a.z)
        let best: number | null = null, bd = Infinity
        for (let c = 0; c < 49; c++) {
          if (st.grid[c] === PLAYER || c === here) continue
          const cc = Game.cellCenter(c), d = (cc.x - a.x) ** 2 + (cc.z - a.z) ** 2 + this.r.int(0, 4) * 1e6
          if (d < bd) { bd = d; best = c }
        }
        this.target = best
      }
      if (this.target !== null && st.grid[this.target] === PLAYER) this.target = null
      const d = this.target === null ? NONE : Game.steer(a, this.target)
      if (d !== a.dir) g.push({ type: 'move', dir: d })
    }
    if (st.id === 'L30' && st.extra && !this.planned.has(key)) {
      this.planned.add(key)
      const c = cpuParams('L30', PLAYER)
      for (let k = 0; k < 3; k++) { const ok = this.r.next() < c.p, d = this.r.int(c.dmin, c.dmax); if (ok) g.push({ type: 'press', ms: Game.extraSignal(k) + d }) }
    }
  }

  /** 終了まで進める。maxSteps を超えたら進行不能として例外。 */
  play(g: Game, maxSteps = 2_000_000, onStep?: (g: Game) => void) {
    let n = 0
    while (!g.done) {
      if (++n > maxSteps) throw new Error('stall at ' + g.s.phase + ' ms=' + g.ms)
      if (g.awaiting) { this.choose(g); continue }
      this.act(g)
      if (!g.step()) throw new Error('stall (no progress) at ' + g.s.phase)
      onStep?.(g)
    }
    return g
  }
}
