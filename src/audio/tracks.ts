/** Duração de cada trecho em segundos, em compassos inteiros; o arquivo ainda traz o fim das últimas notas. */
export const TRACKS = {
  'lofi-tarde': (32 * 4 * 60) / 76,
  'lofi-madrugada': (24 * 4 * 60) / 64,
  piano: (24 * 4 * 60) / 58,
  bossa: (24 * 8 * 60) / 126,
} as const

/** Trechos de cada música, que se revezam. */
export const PARTS = 2
