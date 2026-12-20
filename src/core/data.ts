import participantsRaw from '../../data/participants.json'
import competitionsRaw from '../../data/competitions.json'
import endingsRaw from '../../data/endings.json'
import pilotRaw from '../../data/pilot.json'
import predictionRaw from '../../data/prediction.json'
import trustRaw from '../../data/trust_events.json'
import voteRaw from '../../data/vote.json'
import flagsRaw from '../../data/flags.json'
import linesJa from '../../content/lines.ja.json'
import linesEn from '../../content/lines.en.json'

export interface Participant {
  id: string; name: string; age: number; region: string; job: string; motive: string; secret: string
  traits: string[]; stats: number[]; axes: number[]; partner: string; relation: string; shared: string; quest: string
}
export interface Competition {
  id: string; title: string; seconds: number; control: string; rank: string; check: string; fail: string
  skill: number; round: number; team: string; cpu: { success: number[]; delayMs: number[][]; status: string }
}
export interface Ending { id: string; title: string; all: string[]; requires: string[]; description: string; after: string; check: string }
export interface Line { id: string; speaker: string; when: string; text: string }

/** stats の添字（docs/cpu_model.md C01） */
export const S = {
  int: 0, body: 1, reflex: 2, precision: 3, memory: 4, judge: 5, lead: 6, convey: 7,
  coop: 8, ambition: 9, conscience: 10, caution: 11, courage: 12, loyalty: 13, adapt: 14,
} as const

export const PLAYER = 'PLAYER'
/** 試作は主人公作成（B03）を含まない。参照モデル tests/verify.py と同じ全項目55を使う（実装選択 I02）。 */
export const PLAYER_STATS: number[] = Array(15).fill(55)

export const PARTICIPANTS: Record<string, Participant> = Object.fromEntries((participantsRaw as Participant[]).map(p => [p.id, p]))
export const COMP: Record<string, Competition> = Object.fromEntries((competitionsRaw as Competition[]).map(c => [c.id, c]))
export const ENDINGS: Record<string, Ending> = Object.fromEntries((endingsRaw as Ending[]).map(e => [e.id, e]))
export const PILOT = pilotRaw as { seed: number; roster: string[]; stages: string[]; counts: number[]; endings: string[]; stepMs: number }
export const PRED = predictionRaw as { T0: number; C0: number; historyWeight: number; historyLength: number; offset: Record<string, number>; sealed: string[]; rescueMs: number }
export const TRUST = trustRaw as Record<'initial' | 'rescue' | 'joint' | 'promise' | 'secret' | 'breakPromise' | 'betray' | 'sign', number>
export const VOTE = voteRaw as { base: number; weight: number; nearMiss: number; rescued: number; loss: number; call: number; yes: number }
export const FLAGS = flagsRaw as Record<string, string>
export const LINES: Record<'ja' | 'en', Line[]> = { ja: linesJa as Line[], en: linesEn as Line[] }

export function statsOf(id: string): number[] {
  return id === PLAYER ? PLAYER_STATS : PARTICIPANTS[id].stats
}
export function lineFor(lang: 'ja' | 'en', speaker: string, when: string): Line | undefined {
  return LINES[lang].find(l => l.speaker === speaker && l.when === when)
}
