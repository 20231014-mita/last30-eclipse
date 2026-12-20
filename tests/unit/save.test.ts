import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { Game } from '../../src/core/game'
import { Bot } from '../../src/core/bot'
import { PLAYER } from '../../src/core/data'
import { SaveError, checkShape, loadSave, parseSave, verifyReplay } from '../../src/core/save'
import { fresh, toStage } from './helpers'

describe('09 保存・中断再開', () => {
  it('保存形式は schema/save.schema.json の必須項目と追加禁止を満たす', () => {
    const schema = JSON.parse(readFileSync(new URL('../../schema/save.schema.json', import.meta.url), 'utf8'))
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: true }))
    const o = JSON.parse(g.snapshot())
    expect(Object.keys(o).sort()).toEqual([...schema.required].sort())
    expect(o.version).toBe(1)
    checkShape(o)
  })
  it('B09 救助残り3秒の保存を復元 → 残り3秒だけ消費し重複加点なし', () => {
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: false }))
    while (!g.awaiting) g.step()
    const f = g.sc.fallen!
    g.choose('rescue', true)
    g.push({ type: 'move', dir: 0 })
    while (g.s.rescueRemaining > 3000) g.step()
    expect(g.s.rescueRemaining).toBe(3000)
    const saved = g.snapshot()
    const h = loadSave(saved) // 再生照合つき
    expect(h.trust(f, PLAYER)).toBe(60)
    expect(h.s.rescueRemaining).toBe(3000)
    const msAtSave = h.ms
    for (let i = 0; i < 299; i++) h.step()
    expect(h.s.rescueRemaining).toBe(10)
    h.step()
    expect(h.s.rescueRemaining).toBe(0)
    expect(h.ms - msAtSave).toBe(3000) // 残り3秒だけ消費
    expect(h.stage.actors[PLAYER].z).toBe(0) // 拘束中は前進していない
    expect(h.trust(f, PLAYER)).toBe(60)
    expect(h.s.events.filter(e => e.type === 'rescue')).toHaveLength(1)
    expect(h.choose('rescue', true)).toBe(false) // 締切済みの選択は二度適用しない
  })
  it('中断前後で同じ入力なら同じ結果（競技の途中で保存）', () => {
    for (const stop of [3333, 15000, 40000, 61234]) {
      const a = fresh(4200); new Bot(9, { out: 'spectate' }).play(a)
      const b = fresh(4200); const bot = new Bot(9, { out: 'spectate' })
      while (!b.done && b.s.tick < stop) { if (b.awaiting) bot.choose(b); else { bot.act(b); b.step() } }
      const c = loadSave(b.snapshot()) as Game
      const bot2 = Object.assign(new Bot(9, { out: 'spectate' }), { r: Object.assign(Object.create(Object.getPrototypeOf(bot.r)), bot.r), planned: new Set(bot.planned), target: bot.target })
      bot2.play(c)
      expect(JSON.stringify(c.s.events)).toBe(JSON.stringify(a.s.events))
    }
  })
  it('破損・別版・改ざんは拒否し、元データを変更しない', () => {
    const g = fresh(); toStage(g, 'L33.rules', new Bot(5, { letter: false, rescue: false }))
    const text = g.snapshot()
    expect(() => parseSave(text.slice(0, -20))).toThrow(SaveError)
    const v2 = JSON.parse(text); v2.version = 2
    const before = JSON.stringify(v2)
    expect(() => parseSave(JSON.stringify(v2))).toThrowError(/version/)
    expect(JSON.stringify(v2)).toBe(before)
    const extra = JSON.parse(text); extra.cheat = 1
    expect(() => parseSave(JSON.stringify(extra))).toThrowError(/unknown key/)
    // 脱落の取り消し（主人公の alive を書き換え）や結果の書き換えは再生照合で検出
    const t = JSON.parse(text)
    const outEv = t.events.find((e: any) => e.type === 'out')
    outEv.who = outEv.who === PLAYER ? 'P001' : PLAYER
    expect(verifyReplay(t)).toBe(false)
    expect(() => loadSave(JSON.stringify(t))).toThrowError(/replay/)
    expect(verifyReplay(JSON.parse(text))).toBe(true)
  })
  it('tests/initial.json（キットの例）は形式を満たすが再生不能のため照合で拒否', () => {
    const init = readFileSync(new URL('../initial.json', import.meta.url), 'utf8')
    expect(() => parseSave(init)).toThrowError(/scene/) // scene に seed と log がない
  })
  it('結末の確定後に保存→復元しても結末は1件', () => {
    const g = fresh(4100, { playerTop: true, noProposal: true }); new Bot(4100, { letter: false, ending: 'M01' }).play(g)
    const h = loadSave(g.snapshot())
    expect(h.done).toBe(true)
    expect(h.s.events.filter(e => e.type === 'outcome')).toHaveLength(1)
    expect(h.choose('ending', 'M01')).toBe(false)
    expect(Game.restore(g.snapshot()).s.events.filter(e => e.type === 'ending')).toHaveLength(1)
  })
})
