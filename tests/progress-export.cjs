// 進捗表（reference/G_開発進捗管理表_Vol4.html）へ「読み込む」できる控えJSONを作る。
// node tests/progress-export.cjs → progress/ECLIPSE-progress-v4.json
// 判定の根拠は試験結果。実機・人の試験が必要な行は完了にしない。
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const ROOT = path.resolve(__dirname, '..')
const html = fs.readFileSync(path.join(ROOT, 'reference/G_開発進捗管理表_Vol4.html'), 'utf8')
const script = html.split('<script>')[1].split('</script>')[0]
const tasks = vm.runInNewContext(script.split('\n')[0].replace(/^const tasks=/, '(').replace(/,legacy=.*$/, ')'))
const sig = Object.fromEntries(tasks.map(t => [t[0], JSON.stringify(t)]))
const date = '2026-12-20'
const rows = {
  B01: ['完了', '日英切替と再起動後の維持: store.test「B01」、e2e スマホ相当で英語へ切替→再読込で維持。3競技の開始は e2e で確認。'],
  B04: ['完了', 'core.test「B04」: seed 4100〜4139 で生存者が同じ組を比較、救助→救助相手、見送り→別の相手。'],
  B05: ['完了', 'core.test「B05」: 残り20秒で停止、5秒間フレームを進めても残り20秒、復帰後は100msぶんのみ。e2e で一時停止中に時計停止。'],
  B06: ['完了', 'core.test「B06」: 要求2/4は不成立で続行。'],
  B07: ['要確認', '音声・マイク・通知を使わない実装。合図は色＋形＋文字。e2e で権限要求なし・外部要求なし。実機の端末音量0は未測定。'],
  B08: ['完了', 'e2e B: 読込後にオフライン化し M04・M08 まで完走、外部要求0。'],
  B09: ['完了', 'save.test「B09」: 救助残り3秒の保存を再生照合つきで復元、3000msだけ消費、信頼は60のまま。'],
  B16: ['完了', 'core.test「B16」: キーボードとスティックの方向番号が一致、同じ移動列で同時刻(15250ms)の違反。実機タッチは未測定。'],
  L36: ['完了', 'core.test: 赤から250msの離しは許容、251msは違反。押されただけは判定外。救助中は違反なし。'],
  L33: ['完了', 'core.test: 3・3・2班で差700msは成功、701msは失敗、未入力は失敗。'],
  L30: ['完了', 'core.test: 4人で45/90/135秒に単独最下位→3/2/1人、135秒で即確定。同点最下位は全員残す。'],
  M01: ['完了', 'core.test・sim: seed 4100 依頼辞退・提案無効・首位固定で M01 のみ選択可、1件記録。'],
  M04: ['完了', 'core.test・e2e B: 受領→1戦後に投函→優勝で M01/M04 から M04、M04だけ記録。'],
  M08: ['完了', 'core.test・e2e B: 恐怖100・信頼80・主人公が要求し賛成→招集4/4・賛成4/4で M08。画面に「返還」なし。'],
  C01: ['完了', 'core.test: −6、4、−2。共有・同盟は回答前に封印、公開APIに値なし。'],
  C02: ['完了', '外部素材なし（手続き形状・CanvasTextureの番号・端末書体）。合図は ●/■ と文字で無音判別。'],
  C03: ['完了', 'core.test: 49/50で招集、39/40で賛成。'],
  C05: ['要確認', 'store.test: 控えを別領域へ読込み履歴を復元、本編キーは不変。iPhone実機の8日未訪問は未測定。'],
  R13: ['完了', 'sim1000.test: seed 4100〜5099 で停止0、結果は各1回、途中保存→復元で全1,000周一致。tests/sim-results.json。'],
  R14: ['未着手', '計測手段（試験用ビルドの FPS計測 11人/30人 60秒）は用意。スマホ実機は未測定。'],
  R15: ['未着手', '計測手段は用意。iPad実機は未測定。'],
  R16: ['未着手', '計測手段は用意。PC実機は未測定（コンテナのソフトウェア描画値は代用しない）。'],
  R18: ['未着手', '初見10人以上の試遊が必要。未実施。'],
}
const data = {}
for (const [id, [state, memo]] of Object.entries(rows)) { assert(sig[id], id); data[id] = { state, memo, date, priority: '通常', sig: sig[id] } }
const out = { key: 'ECLIPSE-G-v4', data, history3: [] }
fs.mkdirSync(path.join(ROOT, 'progress'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'progress/ECLIPSE-progress-v4.json'), JSON.stringify(out, null, 1))
// 進捗表自身の decode で読めることを確認
class Elem { constructor() { this.children = []; this.value = '' } append(...v) { this.children.push(...v) } replaceChildren() { this.children = [] } add(x) { this.children.push(x) } }
const els = {}, document = { getElementById: k => els[k] ??= new Elem, querySelectorAll: () => [], createElement: () => new Elem }
const ctx = { document, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Option: class {}, out, result: null }
vm.runInNewContext(script + '\nresult=decode(out)', ctx)
const done = Object.values(ctx.result).filter(x => x.state === '完了').length
assert.equal(done, Object.values(rows).filter(r => r[0] === '完了').length, '完了が要確認に落ちていない')
console.log('PASS progress export', done, '/', Object.keys(rows).length, '完了')
