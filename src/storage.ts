/** O nome antigo do projeto: trocar faria quem já usa perder o que está guardado. */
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
