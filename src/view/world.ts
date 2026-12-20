import * as THREE from 'three'
import { Game } from '../core/game'
import { PLAYER } from '../core/data'
import type { FullGame } from '../full/game'

type G = Game | FullGame

// 配色: 白黒・深紅・シルバー（S01〜S04 自作形状・自作マテリアル。外部素材なし）
export const C = { black: 0x0d0d11, ink: 0x1a1b22, white: 0xf1f1f3, crimson: 0xb3123a, silver: 0xa7abb3, dark: 0x2a2c34, go: 0x6fd6c4 }
export const OWNER = [C.crimson, C.white, C.silver, 0x4a4d57, C.go] // L30の4〜5人（色＋番号表示で識別）

type Mode = 'dorm' | 'L36' | 'L33' | 'L30' | 'L31' | 'hall' | 'bench'

class Figure {
  g = new THREE.Group(); body = new THREE.Group()
  legL: THREE.Mesh; legR: THREE.Mesh; armL: THREE.Mesh; armR: THREE.Mesh
  phase = 0; last = new THREE.Vector3(); fade = 1; gone = false
  mats: THREE.Material[] = []
  constructor(num: number, player: boolean) {
    const uni = new THREE.MeshStandardMaterial({ color: C.white, roughness: 0.7 })
    const dark = new THREE.MeshStandardMaterial({ color: C.black, roughness: 0.8 })
    const skin = new THREE.MeshStandardMaterial({ color: C.silver, roughness: 0.5, metalness: 0.2 })
    const accent = new THREE.MeshStandardMaterial({ color: player ? C.crimson : C.dark })
    const cv = document.createElement('canvas'); cv.width = cv.height = 128
    const x = cv.getContext('2d')!
    x.fillStyle = '#f1f1f3'; x.fillRect(0, 0, 128, 128)
    x.fillStyle = player ? '#b3123a' : '#0d0d11'; x.font = 'bold 64px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.fillText(String(num).padStart(3, '0'), 64, 68)
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace
    const chest = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })
    this.mats.push(uni, dark, skin, accent, chest)
    const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[]) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    const torso = box(0.46, 0.62, 0.26, [uni, uni, uni, uni, chest, chest]); torso.position.y = 1.12
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin); head.position.y = 1.58
    const band = box(0.48, 0.07, 0.28, accent); band.position.y = 0.86
    const leg = () => { const m = box(0.17, 0.8, 0.19, dark); m.geometry.translate(0, -0.4, 0); return m }
    const arm = () => { const m = box(0.12, 0.6, 0.14, uni); m.geometry.translate(0, -0.3, 0); return m }
    this.legL = leg(); this.legL.position.set(-0.12, 0.82, 0); this.legR = leg(); this.legR.position.set(0.12, 0.82, 0)
    this.armL = arm(); this.armL.position.set(-0.31, 1.4, 0); this.armR = arm(); this.armR.position.set(0.31, 1.4, 0)
    this.body.add(torso, head, band, this.legL, this.legR, this.armL, this.armR)
    this.g.add(this.body)
    for (const m of this.mats) { (m as THREE.MeshStandardMaterial).transparent = true }
  }
  /** S03: 歩行・停止・救助（膝つき）・転倒・退場 */
  pose(pos: THREE.Vector3, facing: number, state: 'idle' | 'walk' | 'kneel' | 'down' | 'out', dt: number) {
    const moved = pos.distanceTo(this.last)
    this.last.copy(pos); this.g.position.copy(pos); this.g.rotation.y = facing
    const walking = state === 'walk' || (state === 'idle' && moved > 0.002)
    if (walking) this.phase += Math.min(moved, 0.2) * 5.5
    const sw = walking ? Math.sin(this.phase) * 0.6 : 0
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw; this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8
    this.body.rotation.x = 0; this.body.position.y = 0
    if (state === 'kneel') { this.body.position.y = -0.35; this.legL.rotation.x = -1.2; this.armR.rotation.x = -1.0 }
    if (state === 'down') { this.body.rotation.x = -Math.PI / 2; this.body.position.y = 0.25 }
    if (state === 'out') this.fade = Math.max(0, this.fade - dt * 1.2); else this.fade = Math.min(1, this.fade + dt * 2)
    for (const m of this.mats) (m as THREE.MeshStandardMaterial).opacity = this.fade
    this.g.visible = this.fade > 0.01
  }
}

export class World {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam: THREE.PerspectiveCamera
  mode: Mode | null = null
  root = new THREE.Group(); figs = new Map<string, Figure>()
  clockHand?: THREE.Object3D; judge?: THREE.Object3D; lamp?: THREE.Mesh; lampMat?: THREE.MeshStandardMaterial; drones: THREE.Object3D[] = []
  tiles: THREE.Mesh[] = []; needle?: THREE.Object3D; t = 0
  frames: number[] = []
  constructor(public host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    host.appendChild(this.renderer.domElement)
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.1, 600)
    this.scene.add(this.root)
    const hemi = new THREE.HemisphereLight(0xffffff, 0x222228, 1.6); this.scene.add(hemi)
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(6, 20, -8); this.scene.add(sun)
    this.resize(); addEventListener('resize', () => this.resize())
  }
  resize() {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight
    this.renderer.setSize(w, h); this.cam.aspect = w / h; this.cam.fov = w < h ? 75 : 60; this.cam.updateProjectionMatrix()
  }
  private clear() {
    this.root.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
    this.root.clear(); this.figs.clear(); this.drones = []; this.tiles = []; this.clockHand = this.judge = this.lamp = this.needle = undefined
  }
  private mesh(geo: THREE.BufferGeometry, color: number, opts: THREE.MeshStandardMaterialParameters = {}) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts })); this.root.add(m); return m
  }
  private fig(id: string, num: number) { let f = this.figs.get(id); if (!f) { f = new Figure(num, id === PLAYER); this.figs.set(id, f); this.root.add(f.g) } return f }

  setMode(mode: Mode, g?: G) {
    if (this.mode === mode) return
    this.clear(); this.mode = mode
    const s = this.scene
    if (mode === 'dorm') {
      s.background = new THREE.Color(C.ink); s.fog = new THREE.Fog(C.ink, 14, 40)
      this.mesh(new THREE.BoxGeometry(24, 0.1, 10), C.dark).position.y = -0.05
      const wall = (x: number, z: number, w: number, d: number) => { this.mesh(new THREE.BoxGeometry(w, 3.4, d), C.white).position.set(x, 1.7, z) }
      wall(0, -5, 24, 0.2); wall(0, 5, 24, 0.2); wall(-12, 0, 0.2, 10); wall(12, 0, 0.2, 10)
      for (let i = 0; i < 6; i++) { // 2段ベッドとロッカー（S01）
        const x = -10 + i * 4
        const bed = this.mesh(new THREE.BoxGeometry(2, 0.3, 0.9), C.silver); bed.position.set(x, 0.5, -4.2)
        const top = this.mesh(new THREE.BoxGeometry(2, 0.3, 0.9), C.silver); top.position.set(x, 1.8, -4.2)
        for (const dx of [-0.95, 0.95]) this.mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), C.black).position.set(x + dx, 1.1, -3.8)
        this.mesh(new THREE.BoxGeometry(0.8, 2, 0.5), C.silver, { metalness: 0.6, roughness: 0.3 }).position.set(x + 1.6, 1, 4.6)
        this.mesh(new THREE.BoxGeometry(2.6, 0.05, 0.6), C.white, { emissive: 0xffffff, emissiveIntensity: 0.6 }).position.set(x, 3.38, 0)
      }
      const door = this.mesh(new THREE.BoxGeometry(0.1, 2.4, 1.4), C.crimson); door.position.set(11.85, 1.2, 0)
      this.mesh(new THREE.BoxGeometry(0.5, 0.15, 0.1), C.black).position.set(-11.85, 1.3, 2) // 投函口
      this.cam.position.set(0, 1.7, 4.6); this.cam.lookAt(0, 2.3, -3)
    }
    if (mode === 'L36' || mode === 'bench') {
      // 人工の空（帯状のグラデーション）・独自の巨大時計と機械式審判・巡回ドローン（D01）
      s.background = new THREE.Color(0x8d93a0); s.fog = new THREE.Fog(0x8d93a0, 60, 230)
      const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; void main(){ float h=normalize(p).y; float band=step(0.5,fract(h*24.))*0.03; vec3 c=mix(vec3(.75,.77,.8),vec3(.42,.45,.52),clamp(h*1.6,0.,1.))+band; gl_FragColor=vec4(c,1.); }',
      }))
      this.root.add(sky)
      this.mesh(new THREE.BoxGeometry(22, 0.1, 175), 0xc9c6bd).position.set(0, -0.05, 75)
      for (let k = -5; k <= 6; k++) this.mesh(new THREE.BoxGeometry(0.04, 0.02, 150), C.white).position.set((k - 0.5) * 1.4, 0.01, 75)
      this.mesh(new THREE.BoxGeometry(18, 0.03, 0.4), C.black).position.set(0, 0.02, 0)
      this.mesh(new THREE.BoxGeometry(18, 0.03, 0.6), C.crimson).position.set(0, 0.02, 150)
      const tower = this.mesh(new THREE.BoxGeometry(6, 26, 3), C.white); tower.position.set(0, 13, 166)
      const face = this.mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.4, 48), C.black); face.rotation.x = Math.PI / 2; face.position.set(0, 18, 164.3)
      for (let i = 0; i < 12; i++) { const tk = this.mesh(new THREE.BoxGeometry(0.25, 0.8, 0.1), C.silver); const a = i / 12 * Math.PI * 2; tk.position.set(Math.sin(a) * 3.6, 18 + Math.cos(a) * 3.6, 164.05); tk.rotation.z = -a }
      const hand = new THREE.Group(); const hm = this.mesh(new THREE.BoxGeometry(0.3, 3.4, 0.1), C.crimson); hm.position.y = 1.5; this.root.remove(hm); hand.add(hm); hand.position.set(0, 18, 164); this.root.add(hand); this.clockHand = hand
      this.lampMat = new THREE.MeshStandardMaterial({ color: C.go, emissive: C.go, emissiveIntensity: 1 })
      this.lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.3, 32), this.lampMat); this.lamp.rotation.x = Math.PI / 2; this.lamp.position.set(0, 9, 164.2); this.root.add(this.lamp)
      const judge = new THREE.Group()
      const jh = new THREE.Mesh(new THREE.SphereGeometry(1.8, 24, 16), new THREE.MeshStandardMaterial({ color: C.silver, metalness: 0.7, roughness: 0.3 }))
      const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.3, 24), new THREE.MeshStandardMaterial({ color: C.crimson, emissive: C.crimson, emissiveIntensity: 1.5 }))
      eye.rotation.x = Math.PI / 2; eye.position.z = -1.7
      judge.add(jh, eye); judge.position.set(0, 28, 166); this.root.add(judge); this.judge = judge
      for (let i = 0; i < 3; i++) {
        const d = new THREE.Group()
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.15, 20), new THREE.MeshStandardMaterial({ color: C.black }))
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.12), new THREE.MeshStandardMaterial({ color: C.crimson, emissive: C.crimson }))
        led.position.y = -0.12; d.add(disc, led); this.root.add(d); this.drones.push(d)
      }
    }
    if (mode === 'L33') {
      s.background = new THREE.Color(C.ink); s.fog = null
      this.mesh(new THREE.BoxGeometry(20, 0.1, 14), C.dark).position.set(0, -0.05, 0)
      this.mesh(new THREE.BoxGeometry(20, 8, 0.2), C.white).position.set(0, 4, -6)
      const dial = this.mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.2, 48, 1, false, -Math.PI / 2, Math.PI), C.black); dial.rotation.x = Math.PI / 2; dial.position.set(0, 4.2, -5.8)
      const center = this.mesh(new THREE.BoxGeometry(0.16, 1.0, 0.06), C.crimson); center.position.set(0, 6.9, -5.65)
      for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; const tk = this.mesh(new THREE.BoxGeometry(0.06, 0.45, 0.05), C.silver); tk.position.set(Math.sin(a) * 2.9, 4.2 + Math.cos(a) * 2.9, -5.65); tk.rotation.z = -a }
      const nd = new THREE.Group(); const nm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.9, 0.06), new THREE.MeshStandardMaterial({ color: C.white, emissive: 0xffffff, emissiveIntensity: 0.4 })); nm.position.y = 1.45; nd.add(nm); nd.position.set(0, 4.2, -5.55); this.root.add(nd); this.needle = nd
      for (let k = 0; k < 3; k++) { const x = (k - 1) * 6; this.mesh(new THREE.BoxGeometry(4.6, 1, 1), C.silver, { metalness: 0.5 }).position.set(x, 0.5, -1.5) }
      this.cam.position.set(0, 4.5, 9); this.cam.lookAt(0, 2.8, -3)
    }
    if (mode === 'L30') {
      s.background = new THREE.Color(C.ink); s.fog = null
      this.mesh(new THREE.BoxGeometry(17, 0.2, 17), C.black).position.set(7, -0.15, 7)
      for (let c = 0; c < 49; c++) {
        const t = this.mesh(new THREE.BoxGeometry(1.9, 0.1, 1.9), C.dark); t.position.set((c % 7) * 2 + 1, 0, Math.floor(c / 7) * 2 + 1); this.tiles.push(t)
      }
      this.cam.position.set(7, 15, -6.5); this.cam.lookAt(7, 0, 7.5)
    }
    if (mode === 'hall') {
      // 本編の競技場（2D表示の背景）。白い壁と深紅の帯、参加者が並ぶ
      s.background = new THREE.Color(C.ink); s.fog = new THREE.Fog(C.ink, 18, 50)
      this.mesh(new THREE.BoxGeometry(30, 0.1, 20), C.dark).position.set(0, -0.05, 0)
      this.mesh(new THREE.BoxGeometry(30, 9, 0.2), C.white).position.set(0, 4.5, -9)
      this.mesh(new THREE.BoxGeometry(30, 0.4, 0.25), C.crimson).position.set(0, 7.2, -8.85)
      for (let i = 0; i < 5; i++) this.mesh(new THREE.BoxGeometry(4, 0.05, 0.8), C.white, { emissive: 0xffffff, emissiveIntensity: 0.6 }).position.set((i - 2) * 6, 8.9, -2)
      this.cam.position.set(0, 3.2, 9); this.cam.lookAt(0, 1.6, -4)
    }
    if (mode === 'L31') {
      // 記録の輪: 8区画の円形台（D03）
      s.background = new THREE.Color(C.black); s.fog = null
      this.mesh(new THREE.CylinderGeometry(6.2, 6.2, 0.2, 64), C.ink).position.set(7, -0.15, 7)
      for (let k = 0; k < 8; k++) {
        const P = [[0, 4], [2.8, 2.8], [4, 0], [2.8, -2.8], [0, -4], [-2.8, -2.8], [-4, 0], [-2.8, 2.8]][k]
        const t = this.mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.25, 32), C.dark); t.position.set(7 + P[0], 0, 7 + P[1]); this.tiles.push(t)
      }
      this.mesh(new THREE.CylinderGeometry(0.6, 0.6, 3, 24), C.crimson, { emissive: C.crimson, emissiveIntensity: 0.4 }).position.set(7, 1.5, 7)
      this.cam.position.set(7, 13, -4.5); this.cam.lookAt(7, 0, 7.5)
    }
    if (g) this.update(g, 0)
  }

  /** 状態の描画。core の値は読むだけ。 */
  update(g: G, dt: number) {
    this.t += dt
    const st = g.stage
    const facing = 0
    if (this.mode === 'dorm') {
      const ids = g.order()
      ids.forEach((id, k) => {
        const f = this.fig(id, g.numOf(id))
        const row = ids.length > 11 ? Math.floor(k / 10) : 0, col = ids.length > 11 ? k % 10 : k, cols = ids.length > 11 ? Math.min(10, ids.length) : ids.length
        const p = new THREE.Vector3((col - (cols - 1) / 2) * 1.05, 0, -1.2 - (ids.length > 11 ? row * 1.1 : (k % 2) * 0.5))
        f.pose(p, Math.atan2(this.cam.position.x - p.x, this.cam.position.z - p.z), 'idle', dt)
      })
      for (const [id, f] of this.figs) if (!g.actor(id).alive) f.pose(f.last, 0, 'out', dt)
    }
    if (this.mode === 'L36' && st?.id === 'L36') {
      const sig = Game.l36Signal(st.ms)
      const red = sig.red
      this.lampMat!.color.setHex(red ? C.crimson : C.go); this.lampMat!.emissive.setHex(red ? C.crimson : C.go)
      this.lamp!.scale.set(red ? 0.7 : 1, 1, red ? 0.7 : 1)
      this.clockHand!.rotation.z = -((st.ms % 10000) / 10000) * Math.PI * 2
      this.judge!.rotation.y += ((red ? 0 : Math.PI) - this.judge!.rotation.y) * Math.min(1, dt * 6)
      this.drones.forEach((d, i) => { const a = this.t * 0.25 + i * 2.1; d.position.set(Math.sin(a) * 8, 7 + Math.sin(this.t + i), 40 + i * 40 + Math.cos(a) * 10) })
      for (const id of Object.keys(st.actors)) {
        const a = st.actors[id], f = this.fig(id, g.numOf(id))
        const alive = g.actor(id).alive
        let state: 'idle' | 'walk' | 'kneel' | 'down' | 'out' = 'idle'
        if (!alive && g.s.phase !== 'L36') state = 'out'
        else if (id === g.sc.fallen && a.lockUntil > st.ms) state = 'down'
        else if (id === PLAYER && a.lockUntil > st.ms) state = 'kneel'
        f.pose(new THREE.Vector3(a.x / 1000, 0, a.z / 1000), facing, state, dt)
      }
      const me = st.actors[PLAYER] && g.actor(PLAYER).alive ? st.actors[PLAYER] : this.leader(g)
      const tx = me.x / 1000, tz = me.z / 1000
      this.cam.position.lerp(new THREE.Vector3(tx * 0.6, 3.2, tz - 6.5), Math.min(1, dt * 5 + (dt === 0 ? 1 : 0)))
      this.cam.lookAt(tx * 0.6, 1.4, tz + 8)
    }
    if (this.mode === 'L33' && st?.id === 'L33') {
      const b = Math.min(4, Math.floor(st.ms / 36000)), w = Game.l33Beat(b)
      const u = Math.max(0, Math.min(1, (st.ms - w.open) / (w.close - w.open)))
      this.needle!.rotation.z = (0.5 - u) * Math.PI
      const teams: string[][] = st.teams
      teams.forEach((tm, k) => tm.forEach((id, j) => {
        const f = this.fig(id, g.numOf(id))
        const pressed = st.presses[id][b] !== null && st.presses[id][b] <= st.ms
        f.pose(new THREE.Vector3((k - 1) * 6 + (j - (tm.length - 1) / 2) * 1.3, 0, -0.4), Math.PI, 'idle', dt)
        f.armR.rotation.x = pressed ? -1.3 : 0
      }))
      for (const [id, f] of this.figs) if (!g.actor(id).alive && g.s.phase !== 'L33') f.pose(f.last, Math.PI, 'out', dt)
    }
    if (this.mode === 'L30' && st?.id === 'L30') {
      const ids = g.order(false).filter(id => st.actors[id])
      const colorOf = new Map(g.order(false).filter(id => st.actors[id]).sort((a, b) => g.numOf(a) - g.numOf(b)).map((id, k) => [id, OWNER[k % OWNER.length]]))
      st.grid.forEach((o: string | null, c: number) => {
        const m = this.tiles[c].material as THREE.MeshStandardMaterial
        m.color.setHex(o ? colorOf.get(o)! : C.dark)
      })
      for (const id of ids) {
        const a = st.actors[id], f = this.fig(id, g.numOf(id))
        const dir = a.dir >= 0 ? (a.dir / 16) * Math.PI * 2 : f.g.rotation.y
        f.pose(new THREE.Vector3(a.x / 1000, 0.05, a.z / 1000), dir, g.actor(id).alive ? 'idle' : 'out', dt)
      }
    }
    if (this.mode === 'hall' && st) {
      const ids: string[] = (st.ids ?? g.order()).filter((id: string) => g.actor(id).alive)
      ids.forEach((id, k) => {
        const f = this.fig(id, g.numOf(id)), row = Math.floor(k / 10), col = k % 10
        const p = new THREE.Vector3((col - 4.5) * 1.3, 0, -2 - row * 1.6)
        f.pose(p, Math.atan2(this.cam.position.x - p.x, this.cam.position.z - p.z), 'idle', dt)
      })
      for (const [id, f] of this.figs) if (!g.actor(id).alive) f.pose(f.last, 0, 'out', dt)
    }
    if (this.mode === 'L31' && st?.id === 'L31') {
      const me = st.at[PLAYER], dest = st.dest?.[PLAYER]
      this.tiles.forEach((t, k) => (t.material as THREE.MeshStandardMaterial).color.setHex(k === dest ? C.go : k === me && g.actor(PLAYER).alive ? C.crimson : C.dark))
      const ids = g.order(false).filter(id => st.actors[id]), slot: Record<number, number> = {}
      for (const id of ids) {
        const a = st.actors[id], f = this.fig(id, g.numOf(id)), j = (slot[st.at[id]] = (slot[st.at[id]] ?? 0) + 1) - 1
        f.pose(new THREE.Vector3(a.x / 1000 + (j % 2 ? 0.5 : -0.5) * (j ? 1 : 0), 0.13, a.z / 1000 + Math.floor(j / 2) * 0.5), Math.PI, g.actor(id).alive ? 'idle' : 'out', dt)
      }
    }
  }
  leader(g: G) { const st = g.stage; const ids = g.order().filter(i => st.actors[i]); ids.sort((a, b) => st.actors[b].z - st.actors[a].z); return st.actors[ids[0]] }
  render() { this.renderer.render(this.scene, this.cam) }

  /** R14〜R16 用の負荷計測（デバッグビルドのみ）。N人を走らせ平均FPSと下位1%を返す。 */
  bench(n: number, seconds: number, done: (r: { n: number; avg: number; low1: number; frames: number }) => void) {
    this.setMode('bench')
    const figs = Array.from({ length: n }, (_, i) => this.fig('B' + i, i + 1))
    const times: number[] = []
    let last = performance.now(); const start = last
    const loop = () => {
      const now = performance.now(), dt = (now - last) / 1000; last = now
      times.push(dt)
      figs.forEach((f, i) => f.pose(new THREE.Vector3((i % 15 - 7) * 1.2, 0, ((now - start) / 1000 * 2 + Math.floor(i / 15) * 2) % 150), 0, 'walk', dt))
      this.clockHand!.rotation.z -= dt
      this.cam.position.set(0, 4, ((now - start) / 1000 * 2) % 150 - 7); this.cam.lookAt(0, 1, ((now - start) / 1000 * 2) % 150 + 8)
      this.render()
      if (now - start < seconds * 1000) requestAnimationFrame(loop)
      else {
        const fps = times.slice(5).map(t => 1 / Math.max(t, 1e-4)).sort((a, b) => a - b)
        done({ n, avg: +(fps.length / times.slice(5).reduce((a, b) => a + b, 0)).toFixed(1), low1: +fps[Math.floor(fps.length * 0.01)].toFixed(1), frames: fps.length })
      }
    }
    requestAnimationFrame(loop)
  }
}
