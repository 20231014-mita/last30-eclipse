// 32ビットLCG（docs/architecture.md）: state=(1664525×state+1013904223) mod 2^32、値はstate/2^32
export function lcgNext(s: number): number {
  return (Math.imul(1664525, s >>> 0) + 1013904223) >>> 0
}

export class Rng {
  s: number
  constructor(seed: number) { this.s = seed >>> 0 }
  next(): number { this.s = lcgNext(this.s); return this.s / 4294967296 }
  /** 閉区間 [a, b] の整数一様 */
  int(a: number, b: number): number { return a + Math.floor(this.next() * (b - a + 1)) }
  shuffle<T>(arr: T[]): T[] {
    const a = arr.slice()
    for (let i = a.length - 1; i > 0; i--) { const j = this.int(0, i); [a[i], a[j]] = [a[j], a[i]] }
    return a
  }
}
