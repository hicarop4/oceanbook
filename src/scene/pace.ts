/** Quadros por segundo com o livro ou a pessoa em movimento, e com a cena só respirando. */
const LIVELY = 60
const RESTING = 30
/** Intervalos da tela guardados para saber de quantos em quantos ela atualiza. */
const MEMORY = 24

/**
 * Decide em quais atualizações da tela vale desenhar. Uma tela de 180 Hz pediria três vezes o
 * trabalho de uma de 60 sem que o livro parecesse mais vivo, e a placa pode ter mais o que fazer.
 */
export class Pace {
  private readonly intervals: number[] = []
  private heard = 0
  private drawn = -Infinity

  /** Chame a cada atualização da tela, com a hora em ms. */
  due(now: number, lively: boolean): boolean {
    if (this.heard) {
      this.intervals.push(now - this.heard)
      if (this.intervals.length > MEMORY) this.intervals.shift()
    }
    this.heard = now
    const refresh = this.refresh
    // O ritmo mais próximo do pedido, sem ficar abaixo dele: 144 Hz desenha a 72, e não a 48.
    const every = Math.max(1, Math.floor(1000 / (lively ? LIVELY : RESTING) / refresh + 0.1))
    if (now - this.drawn < (every - 0.5) * refresh) return false
    this.drawn = now
    return true
  }

  /** Duração de uma atualização da tela: a do meio, para um engasgo não contar. */
  private get refresh(): number {
    if (!this.intervals.length) return 1000 / LIVELY
    return [...this.intervals].sort((a, b) => a - b)[this.intervals.length >> 1] || 1
  }
}
