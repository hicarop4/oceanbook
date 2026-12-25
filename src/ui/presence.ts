import { isTouch } from '../touch'

/** Tempo parado, em ms, até a interface sair da frente do livro. */
const REST = 3000
/** Folga para o mouse sair do popup por um instante e voltar. */
const GRACE = 400
/** Duração da saída, igual à do estilo; só depois dela os painéis se fecham. */
const FADE = 450
/** Menos que isto, em pixels, é tremor da mesa, e não alguém mexendo o mouse. */
const TREMOR = 3
/** Faixa da direita da tela que chama o popup, em fração da largura. */
const REACH = 0.075

/**
 * Decide o que da interface aparece durante a leitura. Parado, nada. Com o mouse em
 * movimento, as barras; o popup da direita, só quando o mouse vai até ele. Em telas de
 * toque, onde não há mouse para levar a lugar nenhum, tudo aparece e some junto.
 */
export class Presence {
  private readonly body = document.body.classList
  private at = { x: -TREMOR, y: -TREMOR }
  private resting = 0
  private leaving = 0
  /** O mouse está no popup, ou na faixa que o chama. */
  private inside = false
  /** Popup chamado pelo teclado: fica até o próximo descanso, mesmo com o mouse longe. */
  private pinned = false
  /** O foco anda com Tab, e sumir com a interface faria a pessoa perder o lugar. */
  private tabbing = false

  constructor(
    private readonly popup: HTMLElement,
    private readonly closePanels: () => void,
  ) {
    addEventListener('pointermove', (event) => {
      if (Math.hypot(event.clientX - this.at.x, event.clientY - this.at.y) < TREMOR) return
      this.at = { x: event.clientX, y: event.clientY }
      this.follow(event)
    })
    addEventListener('pointerdown', (event) => {
      this.tabbing = false
      if (event.pointerType !== 'mouse' || isTouch() || this.overHidden(event)) this.follow(event)
    })
    // Clicar para virar a página não traz a interface de volta; só adia o descanso de quem a está usando.
    addEventListener('pointerup', () => this.body.contains('idle') || this.wake())
    const inUse = (event: Event, controls: string) => (event.target as Element).closest?.(controls) && this.wake()
    addEventListener('focusin', (event) => inUse(event, '.chrome'))
    addEventListener('wheel', (event) => inUse(event, '.chrome'), { passive: true })
    addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        this.tabbing = true
        this.showAll()
      } else if (event.key === 'Escape') this.tabbing = false
      else inUse(event, '.chrome input')
    })
  }

  get popupShown(): boolean {
    return !this.body.contains('idle') && (this.body.contains('popup') || isTouch())
  }

  /** Mostra as barras, e o popup só depois, se o mouse for até ele. */
  showBars(): void {
    if (!isTouch()) this.close()
    this.wake()
  }

  /** Mostra tudo, inclusive o popup. */
  showAll(): void {
    this.pinned = !this.inside
    this.open()
    this.wake()
  }

  private wake(): void {
    this.body.remove('idle')
    clearTimeout(this.resting)
    this.resting = window.setTimeout(() => this.rest(), REST)
  }

  private rest(): void {
    if (!this.body.contains('reading')) return
    if (this.busy) return this.wake()
    // Chamado pelo teclado, ele não volta sozinho: o mouse nunca foi até a direita.
    if (this.pinned) this.close()
    this.pinned = false
    this.body.add('idle')
  }

  /** Controle seguro pelo mouse, número sendo digitado, foco do teclado, pergunta aberta ou, no toque, painel em uso. */
  private get busy(): boolean {
    const focused = document.activeElement
    return (
      document.querySelector('.chrome:active, dialog[open]') !== null ||
      (!!focused?.closest('.chrome') && (this.tabbing || focused.matches('#page'))) ||
      (isTouch() && this.popup.querySelector('.panel:not([hidden])') !== null)
    )
  }

  private follow(event: PointerEvent): void {
    const rested = this.body.contains('idle')
    this.inside = this.near(event)
    this.wake()
    if (isTouch()) return
    if (this.inside) {
      this.pinned = false
      this.open()
    } else if (rested) this.close()
    else if (this.body.contains('popup') && !this.pinned) this.leaving ||= window.setTimeout(() => this.close(), GRACE)
  }

  /** Clique onde havia um botão antes do descanso: a pessoa conta com ele ali. */
  private overHidden({ clientX: x, clientY: y }: PointerEvent): boolean {
    if (!this.body.contains('idle')) return false
    return [...document.querySelectorAll('.chrome')].some((part) => {
      const { left, right, top, bottom } = part.getBoundingClientRect()
      return x >= left && x <= right && y >= top && y <= bottom
    })
  }

  private near(event: PointerEvent): boolean {
    if (this.popup.contains(event.target as Node)) return true
    const open = this.body.contains('popup')
    // Arrastar uma folha até a direita não é procurar o popup.
    if (event.type === 'pointermove' && event.buttons) return open && !this.pinned
    return event.clientX >= (open ? this.popup.getBoundingClientRect().left - 16 : innerWidth * (1 - REACH))
  }

  private open(): void {
    clearTimeout(this.leaving)
    this.leaving = 0
    this.body.add('popup')
  }

  private close(): void {
    clearTimeout(this.leaving)
    this.leaving = 0
    this.body.remove('popup')
    setTimeout(() => this.body.contains('popup') || this.closePanels(), FADE)
  }
}
