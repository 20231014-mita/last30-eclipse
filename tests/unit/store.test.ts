import { describe, expect, it } from 'vitest'
import { MemKV, Store } from '../../src/storage/store'
import { Bot } from '../../src/core/bot'
import { fresh, toStage } from './helpers'

describe('09 端末保存と控え', () => {
  it('前の正常版を保持し、現行版が破損していれば前の版から復帰', async () => {
    const kv = new MemKV(), st = new Store(kv)
    const g = fresh(); toStage(g, 'L36', new Bot(1, { letter: true }))
    await st.saveGame(g)
    for (let i = 0; i < 500; i++) g.step()
    await st.saveGame(g)
    await kv.set('pilot:save', '{"version":1,"broken')
    const r = await st.loadGame()
    expect(r.source).toBe('previous'); expect(r.game!.ms).toBe(0)
  })
  it('B01 選んだ言語を再起動後も維持', async () => {
    const kv = new MemKV()
    await new Store(kv).setLang('en')
    expect(await new Store(kv).lang()).toBe('en')
  })
  it('C05 控えを別の保存領域へ読み込み、試作の履歴を復元。本編の領域は変更しない', async () => {
    const a = new Store(new MemKV())
    const g = fresh(4100, { playerTop: true, noProposal: true }); new Bot(4100, { letter: false, ending: 'M01' }).play(g)
    await a.saveGame(g)
    await a.addHistory({ run: 'r0', seed: 4101, result: 'OUT', at: 'x' })
    const exported = await a.exportAll()
    const kv2 = new MemKV(); await kv2.set('main:unlocks', '["M11"]')
    const b = new Store(kv2)
    expect(await b.importAll(exported)).toMatchObject({ ok: true, history: 2, save: true })
    expect((await b.history()).map(r => r.result).sort()).toEqual(['M01', 'OUT'])
    expect(await kv2.get('main:unlocks')).toBe('["M11"]')
    expect((await b.loadGame()).game!.sc.outcome).toBe('M01')
    await b.wipe()
    expect(await kv2.keys()).toEqual(['main:unlocks'])
  })
  it('不正な控えは何も変更しない／履歴は周回ごとに1回', async () => {
    const kv = new MemKV(), st = new Store(kv)
    await st.addHistory({ run: 'a', seed: 1, result: 'M01', at: 'x' })
    expect(await st.addHistory({ run: 'a', seed: 1, result: 'M01', at: 'y' })).toBe(false)
    const snap = JSON.stringify([...kv.m])
    expect(await st.importAll('{')).toMatchObject({ ok: false })
    expect(await st.importAll(JSON.stringify({ kind: 'LAST30-ECLIPSE-pilot', version: 1, history: [], save: '{"version":1}' }))).toMatchObject({ ok: false, error: 'save:shape' })
    expect(await st.importAll(JSON.stringify({ kind: 'LAST30-ECLIPSE-pilot', version: 9, history: [] }))).toMatchObject({ ok: false, error: 'version' })
    expect(JSON.stringify([...kv.m])).toBe(snap)
  })
})
