import type { BindingChoice } from './document/layout'
import type { ViewChoice } from './reader'
import type { Hour } from './scene/daylight'

export type Paper = 'branco' | 'creme' | 'cinza'

export interface Settings {
  hour: Hour
  /** `null` deixa a luminária acompanhar a hora. */
  lamp: number | null
  paper: Paper
  view: ViewChoice
  binding: BindingChoice
  still: boolean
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
    hour: among(saved.hour, ['manha', 'dia', 'tarde', 'noite'], 'tarde'),
    lamp: typeof saved.lamp === 'number' && saved.lamp >= 0 && saved.lamp <= 1 ? saved.lamp : null,
    paper: among(saved.paper, ['branco', 'creme', 'cinza'], 'branco'),
    view: among(saved.view, ['auto', 'single', 'spread'], 'auto'),
    binding: among(saved.binding, ['auto', 'side', 'top'], 'auto'),
    still: typeof saved.still === 'boolean' ? saved.still : matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
}

const MAX_REMEMBERED = 40

/** Última página lida de cada documento. */
export function rememberPage(id: string, page: number): void {
  const pages = (load('paginas') ?? {}) as Record<string, number>
  delete pages[id]
  pages[id] = page
  save('paginas', Object.fromEntries(Object.entries(pages).slice(-MAX_REMEMBERED)))
}

export function recallPage(id: string): number | null {
  const page = (load('paginas') as Record<string, unknown> | null)?.[id]
  return typeof page === 'number' && page >= 1 ? page : null
}
