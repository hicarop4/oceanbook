export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const found = root.querySelector<T>(selector)
  if (!found) throw new Error(`Elemento ausente: ${selector}`)
  return found
}

type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & {
  attrs?: Record<string, string>
  html?: string
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const { attrs, html, ...rest } = props
  const node = document.createElement(tag)
  Object.assign(node, rest)
  for (const [name, value] of Object.entries(attrs ?? {})) node.setAttribute(name, value)
  if (html !== undefined) node.innerHTML = html
  node.append(...children)
  return node
}

/** Controle de 0 a 100 com a trilha preenchida até o valor. */
export function slider(label: string, id: string, value: number, onInput: (value: number) => void): HTMLInputElement {
  const input = el('input', { type: 'range', min: '0', max: '100', step: '1', id, attrs: { 'aria-label': label } })
  setSlider(input, value)
  input.addEventListener('input', () => {
    paint(input)
    onInput(Number(input.value) / 100)
  })
  return input
}

export function setSlider(input: HTMLInputElement, value: number): void {
  // Enquanto a pessoa arrasta, o valor dela manda.
  if (Math.round(Number(input.value)) !== Math.round(value * 100)) input.value = String(Math.round(value * 100))
  paint(input)
}

export function paint(input: HTMLInputElement): void {
  const { min, max, value } = input
  const span = Number(max) - Number(min) || 1
  input.style.setProperty('--v', `${((Number(value) - Number(min)) / span) * 100}%`)
}

/**
 * Enquanto `screen` ocupa a tela, o teclado e os leitores de tela não alcançam o que está atrás.
 * O que está escondido fica de fora, porque pode ser a próxima tela a abrir por cima desta.
 * Quem chama recebe a função que desfaz isso e devolve o foco a quem o tinha.
 */
export function cover(screen: HTMLElement): () => void {
  const focused = document.activeElement
  const behind = [...document.querySelectorAll<HTMLElement>('body > :is(main, section, header, nav, aside, button)')].filter((part) => part !== screen && !part.hidden && !part.inert)
  for (const part of behind) part.inert = true
  return () => {
    for (const part of behind) part.inert = false
    // O navegador demora a tirar o foco de um botão que acabou de sumir com a tela.
    if (screen.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}

/** Grupo em que só uma opção vale por vez, navegável pelas setas. */
export function choices<T extends string>(label: string, className: string, options: [T, string][], value: T, onPick: (value: T) => void) {
  const group = el('div', { className, attrs: { role: 'radiogroup', 'aria-label': label } })
  const select = (picked: T, focus = false) => {
    for (const button of group.querySelectorAll('button')) {
      const on = button.dataset.value === picked
      button.setAttribute('aria-checked', String(on))
      button.tabIndex = on ? 0 : -1
      if (on && focus) button.focus()
    }
  }
  options.forEach(([key, text]) => {
    const button = el('button', { type: 'button', textContent: text, attrs: { role: 'radio', 'data-value': key } })
    button.addEventListener('click', () => {
      select(key)
      onPick(key)
    })
    group.append(button)
  })
  group.addEventListener('keydown', (event) => {
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!move) return
    event.preventDefault()
    event.stopPropagation()
    const now = options.findIndex(([key]) => key === (document.activeElement as HTMLElement).dataset.value)
    const [key] = options[(now + move + options.length) % options.length]
    select(key, true)
    onPick(key)
  })
  select(value)
  return { group, select }
}
