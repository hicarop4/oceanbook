import * as THREE from 'three'

/** Ajustes de papel compartilhados por todas as páginas do livro. */
export interface PaperLook {
  tint: { value: THREE.Color }
  /** Quanto da luz atravessa a folha quando ela está contra a janela ou a luminária. */
  glow: { value: number }
}

export function paperLook(): PaperLook {
  return { tint: { value: new THREE.Color('#ffffff') }, glow: { value: 0.34 } }
}

/**
 * Papel: difuso, com fibra discreta, sombra de costura junto à lombada e luz que atravessa a folha.
 * A geometria precisa do atributo `spine`, 0 na lombada e 1 na borda.
 */
export function paperMaterial(map: THREE.Texture, look: PaperLook, side: THREE.Side): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, side, roughness: 0.86, metalness: 0, envMapIntensity: 0.55 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = look.tint
    shader.uniforms.uGlow = look.glow
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float spine;\nvarying float vSpine;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpine = spine;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform vec3 uTint;
        uniform float uGlow;
        varying float vSpine;
        float fiberHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float fiber(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(fiberHash(i), fiberHash(i + vec2(1, 0)), f.x),
                     mix(fiberHash(i + vec2(0, 1)), fiberHash(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        // O viés negativo mantém o texto nítido quando a página está inclinada.
        vec4 ink = texture2D(map, vMapUv, -0.7);
        // A fibra some antes de ficar menor que um pixel, para não cintilar.
        float close = 1.0 - smoothstep(0.15, 0.6, length(fwidth(vMapUv)) * 420.0);
        float grain = fiber(vMapUv * vec2(420.0, 90.0)) * 0.6 + fiber(vMapUv * vec2(70.0, 420.0)) * 0.4;
        diffuseColor.rgb *= ink.rgb * uTint * (1.0 - 0.03 * grain * close);`,
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        /* glsl */ `#include <lights_physical_pars_fragment>
        void RE_Direct_Paper(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal,
          const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight) {
          RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          float behind = saturate(-dot(geometryNormal, directLight.direction));
          reflectedLight.directDiffuse += behind * uGlow * directLight.color * vec3(1.0, 0.93, 0.8) * BRDF_Lambert(material.diffuseColor);
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Paper`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float seam = 1.0 - 0.42 * exp(-vSpine * 34.0) - 0.16 * exp(-vSpine * 9.0);
        outgoingLight *= seam;
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => 'papel'
  return material
}
