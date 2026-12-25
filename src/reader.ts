import { Book } from './book/book'
import { planBook, type BindingChoice, type BookPlan, type Side } from './document/layout'
import { CLOSED, isClosed, lastTurn, pagesAt, positionOf, step, type Position, type View } from './document/pagination'
import { rotated, type BookSource } from './document/source'
import type { Stage } from './scene/stage'

export type ViewChoice = 'auto' | View

export interface ReaderEvents {
  onChange(): void
  onTurn(effort: number): void
  onCover(opening: boolean): void
}

/** O documento aberto e o lugar do leitor nele. */
export class Reader {
  private original: BookSource | null = null
  private book: Book | null = null
  private position: Position = CLOSED
  private viewChoice: ViewChoice = 'auto'
  private bindingChoice: BindingChoice = 'auto'
  private turns = 0

  constructor(
    private readonly stage: Stage,
    private readonly events: ReaderEvents,
  ) {}

  get source(): BookSource | null {
    return this.original
  }

  get plan(): BookPlan | null {
    return this.book?.plan ?? null
  }

  get current(): Book | null {
    return this.book
  }

  /** Espera o livro aberto agora estar desenhado. */
  async painted(): Promise<void> {
    await this.book?.painted()
  }

  get closed(): boolean {
    return isClosed(this.position)
  }

  get page(): number | null {
    return this.position.page
  }

  /** Páginas à vista, da primeira para a última. */
  get visible(): number[] {
    if (this.view === 'single') return this.position.page === null ? [] : [this.position.page]
    const { left, right } = pagesAt(this.position, this.total)
    return [left, right].filter((p): p is number => p !== null)
  }

  get total(): number {
    return this.original?.pageCount ?? 0
  }

  get atEnd(): boolean {
    if (this.closed) return false
    return this.view === 'single' ? this.position.page === this.total : this.position.turned >= lastTurn(this.total)
  }

  /** De que lado da lombada está a página atual, quando só uma aparece; o par inteiro, se não. */
  get side(): Side | 'both' {
    const { page } = this.position
    if (this.view === 'spread' || page === null) return 'both'
    return page % 2 ? 'right' : 'left'
  }

  /** Quartos de volta dados às páginas. */
  get rotation(): number {
    return this.turns
  }

  get view(): View {
    return this.viewChoice === 'auto' ? this.fittingView : this.viewChoice
  }

  /** Uma página por vez quando o par ficaria pequeno demais na tela. */
  private get fittingView(): View {
    const { width, height } = this.stage.viewport
    const cramped = this.plan?.binding === 'top' ? height < 520 : width / height < 0.95
    return cramped ? 'single' : 'spread'
  }

  /** A outra disposição; volta ao automático quando ele já daria o mesmo. */
  get otherView(): ViewChoice {
    const other = this.view === 'single' ? 'spread' : 'single'
    return other === this.fittingView ? 'auto' : other
  }

  open(source: BookSource, page: number | null, rotation = 0): void {
    this.original?.close()
    this.original = source
    this.turns = rotation
    this.position = CLOSED
    this.rebuild()
    if (page !== null) this.goTo(page)
  }

  next(): void {
    this.move(step(this.position, 1, this.total, this.view))
  }

  previous(): void {
    this.move(step(this.position, -1, this.total, this.view))
  }

  goTo(page: number): void {
    this.move(positionOf(page, this.total, this.view))
  }

  /** O leitor virou a folha com a mão. */
  private landed(turned: number): void {
    if (turned === this.position.turned) return
    const forward = turned > this.position.turned
    const { left, right } = pagesAt({ turned, page: null }, this.total)
    this.move({ turned, page: this.view === 'spread' ? (left ?? right) : forward ? left : (right ?? left) })
  }

  setView(choice: ViewChoice): void {
    this.viewChoice = choice
    this.refresh()
  }

  setBinding(choice: BindingChoice): void {
    if (choice === this.bindingChoice) return
    this.bindingChoice = choice
    this.rebuild()
  }

  rotate(): void {
    this.turns = (this.turns + 1) % 4
    this.rebuild()
  }

  /** Recalcula o enquadramento, por exemplo quando a janela muda de forma. */
  refresh(): void {
    if (this.position.page !== null) this.position = positionOf(this.position.page, this.total, this.view)
    this.frame()
    this.events.onChange()
  }

  private move(to: Position): void {
    const turned = to.turned !== this.position.turned
    this.position = to
    if (turned) this.book?.turnTo(to.turned)
    this.frame()
    this.events.onChange()
  }

  private frame(): void {
    this.stage.setSide(this.side)
  }

  private rebuild(): void {
    if (!this.original) return
    const source = rotated(this.original, this.turns)
    this.book = new Book(this.stage.renderer, this.stage.surfaces, source, planBook(source.formats, this.bindingChoice), {
      onTurn: this.events.onTurn,
      onCover: this.events.onCover,
      onDragged: (turned) => this.landed(turned),
    })
    this.stage.setBook(this.book)
    if (!this.closed) {
      this.position = positionOf(this.position.page ?? 1, this.total, this.view)
      this.book.turnTo(this.position.turned, false)
    }
    this.frame()
    this.events.onChange()
  }
}
