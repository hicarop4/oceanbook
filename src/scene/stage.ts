import * as THREE from 'three'
import type { Book } from '../book/book'
import type { Side } from '../document/layout'
import { isTouch } from '../touch'
import { CameraRig, type Inset } from './camera-rig'
import { blendDaylight, cloneDaylight, HOURS, type Daylight, type Hour } from './daylight'
import { Easel } from './easel'
import { compiled } from './compile'
import { Lighting } from './lighting'
import { Pace } from './pace'
import { Pipeline } from './pipeline'
import { Governor, LEVELS, LIGHT, type Quality, type QualityChoice } from './quality'
import { Reflection } from './reflection'
import { OPENING, Room } from './room'
import { installSoftShadows } from './soft-shadows'
import { installSteadyHighlights } from './steady-highlights'
import { Surfaces } from './surfaces'
import { CALM, drift, type Weather } from './weather'
import { WindowView } from './window-view'

/** Profundidade do livro aberto na direção do olhar, para ele caber inteiro no foco. */
const DEPTH_OF_BOOK = 1.1

/** Os primeiros segundos, em ms, são de preparo, e não dizem nada sobre o ritmo. */
const WARMUP = 3000
/** Tempo, em ms, em que a cena segue no ritmo cheio depois do último gesto. */
const AWAKE = 4000
/** Resolução dos materiais. Cheios, ocupam uns 360 MB de vídeo: só na máxima, e nunca em celular. */
const MATERIALS = { plain: 0.5, max: 1 }

/** O quarto inteiro em volta do livro: junta câmera, luz, paisagem e imagem final. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly surfaces: Surfaces
  readonly rig: CameraRig
  /** Força da luminária, 0..1; `null` acompanha a hora do dia. */
  lamp: number | null = null
  /** Sem balanço de câmera nem partículas, para quem prefere menos movimento. */
  still = false
  hour: Hour = 'tarde'
  weather: Weather = { ...CALM }
  /** O espaço do livro na tela mudou de tamanho. */
  onResize: () => void = () => {}

  private readonly scene = new THREE.Scene()
  private readonly pipeline: Pipeline
  private readonly view = new WindowView(OPENING)
  private readonly room: Room
  private readonly easel: Easel
  private readonly lighting: Lighting
  private readonly reflection: Reflection
  private readonly weatherNow: Weather = { ...CALM }
  private readonly light: Daylight = cloneDaylight(HOURS.tarde)
  private lampNow = HOURS.tarde.lamp
  private book: Book | null = null
  private side: Side | 'both' = 'both'
  private readonly paperColor = new THREE.Color('#ffffff')
  private readonly governor = new Governor()
  private readonly pace = new Pace()
  private choice: QualityChoice = 'auto'
  private time = 0
  private first = 0
  private last = 0
  /** Até quando a cena segue no ritmo cheio. */
  private awake = 0
  private lively = false
  /** Quadros desde a última mudança de tamanho; em zero tudo é refeito, sem revezar. */
  private frames = 0
  private size = { width: 1, height: 1 }

  constructor(canvas: HTMLCanvasElement) {
    installSoftShadows()
    installSteadyHighlights()
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.surfaces = new Surfaces(this.renderer, MATERIALS.plain)
    this.room = new Room(this.surfaces)
    this.easel = new Easel(this.surfaces)
    this.rig = new CameraRig(this.easel.group)
    this.lighting = new Lighting(this.renderer, this.scene, this.room.lamp, this.view.landscape)
    this.reflection = new Reflection(this.room.desk)
    this.pipeline = new Pipeline(this.renderer)
    this.scene.add(this.lighting.group, this.room.group, this.view.glass, this.easel.group)

    this.resize()
    new ResizeObserver(() => {
      this.governor.forget()
      this.resize()
      this.onResize()
    }).observe(canvas.parentElement!)
    canvas.addEventListener('webglcontextrestored', () => {
      this.surfaces.restore()
      this.lighting.invalidate()
      this.frames = 0
    })
    for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) {
      addEventListener(type, () => (this.awake = performance.now() + AWAKE), { passive: true })
    }
  }

  /**
   * Desenha os materiais e compila tudo antes do primeiro quadro, sem travar a página.
   * `onStep` recebe a fração pronta, 0..1.
   */
  async prepare(onStep: (fraction: number) => void): Promise<void> {
    const { renderer, view, light, rig } = this
    view.compile(renderer)
    await this.surfaces.paint((done) => onStep(done * 0.4))
    // Os reflexos nascem da paisagem, e os materiais só compilam certo depois deles.
    view.render(renderer, rig.camera.position, 0, light, this.weatherNow)
    this.lighting.update(1, light, this.weatherNow, 0, this.lampNow)
    this.pipeline.compile(this.scene, rig.camera)
    await compiled(renderer, (done) => onStep(0.4 + done * 0.6))
    this.running = true
  }

  /** Parada, a cena não gasta nada; os sons seguem sem ela. */
  set running(on: boolean) {
    this.last = 0
    this.renderer.setAnimationLoop(on ? (now) => this.tick(now) : null)
  }

  get viewport(): { width: number; height: number } {
    return this.size
  }

  /** Cor do papel, aplicada ao livro atual e aos próximos. */
  set paper(color: string) {
    this.paperColor.set(color)
    if (this.book) this.book.tint = this.paperColor
  }

  set quality(choice: QualityChoice) {
    if (choice === this.choice) return
    this.choice = choice
    this.surfaces.resolution = choice === 'max' && !isTouch() ? MATERIALS.max : MATERIALS.plain
    this.resize()
  }

  set inset(inset: Inset) {
    this.rig.setInset(inset)
  }

  setBook(book: Book): void {
    const before = this.book
    this.book = book
    book.tint = this.paperColor
    this.easel.hold(book)
    this.rig.reset()
    if (!before) return
    // Os dois usam os mesmos programas, que a placa descartaria junto com o antigo.
    this.pipeline.compile(this.scene, this.rig.camera)
    before.dispose()
  }

  /** Página em foco quando a tela mostra uma por vez. */
  setSide(side: Side | 'both'): void {
    if (side === this.side) return
    this.side = side
    this.rig.center()
  }

  strike(power: number): void {
    this.view.strike(this.still ? power * 0.35 : power)
  }

  ray(clientX: number, clientY: number): THREE.Ray {
    return this.rig.ray(clientX, clientY, this.renderer.domElement)
  }

  /** O que a cena desenha agora, conforme a escolha do leitor ou o ritmo da animação. */
  private get detail(): Quality {
    return LEVELS[{ auto: this.governor.level, max: 0, light: LIGHT }[this.choice]]
  }

  private tick(now: number): void {
    const lively = now < this.awake || !!this.book?.moving || this.view.lightning > 0.02
    if (this.pace.due(now, lively)) this.frame(now, lively)
  }

  private frame(now: number, lively = true): void {
    this.first ||= now
    const elapsed = this.last ? Math.max(0, now - this.last) / 1000 : 0.016
    this.last = now
    const dt = Math.min(0.05, elapsed)
    this.time += this.still ? dt * 0.35 : dt
    const { time, light, weatherNow: weather, still, rig, book } = this
    // Em repouso o ritmo é baixo de propósito, e também não conta.
    const telling = lively && this.lively && now - this.first > WARMUP
    this.lively = lively
    if (this.choice === 'auto' && telling && this.governor.sample(elapsed)) this.resize()

    drift(weather, this.weather, dt)
    blendDaylight(light, HOURS[this.hour], 1 - Math.exp(-dt * 1.6))
    this.lampNow += ((this.lamp ?? HOURS[this.hour].lamp) - this.lampNow) * (1 - Math.exp(-dt * 5))

    book?.update(dt, still ? 0 : weather.wind)
    rig.update(dt, time, book?.focus(this.side) ?? null, still)
    book?.setScreenHeight(book.plan.page.height * rig.pixelsPerUnit * this.renderer.getPixelRatio())

    // Cada quadro refaz uma parte do que muda devagar; o primeiro depois de um ajuste, tudo.
    const { every } = this.detail
    const turn = (part: number, each = every) => this.frames === 0 || this.frames % each === part % each
    this.view.update(dt, time, weather)
    // A chuva cai depressa: abaixo de uns 30 desenhos por segundo os riscos pulam em vez de cair.
    const views = weather.rain > 0.01 ? Math.min(every, lively ? 2 : 1) : every
    if (turn(1, views) || this.view.lightning > 0.02) this.view.render(this.renderer, rig.camera.position, time, light, weather)
    this.lighting.update(dt, light, weather, this.view.lightning, this.lampNow)
    this.room.update({ time, dt, weather, light, lamp: this.lampNow, still })
    if (turn(2)) this.reflection.render(this.renderer, this.scene, rig.camera)
    this.renderer.shadowMap.needsUpdate = turn(0)
    this.frames++
    this.pipeline.render(this.scene, rig.camera, time, this.lighting.shafts, {
      near: Math.max(0.3, rig.distance - DEPTH_OF_BOOK),
      far: rig.distance + DEPTH_OF_BOOK,
    })
  }

  private resize(): void {
    const parent = this.renderer.domElement.parentElement!
    const width = Math.max(1, parent.clientWidth)
    const height = Math.max(1, parent.clientHeight)
    this.size = { width, height }
    this.frames = 0
    const { detail } = this
    const ratio = Math.min(detail.density, devicePixelRatio)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    // Do tamanho real da tela de pintura: um pixel de diferença já borraria o texto.
    const canvas = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    const wide = Math.round(canvas.x * detail.pixels)
    const tall = Math.round(canvas.y * detail.pixels)
    this.pipeline.resize(wide, tall, detail)
    this.reflection.resize(wide * detail.reflections, tall * detail.reflections)
    this.lighting.shadowSize = Math.min(detail.shadows, this.renderer.capabilities.maxTextureSize)
    this.view.resize(Math.min(detail.view, Math.max(560, Math.round(wide * 0.95))))
    this.room.pixelScale = tall
    this.rig.resize(width, height)
  }
}
