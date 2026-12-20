# LAST 30：ECLIPSE　試作1

1人用の3D Webゲームの試作。主人公＋CPU10人、L36 だるまさんが転んだ → L33 証言の同期 → L30 LAST TERRITORY、結末 M01・M04・M08。
日本語・英語、字幕のみ（音声なし）、端末内保存のみ。外部送信・課金・アカウント・生成AI・マイクは使いません。

入口は [CLAUDE.md](CLAUDE.md)。正本は `docs/decisions.md` → `docs/rules.md` → `data/` と `schema/` → その他の `docs/`。
正本で決まらない点の実装選択と仕様の不足は [docs/implementation.md](docs/implementation.md)、作業記録は [PROGRESS.md](PROGRESS.md)。

## 必要なもの

- Node.js 20以上（確認は 22.23）、npm
- 参照モデルの検査に Python 3.10以上と jsonschema（`python -m pip install jsonschema`）
- ブラウザ試験に Playwright と Chromium（`tests/e2e/play.cjs`）

## コマンド

| 目的 | コマンド |
|---|---|
| 依存の導入 | `npm install` |
| 開発サーバー | `npm run dev` → 表示されたURLを開く |
| 製品ビルド | `npm run build`（型検査＋`dist/`） |
| 試験用ビルド | `npm run build:debug`（`dist-debug/`。首位固定・提案無効・投票固定・FPS計測・`?speed=N`） |
| 単体試験 | `npm test`（1,000周の模擬を含み約5分） |
| 1,000周だけ | `npm run sim`（結果は `tests/sim-results.json`） |
| 正本の検査 | `npm run verify`（`tests/verify.py` と進捗表の参照試験。後者は `TZ=Asia/Tokyo`） |
| ブラウザ試験 | `npm run build && npm run build:debug && npm run e2e`（画面写真は `tests/e2e/shots/`、結果は `tests/e2e/result.json`） |

**GitHub Pages で公開する場合**: `.github/workflows/pages.yml` がビルドして `dist/` を配信します。リポジトリの Settings → Pages → Source を「GitHub Actions」にしてください。「Deploy from a branch」のままだと未ビルドの `index.html` と `.ts` が配信され、黒い画面（または読込失敗の表示）になります。

`dist/` は静的ファイルだけなので、任意の静的サーバーで配信できます（`npx vite preview`）。**本番公開はしていません**。試作の検証URLを作る場合も本番と分離してください。

## 操作

| | PC | タッチ |
|---|---|---|
| 移動 | WASD／矢印キー（8方向） | 左下のスティック（16方向） |
| 合図・決定 | Space／Enter | 右下の赤いボタン |
| 一時停止 | Esc／P、右上Ⅱ | 右上Ⅱ |
| 早送り | F（操作がない場面のみ） | 右上の早送り |

選択肢は「選ぶ」→「決定」の2段階（誤操作防止）。説明・会話・選択・一時停止・タブ非表示の間は時計が止まり、一時停止と復帰時は盤面を覆います。

## データの保存・消去・復元

- 保存先: ブラウザの IndexedDB（データベース `last30-eclipse`、キーは `pilot:` で始まる。保存・履歴・言語・アンケート・計測）。現行版と前の正常版の2世代。選択の直後、競技中5秒ごと、一時停止・タブ非表示・終了時に書込。
- 読込時は同じ seed から入力を再生して確定ログと照合し、一致しない保存（破損・改ざん・別版）は拒否して前の正常版を試します。
- **控え（JSON）**: タイトルまたは一時停止の「控えを書き出す」。別の端末・ブラウザではタイトルの「控えを読み込む」。不正な控えは何も変更しません。iOS Safari は長期間未訪問のサイトの保存を消すことがあるため、控えの書き出しを推奨します。
- **消去**: タイトルの「試作データを消去」（`pilot:` の保存・履歴・言語設定のみ）。ブラウザのサイトデータ削除でも消えます。
- 試作の記録（結末・脱落）は本編の解放権とは別領域です。

## 試験の状況（2026-12-20 時点）

工程ごとの詳細は PROGRESS.md。

- 合格: 正本の検査、共通時計・乱数・保存、予測の封印、CPU・恐怖・投票、L36・L33・L30 の境界値、M01・M04・M08 の固定入力、1,000周（停止0・結果1回・途中保存の復元一致）、保存の破損・別版・改ざん拒否、控えの書出し・読込、ブラウザでの通し操作（Chromium、PCとスマホ相当の画面）。
- **未測定（実機・人が必要）**: スマホ・iPad・PC実機のFPS（R14〜R16、11人と30人）、iPhoneで8日未訪問後の復元（C05の実機部分）、初見10人以上の救助率と理解度（R18）、実機タッチでの操作感、Safari での動作、端末音量0・マイク未許可の実機確認（B07は機能を使わない実装と自動試験のみ）。
- 計測方法: 試験版 `https://20231014-mita.github.io/last30-eclipse/test/`（ローカルは `npm run build:debug`）のタイトルで端末名を入れ「FPS計測 11人→30人（各60秒）」。結果は端末内に保存され、タイトルの表と「控えを書き出す」のファイルに入ります。試験版の保存は製品版と別（DB `last30-eclipse-test`）。
- 試遊（R18）: 製品版の結末画面に任意の「試遊アンケート」。回答と救助の選択は端末内のみに保存し外部送信しません。試遊者に控えを書き出してもらい `node tools/playtest-summary.cjs 控え*.json` で救助率（初見）・理由・FPSを集計します。

## 既知の課題

- docs/implementation.md の Q01〜Q14（仮の選択を含む）。特に L36 の CPU がほぼ全員停止違反になる（Q02）、CPU の中止提案条件が未定義（Q04）。
- 英語の人物名・結末文は仮訳。
- 第三者ライブラリ: three.js 0.187.0（MIT）。ライセンス本文を `public/licenses/` に置き、ビルドで `dist/licenses/` に同梱。
- 素材（docs/assets.md の S01〜S05）は全て自作の手続き形状・文字のみ。
