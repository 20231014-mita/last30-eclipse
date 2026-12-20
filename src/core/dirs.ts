// 16方向の単位ベクトル×1000（整数で固定し、端末差の出る三角関数を判定に使わない）。0=前(+z)、4=右(+x)。
export const UX = [0, 383, 707, 924, 1000, 924, 707, 383, 0, -383, -707, -924, -1000, -924, -707, -383]
export const UZ = [1000, 924, 707, 383, 0, -383, -707, -924, -1000, -924, -707, -383, 0, 383, 707, 924]
export const NONE = -1

/** キーボード（WASD/矢印）の押下集合を方向番号へ。B16: タッチと同じ番号体系を使う。 */
export function dirFromKeys(up: boolean, down: boolean, left: boolean, right: boolean): number {
  const x = (right ? 1 : 0) - (left ? 1 : 0)
  const z = (up ? 1 : 0) - (down ? 1 : 0)
  if (!x && !z) return NONE
  return dirFromVector(x, z, 1)
}

/** スティック（x右+、z前+）を16方向へ量子化。半径の deadZone 未満は停止。速度は常に最大（R03: 最大2m/s）。 */
export function dirFromVector(x: number, z: number, deadZone = 0.25): number {
  const len = Math.hypot(x, z)
  if (len < deadZone || len === 0) return NONE
  const a = Math.atan2(x, z) // 0=前、時計回り
  return ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16
}
