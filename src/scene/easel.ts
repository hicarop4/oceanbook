import * as THREE from 'three'
import type { Book } from '../book/book'
import { box } from './shapes'
import type { Surfaces } from './surfaces'

const TILT = THREE.MathUtils.degToRad(70)
const LEDGE = { y: 0.17, z: 0.5 }

/** Suporte de mesa em madeira, com canaleta e batente, na medida do livro. */
export class Easel {
  /** O livro entra aqui, já inclinado para o leitor. */
  readonly group = new THREE.Group()
  private readonly back: THREE.Mesh
  private readonly ledge: THREE.Mesh
  private readonly lip: THREE.Mesh
  private readonly wood: THREE.MeshPhysicalMaterial

  constructor(surfaces: Surfaces) {
    this.wood = new THREE.MeshPhysicalMaterial({ ...surfaces.get('walnut'), clearcoat: 0.35, clearcoatRoughness: 0.3 })
    this.back = this.part()
    this.ledge = this.part()
    this.lip = this.part()
  }

  hold(book: Book): void {
    this.group.add(book.group)
    const { width, height } = book.footprint
    // O pé do livro apoia na canaleta; livros menores deixam mais do suporte à vista.
    const half = height / 2
    this.group.position.set(0, LEDGE.y + Math.sin(TILT) * half, LEDGE.z - Math.cos(TILT) * half)
    this.group.rotation.x = TILT
    const board = { width: Math.max(1.5, width * 0.8), height: Math.max(1.1, height * 0.86) }
    const shelf = Math.max(1.7, width * 0.9)
    this.shape(this.back, [board.width, 0.05, board.height], [0, -0.062, half - board.height / 2])
    this.shape(this.ledge, [shelf, 0.36, 0.045], [0, 0.07, half + 0.028])
    this.shape(this.lip, [shelf, 0.035, 0.075], [0, 0.225, half + 0.002])
  }

  /** A medida só vem com o livro, em `hold`. */
  private part(): THREE.Mesh {
    const mesh = box([1, 1, 1], [0, 0, 0], this.wood)
    this.group.add(mesh)
    return mesh
  }

  /** Refeita na medida, para o veio e os cantos não esticarem. */
  private shape(mesh: THREE.Mesh, size: [number, number, number], at: [number, number, number]): void {
    mesh.geometry.dispose()
    mesh.geometry = box(size, at, this.wood, { radius: 0.014, tile: 1.8, along: 'x' }).geometry
    mesh.position.set(...at)
  }
}
