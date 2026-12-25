import * as THREE from 'three'
import type { Surface } from '../scene/surfaces'
import { transmit } from '../scene/translucency'

/** O papel do livro, igual em todas as páginas. */
export interface Paper {
  /** Página ainda sem imagem. */
  blank: THREE.Texture
  fiber: Surface
  /** Cor escolhida pelo leitor. */
  tint: { value: THREE.Color }
}

/** Quanto da luz atravessa uma folha solta, contra a janela ou a luminária. */
const LOOSE_GLOW = 0.34

/**
 * Papel: difuso, com a fibra em relevo, sombra de costura junto à lombada e luz que atravessa a folha.
 * A geometria precisa do atributo `spine`, 0 na lombada e 1 na borda, e de `uv1` em tamanho real.
 * `loose`: folha no ar; a que descansa sobre o miolo não deixa passar luz.
 */
export function paperMaterial({ blank, fiber, tint }: Paper, side: THREE.Side, loose: boolean): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: blank, normalMap: fiber.normalMap, normalScale: new THREE.Vector2(0.32, 0.32), side, roughness: 0.82, metalness: 0, envMapIntensity: 0.55,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = tint
    shader.uniforms.uGlow = { value: loose ? LOOSE_GLOW : 0 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float spine;\nvarying float vSpine;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpine = spine;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uTint;
        uniform float uGlow;
        varying float vSpine;`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        // O viés negativo mantém o texto nítido quando a página está inclinada.
        vec4 ink = texture2D(map, vMapUv, -0.7);
        diffuseColor.rgb *= ink.rgb * uTint;`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float seam = 1.0 - 0.42 * exp(-vSpine * 34.0) - 0.16 * exp(-vSpine * 9.0);
        outgoingLight *= seam;
        #include <opaque_fragment>
        // Marca de página: o acabamento da imagem não mexe nas letras.
        gl_FragColor.a = 0.0;`,
      )
    shader.fragmentShader = transmit(shader.fragmentShader, 'uGlow', 'vec3(1.0, 0.93, 0.8)')
  }
  material.customProgramCacheKey = () => 'papel'
  return material
}
