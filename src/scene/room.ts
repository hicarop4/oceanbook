import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { between, seeded } from '../random'
import type { Weather } from './weather'
import type { Opening } from './window-view'
import { woodTextures } from './wood'

export const OPENING: Opening = { x: 0, y: 0.62, width: 8.8, height: 4.7, z: -3.4 }

/** O quarto de leitura: mesa, janela, cortinas e os objetos que se mexem com o ambiente. */
export class Room {
  readonly group = new THREE.Group()
  readonly lampGlow: THREE.PointLight
  readonly fireGlow: THREE.PointLight
  private readonly curtains: Curtain[]
  private readonly leaves: { pivot: THREE.Group; phase: number; reach: number }[] = []
  private readonly record: THREE.Group
  private readonly tonearm: THREE.Group
  private readonly steam: THREE.ShaderMaterial
  private readonly dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly fireflies: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly shade: THREE.MeshPhysicalMaterial
  private readonly bulb: THREE.MeshBasicMaterial
  private readonly dial: THREE.MeshBasicMaterial
  private spin = 0

  constructor() {
    const oak = woodTextures([150, 112, 76], 5, 3)
    const walnut = woodTextures([98, 68, 48], 1, 8)
    const desk = new THREE.MeshStandardMaterial({ ...oak, roughness: 0.86, envMapIntensity: 0.9 })
    const dark = new THREE.MeshStandardMaterial({ ...walnut, roughness: 0.8, envMapIntensity: 0.8 })
    const paint = new THREE.MeshStandardMaterial({ color: '#2c4d47', roughness: 0.55 })
    const wall = new THREE.MeshStandardMaterial({ color: '#33564f', roughness: 0.96 })
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a257', roughness: 0.28, metalness: 1 })

    const top = this.box([15, 0.14, 11], [0, -0.07, 2.1], desk)
    scaleUv(top.geometry, 2.2, 1.4)
    this.window(paint, wall)
    this.curtains = [new Curtain(-1), new Curtain(1)]
    this.group.add(...this.curtains.map((c) => c.mesh))

    const lamp = this.lamp(brass)
    this.lampGlow = lamp.light
    this.shade = lamp.shade
    this.bulb = lamp.bulb
    const player = this.turntable(dark, brass)
    this.record = player.record
    this.tonearm = player.arm
    this.dial = player.dial
    this.steam = this.mug()
    this.plant()
    this.books()

    this.fireGlow = new THREE.PointLight('#ff8a3c', 0, 14, 1.8)
    this.fireGlow.position.set(4.2, 0.5, 2.4)
    this.group.add(this.fireGlow)

    this.dust = motes(150, 0.011, '#fff1d6', { x: [-3.4, 3.4], y: [0.2, 3.2], z: [-2.8, 2.2] }, 7)
    this.fireflies = motes(26, 0.05, '#d9ff8a', { x: [-4, 4], y: [0.35, 2.7], z: [-3.1, -0.9] }, 19)
    this.group.add(this.dust, this.fireflies)
  }

  update(time: number, dt: number, weather: Weather, lamp: number): void {
    const air = 0.12 + weather.wind + weather.storm * 0.35
    for (const curtain of this.curtains) curtain.update(time, air)
    for (const { pivot, phase, reach } of this.leaves) {
      const sway = Math.sin(time * 0.9 + phase) * 0.5 + Math.sin(time * 2.3 + phase * 2) * 0.28 * air
      pivot.rotation.z = reach + sway * 0.075 * air
      pivot.rotation.x = Math.cos(time * 0.7 + phase) * 0.05 * air
    }

    // O prato ganha e perde rotação aos poucos, como um motor de verdade.
    const playing = weather.music > 0.04 ? 1 : 0
    this.spin += (playing * 3.49 - this.spin) * Math.min(1, dt * 1.6)
    this.record.rotation.y -= this.spin * dt
    const armGoal = playing ? -0.42 - ((time * 0.0016) % 0.24) : 0.06
    this.tonearm.rotation.y += (armGoal - this.tonearm.rotation.y) * Math.min(1, dt * 1.4)
    this.dial.color.setRGB(1, 0.72, 0.32).multiplyScalar(0.15 + playing * 1.5)

    this.lampGlow.intensity = lamp * 5.2
    this.shade.emissiveIntensity = lamp * 0.85
    this.bulb.color.setRGB(1, 0.82, 0.55).multiplyScalar(0.12 + lamp * 3.2)
    const flicker = 0.72 + 0.16 * Math.sin(time * 9.7) + 0.12 * Math.sin(time * 23.1 + 1) + 0.1 * Math.sin(time * 5.3 + 2)
    this.fireGlow.intensity = weather.fire * flicker * 15
    this.fireGlow.position.y = 0.5 + 0.08 * Math.sin(time * 7.1)

    this.steam.uniforms.uTime.value = time
    this.steam.uniforms.uWind.value = weather.wind
    for (const [points, level] of [
      [this.dust, 0.32 + lamp * 0.25],
      [this.fireflies, weather.crickets * (0.35 + lamp * 0.65)],
    ] as const) {
      points.visible = level > 0.01
      points.material.uniforms.uTime.value = time
      points.material.uniforms.uLevel.value = level
      points.material.uniforms.uWind.value = weather.wind
    }
  }

  setPixelScale(pixels: number): void {
    this.dust.material.uniforms.uScale.value = pixels
    this.fireflies.material.uniforms.uScale.value = pixels
  }

  private box(size: [number, number, number], at: [number, number, number], material: THREE.Material, radius = 0.02) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 2, Math.min(radius, Math.min(...size) * 0.4)), material)
    mesh.position.set(...at)
    mesh.castShadow = mesh.receiveShadow = true
    this.group.add(mesh)
    return mesh
  }

  private window(paint: THREE.Material, wall: THREE.Material): void {
    const { width, height, y, z } = OPENING
    const right = width / 2
    this.box([20, y + 0.5, 0.3], [0, y / 2 - 0.25, z - 0.12], wall)
    for (const side of [-1, 1]) this.box([6, height + 2, 0.3], [side * (right + 3), y + height / 2, z - 0.12], wall)
    this.box([20, 2, 0.3], [0, y + height + 1, z - 0.12], wall)
    this.box([width + 0.5, 0.09, 0.62], [0, y - 0.03, z + 0.2], paint)
    for (const side of [-1, 1]) this.box([0.16, height, 0.2], [side * (right - 0.04), y + height / 2, z + 0.06], paint)
    for (const x of [-2.2, 0, 2.2]) this.box([x === 0 ? 0.14 : 0.085, height, 0.14], [x, y + height / 2, z + 0.06], paint)
    for (const h of [2.42, 4.6]) this.box([width, 0.085, 0.13], [0, y + h, z + 0.05], paint)
  }

  /** Luminária de banqueiro: base de latão e cúpula de vidro verde. */
  private lamp(brass: THREE.Material) {
    const group = new THREE.Group()
    group.position.set(-2.5, 0, -0.75)
    group.rotation.y = 0.32
    const base = lathe([[0, 0], [0.34, 0], [0.34, 0.035], [0.29, 0.06], [0.1, 0.085], [0.045, 0.13], [0.03, 0.2]], brass)
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 1.3, 16), brass)
    stem.position.y = 0.78
    const arm = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.017, 10, 24, Math.PI / 2), brass)
    arm.rotation.y = -Math.PI / 2
    arm.position.set(0, 1.4, 0.2)
    arm.scale.set(-1, 1, 1)
    const shade = new THREE.MeshPhysicalMaterial({
      color: '#0d5a41', emissive: '#1f9a68', emissiveIntensity: 0, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide,
    })
    const cup = new THREE.Mesh(shadeGeometry(1.02, 0.27), shade)
    cup.position.set(0, 1.42, 0.24)
    const bulb = new THREE.MeshBasicMaterial({ color: '#ffd9a0' })
    const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.5, 6, 14), bulb)
    tube.rotation.z = Math.PI / 2
    tube.position.set(0, 1.44, 0.26)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), brass)
    knob.position.set(0, 1.71, 0.24)
    const light = new THREE.PointLight('#ffc27d', 0, 9, 1.7)
    light.position.set(0, 1.26, 0.34)
    for (const mesh of [base, stem, arm, cup]) mesh.castShadow = true
    group.add(base, stem, arm, cup, tube, knob, light)
    this.group.add(group)
    return { light, shade, bulb }
  }

  private turntable(wood: THREE.Material, brass: THREE.Material) {
    const group = new THREE.Group()
    group.position.set(2.75, 0, -0.55)
    group.rotation.y = -0.22
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.2, 1.08, 3, 0.03), wood)
    body.position.y = 0.13
    const record = new THREE.Group()
    record.position.set(-0.16, 0.25, 0)
    const vinyl = new THREE.MeshPhysicalMaterial({ color: '#08090a', roughness: 0.5, bumpMap: grooves(), bumpScale: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.35 })
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.012, 72), vinyl)
    const label = new THREE.Mesh(new THREE.CircleGeometry(0.16, 40), new THREE.MeshStandardMaterial({ map: recordLabel(), roughness: 0.7 }))
    label.rotation.x = -Math.PI / 2
    label.position.y = 0.0075
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 10), brass)
    pin.position.y = 0.02
    record.add(disc, label, pin)
    const arm = new THREE.Group()
    arm.position.set(0.52, 0.29, -0.36)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 20), brass)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.74, 10), brass)
    tube.rotation.x = Math.PI / 2
    tube.position.set(0, 0.03, 0.32)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.09), brass)
    head.position.set(0, 0.012, 0.7)
    arm.add(post, tube, head)
    const dial = new THREE.MeshBasicMaterial({ color: '#ffb84d' })
    const lit = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), dial)
    lit.position.set(0.58, 0.14, 0.545)
    group.add(body, record, arm, lit)
    group.traverse((o) => {
      o.castShadow = o.receiveShadow = true
    })
    this.group.add(group)
    return { record, arm, dial }
  }

  private mug(): THREE.ShaderMaterial {
    const group = new THREE.Group()
    group.position.set(-1.98, 0, 0.42)
    const glaze = new THREE.MeshPhysicalMaterial({ color: '#e7e4d6', roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide })
    const cup = lathe([[0, 0.015], [0.1, 0.01], [0.125, 0.03], [0.142, 0.12], [0.145, 0.27], [0.139, 0.278], [0.131, 0.27], [0.127, 0.12], [0.1, 0.04], [0, 0.035]], glaze)
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.017, 12, 28), glaze)
    handle.position.set(-0.155, 0.15, 0.02)
    handle.scale.y = 1.12
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.13, 36), new THREE.MeshStandardMaterial({ color: '#2a140a', roughness: 0.12 }))
    coffee.rotation.x = -Math.PI / 2
    coffee.position.y = 0.235
    const steam = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uWind: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vUv; uniform float uTime, uWind;
        void main() { vUv = uv; vec3 p = position;
          p.x += (sin(uv.y * 5.0 - uTime * 0.9) * 0.05 + uWind * 0.2 * uv.y) * uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uTime;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.54); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 p = vec2(vUv.x * 3.0, vUv.y * 2.4 - uTime * 0.34);
          float a = n(p + n(p * 1.6 + 4.0) * 1.3) * n(p * 2.3 + 9.0) * 1.7;
          float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
          float body = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.5);
          gl_FragColor = vec4(vec3(0.95, 0.96, 0.98), smoothstep(0.2, 0.95, a) * edge * body * 0.42);
        }`,
    })
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.75, 6, 18), steam)
    plume.position.y = 0.6
    group.add(cup, handle, coffee, plume)
    cup.castShadow = handle.castShadow = cup.receiveShadow = coffee.receiveShadow = true
    this.group.add(group)
    return steam
  }

  private plant(): void {
    const group = new THREE.Group()
    group.position.set(3.55, 0, -2.05)
    const pot = lathe(
      [[0, 0], [0.24, 0], [0.33, 0.44], [0.36, 0.45], [0.36, 0.52], [0.31, 0.52], [0.29, 0.42], [0, 0.42]],
      new THREE.MeshStandardMaterial({ color: '#8d9c94', roughness: 0.75, side: THREE.DoubleSide }),
    )
    pot.castShadow = pot.receiveShadow = true
    group.add(pot)
    const random = seeded(31)
    const blade = leafBlade()
    for (let i = 0; i < 17; i++) {
      const green = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(between(random, 0.29, 0.38), between(random, 0.32, 0.5), between(random, 0.16, 0.27)),
        roughness: 0.48,
        side: THREE.DoubleSide,
      })
      const turn = new THREE.Group()
      turn.position.y = 0.42
      turn.rotation.y = i * 2.4 + random() * 0.5
      const pivot = new THREE.Group()
      const reach = -between(random, 0.12, 0.75)
      const mesh = new THREE.Mesh(blade, green)
      mesh.scale.setScalar(between(random, 0.75, 1.35))
      mesh.castShadow = true
      pivot.add(mesh)
      turn.add(pivot)
      group.add(turn)
      this.leaves.push({ pivot, phase: random() * 6.3, reach })
    }
    this.group.add(group)
  }

  private books(): void {
    const random = seeded(44)
    let y = 0
    for (const color of ['#6d2f3a', '#2b4d63', '#a98d56', '#3f5a43']) {
      const w = between(random, 0.95, 1.25)
      const t = between(random, 0.1, 0.17)
      const d = between(random, 0.7, 0.82)
      const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.85 })
      const paper = new THREE.MeshStandardMaterial({ color: '#d9d0ba', roughness: 0.95 })
      const book = new THREE.Group()
      const part = (size: [number, number, number], at: [number, number, number], m: THREE.Material) => {
        const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 2, 0.008), m)
        mesh.position.set(...at)
        mesh.castShadow = mesh.receiveShadow = true
        book.add(mesh)
      }
      part([w, 0.018, d], [0, 0.009, 0], cloth)
      part([w, 0.018, d], [0, t - 0.009, 0], cloth)
      part([w, t, 0.018], [0, t / 2, d / 2 - 0.009], cloth)
      part([w - 0.05, t - 0.03, d - 0.05], [0, t / 2, -0.012], paper)
      book.position.set(-3.55 + between(random, -0.05, 0.05), y, -2.0)
      book.rotation.y = between(random, -0.16, 0.2)
      this.group.add(book)
      y += t
    }
  }
}

/** Cortina de linho: dobras fixas no alto, soltas embaixo, infladas pelo vento. */
class Curtain {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  private readonly rest: Float32Array

  constructor(private readonly side: -1 | 1) {
    const geometry = new THREE.PlaneGeometry(1.75, 5, 44, 20)
    this.rest = (geometry.attributes.position.array as Float32Array).slice()
    const linen = new THREE.MeshStandardMaterial({ color: '#d5d8cb', roughness: 0.95, side: THREE.DoubleSide, transparent: true, opacity: 0.94 })
    this.mesh = new THREE.Mesh(geometry, linen)
    this.mesh.position.set(side * 4.05, 2.75, -2.62)
    this.mesh.castShadow = this.mesh.receiveShadow = true
  }

  update(time: number, air: number): void {
    const { array } = this.mesh.geometry.attributes.position
    for (let i = 0; i < array.length; i += 3) {
      const x = this.rest[i]
      const y = this.rest[i + 1]
      const loose = (2.5 - y) / 5
      const billow = Math.sin(time * 0.8 + this.side + y * 0.7) * 0.5 + Math.sin(time * 1.9 + x * 2.2 + y) * 0.25 + 0.5
      array[i] = x - this.side * loose * loose * air * (0.16 + 0.34 * billow)
      array[i + 2] = Math.sin(x * 21 + Math.sin(time * 0.6 + y) * 0.25 * loose) * (0.055 + 0.03 * loose) + loose * loose * air * billow * 0.55
    }
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }
}

function lathe(points: [number, number][], material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 56), material)
}

/** Meia-cana com as pontas arredondadas. */
function shadeGeometry(length: number, radius: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 30, 18)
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

function leafBlade(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 6, 16)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const across = p.getX(i) * 2
    const along = p.getY(i) + 0.5
    const width = along < 0.28 ? 0.012 : Math.sin(((along - 0.28) / 0.72) ** 0.8 * Math.PI) * 0.13
    p.setXYZ(i, along * along * 0.42 - Math.abs(across) * width * 0.35, along * 1.05 - along ** 3 * 0.24, across * width)
  }
  geometry.computeVertexNormals()
  return geometry
}

function grooves(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, 512, 512)
  const random = seeded(2)
  for (let r = 90; r < 250; r += 1.7) {
    const v = 90 + random() * 90
    ctx.strokeStyle = `rgb(${v},${v},${v})`
    ctx.beginPath()
    ctx.arc(256, 256, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  return new THREE.CanvasTexture(canvas)
}

function recordLabel(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#d8a24a'
  ctx.fillRect(0, 0, 256, 256)
  ctx.fillStyle = '#1d4a47'
  ctx.fillRect(0, 128, 256, 128)
  ctx.fillStyle = '#f1ecd9'
  ctx.font = '600 34px "Literata Variable", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillText('Lo-fi', 128, 92)
  ctx.fillText('Lado A', 128, 190)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function motes(count: number, size: number, color: string, area: { x: number[]; y: number[]; z: number[] }, seed: number) {
  const random = seeded(seed)
  const position = new Float32Array(count * 3)
  const phase = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    position[i * 3] = between(random, area.x[0], area.x[1])
    position[i * 3 + 1] = between(random, area.y[0], area.y[1])
    position[i * 3 + 2] = between(random, area.z[0], area.z[1])
    phase[i] = random() * 100
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uWind: { value: 0 }, uScale: { value: 900 }, uSize: { value: size }, uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      attribute float phase; varying float vGlow;
      uniform float uTime, uScale, uSize, uWind;
      void main() {
        vec3 p = position;
        float t = uTime * (0.09 + uWind * 0.25);
        p += vec3(sin(t + phase), sin(t * 0.7 + phase * 1.7) * 0.7, cos(t * 0.8 + phase * 0.6)) * 0.42;
        vGlow = pow(0.5 + 0.5 * sin(uTime * 0.8 + phase * 3.1), 3.0);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = max(1.5, uSize * uScale / -view.z);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying float vGlow; uniform vec3 uColor; uniform float uLevel;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(uColor * (0.4 + vGlow), exp(-d * d * 4.0) * vGlow * uLevel * smoothstep(1.0, 0.7, d));
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return points
}

function scaleUv(geometry: THREE.BufferGeometry, x: number, y: number): void {
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * x, uv.getY(i) * y)
}
