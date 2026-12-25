import { describe, expect, it } from 'vitest'
import { Governor, LEVELS, START } from '../src/scene/quality'

const LAST = LEVELS.length - 1

/** Roda `seconds` de cena em que o tempo de cada quadro depende do nível em uso. */
function run(governor: Governor, seconds: number, frame: (level: number) => number): number[] {
  const seen = [governor.level]
  for (let t = 0; t < seconds; ) {
    const elapsed = frame(governor.level)
    t += elapsed
    if (governor.sample(elapsed)) seen.push(governor.level)
  }
  return seen
}

describe('níveis', () => {
  it('nenhum desliga a suavização das bordas', () => {
    for (const { samples } of LEVELS) expect(samples).toBeGreaterThanOrEqual(4)
  })
})

describe('qualidade automática', () => {
  it('começa em um nível leve e nunca sobe à máxima sozinha', () => {
    const governor = new Governor()
    expect(run(governor, 120, () => 1 / 60)).toEqual([START])
  })

  it('desce até o nível que devolve a fluidez, e para nele', () => {
    const governor = new Governor()
    const frame = (level: number) => (level >= 2 ? 1 / 58 : 1 / 24)
    run(governor, 15, frame)
    expect(governor.level).toBe(2)
  })

  it('não troca de qualidade por um engasgo isolado', () => {
    const governor = new Governor()
    let n = 0
    // Um quadro de 180 ms a cada 5 segundos, como ao desenhar uma página pesada.
    expect(run(governor, 60, () => (++n % 300 === 0 ? 0.18 : 1 / 60))).toEqual([START])
  })

  it('não troca de qualidade enquanto um livro pesado é preparado', () => {
    const governor = new Governor()
    // Pouco mais de um segundo travando, e depois tudo volta ao normal.
    const seen = [...run(governor, 1.5, () => 0.05), ...run(governor, 30, () => 1 / 60)]
    expect(new Set(seen)).toEqual(new Set([START]))
  })

  it('reage em poucos segundos em um aparelho fraco', () => {
    const governor = new Governor()
    run(governor, 8, (level) => (level === LAST ? 1 / 45 : 1 / 12))
    expect(governor.level).toBe(LAST)
  })

  it('ignora o tempo em que a aba ficou escondida', () => {
    const governor = new Governor()
    let n = 0
    // Fluida, mas a cada segundo a pessoa troca de aba e volta um minuto depois.
    expect(run(governor, 3000, () => (++n % 60 === 0 ? 60 : 1 / 60))).toEqual([START])
  })

  it('reage mesmo quando cada quadro leva mais que o tempo de uma troca de aba', () => {
    const governor = new Governor()
    run(governor, 15, (level) => (level === LAST ? 0.03 : 0.5))
    expect(governor.level).toBe(LAST)
  })

  it('volta a subir quando a lentidão era passageira', () => {
    const governor = new Governor()
    run(governor, 6, () => 1 / 25)
    expect(governor.level).toBeGreaterThan(START)
    run(governor, 300, () => 1 / 60)
    expect(governor.level).toBe(START)
  })

  it('não fica indo e voltando entre dois níveis', () => {
    const governor = new Governor()
    const seen = run(governor, 900, (level) => (level > START ? 1 / 60 : 1 / 28))
    expect(governor.level).toBe(START + 1)
    // Desce, tenta subir uma vez, desce de novo e sossega.
    expect(seen.length).toBeLessThanOrEqual(4)
  })

  it('não perde qualidade quando o limite é da tela, e não da placa de vídeo', () => {
    const governor = new Governor()
    run(governor, 60, () => 1 / 30)
    expect(governor.level).toBe(START)
  })

  it('desce quando o ritmo piora depois de o limite ter sido da tela', () => {
    const governor = new Governor()
    run(governor, 60, () => 1 / 30)
    run(governor, 60, (level) => (level >= 2 ? 1 / 30 : 1 / 12))
    expect(governor.level).toBeGreaterThanOrEqual(2)
  })

  it('tenta de novo o nível que pesava quando a tela muda de tamanho', () => {
    const governor = new Governor()
    run(governor, 300, (level) => (level > START ? 1 / 60 : 1 / 28))
    expect(governor.level).toBe(START + 1)
    governor.forget()
    run(governor, 60, () => 1 / 60)
    expect(governor.level).toBe(START)
  })

  it('volta ao nível inicial se o limite é da tela, mesmo que ela mude de tamanho no meio da descida', () => {
    for (let start = 1; start < 16; start++) {
      const governor = new Governor()
      run(governor, start, () => 1 / 30)
      governor.forget()
      run(governor, 60, () => 1 / 30)
      expect(governor.level).toBe(START)
    }
  })

  it('não volta ao nível inicial quando a tela cresce e tudo pesa mais', () => {
    const governor = new Governor()
    run(governor, 60, (level) => 1 / (20 + level * 4))
    expect(governor.level).toBe(LAST)
    governor.forget()
    run(governor, 60, (level) => 1 / (8 + level * 2))
    expect(governor.level).toBe(LAST)
  })

  it('usa o nível mais leve quando nem ele é fluido, mas ajuda', () => {
    const governor = new Governor()
    run(governor, 60, (level) => 1 / (8 + level * 4))
    expect(governor.level).toBe(LAST)
  })
})
