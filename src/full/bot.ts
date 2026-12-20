import { Rng } from '../core/rng'
import { ENDINGS } from '../core/data'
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

/** 目標の結末へ向かう自動の主人公（試験専用）。到達可能性の確認に使う。人の遊び方の代わりではない。 */
const ACT_END: Record<string, string> = { query: 'M15', minutes: 'M12', zero: 'M23', replay: 'M14', persona: 'M22', staffexit: 'M09', 'exit:alone': 'M06', 'exit:partner': 'M07', stop031: 'M19', ledger: 'M21', return: 'M25', mask: 'M13' }
const CALL_END: Record<string, string> = { reply: 'M11', anon: 'M10', present03: 'M17', accuse: 'M20' }
const WHERE: Record<string, string> = { E01: '3F', E02: 'B2', E03: 'B2', E04: '5F', E05: 'B3', E06: 'B1', E07: '2F', E08: 'B2', E09: 'B4' }
const ORDER = ['RF', '6F', '5F', '4F', '3F', '2F', '1F', 'B1', 'B2', 'B3', 'B4']
export class GoalBot extends FullBot {
  last = ''; night = 0; socialN = 0
  constructor(seed: number, public target: string, public need: string[]) { super(seed) }
  choose(g: FullGame) {
    const k = g.awaiting!, o = g.sc.options as (string | boolean)[], T = this.target
    let v: string | boolean | undefined
    const has = (f: string) => g.has(f)
    if (k === 'ending') v = o.includes(T) ? T : o.includes('continue') ? 'continue' : o[0]
    else if (k === 'callAct') { const want = Object.keys(CALL_END).find(a => CALL_END[a] === T); v = want && o.includes(want) ? want : 'final' }
    else if (k === 'extra') v = this.need.includes('diverged') ? !g.sc.preds.extra.choice : g.sc.preds.extra.choice
    else if (k === 'morning') v = (o as string[]).find(x => x.startsWith('keep')) ?? o[0]
    else if (['rescue', 'share', 'ally', 'post', 'letter'].includes(k)) v = T !== 'M02'
    else if (k === 'propose') v = false
    else if (k === 'act') {
      const acts = o as string[], ex = g.sc.ex
      // 結末を出す行動は、条件がそろってから（その行動で立つ印は除く）
      const sets: Record<string, string> = { minutes: 'minutesRead', stop031: 'both031', 'exit:alone': 'alone', 'exit:partner': 'partner70' }
      const ready = (a: string) => (a !== 'exit:partner' || g.trust(g.sc.companion, 'PLAYER') >= 70) && ENDINGS[T].all.every(f => g.has(f) || f === sets[a] || (a === 'exit:partner' && f === 'consent'))
      const direct = acts.find(a => ACT_END[a] === T && ready(a))
      const wantE = this.need.filter(e => /^E0\d$/.test(e) && !has(e))
      const pre: string[] = []
      if (wantE.some(e => ['E04'].includes(e)) || wantE.includes('E05')) pre.push('E02')
      if (wantE.includes('E05') || wantE.includes('E09')) pre.push('E04')
      if (this.need.includes('room031')) pre.push('E01', 'E04', 'E02')
      const looks = acts.filter(a => a.startsWith('look:') && (wantE.includes(a.slice(5)) || pre.includes(a.slice(5))))
      // 社交は1晩2回まで・夜の前半だけ（署名＞約束＞共同調査＞秘密）
      if (this.night !== ex.day) { this.night = ex.day; this.socialN = 0; this.last = '' }
      const rank = (a: string) => ['sign', 'promise', 'secret', 'joint'].indexOf(a.split(':')[0])
      const social = this.socialN < 2 && ex.left > 360000 ? acts.filter(a => /^(joint|promise|secret|sign):/.test(a)).sort((a, b) => rank(a) - rank(b) || g.mutual('PLAYER', b.split(':')[1]) - g.mutual('PLAYER', a.split(':')[1])) : []
      const util = acts.filter(a => (a === 'map' && this.need.includes('B4')) || ((a === 'lost' || a === 'consult') && this.need.includes('staffHelp')) || (a === 'room031' && this.need.includes('room031')))
      if (acts.includes('passage') && ex.floor === 'B1' && (this.need.includes('B4') || ['M06', 'M07', 'M19', 'M21', 'M25'].includes(T)) && !(this.need.includes('room031') && !g.has('after5'))) util.unshift('passage')
      const betray = T === 'M02' ? acts.filter(a => a.startsWith('betray:')) : []
      v = direct ?? looks[0] ?? betray[0] ?? util[0] ?? (this.need.includes('social') ? social[0] : undefined)
      if (v === undefined) {
        // 次に行く階: 未取得の資料・必要な設備のある階で、入れる最も近い階
        const goals = new Set<string>()
        for (const e of [...wantE, ...pre]) if (!has(e)) goals.add(WHERE[e])
        if (this.need.includes('B4') && !has('map')) goals.add('B1')
        if (this.need.includes('staffHelp') && !has('staffHelp')) goals.add('B1')
        if (this.need.includes('room031') || ['M06', 'M07', 'M19', 'M21', 'M25'].includes(T)) goals.add('B4')
        if (T === 'M09' && has('staffHelp')) goals.add('1F')
        if (T === 'M13') goals.add('6F')
        if (['M12', 'M23'].includes(T)) goals.add('B2')
        if (['M14', 'M22'].includes(T)) goals.add('B3')
        if (T === 'M15') goals.add('2F')
        if (T === 'M02' && ex.day === 3) goals.add('1F')
        if (this.need.includes('social') && social.length === 0) { /* 3F で行う */ }
        const here = ORDER.indexOf(ex.floor)
        // 先に取ると先へ進める資料の階を優先（02→5F が開く、04→B3、05）
        const pri = (f: string) => Math.min(9, ...['E02', 'E04', 'E05'].map((e, i) => (WHERE[e] === f && goals.has(f) && !has(e) ? i : 9)))
        const reach = [...goals].filter(f => g.canEnter(f as any) || f === ex.floor).sort((a, b) => pri(a) - pri(b) || Math.abs(ORDER.indexOf(a) - here) - Math.abs(ORDER.indexOf(b) - here))
        const to = reach.find(f => f !== ex.floor)
        if (to) v = ORDER.indexOf(to) < here ? 'up' : 'down'
        if (v && !acts.includes(v as string)) v = undefined
        // 往復を避ける
        const prev = this.last
        if ((v === 'up' && prev === 'down') || (v === 'down' && prev === 'up')) v = undefined
      }
      if (v === undefined) v = this.need.includes('social') && ex.floor !== '3F' && acts.includes(ORDER.indexOf(ex.floor) > 4 ? 'up' : 'down') ? (ORDER.indexOf(ex.floor) > 4 ? 'up' : 'down') : 'end'
    }
    if (k === 'act') { this.last = String(v); if (/^(joint|promise|secret|sign):/.test(this.last)) this.socialN++ }
    if (v === undefined || !o.some(x => x === v)) return super.choose(g)
    if (!g.choose(k, v)) throw new Error('goal bot rejected ' + k + ' ' + String(v))
  }
}
