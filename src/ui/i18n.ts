import { LINES, PARTICIPANTS, PLAYER } from '../core/data'

export type Lang = 'ja' | 'en'

// 英語の人物名・競技名・結末文は企画の正本に無いため実装側の仮訳（docs/implementation.md I12）。結果には影響しない。
const NAME_EN: Record<string, string> = {
  P001: 'Ren Kanzaki', P002: 'Rin Ichinose', P003: 'Reiji Kurosaki', P004: 'Yui Shiraishi', P005: 'Makoto Takagi',
  P006: 'Tsubasa Saotome', P007: 'Takumi Miura', P008: 'Sana Mochizuki', P009: 'Tsukasa Kujo', P010: 'Mio Asakura',
}

const T = {
  ja: {
    title: 'LAST 30　/　ECLIPSE', subtitle: '試作1　11人・3競技・3結末',
    newGame: '新しく始める', continue: '続きから', importBk: '控えを読み込む', exportBk: '控えを書き出す',
    wipe: '試作データを消去', lang: 'English', history: '試作の記録', noHistory: '記録なし',
    wipeConfirm: '試作の保存・履歴を消去します。元に戻せません。消去する場合は「消去」を押してください。', wipeBtn: '消去', cancel: 'やめる',
    imported: '控えを読み込みました', importFail: '控えを読み込めません。現在のデータは変更していません', exported: '控えを書き出しました',
    loadFail: '保存データを読めません。新しく始めるか控えを読み込んでください', loadedPrev: '最新の保存が破損していたため、前の正常な保存から再開します',
    you: 'あなた', no: '番号', confirm: '決定', select: '選択してから「決定」', ok: '進む',
    pause: '一時停止', resume: '再開', toTitle: 'タイトルへ（保存済み）', paused: '一時停止中', ff: '早送り', ffOn: '早送り中',
    remain: '残り', dist: '距離', go: '進め', stop: '止まれ', locked: '救助中', frozen: '停止違反　待機', finished: '到達',
    intro: '目が覚めると、白い宿舎の3階にいた。腕の時計が11人の番号を照らす。100億円の大会は、あなた自身を代償にする。\n\n操作　移動：WASD／矢印　左下スティック　｜　決定・合図：Space／Enter　右下ボタン　｜　一時停止：Esc／P\n音は使いません。合図は色と形と文字で表示します。',
    letterQ: '名前を伏せた元参加者から、島の外へ届ける手紙を預かってほしいと頼まれた。第1戦の後に投函口が開く。',
    accept: '預かる', decline: '断る',
    rules: {
      L36: 'L36　だるまさんが転んだ\n150m先のゴールへ3分以内に。青（●進め）は5秒、赤（■止まれ）は5秒。移動は最大毎秒2m、入力を離すと即停止。\n赤になってから250msを過ぎて自分で動くと停止違反となり、その場で待機。到達者は時刻順、枠が余れば距離順で救済。11人中8人が通過。押されただけの移動は判定しない。',
      L33: 'L33　証言の同期\n3・3・2人の班で、5回の拍に合わせて字幕レーンを止める。目盛りの針が中央を指す瞬間に Space／ボタン。\n班全員の差が0.7秒以内ならその拍は成功。未入力は失敗。5回中3回で基準達成。8人中4人が通過。',
      L30: 'L30　LAST TERRITORY\n7×7の床を踏んで自陣にする。45秒ごとに陣地が単独最少の1人が退場（同数なら全員残る）。1人になれば即終了。\n180秒で複数残れば30秒の追加戦：3つの合図にボタンを合わせ、誤差の合計が小さい人が勝つ。',
    } as Record<string, string>,
    teams: '班分け', team: '班',
    rescueQ: (n: string) => `${n} が転んだ。手を貸すと、あなたは8秒間動けない（競技時計は進む）。`,
    rescueYes: '手を貸す', rescueNo: '先へ進む',
    watch: '腕時計の予測', predRescue: (c: boolean) => (c ? 'あなたは手を貸す' : 'あなたは先を急ぐ'), sealed: '予測は封印されている（回答後に開示）',
    predShare: (c: boolean) => (c ? '資料を見せる' : '資料を伏せる'), predAlly: (c: boolean) => (c ? '誘いを受ける' : '誘いを断る'),
    predHit: '一致', predMiss: '不一致',
    postQ: '第1戦を終えた。宿舎の投函口が開いている。預かった手紙を投函するか。', postYes: '投函する', postNo: '今は投函しない',
    shareQ: (n: string) => `${n} が、あなたの手元の資料を見せてほしいと言っている。`, shareYes: '見せる', shareNo: '見せない',
    allyQ: (n: string) => `${n} から次の競技で組もうと誘われた。`, allyYes: '組む', allyNo: '断る',
    voteProposeQ: '第2戦の結果が出た。残り4人。大会の中止を提案するか（要求と本投票はそれぞれ過半数、同数は続行）。',
    propose: '中止を提案', noPropose: '提案しない',
    voteCallQ: (n: string) => `${n} が中止を提案した。投票の招集を要求するか。`, callYes: '要求する', callNo: '要求しない',
    voteYesQ: '中止の本投票。', yes: '賛成', no2: '反対',
    callResult: (c: number, n: number, p: boolean) => `招集の要求 ${c}/${n}　${p ? '成立' : '不成立（続行）'}`,
    voteResult: (c: number, n: number, p: boolean) => `本投票 賛成 ${c}/${n}　${p ? '中止成立' : '否決（続行）'}`,
    noVote: '中止の提案はなかった。',
    result: '結果', pass: '通過', out: '脱落', rank: '順位',
    youOut: 'あなたは脱落した。記録は保存済み。', spectate: '観戦する', retry: '最初から再挑戦',
    endingQ: '結末を選ぶ（1件だけ記録）', ending: '結末', after: '後日談', theEnd: 'このプレイの記録を保存しました。', backTitle: 'タイトルへ',
    spectateEnd: (w: string) => `観戦終了：${w}。観戦した結末はあなたの記録に加えません。`, voteEnd: '中止が成立し、全員が退場した',
    winnerIs: (n: string) => `${n} が優勝`,
    extra: '追加戦　合図に合わせてボタン', signal: '合図', territory: '陣地', nextCut: '次の判定まで',
    beat: '拍', gaugeHint: '針が中央で Space／ボタン', pressed: '入力済み', missed: '未入力',
    finishers: '到達者', violations: '違反', fallLine: '転倒', rescueDone: '救助',
    cover: '盤面を隠しています', saveError: '保存できません。控えを書き出してください',
    rescueRate: (r: number, n: number) => `救助を選んだ周 ${r}/${n}`,
    surveyBtn: '試遊アンケート（任意）', surveyTitle: '試遊アンケート', surveyNote: '回答はこの端末にだけ保存され、外部へは送信されません。「控えを書き出す」で書き出したファイルに含まれます。',
    sRescueQ: (c: boolean) => `転倒した参加者を${c ? '助けた' : '助けなかった'}理由（いちばん近いもの）`,
    sReasons: { help: '相手を助けたかった', gain: '信頼や見返りがほしかった', self: '自分の到達を優先した', pred: '予測の表示を見て決めた', unsure: '時間がない・よくわからなかった', other: 'その他' } as Record<string, string>,
    sOther: 'その他の内容', sReadQ: '選ぶ前に「予測」の表示を読んだか', sRead: { yes: '読んだ', no: '読まなかった', unseen: '表示に気づかなかった' } as Record<string, string>,
    sRevealQ: '封印されていた予測が結末で開示されたことに気づいたか', sReveal: { yes: '気づいた', no: '気づかなかった' } as Record<string, string>,
    sComment: '自由記述（「予測」は何だと思ったか、分かりにくかった点など）', sSave: '保存する', sSaved: 'アンケートを保存しました', skip: '回答しない',
    surveyCount: (n: number) => `アンケート ${n}件`,
    endings: {} as Record<string, { title: string; description: string; after: string }>,
  },
  en: {
    title: 'LAST 30　/　ECLIPSE', subtitle: 'Pilot 1 — 11 players, 3 games, 3 endings',
    newGame: 'New game', continue: 'Continue', importBk: 'Load backup', exportBk: 'Export backup',
    wipe: 'Erase pilot data', lang: '日本語', history: 'Pilot records', noHistory: 'No records',
    wipeConfirm: 'This erases pilot saves and records. It cannot be undone. Press “Erase” to continue.', wipeBtn: 'Erase', cancel: 'Cancel',
    imported: 'Backup loaded', importFail: 'Could not load the backup. Your data was not changed', exported: 'Backup exported',
    loadFail: 'The save could not be read. Start a new game or load a backup', loadedPrev: 'The latest save was damaged; resuming from the previous good save',
    you: 'You', no: 'No.', confirm: 'Confirm', select: 'Select, then Confirm', ok: 'Continue',
    pause: 'Pause', resume: 'Resume', toTitle: 'Title (saved)', paused: 'Paused', ff: 'Fast-forward', ffOn: 'Fast-forwarding',
    remain: 'Left', dist: 'Distance', go: 'GO', stop: 'STOP', locked: 'Helping', frozen: 'Stop violation — waiting', finished: 'Finished',
    intro: 'You wake on the 3rd floor of a white dormitory. Your watch lights up eleven numbers. The ten-billion-yen prize will cost you yourself.\n\nControls  Move: WASD / arrows, lower-left stick  |  Act / signal: Space / Enter, lower-right button  |  Pause: Esc / P\nNo sound is used. Signals are shown by color, shape and text.',
    letterQ: 'A former participant who will not give a name asks you to carry a letter off the island. The mail slot opens after the first game.',
    accept: 'Take it', decline: 'Refuse',
    rules: {
      L36: 'L36  Daruma Stop\nReach the goal 150 m away within 3 minutes. Green (● GO) for 5 s, red (■ STOP) for 5 s. Max speed 2 m/s; release the input to stop at once.\nMoving on your own more than 250 ms after red is a stop violation: you wait where you are. Finishers rank by time; spare places go by distance. 8 of 11 advance. Being pushed is not judged.',
      L33: 'L33  Testimony Sync\nIn teams of 3, 3 and 2, stop your subtitle lane on 5 beats. Press Space / the button when the needle reaches the center.\nA beat succeeds when the whole team is within 0.7 s. No input fails. 3 of 5 meets the standard. 4 of 8 advance.',
      L30: 'L30  LAST TERRITORY\nStep on the 7×7 floor to claim tiles. Every 45 s the single player with the fewest tiles leaves (ties all stay). The game ends when one remains.\nIf several remain at 180 s, a 30 s extra round: press on 3 signals; the smallest total error wins.',
    } as Record<string, string>,
    teams: 'Teams', team: 'Team',
    rescueQ: (n: string) => `${n} has fallen. If you help, you cannot move for 8 s (the game clock keeps running).`,
    rescueYes: 'Help', rescueNo: 'Keep going',
    watch: 'Watch prediction', predRescue: (c: boolean) => (c ? 'You will help' : 'You will hurry on'), sealed: 'Prediction sealed (shown after you answer)',
    predShare: (c: boolean) => (c ? 'Show the notes' : 'Keep the notes'), predAlly: (c: boolean) => (c ? 'Accept the invitation' : 'Decline the invitation'),
    predHit: 'match', predMiss: 'mismatch',
    postQ: 'The first game is over. The dormitory mail slot is open. Post the letter?', postYes: 'Post it', postNo: 'Not now',
    shareQ: (n: string) => `${n} asks to see the notes you carry.`, shareYes: 'Show', shareNo: 'Don’t show',
    allyQ: (n: string) => `${n} invites you to team up for the next game.`, allyYes: 'Team up', allyNo: 'Decline',
    voteProposeQ: 'Results of game 2 are in. Four remain. Propose stopping the tournament? (Calling and the vote each need a majority; ties continue.)',
    propose: 'Propose stopping', noPropose: 'Don’t propose',
    voteCallQ: (n: string) => `${n} proposed stopping. Call a vote?`, callYes: 'Call', callNo: 'Don’t call',
    voteYesQ: 'Vote on stopping.', yes: 'For', no2: 'Against',
    callResult: (c: number, n: number, p: boolean) => `Calls ${c}/${n} — ${p ? 'vote convened' : 'not convened (continue)'}`,
    voteResult: (c: number, n: number, p: boolean) => `For ${c}/${n} — ${p ? 'tournament stopped' : 'rejected (continue)'}`,
    noVote: 'No one proposed stopping.',
    result: 'Result', pass: 'Advance', out: 'Out', rank: 'Rank',
    youOut: 'You are out. Your record is saved.', spectate: 'Watch', retry: 'Retry from the start',
    endingQ: 'Choose your ending (only one is recorded)', ending: 'Ending', after: 'Afterword', theEnd: 'This run has been recorded.', backTitle: 'Title',
    spectateEnd: (w: string) => `Spectating ended: ${w}. Endings you watch are not added to your record.`, voteEnd: 'The stop vote passed and everyone left',
    winnerIs: (n: string) => `${n} won`,
    extra: 'Extra round — press on the signal', signal: 'Signal', territory: 'Tiles', nextCut: 'Next cut in',
    beat: 'Beat', gaugeHint: 'Press when the needle is centered', pressed: 'pressed', missed: 'missed',
    finishers: 'Finishers', violations: 'Violations', fallLine: 'fell', rescueDone: 'helped',
    cover: 'Board hidden', saveError: 'Could not save. Please export a backup',
    rescueRate: (r: number, n: number) => `Runs where you helped ${r}/${n}`,
    surveyBtn: 'Playtest survey (optional)', surveyTitle: 'Playtest survey', surveyNote: 'Answers stay on this device and are never sent anywhere. They are included in the file written by “Export backup”.',
    sRescueQ: (c: boolean) => `Why did you ${c ? '' : 'not '}help the player who fell? (closest)`,
    sReasons: { help: 'I wanted to help them', gain: 'I wanted trust or something in return', self: 'I put my own finish first', pred: 'I decided from the prediction shown', unsure: 'No time / not sure', other: 'Other' } as Record<string, string>,
    sOther: 'Other (describe)', sReadQ: 'Did you read the “prediction” before choosing?', sRead: { yes: 'Yes', no: 'No', unseen: 'I did not notice it' } as Record<string, string>,
    sRevealQ: 'Did you notice the sealed predictions were revealed at the end?', sReveal: { yes: 'Yes', no: 'No' } as Record<string, string>,
    sComment: 'Comments (what you thought the “prediction” was, anything unclear)', sSave: 'Save', sSaved: 'Survey saved', skip: 'Skip',
    surveyCount: (n: number) => `Surveys ${n}`,
    endings: {
      M01: { title: 'LAST ONE', description: 'You win the final and take the reward without any other choice.', after: 'For the first time, your real name appears on the bank’s receipt record.' },
      M04: { title: 'The End of a Promise', description: 'You win, having kept the request you accepted before anyone fell, and deliver the letter.', after: 'The sender’s number reaches an address beyond the island.' },
      M08: { title: 'Everyone’s Decision', description: 'The stop vote passes and everyone leaves together.', after: 'As many doors as there are people left open at once.' },
    } as Record<string, { title: string; description: string; after: string }>,
  },
}
export type Dict = typeof T.ja
export function tr(lang: Lang): Dict { return T[lang] as Dict }

export function stageTitle(lang: Lang, id: string) {
  return ({ ja: { L36: 'だるまさんが転んだ', L33: '証言の同期', L30: 'LAST TERRITORY' }, en: { L36: 'Daruma Stop', L33: 'Testimony Sync', L30: 'LAST TERRITORY' } } as any)[lang][id] ?? id
}
export function nameOf(lang: Lang, id: string): string {
  if (id === PLAYER) return tr(lang).you
  return lang === 'ja' ? PARTICIPANTS[id]?.name ?? id : NAME_EN[id] ?? PARTICIPANTS[id]?.name ?? id // P011以降の英名は未定義のため原名（F12）
}
export function label(lang: Lang, id: string, num: number) { return `${String(num).padStart(3, '0')} ${nameOf(lang, id)}` }
export function lineText(lang: Lang, speaker: string, when: string) { return LINES[lang].find(l => l.speaker === speaker && l.when === when)?.text ?? '' }
