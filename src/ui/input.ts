import { NONE, dirFromKeys, dirFromVector } from '../core/dirs'

/** キーボードとタッチを同じ「方向番号」「合図」入力へ変換（docs/architecture.md の ui 層）。 */
export class Input {
  keys = new Set<string>(); stickDir = NONE; dir = NONE
  onDir: (d: number) => void = () => {}
  onPress: () => void = () => {}
  onPause: () => void = () => {}
  onFF: () => void = () => {}
  enabled = false
  private stickId: number | null = null

  constructor(zone: HTMLElement, knob: HTMLElement, act: HTMLElement) {
    const map: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' }
    addEventListener('keydown', e => {
      if (e.repeat && !map[e.code]) return
      if (e.code === 'Escape' || e.code === 'KeyP') { this.onPause(); return }
      if (!this.enabled) return
      if (map[e.code]) { this.keys.add(map[e.code]); this.update(); e.preventDefault() }
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { this.onPress(); e.preventDefault() }
      if (e.code === 'KeyF') this.onFF()
    })
    addEventListener('keyup', e => { if (map[e.code]) { this.keys.delete(map[e.code]); this.update() } })
    addEventListener('blur', () => this.releaseAll())
    const R = 55
    let ox = 0, oy = 0
    zone.addEventListener('pointerdown', e => {
      if (!this.enabled || this.stickId !== null) return // 2本目の指は無視（誤操作防止）
      this.stickId = e.pointerId; zone.setPointerCapture(e.pointerId)
      const b = (knob.parentElement as HTMLElement).getBoundingClientRect(); ox = b.left + b.width / 2; oy = b.top + b.height / 2
      move(e)
    })
    const move = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return
      let x = (e.clientX - ox) / R, y = (e.clientY - oy) / R
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l }
      knob.style.transform = `translate(${x * 40}px,${y * 40}px)`
      this.stickDir = dirFromVector(x, -y, 0.3); this.update()
    }
    zone.addEventListener('pointermove', move)
    const up = (e: PointerEvent) => { if (e.pointerId !== this.stickId) return; this.stickId = null; knob.style.transform = ''; this.stickDir = NONE; this.update() }
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up)
    act.addEventListener('pointerdown', e => { e.preventDefault(); if (this.enabled) this.onPress() })
  }
  releaseAll() { this.keys.clear(); this.stickDir = NONE; this.update() }
  update() {
    const k = this.keys
    const d = this.stickDir !== NONE ? this.stickDir : dirFromKeys(k.has('u'), k.has('d'), k.has('l'), k.has('r'))
    if (d !== this.dir) { this.dir = d; this.onDir(d) }
  }
}
