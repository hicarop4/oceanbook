import * as THREE from 'three'
import { Curtain } from './curtain'
import type { Daylight } from './daylight'
import { fuse } from './fuse'
import { Motes } from './motes'
import { bookStack } from './props/book-stack'
import { brassMaterial } from './props/common'
import { glasses } from './props/glasses'
import { Lamp } from './props/lamp'
import { Mug } from './props/mug'
import { Plant } from './props/plant'
import { Turntable } from './props/turntable'
import { box, lathe, rod } from './shapes'
import type { Surfaces } from './surfaces'
import type { Weather } from './weather'
import type { Opening } from './window-view'

export const OPENING: Opening = { x: 0, y: 0.62, width: 8.8, height: 4.7, z: -3.4 }

/** O estado do quarto em um quadro da animação. */
export interface Moment {
  time: number
  dt: number
  weather: Weather
  light: Daylight
  /** Força da luminária agora. */
  lamp: number
  /** Sem poeira nem vaga-lumes no ar. */
  still: boolean
}

/** O quarto de leitura: mesa, janela, cortinas e os objetos que se mexem com o ambiente. */
export class Room {
  readonly group = new THREE.Group()
  readonly desk: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  readonly lamp: Lamp
  private readonly fire = new THREE.PointLight('#ff8a3c', 0, 14, 1.8)
  private readonly curtains: Curtain[]
  private frames = 0
  private readonly plant: Plant
  private readonly turntable: Turntable
  private readonly mug: Mug
  private readonly dust = new Motes({ count: 220, size: 0.0095, area: { x: [-3.6, 3.6], y: [0.2, 3.4], z: [-2.9, 2.2] }, seed: 7 })
  private readonly fireflies = new Motes({ count: 26, size: 0.05, area: { x: [-4, 4], y: [0.35, 2.7], z: [-3.1, -0.9] }, seed: 19 })

  constructor(surfaces: Surfaces) {
    const oak = new THREE.MeshStandardMaterial(surfaces.get('oak'))
    this.desk = box([15, 0.16, 11], [0, -0.08, 2.1], oak, { radius: 0.03, tile: 5.2, along: 'x' }) as typeof this.desk
    this.desk.castShadow = false
    this.group.add(this.window(surfaces))
    this.curtains = [new Curtain(-1, surfaces), new Curtain(1, surfaces)]
    for (const curtain of this.curtains) curtain.update(0, 0.12)
    this.lamp = new Lamp(surfaces)
    this.turntable = new Turntable(surfaces)
    this.mug = new Mug(surfaces)
    this.plant = new Plant(surfaces)
    const reading = glasses()
    reading.position.set(1.72, 0, 0.92)
    reading.rotation.y = -0.5
    this.fire.position.set(4.2, 0.5, 2.4)
    this.fireflies.color.set('#d9ff8a')
    this.group.add(
      this.desk, ...this.curtains.map((c) => c.mesh), this.lamp.group, this.turntable.group, this.mug.group, this.plant.group,
      bookStack(surfaces), reading, this.fire, this.dust.points, this.fireflies.points,
    )
  }

  update({ time, dt, weather, light, lamp, still }: Moment): void {
    const air = 0.12 + weather.wind + weather.storm * 0.35
    // O pano é lento e pesado de calcular: cada quadro cuida de um lado.
    this.curtains[this.frames++ % 2].update(time, air)
    this.plant.update(time, air)
    this.turntable.update(time, dt, weather.music > 0.04)
    this.mug.update(time, weather.wind)
    this.lamp.level = lamp

    const flicker = 0.72 + 0.16 * Math.sin(time * 9.7) + 0.12 * Math.sin(time * 23.1 + 1) + 0.1 * Math.sin(time * 5.3 + 2)
    this.fire.intensity = weather.fire * flicker * 15
    this.fire.position.y = 0.5 + 0.08 * Math.sin(time * 7.1)

    this.dust.color.copy(light.beam)
    this.dust.update(time, still ? 0 : 0.3 + lamp * 0.25, weather.wind)
    this.fireflies.update(time, still ? 0 : weather.crickets * (0.35 + lamp * 0.65), weather.wind)
  }

  /** Altura da tela em pixels físicos. */
  set pixelScale(pixels: number) {
    this.dust.scale = this.fireflies.scale = pixels
  }

  /** Parede em massa, moldura com ressalto, caixilhos e o trinco de latão. */
  private window(surfaces: Surfaces): THREE.Group {
    const frame = new THREE.Group()
    const { width, height, y, z } = OPENING
    const right = width / 2
    const wall = new THREE.MeshStandardMaterial({ ...surfaces.get('plaster'), color: '#33564f' })
    const paint = new THREE.MeshStandardMaterial({ ...surfaces.get('paint'), color: '#2c4d47' })
    const brass = brassMaterial(surfaces)
    // Os dois lados fazem sombra: sem isso um fio de sol passa rente à parede.
    wall.shadowSide = paint.shadowSide = THREE.DoubleSide
    const plaster = { radius: 0.015, tile: 2.4, along: 'x' } as const
    frame.add(
      box([20, y + 0.5, 0.3], [0, y / 2 - 0.25, z - 0.12], wall, plaster),
      box([20, 2, 0.3], [0, y + height + 1, z - 0.12], wall, plaster),
      ...[-1, 1].map((side) => box([6, height + 2, 0.3], [side * (right + 3), y + height / 2, z - 0.12], wall, plaster)),
      // Peitoril: tábua com o nariz arredondado e uma moldura embaixo.
      box([width + 0.62, 0.075, 0.66], [0, y - 0.03, z + 0.22], paint, { radius: 0.032, along: 'x' }),
      box([width + 0.42, 0.09, 0.05], [0, y - 0.112, z + 0.05], paint, { radius: 0.02, along: 'x' }),
    )
    // Cada peça é um caibro largo com um filete mais fino na frente.
    const bar = (size: [number, number], at: [number, number], depth: number) => {
      const upright = size[1] > size[0]
      const thin: [number, number, number] = upright ? [size[0] * 0.52, size[1], depth * 0.5] : [size[0], size[1] * 0.52, depth * 0.5]
      frame.add(
        box([...size, depth], [...at, z + depth / 2], paint, { radius: 0.014 }),
        box(thin, [...at, z + depth * 1.02], paint, { radius: 0.016, shift: 0.3 }),
      )
    }
    const middle = y + height / 2
    for (const side of [-1, 1]) bar([0.17, height], [side * (right - 0.04), middle], 0.17)
    for (const x of [-2.2, 2.2]) bar([0.085, height], [x, middle], 0.12)
    bar([0.15, height], [0, middle], 0.15)
    for (const h of [2.42, 4.6]) bar([width, 0.085], [0, y + h], 0.115)
    bar([width, 0.11], [0, y + 0.06], 0.13)

    const front = z + 0.24
    const plate = box([0.055, 0.34, 0.014], [0, y + 1.32, front], brass, { radius: 0.006 })
    const hub = lathe([[0, 0.045], [0.02, 0.043], [0.026, 0.03], [0.026, 0]], brass)
    hub.rotation.x = Math.PI / 2
    hub.position.set(0, y + 1.32, front)
    frame.add(plate, hub, rod([0, y + 1.32, front + 0.036], [0.012, y + 1.14, front + 0.036], 0.0115, brass))
    return fuse(frame)
  }
}
