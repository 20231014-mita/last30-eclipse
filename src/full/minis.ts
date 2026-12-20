// 完成版の各競技（本人は実入力、CPUは C01 の成功確率と反応遅延で事前に決める）。
// 正本は秒数・基準・失敗の概要だけを定める（data/competitions.json, status: draft）。
// 閾値・配置・問題の作り方は実装選択（docs/implementation.md F20〜）で、すべて調整候補（D07）。
import { COMP, PLAYER } from '../core/data'
import { band } from '../core/cpu'
import { NONE, UX, UZ } from '../core/dirs'
import { Rng } from '../core/rng'
import { Tx, tx } from './meta'

export interface MInp { ms: number; type: 'move' | 'press' | 'pick'; dir?: number; value?: string }
export interface MiniCtx {
  ids: string[] // 参加者（番号順）
  player: boolean // 本人が参加中
  num(id: string): number
  stats(id: string): number[]
  rng<T>(f: (r: Rng) => T): T
  teams: string[][]
  ev(type: string, data?: Record<string, unknown>): void
}
export interface Res { ok: boolean; key: number[]; note?: string }
export type Glyph = { svg: string }
export type ViewOpt = { v: string; label?: Tx | string; glyph?: Glyph; on?: boolean; dis?: boolean }
export type View =
  | { t: 'needle'; pos: number; win: number; info: Tx[]; active: boolean }
  | { t: 'beat'; kind: 'rope' | 'bar' | 'metro'; frac: number; bar?: 'low' | 'high'; info: Tx[]; active: boolean }
  | { t: 'choice'; prompt: Tx; body: (Tx | Glyph)[]; opts: ViewOpt[]; info: Tx[]; cols?: number }
  | { t: 'arena'; w: number; h: number; cells: string; ents: { x: number; z: number; k: string; r?: number; a?: number; label?: string }[]; info: Tx[]; cell: number }
  | { t: 'wait'; info: Tx[] }
export interface MiniDef {
  sizes?: (n: number) => number[]
  start(c: MiniCtx): any
  tick(c: MiniCtx, d: any, t0: number, t1: number, due: MInp[]): void
  result(c: MiniCtx, d: any): Record<string, Res>
  view(c: MiniCtx, d: any, ms: number): View
  /** 本人の操作が無い区間（早送り可） */
  idle?(c: MiniCtx, d: any, ms: number): boolean
}

// ───────────── 共通 ─────────────
export const WIN = 250 // 共通の成功猶予ms（L36 の停止猶予と同じ値を流用。F20）
export function params(comp: string, stats: number[]) {
  const c = COMP[comp], b = band(stats[c.skill])
  return { p: c.cpu.success[b], dmin: c.cpu.delayMs[b][0], dmax: c.cpu.delayMs[b][1] }
}
const byId = (a: string, b: string) => (a === PLAYER ? -1 : b === PLAYER ? 1 : a < b ? -1 : a > b ? 1 : 0)
export const cpusById = (c: MiniCtx) => c.ids.filter(i => i !== PLAYER).sort(byId)
/** C01: 試行ごとに u<p で成功、遅延は閉区間の一様整数。乱数は人物ID昇順・試行順。 */
export function cpuTrials(c: MiniCtx, comp: string, n: number): Record<string, { ok: boolean; d: number }[]> {
  const out: Record<string, { ok: boolean; d: number }[]> = {}
  c.rng(r => { for (const id of cpusById(c)) { const q = params(comp, c.stats(id)); out[id] = Array.from({ length: n }, () => ({ ok: r.next() < q.p, d: r.int(q.dmin, q.dmax) })) } })
  return out
}
/** CPU のタイミング誤差: 成功は遅延/4（猶予内）、失敗は300＋遅延（F21） */
export const cpuErr = (t: { ok: boolean; d: number }) => (t.ok ? Math.floor(t.d / 4) : 300 + t.d)
const has = (c: MiniCtx) => c.player && c.ids.includes(PLAYER)
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
/** 端末間で結果が変わらないよう sqrt（正しく丸められる）だけを使う。三角関数・hypot は判定に使わない。 */
const hyp = (a: number, b: number) => Math.sqrt(a * a + b * b)
const SYM = ['●', '▲', '■', '◆', '★', '✚']
const sec = (ms: number) => Math.max(0, Math.ceil(ms / 1000))
const timeLeft = (end: number, ms: number) => tx(`残り ${sec(end - ms)}秒`, `${sec(end - ms)} s left`)
const svg = (w: number, h: number, body: string): Glyph => ({ svg: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>` })
/** 班分け: 基本 k 人、余りは k−1〜k+1 人（F22） */
export function groupSizes(n: number, k: number, min: number, max: number): number[] {
  if (n <= max) return [n]
  let g = Math.round(n / k)
  while (g * max < n) g++
  while (g > 1 && g * min > n) g--
  const base = Math.floor(n / g), extra = n % g
  return Array.from({ length: g }, (_, i) => base + (i < extra ? 1 : 0))
}

// ───────────── 針（タイミング）系 ─────────────
interface Trial { open: number; target: number; close: number }
function needleView(tr: Trial[], presses: (number | null)[], ms: number, info: Tx[]): View {
  let k = tr.findIndex(t => ms < t.close); if (k < 0) k = tr.length - 1
  const t = tr[k], half = (t.close - t.open) / 2
  const active = ms >= t.open && ms < t.close && presses[k] === null
  return { t: 'needle', pos: Math.max(-1, Math.min(1, (ms - t.target) / half)), win: WIN / half, info, active }
}
function takePress(tr: Trial[], presses: (number | null)[], due: MInp[]) {
  for (const i of due) {
    if (i.type !== 'press') continue
    const k = tr.findIndex(t => i.ms >= t.open && i.ms < t.close)
    if (k >= 0 && presses[k] === null) presses[k] = i.ms
  }
}
const pErr = (tr: Trial[], presses: (number | null)[]) => tr.map((t, k) => (presses[k] === null ? 10000 : Math.abs(presses[k]! - t.target)))

function soloNeedle(comp: string, n: number, span: number, score: (errs: number[]) => { ok: boolean; key: number[] }, label: (errs: number[], k: number) => Tx[]): MiniDef {
  const trials = () => Array.from({ length: n }, (_, k) => ({ open: k * span + 1000, target: k * span + 1000 + (span - 2000) / 2, close: k * span + span - 1000 }))
  return {
    start(c) { return { tr: trials(), me: Array(n).fill(null), cpu: cpuTrials(c, comp, n) } },
    tick(c, d, _t0, _t1, due) { takePress(d.tr, d.me, due) },
    result(c, d) {
      const out: Record<string, Res> = {}
      for (const id of c.ids) out[id] = score(id === PLAYER ? pErr(d.tr, d.me) : d.cpu[id].map(cpuErr))
      return out
    },
    view(c, d, ms) { const e = pErr(d.tr, d.me); const k = Math.max(0, d.tr.findIndex((t: Trial) => ms < t.close)); return needleView(d.tr, d.me, ms, label(e.slice(0, k), k)) },
    idle(c, d, ms) { const k = d.tr.findIndex((t: Trial) => ms < t.close); return !has(c) || k < 0 || d.me[k] !== null || ms < d.tr[k].open - 1500 },
  }
}
const L06 = soloNeedle('L06', 5, 24000, e => { const s = e.filter(x => x <= WIN).length; return { ok: s >= 3, key: [s >= 3 ? 0 : 1, -s, sum(e)] } },
  (e, k) => [tx(`試行 ${Math.min(5, k + 1)}/5　成功 ${e.filter(x => x <= WIN).length}`, `Try ${Math.min(5, k + 1)}/5  Success ${e.filter(x => x <= WIN).length}`)])
const pts07 = (e: number) => (e <= 100 ? 3 : e <= WIN ? 2 : e <= 450 ? 1 : 0)
const L07 = soloNeedle('L07', 10, 18000, e => { const p = sum(e.map(pts07)); return { ok: p >= 15, key: [p >= 15 ? 0 : 1, -p, sum(e)] } },
  (e, k) => [tx(`${Math.min(10, k + 1)}球目　${sum(e.map(pts07))}点（15点で達成）`, `Ball ${Math.min(10, k + 1)}  ${sum(e.map(pts07))} pts (15 to pass)`)])

/** L04 バランスタワー: 2〜4人卓、1手10秒×各5手、手番の針。成功+1、崩すと−1（F23） */
const L04: MiniDef = {
  start(c) {
    const tables = groupSizes(c.ids.length, 4, 2, 4); const tb: string[][] = []; let i = 0
    for (const n of tables) { tb.push(c.ids.slice(i, i + n)); i += n }
    const cpu = cpuTrials(c, 'L04', 5)
    const turns: Record<string, Trial[]> = {}
    for (const t of tb) t.forEach((id, j) => { turns[id] = Array.from({ length: 5 }, (_, m) => { const s = (m * t.length + j) * 10000; return { open: s + 1000, target: s + 5000, close: s + 9000 } }) })
    return { tb, turns, cpu, me: Array(5).fill(null) }
  },
  tick(c, d, _a, _b, due) { if (d.turns[PLAYER]) takePress(d.turns[PLAYER], d.me, due) },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      const e = id === PLAYER ? pErr(d.turns[PLAYER], d.me) : d.cpu[id].map(cpuErr)
      const s = e.filter((x: number) => x <= WIN).length, f = 5 - s
      out[id] = { ok: true, key: [-(s - f), sum(e)] }
    }
    return out
  },
  view(c, d, ms) {
    const tr = d.turns[PLAYER] as Trial[] | undefined
    if (!tr) return { t: 'wait', info: [timeLeft(240000, ms)] }
    const e = pErr(tr, d.me), done = tr.filter(t => ms >= t.close).length
    const s = e.slice(0, done).filter(x => x <= WIN).length
    const mine = tr.some(t => ms >= t.open - 1000 && ms < t.close)
    if (!mine) return { t: 'wait', info: [tx(`相手の手番　得点 ${s - (done - s)}`, `Opponent’s turn  Score ${s - (done - s)}`)] }
    return needleView(tr, d.me, ms, [tx(`あなたの手番 ${Math.min(5, done + 1)}/5　得点 ${s - (done - s)}`, `Your move ${Math.min(5, done + 1)}/5  Score ${s - (done - s)}`)])
  },
  idle(c, d, ms) { const tr = d.turns[PLAYER] as Trial[] | undefined; return !tr || !tr.some((t, k) => ms >= t.open - 1500 && ms < t.close && d.me[k] === null) },
}

// ───────────── 班の針（L33 は試作と同じ式、L13 は差0.6秒） ─────────────
function teamBeats(comp: string, spread: number, sizes: (n: number) => number[]): MiniDef {
  const beat = (b: number) => ({ open: b * 36000 + 24000, target: b * 36000 + 30000, close: b * 36000 + 36000 })
  const tr = Array.from({ length: 5 }, (_, b) => beat(b))
  return {
    sizes,
    start(c) {
      const presses: Record<string, (number | null)[]> = {}
      for (const id of c.ids) presses[id] = [null, null, null, null, null]
      const cpu = cpuTrials(c, comp, 5) // C02: 成功は目標＋遅延/2、失敗はさらに800ms遅れる
      for (const id of Object.keys(cpu)) cpu[id].forEach((t, b) => { presses[id][b] = beat(b).target + Math.trunc(t.d / 2) + (t.ok ? 0 : 800) })
      return { presses }
    },
    tick(c, d, _a, _b, due) { if (d.presses[PLAYER]) takePress(tr, d.presses[PLAYER], due) },
    result(c, d) {
      const out: Record<string, Res> = {}
      const err = (id: string, b: number) => { const p = d.presses[id][b]; return p === null ? 10000 : Math.abs(p - tr[b].target) }
      for (const tm of c.teams) {
        const okb = tr.map((_, b) => { const v = tm.map(id => d.presses[id][b]); return v.every(x => x !== null) && Math.max(...(v as number[])) - Math.min(...(v as number[])) <= spread })
        const sc = okb.filter(Boolean).length
        const errs = tm.map(id => sum([0, 1, 2, 3, 4].map(b => err(id, b))))
        const teamErr = Math.round(sum(errs) / tm.length)
        tm.forEach((id, i) => { out[id] = { ok: sc >= 3, key: [sc >= 3 ? 0 : 1, -sc, teamErr, errs[i]], note: okb.map(x => (x ? '1' : '0')).join('') } })
      }
      return out
    },
    view(c, d, ms) {
      const me = d.presses[PLAYER] ?? [null, null, null, null, null]
      const b = Math.min(4, Math.floor(ms / 36000))
      return needleView(tr, me, ms, [tx(`拍 ${b + 1}/5　班で合わせる`, `Beat ${b + 1}/5 — sync with your team`)])
    },
    idle(c, d, ms) { const b = Math.min(4, Math.floor(ms / 36000)); return !has(c) || ms < tr[b].open - 2000 || d.presses[PLAYER][b] !== null },
  }
}
const L33 = teamBeats('L33', 700, n => groupSizes(n, 3, 2, 4))
const L13 = teamBeats('L13', 600, n => groupSizes(n, 4, 3, 4))

// ───────────── 連続タイミング（縄・棒・拍） ─────────────
/** L26: 縄の通過時刻。60秒ごとに周期を短縮（予告後に加速） */
function ropeTimes() { const out: number[] = []; let t = 3000; while (t < 178000) { out.push(t); t += t < 60000 ? 3000 : t < 120000 ? 2400 : 1800 } return out }
function streak(ok: boolean[]) { let m = 0, c = 0; for (const x of ok) { c = x ? c + 1 : 0; m = Math.max(m, c) } return m }
const L26: MiniDef = {
  start(c) { const ts = ropeTimes(); return { ts, me: ts.map(() => null as number | null), cpu: cpuTrials(c, 'L26', ts.length) } },
  tick(c, d, _a, _b, due) {
    for (const i of due) if (i.type === 'press') { const k = d.ts.findIndex((t: number) => i.ms >= t - 600 && i.ms < t + 200); if (k >= 0 && d.me[k] === null) d.me[k] = i.ms }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      const ok: boolean[] = id === PLAYER ? d.ts.map((t: number, k: number) => d.me[k] !== null && Math.abs(d.me[k] - (t - 150)) <= WIN) : d.cpu[id].map((x: any) => x.ok)
      out[id] = { ok: true, key: [-streak(ok), -ok.filter(Boolean).length] }
    }
    return out
  },
  view(c, d, ms) {
    const k = d.ts.findIndex((t: number) => t + 200 > ms); const t = d.ts[Math.max(0, k)], prev = k > 0 ? d.ts[k - 1] : 0
    const ok = d.ts.slice(0, Math.max(0, k)).map((tt: number, j: number) => d.me[j] !== null && Math.abs(d.me[j] - (tt - 150)) <= WIN)
    let cur = 0; for (let j = ok.length - 1; j >= 0 && ok[j]; j--) cur++
    const warn = (ms > 55000 && ms < 60000) || (ms > 115000 && ms < 120000)
    return { t: 'beat', kind: 'rope', frac: k < 0 ? 0 : 1 - (t - ms) / Math.max(1, t - prev), active: k >= 0, info: [tx(`連続 ${cur}　最高 ${streak(ok)}　成功 ${ok.filter(Boolean).length}`, `Streak ${cur}  Best ${streak(ok)}  Total ${ok.filter(Boolean).length}`), ...(warn ? [tx('まもなく加速', 'Speeding up soon')] : [])] }
  },
}
/** L27: 2.5秒ごとに低い棒（跳ぶ）か高い棒（しゃがむ）。相反する動作を同時に要求しない。 */
const L27: MiniDef = {
  start(c) {
    const bars: { t: number; high: boolean }[] = []
    c.rng(r => { for (let t = 3000; t < 178000; t += 2500) bars.push({ t, high: r.next() < 0.5 }) })
    return { bars, jump: bars.map(() => false), duckFrom: null as number | null, duck: bars.map(() => false), dir: NONE, cpu: cpuTrials(c, 'L27', bars.length) }
  },
  tick(c, d, t0, t1, due) {
    for (const i of due) {
      if (i.type === 'press') { const k = d.bars.findIndex((b: any) => i.ms >= b.t - 600 && i.ms <= b.t); if (k >= 0 && !d.bars[k].high) d.jump[k] = true }
      if (i.type === 'move') d.dir = i.dir
    }
    const down = d.dir !== NONE && UZ[d.dir] < 0
    d.bars.forEach((b: any, k: number) => { if (b.t >= t0 && b.t < t1) d.duck[k] = down })
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      const ok: boolean[] = id === PLAYER ? d.bars.map((b: any, k: number) => (b.high ? d.duck[k] : d.jump[k] && !d.duck[k])) : d.cpu[id].map((x: any) => x.ok)
      out[id] = { ok: true, key: [-ok.filter(Boolean).length, -streak(ok)] }
    }
    return out
  },
  view(c, d, ms) {
    const k = d.bars.findIndex((b: any) => b.t >= ms); const b = d.bars[Math.max(0, k)]
    const done = d.bars.filter((x: any) => x.t < ms).length
    const ok = d.bars.slice(0, done).filter((x: any, j: number) => (x.high ? d.duck[j] : d.jump[j] && !d.duck[j])).length
    return { t: 'beat', kind: 'bar', bar: b?.high ? 'high' : 'low', frac: k < 0 ? 0 : 1 - (b.t - ms) / 2500, active: k >= 0, info: [tx(`回避 ${ok}/${done}`, `Cleared ${ok}/${done}`), tx(b?.high ? '次: 高い棒 → しゃがむ（下）' : '次: 低い棒 → 跳ぶ（Space）', b?.high ? 'Next: high bar → duck (down)' : 'Next: low bar → jump (Space)')] }
  },
}
/** L09 二人三脚: 0.8秒ごとの拍で班全員が成功すると1m前進。失敗の次の拍は停止。100mで到達（F24） */
function l09Walk(oks: boolean[][]): { dist: number; fin: number | null } {
  let dist = 0, skip = false
  for (let b = 0; b < oks[0].length; b++) {
    if (skip) { skip = false; continue }
    if (oks.every(o => o[b])) { dist++; if (dist >= 100) return { dist, fin: 2000 + b * 800 } } else skip = true
  }
  return { dist, fin: null }
}
const L09_BEATS = Array.from({ length: 220 }, (_, b) => 2000 + b * 800)
const L09: MiniDef = {
  sizes: n => groupSizes(n, 2, 2, 3),
  start(c) { return { me: L09_BEATS.map(() => null as number | null), cpu: cpuTrials(c, 'L09', L09_BEATS.length) } },
  tick(c, d, _a, _b, due) { for (const i of due) if (i.type === 'press') { const k = L09_BEATS.findIndex(t => Math.abs(i.ms - t) <= 400); if (k >= 0 && d.me[k] === null) d.me[k] = i.ms } },
  result(c, d) {
    const out: Record<string, Res> = {}
    const oks = (id: string): boolean[] => (id === PLAYER ? L09_BEATS.map((t, k) => d.me[k] !== null && Math.abs(d.me[k] - t) <= WIN) : d.cpu[id].map((x: any) => x.ok))
    for (const tm of c.teams) { const w = l09Walk(tm.map(oks)); for (const id of tm) out[id] = { ok: w.fin !== null, key: [w.fin === null ? 1 : 0, w.fin ?? -w.dist] } }
    return out
  },
  view(c, d, ms) {
    const k = L09_BEATS.findIndex(t => t + 400 > ms); const t = L09_BEATS[Math.max(0, k)]
    const tm = c.teams.find(x => x.includes(PLAYER)) ?? [PLAYER]
    const upto = Math.max(0, k)
    const oks = tm.map(id => (id === PLAYER ? L09_BEATS.slice(0, upto).map((tt, j) => d.me[j] !== null && Math.abs(d.me[j] - tt) <= WIN) : d.cpu[id].slice(0, upto).map((x: any) => x.ok)))
    const w = upto ? l09Walk(oks) : { dist: 0, fin: null }
    return { t: 'beat', kind: 'metro', frac: k < 0 ? 0 : 1 - (t - ms) / 800, active: k >= 0, info: [tx(`距離 ${w.dist}/100m`, `Distance ${w.dist}/100 m`)] }
  },
}

// ───────────── 選択（問題）系 ─────────────
interface Q { start: number; end: number; opts: string[]; ans: string; data: any }
function qIndex(qs: Q[], ms: number) { return qs.findIndex(q => ms >= q.start && ms < q.end) }
/** 1問1回答の汎用。CPUは試行ごとに u<p で正解、回答時刻は開始＋遅延×10（F25） */
function quiz(comp: string, n: number, span: number, gen: (r: Rng, k: number) => Q, show: (q: Q, lang?: never) => { prompt: Tx; body: (Tx | Glyph)[]; opts: ViewOpt[]; cols?: number },
  score: (correct: number, time: number) => { ok: boolean; key: number[] }, gap = 0): MiniDef {
  return {
    start(c) {
      const qs: Q[] = []
      c.rng(r => { for (let k = 0; k < n; k++) qs.push({ ...gen(r, k), start: k * span + gap, end: (k + 1) * span }) })
      return { qs, me: qs.map(() => null as null | { v: string; ms: number }), cpu: cpuTrials(c, comp, n) }
    },
    tick(c, d, _a, _b, due) {
      for (const i of due) if (i.type === 'pick') { const k = qIndex(d.qs, i.ms); if (k >= 0 && !d.me[k] && d.qs[k].opts.includes(i.value!)) d.me[k] = { v: i.value!, ms: i.ms - d.qs[k].start } }
    },
    result(c, d) {
      const out: Record<string, Res> = {}
      for (const id of c.ids) {
        if (id === PLAYER) { const ok = d.qs.map((q: Q, k: number) => d.me[k]?.v === q.ans); out[id] = score(ok.filter(Boolean).length, sum(d.me.map((m: any, k: number) => (m ? m.ms : d.qs[k].end - d.qs[k].start)))) }
        else out[id] = score(d.cpu[id].filter((x: any) => x.ok).length, sum(d.cpu[id].map((x: any) => x.d * 10)))
      }
      return out
    },
    view(c, d, ms) {
      const k = qIndex(d.qs, ms)
      const right = d.qs.filter((q: Q, j: number) => d.me[j]?.v === q.ans).length, answered = d.me.filter(Boolean).length
      const info = [tx(`問 ${Math.max(1, k + 1)}/${n}　回答 ${answered}`, `Q ${Math.max(1, k + 1)}/${n}  Answered ${answered}`)]
      if (k < 0) return { t: 'wait', info }
      const q = d.qs[k], s = show(q)
      info.push(timeLeft(q.end, ms))
      if (d.me[k]) return { t: 'wait', info: [...info, tx(`回答済み（正解 ${right}）`, `Answered (correct ${right})`)] }
      return { t: 'choice', ...s, info }
    },
    idle(c, d, ms) { const k = qIndex(d.qs, ms); return !has(c) || k < 0 || !!d.me[k] },
  }
}
// L32 欠けた記録: 格子上の経路の中央区間が欠ける。候補4つから正しい区間。
function walk(r: Rng): number[][] {
  for (;;) {
    const p = [[r.int(0, 4), r.int(0, 4)]]
    for (let s = 0; s < 6; s++) {
      const [x, y] = p[p.length - 1]
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && a < 5 && b >= 0 && b < 5 && !p.some(q => q[0] === a && q[1] === b))
      if (!n.length) break
      p.push(n[r.int(0, n.length - 1)])
    }
    if (p.length === 7) return p
  }
}
const pt = (q: number[]) => `${q[0] * 22 + 12},${q[1] * 22 + 12}`
function pathSvg(p: number[][], seg?: number[][]) {
  let s = ''
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) s += `<circle cx="${x * 22 + 12}" cy="${y * 22 + 12}" r="1.6" fill="#888"/>`
  s += `<polyline points="${p.slice(0, 3).map(pt).join(' ')}" fill="none" stroke="#1a1b22" stroke-width="3"/><polyline points="${p.slice(4).map(pt).join(' ')}" fill="none" stroke="#1a1b22" stroke-width="3"/>`
  s += `<circle cx="${p[0][0] * 22 + 12}" cy="${p[0][1] * 22 + 12}" r="4" fill="#1a1b22"/>`
  if (seg) s += `<polyline points="${seg.map(pt).join(' ')}" fill="none" stroke="#c8102e" stroke-width="3"/>`
  return svg(112, 112, s)
}
const L32 = quiz('L32', 3, 60000, (r) => {
  const p = walk(r)
  const right = [p[2], p[3], p[4]]
  const cands: number[][][] = [right]
  let guard = 0
  while (cands.length < 4 && guard++ < 200) {
    const m = [p[2][0] + r.int(-1, 1), p[2][1] + r.int(-1, 1)], e = [m[0] + r.int(-1, 1), m[1] + r.int(-1, 1)]
    if ([m, e].some(q => q[0] < 0 || q[0] > 4 || q[1] < 0 || q[1] > 4)) continue
    if (e[0] === p[4][0] && e[1] === p[4][1]) continue
    if (cands.some(cd => cd[1][0] === m[0] && cd[1][1] === m[1] && cd[2][0] === e[0] && cd[2][1] === e[1])) continue
    cands.push([p[2], m, e])
  }
  const order = r.shuffle([0, 1, 2, 3])
  return { start: 0, end: 0, opts: ['0', '1', '2', '3'], ans: String(order.indexOf(0)), data: { p, segs: order.map(i => cands[i]) } }
}, q => ({ prompt: tx('赤い線で欠けた区間を正しく補う候補はどれか', 'Which red segment correctly fills the gap?'), body: [pathSvg(q.data.p)], opts: q.data.segs.map((s: number[][], i: number) => ({ v: String(i), glyph: pathSvg(q.data.p, s) })), cols: 4 }),
  (n, t) => ({ ok: n >= 2, key: [n >= 2 ? 0 : 1, -n, t] }))
// L34 消された一手: 映像と証言（言葉）の6手を比べ、書き換えられた一手を選ぶ
const MOVES: Tx[] = [tx('北', 'north'), tx('東', 'east'), tx('南', 'south'), tx('西', 'west'), tx('止', 'stop')]
const ARROW = ['↑', '→', '↓', '←', '■']
const L34 = quiz('L34', 5, 48000, (r) => {
  const v = Array.from({ length: 6 }, () => r.int(0, 4)); const k = r.int(0, 5); const w = v.slice(); w[k] = (v[k] + r.int(1, 4)) % 5
  return { start: 0, end: 0, opts: ['0', '1', '2', '3', '4', '5'], ans: String(k), data: { v, w } }
}, q => ({
  prompt: tx('映像と証言で食い違う一手は何手目か', 'Which move differs between the footage and the testimony?'),
  body: [tx('映像　' + q.data.v.map((m: number) => ARROW[m]).join(' '), 'Footage  ' + q.data.v.map((m: number) => ARROW[m]).join(' ')),
    tx('証言　' + q.data.w.map((m: number) => MOVES[m].ja).join('、'), 'Testimony  ' + q.data.w.map((m: number) => MOVES[m].en).join(', '))],
  opts: [0, 1, 2, 3, 4, 5].map(i => ({ v: String(i), label: tx(`${i + 1}手目`, `Move ${i + 1}`) })), cols: 6,
}), (n, t) => ({ ok: true, key: [-n, t] }))
// L17 嘘つき投票: 資料3行と3人の証言。資料と食い違う話者と根拠の行を選ぶ（2項目×3問）
const PLACES: Tx[] = [tx('食堂', 'dining hall'), tx('宿舎', 'dormitory'), tx('広場', 'plaza'), tx('倉庫', 'storage')]
const STATES: [Tx, Tx][] = [[tx('照明が点いていた', 'lights were on'), tx('照明が消えていた', 'lights were off')], [tx('施錠されていた', 'was locked'), tx('開いていた', 'was open')], [tx('無人だった', 'was empty'), tx('混んでいた', 'was crowded')]]
const L17: MiniDef = (() => {
  const base = quiz('L17', 3, 100000, (r) => {
    const facts = r.shuffle([0, 1, 2, 3]).slice(0, 3).map((pl, i) => ({ h: 19 + i * 2 + r.int(0, 1), pl, s: r.int(0, 2), v: r.int(0, 1) }))
    const liar = r.int(0, 2), line = r.shuffle([0, 1, 2])
    return { start: 0, end: 0, opts: [], ans: `${liar}:${line[liar]}`, data: { facts, liar, line } }
  }, () => ({ prompt: tx('', ''), body: [], opts: [] }), (n, t) => ({ ok: true, key: [-n, t] }))
  return {
    ...base,
    tick(c, d, _a, _b, due) {
      for (const i of due) {
        if (i.type !== 'pick') continue
        const k = qIndex(d.qs, i.ms); if (k < 0) continue
        const m = (d.me[k] ??= { s: null, l: null, ms: 0 })
        if (i.value!.startsWith('s') && m.s === null) m.s = +i.value!.slice(1)
        else if (i.value!.startsWith('l') && m.s !== null && m.l === null) { m.l = +i.value!.slice(1); m.ms = i.ms - d.qs[k].start }
      }
    },
    result(c, d) {
      const out: Record<string, Res> = {}
      for (const id of c.ids) {
        if (id === PLAYER) {
          const pts = sum(d.qs.map((q: Q, k: number) => { const m = d.me[k]; if (!m) return 0; const [s, l] = q.ans.split(':').map(Number); return (m.s === s ? 1 : 0) + (m.l === l ? 1 : 0) }))
          out[id] = { ok: true, key: [-pts, sum(d.me.map((m: any) => (m ? m.ms : 100000)))] }
        } else { const tr = d.cpu[id] as { ok: boolean; d: number }[]; out[id] = { ok: true, key: [-sum(tr.map(x => (x.ok ? 2 : 0))), sum(tr.map(x => x.d * 10))] } }
      }
      return out
    },
    view(c, d, ms) {
      const k = qIndex(d.qs, ms)
      const info = [tx(`問 ${Math.max(1, k + 1)}/3`, `Q ${Math.max(1, k + 1)}/3`)]
      if (k < 0) return { t: 'wait', info }
      const q = d.qs[k], m = d.me[k], f = q.data.facts
      info.push(timeLeft(q.end, ms))
      if (m && m.l !== null) return { t: 'wait', info: [...info, tx('回答済み', 'Answered')] }
      const body: Tx[] = [tx('【資料】', '[Record]'), ...f.map((x: any, i: number) => tx(`${i + 1}. ${x.h}時　${PLACES[x.pl].ja}は${STATES[x.s][x.v].ja}`, `${i + 1}. ${x.h}:00  The ${PLACES[x.pl].en} ${STATES[x.s][x.v].en}`))]
      body.push(tx('【証言】', '[Testimony]'))
      ;['A', 'B', 'C'].forEach((s, i) => { const x = f[q.data.line[i]]; const v = i === q.data.liar ? 1 - x.v : x.v; body.push(tx(`${s}「${x.h}時、${PLACES[x.pl].ja}は${STATES[x.s][v].ja}」`, `${s}: “At ${x.h}:00 the ${PLACES[x.pl].en} ${STATES[x.s][v].en}.”`)) })
      if (!m || m.s === null) return { t: 'choice', prompt: tx('資料と食い違う話者は', 'Who contradicts the record?'), body, opts: ['A', 'B', 'C'].map((s, i) => ({ v: 's' + i, label: s })), info, cols: 3 }
      return { t: 'choice', prompt: tx('根拠となる資料の行は', 'Which line proves it?'), body, opts: [0, 1, 2].map(i => ({ v: 'l' + i, label: tx(`${i + 1}行目`, `Line ${i + 1}`) })), info, cols: 3 }
    },
    idle(c, d, ms) { const k = qIndex(d.qs, ms); return !has(c) || k < 0 || (d.me[k] && d.me[k].l !== null) },
  }
})()
// L24 閉ざされる扉: 5部屋の記号から手掛かりに合う部屋（5問×36秒）
const L24 = quiz('L24', 5, 36000, (r) => {
  const rooms: number[][] = []
  while (rooms.length < 5) { const x = [r.int(0, 3), r.int(0, 3), r.int(0, 3)].sort(); if (!rooms.some(y => y.join() === x.join())) rooms.push(x) }
  const a = r.int(0, 4)
  return { start: 0, end: 0, opts: ['0', '1', '2', '3', '4'], ans: String(a), data: { rooms, a } }
}, q => {
  const t = q.data.rooms[q.data.a] as number[]
  const cnt = [0, 1, 2, 3].map(s => t.filter(x => x === s).length)
  const hj = cnt.map((n, s) => (n ? `${SYM[s]}×${n}` : '')).filter(Boolean).join('・')
  return { prompt: tx(`手掛かり: ${hj} の部屋`, `Hint: the room with ${hj}`), body: [], opts: q.data.rooms.map((rm: number[], i: number) => ({ v: String(i), label: `${i + 1}  ${rm.map(s => SYM[s]).join('')}` })), cols: 5 }
}, (n, t) => ({ ok: true, key: [-n, t] }))

// L19 暗号解読: 3問。誤答で3秒待機。全問正解で開扉（F26）
const L19: MiniDef = {
  start(c) {
    const qs: any[] = []
    c.rng(r => {
      const a = r.int(1, 3), st = r.int(1, 2) // (a) 図形順: ●の数の等差列
      const seq = [0, 1, 2].map(i => a + st * i), ans = a + st * 3
      qs.push({ kind: 'seq', seq, opts: r.shuffle([ans, ans + 1, ans - 1, ans + st + 1].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i)).map(String), ans: String(ans) })
      const syms = r.shuffle([0, 1, 2, 3]), dots = r.shuffle([1, 2, 3, 4]) // (b) 記号並べ: 印の少ない順
      const right = syms.slice().sort((x, y) => dots[syms.indexOf(x)] - dots[syms.indexOf(y)])
      const alts = [right, right.slice().reverse(), [right[1], right[0], right[2], right[3]], [right[0], right[2], right[1], right[3]]]
      const ord = r.shuffle([0, 1, 2, 3])
      qs.push({ kind: 'sort', syms, dots, opts: ord.map(String), alts: ord.map(i => alts[i]), ans: String(ord.indexOf(0)) })
      const table = r.shuffle([1, 2, 3, 4, 5, 6]).slice(0, 5), code = [r.int(0, 4), r.int(0, 4), r.int(0, 4)] // (c) 対応表
      const val = code.map(i => table[i]).join('')
      const cands = [val]; while (cands.length < 4) { const v = [0, 1, 2].map(() => table[r.int(0, 4)]).join(''); if (!cands.includes(v)) cands.push(v) }
      const o2 = r.shuffle(cands)
      qs.push({ kind: 'map', table, code, opts: o2, ans: val })
    })
    return { qs, k: 0, wrong: 0, lockUntil: 0, solved: [] as number[], cpu: cpuTrials(c, 'L19', 3), fin: null as number | null }
  },
  tick(c, d, _a, _b, due) {
    for (const i of due) {
      if (i.type !== 'pick' || d.k >= 3 || i.ms < d.lockUntil) continue
      const q = d.qs[d.k]
      if (!q.opts.includes(i.value)) continue
      if (i.value === q.ans) { d.solved.push(i.ms); d.k++; if (d.k >= 3) d.fin = i.ms } else { d.wrong++; d.lockUntil = i.ms + 3000 }
    }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: d.k >= 3, key: [d.k >= 3 ? 0 : 1, -d.k, d.wrong, d.fin ?? 240000] }
      else { const tr = d.cpu[id] as { ok: boolean; d: number }[]; const n = tr.filter(x => x.ok).length; const t = sum(tr.map(x => 20000 + x.d * 20 + (x.ok ? 0 : 3000))); out[id] = { ok: n === 3, key: [n === 3 ? 0 : 1, -n, 3 - n, t] } }
    }
    return out
  },
  view(c, d, ms) {
    const info = [tx(`解いた ${d.k}/3　誤答 ${d.wrong}`, `Solved ${d.k}/3  Wrong ${d.wrong}`), timeLeft(240000, ms)]
    if (d.k >= 3) return { t: 'wait', info: [...info, tx('開扉', 'The door opens')] }
    if (ms < d.lockUntil) return { t: 'wait', info: [...info, tx(`誤答のため待機 ${sec(d.lockUntil - ms)}秒`, `Wrong — wait ${sec(d.lockUntil - ms)} s`)] }
    const q = d.qs[d.k]
    if (q.kind === 'seq') return { t: 'choice', prompt: tx('次に来る●の数は', 'How many dots come next?'), body: [tx(q.seq.map((n: number) => '●'.repeat(n)).join('　｜　') + '　｜　？', q.seq.map((n: number) => '●'.repeat(n)).join('  |  ') + '  |  ?')], opts: q.opts.map((v: string) => ({ v, label: '●'.repeat(+v) })), info, cols: 4 }
    if (q.kind === 'sort') return { t: 'choice', prompt: tx('印の少ない順に並べたものは', 'Which order is from fewest dots to most?'), body: [tx(q.syms.map((s: number, i: number) => `${SYM[s]}=${'・'.repeat(q.dots[i])}`).join('　'), q.syms.map((s: number, i: number) => `${SYM[s]}=${'·'.repeat(q.dots[i])}`).join('  '))], opts: q.opts.map((v: string, i: number) => ({ v, label: q.alts[i].map((s: number) => SYM[s]).join(' ') })), info, cols: 2 }
    return { t: 'choice', prompt: tx('対応表で暗号を数字に直すと', 'Decode the cipher with the table'), body: [tx(q.table.map((n: number, i: number) => `${SYM[i]}=${n}`).join('　'), q.table.map((n: number, i: number) => `${SYM[i]}=${n}`).join('  ')), tx('暗号　' + q.code.map((i: number) => SYM[i]).join(''), 'Cipher  ' + q.code.map((i: number) => SYM[i]).join(''))], opts: q.opts.map((v: string) => ({ v, label: v })), info, cols: 4 }
  },
  idle(c, d) { return !has(c) || d.k >= 3 },
}

// L18 記憶の部屋: 6×5の図形を30秒観察 → 10か所が変化 → 最大10回選ぶ。7正解で達成。
const L18: MiniDef = {
  start(c) {
    let grid: number[] = [], after: number[] = [], changed: number[] = []
    c.rng(r => { grid = Array.from({ length: 30 }, () => r.int(0, 5)); changed = r.shuffle(Array.from({ length: 30 }, (_, i) => i)).slice(0, 10); after = grid.slice(); for (const i of changed) after[i] = (grid[i] + r.int(1, 5)) % 6 })
    return { grid, after, changed, picks: [] as number[], cpu: cpuTrials(c, 'L18', 10) }
  },
  tick(c, d, _a, _b, due) { for (const i of due) if (i.type === 'pick' && i.ms >= 30000 && d.picks.length < 10) { const n = +i.value!; if (n >= 0 && n < 30 && !d.picks.includes(n)) d.picks.push(n) } },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      const right = id === PLAYER ? d.picks.filter((p: number) => d.changed.includes(p)).length : d.cpu[id].filter((x: any) => x.ok).length
      const wrong = id === PLAYER ? d.picks.length - right : 10 - right
      out[id] = { ok: right >= 7, key: [right >= 7 ? 0 : 1, -right, wrong] }
    }
    return out
  },
  view(c, d, ms) {
    const watch = ms < 30000
    const g = watch ? d.grid : d.after
    const info = watch ? [tx(`観察 ${sec(30000 - ms)}秒`, `Memorize ${sec(30000 - ms)} s`)] : [tx(`選択 ${d.picks.length}/10`, `Picks ${d.picks.length}/10`), timeLeft(180000, ms)]
    return { t: 'choice', prompt: watch ? tx('図形の配置を覚える', 'Memorize the shapes') : tx('変わった場所を選ぶ（誤答も1回分）', 'Pick the changed cells (wrong picks count too)'), body: [], opts: g.map((s: number, i: number) => ({ v: String(i), label: SYM[s], on: d.picks.includes(i), dis: watch || d.picks.includes(i) || d.picks.length >= 10 })), info, cols: 6 }
  },
  idle(c, d, ms) { return !has(c) || ms < 27000 || d.picks.length >= 10 },
}

// L16 予測の裏側: 予測器が多数側を示す。少数側2点、同数は予測と異なる側に1点、全会一致0点。
const TOPICS: [Tx, Tx][] = [[tx('海', 'Sea'), tx('山', 'Mountain')], [tx('朝', 'Morning'), tx('夜', 'Night')], [tx('白', 'White'), tx('黒', 'Black')], [tx('赤', 'Red'), tx('青', 'Blue')], [tx('左', 'Left'), tx('右', 'Right')], [tx('過去', 'Past'), tx('未来', 'Future')]]
const L16: MiniDef = {
  start(c) {
    const rounds: { pred: number; topic: number }[] = []
    c.rng(r => { const ts = r.shuffle([0, 1, 2, 3, 4, 5]); for (let k = 0; k < 5; k++) rounds.push({ pred: r.int(0, 1), topic: ts[k] }) })
    const cpu = cpuTrials(c, 'L16', 5) // 成功したCPUは予測の逆を選ぶ（F27）
    const votes: Record<string, (number | null)[]> = {}
    for (const id of c.ids) votes[id] = id === PLAYER ? [null, null, null, null, null] : cpu[id].map((x, k) => (x.ok ? 1 - rounds[k].pred : rounds[k].pred))
    return { rounds, votes }
  },
  tick(c, d, _a, _b, due) { for (const i of due) if (i.type === 'pick' && d.votes[PLAYER]) { const k = Math.floor(i.ms / 48000); if (k < 5 && i.ms % 48000 < 40000 && d.votes[PLAYER][k] === null) d.votes[PLAYER][k] = +i.value! } },
  result(c, d) {
    const pts: Record<string, number> = {}
    for (const id of c.ids) pts[id] = 0
    d.rounds.forEach((rd: any, k: number) => {
      const v = c.ids.map(id => d.votes[id][k]).filter((x: number | null) => x !== null) as number[]
      const n1 = v.filter(x => x === 1).length, n0 = v.length - n1
      if (!n0 || !n1) return
      for (const id of c.ids) { const x = d.votes[id][k]; if (x === null) continue; if (n0 !== n1) { if ((x === 1 ? n1 : n0) < (x === 1 ? n0 : n1)) pts[id] += 2 } else if (x !== rd.pred) pts[id] += 1 }
    })
    return Object.fromEntries(c.ids.map(id => [id, { ok: true, key: [-pts[id]] }]))
  },
  view(c, d, ms) {
    const k = Math.floor(ms / 48000), inv = ms % 48000 < 40000
    if (k >= 5) return { t: 'wait', info: [] }
    const rd = d.rounds[k], tp = TOPICS[rd.topic]
    const info = [tx(`投票 ${k + 1}/5`, `Vote ${k + 1}/5`), timeLeft(k * 48000 + 40000, ms)]
    if (!inv || !d.votes[PLAYER] || d.votes[PLAYER][k] !== null) {
      if (k > 0 || !inv) { const j = inv ? k - 1 : k; const v = c.ids.map(id => d.votes[id][j]).filter((x: any) => x !== null); const n1 = v.filter((x: any) => x === 1).length; const t2 = TOPICS[d.rounds[j].topic]; info.push(tx(`前回: ${t2[0].ja} ${v.length - n1}　${t2[1].ja} ${n1}`, `Last: ${t2[0].en} ${v.length - n1}  ${t2[1].en} ${n1}`)) }
      return { t: 'wait', info }
    }
    return { t: 'choice', prompt: tx(`予測器: 多数は「${tp[rd.pred].ja}」を選ぶ`, `Predictor: the majority will pick “${tp[rd.pred].en}”`), body: [tx('少数側に入ると2点', 'The minority side scores 2')], opts: [0, 1].map(i => ({ v: String(i), label: tp[i] })), info, cols: 2 }
  },
  idle(c, d, ms) { const k = Math.floor(ms / 48000); return !has(c) || k >= 5 || ms % 48000 >= 40000 || d.votes[PLAYER][k] !== null },
}

// L15 裏切り者を探せ: 記録6件と公開証拠2件。秘密役は参加者から独立に1人抽選（本人なら別の得点条件）。
const L15_FLOOR = ['3F', '2F', 'B1'], L15_ITEM: Tx[] = [tx('鍵', 'a key'), tx('地図', 'a map'), tx('手紙', 'a letter')], L15_TIME: Tx[] = [tx('朝', 'morning'), tx('夜', 'night')]
const L15: MiniDef = {
  start(c) {
    let st: any
    c.rng(r => {
      for (;;) {
        const sus = Array.from({ length: 6 }, () => ({ f: r.int(0, 2), i: r.int(0, 2), t: r.int(0, 1) }))
        const s = r.int(0, 5), keys = r.shuffle(['f', 'i', 't']).slice(0, 2) as ('f' | 'i' | 't')[]
        const match = sus.filter(x => keys.every(k => x[k] === sus[s][k])).length
        if (match !== 1) continue
        const role = c.ids[r.int(0, c.ids.length - 1)]
        st = { sus, s, keys, role }
        break
      }
    })
    const cpu = cpuTrials(c, 'L15', 2)
    return { ...st, cpu, pick: null as number | null, ev: null as number | null }
  },
  tick(c, d, _a, _b, due) {
    for (const i of due) {
      if (i.type !== 'pick') continue
      if (i.value!.startsWith('n') && d.pick === null) d.pick = +i.value!.slice(1)
      else if (i.value!.startsWith('e') && d.pick !== null && d.ev === null) d.ev = +i.value!.slice(1)
    }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    const correct = c.ids.filter(id => id !== d.role && (id === PLAYER ? d.pick === d.s : d.cpu[id][0].ok)).length
    const evade = correct * 2 < c.ids.length - 1
    for (const id of c.ids) {
      let p = 0
      if (id === d.role) p = (evade ? 2 : 0) + (id === PLAYER ? (d.ev === 0 ? 1 : 0) : d.cpu[id][1].ok ? 1 : 0)
      else if (id === PLAYER) p = (d.pick === d.s ? 2 : 0) + (d.ev !== null && d.ev < 2 && d.pick !== null && d.sus[d.pick][d.keys[d.ev]] === d.sus[d.s][d.keys[d.ev]] ? 1 : 0)
      else p = (d.cpu[id][0].ok ? 2 : 0) + (d.cpu[id][1].ok ? 1 : 0)
      out[id] = { ok: true, key: [-p] }
    }
    return out
  },
  view(c, d, ms) {
    const desc = (x: any) => tx(`${L15_FLOOR[x.f]}・${L15_ITEM[x.i].ja}・${L15_TIME[x.t].ja}`, `${L15_FLOOR[x.f]}, ${L15_ITEM[x.i].en}, ${L15_TIME[x.t].en}`)
    const clue = (k: 'f' | 'i' | 't') => k === 'f' ? tx(`秘密役は${L15_FLOOR[d.sus[d.s].f]}にいた`, `The secret role was on ${L15_FLOOR[d.sus[d.s].f]}`) : k === 'i' ? tx(`秘密役は${L15_ITEM[d.sus[d.s].i].ja}を持っていた`, `The secret role carried ${L15_ITEM[d.sus[d.s].i].en}`) : tx(`秘密役は${L15_TIME[d.sus[d.s].t].ja}に動いた`, `The secret role moved in the ${L15_TIME[d.sus[d.s].t].en}`)
    const info = [timeLeft(300000, ms)]
    const body: Tx[] = [tx('【行動記録】', '[Activity log]'), ...d.sus.map((x: any, i: number) => tx(`記録${'ABCDEF'[i]}　${desc(x).ja}`, `Record ${'ABCDEF'[i]}  ${desc(x).en}`)), tx('【公開証拠】', '[Public evidence]'), ...d.keys.map(clue)]
    if (d.ev !== null) return { t: 'wait', info: [...info, tx('提出済み。他の参加者を待つ', 'Submitted. Waiting for the others')] }
    if (d.role === PLAYER) {
      if (d.pick === null) return { t: 'choice', prompt: tx('あなたが秘密役。指名を避けるため、まず疑いを向ける記録を選ぶ', 'You are the secret role. First choose a record to cast suspicion on'), body, opts: d.sus.map((_: any, i: number) => ({ v: 'n' + i, label: 'ABCDEF'[i] })), info, cols: 6 }
      return { t: 'choice', prompt: tx('証拠をどう説明するか（正しく説明できれば+1点）', 'How do you explain the evidence? (+1 if convincing)'), body, opts: [tx('記録の時刻が書き換えられている', 'The log times were edited'), tx('別の人の持ち物だった', 'The item belonged to someone else'), tx('何も言わない', 'Say nothing')].map((l, i) => ({ v: 'e' + i, label: l })), info, cols: 1 }
    }
    if (d.pick === null) return { t: 'choice', prompt: tx('秘密役を指名する（正解2点）', 'Name the secret role (2 points)'), body, opts: d.sus.map((_: any, i: number) => ({ v: 'n' + i, label: 'ABCDEF'[i] })), info, cols: 6 }
    return { t: 'choice', prompt: tx('指名の根拠にした証拠は（一致で1点）', 'Which evidence supports your pick? (1 point)'), body, opts: [...d.keys.map((k: any, i: number) => ({ v: 'e' + i, label: clue(k) })), { v: 'e2', label: tx('勘', 'A hunch') }], info, cols: 1 }
  },
  idle(c, d) { return !has(c) || d.ev !== null },
}

// L11 人数合わせ: 4回。表示人数ちょうどの部屋で成立。締切まで移動可。CPUは成功なら不足の部屋へ。
const L11: MiniDef = {
  start(c) {
    const rounds: { m: number; rooms: number }[] = []
    c.rng(r => { for (let k = 0; k < 4; k++) { const m = r.int(2, 4); rounds.push({ m, rooms: Math.ceil(c.ids.length / m) + 1 }) } })
    const cpu = cpuTrials(c, 'L11', 4)
    const plan: { id: string; ms: number; ok: boolean; k: number; rand: number }[] = []
    c.rng(r => { for (const id of cpusById(c)) for (let k = 0; k < 4; k++) plan.push({ id, k, ms: k * 60000 + 8000 + cpu[id][k].d * 20 + (cpu[id][k].ok ? 0 : 15000), ok: cpu[id][k].ok, rand: r.int(0, 99) }) })
    plan.sort((a, b) => a.ms - b.ms || c.num(a.id) - c.num(b.id))
    return { rounds, plan, room: {} as Record<string, number>, enter: {} as Record<string, number>, score: Object.fromEntries(c.ids.map(id => [id, 0])), time: Object.fromEntries(c.ids.map(id => [id, 0])), k: 0 }
  },
  tick(c, d, t0, t1, due) {
    const k = Math.floor(t0 / 60000)
    if (k >= 4) return
    const rd = d.rounds[k]
    const inRoom = (j: number) => Object.values(d.room).filter(x => x === j).length
    for (const i of due) if (i.type === 'pick' && i.ms % 60000 < 50000) { const j = +i.value!; if (j >= 0 && j < rd.rooms) { d.room[PLAYER] = j; d.enter[PLAYER] = i.ms % 60000 } }
    while (d.plan.length && d.plan[0].ms < t1) {
      const p = d.plan.shift()
      if (p.k !== k || p.ms % 60000 >= 50000) continue
      let j: number
      if (p.ok) { const cand = Array.from({ length: rd.rooms }, (_, x) => x).filter(x => inRoom(x) < rd.m); cand.sort((a, b) => inRoom(b) - inRoom(a) || a - b); j = cand[0] ?? 0 } else j = p.rand % rd.rooms
      d.room[p.id] = j; d.enter[p.id] = p.ms % 60000
    }
    if (t1 % 60000 === 50000) {
      for (let j = 0; j < rd.rooms; j++) { const mem = Object.keys(d.room).filter(id => d.room[id] === j); if (mem.length === rd.m) for (const id of mem) { d.score[id]++; d.time[id] += d.enter[id] } }
      c.ev('roomsClosed', { round: k })
    }
    if (t1 % 60000 === 0) { d.room = {}; d.enter = {} }
  },
  result(c, d) { return Object.fromEntries(c.ids.map(id => [id, { ok: true, key: [-d.score[id], d.time[id]] }])) },
  view(c, d, ms) {
    const k = Math.min(3, Math.floor(ms / 60000)), rd = d.rounds[k]
    const open = ms % 60000 < 50000
    const cnt = (j: number) => Object.values(d.room).filter(x => x === j).length
    const info = [tx(`第${k + 1}回　成立 ${d.score[PLAYER] ?? 0}`, `Round ${k + 1}  Matched ${d.score[PLAYER] ?? 0}`), open ? timeLeft(k * 60000 + 50000, ms) : tx('締切', 'Closed')]
    return { t: 'choice', prompt: tx(`${rd.m}人ちょうどの部屋をつくる`, `Make a room of exactly ${rd.m}`), body: [], opts: Array.from({ length: rd.rooms }, (_, j) => ({ v: String(j), label: tx(`部屋${j + 1}　${cnt(j)}人`, `Room ${j + 1}  ${cnt(j)}`), on: d.room[PLAYER] === j, dis: !open })), info, cols: 4 }
  },
  idle(c, d, ms) { return !has(c) || ms % 60000 >= 50000 },
}

// L12 分断迷路: 2人（余りは3人）。相方の扉の記号を送り、届いた記号の扉を開ける。4扉ずつ。
const L12: MiniDef = {
  sizes: n => groupSizes(n, 2, 2, 3),
  start(c) {
    const doors: { mine: number[]; mineAns: number[]; theirs: number[] }[] = []
    c.rng(r => { for (let k = 0; k < 4; k++) { const mine = r.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 4); doors.push({ mine, mineAns: [r.int(0, 3)], theirs: [r.int(0, 5)] }) } })
    const cpu = cpuTrials(c, 'L12', 8)
    const tm = c.teams.find(t => t.includes(PLAYER))
    const partner = tm?.find(x => x !== PLAYER) ?? null
    // 相方からの記号: 成功なら正しい記号、失敗なら10秒後に訂正
    return { doors, cpu, partner, k: 0, sent: false, recvAt: 0, lockUntil: 0, fin: null as number | null }
  },
  tick(c, d, _a, _b, due) {
    if (!d.partner || d.k >= 4) return
    const dr = d.doors[d.k]
    for (const i of due) {
      if (i.type !== 'pick' || i.ms < d.lockUntil || d.k >= 4) continue
      if (i.value!.startsWith('s') && !d.sent) {
        if (+i.value!.slice(1) === dr.theirs[0]) { const t = d.cpu[d.partner][d.k]; d.sent = true; d.recvAt = i.ms + t.d * 5 + (t.ok ? 0 : 10000) } else d.lockUntil = i.ms + 3000
      } else if (i.value!.startsWith('d') && d.sent && i.ms >= d.recvAt) {
        if (+i.value!.slice(1) === dr.mineAns[0]) { d.k++; d.sent = false; if (d.k >= 4) d.fin = i.ms } else d.lockUntil = i.ms + 5000
      }
    }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const tm of c.teams) {
      if (tm.includes(PLAYER)) {
        const others = tm.filter(x => x !== PLAYER && x !== d.partner)
        const extra = others.every(id => d.cpu[id].slice(0, 4).filter((x: any) => x.ok).length >= 3)
        const ok = d.k >= 4 && extra
        for (const id of tm) out[id] = { ok, key: [ok ? 0 : 1, -(d.k / 4), d.fin ?? 300000] }
      } else {
        let t = 0, opened = 0
        for (let j = 0; j < 8; j++) { const tr = tm.map(id => d.cpu[id][j]); t += 25000 + Math.max(...tr.map((x: any) => x.d)) * 10 + (tr.every((x: any) => x.ok) ? 0 : 15000); if (t <= 300000) opened++ }
        const ok = opened >= 8
        for (const id of tm) out[id] = { ok, key: [ok ? 0 : 1, -(opened / 8), ok ? t : 300000] }
      }
    }
    return out
  },
  view(c, d, ms) {
    const info = [tx(`開いた扉 ${d.k}/4`, `Doors opened ${d.k}/4`), timeLeft(300000, ms)]
    if (!d.partner) return { t: 'wait', info }
    if (d.k >= 4) return { t: 'wait', info: [...info, tx('脱出した', 'You escaped')] }
    if (ms < d.lockUntil) return { t: 'wait', info: [...info, tx(`扉が閉じた。${sec(d.lockUntil - ms)}秒待機`, `Locked for ${sec(d.lockUntil - ms)} s`)] }
    const dr = d.doors[d.k]
    if (!d.sent) return { t: 'choice', prompt: tx(`相方の扉の記号は ${SYM[dr.theirs[0]]}。同じ記号を送る`, `Your partner’s door shows ${SYM[dr.theirs[0]]}. Send the same symbol`), body: [], opts: SYM.map((s, i) => ({ v: 's' + i, label: s })), info, cols: 6 }
    if (ms < d.recvAt) return { t: 'wait', info: [...info, tx('相方からの記号を待つ', 'Waiting for your partner’s symbol')] }
    const want = dr.mine[dr.mineAns[0]]
    return { t: 'choice', prompt: tx(`相方から ${SYM[want]}。その記号の扉を開ける`, `Partner sent ${SYM[want]}. Open that door`), body: [], opts: dr.mine.map((s: number, i: number) => ({ v: 'd' + i, label: tx(`扉 ${SYM[s]}`, `Door ${SYM[s]}`) })), info, cols: 4 }
  },
  idle(c, d, ms) { return !has(c) || !d.partner || d.k >= 4 || (d.sent && ms < d.recvAt) },
}

// L20 残響の空中橋: 8区間。足音の記号列（常時表示）の現在位置の記号の床を選ぶ。誤ると5秒停止。
const L20: MiniDef = {
  start(c) {
    const secs: { sym: number; tiles: number[] }[] = []
    c.rng(r => { for (let k = 0; k < 8; k++) { const tiles = r.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3); secs.push({ sym: tiles[r.int(0, 2)], tiles }) } })
    return { secs, k: 0, lockUntil: 0, fin: null as number | null, cpu: cpuTrials(c, 'L20', 8) }
  },
  tick(c, d, _a, _b, due) {
    for (const i of due) {
      if (i.type !== 'pick' || d.k >= 8 || i.ms < d.lockUntil) continue
      const s = d.secs[d.k]
      if (+i.value! === s.sym) { d.k++; if (d.k >= 8) d.fin = i.ms } else if (s.tiles.includes(+i.value!)) d.lockUntil = i.ms + 5000
    }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: d.k >= 8, key: [d.k >= 8 ? 0 : 1, d.fin ?? -d.k] }
      else { const tr = d.cpu[id] as { ok: boolean; d: number }[]; const t = sum(tr.map(x => 8000 + x.d * 10 + (x.ok ? 0 : 5000))); out[id] = { ok: t <= 240000, key: [t <= 240000 ? 0 : 1, t] } }
    }
    return out
  },
  view(c, d, ms) {
    const info = [tx(`区間 ${Math.min(8, d.k + 1)}/8`, `Section ${Math.min(8, d.k + 1)}/8`), timeLeft(240000, ms)]
    if (d.k >= 8) return { t: 'wait', info: [...info, tx('対岸へ到達', 'You crossed')] }
    if (ms < d.lockUntil) return { t: 'wait', info: [...info, tx(`踏み外した。${sec(d.lockUntil - ms)}秒停止`, `Misstep — stopped ${sec(d.lockUntil - ms)} s`)] }
    const seq = d.secs.map((s: any, i: number) => (i === d.k ? `[${SYM[s.sym]}]` : SYM[s.sym])).join(' ')
    return { t: 'choice', prompt: tx('足音の順: ' + seq, 'Footsteps: ' + seq), body: [tx('［ ］が今の区間', '[ ] marks the current section')], opts: d.secs[d.k].tiles.map((s: number) => ({ v: String(s), label: SYM[s] })), info, cols: 3 }
  },
  idle(c, d) { return !has(c) || d.k >= 8 },
}

// ───────────── 盤面（移動）系 ─────────────
const CELL = 1000
function cellAt(map: string[], x: number, z: number) { const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); return map[cz]?.[cx] ?? '#' }
/** 格子の壁で止まる移動（軸ごと）。速度 mm/ms。 */
function moveGrid(a: { x: number; z: number }, dir: number, h: number, map: string[], speed: number, wall = '#') {
  if (dir < 0 || h <= 0) return
  const nx = a.x + Math.trunc(speed * UX[dir] * h / 1000), nz = a.z + Math.trunc(speed * UZ[dir] * h / 1000)
  const r = 300
  const free = (x: number, z: number) => ![[x - r, z - r], [x + r, z - r], [x - r, z + r], [x + r, z + r]].some(([px, pz]) => wall.includes(cellAt(map, px, pz)))
  if (free(nx, a.z)) a.x = nx
  if (free(a.x, nz)) a.z = nz
}
function findCell(map: string[], ch: string) { for (let z = 0; z < map.length; z++) { const x = map[z].indexOf(ch); if (x >= 0) return { x: x * CELL + CELL / 2, z: z * CELL + CELL / 2 } } return { x: CELL / 2, z: CELL / 2 } }
function bfs(map: string[], from: { x: number; z: number }, goal: string, wall = '#'): number {
  const W = map[0].length, H = map.length, sx = Math.floor(from.x / CELL), sz = Math.floor(from.z / CELL)
  const seen = new Set([sz * W + sx]); let q = [[sx, sz]], d = 0
  while (q.length) {
    const nq: number[][] = []
    for (const [x, z] of q) {
      if (map[z][x] === goal) return d
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + a, nz = z + b; if (nx < 0 || nz < 0 || nx >= W || nz >= H || wall.includes(map[nz][nx]) || seen.has(nz * W + nx)) continue; seen.add(nz * W + nx); nq.push([nx, nz]) }
    }
    q = nq; d++
  }
  return 999
}
const arenaView = (map: string[], ents: any[], info: Tx[]): View => ({ t: 'arena', w: map[0].length, h: map.length, cells: map.join(''), ents, info, cell: CELL })
const lastDir = (d: any, due: MInp[], t0: number, t1: number, f: (from: number, to: number, dir: number) => void) => {
  let cur = t0
  for (const i of due) if (i.type === 'move') { f(cur, i.ms, d.dir); d.dir = i.dir; cur = i.ms }
  f(cur, t1, d.dir)
}

// L03 精密迷路: 検証済みの固定配置から抽選（F28）。o=穴、F=旗、S=開始、G=出口
const MAZES03 = [
  ['###########', '#S..#.....#', '#.#.#.###.#', '#.#...#o#.#', '#.###.#.#.#', '#...#F#...#', '###.#.#.###', '#o..#.#..o#', '#.###.###.#', '#.....F..G#', '###########'],
  ['###########', '#S.....#..#', '####.#.#.##', '#..o.#...F#', '#.####.####', '#.#....o..#', '#.#.####.##', '#F#....#..#', '#.####.##.#', '#......o.G#', '###########'],
  ['###########', '#S#...#...#', '#.#.#.#.#.#', '#...#...#.#', '####.####F#', '#o.....#..#', '#.#####.#.#', '#..F#...#o#', '##.##.###.#', '#o....#..G#', '###########'],
]
const L03: MiniDef = {
  start(c) {
    const mi = c.rng(r => r.int(0, MAZES03.length - 1)), map = MAZES03[mi]
    const s = findCell(map, 'S')
    const cpu = cpuTrials(c, 'L03', 3)
    return { mi, me: { ...s }, flag: { ...s }, dir: NONE, lockUntil: 0, fin: null as number | null, falls: 0, cpu }
  },
  tick(c, d, t0, t1, due) {
    if (!has(c) || d.fin !== null) return
    const map = MAZES03[d.mi]
    lastDir(d, due, t0, t1, (a, b, dir) => {
      const from = Math.max(a, d.lockUntil); if (b <= from) return
      moveGrid(d.me, dir, b - from, map, 1.5)
      const ch = cellAt(map, d.me.x, d.me.z)
      if (ch === 'F') d.flag = { x: Math.floor(d.me.x / CELL) * CELL + 500, z: Math.floor(d.me.z / CELL) * CELL + 500 }
      if (ch === 'o') { d.me = { ...d.flag }; d.lockUntil = b + 2000; d.falls++; c.ev('fallHole') }
      if (ch === 'G' && d.fin === null) d.fin = b
    })
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: d.fin !== null, key: [d.fin !== null ? 0 : 1, d.fin ?? bfs(MAZES03[d.mi], d.me, 'G') * 1000] }
      else { const t = sum(d.cpu[id].map((x: any) => 25000 + x.d * 10 + (x.ok ? 0 : 12000))); out[id] = { ok: t <= 180000, key: [t <= 180000 ? 0 : 1, t <= 180000 ? t : 5000] } }
    }
    return out
  },
  view(c, d, ms) { const map = MAZES03[d.mi]; return arenaView(map, [{ ...d.me, k: 'me' }], [tx(`落下 ${d.falls}`, `Falls ${d.falls}`), d.fin !== null ? tx('到達', 'Arrived') : timeLeft(180000, ms)]) },
  idle(c, d) { return !has(c) || d.fin !== null },
}

// L05 電流迷路: 折れ線の通路（半幅450mm）から外れると接触。3回で終了（F29）
const PATHS05 = [[[1000, 1000], [6000, 1000], [6000, 5000], [2000, 5000], [2000, 9000], [11000, 9000], [11000, 3000], [15000, 3000], [15000, 10000]], [[1000, 10000], [5000, 10000], [5000, 2000], [9000, 2000], [9000, 8000], [13000, 8000], [13000, 1500], [15500, 1500]]]
function distSeg(p: number[], a: number[], b: number[]) { const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return hyp(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz) }
const L05: MiniDef = {
  start(c) { const pi = c.rng(r => r.int(0, 1)); const p0 = PATHS05[pi][0]; return { pi, me: { x: p0[0], z: p0[1] }, dir: NONE, touch: 0, inContact: false, fin: null as number | null, failAt: null as number | null, cpu: cpuTrials(c, 'L05', 3) } },
  tick(c, d, t0, t1, due) {
    if (!has(c) || d.fin !== null || d.failAt !== null) return
    const P = PATHS05[d.pi]
    lastDir(d, due, t0, t1, (a, b, dir) => {
      if (dir < 0 || b <= a || d.fin !== null || d.failAt !== null) return
      d.me.x = Math.max(0, Math.min(16500, d.me.x + Math.trunc(1.2 * UX[dir] * (b - a) / 1000)))
      d.me.z = Math.max(0, Math.min(11000, d.me.z + Math.trunc(1.2 * UZ[dir] * (b - a) / 1000)))
      const dist = Math.min(...P.slice(1).map((q, i) => distSeg([d.me.x, d.me.z], P[i], q)))
      const out = dist > 450
      if (out && !d.inContact) { d.touch++; c.ev('touch'); if (d.touch >= 3) d.failAt = b }
      d.inContact = out
      const e = P[P.length - 1]
      if (hyp(d.me.x - e[0], d.me.z - e[1]) < 500) d.fin = b
    })
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    const P = PATHS05[d.pi]
    for (const id of c.ids) {
      if (id === PLAYER) { const ok = d.fin !== null; out[id] = { ok, key: [ok ? 0 : 1, ok ? d.fin : -Math.round(P.findIndex(q => hyp(q[0] - d.me.x, q[1] - d.me.z) < 1500))] } }
      else { const f = d.cpu[id].filter((x: any) => !x.ok).length; const t = sum(d.cpu[id].map((x: any) => 30000 + x.d * 10)); const ok = f < 3 && t <= 120000; out[id] = { ok, key: [ok ? 0 : 1, ok ? t : 0] } }
    }
    return out
  },
  view(c, d, ms) {
    const P = PATHS05[d.pi]
    const map: string[] = []
    for (let z = 0; z < 11; z++) { let row = ''; for (let x = 0; x < 17; x++) row += Math.min(...P.slice(1).map((q, i) => distSeg([x * 1000 + 500, z * 1000 + 500], P[i], q))) < 600 ? '.' : ' '; map.push(row) }
    return { ...arenaView(map, [{ ...d.me, k: 'ring', r: 450 }, { x: P[P.length - 1][0], z: P[P.length - 1][1], k: 'goal' }], [tx(`接触 ${d.touch}/3`, `Contacts ${d.touch}/3`), d.fin !== null ? tx('完了', 'Done') : d.failAt !== null ? tx('終了', 'Out') : timeLeft(120000, ms)]), path: P } as any
  },
  idle(c, d) { return !has(c) || d.fin !== null || d.failAt !== null },
}

/** 迷路生成（深さ優先の完全迷路＝常に出口への経路がある） */
function genMaze(r: Rng, n: number, keep?: { x: number; z: number }): string[] {
  const W = n * 2 + 1
  const g = Array.from({ length: W }, () => Array(W).fill('#'))
  const seen = new Set<number>(); const st = [[0, 0]]; seen.add(0); g[1][1] = '.'
  while (st.length) {
    const [x, z] = st[st.length - 1]
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [x + a, z + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && !seen.has(b * n + a))
    if (!nb.length) { st.pop(); continue }
    const [nx, nz] = nb[r.int(0, nb.length - 1)]
    g[z * 2 + 1 + (nz - z)][x * 2 + 1 + (nx - x)] = '.'; g[nz * 2 + 1][nx * 2 + 1] = '.'
    seen.add(nz * n + nx); st.push([nx, nz])
  }
  g[W - 2][W - 2] = 'G'
  if (keep) { const kx = Math.floor(keep.x / CELL), kz = Math.floor(keep.z / CELL); if (g[kz]?.[kx] === '#') g[kz][kx] = '.' }
  return g.map(row => row.join(''))
}
// L21 巨大迷宮: 7×7の部屋の迷路。60秒ごとに壁が変わる（5秒前に予告）。CPUは30秒ごとに前進判定（F30）
const L21: MiniDef = {
  start(c) {
    const map = c.rng(r => genMaze(r, 7))
    const cpu = cpuTrials(c, 'L21', 10)
    const s = { x: 1500, z: 1500 }
    return { map, me: s, dir: NONE, fin: null as number | null, d0: bfs(map, s, 'G'), cpu }
  },
  tick(c, d, t0, t1, due) {
    if (t1 % 60000 === 0 && t1 < 300000) { d.map = c.rng(r => genMaze(r, 7, d.me)); c.ev('wallsShift') }
    if (!has(c) || d.fin !== null) return
    lastDir(d, due, t0, t1, (a, b, dir) => { moveGrid(d.me, dir, b - a, d.map, 2); if (cellAt(d.map, d.me.x, d.me.z) === 'G' && d.fin === null) d.fin = b })
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: true, key: [d.fin !== null ? 0 : 1, d.fin ?? Math.round(bfs(d.map, d.me, 'G') / Math.max(1, d.d0) * 1000)] }
      else { let u = 0, fin: number | null = null; d.cpu[id].forEach((x: any, k: number) => { if (x.ok && fin === null) { u++; if (u >= 7) fin = (k + 1) * 30000 + x.d * 10 } }); out[id] = { ok: true, key: [fin !== null ? 0 : 1, fin ?? Math.round((7 - u) / 7 * 1000)] } }
    }
    return out
  },
  view(c, d, ms) {
    const warn = ms % 60000 >= 55000 && ms < 295000
    return arenaView(d.map, [{ ...d.me, k: 'me' }], [d.fin !== null ? tx('脱出', 'Escaped') : timeLeft(300000, ms), ...(warn ? [tx('まもなく壁が動く', 'Walls will shift soon')] : [])])
  },
  idle(c, d) { return !has(c) || d.fin !== null },
}

const OPEN16 = ['################', ...Array.from({ length: 14 }, (_, z) => '#' + Array.from({ length: 14 }, (_, x) => ((x === 4 || x === 9) && (z === 4 || z === 9) ? '#' : '.')).join('') + '#'), '################']
// L22 鬼ごっこ: 追跡範囲5m（表示）。追跡機は範囲内なら本人へ1.6m/sで接近、外なら巡回。捕まると終了（F31）
const L22: MiniDef = {
  start(c) {
    const marks: { x: number; z: number }[] = []
    c.rng(r => { const cand = [[2, 2], [13, 2], [2, 13], [13, 13], [7, 2], [7, 13], [2, 7], [13, 7]]; for (const [x, z] of r.shuffle(cand).slice(0, 3)) marks.push({ x: x * 1000 + 500, z: z * 1000 + 500 }) })
    const ch = [{ x: 7500, z: 7500, k: 0 }, { x: 3500, z: 11500, k: 1 }, { x: 11500, z: 3500, k: 2 }]
    return { marks, got: [false, false, false], me: { x: 7500, z: 1500 }, ch, dir: NONE, caught: null as number | null, fin: null as number | null, cpu: cpuTrials(c, 'L22', 3) }
  },
  tick(c, d, t0, t1, due) {
    if (!has(c) || d.caught !== null || d.fin !== null) return
    lastDir(d, due, t0, t1, (a, b, dir) => moveGrid(d.me, dir, b - a, OPEN16, 2))
    d.marks.forEach((m: any, i: number) => { if (!d.got[i] && hyp(m.x - d.me.x, m.z - d.me.z) < 700) { d.got[i] = true; c.ev('mark') } })
    if (d.got.every(Boolean)) { d.fin = t1; return }
    for (const h of d.ch) {
      const dx = d.me.x - h.x, dz = d.me.z - h.z, dist = hyp(dx, dz)
      if (dist < 5000 && dist > 0) { h.x += Math.trunc(1.6 * (t1 - t0) * dx / dist); h.z += Math.trunc(1.6 * (t1 - t0) * dz / dist) }
      else { const p = patrolPos(h.k % 2, t1 + h.k * 13000); h.x += Math.trunc((p.x - h.x) / 50); h.z += Math.trunc((p.z - h.z) / 50) }
      if (hyp(d.me.x - h.x, d.me.z - h.z) < 700) { d.caught = t1; c.ev('caught') }
    }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) { const n = d.got.filter(Boolean).length; out[id] = { ok: d.fin !== null, key: [d.fin !== null ? 0 : 1, -n, -(d.caught ?? 240000)] } }
      else { const tr = d.cpu[id]; const k = tr.findIndex((x: any) => !x.ok); const n = k < 0 ? 3 : k; const t = (k < 0 ? 3 : k + 1) * 50000 + tr[Math.max(0, k)].d * 20; out[id] = { ok: k < 0, key: [k < 0 ? 0 : 1, -n, -Math.min(240000, t)] } }
    }
    return out
  },
  view(c, d, ms) { return arenaView(OPEN16, [...d.marks.map((m: any, i: number) => ({ ...m, k: d.got[i] ? 'markDone' : 'mark' })), ...d.ch.map((h: any) => ({ x: h.x, z: h.z, k: 'chaser', r: 5000 })), { ...d.me, k: 'me' }], [tx(`印 ${d.got.filter(Boolean).length}/3`, `Marks ${d.got.filter(Boolean).length}/3`), d.caught !== null ? tx('捕まった', 'Caught') : d.fin !== null ? tx('完了', 'Done') : timeLeft(240000, ms)]) },
  idle(c, d) { return !has(c) || d.caught !== null || d.fin !== null },
}
// L23 かくれんぼ: 巡回2体、視野6m・半角35度、遮蔽物で視線が切れる。連続2秒で発見（F32）
const HIDE16 = ['################', '#..............#', '#.##..##..##...#', '#.##..##..##.#.#', '#.............#', '#...##....##...#', '#...##....##...#', '#..............#', '#.##...##...##.#', '#.##...##...##.#', '#..............#', '#...##....##...#', '#...##....##...#', '#..............#', '#..............#', '################']
function patrolPos(k: number, ms: number) { const loop = k === 0 ? [[1500, 1500], [14500, 1500], [14500, 7500], [1500, 7500]] : [[14500, 14500], [1500, 14500], [1500, 8500], [14500, 8500]]; const per = 40000, t = (ms % per) / per * 4, i = Math.floor(t), f = t - i; const a = loop[i], b = loop[(i + 1) % 4]; return { x: Math.round(a[0] + (b[0] - a[0]) * f), z: Math.round(a[1] + (b[1] - a[1]) * f), fx: Math.sign(b[0] - a[0]), fz: Math.sign(b[1] - a[1]) } }
const COS35 = 0.8191520442889918
function seen(p: { x: number; z: number; fx: number; fz: number }, me: { x: number; z: number }) {
  const dx = me.x - p.x, dz = me.z - p.z, dist = hyp(dx, dz)
  if (dist > 6000) return false
  const dot = dx * p.fx + dz * p.fz // 巡回は軸方向に動くので向きは単位ベクトル
  if (dot <= 0 || dot < COS35 * dist) return false
  for (let s = 1; s < 12; s++) if (cellAt(HIDE16, p.x + dx * s / 12, p.z + dz * s / 12) === '#') return false
  return true
}
const L23: MiniDef = {
  start(c) { return { me: { x: 7500, z: 7500 }, dir: NONE, vis: 0, found: null as number | null, cpu: cpuTrials(c, 'L23', 4) } },
  tick(c, d, t0, t1, due) {
    if (!has(c) || d.found !== null) return
    lastDir(d, due, t0, t1, (a, b, dir) => moveGrid(d.me, dir, b - a, HIDE16, 2))
    const v = [0, 1].some(k => seen(patrolPos(k, t1), d.me))
    d.vis = v ? d.vis + (t1 - t0) : 0
    if (d.vis >= 2000) { d.found = t1; c.ev('found') }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: d.found === null, key: [d.found === null ? 0 : 1, -(d.found ?? 240000)] }
      else { const k = d.cpu[id].findIndex((x: any) => !x.ok); const t = k < 0 ? 240000 : k * 60000 + 30000 + d.cpu[id][k].d * 20; out[id] = { ok: k < 0, key: [k < 0 ? 0 : 1, -t] } }
    }
    return out
  },
  view(c, d, ms) { return arenaView(HIDE16, [...[0, 1].map(k => { const p = patrolPos(k, ms); return { x: p.x, z: p.z, k: 'patrol', r: 6000, a: Math.atan2(p.fz, p.fx) } }), { ...d.me, k: 'me' }], [d.found !== null ? tx('発見された', 'Found') : tx(`隠れている　視野内 ${(d.vis / 1000).toFixed(1)}秒`, `Hidden  In view ${(d.vis / 1000).toFixed(1)} s`), timeLeft(240000, ms)]) },
  idle(c, d) { return !has(c) || d.found !== null },
}
// L25 消える床: 7×7、7秒ごとに2枚が3秒前の予告後に落ちる（9枚は残す）。CPUは3回に1回生存判定（F33）
const L25: MiniDef = {
  start(c) {
    const waves: { t: number; cells: number[] }[] = []
    c.rng(r => { const alive = Array.from({ length: 49 }, (_, i) => i); for (let t = 7000; t < 180000; t += 7000) { const n = Math.min(2, alive.length - 9); const cs: number[] = []; for (let k = 0; k < n; k++) cs.push(alive.splice(r.int(0, alive.length - 1), 1)[0]); waves.push({ t, cells: cs }) } })
    return { waves, fallen: [] as number[], me: { x: 7000, z: 7000 }, dir: NONE, out: null as number | null, passed: [24] as number[], cpu: cpuTrials(c, 'L25', 9) }
  },
  tick(c, d, t0, t1, due) {
    for (const w of d.waves) if (w.t >= t0 && w.t < t1) d.fallen.push(...w.cells)
    if (!has(c) || d.out !== null) return
    lastDir(d, due, t0, t1, (a, b, dir) => {
      if (dir < 0 || b <= a) return
      d.me.x = Math.max(200, Math.min(13800, d.me.x + Math.trunc(2 * UX[dir] * (b - a) / 1000))); d.me.z = Math.max(200, Math.min(13800, d.me.z + Math.trunc(2 * UZ[dir] * (b - a) / 1000)))
    })
    const cell = Math.floor(d.me.z / 2000) * 7 + Math.floor(d.me.x / 2000)
    if (!d.passed.includes(cell)) d.passed.push(cell)
    if (d.fallen.includes(cell)) { d.out = t1; c.ev('fellFloor') }
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: true, key: [-(d.out ?? 180000), -d.passed.length] }
      else { const k = d.cpu[id].findIndex((x: any) => !x.ok); const t = k < 0 ? 180000 : (k + 1) * 21000 - 3000 + d.cpu[id][k].d; out[id] = { ok: true, key: [-t, -Math.floor(t / 15000)] } }
    }
    return out
  },
  view(c, d, ms) {
    const warn = d.waves.filter((w: any) => w.t > ms && w.t - ms <= 3000).flatMap((w: any) => w.cells)
    const map: string[] = []
    for (let z = 0; z < 7; z++) { let row = ''; for (let x = 0; x < 7; x++) { const i = z * 7 + x; row += d.fallen.includes(i) ? ' ' : warn.includes(i) ? 'x' : '.' } map.push(row) }
    return { ...arenaView(map, [{ ...d.me, k: 'me' }], [d.out !== null ? tx('落下', 'Fell') : tx(`生存 ${sec(ms)}秒`, `Survived ${sec(ms)} s`), timeLeft(180000, ms)]), cell: 2000 }
  },
  idle(c, d) { return !has(c) || d.out !== null },
}
// L28 イス取りゲーム: 4回。席数はN−ceil(N/4)。合図で空席へ。確保10点＋座面の記号一致0〜5点（F34）
const L28: MiniDef = {
  start(c) {
    const n = c.ids.length, seats = n - Math.ceil(n / 4)
    const rounds: { stop: number; syms: number[][] }[] = []
    const cards: Record<string, number[]> = {}
    c.rng(r => {
      for (let k = 0; k < 4; k++) rounds.push({ stop: k * 60000 + 15000 + r.int(0, 20000), syms: Array.from({ length: seats }, () => Array.from({ length: 5 }, () => r.int(0, 3))) })
      for (const id of [...c.ids].sort(byId)) cards[id] = Array.from({ length: 5 }, () => r.int(0, 3))
    })
    const cpu = cpuTrials(c, 'L28', 4)
    const pos = (i: number) => { const u = Math.floor(i * 40000 / seats), side = Math.floor(u / 10000), o = u % 10000; return side === 0 ? { x: 3000 + o, z: 3000 } : side === 1 ? { x: 13000, z: 3000 + o } : side === 2 ? { x: 13000 - o, z: 13000 } : { x: 3000, z: 13000 - o } } // 正方形の周上（三角関数を使わない）
    return { seats, rounds, cards, cpu, pos: Array.from({ length: seats }, (_, i) => pos(i)), taken: {} as Record<number, string>, me: { x: 8000, z: 8000 }, dir: NONE, score: Object.fromEntries(c.ids.map(id => [id, 0])), mv: Object.fromEntries(c.ids.map(id => [id, 0])) }
  },
  tick(c, d, t0, t1, due) {
    const k = Math.floor(t0 / 60000); if (k >= 4) return
    const rd = d.rounds[k]
    if (t0 % 60000 === 0) { d.taken = {}; d.me = { x: 8000, z: 8000 } }
    const pts = (id: string, s: number) => 10 + d.cards[id].filter((x: number, j: number) => rd.syms[s][j] === x).length
    // CPU: 合図の後、成功なら 1.5秒＋遅延、失敗なら 4秒＋遅延×2 で到着し、空席の最小番号へ
    for (const id of cpusById(c)) {
      const t = d.cpu[id][k], at = rd.stop + (t.ok ? 1500 + t.d : 4000 + 2 * t.d)
      if (at >= t0 && at < t1) { const s = Array.from({ length: d.seats }, (_, i) => i).find(i => !(i in d.taken)); if (s !== undefined) { d.taken[s] = id; d.score[id] += pts(id, s); d.mv[id] += at - rd.stop } }
    }
    if (has(c) && !Object.values(d.taken).includes(PLAYER)) {
      lastDir(d, due, t0, t1, (a, b, dir) => { if (dir < 0 || b <= a) return; d.me.x = Math.max(500, Math.min(15500, d.me.x + Math.trunc(2 * UX[dir] * (b - a) / 1000))); d.me.z = Math.max(500, Math.min(15500, d.me.z + Math.trunc(2 * UZ[dir] * (b - a) / 1000))) })
      if (t1 > rd.stop) d.pos.forEach((p: any, s: number) => { if (!(s in d.taken) && !Object.values(d.taken).includes(PLAYER) && hyp(p.x - d.me.x, p.z - d.me.z) < 600) { d.taken[s] = PLAYER; d.score[PLAYER] += pts(PLAYER, s); d.mv[PLAYER] += t1 - rd.stop; c.ev('seated') } })
    }
  },
  result(c, d) { return Object.fromEntries(c.ids.map(id => [id, { ok: true, key: [-d.score[id], d.mv[id]] }])) },
  view(c, d, ms) {
    const k = Math.min(3, Math.floor(ms / 60000)), rd = d.rounds[k], go = ms >= rd.stop
    const map = Array.from({ length: 16 }, () => '.'.repeat(16))
    const ents = [...d.pos.map((p: any, s: number) => ({ ...p, k: s in d.taken ? (d.taken[s] === PLAYER ? 'seatMe' : 'seatTaken') : 'seat', label: rd.syms[s].map((x: number) => SYM[x]).join('') })), { ...d.me, k: 'me' }]
    return arenaView(map, ents, [tx(`第${k + 1}回　得点 ${d.score[PLAYER] ?? 0}　手札 ${(d.cards[PLAYER] ?? []).map((x: number) => SYM[x]).join('')}`, `Round ${k + 1}  Score ${d.score[PLAYER] ?? 0}  Card ${(d.cards[PLAYER] ?? []).map((x: number) => SYM[x]).join('')}`), go ? tx('合図！ 空いた椅子へ', 'Signal! Find a free chair') : tx('音楽が鳴っている', 'The music is playing')])
  },
}
// L29 障害物競走: 5区間×40m。走る・跳ぶ（穴の手前1.5m以内で Space）・登る（Space 1回で0.5m）（F35）
const SECT29 = ['run', 'jump', 'climb', 'run', 'jump']
const GAPS = [12, 24, 34]
const L29: MiniDef = {
  start(c) { return { pos: 0, dir: NONE, lockUntil: 0, flag: 0, fin: null as number | null, jumpAt: null as number | null, cpu: cpuTrials(c, 'L29', 5) } },
  tick(c, d, t0, t1, due) {
    if (!has(c) || d.fin !== null) return
    const sct = () => Math.min(4, Math.floor(d.pos / 40000))
    for (const i of due) {
      if (i.type === 'move') d.dir = i.dir
      if (i.type === 'press' && i.ms >= d.lockUntil) { if (SECT29[sct()] === 'climb') d.pos = Math.min(sct() * 40000 + 40000, d.pos + 500); else d.jumpAt = d.pos }
    }
    if (SECT29[sct()] !== 'climb' && t1 > d.lockUntil && d.dir >= 0 && UZ[d.dir] > 0) {
      const s = sct(), before = d.pos
      d.pos += Math.trunc(2 * UZ[d.dir] * (t1 - Math.max(t0, d.lockUntil)) / 1000)
      if (SECT29[s] === 'jump') for (const gp of GAPS) { const gx = s * 40000 + gp * 1000; if (before < gx && d.pos >= gx) { if (d.jumpAt !== null && gx - d.jumpAt <= 1500) { d.jumpAt = null } else { d.pos = d.flag; d.lockUntil = t1 + 3000; c.ev('fellGap'); break } } }
    }
    const ns = Math.min(4, Math.floor(d.pos / 40000)); if (ns * 40000 > d.flag) d.flag = ns * 40000
    if (d.pos >= 200000 && d.fin === null) d.fin = t1
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    for (const id of c.ids) {
      if (id === PLAYER) out[id] = { ok: true, key: [d.fin !== null ? 0 : 1, d.fin ?? -d.pos] }
      else { const t = sum(d.cpu[id].map((x: any) => 22000 + x.d * 10 + (x.ok ? 0 : 8000))); out[id] = { ok: true, key: t <= 240000 ? [0, t] : [1, -Math.round(200000 * 240000 / t)] } }
    }
    return out
  },
  view(c, d, ms) {
    const s = Math.min(4, Math.floor(d.pos / 40000)), lab: Record<string, Tx> = { run: tx('走る', 'Run'), jump: tx('跳ぶ', 'Jump'), climb: tx('登る（Space 連打）', 'Climb (tap Space)') }
    const map = ['#....#', '#....#', '#....#', '#....#', '#....#', '#....#', '#....#', '#....#']
    const ents = [{ x: 3000, z: 4000, k: 'me' }, ...(SECT29[s] === 'jump' ? GAPS.map(gp => ({ x: 3000, z: 4000 + (s * 40000 + gp * 1000 - d.pos) / 5, k: 'gap' })) : [])]
    return arenaView(map, ents, [tx(`区間 ${s + 1}/5 ${lab[SECT29[s]].ja}　${(d.pos / 1000).toFixed(0)}/200m`, `Section ${s + 1}/5 ${lab[SECT29[s]].en}  ${(d.pos / 1000).toFixed(0)}/200 m`), d.fin !== null ? tx('完走', 'Finished') : timeLeft(240000, ms)])
  },
  idle(c, d) { return !has(c) || d.fin !== null },
}
// L10 巨大ボール運び: 班ごとに球1つ。押す方向の平均で動く。3つの門。CPUは3秒ごとに成功なら門へ（F36）
const L10: MiniDef = {
  sizes: n => groupSizes(n, 4, 3, 4),
  start(c) {
    const balls = c.teams.map(() => ({ x: 10000, z: 2000, gate: 0, fin: null as number | null, last: 0 }))
    const cpu = cpuTrials(c, 'L10', 80)
    const dirs: Record<string, number> = Object.fromEntries(c.ids.map(id => [id, NONE]))
    return { balls, cpu, dirs, gates: [12000, 24000, 36000].map((z, i) => ({ z, x: [7000, 13000, 10000][i] })) }
  },
  tick(c, d, t0, t1, due) {
    for (const i of due) if (i.type === 'move') d.dirs[PLAYER] = i.dir
    if (t0 % 3000 === 0) {
      const k = Math.floor(t0 / 3000)
      c.teams.forEach((tm, ti) => {
        const b = d.balls[ti]; const g = d.gates[Math.min(2, b.gate)]
        for (const id of tm) if (id !== PLAYER) {
          const tr = d.cpu[id][k] ?? { ok: false, d: 0 }
          let best = 0, bv = -Infinity; for (let q = 0; q < 16; q++) { const v = (g.x - b.x) * UX[q] + (g.z + 1000 - b.z) * UZ[q]; if (v > bv) { bv = v; best = q } }
          d.dirs[id] = tr.ok ? best : (tr.d % 16)
        }
      })
    }
    c.teams.forEach((tm, ti) => {
      const b = d.balls[ti]; if (b.fin !== null) return
      let vx = 0, vz = 0; for (const id of tm) { const q = d.dirs[id]; if (q >= 0) { vx += UX[q]; vz += UZ[q] } }
      const h = t1 - t0
      b.x += Math.trunc(vx / tm.length * 1.2 * h / 1000); b.z += Math.trunc(vz / tm.length * 1.2 * h / 1000)
      const g = d.gates[b.gate]
      if (b.x < 0 || b.x > 20000 || b.z < 0 || b.z > 40000) { b.x = g.x; b.z = g.z - 3000; c.ev('ballReset', { team: ti }) }
      if (b.z >= g.z && b.last < g.z) { if (Math.abs(b.x - g.x) <= 1500) { b.gate++; if (b.gate >= 3) b.fin = t1 } else { b.x = g.x; b.z = g.z - 3000 } }
      b.last = b.z
    })
  },
  result(c, d) {
    const out: Record<string, Res> = {}
    c.teams.forEach((tm, ti) => { const b = d.balls[ti]; const g = d.gates[Math.min(2, b.gate)]; for (const id of tm) out[id] = { ok: true, key: [-b.gate, b.fin === null ? Math.round(hyp(g.x - b.x, g.z - b.z)) : 0, b.fin ?? 240000] } })
    return out
  },
  view(c, d, ms) {
    const ti = c.teams.findIndex(t => t.includes(PLAYER)); const b = d.balls[Math.max(0, ti)]
    const map = Array.from({ length: 40 }, (_, z) => Array.from({ length: 20 }, (_, x) => (d.gates.some((g: any) => Math.floor(g.z / 1000) === z && Math.abs(x * 1000 + 500 - g.x) > 1500) ? '#' : '.')).join(''))
    return arenaView(map, [{ x: b.x, z: b.z, k: 'ball', r: 1200 }], [tx(`門 ${b.gate}/3`, `Gates ${b.gate}/3`), timeLeft(240000, ms)])
  },
  idle(c, d) { const ti = c.teams.findIndex(t => t.includes(PLAYER)); return !has(c) || ti < 0 || d.balls[ti].fin !== null },
}

export const MINIS: Record<string, MiniDef> = { L03, L04, L05, L06, L07, L09, L10, L11, L12, L13, L15, L16, L17, L18, L19, L20, L21, L22, L23, L24, L25, L26, L27, L28, L29, L32, L33, L34 }
