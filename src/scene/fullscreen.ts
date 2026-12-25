import * as THREE from 'three'

/** Vértices de um retângulo do tamanho da imagem; `vUv` vai de 0 a 1. */
export const COVER = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** Ruído em malha regular: espalha as amostras de pontos vizinhos sem formar manchas. */
export const GRAIN = /* glsl */ `
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`

/** Desenha uma imagem inteira com um material só. */
export class FullScreen {
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.Camera()
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))

  constructor() {
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  /** Pede a compilação e volta na hora; `compiled` diz quando terminou. */
  compile(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    const before = renderer.getRenderTarget()
    this.quad.material = material
    renderer.setRenderTarget(target)
    renderer.compile(this.scene, this.camera)
    renderer.setRenderTarget(before)
  }

  /** `clear: false` soma ao que já está em `target`. */
  draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear = true): void {
    const before = renderer.getRenderTarget()
    this.quad.material = material
    renderer.autoClear = clear
    renderer.setRenderTarget(target)
    renderer.render(this.scene, this.camera)
    renderer.setRenderTarget(before)
    renderer.autoClear = true
  }
}
