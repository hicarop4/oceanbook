import * as THREE from 'three'
import type { Focus } from '../book/book'

const FOV = 32
const HALF = Math.tan(THREE.MathUtils.degToRad(FOV) / 2)
const MIN_ZOOM = 0.72
const MAX_ZOOM = 5
/** Altura do olhar sobre a página, no plano do suporte. */
const EYE_LINE = 0.05

/** Faixas da tela, em pixels, cobertas por painéis. */
export interface Inset {
  left: number
  right: number
  bottom: number
}

/** A cabeça de quem lê: enquadra o livro, aproxima, passeia pela página e respira. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60)
  /** Distância até a página em foco. */
  distance = 5
  private zoomGoal = 1
  private zoom = 1
  private readonly panGoal = new THREE.Vector2()
  private readonly pan = new THREE.Vector2()
  private readonly focus: Focus = { x: 0, y: 0, width: 2, height: 2 }
  private framed = false
  private fill = 0.84
  private inset: Inset = { left: 0, right: 0, bottom: 0 }
  private readonly insetNow: Inset = { left: 0, right: 0, bottom: 0 }
  private readonly pointer = new THREE.Vector2()
  private readonly sway = new THREE.Vector2()
  private size = { width: 1, height: 1 }

  /** `easel`: suporte em que o livro está; o enquadramento é medido no plano dele. */
  constructor(private readonly easel: THREE.Object3D) {
    addEventListener('pointermove', (e) => this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1))
  }

  get zoomLevel(): number {
    return this.zoomGoal
  }

  /** Pixels de tela por unidade da cena, no zoom para onde a câmera está indo. */
  get pixelsPerUnit(): number {
    return (this.size.height / (2 * HALF * this.distance)) * (this.zoomGoal / this.zoom)
  }

  resize(width: number, height: number): void {
    this.size = { width, height }
    this.camera.aspect = width / height
  }

  /** Espaço da tela ocupado por painéis; o livro se ajeita no que sobra. */
  setInset(inset: Inset): void {
    this.inset = inset
    // Antes do primeiro livro não há o que deslizar: já nasce no lugar.
    if (!this.framed) Object.assign(this.insetNow, inset)
  }

  reset(): void {
    this.zoomGoal = 1
    this.center()
  }

  center(): void {
    this.panGoal.set(0, 0)
  }

  /** Aproxima mantendo parado o ponto sob o cursor. */
  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const before = this.zoomGoal
    this.zoomGoal = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, before * factor))
    if (clientX !== undefined && clientY !== undefined && this.zoomGoal > 1) {
      const { x, y } = this.toPlane(clientX, clientY)
      const keep = 1 - before / this.zoomGoal
      this.panGoal.x += x * keep
      this.panGoal.y += y * keep
    }
    this.clampPan()
  }

  panBy(dx: number, dy: number): void {
    const scale = this.unitsPerPixel()
    this.panGoal.x -= dx * scale
    this.panGoal.y -= dy * scale
    this.clampPan()
  }

  ray(clientX: number, clientY: number, canvas: HTMLElement): THREE.Ray {
    const rect = canvas.getBoundingClientRect()
    const at = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
    const caster = new THREE.Raycaster()
    caster.setFromCamera(at, this.camera)
    return caster.ray
  }

  /** `goal`: região do livro a enquadrar. `still` desliga o balanço. */
  update(dt: number, time: number, goal: Focus | null, still: boolean): void {
    const { camera, focus } = this
    const ease = 1 - Math.exp(-dt * 5.5)
    if (goal) {
      const pull = this.framed ? 1 - Math.exp(-dt * 3.2) : 1
      for (const key of ['x', 'y', 'width', 'height'] as const) focus[key] += (goal[key] - focus[key]) * pull
      this.framed = true
    }
    this.zoom += (this.zoomGoal - this.zoom) * ease
    this.pan.lerp(this.panGoal, ease)
    for (const edge of ['left', 'right', 'bottom'] as const) this.insetNow[edge] += (this.inset[edge] - this.insetNow[edge]) * ease * 0.6

    // Olhar que acompanha o ponteiro, mais uma respiração lenta.
    const calm = still ? 0 : 1 / Math.max(1, this.zoom)
    this.sway.lerp(this.pointer, 1 - Math.exp(-dt * 1.8))
    const swayX = (this.sway.x * 0.2 + Math.sin(time * 0.23) * 0.035) * calm
    const swayY = (-this.sway.y * 0.09 + Math.sin(time * 0.31) * 0.02) * calm

    const free = this.freeArea()
    const aspect = free.width / free.height
    const share = free.height / this.size.height
    // Um livro estreito passa entre os botões dos cantos, então pode ocupar quase toda a altura.
    const slim = focus.width / focus.height < aspect * 0.62
    this.fill += ((aspect < 1 ? 0.95 : slim ? 0.91 : 0.84) - this.fill) * ease
    const fill = this.zoom * this.fill
    this.distance =
      Math.max(focus.height / (2 * HALF * share * fill), focus.width / (2 * HALF * share * aspect * Math.min(this.zoom * 0.94, fill * 1.12))) + 0.18

    const at = this.target()
    // De perto a câmera fica de frente para a página; de longe, na altura de quem está sentado.
    const pitch = THREE.MathUtils.lerp(5.5, 15, THREE.MathUtils.smoothstep(this.zoom, 1, 2.2))
    const elevation = THREE.MathUtils.degToRad(pitch)
    camera.position.set(at.x + swayX, at.y + Math.sin(elevation) * this.distance + swayY, at.z + Math.cos(elevation) * this.distance)
    camera.lookAt(at)

    const { width, height } = this.size
    camera.setViewOffset(width, height, (this.insetNow.right - this.insetNow.left) / 2, this.insetNow.bottom / 2 - height * 0.012, width, height)
    camera.updateMatrixWorld()
  }

  /** Ponto observado, no mundo. */
  private target(): THREE.Vector3 {
    this.easel.updateMatrixWorld()
    return this.easel.localToWorld(new THREE.Vector3(this.focus.x + this.pan.x, EYE_LINE, this.focus.y + this.pan.y))
  }

  private freeArea() {
    const { left, right, bottom } = this.insetNow
    return { left, width: Math.max(200, this.size.width - left - right), height: Math.max(200, this.size.height - bottom) }
  }

  private unitsPerPixel(): number {
    return (2 * HALF * this.camera.position.distanceTo(this.target())) / this.size.height
  }

  /** Distância do centro do foco até um ponto da tela, no plano do livro. */
  private toPlane(clientX: number, clientY: number): { x: number; y: number } {
    const scale = this.unitsPerPixel()
    const free = this.freeArea()
    return { x: (clientX - free.left - free.width / 2) * scale, y: (clientY - free.height / 2) * scale }
  }

  private clampPan(): void {
    const room = Math.max(0, 1 - 0.8 / this.zoomGoal)
    const x = (this.focus.width / 2) * room
    const y = (this.focus.height / 2) * room
    this.panGoal.x = THREE.MathUtils.clamp(this.panGoal.x, -x, x)
    this.panGoal.y = THREE.MathUtils.clamp(this.panGoal.y, -y, y)
  }
}
