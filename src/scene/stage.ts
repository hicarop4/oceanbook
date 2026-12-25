import * as THREE from 'three'
import type { Book } from '../book/book'
import type { Side } from '../document/layout'
import { isTouch } from '../touch'
import { CameraRig, type Inset } from './camera-rig'
import { blendDaylight, cloneDaylight, HOURS, type Daylight, type Hour } from './daylight'
import { Easel } from './easel'
import { Lighting } from './lighting'
import { Pipeline } from './pipeline'
import { Governor, LEVELS, LIGHT, type Quality, type QualityChoice } from './quality'
import { Reflection } from './reflection'
import { OPENING, Room } from './room'
import { installSoftShadows } from './soft-shadows'
import { Surfaces } from './surfaces'
import { CALM, drift, type Weather } from './weather'
import { WindowView } from './window-view'

/** Profundidade do livro aberto na direção do olhar, para ele caber inteiro no foco. */
const DEPTH_OF_BOOK = 1.1

/**
 * Menor intervalo entre quadros, em ms. Telas de 120 Hz ou mais desenham um quadro sim, outro
 * não: o movimento segue liso e a placa de vídeo trabalha com folga, sem esquentar à toa.
 */
const PACE = 9.5
/** Os primeiros segundos, em ms, são de preparo, e não dizem nada sobre o ritmo. */
const WARMUP = 3000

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
  private choice: QualityChoice = 'auto'
  private time = 0
  private first = 0
  private last = 0
  /** Quadros desde a última mudança de tamanho; em zero as sombras são refeitas. */
  private frames = 0
  private size = { width: 1, height: 1 }

  constructor(canvas: HTMLCanvasElement) {
    installSoftShadows()
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    // Em resolução cheia os materiais ocupam uns 360 MB de vídeo, demais para um celular.
    this.surfaces = new Surfaces(this.renderer, isTouch() ? 0.5 : 1)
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
    })
    this.renderer.setAnimationLoop((now) => {
      if (now - this.last >= PACE) this.frame(now)
    })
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
    this.resize()
  }

  set inset(inset: Inset) {
    this.rig.setInset(inset)
  }

  setBook(book: Book): void {
    this.book?.dispose()
    this.book = book
    book.tint = this.paperColor
    this.easel.hold(book)
    this.rig.reset()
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

  private frame(now: number): void {
    this.first ||= now
    const elapsed = this.last ? Math.max(0, now - this.last) / 1000 : 0.016
    this.last = now
    const dt = Math.min(0.05, elapsed)
    this.time += this.still ? dt * 0.35 : dt
    const { time, light, weatherNow: weather, still, rig, book } = this
    if (this.choice === 'auto' && now - this.first > WARMUP && this.governor.sample(elapsed)) this.resize()

    drift(weather, this.weather, dt)
    blendDaylight(light, HOURS[this.hour], 1 - Math.exp(-dt * 1.6))
    this.lampNow += ((this.lamp ?? HOURS[this.hour].lamp) - this.lampNow) * (1 - Math.exp(-dt * 5))

    book?.update(dt, still ? 0 : weather.wind)
    rig.update(dt, time, book?.focus(this.side) ?? null, still)
    book?.setScreenHeight(book.plan.page.height * rig.pixelsPerUnit * this.pixelRatio)

    this.view.render(this.renderer, rig.camera.position, time, dt, light, weather)
    this.lighting.update(dt, light, weather, this.view.lightning, this.lampNow)
    this.room.update({ time, dt, weather, light, lamp: this.lampNow, still })
    this.reflection.render(this.renderer, this.scene, rig.camera)
    this.renderer.shadowMap.needsUpdate = this.frames++ % this.detail.shadowEvery === 0
    this.pipeline.render(this.scene, rig.camera, time, this.lighting.shafts, {
      near: Math.max(0.3, rig.distance - DEPTH_OF_BOOK),
      far: rig.distance + DEPTH_OF_BOOK,
    })
  }

  private get pixelRatio(): number {
    return Math.min(2, devicePixelRatio)
  }

  private resize(): void {
    const parent = this.renderer.domElement.parentElement!
    const width = Math.max(1, parent.clientWidth)
    const height = Math.max(1, parent.clientHeight)
    this.size = { width, height }
    this.frames = 0
    const { detail } = this
    const ratio = this.pixelRatio * detail.pixels
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    const wide = Math.round(width * ratio)
    const tall = Math.round(height * ratio)
    this.pipeline.resize(wide, tall, detail)
    this.reflection.resize(wide * detail.reflections, tall * detail.reflections)
    this.lighting.shadowSize = Math.min(detail.shadows, this.renderer.capabilities.maxTextureSize)
    this.view.resize(Math.min(detail.view, Math.max(560, Math.round(width * ratio * 0.95))))
    this.room.pixelScale = tall
    this.rig.resize(width, height)
  }
}
