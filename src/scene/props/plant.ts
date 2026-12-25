import * as THREE from 'three'
import { between, seeded } from '../../random'
import { lathe } from '../shapes'
import { repeatUv, type Surfaces } from '../surfaces'
import { transmit } from '../translucency'

/** Vaso com folhas que balançam no vento da janela. */
export class Plant {
  readonly group = new THREE.Group()
  private readonly leaves: { pivot: THREE.Group; phase: number; reach: number }[] = []

  constructor(surfaces: Surfaces) {
    const clay = new THREE.MeshStandardMaterial({ ...surfaces.get('plaster'), color: '#a25f3f' })
    this.group.add(lathe([[0, 0], [0.235, 0], [0.33, 0.43], [0.355, 0.435], [0.365, 0.45], [0.365, 0.515], [0.355, 0.525], [0.318, 0.525], [0.308, 0.5], [0.3, 0.44], [0, 0.44]], clay, [3, 1]))
    const soil = new THREE.Mesh(new THREE.CircleGeometry(0.305, 40), new THREE.MeshStandardMaterial({ color: '#1d140e', roughness: 1 }))
    soil.rotation.x = -Math.PI / 2
    soil.position.y = 0.465
    soil.receiveShadow = true
    this.group.add(soil)

    const random = seeded(31)
    const blade = leafBlade()
    const greens = ['#4f7a35', '#3d6b38', '#5f8440'].map((color) => {
      const green = new THREE.MeshPhysicalMaterial({ ...surfaces.get('leaf'), color, side: THREE.DoubleSide, clearcoat: 0.25, clearcoatRoughness: 0.4 })
      green.onBeforeCompile = (shader) => {
        shader.fragmentShader = transmit(shader.fragmentShader, '0.6', 'vec3(0.95, 1.25, 0.4)')
      }
      return green
    })
    for (let i = 0; i < 21; i++) {
      const turn = new THREE.Group()
      turn.position.y = 0.42
      turn.rotation.y = i * 2.4 + random() * 0.5
      const pivot = new THREE.Group()
      const mesh = new THREE.Mesh(blade, greens[i % greens.length])
      mesh.scale.setScalar(between(random, 0.75, 1.35))
      mesh.castShadow = mesh.receiveShadow = true
      pivot.add(mesh)
      turn.add(pivot)
      this.group.add(turn)
      this.leaves.push({ pivot, phase: random() * 6.3, reach: -between(random, 0.12, 0.75) })
    }
    this.group.position.set(3.55, 0, -2.05)
  }

  update(time: number, air: number): void {
    for (const { pivot, phase, reach } of this.leaves) {
      const sway = Math.sin(time * 0.9 + phase) * 0.5 + Math.sin(time * 2.3 + phase * 2) * 0.28 * air
      pivot.rotation.z = reach + sway * 0.075 * air
      pivot.rotation.x = Math.cos(time * 0.7 + phase) * 0.05 * air
    }
  }
}

function leafBlade(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 8, 24)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const across = p.getX(i) * 2
    const along = p.getY(i) + 0.5
    const width = along < 0.28 ? 0.012 : Math.max(0.002, Math.sin(((along - 0.28) / 0.72) ** 0.8 * Math.PI) * 0.13)
    // Calha no meio e borda levemente ondulada.
    const wave = Math.sin(along * 21 + across) * 0.006 * Math.abs(across)
    p.setXYZ(i, along * along * 0.42 - Math.abs(across) ** 1.4 * width * 0.4 + wave, along * 1.05 - along ** 3 * 0.24, across * width)
  }
  repeatUv(geometry, 1, 1)
  geometry.computeVertexNormals()
  return geometry
}
