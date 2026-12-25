import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { GRAIN } from './fullscreen'

/** Reflexo real da cena no tampo da mesa, borrado conforme o verniz. */
export class Reflection {
  private readonly mirror: Reflector
  private readonly amount = { value: 0 }
  private readonly size = { value: new THREE.Vector2(1, 1) }
  private readonly matrix = { value: new THREE.Matrix4() }

  constructor(private readonly desk: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>) {
    this.mirror = new Reflector(new THREE.PlaneGeometry(1, 1), { multisample: 0, clipBias: 0.002 })
    this.mirror.rotation.x = -Math.PI / 2
    this.mirror.updateMatrixWorld()
    const image = this.mirror.getRenderTarget().texture
    image.generateMipmaps = true
    image.minFilter = THREE.LinearMipmapLinearFilter

    desk.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uMirror: { value: image }, uMirrorOn: this.amount, uMirrorSize: this.size, uToMirror: this.matrix })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uToMirror;\nvarying vec4 vMirror;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvMirror = uToMirror * modelMatrix * vec4(transformed, 1.0);')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          uniform sampler2D uMirror;
          uniform float uMirrorOn;
          uniform vec2 uMirrorSize;
          varying vec4 vMirror;
          ${GRAIN}
          vec3 mirrored(vec3 bump, float roughness) {
            vec2 at = vMirror.xy / vMirror.w + bump.xy * vec2(0.05, 0.09);
            // A imagem reduzida já vem borrada; as amostras em volta apagam os quadradinhos dela.
            float level = 1.2 + roughness * roughness * 9.0;
            float turn = grain(gl_FragCoord.xy) * 6.2831853;
            vec3 sum = vec3(0.0);
            for (int i = 0; i < 9; i++) {
              float r = sqrt((float(i) + 0.5) / 9.0), a = float(i) * 2.3999632 + turn;
              // Reflexo em superfície áspera estica na vertical, na direção de quem olha.
              vec2 offset = vec2(cos(a), sin(a) * 2.2) * r * exp2(level) * 0.9 / uMirrorSize;
              sum += min(textureLod(uMirror, clamp(at + offset, 0.002, 0.998), level).rgb, 12.0);
            }
            return sum / 9.0;
          }`,
        )
        .replace(
          '#include <lights_fragment_maps>',
          /* glsl */ `#include <lights_fragment_maps>
          #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
            radiance = mix(radiance, mirrored(normal - nonPerturbedNormal, material.roughness), uMirrorOn);
          #endif`,
        )
    }
  }

  /** `width` e `height` em pixels; zero desliga e deixa só o reflexo ambiente. */
  resize(width: number, height: number): void {
    this.amount.value = width > 0 ? 1 : 0
    if (!width) return
    this.mirror.getRenderTarget().setSize(Math.round(width), Math.round(height))
    this.size.value.set(width, height)
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.amount.value) return
    this.desk.visible = false
    this.mirror.onBeforeRender(renderer, scene, camera, this.mirror.geometry, this.mirror.material as THREE.Material, null as unknown as THREE.Group)
    this.desk.visible = true
    const { textureMatrix } = (this.mirror.material as THREE.ShaderMaterial).uniforms
    // O espelho projeta a partir do próprio plano; o tampo usa coordenadas do mundo.
    this.matrix.value.copy(textureMatrix.value).multiply(this.mirror.matrixWorld.clone().invert())
  }
}
