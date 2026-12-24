import * as THREE from 'three'
import type { BookPlan } from '../document/layout'
import { lastTurn, pagesAt } from '../document/pagination'
import type { BookSource } from '../document/source'
import { PageBlock, blockMaterial } from './block'
import { Cover, OVERHANG } from './cover'
import { leafProfile, type LeafShape } from './curl'
import { Glide } from './glide'
import { Leaf } from './leaf'
import { PageTextures } from './page-textures'
import { paperLook, type PaperLook } from './paper-material'

/** Folhas em movimento ao mesmo tempo; saltos maiores levam várias páginas em cada folha. */
const MAX_FLIGHTS = 7
const FLIP_SECONDS = 1.15
const RIFFLE_SECONDS = 0.8
const COVER_SECONDS = 1.7
/** Intervalo entre folhas que viram em sequência. */
const STAGGER = 0.085
const LIFT = 0.0028
const PEEK = 0.05
/** Quanto a folha precisa andar para, solta, completar a virada. */
const COMMIT = 0.3

export interface BookEvents {
  /** Uma folha começou a virar. `effort` 0..1. */
  onTurn(effort: number): void
  onCover(opening: boolean): void
  /** O leitor virou a folha com a mão até este ponto do livro. */
  onDragged(turned: number): void
}

/** Uma ou mais folhas viajando juntas do lado direito para o esquerdo, ou de volta. */
interface Flight {
  from: number
  to: number
  leaf: Leaf
  glide: Glide
  grab: number
}

export interface Focus {
  /** Centro e tamanho, no plano do suporte, vistos pelo leitor. */
  x: number
  y: number
  width: number
  height: number
}

export class Book {
  /** Já orientado para o leitor: +X à direita, +Z para baixo da página. */
  readonly group = new THREE.Group()
  readonly look: PaperLook = paperLook()
  private readonly body = new THREE.Group()
  private readonly textures: PageTextures
  private readonly cover: Cover
  private readonly rightBlock: PageBlock
  private readonly leftBlock: PageBlock
  private readonly edges = blockMaterial()
  private readonly restLeft: Leaf
  private readonly restRight: Leaf
  private readonly spare: Leaf[] = []
  private readonly open = new Glide(0)
  private readonly thickness: number
  private readonly leaves: number
  private flights: Flight[] = []
  private dragged: { flight: Flight; reach: number; side: 'left' | 'right' } | null = null
  private peeking: Flight | null = null
  /** Folhas já assentadas à esquerda. */
  private settled = 0
  private target = -1
  private time = 0
  /** Quando a próxima folha pode sair sem alcançar a capa nem a folha anterior. */
  private clearAt = 0

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly source: BookSource,
    readonly plan: BookPlan,
    private readonly events: BookEvents,
  ) {
    const { leaf, binding, pageAspect } = plan
    this.leaves = Math.ceil(source.pageCount / 2)
    this.thickness = Math.min(0.24, 0.045 + this.leaves * 0.0014)
    this.textures = new PageTextures(renderer, source, pageAspect)
    this.cover = new Cover(plan, this.thickness, source)
    this.rightBlock = new PageBlock(leaf.spine, 20, this.edges)
    this.leftBlock = new PageBlock(leaf.spine, 20, this.edges)
    this.restLeft = this.makeLeaf()
    this.restRight = this.makeLeaf()
    this.restLeft.front.visible = false
    this.restRight.back.visible = false
    this.body.add(this.cover.group, this.rightBlock.mesh, this.leftBlock.mesh, this.restLeft.group, this.restRight.group)
    if (binding === 'top') this.body.rotation.y = -Math.PI / 2
    this.group.add(this.body)
    this.refreshPages()
    this.update(0, 0)
  }

  get ready(): boolean {
    return this.textures.ready
  }

  get moving(): boolean {
    return this.flights.length > 0 || !this.open.resting
  }

  /** Tamanho total com a capa aberta, no plano do suporte. */
  get footprint(): { width: number; height: number } {
    const { width, height } = this.plan.spread
    const rim = OVERHANG * 2 + (this.plan.binding === 'side' ? this.thickness : 0)
    return { width: width + rim, height: height + OVERHANG * 2 + (this.plan.binding === 'top' ? this.thickness : 0) }
  }

  /** Região que o leitor quer ver: o livro fechado, o par ou uma única página. */
  focus(side: 'both' | 'left' | 'right'): Focus {
    const { spread, binding } = this.plan
    const closed = this.target < 0
    const single = closed || side !== 'both'
    const sign = closed || side === 'right' ? 1 : side === 'left' ? -1 : 0
    if (binding === 'side') {
      const width = single ? spread.width / 2 : spread.width
      return { x: closed ? 0 : (sign * spread.width) / 4, y: 0, width, height: spread.height }
    }
    const height = single ? spread.height / 2 : spread.height
    return { x: 0, y: (sign * spread.height) / 4, width: spread.width, height }
  }

  /** Vira até que `turned` folhas estejam à esquerda; -1 fecha o livro. */
  turnTo(turned: number, animate = true): void {
    this.dropPeek()
    this.dragged = null
    const closing = turned < 0
    const wasClosed = this.target < 0
    const page = Math.max(0, Math.min(turned, lastTurn(this.source.pageCount)))
    this.target = closing ? -1 : page

    if (closing !== wasClosed) {
      if (animate) this.events.onCover(!closing)
      this.open.aim(closing ? 0 : 1, COVER_SECONDS, closing && this.settled > 0 ? 0.5 : 0)
    }
    if (!animate) {
      for (const flight of this.flights) this.release(flight)
      this.flights = []
      this.settled = page
      this.open.drive(closing ? 0 : 1, 0)
    } else {
      if (wasClosed && !closing) this.clearAt = this.time + COVER_SECONDS * 0.62
      this.sendTo(page)
    }
    this.refreshPages()
  }

  /** Levanta de leve a borda da página sob o ponteiro, mostrando que ela vira. */
  peek(side: 'left' | 'right' | null, grab = 0.8): void {
    if (this.dragged || this.target < 0) return
    if (this.peeking) {
      const lifted = this.peeking.glide.value < 0.5 ? 'right' : 'left'
      if (lifted === side) {
        this.peeking.grab += (grab - this.peeking.grab) * 0.2
        return
      }
      this.dropPeek()
    }
    if (!side || this.flights.length) return
    const flight = this.lift(side)
    if (!flight) return
    flight.grab = grab
    flight.glide.aim(side === 'right' ? PEEK : 1 - PEEK, 0.45)
    this.peeking = flight
    this.refreshPages()
  }

  /** Começa a virar com a mão. `x` e `grab` vêm de `locate`. */
  beginDrag(x: number, grab: number): boolean {
    if (this.target < 0 || this.open.value < 0.98) return false
    const side = x >= 0 ? 'right' : 'left'
    if (this.peeking && this.peeking.glide.value < 0.5 !== (side === 'right')) this.dropPeek()
    const held = this.peeking
    this.peeking = null
    if (!held && this.flights.length) return false
    const flight = held ?? this.lift(side)
    if (!flight) return false
    flight.grab = grab
    this.dragged = { flight, reach: Math.max(0.25 * this.plan.leaf.reach, Math.abs(x)), side }
    this.refreshPages()
    this.events.onTurn(0.35)
    return true
  }

  drag(x: number, dt: number): void {
    if (!this.dragged) return
    const { flight, reach } = this.dragged
    const goal = Math.acos(Math.min(1, Math.max(-1, x / reach))) / Math.PI
    const { glide } = flight
    glide.drive(glide.value + (goal - glide.value) * Math.min(1, dt * 16), dt)
  }

  endDrag(): void {
    if (!this.dragged) return
    const { flight, side } = this.dragged
    this.dragged = null
    const { value, velocity } = flight.glide
    const forward = value + velocity * 0.22 > (side === 'right' ? COMMIT : 1 - COMMIT)
    this.target = forward ? flight.to : flight.from
    flight.glide.aim(forward ? 1 : 0, 0.35 + 0.75 * Math.abs((forward ? 1 : 0) - value))
    this.refreshPages()
    this.events.onDragged(this.target)
  }

  /** Posição na folha de um raio da câmera: `x` a partir da lombada e `grab` ao longo dela. */
  locate(ray: THREE.Ray): { x: number; grab: number; inside: boolean } | null {
    const local = ray.clone().applyMatrix4(this.body.matrixWorld.clone().invert())
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.thickness * 0.6)
    const hit = local.intersectPlane(plane, new THREE.Vector3())
    if (!hit) return null
    const { reach, spine } = this.plan.leaf
    const grab = hit.z / spine + 0.5
    const min = this.target < 0 ? 0 : -reach
    const inside = hit.x >= min - OVERHANG && hit.x <= reach + OVERHANG && grab >= -0.02 && grab <= 1.02
    return { x: hit.x, grab: Math.min(1, Math.max(0, grab)), inside }
  }

  setScreenHeight(pixels: number): void {
    this.textures.setScreenHeight(pixels)
  }

  update(dt: number, wind: number): void {
    this.time += dt
    const open = this.open.update(dt)
    for (const { glide } of this.flights) glide.update(dt)
    this.settle()

    const { reach } = this.plan.leaf
    const turned = this.flights.reduce((sum, f) => sum + (f.to - f.from) * f.glide.value, this.settled)
    const T = this.thickness
    const left = (T * turned) / this.leaves
    const right = T - left
    const seam = T * 0.42
    const shape: LeafShape = {
      reach,
      left: this.settled === 0 && !this.flights.length ? 0.002 : Math.max(0.002, left),
      right: Math.max(0.002, right),
      gutter: T + (seam - T) * open,
    }

    this.cover.pose(open)
    this.rightBlock.shape(leafProfile(shape, { progress: 0, bend: 0 }, 40), right)
    this.leftBlock.shape(leafProfile(shape, { progress: 1, bend: 0 }, 40), left)

    const breeze = wind * (0.55 + 0.45 * Math.sin(this.time * 1.7)) * open
    const ripple = (Math.sin(this.time * 7.3) * 0.5 + Math.sin(this.time * 11.9) * 0.3) * breeze
    const rest = { bend: 1, flutter: 0, twist: 0.02, grab: 0.95, lift: 0 }
    this.restRight.pose(shape, { ...rest, progress: right > 0.004 ? Math.max(0, 0.004 * breeze + ripple * 0.004) : 0 })
    // Antes da página 1 a esquerda é a guarda, que acompanha a capa.
    const guard = this.settled === 0
    this.restLeft.pose(shape, { ...rest, bend: guard ? 0 : 1, progress: guard ? open : Math.min(1, 1 - 0.003 * breeze - ripple * 0.003) })

    const n = this.flights.length
    this.flights.forEach(({ leaf, glide, grab }, i) => {
      const p = glide.value
      leaf.pose(shape, {
        progress: p,
        bend: 1,
        flutter: -glide.velocity * 0.07 + ripple * 0.25,
        twist: 0.16,
        grab,
        lift: LIFT * ((n - i) * (1 - p) - (i + 1) * p),
      })
    })

    // O livro fechado fica centralizado no suporte; aberto, a lombada é o centro.
    if (this.plan.binding === 'side') this.body.position.x = -(reach / 2) * (1 - open)
    this.applyTextures()
  }

  dispose(): void {
    this.textures.dispose()
    this.cover.dispose()
    this.rightBlock.dispose()
    this.leftBlock.dispose()
    this.edges.map?.dispose()
    this.edges.dispose()
    for (const leaf of [this.restLeft, this.restRight, ...this.spare, ...this.flights.map((f) => f.leaf)]) leaf.dispose()
    this.group.removeFromParent()
  }

  private makeLeaf(): Leaf {
    return new Leaf(this.plan.leaf.spine, this.plan.binding, this.textures.blank, this.look)
  }

  /** Limite direito do que está em movimento. */
  private get frontier(): number {
    return this.flights.length ? this.flights[this.flights.length - 1].to : this.settled
  }

  private lift(side: 'left' | 'right'): Flight | null {
    if (side === 'right') {
      if (this.frontier >= lastTurn(this.source.pageCount)) return null
      return this.launch(this.frontier, this.frontier + 1, 0)
    }
    if (this.settled <= 0) return null
    return this.launch(this.settled - 1, this.settled, 1)
  }

  private launch(from: number, to: number, progress: number): Flight {
    const leaf = this.spare.pop() ?? this.makeLeaf()
    leaf.castShadow = true
    this.body.add(leaf.group)
    const flight: Flight = { from, to, leaf, glide: new Glide(progress), grab: 0.75 + Math.random() * 0.2 }
    if (progress === 0) this.flights.push(flight)
    else {
      this.flights.unshift(flight)
      this.settled = from
    }
    return flight
  }

  private release(flight: Flight): void {
    flight.leaf.group.removeFromParent()
    this.spare.push(flight.leaf)
  }

  private dropPeek(): void {
    this.peeking?.glide.aim(this.peeking.glide.value < 0.5 ? 0 : 1, 0.35)
    this.peeking = null
  }

  /** Coloca em movimento as folhas que faltam e redireciona as que já estavam no ar. */
  private sendTo(target: number): void {
    const forward = split(this.frontier, target).map(([from, to]) => this.launch(from, to, 0))
    const backward = split(target, this.settled)
      .reverse()
      .map(([from, to]) => this.launch(from, to, 1))
    const fresh = [...forward, ...backward]
    const seconds = fresh.length > 1 ? RIFFLE_SECONDS : FLIP_SECONDS
    for (const flight of fresh) {
      const delay = Math.max(0, this.clearAt - this.time)
      flight.glide.aim(flight.to <= target ? 1 : 0, seconds, delay)
      this.clearAt = this.time + delay + STAGGER
      setTimeout(() => this.events.onTurn(fresh.length > 1 ? 0.55 : 0.8), delay * 1000)
    }
    for (const flight of this.flights) {
      if (fresh.includes(flight)) continue
      const goal = flight.to <= target ? 1 : 0
      if (flight.glide.target !== goal) flight.glide.aim(goal, 0.3 + seconds * 0.7 * Math.abs(goal - flight.glide.value))
    }
  }

  /** Folhas que chegaram ao destino passam a fazer parte do bloco. */
  private settle(): void {
    const landed = (f: Flight | undefined, end: 0 | 1) =>
      f !== undefined && f !== this.dragged?.flight && f !== this.peeking && f.glide.resting && f.glide.value === end
    let changed = false
    while (landed(this.flights[0], 1)) {
      const flight = this.flights.shift()!
      this.settled = flight.to
      this.release(flight)
      changed = true
    }
    while (landed(this.flights[this.flights.length - 1], 0)) {
      this.release(this.flights.pop()!)
      changed = true
    }
    if (changed) this.refreshPages()
    // Um novo destino pode cair no meio de folhas que viajavam juntas: completa o caminho.
    const goal = Math.max(0, this.target)
    if (!this.flights.length && this.settled !== goal) this.sendTo(goal)
  }

  private refreshPages(): void {
    const total = this.source.pageCount
    const now = Math.max(0, this.target)
    const { left, right } = pagesAt({ turned: now, page: null }, total)
    const inFlight = this.flights.flatMap((f) => [f.from * 2 + 1, f.to * 2])
    const around = [now * 2 + 2, now * 2 + 3, now * 2 - 1, now * 2 - 2, now * 2 + 4, now * 2 + 5]
    this.textures.want([...new Set([right, left, ...inFlight, ...around].filter((p): p is number => p !== null))])
  }

  private applyTextures(): void {
    const total = this.source.pageCount
    const left = pagesAt({ turned: this.settled, page: null }, total).left
    const right = pagesAt({ turned: this.frontier, page: null }, total).right
    this.restLeft.back.material.map = left === null ? this.cover.endpaper : this.textures.get(left)
    this.restRight.front.material.map = right === null ? this.cover.endpaper : this.textures.get(right)
    for (const { leaf, from, to } of this.flights) {
      leaf.front.material.map = this.textures.get(from * 2 + 1)
      leaf.back.material.map = to * 2 <= total ? this.textures.get(to * 2) : this.textures.blank
    }
  }
}

/** Divide o caminho entre dois pontos em no máximo `MAX_FLIGHTS` folhas. */
function split(from: number, to: number): [number, number][] {
  const distance = to - from
  if (distance <= 0) return []
  const count = Math.min(distance, MAX_FLIGHTS)
  return Array.from({ length: count }, (_, i) => [
    from + Math.round((i * distance) / count),
    from + Math.round(((i + 1) * distance) / count),
  ])
}
