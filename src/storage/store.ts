import { Game } from '../core/game'
import { SaveError, loadSave, parseSave } from '../core/save'

/** 文字列のキー・値保存。製品は IndexedDB、試験はメモリ。 */
export interface KV { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; del(k: string): Promise<void>; keys(): Promise<string[]> }

export class MemKV implements KV {
  m = new Map<string, string>()
  async get(k: string) { return this.m.get(k) ?? null }
  async set(k: string, v: string) { this.m.set(k, v) }
  async del(k: string) { this.m.delete(k) }
  async keys() { return [...this.m.keys()] }
}

export class IdbKV implements KV {
  private db: Promise<IDBDatabase>
  constructor(name = 'last30-eclipse') {
    this.db = new Promise((res, rej) => {
      const r = indexedDB.open(name, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('kv')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
  }
  private async tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await this.db
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode), q = f(t.objectStore('kv'))
      t.oncomplete = () => res(q.result as T); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error)
    })
  }
  async get(k: string) { return (await this.tx<string | undefined>('readonly', s => s.get(k))) ?? null }
  async set(k: string, v: string) { await this.tx('readwrite', s => s.put(v, k)) }
  async del(k: string) { await this.tx('readwrite', s => s.delete(k)) }
  async keys() { return (await this.tx<IDBValidKey[]>('readonly', s => s.getAllKeys())).map(String) }
}

/** 試作の保存領域。本編の解放権とは別名前空間（pilot:）に置く（C05）。 */
const K = { cur: 'pilot:save', prev: 'pilot:save.prev', hist: 'pilot:history', lang: 'pilot:lang', bench: 'pilot:bench', survey: 'pilot:survey' }
/** rescue: 救助を選んだか（提示されなかった周は null）。R18 の救助率の集計用 */
export interface HistoryRow { run: string; seed: number; result: string; at: string; rescue?: boolean | null }
/** R14〜R16 の実機計測1回分 */
export interface BenchRow { at: string; device: string; n: number; seconds: number; avg: number; low1: number; frames: number; ua: string; dpr: number; w: number; h: number }
/** R18 試遊アンケート（端末内のみ。外部送信しない） */
export interface SurveyRow { run: string; at: string; rescue: boolean | null; reason: string; reasonOther: string; readPred: string; noticedReveal: string; comment: string }
export const EXPORT_KIND = 'LAST30-ECLIPSE-pilot'

export class Store {
  constructor(public kv: KV) {}

  /** 新しい保存の前に、現在の正常版を prev に退避。書込後に読み返して確認。 */
  async saveGame(g: Game) {
    const text = g.snapshot()
    const cur = await this.kv.get(K.cur)
    if (cur && cur !== text) { try { parseSave(cur); await this.kv.set(K.prev, cur) } catch { /* 破損した現行版は退避しない */ } }
    await this.kv.set(K.cur, text)
    if ((await this.kv.get(K.cur)) !== text) throw new Error('write verify failed')
    if (g.sc.outcome) await this.addHistory({ run: g.s.run, seed: g.sc.seed, result: g.sc.outcome, at: new Date().toISOString(), rescue: g.sc.preds.rescue?.actual ?? null })
  }
  /** 現行版→前の正常版の順に、再生照合つきで読む */
  async loadGame(): Promise<{ game: Game | null; source: 'current' | 'previous' | null; error?: string }> {
    const errs: string[] = []
    for (const [key, source] of [[K.cur, 'current'], [K.prev, 'previous']] as const) {
      const t = await this.kv.get(key)
      if (!t) continue
      try { return { game: loadSave(t), source } } catch (e) { errs.push(source + ':' + (e as SaveError).code) }
    }
    return { game: null, source: null, error: errs.join(',') || undefined }
  }
  async hasSave() { return !!(await this.kv.get(K.cur)) || !!(await this.kv.get(K.prev)) }
  async clearGame() { await this.kv.del(K.cur); await this.kv.del(K.prev) }

  async history(): Promise<HistoryRow[]> { try { return JSON.parse((await this.kv.get(K.hist)) ?? '[]') } catch { return [] } }
  /** 周回IDごとに一度だけ記録 */
  async addHistory(row: HistoryRow) {
    const h = await this.history()
    if (h.some(r => r.run === row.run)) return false
    h.push(row); await this.kv.set(K.hist, JSON.stringify(h)); return true
  }
  async lang(): Promise<'ja' | 'en' | null> { const v = await this.kv.get(K.lang); return v === 'ja' || v === 'en' ? v : null }
  async setLang(l: 'ja' | 'en') { await this.kv.set(K.lang, l) }
  async runCount() { return (await this.history()).length }

  private async list<T>(k: string): Promise<T[]> { try { const v = JSON.parse((await this.kv.get(k)) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
  async benches() { return this.list<BenchRow>(K.bench) }
  async addBench(r: BenchRow) { const l = await this.benches(); l.push(r); await this.kv.set(K.bench, JSON.stringify(l)) }
  async surveys() { return this.list<SurveyRow>(K.survey) }
  /** 周回ごとに1件（答え直しは上書き） */
  async addSurvey(r: SurveyRow) { const l = (await this.surveys()).filter(x => x.run !== r.run); l.push(r); await this.kv.set(K.survey, JSON.stringify(l)) }

  /** 控え（JSON）の書き出し */
  async exportAll(): Promise<string> {
    return JSON.stringify({ kind: EXPORT_KIND, version: 1, exportedAt: new Date().toISOString(), save: await this.kv.get(K.cur), prev: await this.kv.get(K.prev), history: await this.history(), lang: await this.lang(), bench: await this.benches(), survey: await this.surveys() })
  }
  /** 控えの読込。検査に失敗したら何も変更しない。 */
  async importAll(text: string): Promise<{ ok: true; history: number; save: boolean } | { ok: false; error: string }> {
    let o: any
    try { o = JSON.parse(text) } catch { return { ok: false, error: 'parse' } }
    if (!o || o.kind !== EXPORT_KIND) return { ok: false, error: 'kind' }
    if (o.version !== 1) return { ok: false, error: 'version' }
    if (!Array.isArray(o.history) || !o.history.every((r: any) => r && typeof r.run === 'string' && typeof r.result === 'string')) return { ok: false, error: 'history' }
    for (const k of ['save', 'prev'] as const) if (o[k] != null) { try { loadSave(o[k]) } catch (e) { return { ok: false, error: k + ':' + (e as SaveError).code } } }
    const merged = await this.history()
    for (const r of o.history as HistoryRow[]) if (!merged.some(m => m.run === r.run)) merged.push(r)
    await this.kv.set(K.hist, JSON.stringify(merged))
    if (o.save) await this.kv.set(K.cur, o.save)
    if (o.prev) await this.kv.set(K.prev, o.prev)
    if (o.lang === 'ja' || o.lang === 'en') await this.setLang(o.lang)
    if (Array.isArray(o.bench)) { const l = await this.benches(); for (const b of o.bench) if (b && typeof b.at === 'string' && typeof b.n === 'number' && !l.some(x => x.at === b.at && x.n === b.n)) l.push(b); await this.kv.set(K.bench, JSON.stringify(l)) }
    if (Array.isArray(o.survey)) { const l = await this.surveys(); for (const r of o.survey) if (r && typeof r.run === 'string' && !l.some(x => x.run === r.run)) l.push(r); await this.kv.set(K.survey, JSON.stringify(l)) }
    return { ok: true, history: merged.length, save: !!o.save }
  }
  /** 試作データの消去（pilot: のみ） */
  async wipe() { for (const k of await this.kv.keys()) if (k.startsWith('pilot:')) await this.kv.del(k) }
}
