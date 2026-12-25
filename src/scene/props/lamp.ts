import * as THREE from 'three'
import { fuse } from '../fuse'
import { lathe } from '../shapes'
import { repeatUv, type Surfaces } from '../surfaces'
import { brassMaterial } from './common'

/** Luminária de banqueiro: latão e cúpula de vidro verde, leitosa por dentro. */
export class Lamp {
  readonly group = new THREE.Group()
  /** Facho sobre a mesa, com sombra. */
  readonly beam = new THREE.SpotLight('#ffc27d', 0, 9, 1.16, 0.85, 1.7)
  /** O pouco que escapa em volta e acende o próprio latão. */
  private readonly spill = new THREE.PointLight('#ffb768', 0, 5, 1.8)
  private readonly shade: THREE.MeshPhysicalMaterial
  private readonly lining: THREE.MeshStandardMaterial
  private readonly bulb = new THREE.MeshBasicMaterial()

  constructor(surfaces: Surfaces) {
    const brass = brassMaterial(surfaces)
    this.shade = new THREE.MeshPhysicalMaterial({
      color: '#0a4a35', emissive: '#22a06b', emissiveIntensity: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.52, specularIntensity: 1,
    })
    this.shade.onBeforeCompile = (shader) => {
      // O vidro brilha mais perto do tubo e escurece nas pontas.
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= 0.25 + 1.6 * exp(-vAt.x * vAt.x * 9.0) * smoothstep(0.3, 0.02, abs(vAt.y - 0.1));')
    }
    this.lining = new THREE.MeshStandardMaterial({ color: '#f4efe0', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.4, side: THREE.BackSide })

    const cup = new THREE.Group()
    cup.position.set(0, 1.42, 0.24)
    const glass = new THREE.Mesh(shadeGeometry(1.02, 0.27), this.shade)
    const inside = new THREE.Mesh(shadeGeometry(1.0, 0.262), this.lining)
    glass.castShadow = true
    cup.add(glass, inside)

    const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.52, 8, 20), this.bulb)
    tube.rotation.z = Math.PI / 2
    tube.position.set(0, 1.45, 0.26)
    const curve = new THREE.CatmullRomCurve3([[0, 1.3, 0], [0, 1.52, 0.01], [0, 1.66, 0.09], [0, 1.7, 0.2], [0, 1.68, 0.24]].map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    const neck = new THREE.TubeGeometry(curve, 28, 0.017, 14)
    repeatUv(neck, 1, 1)
    const arm = new THREE.Mesh(neck, brass)
    arm.castShadow = true
    const knob = lathe([[0, 0.1], [0.018, 0.095], [0.026, 0.07], [0.014, 0.05], [0.022, 0.03], [0.05, 0.012], [0.055, 0]], brass)
    knob.position.set(0, 1.685, 0.24)
    // Corrente de puxar o interruptor.
    const chain = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 10, 8), brass, 17)
    for (let i = 0; i < 17; i++) chain.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0.2, 1.4 - i * 0.0185, 0.3))
    chain.castShadow = true

    this.group.add(
      lathe([[0, 0.002], [0.33, 0], [0.345, 0.012], [0.34, 0.034], [0.3, 0.052], [0.29, 0.066], [0.2, 0.078], [0.1, 0.092], [0.062, 0.13], [0.05, 0.19], [0.066, 0.215], [0.05, 0.24], [0.03, 0.27], [0, 0.27]], brass, [3, 1]),
      lathe([[0.026, 0.2], [0.022, 0.6], [0.034, 0.625], [0.034, 0.655], [0.022, 0.68], [0.02, 1.24], [0.032, 1.26], [0.032, 1.29], [0.018, 1.32]], brass, [1, 2]),
      arm, cup, tube, knob, chain, this.beam, this.beam.target, this.spill,
    )
    fuse(this.group)
    this.beam.position.set(0, 1.44, 0.26)
    this.beam.target.position.set(0, 0, 0.62)
    this.beam.castShadow = true
    Object.assign(this.beam.shadow.camera, { near: 0.1, far: 10 })
    this.beam.shadow.bias = -0.0006
    this.beam.shadow.normalBias = 0.01
    this.beam.shadow.radius = 26
    tube.castShadow = false
    this.spill.position.set(0, 1.2, 0.5)
    this.group.position.set(-2.5, 0, -0.75)
    this.group.rotation.y = 0.32
  }

  set level(level: number) {
    this.beam.intensity = level * 9
    this.spill.intensity = level * 0.9
    this.shade.emissiveIntensity = level * 0.75
    this.lining.emissiveIntensity = level * 2.2
    this.bulb.color.setRGB(1, 0.82, 0.55).multiplyScalar(0.12 + level * 6)
  }
}

/** Meia-cana com as pontas arredondadas. */
function shadeGeometry(length: number, radius: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 60, 36)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const along = p.getX(i) * 2
    const around = (p.getY(i) + 0.5) * Math.PI * 1.04 - 0.02 * Math.PI
    const taper = Math.pow(Math.max(0, 1 - Math.abs(along) ** 7), 0.5) * 0.35 + 0.65
    p.setXYZ(i, (along * length) / 2, Math.sin(around) * radius * taper, Math.cos(around) * radius * taper)
  }
  geometry.computeVertexNormals()
  return geometry
}
