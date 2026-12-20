import { PLAYER } from './data'
import { ACCEPT_MIN, invitePriority } from './cpu'
import { Rng } from './rng'

export interface TeamInput {
  survivors: string[] // 番号順
  trust: (from: string, to: string) => number
  playerInviter: string | null
  playerAccepted: boolean
  sizes: number[] // [3,3,2]
}
export interface TeamResult { teams: string[][]; pairs: [string, string][]; refusals: [string, string][] }

/**
 * R04/C04: 誘いを受けた相手を先に割当て、残りを抽選。
 * 誘い手は番号順に1回だけ、未割当の最大優先度の相手（同点は番号順）を誘う。受諾は相手側の優先度が60以上。
 * 成立した組は班の先頭から順に入れる。残りは乱数で空席へ。（実装選択 I06）
 */
export function formTeams(inp: TeamInput, rng: Rng): TeamResult {
  const order = inp.survivors
  const assigned = new Set<string>()
  const pairs: [string, string][] = []
  const refusals: [string, string][] = []
  const maxPairs = inp.sizes.filter(s => s >= 2).length
  if (inp.playerInviter && order.includes(PLAYER) && inp.playerAccepted) {
    pairs.push([inp.playerInviter, PLAYER]); assigned.add(inp.playerInviter); assigned.add(PLAYER)
  }
  for (const i of order) {
    if (i === PLAYER || assigned.has(i) || pairs.length >= maxPairs) continue
    let best: string | null = null, bestV = -Infinity
    for (const j of order) {
      if (j === i || j === PLAYER || assigned.has(j)) continue
      const v = invitePriority(inp.trust(i, j), j)
      if (v > bestV) { best = j; bestV = v }
    }
    if (!best) continue
    if (invitePriority(inp.trust(best, i), i) >= ACCEPT_MIN) {
      pairs.push([i, best]); assigned.add(i); assigned.add(best)
    } else refusals.push([i, best])
  }
  const teams: string[][] = inp.sizes.map(() => [])
  pairs.forEach((p, k) => teams[k].push(...p))
  const rest = rng.shuffle(order.filter(x => !assigned.has(x)))
  for (const x of rest) {
    const t = teams.findIndex((tm, k) => tm.length < inp.sizes[k])
    teams[t].push(x)
  }
  return { teams, pairs, refusals }
}
