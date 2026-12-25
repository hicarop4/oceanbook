import { isTouch } from '../touch'

/** Tempo parado, em ms, até a interface sair da frente do livro. */
const REST = 3000
/** O mesmo na tela de dormir, onde se mexe com mais calma antes de tudo apagar. */
const REST_AT_NIGHT = 9000
/** Menos que isto, em pixels, é tremor da mesa, e não alguém mexendo o mouse. */
const TREMOR = 3

/**
 * Tira a interface da frente quando ninguém mexe em nada, e a traz de volta inteira ao
 * primeiro movimento. Vale para a leitura e para a tela de dormir.
 */
export class Presence {
  private readonly body = document.body.classList
  private at = { x: -TREMOR, y: -TREMOR }
  private resting = 0
  /** O foco anda com Tab, e sumir com a interface faria a pessoa perder o lugar. */
  private tabbing = false

  constructor() {
    addEventListener('pointermove', (event) => {
      if (Math.hypot(event.clientX - this.at.x, event.clientY - this.at.y) < TREMOR) return
      this.at = { x: event.clientX, y: event.clientY }
      this.wake()
    })
    addEventListener('pointerdown', (event) => {
      this.tabbing = false
      if (event.pointerType !== 'mouse' || this.sleeping || this.overHidden(event)) this.wake()
    })
    // Clicar para virar a página não traz a interface de volta; só adia o descanso de quem a está usando.
    addEventListener('pointerup', () => this.shown && this.wake())
    const inUse = (event: Event, controls: string) => (this.sleeping || (event.target as Element).closest?.(controls)) && this.wake()
    addEventListener('focusin', (event) => inUse(event, '.chrome'))
    addEventListener('wheel', (event) => inUse(event, '.chrome'), { passive: true })
    addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        this.tabbing = true
        this.wake()
      } else if (event.key === 'Escape') this.tabbing = false
      else inUse(event, '.chrome input')
    })
  }

  get shown(): boolean {
    return !this.body.contains('idle')
  }

  /** Mostra a interface e recomeça a contar o descanso. */
  wake(): void {
    this.body.remove('idle')
    clearTimeout(this.resting)
    this.resting = window.setTimeout(() => this.rest(), this.sleeping ? REST_AT_NIGHT : REST)
  }

  private get sleeping(): boolean {
    return this.body.contains('sleeping')
  }

  private rest(): void {
    if (!this.sleeping && !this.body.contains('reading')) return
    if (this.busy) return this.wake()
    this.body.add('idle')
  }

  /** Controle seguro pelo mouse, pergunta aberta, número sendo digitado, foco do teclado ou, no toque, painel em uso. */
  private get busy(): boolean {
    if (document.querySelector(':is(.chrome, #sleep *):active, dialog[open]')) return true
    if (this.sleeping) return false
    const focused = document.activeElement
    return (
      (!!focused?.closest('.chrome') && (this.tabbing || focused.matches('#page'))) ||
      (isTouch() && document.querySelector('.panel:not([hidden])') !== null)
    )
  }

  /** Clique onde havia um botão antes do descanso: a pessoa conta com ele ali. */
  private overHidden({ clientX: x, clientY: y }: PointerEvent): boolean {
    if (this.shown) return false
    return [...document.querySelectorAll('.chrome')].some((part) => {
      const { left, right, top, bottom } = part.getBoundingClientRect()
      return x >= left && x <= right && y >= top && y <= bottom
    })
  }
}
