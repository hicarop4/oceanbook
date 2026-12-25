import * as THREE from 'three'
import { between, seeded } from '../random'

interface MotesOptions {
  count: number
  size: number
  area: { x: [number, number]; y: [number, number]; z: [number, number] }
  seed: number
}

/** Pontos de luz à deriva: poeira no sol ou vaga-lumes. */
export class Motes {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly color = new THREE.Color()

  constructor({ count, size, area, seed }: MotesOptions) {
    const random = seeded(seed)
    const position = new Float32Array(count * 3)
    const phase = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      position.set([between(random, ...area.x), between(random, ...area.y), between(random, ...area.z)], i * 3)
      phase[i] = random() * 100
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1))
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uLevel: { value: 0 }, uWind: { value: 0 }, uScale: { value: 900 }, uSize: { value: size }, uColor: { value: this.color },
      },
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
    this.points = new THREE.Points(geometry, material)
    this.points.frustumCulled = false
  }

  /** Altura da tela em pixels físicos, para os pontos terem o mesmo tamanho em qualquer tela. */
  set scale(pixels: number) {
    this.points.material.uniforms.uScale.value = pixels
  }

  update(time: number, level: number, wind: number): void {
    const { uniforms } = this.points.material
    this.points.visible = level > 0.01
    uniforms.uTime.value = time
    uniforms.uLevel.value = level
    uniforms.uWind.value = wind
  }
}
