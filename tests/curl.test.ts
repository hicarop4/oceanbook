import { describe, expect, it } from 'vitest'
import { foldLeaf, leafProfile, stackFolds, type CurlPoint, type LeafShape } from '../src/book/curl'

const SHAPE: LeafShape = { reach: 1.5, gutter: 0.05, left: 0.04, right: 0.12 }
const SEGMENTS = 48

const at = (progress: number, extra = {}) => leafProfile({ ...SHAPE, ...extra }, foldLeaf({ progress, bend: 1 }, SEGMENTS))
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
    const p = leafProfile({ reach: 1, gutter: 0, left: 0, right: 0 }, foldLeaf({ progress: 0.5, bend: 0 }, 10))
    for (const point of p) expect(point.x).toBeCloseTo(0, 6)
    expect(tip(p).y).toBeCloseTo(1, 6)
  })
})

describe('folhas empilhadas', () => {
  /** Trechos em que as duas curvas se cruzam, fora da costura, onde todas se juntam. */
  const crossings = (a: CurlPoint[], b: CurlPoint[]) => {
    const side = (p: CurlPoint, q: CurlPoint, r: CurlPoint) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
    let count = 0
    for (let i = 2; i < SEGMENTS; i++) {
      for (let k = 2; k < SEGMENTS; k++) {
        const [p, q, r, s] = [a[i], a[i + 1], b[k], b[k + 1]]
        if (side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0) count++
      }
    }
    return count
  }
  /** Pilha com as páginas em repouso levantadas pelo vento e `flights` folhas no ar. */
  const pile = (left: number, flights: { progress: number; flutter: number }[], right: number) => {
    const folds = [{ progress: left }, ...flights, { progress: right }].map((pose) => foldLeaf({ bend: 1, ...pose }, SEGMENTS))
    stackFolds(folds)
    const n = flights.length
    return folds.map((fold, i) => leafProfile(SHAPE, fold, i === 0 || i > n ? undefined : { right: n + 1 - i, left: i }))
  }
  const clean = (leaves: CurlPoint[][]) => leaves.every((a, i) => leaves.slice(i + 1).every((b) => crossings(a, b) === 0))

  it('a página que o vento levanta não atravessa a folha quase pousada', () => {
    for (const progress of [0.98, 0.99, 0.995, 0.999, 1]) {
      const [resting, landing] = pile(0.994, [{ progress, flutter: 0 }], 0)
      expect(crossings(resting, landing)).toBe(0)
      // A folha que pousa fica por cima, com folga, em toda a extensão.
      landing.forEach((point, i) => expect(point.y - resting[i].y).toBeGreaterThan(0.0015))
    }
    for (const progress of [0, 0.001, 0.005, 0.01, 0.02]) {
      const [, leaving, resting] = pile(1, [{ progress, flutter: 0 }], 0.007)
      expect(crossings(leaving, resting)).toBe(0)
      leaving.forEach((point, i) => expect(point.y - resting[i].y).toBeGreaterThan(0.0015))
    }
  })

  it('folhas no ar não se atravessam, mesmo quando uma alcança a outra', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let round = 0; round < 250; round++) {
      const flights = Array.from({ length: 1 + Math.floor(random() * 4) }, () => ({ progress: random(), flutter: (random() - 0.5) * 0.5 }))
      expect(clean(pile(1 - random() * 0.008, flights, random() * 0.008)), JSON.stringify(flights)).toBe(true)
    }
  })
})
