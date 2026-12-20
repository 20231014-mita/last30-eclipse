import { App } from './ui/app'
import { IdbKV, MemKV, Store } from './storage/store'

// 外部通信・課金・マイク・生成AIは使わない（D06）。保存は端末内 IndexedDB のみ。
let kv
try { kv = typeof indexedDB !== 'undefined' ? new IdbKV(__DEBUG__ ? 'last30-eclipse-test' : 'last30-eclipse') /* 試験版は製品版と別のDB（I18） */ : new MemKV() } catch { kv = new MemKV() }
const app = new App(new Store(kv))
;(window as any).__app = app // 動作試験（Playwright）からの状態参照用。値の書換えはしない
void app.init()
