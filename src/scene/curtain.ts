import * as THREE from 'three'
import type { Surfaces } from './surfaces'
import { transmit } from './translucency'

const WIDTH = 1.75
const HEIGHT = 5.1

/** Cortina de linho: pregas fixas no alto, soltas embaixo, infladas pelo vento e acesas pelo sol de trás. */
export class Curtain {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  private readonly rest: Float32Array

  constructor(private readonly side: -1 | 1, surfaces: Surfaces) {
    const geometry = new THREE.PlaneGeometry(WIDTH, HEIGHT, 120, 16)
    this.rest = (geometry.attributes.position.array as Float32Array).slice()
    const cloth = new Float32Array((this.rest.length / 3) * 2)
    // O pano real é bem mais largo que o vão que ele cobre: o resto está nas pregas.
    for (let i = 0; i < cloth.length / 2; i++) cloth.set([this.rest[i * 3] * 3.1, this.rest[i * 3 + 1] * 1.55], i * 2)
    geometry.setAttribute('uv1', new THREE.BufferAttribute(cloth, 2))
    const linen = new THREE.MeshStandardMaterial({ ...surfaces.get('linen'), color: '#d9d6c6', normalScale: new THREE.Vector2(0.8, 0.8), side: THREE.DoubleSide })
    linen.onBeforeCompile = (shader) => {
      shader.fragmentShader = transmit(shader.fragmentShader, '0.55', 'vec3(1.0, 0.94, 0.82)')
    }
    this.mesh = new THREE.Mesh(geometry, linen)
    this.mesh.position.set(side * 4.05, 2.75, -2.62)
    this.mesh.castShadow = this.mesh.receiveShadow = true
  }

  update(time: number, air: number): void {
    const { array } = this.mesh.geometry.attributes.position
    for (let i = 0; i < array.length; i += 3) {
      const x = this.rest[i]
      const y = this.rest[i + 1]
      const loose = (HEIGHT / 2 - y) / HEIGHT
      const billow = Math.sin(time * 0.8 + this.side + y * 0.7) * 0.5 + Math.sin(time * 1.9 + x * 2.2 + y) * 0.25 + 0.5
      // Pregas de larguras diferentes, que se abrem e se deslocam conforme descem.
      const wander = Math.sin(x * 3.1 + this.side) * 0.9 + Math.sin(y * 0.9 + x * 4) * 0.35 * loose + Math.sin(time * 0.6 + y) * 0.2 * loose
      const pleat = Math.sin(x * 24 + wander)
      array[i] = x + Math.cos(x * 24 + wander) * 0.02 - this.side * loose * loose * air * (0.16 + 0.34 * billow)
      array[i + 2] = (pleat + 0.25 * Math.sin(x * 47 + 1.3 + wander * 2)) * (0.062 + 0.035 * loose) + loose * loose * air * billow * 0.55
    }
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }
}
