/** Automática segue o ritmo da animação; as outras ficam fixas. */
export type QualityChoice = 'auto' | 'max' | 'light'

/** O que a cena desenha em cada nível. Trocar de nível não recompila nenhum material. */
export interface Quality {
  /** Fração da resolução da tela. */
  pixels: number
  /** Amostras por pixel nas bordas dos objetos. */
  samples: number
  /** Lado dos mapas de sombra. */
  shadows: number
  /** As sombras são refeitas a cada tantos quadros. */
  shadowEvery: number
  /** Resolução dos reflexos na mesa; 0 usa só a luz ambiente. */
  reflections: number
  /** Resolução da oclusão nos cantos e dos feixes de luz; 0 desliga. */
  air: number
  /** Desfoque do que está longe do livro. */
  lens: boolean
  /** Brilho difuso em volta das luzes. */
  glow: boolean
  /** Largura da paisagem, em pixels. */
  view: number
}

/** Do mais bonito ao mais leve. */
export const LEVELS: readonly Quality[] = [
  { pixels: 1, samples: 4, shadows: 4096, shadowEvery: 1, reflections: 0.5, air: 1, lens: true, glow: true, view: 1920 },
  { pixels: 1, samples: 4, shadows: 2048, shadowEvery: 1, reflections: 0.35, air: 0.5, lens: true, glow: true, view: 1400 },
  { pixels: 0.9, samples: 4, shadows: 2048, shadowEvery: 2, reflections: 0, air: 0.5, lens: false, glow: true, view: 1100 },
  { pixels: 0.8, samples: 2, shadows: 1024, shadowEvery: 2, reflections: 0, air: 0, lens: false, glow: true, view: 800 },
  { pixels: 0.62, samples: 0, shadows: 1024, shadowEvery: 3, reflections: 0, air: 0, lens: false, glow: false, view: 560 },
]

/** Nível da opção “Leve”. O último da lista fica para o automático, quando nem este basta. */
export const LIGHT = LEVELS.length - 2

/** Segundos por medição. */
const WINDOW = 1.2
/** Medições lentas seguidas antes de baixar; uma só pode ser o preparo de um livro. */
const CERTAIN = 2
const SLOW = 1 / 40
const FLUID = 1 / 52
/** Segundos de folga antes de tentar subir um nível. */
const PATIENCE = 20
/** Um intervalo solto acima disto é a aba voltando do fundo; dois seguidos são lentidão mesmo. */
const PAUSE = 0.25
/** Quanto o ritmo precisa piorar para rever um limite que era da tela. */
const WORSE = 1.3

/**
 * Escolhe o nível pelo ritmo da animação: parte do máximo, desce enquanto faltar fluidez e
 * sobe de volta, um nível por vez, quando sobra folga. O nível que pesar na volta só é
 * tentado de novo se a tela mudar de tamanho.
 */
export class Governor {
  level = 0
  private frames: number[] = []
  private elapsed = 0
  private paused = false
  private slow = 0
  private fluid = 0
  /** Ritmo medido no máximo, para saber se descer adiantou. */
  private atTop = Infinity
  /** Melhor nível que se sustenta: acima dele a cena já voltou a ficar lenta. */
  private ceiling = 0
  private climbing = false
  /** O ritmo é o mesmo em qualquer nível: quem limita é a tela ou o sistema, não a imagem. */
  private capped = false

  /** Recebe a duração de cada quadro; devolve `true` quando o nível muda. */
  sample(seconds: number): boolean {
    const alone = seconds > PAUSE && !this.paused
    this.paused = seconds > PAUSE
    if (alone) return false
    this.frames.push(seconds)
    this.elapsed += seconds
    if (this.elapsed < WINDOW) return false
    // O quadro do meio, e não a média: alguns engasgos não mudam o ritmo de quem está fluido.
    const typical = this.frames.sort((a, b) => a - b)[this.frames.length >> 1]
    this.frames = []
    this.elapsed = 0
    if (typical <= SLOW) return this.recover(typical)
    this.fluid = 0
    if (this.capped && typical < this.atTop * WORSE) {
      this.slow = 0
      return false
    }
    if (++this.slow < CERTAIN) return false
    this.slow = 0
    return this.descend(typical)
  }

  /**
   * A tela mudou de tamanho: o que pesava pode não pesar mais. O nível segue de onde está, e o
   * ritmo do máximo também fica, por ser a única referência até voltar a ele.
   */
  forget(): void {
    this.frames = []
    this.elapsed = this.slow = this.fluid = this.ceiling = 0
    this.climbing = this.capped = false
  }

  private descend(typical: number): boolean {
    if (this.level === 0) this.atTop = typical
    this.capped = false
    if (this.climbing) {
      this.ceiling = this.level + 1
      this.climbing = false
    }
    const last = LEVELS.length - 1
    if (this.level < last) {
      // Muito longe da fluidez, um degrau só não resolve.
      this.level = Math.min(last, this.level + (typical > SLOW * 2 ? 2 : 1))
      return true
    }
    // Se nem o mais leve mudou o ritmo, abrir mão da imagem não serve para nada.
    if (typical < this.atTop * 0.9) return false
    this.capped = true
    this.level = 0
    return true
  }

  private recover(typical: number): boolean {
    this.slow = 0
    this.fluid = typical < FLUID ? this.fluid + WINDOW : 0
    if (this.fluid < PATIENCE) return false
    this.fluid = 0
    this.climbing = this.capped = false
    if (this.level <= this.ceiling) return false
    this.level--
    this.climbing = true
    return true
  }
}
