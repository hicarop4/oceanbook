import { cover } from './dom'

/** Duração da saída, igual à do estilo, em ms. */
const FADE = 600

/** Tela de carregamento: um livro visto de topo, cujas folhas viram conforme o trabalho anda. */
export class LoadingScreen {
  private readonly text: HTMLElement
  private readonly cancel: HTMLButtonElement
  private readonly sheets: HTMLElement[]
  private leaving = 0
  private onCancel: (() => void) | null = null
  private uncover: (() => void) | null = null

  constructor(private readonly root: HTMLElement) {
    this.text = root.querySelector('p')!
    this.cancel = root.querySelector('button')!
    this.sheets = [...root.querySelectorAll<HTMLElement>('i')]
    this.cancel.addEventListener('click', () => this.abort())
  }

  get shown(): boolean {
    return !this.root.hidden && !this.leaving
  }

  /** Sem `onCancel`, só resta esperar. */
  show(text: string, onCancel: (() => void) | null = null): void {
    clearTimeout(this.leaving)
    this.leaving = 0
    this.onCancel = onCancel
    this.text.textContent = text
    this.cancel.hidden = !onCancel
    this.root.classList.remove('leaving')
    this.progress(0)
    this.root.hidden = false
    this.uncover ??= cover(this.root)
  }

  /** `fraction` 0..1. */
  progress(fraction: number): void {
    this.sheets.forEach((sheet, i) => sheet.classList.toggle('turned', fraction * this.sheets.length >= i + 0.999))
  }

  /** Daqui em diante não dá mais para desistir. */
  commit(): void {
    this.onCancel = null
    this.cancel.hidden = true
  }

  /** Desiste do que está sendo carregado, se der. */
  abort(): void {
    this.onCancel?.()
  }

  hide(): void {
    if (!this.shown) return
    this.onCancel = null
    this.uncover?.()
    this.uncover = null
    this.root.classList.add('leaving')
    this.leaving = window.setTimeout(() => {
      this.leaving = 0
      this.root.hidden = true
      // A de abertura esconde uma cena que ainda não existe; as seguintes deixam a sala à vista.
      this.root.classList.remove('first')
    }, FADE)
  }

  /** O que não tem conserto fica escrito no lugar do carregamento. */
  fail(text: string): void {
    this.root.classList.add('failed')
    this.text.textContent = text
    this.commit()
    this.uncover ??= cover(this.root)
  }
}
