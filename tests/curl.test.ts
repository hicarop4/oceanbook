import { describe, expect, it } from 'vitest'
import { leafProfile, type LeafShape } from '../src/book/curl'

const SHAPE: LeafShape = { reach: 1.5, gutter: 0.05, left: 0.04, right: 0.12 }
const SEGMENTS = 48

const at = (progress: number, extra = {}) => leafProfile({ ...SHAPE, ...extra }, { progress, bend: 1 }, SEGMENTS)
const tip = (p: { x: number; y: number }[]) => p[p.length - 1]
const length = (p: { x: number; y: number }[]) =>
  p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0)

describe('leafProfile', () => {
  it('repousa sobre o bloco direito antes de virar e sobre o esquerdo depois', () => {
    expect(tip(at(0)).x).toBeGreaterThan(1.45)
    expect(tip(at(0)).y).toBeCloseTo(0.12, 2)
    expect(tip(at(1)).x).toBeLessThan(-1.45)
    expect(tip(at(1)).y).toBeCloseTo(0.04, 2)
  })

  it('é papel: dobra, mas nunca estica', () => {
    for (let p = 0; p <= 1; p += 0.05) expect(length(at(p))).toBeCloseTo(1.5, 5)
  })

  it('fica sempre presa na lombada', () => {
    for (let p = 0; p <= 1; p += 0.1) {
      expect(at(p)[0].x).toBeCloseTo(0, 6)
      expect(at(p)[0].y).toBeCloseTo(0.05, 6)
    }
  })

  it('nunca atravessa as páginas que estão embaixo', () => {
    const right = at(0)
    const left = at(1)
    const floor = (x: number) => {
      const rest = x >= 0 ? right : left
      const near = rest.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
      return near.y
    }
    for (let p = 0; p <= 1.0001; p += 0.02) {
      for (const point of at(Math.min(p, 1))) expect(point.y).toBeGreaterThan(floor(point.x) - 0.012)
    }
  })

  it('começa a virar pela ponta e pousa com a ponta por último', () => {
    // ângulo da ponta em relação ao miolo da folha
    const lean = (progress: number) => {
      const p = at(progress)
      const angle = (i: number) => Math.atan2(p[i + 1].y - p[i].y, p[i + 1].x - p[i].x)
      return angle(SEGMENTS - 1) - angle(Math.floor(SEGMENTS / 3))
    }
    expect(lean(0.25)).toBeGreaterThan(0.2)
    expect(lean(0.75)).toBeLessThan(-0.2)
  })

  it('com dobra zero vira como uma placa rígida', () => {
    const p = leafProfile({ reach: 1, gutter: 0, left: 0, right: 0 }, { progress: 0.5, bend: 0 }, 10)
    for (const point of p) expect(point.x).toBeCloseTo(0, 6)
    expect(tip(p).y).toBeCloseTo(1, 6)
  })
})
