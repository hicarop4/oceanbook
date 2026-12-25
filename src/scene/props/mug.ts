import * as THREE from 'three'
import { seeded } from '../../random'
import { fuse } from '../fuse'
import { lathe } from '../shapes'
import { repeatUv, type Surfaces } from '../surfaces'
import { painted } from './common'

/** Caneca de cerâmica com café e vapor. */
export class Mug {
  readonly group = new THREE.Group()
  private readonly steam: THREE.ShaderMaterial

  constructor(surfaces: Surfaces) {
    const glaze = new THREE.MeshPhysicalMaterial({ ...surfaces.get('ceramic'), clearcoat: 0.8, clearcoatRoughness: 0.06 })
    const cup = lathe(
      [[0, 0.012], [0.085, 0.012], [0.09, 0], [0.105, 0.002], [0.128, 0.03], [0.142, 0.1], [0.145, 0.27], [0.139, 0.281], [0.132, 0.272], [0.129, 0.1], [0.11, 0.04], [0, 0.034]],
      glaze, [3, 1.4],
    )
    const bow = new THREE.CatmullRomCurve3([[-0.138, 0.235], [-0.185, 0.243], [-0.225, 0.2], [-0.226, 0.135], [-0.192, 0.082], [-0.136, 0.068]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
    const tube = new THREE.TubeGeometry(bow, 40, 0.0165, 16)
    tube.scale(1, 1, 1.35)
    repeatUv(tube, 1, 0.4)
    const handle = new THREE.Mesh(tube, glaze)
    handle.castShadow = handle.receiveShadow = true
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.131, 64), new THREE.MeshPhysicalMaterial({ map: coffeeSurface(), roughness: 0.06, ior: 1.34 }))
    coffee.rotation.x = -Math.PI / 2
    coffee.position.y = 0.238
    coffee.receiveShadow = true
    this.steam = steamMaterial()
    const plume = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.75, 6, 18), this.steam)
    plume.position.y = 0.6
    this.group.add(cup, handle, coffee, plume)
    fuse(this.group)
    this.group.position.set(-1.98, 0, 0.42)
  }

  update(time: number, wind: number): void {
    this.steam.uniforms.uTime.value = time
    this.steam.uniforms.uWind.value = wind
  }
}

function coffeeSurface(): THREE.Texture {
  return painted(256, 256, (ctx) => {
    const tone = ctx.createRadialGradient(128, 128, 60, 128, 128, 128)
    tone.addColorStop(0, '#1c0d06')
    tone.addColorStop(0.86, '#24110a')
    tone.addColorStop(0.95, '#7a4a26')
    tone.addColorStop(1, '#3a1d10')
    ctx.fillStyle = tone
    ctx.fillRect(0, 0, 256, 256)
    const random = seeded(8)
    for (let i = 0; i < 60; i++) {
      const a = random() * Math.PI * 2
      const r = 112 + random() * 11
      ctx.fillStyle = `rgba(196, 140, 86, ${0.25 + random() * 0.4})`
      ctx.beginPath()
      ctx.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 0.8 + random() * 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

function steamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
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
        float body = smoothstep(0.0, 0.12, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.5);
        gl_FragColor = vec4(vec3(0.95, 0.96, 0.98), smoothstep(0.2, 0.95, a) * edge * body * 0.42);
      }`,
  })
}
