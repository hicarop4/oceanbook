import * as THREE from 'three'
import type { CurlPoint } from './curl'
import { seeded } from '../random'

/** O miolo de um lado do livro: topo, corte lateral, cabeça e pé, com as linhas das folhas. */
export class PageBlock {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly position: THREE.BufferAttribute
  private readonly uv: THREE.BufferAttribute

  constructor(
    private readonly spine: number,
    private readonly segments: number,
    material: THREE.MeshStandardMaterial,
  ) {
    // Quatro faixas (cabeça, pé, topo, corte) com dois vértices por amostra.
    const samples = segments + 1
    const count = samples * 6 + 4
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage)
    const index: number[] = []
    for (let strip = 0; strip < 3; strip++) {
      const base = strip * samples * 2
      for (let i = 0; i < segments; i++) {
        const a = base + i * 2
        index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
      }
    }
    const edge = samples * 6
    index.push(edge, edge + 1, edge + 2, edge + 2, edge + 1, edge + 3)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', this.position)
    geometry.setAttribute('uv', this.uv)
    geometry.setIndex(index)
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
  }

  /** Acompanha a curva da página de cima; `thickness` controla quantas linhas de folha aparecem. */
  shape(profile: CurlPoint[], thickness: number): void {
    this.mesh.visible = thickness > 0.002
    if (!this.mesh.visible) return
    const half = this.spine / 2
    const lines = thickness * 9
    const top = 0.0025
    let k = 0
    const put = (x: number, y: number, z: number, u: number, v: number) => {
      this.position.setXYZ(k, x, y, z)
      this.uv.setXY(k, u, v)
      k++
    }
    const step = (profile.length - 1) / this.segments
    const sample = (i: number) => profile[Math.round(i * step)]
    for (const z of [-half, half]) {
      for (let i = 0; i <= this.segments; i++) {
        const { x, y } = sample(i)
        put(x, 0, z, x, 0)
        put(x, Math.max(0, y - top), z, x, lines)
      }
    }
    for (let i = 0; i <= this.segments; i++) {
      const { x, y } = sample(i)
      put(x, Math.max(0, y - top), -half, x, lines)
      put(x, Math.max(0, y - top), half, x, lines)
    }
    // O corte fica levemente inclinado: as folhas de baixo avançam mais que as de cima.
    const end = profile[profile.length - 1]
    const foot = end.x + Math.sign(end.x) * thickness * 0.16
    put(foot, 0, -half, 0, 0)
    put(end.x, Math.max(0, end.y - top), -half, 0, lines)
    put(foot, 0, half, this.spine, 0)
    put(end.x, Math.max(0, end.y - top), half, this.spine, lines)
    this.position.needsUpdate = true
    this.uv.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }

  dispose(): void {
    this.mesh.geometry.dispose()
  }
}

export function blockMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const random = seeded(11)
  ctx.fillStyle = '#efe9da'
  ctx.fillRect(0, 0, 64, 256)
  for (let y = 0; y < 256; y += 2) {
    const shade = 176 + random() * 70
    ctx.fillStyle = `rgba(${shade}, ${shade - 7}, ${shade - 22}, ${0.35 + random() * 0.55})`
    ctx.fillRect(0, y, 64, 1 + random())
  }
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map, roughness: 0.94, side: THREE.DoubleSide, envMapIntensity: 0.5 })
}
