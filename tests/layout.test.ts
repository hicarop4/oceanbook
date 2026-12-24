import { describe, expect, it } from 'vitest'
import { fitPage, planBook } from '../src/document/layout'

const A4 = { width: 595, height: 842 }
const A4_LANDSCAPE = { width: 842, height: 595 }
const SLIDE = { width: 960, height: 540 }

describe('planBook', () => {
  it('encaderna páginas em retrato pela lateral, com o par lado a lado', () => {
    const plan = planBook([A4, A4, A4])
    expect(plan.binding).toBe('side')
    expect(plan.spread.width / plan.spread.height).toBeCloseTo(1.413, 2)
  })

  it('encaderna páginas em paisagem pelo topo, com uma página acima da outra', () => {
    const plan = planBook([SLIDE, SLIDE])
    expect(plan.binding).toBe('top')
    expect(plan.spread.width / plan.spread.height).toBeCloseTo(0.889, 2)
    // a folha gira em torno da borda comprida: o alcance é a altura da página
    expect(plan.leaf.spine / plan.leaf.reach).toBeCloseTo(1.778, 2)
  })

  it('mantém páginas quadradas na encadernação lateral', () => {
    expect(planBook([{ width: 500, height: 500 }]).binding).toBe('side')
  })

  it('respeita a encadernação escolhida pelo leitor', () => {
    expect(planBook([SLIDE], 'side').binding).toBe('side')
    expect(planBook([A4], 'top').binding).toBe('top')
  })

  it('usa o formato mais comum quando o PDF mistura tamanhos', () => {
    const plan = planBook([A4_LANDSCAPE, A4, A4, SLIDE, A4])
    expect(plan.binding).toBe('side')
    expect(plan.pageAspect).toBeCloseTo(0.707, 2)
  })

  it('cabe sempre na mesma moldura, de recibos estreitos a panorâmicas', () => {
    for (const page of [A4, SLIDE, { width: 200, height: 2400 }, { width: 4000, height: 300 }]) {
      const { spread } = planBook([page])
      expect(spread.width).toBeLessThanOrEqual(3.0001)
      expect(spread.height).toBeLessThanOrEqual(2.1001)
      expect(Math.min(spread.width, spread.height)).toBeGreaterThan(0.7)
    }
  })
})

describe('fitPage', () => {
  it('preenche a folha quando a página tem o formato do livro', () => {
    expect(fitPage(A4, 595 / 842)).toEqual({ x: 0, y: 0, width: 1, height: 1 })
  })

  it('centraliza sem cortar uma página em paisagem dentro de um livro em retrato', () => {
    const rect = fitPage({ width: 200, height: 100 }, 0.5)
    expect(rect).toEqual({ x: 0, y: 0.375, width: 1, height: 0.25 })
  })

  it('centraliza sem cortar uma página estreita', () => {
    expect(fitPage({ width: 100, height: 400 }, 1)).toEqual({ x: 0.375, y: 0, width: 0.25, height: 1 })
  })
})
