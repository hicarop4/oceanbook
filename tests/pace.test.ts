import { describe, expect, it } from 'vitest'
import { Pace } from '../src/scene/pace'

/** Quadros desenhados em um segundo, depois de o ritmo se acomodar. */
function drawn(hertz: number, lively: boolean): number {
  const pace = new Pace()
  let count = 0
  for (let i = 0; i < hertz * 3; i++) {
    const now = 1000 + (i * 1000) / hertz
    if (pace.due(now, lively) && i >= hertz && i < hertz * 2) count++
  }
  return count
}

describe('ritmo da cena', () => {
  it('desenha 60 quadros por segundo em telas rápidas, não um por atualização', () => {
    expect(drawn(180, true)).toBe(60)
    expect(drawn(240, true)).toBe(60)
    expect(drawn(120, true)).toBe(60)
  })

  it('acompanha telas comuns quadro a quadro', () => {
    expect(drawn(60, true)).toBe(60)
    expect(drawn(75, true)).toBe(75)
  })

  it('não cai abaixo de 60 quando a conta não fecha', () => {
    expect(drawn(144, true)).toBe(72)
  })

  it('descansa a 30 quando nada se mexe', () => {
    expect(drawn(60, false)).toBe(30)
    expect(drawn(180, false)).toBe(30)
  })

  it('volta a desenhar na primeira atualização depois de uma pausa longa', () => {
    const pace = new Pace()
    for (let i = 0; i < 60; i++) pace.due(1000 + i * 16.7, true)
    expect(pace.due(60_000, true)).toBe(true)
  })
})
