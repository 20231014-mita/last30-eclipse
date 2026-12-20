import { COMP, S, VOTE, statsOf } from './data'

/** C01: skill 50未満=0、50〜59=1、60以上=2 */
export function band(skill: number): 0 | 1 | 2 { return skill < 50 ? 0 : skill < 60 ? 1 : 2 }
export function cpuParams(stageId: string, id: string) {
  const c = COMP[stageId]
  const b = band(statsOf(id)[c.skill])
  return { p: c.cpu.success[b], dmin: c.cpu.delayMs[b][0], dmax: c.cpu.delayMs[b][1], band: b }
}
export const clamp100 = (v: number) => Math.max(0, Math.min(100, v))

/** C03: base＋(警戒−勇気)×weight の小数部を0方向へ切り捨て */
export function initialFear(id: string): number {
  const s = statsOf(id)
  return clamp100(VOTE.base + Math.trunc((s[S.caution] - s[S.courage]) * VOTE.weight))
}
/** C03: 恐怖＋提案者への信頼−野心 */
export const voteValue = (fear: number, trustToProposer: number, ambition: number) => fear + trustToProposer - ambition
export const wantsCall = (v: number) => v >= VOTE.call
export const wantsYes = (v: number) => v >= VOTE.yes
/** R07: 過半数。同数は不成立 */
export const majority = (count: number, n: number) => count * 2 > n

/** C04/R06: 誘いの優先度＝相手への信頼＋相手の良心＋忠誠−警戒 */
export function invitePriority(trustToTarget: number, target: string): number {
  const s = statsOf(target)
  return trustToTarget + s[S.conscience] + s[S.loyalty] - s[S.caution]
}
export const ACCEPT_MIN = 60
