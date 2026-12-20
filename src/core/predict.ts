import { PRED } from './data'

export type PredKey = 'rescue' | 'share' | 'ally' | 'extra'
export interface Prediction { key: PredKey; target: string; score: number; choice: boolean; answered: boolean; actual?: boolean }

/** R05: 得点=(T−T0)+(C−C0)+historyWeight×直近historyLength件の支援符号合計+場面補正。L16はT項を除く。 */
export function predictScore(key: PredKey, T: number, C: number, hist: number[], stage: string | null = null): number {
  const recent = PRED.historyLength > 0 ? hist.slice(-PRED.historyLength) : []
  const h = recent.reduce((a, b) => a + b, 0)
  return (stage === 'L16' ? 0 : T - PRED.T0) + (C - PRED.C0) + PRED.historyWeight * h + (PRED.offset[key] ?? 0)
}
export const isSealed = (key: PredKey) => PRED.sealed.includes(key)

/** 画面・字幕・履歴へ渡してよい形。封印中は値を一切含めない。 */
export type PublicPrediction = { key: PredKey; sealed: true } | { key: PredKey; sealed: false; choice: boolean; actual?: boolean }
export function publicView(p: Prediction): PublicPrediction {
  if (isSealed(p.key) && !p.answered) return { key: p.key, sealed: true }
  return { key: p.key, sealed: false, choice: p.choice, actual: p.actual }
}
