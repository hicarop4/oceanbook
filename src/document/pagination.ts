/** Onde o leitor está no livro e o que acontece quando avança ou volta. */

export type View = 'spread' | 'single'

export interface Position {
  /** Folhas já viradas para a esquerda; -1 com o livro fechado. */
  turned: number
  /** Página em foco; `null` com o livro fechado. */
  page: number | null
}

export const CLOSED: Position = { turned: -1, page: null }

export function open(): Position {
  return { turned: 0, page: 1 }
}

export function isClosed(at: Position): boolean {
  return at.turned < 0
}

/** Maior número de folhas que se pode virar sem chegar a um par vazio. */
export function lastTurn(pageCount: number): number {
  return Math.floor(pageCount / 2)
}

/** Página impressa em cada lado. A frente da folha `n` é `2n + 1` e o verso, `2n + 2`. */
export function pagesAt(at: Position, pageCount: number): { left: number | null; right: number | null } {
  if (isClosed(at)) return { left: null, right: null }
  const left = at.turned * 2
  const right = left + 1
  return { left: left >= 1 ? left : null, right: right <= pageCount ? right : null }
}

export function positionOf(page: number, pageCount: number, view: View): Position {
  const target = Math.min(pageCount, Math.max(1, Math.round(page)))
  const at = { turned: Math.floor(target / 2), page: target }
  return view === 'single' ? at : settle(at, pageCount)
}

export function step(at: Position, direction: 1 | -1, pageCount: number, view: View): Position {
  if (isClosed(at)) return direction === 1 ? open() : CLOSED
  if (view === 'single') {
    const page = (at.page ?? 1) + direction
    return page < 1 ? CLOSED : positionOf(page, pageCount, view)
  }
  const turned = at.turned + direction
  if (turned < 0) return CLOSED
  return settle({ turned: Math.min(turned, lastTurn(pageCount)), page: null }, pageCount)
}

/** No par, a página em foco é a primeira visível. */
function settle(at: Position, pageCount: number): Position {
  const { left, right } = pagesAt(at, pageCount)
  return { turned: at.turned, page: left ?? right }
}
