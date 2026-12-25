import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Binding, BookPlan } from '../document/layout'
import type { BookSource } from '../document/source'
import { SERIF } from '../fonts'
import { seeded } from '../random'
import { projectUv, type Surfaces } from '../scene/surfaces'
import { pageUv } from './leaf'

const BOARD = 0.024
export const OVERHANG = 0.045
/** Lado do ladrilho do tecido, em unidades da cena. */
const WEAVE = 0.34
const FOIL = '#e9d9a6'
/** Tecidos de encadernação usados quando a primeira página não sugere uma cor. */
const CLOTHS = ['#1d4a47', '#5c2433', '#233d5c', '#3c4a2b', '#4a2d4d', '#6a4a23']

/** Capa dura: duas pastas e a lombada, articuladas como as de um livro costurado. */
export class Cover {
  readonly group = new THREE.Group()
  /** Cumprida quando a frente está pintada, ou não pôde ser. */
  readonly painted: Promise<void>
  private readonly front = new THREE.Group()
  private readonly back = new THREE.Group()
  private readonly spine: THREE.Mesh
  private readonly lining: THREE.MeshStandardMaterial
  private readonly disposables: { dispose(): void }[] = []
  private readonly painting = new AbortController()

  constructor(
    plan: BookPlan,
    private readonly thickness: number,
    source: BookSource,
    surfaces: Surfaces,
  ) {
    const width = plan.leaf.reach + OVERHANG
    const length = plan.leaf.spine + OVERHANG * 2
    const weave = surfaces.get('buckram')
    const cloth = new THREE.MeshStandardMaterial({ ...weave, color: pickCloth(source.title), envMapIntensity: 0.7 })
    const lining = (this.lining = new THREE.MeshStandardMaterial({ map: paintEndpaper(cloth.color), roughness: 0.9 }))

    const board = new RoundedBoxGeometry(width, BOARD, length, 3, BOARD * 0.42)
    const face = facePlane(plan.binding, width, length, 0.004)
    // O tecido vira para dentro e a guarda termina antes da borda.
    const liningFace = facePlane(plan.binding, width, length, OVERHANG * 0.7)
    const spineBoard = new RoundedBoxGeometry(1, BOARD, length, 2, BOARD * 0.4)
    // Já nasce com todos os mapas, ainda que provisórios: ganhar um depois obrigaria a compilar de novo.
    const { map } = lining
    const art = new THREE.MeshStandardMaterial({ map, roughnessMap: map, metalnessMap: map, normalMap: weave.normalMap, metalness: 1, envMapIntensity: 1.1 })
    // A prensa que grava o título achata a trama do tecido.
    art.normalScale.setScalar(0.45)
    projectUv(board, WEAVE)
    projectUv(face, WEAVE)
    projectUv(spineBoard, WEAVE, 'z')
    this.disposables.push(cloth, lining, board, face, liningFace, spineBoard, art)

    for (const [group, sign] of [
      [this.front, 1],
      [this.back, -1],
    ] as const) {
      const slab = new THREE.Mesh(board, cloth)
      slab.position.set(width / 2, (sign * BOARD) / 2, 0)
      slab.castShadow = slab.receiveShadow = true
      const inner = new THREE.Mesh(liningFace, lining)
      inner.position.y = -sign * 0.0012
      inner.scale.y = -sign
      inner.receiveShadow = true
      group.add(slab, inner)
      this.group.add(group)
    }
    const title = new THREE.Mesh(face, art)
    title.position.y = BOARD + 0.0008
    title.receiveShadow = true
    title.visible = false
    this.front.add(title)

    this.spine = new THREE.Mesh(spineBoard, cloth)
    this.spine.castShadow = this.spine.receiveShadow = true
    this.group.add(this.spine)

    this.painted = paintFront(source, plan, this.painting.signal).then(({ color, map, finish }) => {
      if (this.painting.signal.aborted) {
        map.dispose()
        finish.dispose()
        return
      }
      cloth.color.set(color)
      art.map = map
      art.roughnessMap = art.metalnessMap = finish
      title.visible = true
      this.disposables.push(map, finish)
      lining.map?.dispose()
      lining.map = paintEndpaper(cloth.color)
    }).catch((error) => console.warn('A capa ficou sem título', error))
  }

  /** Papel de guarda, no tom do tecido da capa. */
  get endpaper(): THREE.Texture {
    return this.lining.map!
  }

  /** `open`: 0 com a capa sobre o miolo, 1 com ela deitada à esquerda. */
  pose(open: number): void {
    const T = this.thickness
    const hinge = Math.PI / 2 + (Math.PI / 2) * open
    const x = (open * T) / 2
    this.back.position.set(x, 0, 0)
    this.front.position.set(x + T * Math.cos(hinge), T * Math.sin(hinge), 0)
    this.front.rotation.z = Math.PI * open
    this.spine.scale.x = T + BOARD * 0.8
    const outward = hinge + Math.PI / 2
    this.spine.position.set(
      x + (T / 2) * Math.cos(hinge) + (BOARD / 2) * Math.cos(outward),
      (T / 2) * Math.sin(hinge) + (BOARD / 2) * Math.sin(outward),
      0,
    )
    this.spine.rotation.z = hinge
  }

  dispose(): void {
    this.painting.abort()
    this.lining.map?.dispose()
    for (const item of this.disposables) item.dispose()
  }
}

/** Face da capa no plano do livro, com a imagem de pé para quem lê. */
function facePlane(binding: Binding, width: number, length: number, inset: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  const position: number[] = []
  const uv: number[] = []
  for (const t of [0, 1]) {
    for (const s of [0, 1]) {
      position.push(inset + s * (width - inset * 2), 0, (t - 0.5) * (length - inset * 2))
      uv.push(...pageUv(binding, 'right', s, t))
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  geometry.setIndex([0, 2, 1, 1, 2, 3])
  return geometry
}

/** Capa em tecido, com moldura e título em película metálica e a primeira página aplicada. */
async function paintFront(source: BookSource, plan: BookPlan, signal: AbortSignal) {
  const long = 1400
  const aspect =
    plan.binding === 'side'
      ? (plan.leaf.reach + OVERHANG) / (plan.leaf.spine + OVERHANG * 2)
      : (plan.leaf.spine + OVERHANG * 2) / (plan.leaf.reach + OVERHANG)
  const w = Math.round(aspect >= 1 ? long : long * aspect)
  const h = Math.round(aspect >= 1 ? long / aspect : long)
  const unit = Math.min(w, h) / 100

  const plate = await firstPage(source, w * 0.62, h * 0.5, signal)
  const color = plate ? clothFrom(plate, source.title) : pickCloth(source.title)

  const map = document.createElement('canvas')
  const finish = document.createElement('canvas')
  map.width = finish.width = w
  map.height = finish.height = h
  const ink = map.getContext('2d')!
  const foil = finish.getContext('2d')!
  ink.fillStyle = color
  ink.fillRect(0, 0, w, h)
  // Verde = aspereza, azul = metal.
  foil.fillStyle = 'rgb(0, 208, 0)'
  foil.fillRect(0, 0, w, h)

  const stamp = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    ink.fillStyle = ink.strokeStyle = FOIL
    draw(ink)
    foil.fillStyle = foil.strokeStyle = 'rgb(0, 82, 235)'
    draw(foil)
  }
  stamp((ctx) => {
    ctx.lineWidth = unit * 0.55
    ctx.strokeRect(unit * 6, unit * 6, w - unit * 12, h - unit * 12)
    ctx.lineWidth = unit * 0.22
    ctx.strokeRect(unit * 7.6, unit * 7.6, w - unit * 15.2, h - unit * 15.2)
  })

  let textTop = h * 0.4
  if (plate) {
    const x = (w - plate.width) / 2
    const y = unit * 14
    ink.fillStyle = 'rgba(0,0,0,.28)'
    ink.fillRect(x - unit * 0.6, y - unit * 0.4, plate.width + unit * 1.2, plate.height + unit * 1.4)
    ink.drawImage(plate, x, y)
    foil.fillStyle = 'rgb(0, 150, 0)'
    foil.fillRect(x, y, plate.width, plate.height)
    textTop = y + plate.height + unit * 5
  }
  const room = h - unit * 12 - textTop
  const size = Math.min(unit * 8.4, room * 0.3)
  const lines = wrap(ink, source.title, `500 ${size}px ${SERIF}`, w - unit * 26, 2)
  stamp((ctx) => {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.font = `500 ${size}px ${SERIF}`
    lines.forEach((line, i) => ctx.fillText(line, w / 2, textTop + i * size * 1.16))
    if (source.author) {
      ctx.font = `italic ${size * 0.5}px ${SERIF}`
      ctx.fillText(clip(ctx, source.author, w - unit * 26), w / 2, textTop + lines.length * size * 1.16 + size * 0.4)
    }
  })

  const texture = (canvas: HTMLCanvasElement, space: THREE.ColorSpace) => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = space
    t.anisotropy = 8
    return t
  }
  return { color, map: texture(map, THREE.SRGBColorSpace), finish: texture(finish, THREE.NoColorSpace) }
}

async function firstPage(source: BookSource, maxW: number, maxH: number, signal: AbortSignal): Promise<HTMLCanvasElement | null> {
  try {
    const size = await source.size(1)
    const scale = Math.min(maxW / size.width, maxH / size.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(size.width * scale))
    canvas.height = Math.max(1, Math.round(size.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const box = { x: 0, y: 0, width: canvas.width, height: canvas.height }
    await source.draw(1, canvas, box, signal)
    return canvas
  } catch {
    return null
  }
}

/** Tecido no tom mais presente da primeira página, sempre escuro para a película aparecer. */
function clothFrom(page: HTMLCanvasElement, title: string): string {
  const probe = document.createElement('canvas')
  probe.width = probe.height = 24
  const ctx = probe.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(page, 0, 0, 24, 24)
  const { data } = ctx.getImageData(0, 0, 24, 24)
  const hsl = { h: 0, s: 0, l: 0 }
  const pixel = new THREE.Color()
  let x = 0
  let y = 0
  let weight = 0
  for (let i = 0; i < data.length; i += 4) {
    pixel.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255).getHSL(hsl)
    const w = hsl.s * (1 - Math.abs(hsl.l * 2 - 1))
    x += Math.cos(hsl.h * Math.PI * 2) * w
    y += Math.sin(hsl.h * Math.PI * 2) * w
    weight += w
  }
  if (weight / 576 < 0.03) return pickCloth(title)
  const hue = (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1
  return `hsl(${Math.round(hue * 360)}, 42%, 21%)`
}

function pickCloth(title: string): string {
  let hash = 0
  for (const c of title) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return CLOTHS[hash % CLOTHS.length]
}

function wrap(ctx: CanvasRenderingContext2D, text: string, font: string, width: number, max: number): string[] {
  ctx.font = font
  const lines: string[] = ['']
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1]
    const next = last ? `${last} ${word}` : word
    if (ctx.measureText(next).width <= width || !last) lines[lines.length - 1] = next
    else if (lines.length < max) lines.push(word)
    else {
      lines[lines.length - 1] = `${last}…`
      break
    }
  }
  return lines.map((line) => clip(ctx, line, width))
}

function clip(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let short = text
  while (short.length > 1 && ctx.measureText(`${short}…`).width > width) short = short.slice(0, -1)
  return `${short.trimEnd()}…`
}

/** Papel de guarda em ondas penteadas, no tom do tecido. */
function paintEndpaper(cloth: THREE.Color): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const hsl = { h: 0, s: 0, l: 0 }
  cloth.getHSL(hsl)
  const tone = (s: number, l: number) => `hsl(${hsl.h * 360} ${s}% ${l}%)`
  ctx.fillStyle = tone(16, 74)
  ctx.fillRect(0, 0, 1024, 1024)
  const random = seeded(23)
  const inks = [tone(20, 62), tone(18, 70), tone(14, 80), tone(24, 55)]
  for (let y = -40; y < 1070; y += 13) {
    ctx.strokeStyle = inks[Math.floor(random() * inks.length)]
    ctx.lineWidth = 2 + random() * 5
    ctx.globalAlpha = 0.6
    ctx.beginPath()
    for (let x = 0; x <= 1024; x += 8) {
      const comb = Math.abs(((x / 64) % 2) - 1)
      ctx.lineTo(x, y + comb ** 1.6 * 46 + Math.sin(x / 90 + y / 60) * 9)
    }
    ctx.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}
