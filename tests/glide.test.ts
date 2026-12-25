import { describe, expect, it } from 'vitest'
import { Glide } from '../src/book/glide'

const FRAME = 1 / 60

describe('Glide', () => {
  it('chega ao destino no tempo pedido e para ali', () => {
    const glide = new Glide(0)
    glide.aim(1, 0.5)
    for (let t = 0; t < 0.6; t += FRAME) glide.update(FRAME)
    expect(glide.value).toBe(1)
    expect(glide.resting).toBe(true)
  })

  it('muda de destino no meio do caminho sem tranco', () => {
    const glide = new Glide(0)
    glide.aim(1, 1)
    for (let i = 0; i < 30; i++) glide.update(FRAME)
    const before = glide.velocity
    glide.aim(0, 1)
    glide.update(FRAME)
    expect(Math.abs(glide.velocity - before)).toBeLessThan(0.35)
  })

  it('guarda o embalo de um peteleco curto', () => {
    const glide = new Glide(0)
    // A mão leva a folha por 30% do caminho em 150 ms e solta.
    for (let i = 1; i <= 9; i++) glide.follow((0.3 * i) / 9, FRAME)
    expect(glide.velocity).toBeGreaterThan(1)
  })

  it('perde o embalo quando a mão para antes de soltar', () => {
    const glide = new Glide(0)
    for (let i = 1; i <= 9; i++) glide.follow((0.3 * i) / 9, FRAME)
    for (let i = 0; i < 40; i++) glide.follow(0.3, FRAME)
    expect(Math.abs(glide.velocity)).toBeLessThan(0.02)
  })
})
