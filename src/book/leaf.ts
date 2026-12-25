import * as THREE from 'three'
import type { Binding, Side } from '../document/layout'
import { foldLeaf, leafProfile, type Fold, type Layer, type LeafShape } from './curl'
import { paperMaterial, type Paper } from './paper-material'

const ALONG = 40
const ACROSS = 8

export interface LeafMotion {
  progress: number
  bend: number
  flutter: number
  /** Quanto a parte segurada sai na frente do resto da folha. */
  twist: number
  /** Onde a folha é segurada, 0 (cabeça) a 1 (pé). */
  grab: number
}

/** Uma folha com frente e verso, presa na lombada e dobrável. */
export class Leaf {
  readonly group = new THREE.Group()
  readonly front: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  readonly back: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly position: THREE.BufferAttribute
  private readonly normal: THREE.BufferAttribute
  private readonly spine: number

  constructor(
    { reach, spine }: { reach: number; spine: number },
    binding: Binding,
    paper: Paper,
    loose: boolean,
  ) {
    this.spine = spine
    const count = (ALONG + 1) * (ACROSS + 1)
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.front = this.sheet(binding, 'right', reach, paperMaterial(paper, THREE.FrontSide, loose))
    this.back = this.sheet(binding, 'left', reach, paperMaterial(paper, THREE.BackSide, loose))
    this.front.castShadow = this.back.castShadow = loose
    this.group.add(this.front, this.back)
  }

  /** A dobra que o movimento pede, em cada faixa da cabeça ao pé. */
  static fold(motion: LeafMotion): Fold[] {
    const swing = Math.sin(Math.PI * Math.min(1, Math.max(0, motion.progress)))
    return Array.from({ length: ACROSS + 1 }, (_, j) => {
      const lead = motion.twist * (0.5 - Math.abs(j / ACROSS - motion.grab)) * swing
      const progress = Math.min(1, Math.max(0, motion.progress + lead))
      return foldLeaf({ progress, bend: motion.bend, flutter: motion.flutter * swing }, ALONG)
    })
  }

  pose(shape: LeafShape, folds: Fold[], layer?: Layer): void {
    const rows = folds.map((fold) => leafProfile(shape, fold, layer))
    const p = this.position.array as Float32Array
    const n = this.normal.array as Float32Array
    const dz = this.spine / ACROSS
    let k = 0
    for (let j = 0; j <= ACROSS; j++) {
      const row = rows[j]
      const before = rows[Math.max(0, j - 1)]
      const after = rows[Math.min(ACROSS, j + 1)]
      const run = dz * (Math.min(ACROSS, j + 1) - Math.max(0, j - 1))
      for (let i = 0; i <= ALONG; i++, k += 3) {
        const { x, y, angle } = row[i]
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        // Normal = tangente ao longo da lombada × tangente ao longo da folha.
        const tx = after[i].x - before[i].x
        const ty = after[i].y - before[i].y
        const nx = -run * sin
        const ny = run * cos
        const nz = tx * sin - ty * cos
        const length = Math.hypot(nx, ny, nz) || 1
        p[k] = x
        p[k + 1] = y
        p[k + 2] = -this.spine / 2 + j * dz
        n[k] = nx / length
        n[k + 1] = ny / length
        n[k + 2] = nz / length
      }
    }
    this.position.needsUpdate = true
    this.normal.needsUpdate = true
  }

  dispose(): void {
    for (const mesh of [this.front, this.back]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }

  private sheet(binding: Binding, side: Side, reach: number, material: THREE.MeshStandardMaterial) {
    const uv = new Float32Array((ALONG + 1) * (ACROSS + 1) * 2)
    const real = new Float32Array((ALONG + 1) * (ACROSS + 1) * 2)
    const spine = new Float32Array((ALONG + 1) * (ACROSS + 1))
    const index: number[] = []
    for (let j = 0, k = 0; j <= ACROSS; j++) {
      for (let i = 0; i <= ALONG; i++, k++) {
        const [u, v] = pageUv(binding, side, i / ALONG, j / ACROSS)
        uv[k * 2] = u
        uv[k * 2 + 1] = v
        real[k * 2] = (i / ALONG) * reach
        real[k * 2 + 1] = (j / ACROSS) * this.spine
        spine[k] = i / ALONG
        if (i < ALONG && j < ACROSS) {
          const a = k
          const b = k + ALONG + 1
          index.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', this.position)
    geometry.setAttribute('normal', this.normal)
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geometry.setAttribute('uv1', new THREE.BufferAttribute(real, 2))
    geometry.setAttribute('spine', new THREE.BufferAttribute(spine, 1))
    geometry.setIndex(index)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    return mesh
  }
}

/**
 * Coordenada na imagem da página para um ponto da folha.
 * `s` vai da lombada à borda e `t` da cabeça ao pé da lombada. Com encadernação no topo o livro
 * inteiro é girado um quarto de volta, e a imagem gira junto para continuar de pé.
 */
export function pageUv(binding: Binding, side: Side, s: number, t: number): [number, number] {
  if (binding === 'side') return [side === 'right' ? s : 1 - s, 1 - t]
  return [1 - t, side === 'right' ? 1 - s : s]
}
