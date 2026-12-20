import { STEP } from './game'

/**
 * 実時間→固定ステップ数の変換。描画フレームの間隔と乱数・判定を結び付けない。
 * 停止中は時計を進めず、復帰時に停止時間を取り戻さない（B05）。長い空白は maxCatchUp で打ち切る。
 */
export class Driver {
  acc = 0
  paused = false
  speed = 1
  constructor(public maxCatchUp = 250) {}
  pause() { this.paused = true; this.acc = 0 }
  resume() { this.paused = false; this.acc = 0 }
  /** 実時間 realMs 経過後に進めるステップ数 */
  advance(realMs: number): number {
    if (this.paused || realMs <= 0) return 0
    this.acc += Math.min(realMs, this.maxCatchUp) * this.speed
    const n = Math.floor(this.acc / STEP)
    this.acc -= n * STEP
    return n
  }
  /** 次のステップ内での入力位置（0..STEP-1 ms）。入力時刻のms精度に使う。 */
  sub(): number { return Math.max(0, Math.min(STEP - 1, Math.floor(this.acc / Math.max(1, this.speed)))) }
}
