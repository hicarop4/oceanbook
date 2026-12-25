import * as THREE from 'three'
import { between, seeded } from '../../random'
import { lathe } from '../shapes'
import { repeatUv, type Surfaces } from '../surfaces'
import { transmit } from '../translucency'

const LEAVES = 21
const GREENS = ['#4f7a35', '#3d6b38', '#5f8440']

/** Vaso com folhas que balançam no vento da janela. */
export class Plant {
  readonly group = new THREE.Group()
  private readonly leaves: THREE.InstancedMesh
  /** `base`: de onde a folha nasce, já virada para o lado dela. */
  private readonly habits: { base: THREE.Matrix4; size: number; phase: number; reach: number }[] = []

  constructor(surfaces: Surfaces) {
    const clay = new THREE.MeshStandardMaterial({ ...surfaces.get('plaster'), color: '#a25f3f' })
    this.group.add(lathe([[0, 0], [0.235, 0], [0.33, 0.43], [0.355, 0.435], [0.365, 0.45], [0.365, 0.515], [0.355, 0.525], [0.318, 0.525], [0.308, 0.5], [0.3, 0.44], [0, 0.44]], clay, [3, 1]))
    const soil = new THREE.Mesh(new THREE.CircleGeometry(0.305, 40), new THREE.MeshStandardMaterial({ color: '#1d140e', roughness: 1 }))
    soil.rotation.x = -Math.PI / 2
    soil.position.y = 0.465
    soil.receiveShadow = true
    this.group.add(soil)

    const green = new THREE.MeshPhysicalMaterial({ ...surfaces.get('leaf'), side: THREE.DoubleSide, clearcoat: 0.25, clearcoatRoughness: 0.4 })
    green.onBeforeCompile = (shader) => {
      shader.fragmentShader = transmit(shader.fragmentShader, '0.6', 'vec3(0.95, 1.25, 0.4)')
    }
    this.leaves = new THREE.InstancedMesh(leafBlade(), green, LEAVES)
    this.leaves.castShadow = this.leaves.receiveShadow = true
    this.leaves.frustumCulled = false
    this.group.add(this.leaves)
    const random = seeded(31)
    for (let i = 0; i < LEAVES; i++) {
      const base = new THREE.Matrix4().makeRotationY(i * 2.4 + random() * 0.5).setPosition(0, 0.42, 0)
      this.leaves.setColorAt(i, new THREE.Color(GREENS[i % GREENS.length]))
      this.habits.push({ base, size: between(random, 0.75, 1.35), phase: random() * 6.3, reach: -between(random, 0.12, 0.75) })
    }
    this.group.position.set(3.55, 0, -2.05)
  }

  update(time: number, air: number): void {
    this.habits.forEach(({ base, size, phase, reach }, i) => {
      const sway = Math.sin(time * 0.9 + phase) * 0.5 + Math.sin(time * 2.3 + phase * 2) * 0.28 * air
      TURN.set(Math.cos(time * 0.7 + phase) * 0.05 * air, 0, reach + sway * 0.075 * air)
      this.leaves.setMatrixAt(i, POSE.makeRotationFromEuler(TURN).scale(SIZE.setScalar(size)).premultiply(base))
    })
    this.leaves.instanceMatrix.needsUpdate = true
  }
}

const TURN = new THREE.Euler()
const POSE = new THREE.Matrix4()
const SIZE = new THREE.Vector3()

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
