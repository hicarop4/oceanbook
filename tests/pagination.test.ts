import { describe, expect, it } from 'vitest'
import { CLOSED, open, pagesAt, positionOf, step, type Position } from '../src/document/pagination'

function walk(from: Position, steps: number, pages: number, view: 'spread' | 'single') {
  const seen: Position[] = []
  let at = from
  for (let i = 0; i < steps; i++) {
    at = step(at, 1, pages, view)
    seen.push(at)
  }
  return seen
}

describe('par de páginas', () => {
  it('abre com a página 1 à direita, como um livro impresso', () => {
    expect(pagesAt(open(), 24)).toEqual({ left: null, right: 1 })
  })

  it('avança de duas em duas e para na última', () => {
    const pages = walk(open(), 4, 5, 'spread').map((p) => pagesAt(p, 5))
    expect(pages).toEqual([
      { left: 2, right: 3 },
      { left: 4, right: 5 },
      { left: 4, right: 5 },
      { left: 4, right: 5 },
    ])
  })

  it('termina com a última página à esquerda quando o total é par', () => {
    expect(pagesAt(positionOf(4, 4, 'spread'), 4)).toEqual({ left: 4, right: null })
  })

  it('volta até fechar o livro e abre de novo', () => {
    const closed = step(open(), -1, 10, 'spread')
    expect(closed).toEqual(CLOSED)
    expect(step(closed, -1, 10, 'spread')).toEqual(CLOSED)
    expect(pagesAt(step(closed, 1, 10, 'spread'), 10).right).toBe(1)
  })

  it('funciona com documento de uma página', () => {
    expect(pagesAt(step(open(), 1, 1, 'spread'), 1)).toEqual({ left: null, right: 1 })
  })
})

describe('uma página por vez', () => {
  it('passa por todas as páginas, uma a uma', () => {
    const read = [open(), ...walk(open(), 5, 5, 'single')].map((p) => p.page)
    expect(read).toEqual([1, 2, 3, 4, 5, 5])
  })

  it('só vira a folha a cada duas páginas', () => {
    expect(walk(open(), 4, 6, 'single').map((p) => p.turned)).toEqual([1, 1, 2, 2])
  })

  it('volta pelo mesmo caminho', () => {
    let at = positionOf(4, 6, 'single')
    const read: (number | null)[] = []
    for (let i = 0; i < 4; i++) {
      at = step(at, -1, 6, 'single')
      read.push(at.page)
    }
    expect(read).toEqual([3, 2, 1, null])
  })
})

describe('ir para uma página', () => {
  it('encontra o par que contém a página', () => {
    expect(pagesAt(positionOf(7, 24, 'spread'), 24)).toEqual({ left: 6, right: 7 })
    expect(pagesAt(positionOf(6, 24, 'spread'), 24)).toEqual({ left: 6, right: 7 })
  })

  it('limita números fora do documento', () => {
    expect(positionOf(999, 24, 'single').page).toBe(24)
    expect(positionOf(-3, 24, 'single').page).toBe(1)
  })
})
