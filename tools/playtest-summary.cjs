// 試遊者・実機から集めた「控え」JSON（タイトル画面の「控えを書き出す」）を集計する。外部送信はしない。
// 使い方: node tools/playtest-summary.cjs 控え1.json 控え2.json ...   （1ファイル = 1人／1端末）
// R18: 初見10人以上・救助率30〜70%。初見は各ファイルの「救助の選択がある最初の周」とする（実装選択 I19）。
// R14〜R16: 計測結果（試験版 /test/ で保存）を端末名ごとに表示。判定基準は tests/cases.json。
'use strict'
const fs = require('fs')
const files = process.argv.slice(2)
if (!files.length) { console.error('usage: node tools/playtest-summary.cjs <backup.json>...'); process.exit(2) }
const testers = [], benches = [], surveys = []
for (const f of files) {
  let o
  try { o = JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { console.error(`読めません: ${f}`); process.exit(1) }
  if (o.kind !== 'LAST30-ECLIPSE-pilot') { console.error(`試作の控えではありません: ${f}`); process.exit(1) }
  const hist = (o.history || []).slice().sort((a, b) => String(a.at).localeCompare(String(b.at)))
  const withRescue = hist.filter(h => typeof h.rescue === 'boolean')
  testers.push({ file: f, runs: hist.length, first: withRescue[0] ? withRescue[0].rescue : null, all: withRescue.map(h => h.rescue), firstRun: withRescue[0] && withRescue[0].run })
  for (const b of o.bench || []) benches.push({ file: f, ...b })
  for (const s of o.survey || []) surveys.push({ file: f, first: withRescue[0] && s.run === withRescue[0].run, ...s })
}
const pct = (a, n) => n ? `${(100 * a / n).toFixed(1)}%` : '-'
const firsts = testers.filter(t => t.first !== null)
const fr = firsts.filter(t => t.first).length
const all = testers.flatMap(t => t.all), ar = all.filter(Boolean).length
const rate = firsts.length ? fr / firsts.length : NaN
console.log('== R18 初見テスト ==')
console.log(`試遊者（ファイル）${testers.length}　救助の選択がある初見 ${firsts.length}人`)
console.log(`初見の救助率 ${fr}/${firsts.length} = ${pct(fr, firsts.length)}　（全周 ${ar}/${all.length} = ${pct(ar, all.length)}）`)
const count = (k, rows) => { const c = {}; for (const r of rows) { const v = r[k] || '(無回答)'; c[v] = (c[v] || 0) + 1 } return c }
const fs1 = surveys.filter(s => s.first)
console.log(`初見のアンケート ${fs1.length}件`)
console.log('  救助した理由', JSON.stringify(count('reason', fs1.filter(s => s.rescue === true))))
console.log('  救助しなかった理由', JSON.stringify(count('reason', fs1.filter(s => s.rescue === false))))
console.log('  予測を選択前に読んだ', JSON.stringify(count('readPred', fs1)))
console.log('  封印予測の開示に気づいた', JSON.stringify(count('noticedReveal', fs1)))
for (const s of fs1) if (s.reasonOther || s.comment) console.log(`  - ${s.reasonOther ? `[その他] ${s.reasonOther} ` : ''}${s.comment || ''}`)
const ok18 = firsts.length >= 10 && rate >= 0.3 && rate <= 0.7
console.log(`判定（救助率の部分のみ）: ${firsts.length < 10 ? '未達（10人未満）' : ok18 ? '範囲内' : '範囲外'}`)
console.log('※「過半数が予測と返還の違いを説明」は試作に記録返還が無いため判定できない（docs/implementation.md Q14）。自由記述を人が読んで判断する。')
console.log('\n== R14〜R16 実機FPS ==')
const dev = {}
for (const b of benches) { const k = b.device || '(端末名なし)'; (dev[k] = dev[k] || []).push(b) }
for (const [k, rows] of Object.entries(dev)) {
  for (const b of rows) console.log(`${k}\t${b.n}人\t${b.seconds}秒\t平均${Number(b.avg).toFixed(1)}\t下位1% ${Number(b.low1).toFixed(1)}\t${b.w}x${b.h}@${b.dpr}\t${b.at}`)
}
if (!benches.length) console.log('計測なし')
console.log('基準: 11人平均 スマホ・iPad 30FPS以上／PC 60FPS以上。30人は記録のみ。60秒未満の計測は参考値。')
