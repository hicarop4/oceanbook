import { ShaderChunk } from 'three'

/**
 * Relevo mais miúdo que um pixel faz o brilho da luz piscar em pontinhos, que parecem bordas
 * serrilhadas. Vista de longe, a média das direções do relevo fica mais curta quanto mais ele
 * varia ali dentro (a ideia de Toksvig), e o brilho se espalha na mesma medida.
 * Precisa rodar antes de qualquer material ser compilado.
 */
export function installSteadyHighlights(): void {
  if (ShaderChunk.normal_fragment_maps.includes('reliefSpread')) return
  ShaderChunk.normal_fragment_maps = ShaderChunk.normal_fragment_maps.replaceAll('mapN.xy *= normalScale;', 'reliefSpread = 1.0 - min( 1.0, length( mapN ) );\n\tmapN.xy *= normalScale;')
  ShaderChunk.normal_fragment_begin = `float reliefSpread = 0.0;\n${ShaderChunk.normal_fragment_begin}`
  ShaderChunk.lights_physical_fragment = ShaderChunk.lights_physical_fragment.replace(
    'material.roughness = min( material.roughness, 1.0 );',
    `// Um centésimo é só o arredondamento da textura.
material.roughness = min( sqrt( sqrt( pow4( material.roughness ) + 2.0 * max( 0.0, reliefSpread - 0.01 ) ) ), 1.0 );`,
  )
}
