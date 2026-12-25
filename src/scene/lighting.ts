import * as THREE from 'three'
import type { Daylight } from './daylight'
import type { Shafts } from './pipeline'
import type { Lamp } from './props/lamp'
import type { Weather } from './weather'

const WARM = new THREE.Color('#ffd7a3')
const COLD = new THREE.Color('#c3d2ff')
/** Lado do mapa de sombra para o qual as folgas foram acertadas. */
const FINEST = 4096
/** Segundos entre dois retratos do quarto para os reflexos. */
const PORTRAIT_PAUSE = 0.3

/** As luzes do quarto e o retrato dele que aparece refletido nos materiais. */
export class Lighting {
  readonly group = new THREE.Group()
  /** Luz de leitura, larga e macia, vinda da frente do quarto. */
  private readonly key = new THREE.SpotLight('#ffffff', 60, 0, 0.46, 0.8, 2)
  /** Sol ou lua entrando pela janela. */
  private readonly beam = new THREE.DirectionalLight('#ffffff', 2)
  private readonly ambient = new THREE.HemisphereLight('#ffffff', '#5b4334', 1)
  /** Folga das sombras de cada luz, medida no mapa mais fino. */
  private readonly slack: { shadow: THREE.LightShadow; bias: number; normalBias: number }[]
  private readonly pmrem: THREE.PMREMGenerator
  private readonly surroundings: Surroundings
  private environment: THREE.WebGLRenderTarget | null = null
  private age = Infinity
  readonly shafts: Shafts

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly lamp: Lamp,
    view: THREE.Texture,
  ) {
    this.pmrem = new THREE.PMREMGenerator(renderer)
    this.surroundings = new Surroundings(view)
    const { key, beam } = this
    key.position.set(-2.7, 5, 4.9)
    key.target.position.set(0.1, 1, 0)
    key.castShadow = true
    Object.assign(key.shadow.camera, { near: 2, far: 14 })
    key.shadow.bias = -0.0008
    key.shadow.normalBias = 0.024
    key.shadow.radius = 30

    beam.castShadow = true
    // O alcance longo faz da fonte um disco pequeno: penumbra curta, como a do sol.
    Object.assign(beam.shadow.camera, { left: -6.5, right: 6.5, top: 5.5, bottom: -4, near: 0.5, far: 80 })
    beam.shadow.bias = -0.00016
    beam.shadow.normalBias = 0.016
    beam.shadow.radius = 14
    beam.target.position.set(0, 0.8, 0)
    this.shafts = { light: beam, color: new THREE.Color() }
    this.group.add(key, key.target, beam, beam.target, this.ambient)
    this.slack = [key, beam, lamp.beam].map(({ shadow }) => ({ shadow, bias: shadow.bias, normalBias: shadow.normalBias }))
  }

  /** Lado dos mapas de sombra, em pixels. */
  set shadowSize(size: number) {
    for (const { shadow, bias, normalBias } of this.slack) {
      // Pontos maiores no mapa pedem mais folga, senão a superfície faz sombra em si mesma.
      shadow.bias = (bias * FINEST) / size
      shadow.normalBias = (normalBias * FINEST) / size
      shadow.mapSize.set(size, size)
    }
  }

  /** Refaz os reflexos no próximo quadro. */
  invalidate(): void {
    this.surroundings.forget()
    this.age = Infinity
  }

  update(dt: number, light: Daylight, weather: Weather, flash: number, lamp: number): void {
    const gloom = 1 - 0.55 * Math.min(1, weather.rain * 0.7 + weather.storm * 0.5)
    const night = light.stars

    // A luz da página soma o quarto e a luminária, e nunca cai a ponto de cansar a leitura.
    const lampShare = lamp * (0.25 + night * 0.35)
    this.key.color.copy(light.key).lerp(WARM, Math.min(0.6, lampShare))
    this.key.intensity = light.keyPower * (0.72 + 0.28 * gloom) * (0.8 + 0.45 * lamp)
    this.beam.position.set(light.sunX * 9, 1.4 + light.sunY * 10, -9)
    this.beam.color.copy(light.beam).lerp(COLD, Math.min(1, flash))
    this.beam.intensity = light.beamPower * gloom ** 2 + flash * 5
    this.ambient.color.copy(light.room).lerp(COLD, Math.min(0.7, flash * 0.5))
    this.ambient.intensity = light.roomPower * (0.7 + 0.3 * gloom) + flash * 0.8
    this.lamp.beam.shadow.autoUpdate = lamp > 0.01
    this.shafts.color.copy(this.beam.color).multiplyScalar(this.beam.intensity * light.haze)

    // Caro de recalcular, então só enquanto a luz muda.
    this.age += dt
    if (this.age > PORTRAIT_PAUSE && this.surroundings.paint(light, gloom, lamp)) {
      this.age = 0
      const next = this.pmrem.fromScene(this.surroundings.scene, 0.012)
      this.environment?.dispose()
      this.environment = next
      this.scene.environment = next.texture
    }
    this.scene.environmentIntensity = 0.55 + 0.25 * (1 - night)
  }
}

/** Versão simplificada do quarto, com a paisagem de verdade na janela, usada só para os reflexos. */
class Surroundings {
  readonly scene = new THREE.Scene()
  private readonly walls = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })
  private readonly desk = new THREE.MeshBasicMaterial()
  private readonly view: THREE.MeshBasicMaterial
  private readonly sun = new THREE.MeshBasicMaterial()
  private readonly ceiling = new THREE.MeshBasicMaterial()
  private readonly lamp = new THREE.MeshBasicMaterial()
  private readonly frame = new THREE.MeshBasicMaterial()
  private signature = ''

  constructor(view: THREE.Texture) {
    this.view = new THREE.MeshBasicMaterial({ map: view })
    const shell = new THREE.BoxGeometry(14, 8, 12)
    // Paredes mais escuras embaixo, como em qualquer quarto.
    const tones = Float32Array.from({ length: shell.attributes.position.count * 3 }, (_, i) => (shell.attributes.position.getY(Math.floor(i / 3)) > 0 ? 1.25 : 0.4))
    shell.setAttribute('color', new THREE.BufferAttribute(tones, 3))
    const place = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, turn = 0) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.rotation.x = turn
      this.scene.add(mesh)
    }
    this.scene.add(new THREE.Mesh(shell, this.walls))
    place(new THREE.PlaneGeometry(9, 4.6), this.view, 0, 1.6, -4.4)
    place(new THREE.PlaneGeometry(0.9, 0.9), this.sun, 2.4, 1.6, -4.35)
    for (const x of [-4.4, -2.2, 0, 2.2, 4.4]) place(new THREE.PlaneGeometry(0.17, 4.6), this.frame, x, 1.6, -4.3)
    for (const y of [-0.7, 1.7, 3.9]) place(new THREE.PlaneGeometry(9, 0.12), this.frame, 0, y, -4.3)
    place(new THREE.PlaneGeometry(14, 9), this.desk, 0, -1.1, 0.5, -Math.PI / 2)
    place(new THREE.PlaneGeometry(3.4, 2.2), this.ceiling, -2.4, 3.6, 3.2, Math.PI * 0.7)
    place(new THREE.SphereGeometry(0.4, 16, 12), this.lamp, -3, 0.6, -0.9)
  }

  forget(): void {
    this.signature = ''
  }

  /** Devolve `true` se algo mudou desde o último retrato. */
  paint(light: Daylight, gloom: number, lamp: number): boolean {
    const signature = [light.horizon.r, light.horizon.b, light.zenith.g, light.roomPower, gloom, lamp].map((n) => n.toFixed(2)).join()
    if (signature === this.signature) return false
    this.signature = signature
    this.walls.color.copy(light.room).multiplyScalar(0.17 * light.roomPower)
    this.desk.color.setRGB(0.3, 0.17, 0.085).multiplyScalar(0.25 + 0.6 * light.roomPower)
    this.view.color.setScalar(1.7)
    this.frame.color.copy(light.room).multiplyScalar(0.05 * light.roomPower)
    this.sun.color.copy(light.sun).multiplyScalar(9 * light.sunPower * gloom ** 3)
    this.ceiling.color.copy(light.key).multiplyScalar(1.7 + lamp * 1.6)
    this.lamp.color.setRGB(1, 0.72, 0.42).multiplyScalar(lamp * 9)
    return true
  }
}
