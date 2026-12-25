/** Do que cobre tudo ao que fica no fundo: vale a tela mais à frente. */
const SCREENS = ['loading', 'sleep', 'book'] as const
type Screen = (typeof SCREENS)[number]

const NAME = 'OceanBook'
/** O que a página já traz no HTML: a tela inicial. */
const HOME = document.title
const shown: Partial<Record<Screen, string | null>> = {}

/** Diz no título da aba o que a tela mostra; `null` quando ela sai da frente. */
export function setTitle(screen: Screen, text: string | null): void {
  shown[screen] = text
  const front = SCREENS.map((name) => shown[name]).find(Boolean)
  document.title = front ? `${front} | ${NAME}` : HOME
}
