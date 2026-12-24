import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { Book } from '../book/book'
import { blendDaylight, cloneDaylight, HOURS, type Daylight, type Hour } from './daylight'
import { OPENING, Room } from './room'
import { CALM, drift, type Weather } from './weather'
import { WindowView } from './window-view'
import { woodTextures } from './wood'

const TILT = THREE.MathUtils.degToRad(70)
const FOV = 32
const LEDGE = { y: 0.17, z: 0.5 }
const MAX_ZOOM = 5

/** Faixas da tela, em pixels, cobertas por painéis. */
export interface Inset {
  left: number
  right: number
  bottom: number
}

export interface StageOptions {
  /** Sem balanço de câmera nem partículas, para quem prefere menos movimento. */
  still: boolean
}

/** Câmera, luzes e suporte: tudo o que cerca o livro. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly weather: Weather = { ...CALM }
  /** Força da luminária, 0..1; `null` acompanha a hora do dia. */
  lamp: number | null = null
  still: boolean
  onFrame: (dt: number) => void = () => {}

  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60)
  private readonly composer: EffectComposer
  private readonly bloom: UnrealBloomPass
  private readonly view = new WindowView(OPENING)
  private readonly room = new Room()
  private readonly easel = new THREE.Group()
  private readonly easelParts: { back: THREE.Mesh; ledge: THREE.Mesh; lip: THREE.Mesh }
  private readonly key: THREE.SpotLight
  private readonly beam: THREE.DirectionalLight
  private readonly ambient: THREE.HemisphereLight
  private readonly pmrem: THREE.PMREMGenerator
  private readonly surroundings = new Surroundings()
  private environment: THREE.WebGLRenderTarget | null = null
  private environmentAge = Infinity

  private weatherGoal: Weather = { ...CALM }
  private light: Daylight = cloneDaylight(HOURS.tarde)
  private hour: Hour = 'tarde'
  private lampLevel = HOURS.tarde.lamp
  private book: Book | null = null
  private side: 'both' | 'left' | 'right' = 'both'
  private readonly paperColor = new THREE.Color('#ffffff')
  private zoomGoal = 1
  private zoom = 1
  private readonly panGoal = new THREE.Vector2()
  private readonly pan = new THREE.Vector2()
  private readonly focus = { x: 0, y: 0, width: 2, height: 2 }
  private focusReady = false
  private fill = 0.84
  private inset: Inset = { left: 0, right: 0, bottom: 0 }
  private readonly insetNow: Inset = { left: 0, right: 0, bottom: 0 }
  private readonly pointer = new THREE.Vector2()
  private readonly sway = new THREE.Vector2()
  private time = 0
  private last = 0
  private size = { width: 1, height: 1 }
  private readonly pace = { frames: 0, elapsed: 0, ratio: 1 }

  constructor(canvas: HTMLCanvasElement, options: StageOptions) {
    this.still = options.still
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.pmrem = new THREE.PMREMGenerator(this.renderer)

    this.key = new THREE.SpotLight('#ffffff', 60, 0, 0.46, 0.75, 2)
    this.key.position.set(-2.7, 5, 4.9)
    this.key.target.position.set(0.1, 1, 0)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.camera.near = 2
    this.key.shadow.camera.far = 14
    this.key.shadow.bias = -0.0004
    this.key.shadow.normalBias = 0.012
    this.key.shadow.radius = 5

    this.beam = new THREE.DirectionalLight('#ffffff', 2)
    this.beam.castShadow = true
    this.beam.shadow.mapSize.set(2048, 2048)
    Object.assign(this.beam.shadow.camera, { left: -6.5, right: 6.5, top: 5.5, bottom: -4, near: 0.5, far: 24 })
    this.beam.shadow.bias = -0.0006
    this.beam.shadow.normalBias = 0.02
    this.beam.shadow.radius = 3
    this.beam.target.position.set(0, 0.8, 0)

    this.ambient = new THREE.HemisphereLight('#ffffff', '#5b4334', 1)
    this.easelParts = this.buildEasel()
    this.scene.add(this.key, this.key.target, this.beam, this.beam.target, this.ambient, this.room.group, this.view.glass, this.easel)

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(this.renderer, target)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.15, 0.4, 1.05)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())

    this.resize()
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!)
    addEventListener('pointermove', (e) => this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1))
    this.renderer.setAnimationLoop((now) => this.frame(now))
  }

  get zoomLevel(): number {
    return this.zoomGoal
  }

  /** Cor do papel, aplicada ao livro atual e aos próximos. */
  set paper(color: string) {
    this.paperColor.set(color)
    this.book?.look.tint.value.copy(this.paperColor)
  }

  setBook(book: Book): void {
    this.book?.dispose()
    this.book = book
    book.look.tint.value.copy(this.paperColor)
    this.easel.add(book.group)
    const { width, height } = book.footprint
    // O pé do livro apoia na canaleta; livros menores deixam mais do suporte à vista.
    const half = height / 2
    this.easel.position.set(0, LEDGE.y + Math.sin(TILT) * half, LEDGE.z - Math.cos(TILT) * half)
    this.easel.rotation.x = TILT
    const { back, ledge, lip } = this.easelParts
    const board = { width: Math.max(1.5, width * 0.8), height: Math.max(1.1, height * 0.86) }
    back.scale.set(board.width, 1, board.height)
    back.position.set(0, -0.062, half - board.height / 2)
    ledge.scale.x = lip.scale.x = Math.max(1.7, width * 0.9)
    ledge.position.set(0, 0.07, half + 0.028)
    lip.position.set(0, 0.225, half + 0.002)
    this.resetView()
  }

  /** Página em foco quando a tela mostra uma por vez. */
  setSide(side: 'both' | 'left' | 'right'): void {
    if (side === this.side) return
    this.side = side
    this.panGoal.set(0, 0)
  }

  setHour(hour: Hour): void {
    this.hour = hour
  }

  setWeather(goal: Weather): void {
    this.weatherGoal = goal
  }

  /** Espaço da tela ocupado por painéis; o livro se ajeita no que sobra. */
  setInset(inset: Inset): void {
    this.inset = inset
    // Antes do primeiro livro não há o que deslizar: já nasce no lugar.
    if (!this.book) Object.assign(this.insetNow, inset)
  }

  get viewport(): { width: number; height: number } {
    return this.size
  }

  strike(power: number): void {
    this.view.strike(this.still ? power * 0.35 : power)
  }

  resetView(): void {
    this.zoomGoal = 1
    this.panGoal.set(0, 0)
  }

  /** Aproxima mantendo parado o ponto sob o cursor. */
  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const before = this.zoomGoal
    this.zoomGoal = Math.min(MAX_ZOOM, Math.max(0.72, before * factor))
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

  ray(clientX: number, clientY: number): THREE.Ray {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const at = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
    const caster = new THREE.Raycaster()
    caster.setFromCamera(at, this.camera)
    return caster.ray
  }

  private frame(now: number): void {
    const elapsed = this.last ? Math.max(0, now - this.last) / 1000 : 0.016
    this.last = now
    const dt = Math.min(0.05, elapsed)
    this.time += this.still ? dt * 0.35 : dt
    this.adapt(elapsed)
    this.onFrame(dt)

    drift(this.weather, this.weatherGoal, dt)
    blendDaylight(this.light, HOURS[this.hour], 1 - Math.exp(-dt * 1.6))
    const lampGoal = this.lamp ?? HOURS[this.hour].lamp
    this.lampLevel += (lampGoal - this.lampLevel) * (1 - Math.exp(-dt * 5))

    this.book?.update(dt, this.still ? 0 : this.weather.wind)
    this.moveCamera(dt)
    this.applyLight(dt)
    this.room.update(this.time, dt, this.weather, this.lampLevel)
    this.view.render(this.renderer, this.camera.position, this.time, dt, this.light, this.weather)
    if (this.pace.ratio > 0.55) this.composer.render(dt)
    else this.renderer.render(this.scene, this.camera)
  }

  private applyLight(dt: number): void {
    const { light, weather } = this
    const gloom = 1 - 0.55 * Math.min(1, weather.rain * 0.7 + weather.storm * 0.5)
    const flash = this.view.lightning
    const night = light.stars

    // A luz da página soma o quarto e a luminária, e nunca cai a ponto de cansar a leitura.
    const lampShare = this.lampLevel * (0.25 + night * 0.35)
    this.key.color.copy(light.key).lerp(WARM, Math.min(0.6, lampShare))
    this.key.intensity = light.keyPower * (0.72 + 0.28 * gloom) * (0.8 + 0.45 * this.lampLevel)
    this.beam.position.set(light.sunX * 9, 1.4 + light.sunY * 10, -9)
    this.beam.color.copy(light.beam).lerp(COLD, Math.min(1, flash))
    this.beam.intensity = light.beamPower * gloom ** 2 + flash * 5
    this.ambient.color.copy(light.room).lerp(COLD, Math.min(0.7, flash * 0.5))
    this.ambient.intensity = light.roomPower * (0.7 + 0.3 * gloom) + flash * 0.8

    // Reflexos do quarto: caros de recalcular, então só enquanto a luz muda.
    this.environmentAge += dt
    if (this.surroundings.differs(light, gloom, this.lampLevel) && this.environmentAge > 0.25) {
      this.environmentAge = 0
      this.surroundings.paint(light, gloom, this.lampLevel)
      const next = this.pmrem.fromScene(this.surroundings.scene, 0.03)
      this.environment?.dispose()
      this.environment = next
      this.scene.environment = next.texture
    }
    this.scene.environmentIntensity = 0.55 + 0.25 * (1 - night)
  }

  private moveCamera(dt: number): void {
    const { camera, focus } = this
    const ease = 1 - Math.exp(-dt * 5.5)
    if (this.book) {
      const goal = this.book.focus(this.side)
      const pull = this.focusReady ? 1 - Math.exp(-dt * 3.2) : 1
      for (const key of ['x', 'y', 'width', 'height'] as const) focus[key] += (goal[key] - focus[key]) * pull
      this.focusReady = true
    }
    this.zoom += (this.zoomGoal - this.zoom) * ease
    this.pan.lerp(this.panGoal, ease)
    for (const edge of ['left', 'right', 'bottom'] as const) this.insetNow[edge] += (this.inset[edge] - this.insetNow[edge]) * ease * 0.6

    // Olhar que acompanha o ponteiro, mais uma respiração lenta.
    const calm = this.still ? 0 : 1 / Math.max(1, this.zoom)
    this.sway.lerp(this.pointer, 1 - Math.exp(-dt * 1.8))
    const swayX = (this.sway.x * 0.2 + Math.sin(this.time * 0.23) * 0.035) * calm
    const swayY = (-this.sway.y * 0.09 + Math.sin(this.time * 0.31) * 0.02) * calm

    const free = this.freeArea()
    const aspect = free.width / free.height
    const half = Math.tan(THREE.MathUtils.degToRad(FOV) / 2)
    const share = free.height / this.size.height
    // Um livro estreito passa entre os botões dos cantos, então pode ocupar quase toda a altura.
    const slim = focus.width / focus.height < aspect * 0.62
    this.fill += ((aspect < 1 ? 0.95 : slim ? 0.91 : 0.84) - this.fill) * ease
    const fill = this.zoom * this.fill
    const distance =
      Math.max(focus.height / (2 * half * share * fill), focus.width / (2 * half * share * aspect * Math.min(this.zoom * 0.94, fill * 1.12))) + 0.18

    const at = new THREE.Vector3(focus.x + this.pan.x, 0.05, focus.y + this.pan.y)
    this.easel.updateMatrixWorld()
    this.easel.localToWorld(at)
    // De perto a câmera fica de frente para a página; de longe, na altura de quem está sentado.
    const pitch = THREE.MathUtils.lerp(5.5, 15, THREE.MathUtils.smoothstep(this.zoom, 1, 2.2))
    const elevation = THREE.MathUtils.degToRad(pitch)
    camera.position.set(at.x + swayX, at.y + Math.sin(elevation) * distance + swayY, at.z + Math.cos(elevation) * distance)
    camera.lookAt(at)

    const { width, height } = this.size
    camera.setViewOffset(width, height, (this.insetNow.right - this.insetNow.left) / 2, this.insetNow.bottom / 2 - height * 0.012, width, height)
    camera.updateMatrixWorld()

    this.view.glass.updateMatrixWorld()
    const pagePixels = ((this.book?.plan.binding === 'top' ? focus.height / (this.side === 'both' ? 2 : 1) : focus.height) / distance / (2 * half)) * height
    this.book?.setScreenHeight(pagePixels * Math.min(2, devicePixelRatio) * (this.zoomGoal / this.zoom))
  }

  private freeArea() {
    const { left, right, bottom } = this.insetNow
    return { left, width: Math.max(200, this.size.width - left - right), height: Math.max(200, this.size.height - bottom) }
  }

  private unitsPerPixel(): number {
    const distance = this.camera.position.distanceTo(this.easel.localToWorld(new THREE.Vector3(this.focus.x + this.pan.x, 0.05, this.focus.y + this.pan.y)))
    return (2 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * distance) / this.size.height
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

  private resize(): void {
    const parent = this.renderer.domElement.parentElement!
    const width = Math.max(1, parent.clientWidth)
    const height = Math.max(1, parent.clientHeight)
    this.size = { width, height }
    const ratio = Math.min(2, devicePixelRatio) * this.pace.ratio
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    this.composer.setPixelRatio(ratio)
    this.composer.setSize(width, height)
    this.bloom.resolution.set(width / 2, height / 2)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.view.resize(Math.round(Math.min(1400, Math.max(640, width * 0.9)) * Math.max(0.5, this.pace.ratio)))
    this.room.setPixelScale(height * ratio)
  }

  /** Em máquinas lentas troca resolução por fluidez, um degrau por vez. */
  private adapt(elapsed: number): void {
    if (elapsed > 0.25 || this.time < 3) return
    this.pace.frames++
    this.pace.elapsed += elapsed
    if (this.pace.frames < 90) return
    const average = this.pace.elapsed / this.pace.frames
    this.pace.frames = this.pace.elapsed = 0
    if (average > 1 / 38 && this.pace.ratio > 0.5) {
      this.pace.ratio = Math.max(0.5, this.pace.ratio - 0.15)
      this.resize()
    }
  }

  /** Suporte de mesa em madeira, com canaleta e batente. */
  private buildEasel() {
    const textures = woodTextures([124, 88, 60], 1, 21)
    const wood = new THREE.MeshStandardMaterial({ ...textures, roughness: 0.75, envMapIntensity: 0.9 })
    const part = (size: [number, number, number]) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 3, 0.014), wood)
      mesh.castShadow = mesh.receiveShadow = true
      this.easel.add(mesh)
      return mesh
    }
    return { back: part([1, 0.05, 1]), ledge: part([1, 0.36, 0.045]), lip: part([1, 0.035, 0.075]) }
  }
}

const WARM = new THREE.Color('#ffd7a3')
const COLD = new THREE.Color('#c3d2ff')

/** Versão simplificada do quarto, usada só para os reflexos nos materiais. */
class Surroundings {
  readonly scene = new THREE.Scene()
  private readonly walls = new THREE.MeshBasicMaterial({ side: THREE.BackSide })
  private readonly window = new THREE.MeshBasicMaterial()
  private readonly sun = new THREE.MeshBasicMaterial()
  private readonly lamp = new THREE.MeshBasicMaterial()
  private signature = ''

  constructor() {
    const box = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 12), this.walls)
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.6), this.window)
    pane.position.set(0, 1.2, -5.8)
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), this.sun)
    sun.position.set(2.4, 0.9, -5.7)
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 12), this.lamp)
    lamp.position.set(-4, 2.4, 3.4)
    this.scene.add(box, pane, sun, lamp)
  }

  differs(light: Daylight, gloom: number, lamp: number): boolean {
    return this.sign(light, gloom, lamp) !== this.signature
  }

  paint(light: Daylight, gloom: number, lamp: number): void {
    this.signature = this.sign(light, gloom, lamp)
    this.walls.color.copy(light.room).multiplyScalar(0.16 * light.roomPower)
    this.window.color.copy(light.horizon).lerp(light.zenith, 0.4).multiplyScalar(1.9 * gloom)
    this.sun.color.copy(light.sun).multiplyScalar(5 * light.sunPower * gloom ** 3)
    this.lamp.color.copy(light.key).multiplyScalar(1.4 + lamp * 4)
  }

  private sign(light: Daylight, gloom: number, lamp: number): string {
    return [light.horizon.r, light.horizon.b, light.zenith.g, light.roomPower, gloom, lamp].map((n) => n.toFixed(2)).join()
  }
}
