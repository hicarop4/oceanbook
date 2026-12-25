/** Decide a forma do livro a partir do tamanho das páginas do documento. */

export interface Size {
  width: number
  height: number
}

export interface Rect extends Size {
  x: number
  y: number
}

/** `side`: lombada vertical, páginas lado a lado. `top`: lombada horizontal, como um calendário. */
export type Binding = 'side' | 'top'
export type BindingChoice = 'auto' | Binding
/** Lado da lombada em que uma página fica; com ela no topo, `left` é a de cima. */
export type Side = 'left' | 'right'

export interface BookPlan {
  binding: Binding
  /** Largura ÷ altura da página, do ponto de vista de quem lê. */
  pageAspect: number
  /** Medidas da folha em relação à lombada, em unidades da cena. */
  leaf: { reach: number; spine: number }
  /** Tamanho de uma página e do livro aberto como o leitor os vê, em unidades da cena. */
  page: Size
  spread: Size
}

/** Maior livro aberto que o suporte comporta. */
const FRAME: Size = { width: 3, height: 2.1 }
const LANDSCAPE_FROM = 1.12
/** Além destes limites a página é centralizada em uma folha de proporção plausível. */
const MIN_ASPECT = 0.45
const MAX_ASPECT = 2.4

export function planBook(pages: Size[], choice: BindingChoice = 'auto'): BookPlan {
  const pageAspect = clamp(dominantAspect(pages), MIN_ASPECT, MAX_ASPECT)
  const binding = choice === 'auto' ? (pageAspect >= LANDSCAPE_FROM ? 'top' : 'side') : choice

  const shape: Size =
    binding === 'side' ? { width: pageAspect * 2, height: 1 } : { width: pageAspect, height: 2 }
  const scale = Math.min(FRAME.width / shape.width, FRAME.height / shape.height)
  const page = { width: pageAspect * scale, height: scale }
  const spread = { width: shape.width * scale, height: shape.height * scale }
  const leaf = binding === 'side' ? { reach: page.width, spine: page.height } : { reach: page.height, spine: page.width }
  return { binding, pageAspect, leaf, page, spread }
}

/** Retângulo (0..1) que a página ocupa na folha, inteira e centralizada. */
export function fitPage(page: Size, leafAspect: number): Rect {
  const ratio = page.width / page.height / leafAspect
  // Diferenças de até 1% são arredondamento do PDF, não outro formato.
  if (Math.abs(ratio - 1) < 0.01) return { x: 0, y: 0, width: 1, height: 1 }
  if (ratio > 1) return { x: 0, y: (1 - 1 / ratio) / 2, width: 1, height: 1 / ratio }
  return { x: (1 - ratio) / 2, y: 0, width: ratio, height: 1 }
}

function dominantAspect(pages: Size[]): number {
  const groups: { aspect: number; count: number }[] = []
  for (const { width, height } of pages) {
    const aspect = width / height
    const group = groups.find((g) => Math.abs(g.aspect / aspect - 1) < 0.02)
    if (group) group.count++
    else groups.push({ aspect, count: 1 })
  }
  // Em empate vale o formato que aparece primeiro.
  return groups.reduce((best, g) => (g.count > best.count ? g : best), groups[0] ?? { aspect: 0.707, count: 0 }).aspect
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
