import { Game, State, STEP } from './game'
import { FullGame } from '../full/game'

export type AnyGame = Game | FullGame

const REQUIRED = ['version', 'run', 'tick', 'rng', 'phase', 'scene', 'actors', 'inputs', 'choices', 'votes', 'events', 'rescueRemaining'] as const
export const SAVE_VERSION = 1

export class SaveError extends Error {
  constructor(public code: 'parse' | 'shape' | 'version' | 'replay', msg: string) { super(msg) }
}

/** schema/save.schema.json と同じ制約を依存ライブラリなしで検査 */
export function checkShape(o: any): asserts o is State {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new SaveError('shape', 'not an object')
  for (const k of REQUIRED) if (!(k in o)) throw new SaveError('shape', 'missing ' + k)
  for (const k of Object.keys(o)) if (!(REQUIRED as readonly string[]).includes(k)) throw new SaveError('shape', 'unknown key ' + k)
  const int = (v: unknown) => Number.isInteger(v) && (v as number) >= 0
  if (typeof o.run !== 'string' || typeof o.phase !== 'string') throw new SaveError('shape', 'run/phase')
  if (!int(o.tick) || !int(o.rng) || !int(o.rescueRemaining)) throw new SaveError('shape', 'integers')
  if (typeof o.scene !== 'object' || Array.isArray(o.scene) || o.scene === null) throw new SaveError('shape', 'scene')
  for (const k of ['actors', 'inputs', 'choices', 'votes', 'events']) if (!Array.isArray(o[k])) throw new SaveError('shape', k)
  if (!int(o.scene.seed) || !Array.isArray(o.scene.log)) throw new SaveError('shape', 'scene.seed/log')
  if (!__DEBUG__ && o.scene.debug) throw new SaveError('shape', 'debug save in product build')
}

/** 旧版は変換、不明版は元データを変更せず拒否（architecture.md）。試作時点で旧版は存在しない。 */
export function migrate(o: any): State {
  if (o?.version === SAVE_VERSION) return o
  throw new SaveError('version', 'unknown save version ' + String(o?.version))
}

export function parseSave(text: string): State {
  let o: unknown
  try { o = JSON.parse(text) } catch { throw new SaveError('parse', 'JSON parse error') }
  const v = (o as any)?.version
  if (v !== SAVE_VERSION) migrate(o) // 例外
  checkShape(o)
  return o
}

/** 同じseedから入力ログを再生し、確定ログ（events）と時刻が一致するか照合。脱落の取り消し・改ざんを検出する。 */
export function replay(s: State): AnyGame {
  const sc = s.scene as any
  const g: any = sc.mode === 'main' ? FullGame.create(sc.seed, s.run, { unlocks: sc.unlocks, debug: sc.debug }) : Game.create(sc.seed, s.run, sc.debug)
  for (const inp of s.scene.log) {
    if (inp.type === 'choice') {
      g.runUntilAwait()
      if (!g.choose(inp.key!, inp.value!)) throw new SaveError('replay', 'choice rejected ' + inp.key)
    } else {
      while (!g.awaiting && !g.done && g.ms + STEP <= inp.ms) if (!g.step()) break
      g.push({ type: inp.type, dir: inp.dir, ms: inp.ms, who: inp.who, value: inp.value })
    }
  }
  while (g.s.tick < s.tick && !g.awaiting && !g.done) if (!g.step()) break
  return g
}
export function verifyReplay(s: State): boolean {
  const g = replay(s)
  return g.s.tick === s.tick && JSON.stringify(g.s.events) === JSON.stringify(s.events) && g.s.rng === s.rng
}

export function loadSave(text: string, checkReplay = true): AnyGame {
  const s = parseSave(text)
  if (checkReplay && !verifyReplay(s)) throw new SaveError('replay', 'replay mismatch')
  return (s.scene as any).mode === 'main' ? new FullGame(s as any) : new Game(s)
}
