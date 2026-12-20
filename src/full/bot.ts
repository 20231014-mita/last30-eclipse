import { Rng } from '../core/rng'
import { FullGame } from './game'

/** 自動模擬用の主人公（試験専用）。競技は debug.autoPlayer でCPUと同じ式、選択は別系列の乱数。 */
export class FullBot {
  r: Rng
  constructor(seed: number, public bias: { explore?: number; endings?: boolean; ending?: string } = {}) { this.r = new Rng((seed ^ 0x6a09e667) >>> 0) }
  pickFrom<T>(a: T[]): T { return a[Math.floor(this.r.next() * a.length)] }
  choose(g: FullGame) {
    const k = g.awaiting!, opts = g.sc.options as (string | boolean)[]
    let v: string | boolean
    if (k === 'ack') v = 'ok'
    else if (k === 'out') v = 'spectate'
    else if (k === 'ending') v = this.bias.ending && opts.includes(this.bias.ending) ? this.bias.ending : this.bias.endings === false && opts.includes('continue') ? 'continue' : this.pickFrom(opts.filter(o => o !== 'continue').length && this.r.next() < 0.7 ? opts.filter(o => o !== 'continue') : opts)
    else if (k === 'act') {
      const o = opts as string[]
      const looks = o.filter(x => !['end', 'up', 'down'].includes(x))
      v = looks.length && this.r.next() < (this.bias.explore ?? 0.6) ? this.pickFrom(looks) : this.r.next() < 0.15 ? 'end' : this.pickFrom(o.filter(x => x !== 'end').length ? o.filter(x => x !== 'end') : o)
    } else v = this.pickFrom(opts)
    if (!g.choose(k, v)) throw new Error('bot choice rejected ' + k + ' ' + String(v))
  }
  /** 終了まで進める。停止検出つき。 */
  play(g: FullGame, maxIter = 5e6): { stalled: boolean } {
    let last = -1, same = 0
    for (let it = 0; it < maxIter && !g.done; it++) {
      if (g.awaiting) this.choose(g)
      else if (!g.step()) { if (g.s.tick === last && ++same > 3) return { stalled: true } }
      if (g.s.tick !== last) { last = g.s.tick; same = 0 }
    }
    return { stalled: !g.done }
  }
}
