import * as THREE from 'three'

/**
 * Sombra que nasce nítida no ponto de contato e se desfaz com a distância, como a de uma
 * janela ou de um abajur. Cada amostra é um raio até um ponto da fonte de luz, conferido em
 * três alturas: rente à superfície, perto dela e longe, onde o raio já se afastou do centro.
 * O `radius` da luz passa a ser a largura máxima da penumbra, em milésimos do mapa.
 */
const SOFT = /* glsl */ `
				float reach = shadowRadius * 0.001;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				int taps = shadowMapSize.x > 3000.0 ? 18 : shadowMapSize.x > 1500.0 ? 12 : 8;
				int used = 0;
				shadow = 0.0;
				for ( int i = 0; i < 18; i ++ ) {
					if ( i >= taps ) break;
					// As quatro primeiras já cobrem o disco: se concordam, não há penumbra aqui.
					if ( i == 4 && ( shadow == 0.0 || shadow == 4.0 ) ) break;
					vec2 offset = vogelDiskSample( ( i * 7 + taps - 1 ) % taps, taps, phi ) * reach;
					vec3 ray = vec3( offset, - length( offset ) * SOFT_SLOPE );
					float lit = texture( shadowMap, shadowCoord.xyz + ray );
					lit = min( lit, texture( shadowMap, shadowCoord.xyz + ray * 0.28 ) );
					shadow += min( lit, texture( shadowMap, shadowCoord.xyz + ray * 0.05 ) );
					used ++;
				}
				shadow /= float( used );
			}`

/** Precisa rodar antes de qualquer material ser compilado. */
export function installSoftShadows(): void {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment
  const start = chunk.indexOf('// Hardware PCF with LinearFilter')
  const end = chunk.indexOf(') * 0.2;', start)
  const close = chunk.indexOf('}', end) + 1
  if (start < 0 || end < 0 || chunk.includes('SOFT_SLOPE')) return
  THREE.ShaderChunk.shadowmap_pars_fragment = `#define SOFT_SLOPE 1.6\n${chunk.slice(0, start)}${SOFT}${chunk.slice(close)}`
}
