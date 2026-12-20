// 完成版（本編）の静的な定義。正本（data/）に無い値はすべて実装選択（docs/implementation.md F番号）で、仮の値。
import { COMP } from '../core/data'

export type Tx = { ja: string; en: string }
export const tx = (ja: string, en: string): Tx => ({ ja, en })

/** 本編の保存・記録は試作と別の名前空間（R09・C05） */
export const MAIN_VERSION = 1

/** R08 抽選の枠（PDF L章「抽選の手順」）。第1戦はL36固定、決勝はL30/L31から1種。 */
export const POOLS = {
  s2: ['L32', 'L03', 'L04', 'L05', 'L06', 'L07'],
  s3: ['L33', 'L09', 'L10', 'L11', 'L12', 'L13'],
  s4: ['L34', 'L15', 'L16', 'L17', 'L18', 'L19'],
  s5: ['L20', 'L21', 'L22', 'L23', 'L24'],
  swap: ['L25', 'L26', 'L27', 'L28', 'L29'],
  final: ['L30', 'L31'],
}
/** R08 第1〜4戦の通過人数範囲。第5戦は上位半数で2〜5人 */
export const PASS_RANGE: [number, number][] = [[18, 24], [12, 18], [8, 12], [4, 10], [2, 5]]
/** 基準型（達成者数）か順位型（上位半数）か。PDF の各競技の表記に従う（F01） */
export const BASE_TYPE = new Set(['L36', 'L32', 'L03', 'L05', 'L06', 'L07', 'L33', 'L12', 'L13', 'L18', 'L19', 'L20', 'L22', 'L23'])

export function passCount(slot: number, comp: string, n: number, achievers: number): number {
  const [lo, hi] = PASS_RANGE[slot]
  const raw = slot < 4 && BASE_TYPE.has(comp) ? achievers : Math.ceil(n / 2)
  return Math.max(1, Math.min(n - (n > 1 ? 1 : 0), Math.max(lo, Math.min(hi, raw))))
}

/** 主人公の30職種（PDF J章）。stat は初期ボーナスの対象（+10） */
export const JOBS: { name: Tx; stat: number }[] = [
  [tx('陸上選手', 'Track athlete'), 1], [tx('ダンサー', 'Dancer'), 2], [tx('舞台俳優', 'Stage actor'), 7], [tx('救助隊員', 'Rescue worker'), 1], [tx('登山ガイド', 'Mountain guide'), 14],
  [tx('時計職人', 'Watchmaker'), 3], [tx('整備士', 'Mechanic'), 5], [tx('料理人', 'Cook'), 2], [tx('建築模型師', 'Model maker'), 3], [tx('撮影技師', 'Camera operator'), 2],
  [tx('研究員', 'Researcher'), 0], [tx('記者', 'Reporter'), 7], [tx('司書', 'Librarian'), 4], [tx('データ分析員', 'Data analyst'), 0], [tx('調査員', 'Investigator'), 5],
  [tx('教師', 'Teacher'), 6], [tx('通訳', 'Interpreter'), 7], [tx('看護師', 'Nurse'), 8], [tx('相談員', 'Counselor'), 8], [tx('医師', 'Doctor'), 5],
  [tx('プログラマー', 'Programmer'), 0], [tx('舞台監督', 'Stage manager'), 6], [tx('企画担当', 'Planner'), 14], [tx('音響技師', 'Sound engineer'), 4], [tx('デザイナー', 'Designer'), 3],
  [tx('大学生', 'Student'), 14], [tx('会社員', 'Office worker'), 8], [tx('経営者', 'Executive'), 6], [tx('配達員', 'Courier'), 1], [tx('施設管理員', 'Facility manager'), 4],
].map(([name, stat]) => ({ name: name as Tx, stat: stat as number }))

/** 配分対象10項目（PDF A章）。野心・良心・警戒・勇気・忠誠は配分不可 */
export const ALLOC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 14]
export const STAT_NAMES: Tx[] = [
  tx('知力', 'Intellect'), tx('身体', 'Body'), tx('反射', 'Reflex'), tx('精密', 'Precision'), tx('記憶', 'Memory'), tx('判断', 'Judgment'), tx('指導', 'Leadership'), tx('伝達', 'Expression'),
  tx('協調', 'Cooperation'), tx('野心', 'Ambition'), tx('良心', 'Conscience'), tx('警戒', 'Caution'), tx('勇気', 'Courage'), tx('忠誠', 'Loyalty'), tx('適応', 'Adaptability'),
]
/** 主人公の能力: 基準50、職業+10、苦手−10、自由配分は+5を4項目（20点・1項目最大+5）。人格5項目は50（F02） */
export function playerStats(job: number, weak: number | null, boosts: number[]): number[] {
  const s = Array(15).fill(50)
  s[JOBS[job].stat] += 10
  if (weak !== null) s[weak] -= 10
  for (const b of boosts) s[b] += 5
  return s
}

/** 11階層（PDF J章）。上から順。 */
export const FLOORS = ['RF', '6F', '5F', '4F', '3F', '2F', '1F', 'B1', 'B2', 'B3', 'B4'] as const
export type Floor = typeof FLOORS[number]
export const FLOOR_NAME: Record<Floor, Tx> = {
  RF: tx('屋上', 'Roof'), '6F': tx('主催者室・中央管理室', 'Organizer & control room'), '5F': tx('監視・放送センター', 'Monitoring & broadcast'),
  '4F': tx('競技待機室', 'Competition lobby'), '3F': tx('宿舎', 'Dormitory'), '2F': tx('食堂・医務室', 'Dining hall & infirmary'),
  '1F': tx('中央広場・投票所', 'Central plaza & ballot room'), B1: tx('倉庫・設備室', 'Storage & utilities'), B2: tx('図書資料室・記録室', 'Archive & records'),
  B3: tx('研究区', 'Research wing'), B4: tx('031の部屋・非常通路', 'Room 031 & emergency passage'),
}
/** 自由行動の時間（F03）。1日600秒、階の移動は1階ごと20秒。 */
export const EXPLORE_MS = 600000
export const FLOOR_MOVE_MS = 20000

/** 競技の英語名（仮訳） */
export const COMP_EN: Record<string, string> = {
  L36: 'Red Light, Green Light', L32: 'Missing Record', L03: 'Precision Maze', L04: 'Balance Tower', L05: 'Wire Maze', L06: 'Giant Kendama', L07: 'Pendulum Challenge',
  L33: 'Testimony Sync', L09: 'Three-Legged Race', L10: 'Giant Ball Carry', L11: 'Group Count', L12: 'Split Maze', L13: 'Simultaneous Switch',
  L34: 'The Erased Move', L15: 'Find the Traitor', L16: 'Behind the Prediction', L17: 'Liar Vote', L18: 'Memory Room', L19: 'Codebreaking',
  L20: 'Echo Sky Bridge', L21: 'Giant Labyrinth', L22: 'Tag', L23: 'Hide and Seek', L24: 'Closing Doors',
  L25: 'Vanishing Floor', L26: 'Giant Jump Rope', L27: 'Rotating Bars', L28: 'Musical Chairs', L29: 'Obstacle Course', L30: 'LAST TERRITORY', L31: 'Ring of Records | FINAL PLATFORM',
}
export const compTitle = (id: string, lang: 'ja' | 'en') => lang === 'en' ? COMP_EN[id] ?? id : COMP[id]?.title ?? id

/** 競技の遊び方の短い説明（画面用）。正本の control/rank を短くした仮訳を含む。 */
export const HOWTO: Record<string, Tx> = {
  L36: tx('青で前進（W／スティック上）、赤で離して停止。赤から250ms後も動くと違反。150m先へ。', 'Move on green (W / stick up), release on red. Moving 250 ms after red is a violation. Reach 150 m.'),
  L32: tx('消えた区間を4つの候補から選ぶ。3問中2問正解で達成。', 'Pick the missing segment from 4 options. 2 of 3 correct to pass.'),
  L03: tx('方向入力で球を転がし出口へ。穴に落ちると直前の旗へ戻る。', 'Roll the ball to the exit. Falling into a hole sends you back to the last flag.'),
  L04: tx('自分の手番で針が中央に来たら Space／ボタン。成功+1、崩すと−1。', 'On your turn press Space / button when the needle is centered. Success +1, collapse −1.'),
  L05: tx('リングを通路に沿って動かし終点へ。壁に3回触れると終了。', 'Guide the ring along the path to the end. Three contacts end your run.'),
  L06: tx('針が中央に来たら Space／ボタン。5回中3回成功で達成。', 'Press when the needle is centered. 3 of 5 to pass.'),
  L07: tx('振り子が中央を通る瞬間に投げる。中心3・内側2・外側1点。10球で15点。', 'Throw as the pendulum crosses the center. 3/2/1 points. 15 points in 10 balls.'),
  L33: tx('班全員が拍の中央で Space。5回中3回、全員の差0.7秒以内で達成。', 'Whole team presses at the beat center. 3 of 5 within 0.7 s to pass.'),
  L09: tx('拍に合わせて Space で一歩。相方とずれたら一拍停止。100mへ。', 'Press Space on each beat to step. Out of sync costs a beat. Reach 100 m.'),
  L10: tx('方向入力で球を押し、班で3つの門を通す。', 'Push the ball with your team through three gates.'),
  L11: tx('表示人数ちょうどの部屋に入る。締切までは移れる。4回。', 'Enter a room so it has exactly the shown number. You may switch until the deadline. 4 rounds.'),
  L12: tx('相方の扉の記号を送り、届いた記号の扉を開ける。両者脱出で達成。', 'Send your partner their door symbol and open the door matching the symbol you receive.'),
  L13: tx('班全員が合図で同時に Space。差0.6秒以内を3回で達成。', 'Whole team presses together on the signal. 3 times within 0.6 s to pass.'),
  L34: tx('映像と証言を比べ、書き換えられた一手を選ぶ。5問。', 'Compare footage and testimony; pick the edited move. 5 questions.'),
  L15: tx('記録と公開証拠から秘密役を指名し、根拠を選ぶ。', 'Name the secret role from the records and pick the supporting evidence.'),
  L16: tx('予測器の多数意見を読み、少数側に投票すると2点。5回。', 'Read the predicted majority; the minority side scores 2. 5 votes.'),
  L17: tx('資料と食い違う証言の話者と、その根拠の行を選ぶ。3問。', 'Pick the speaker who contradicts the record and the line that proves it. 3 questions.'),
  L18: tx('30秒覚えた後、変わった場所を選ぶ。最大10か所、7正解で達成。', 'Memorize for 30 s, then pick the changed cells. Up to 10 picks, 7 correct to pass.'),
  L19: tx('3問の暗号を解く。誤答で3秒待機。全問で開扉。', 'Solve three puzzles. A wrong answer locks you for 3 s. Solve all to pass.'),
  L20: tx('上の手掛かりと同じ数の印の床を選んで進む。誤ると5秒停止。', 'Step on the tile whose dots match the clue. A wrong step stops you for 5 s.'),
  L21: tx('変化する壁の迷宮で出口へ。壁の変化は予告される。', 'Reach the exit as the walls shift. Changes are announced.'),
  L22: tx('追跡機を避けて3つの印に触れる。捕まると終了。', 'Avoid the chasers and touch three marks. Being caught ends your run.'),
  L23: tx('巡回の視野に2秒続けて入ると発見。物陰に隠れ続ける。', 'Two seconds in a patrol’s view means you are found. Stay hidden.'),
  L24: tx('記号の手掛かりに合う部屋を扉が閉まる前に選ぶ。5問。', 'Pick the room matching the hint before the door closes. 5 questions.'),
  L25: tx('ひびの入った床から離れる。落ちると終了。', 'Step off cracked tiles before they fall. Falling ends your run.'),
  L26: tx('縄が足元に来る直前に Space で跳ぶ。連続成功を競う。', 'Jump with Space just before the rope reaches you. Longest streak wins.'),
  L27: tx('低い棒は Space で跳び、高い棒は下（S／スティック下）でしゃがむ。', 'Jump low bars with Space; duck high bars with down (S / stick down).'),
  L28: tx('合図で空いた椅子へ走る。座面の記号が手札と合うほど高得点。4回。', 'On the signal run to a free chair. Matching symbols score more. 4 rounds.'),
  L29: tx('上で前進、穴の手前で Space、登りは Space 連打。5区間。', 'Up to run, Space before gaps, tap Space to climb. 5 sections.'),
  L30: tx('踏んだ区画が自陣。区切りごとに最少の1人が退場。', 'Tiles you step on become yours. The fewest tiles is eliminated at each cut.'),
  L31: tx('移動先を確定し、残す区画に投票。得票の少ない1人が退場。', 'Lock your destination, then vote for a tile to keep. The least supported is eliminated.'),
}

/** 汎用の台詞（P011以降は正本に台詞が無いため仮の定型文。F12） */
export const GENERIC_LINES: Record<string, Tx> = {
  invite: tx('一緒に動かないか。', 'Want to work together?'),
  refuse: tx('今はやめておく。', 'Not now.'),
  rescued: tx('……助かった。', '...Thanks. I owe you.'),
}

/** 実績30件（PDF A章の案） */
export const ACHIEVEMENTS: { id: string; name: Tx; how: Tx }[] = [
  ['A01', '初陣', 'First Blood', '初めて競技を通過', 'Pass a competition'],
  ['A02', '先頭', 'Front Runner', '第1競技で首位', 'Finish first in the first competition'],
  ['A03', '静止', 'Stillness', '違反ゼロで第1競技を完走', 'Finish the first competition without a violation'],
  ['A04', '精密', 'Precision', 'L07で30点', 'Score 30 in L07'],
  ['A05', '一心', 'One Mind', 'L13で初回から3連続成功', 'Succeed 3 times in a row from the start in L13'],
  ['A06', '記憶', 'Total Recall', '記憶の部屋で10問正解', 'Find all 10 changes in the Memory Room'],
  ['A07', '手を貸す', 'A Helping Hand', '初めて救助する', 'Help someone for the first time'],
  ['A08', '盟友', 'Sworn Ally', '同盟を結ぶ', 'Form an alliance'],
  ['A09', '約束', 'Promise Kept', '約束を守る', 'Keep a promise'],
  ['A10', '仲裁', 'Mediator', '対立を仲裁する', 'Settle a dispute'],
  ['A11', '訂正', 'Correction', '誤った噂を訂正する', 'Correct a false rumor'],
  ['A12', '絆', 'Bonds', '相互信頼70以上の相手が5人', 'Mutual trust 70+ with five people'],
  ['A13', '地下へ', 'Going Down', 'B1を初めて訪れる', 'Visit B1'],
  ['A14', '証拠', 'Evidence', '1周で証拠を3点集める', 'Collect 3 pieces of evidence in one run'],
  ['A15', '消灯後', 'After Lights Out', '夜の自由行動を使い切る', 'Use up a whole night of free time'],
  ['A16', '地図', 'Cartographer', '1周で通常階（6F〜B3）をすべて訪れる', 'Visit every regular floor (6F–B3) in one run'],
  ['A17', '無線', 'Radio Contact', '031と交信する', 'Talk with 031'],
  ['A18', '全景', 'Full Picture', '秘密の場所をすべて見つける', 'Find every secret place'],
  ['A19', '頂点', 'Summit', '初めて優勝する', 'Win for the first time'],
  ['A20', '孤高', 'Alone at the Top', '同盟なしで優勝', 'Win without an alliance'],
  ['A21', '境界', 'Borderline', 'LAST TERRITORYで優勝', 'Win LAST TERRITORY'],
  ['A22', '最後の床', 'Last Platform', '記録の輪で優勝', 'Win the Ring of Records'],
  ['A23', '延長', 'Overtime', '追加戦で勝つ', 'Win in an extra round'],
  ['A24', '夜明け', 'Daybreak', '仲間と脱出する', 'Escape with a companion'],
  ['A25', '邂逅', 'Encounters', '100人と出会う', 'Meet all 100 people'],
  ['A26', '挑戦', 'Challenger', '31種の競技をすべて見る', 'See all 31 competitions'],
  ['A27', '別の道', 'Other Paths', '結末を5種見る', 'Reach 5 endings'],
  ['A28', '深層', 'The Depths', '隠し結末を見る', 'Reach a hidden ending'],
  ['A29', '全記録', 'Complete Record', '25の結末をすべて見る', 'Reach all 25 endings'],
  ['A30', '日食', 'ECLIPSE', 'ほかの29実績をすべて達成', 'Earn the other 29 achievements'],
].map(([id, ja, en, hj, he]) => ({ id, name: tx(ja, en), how: tx(hj, he) }))

/** 英語の結末文（M01・04・08以外は仮訳） */
export const ENDING_EN: Record<string, { title: string; description: string; after: string }> = {
  M01: { title: 'LAST ONE', description: 'You win the final and take the reward without any other choice.', after: 'For the first time, your real name appears on the bank’s receipt record.' },
  M02: { title: 'The Lonely Victor', description: 'You win while everyone left at the final trusts you below 30, and choose to go home alone.', after: 'On the boat home, only the contact field stays blank.' },
  M03: { title: 'An Honorable Victory', description: 'You win, keep two or more promises without a breach, and report to their witness.', after: 'You speak of promises made outside the cameras.' },
  M04: { title: 'The End of a Promise', description: 'You win, having kept the request you accepted before anyone fell, and deliver the letter.', after: 'The sender’s number reaches an address beyond the island.' },
  M05: { title: 'Hollow Glory', description: 'You win and open the reward review record with Evidence 05.', after: 'You compare the winner prediction with your own result.' },
  M06: { title: 'The Door to Freedom', description: 'With the emergency map, you reach the outer exit alone.', after: 'You stand at a shoreline no radio can reach.' },
  M07: { title: 'Dawn with a Friend', description: 'A companion who trusts you 70 or more agrees, and you escape together.', after: 'On the boat you call each other by name instead of number.' },
  M08: { title: 'Everyone’s Decision', description: 'The stop vote passes and everyone leaves together.', after: 'As many doors as there are people left open at once.' },
  M09: { title: 'The Insider', description: 'You returned the lost item in B1 on the first night, heard the night staffer out, and leave with them.', after: 'At the last door the staffer removes their name tag too.' },
  M10: { title: 'The Vanished Participant', description: 'With Evidence 01 and 04, you ask 031 for an anonymous exit.', after: 'One more blank appears in the roster.' },
  M11: { title: 'The 31st Record', description: 'You compare Evidence 01, 02 and 04 and choose to reply to 031.', after: 'Two replies recorded at different times arrive.' },
  M12: { title: 'Origin of ECLIPSE', description: 'With Evidence 02 and 03, you finish reading the founding minutes.', after: 'You learn how a helper’s name was erased from the first tournament.' },
  M13: { title: 'Beneath the Mask', description: 'With Evidence 02, 03 and 04, after the fifth game, you show the organizer on 6F that the signatures match.', after: 'Founder, champion and former colleague: three titles become one.' },
  M14: { title: 'EVE', description: 'You open Evidence 05 and choose to replay the prediction in the research wing.', after: 'A predicted image that looks like you starts speaking first.' },
  M15: { title: 'Lost Memories', description: 'With Evidence 07, you inquire how you were invited.', after: 'You learn your past job and reason for coming were used in selection.' },
  M16: { title: 'The New Administrator', description: 'You win, all three predictions (rescue, sharing, alliance) matched you, and you accept succession on the roof.', after: 'You host the first broadcast of the next tournament.' },
  M17: { title: 'The Other Side', description: 'At 23:31 on day 3 you present Evidence 03 on your watch and accept the chief recorder’s offer.', after: 'A new name tag bears your number.' },
  M18: { title: 'Revolution', description: 'The stop vote passes; with the staffer’s consultation complete and Evidence 05, you choose reform.', after: 'The participants sign the next rules.' },
  M19: { title: 'The Last Experiment', description: 'With Evidence 05 and 09, you ask both 031s to stop the research.', after: 'For the first time a blank appears beyond the prediction screen.' },
  M20: { title: 'Exposure to the World', description: 'With Evidence 02, 03 and 05, you choose to expose the organization.', after: 'News shows the facility from outside for the first time.' },
  M21: { title: 'PROJECT 31', description: 'With Evidence 04, 06 and 08, you match the transfer ledger with the identity records.', after: 'You learn of the return procedure in another building and that behavior records are kept.' },
  M22: { title: 'The Other Me', description: 'With Evidence 05, 07 and 09, you talk with a prototype of a personality.', after: 'You watch someone with the same memories choose a different wish.' },
  M23: { title: 'Tournament Zero', description: 'With Evidence 03 and 08, you play footage older than the first tournament.', after: 'You see the first experiment, where no one was ranked.' },
  M24: { title: 'Proof of Being Human', description: 'After reading Evidence 05, you act against the sealed extra prediction, check the result and leave your reason.', after: 'For the first time the reason field holds your own words.' },
  M25: { title: 'TRUE END', description: 'With every record and a signed companion, you choose to return the records together.', after: 'Everyone’s records go back to them, and the two voices of 031 choose different futures.' },
}
/** 隠し結末（実績A28） */
export const HIDDEN_ENDINGS = ['M19', 'M20', 'M21', 'M22', 'M23', 'M24', 'M25']
/** 優勝時の候補 */
export const WIN_ENDINGS = ['M01', 'M02', 'M03', 'M04', 'M05', 'M16']
/** 中止成立時の候補（R09） */
export const STOP_ENDINGS = ['M08', 'M18']
