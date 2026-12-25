import type { BindingChoice } from './document/layout'
import type { ViewChoice } from './reader'
import { HOURS, type Hour } from './scene/daylight'
import type { QualityChoice } from './scene/quality'

/** Papéis à escolha: o nome na tela e a cor que tinge a página. */
export const PAPERS = {
  branco: { name: 'Branco', color: '#ffffff' },
  creme: { name: 'Creme', color: '#f7e8c8' },
  cinza: { name: 'Cinza suave', color: '#c9ccc9' },
}
export type Paper = keyof typeof PAPERS

export interface Settings {
  hour: Hour
  /** `null` deixa a luminária acompanhar a hora. */
  lamp: number | null
  paper: Paper
  view: ViewChoice
  binding: BindingChoice
  still: boolean
  quality: QualityChoice
}

const PREFIX = 'livro-na-janela:'

/** Preferências deste navegador. Sem armazenamento disponível, o leitor funciona igual. */
export function load(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null')
  } catch {
    return null
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Navegação privada ou espaço esgotado: segue sem lembrar.
  }
}

export function loadSettings(): Settings {
  const saved = (load('ajustes') ?? {}) as Partial<Record<keyof Settings, unknown>>
  const among = <T>(value: unknown, options: readonly T[], fallback: T): T => (options.includes(value as T) ? (value as T) : fallback)
  return {
    hour: among(saved.hour, Object.keys(HOURS) as Hour[], 'tarde'),
    lamp: typeof saved.lamp === 'number' && saved.lamp >= 0 && saved.lamp <= 1 ? saved.lamp : null,
    paper: among(saved.paper, Object.keys(PAPERS) as Paper[], 'branco'),
    view: among(saved.view, ['auto', 'single', 'spread'], 'auto'),
    binding: among(saved.binding, ['auto', 'side', 'top'], 'auto'),
    still: typeof saved.still === 'boolean' ? saved.still : matchMedia('(prefers-reduced-motion: reduce)').matches,
    quality: among(saved.quality, ['auto', 'max', 'light'], 'auto'),
  }
}

const MAX_REMEMBERED = 40

/** Onde o leitor parou em um documento e como deixou as páginas. */
export interface Bookmark {
  page: number
  /** Quartos de volta, para digitalizações deitadas. */
  rotation: number
}

export function remember(id: string, { page, rotation }: Bookmark): void {
  const marks = (load('paginas') ?? {}) as Record<string, unknown>
  delete marks[id]
  marks[id] = rotation ? [page, rotation] : page
  save('paginas', Object.fromEntries(Object.entries(marks).slice(-MAX_REMEMBERED)))
}

export function recall(id: string): Bookmark {
  const [page, rotation] = [(load('paginas') as Record<string, unknown> | null)?.[id]].flat()
  const whole = (value: unknown, min: number, max: number, fallback: number) =>
    Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : fallback
  return { page: whole(page, 1, Infinity, 1), rotation: whole(rotation, 0, 3, 0) }
}
