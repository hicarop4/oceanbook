import type { BindingChoice } from '../document/layout'
import type { ViewChoice } from '../reader'
import type { Hour } from '../scene/daylight'
import type { Paper, Settings } from '../settings'
import { choices, el, setSlider, slider } from './dom'

const HOURS: [Hour, string, string][] = [
  ['manha', 'Manhã', 'linear-gradient(#6f9fc4, #ffd9b0 60%, #2c6f86 61%, #a9cfc6)'],
  ['dia', 'Dia', 'linear-gradient(#2f82c2, #cfe9f2 60%, #0d6480 61%, #6cc6c4)'],
  ['tarde', 'Tarde', 'linear-gradient(#4a4f86, #ffab6a 60%, #2d3f66 61%, #c98a80)'],
  ['noite', 'Noite', 'linear-gradient(#050c1d, #1d3757 60%, #04101f 61%, #1c3a55)'],
]

export interface RoomPanelEvents {
  onChange(change: Partial<Settings>): void
  onRotate(): void
}

/** Luz, papel e disposição do livro. */
export class RoomPanel {
  private readonly selectHour: (hour: Hour) => void
  private readonly selectView: (view: ViewChoice) => void
  private readonly showLamp: (level: number, automatic: boolean) => void

  constructor(panel: HTMLElement, settings: Settings, events: RoomPanelEvents) {
    const hours = choices<Hour>('Hora do dia', 'hours', HOURS.map(([id, name]) => [id, name]), settings.hour, (hour) => events.onChange({ hour }))
    hours.group.querySelectorAll('button').forEach((button, i) => button.style.setProperty('--sky', HOURS[i][2]))
    this.selectHour = hours.select

    const lamp = slider('Luminária', 'luminaria', settings.lamp ?? 0.5, (v) => events.onChange({ lamp: v }))
    const auto = el('button', { type: 'button', className: 'tool', textContent: 'Automática' })
    auto.addEventListener('click', () => events.onChange({ lamp: null }))
    this.showLamp = (level, automatic) => {
      setSlider(lamp, level)
      auto.disabled = automatic
    }

    const paper = choices<Paper>('Papel', 'chips', [['branco', 'Branco'], ['creme', 'Creme'], ['cinza', 'Cinza suave']], settings.paper, (value) => events.onChange({ paper: value }))
    const view = choices<ViewChoice>('Páginas à vista', 'chips', [['auto', 'Automático'], ['spread', 'Duas'], ['single', 'Uma']], settings.view, (value) => events.onChange({ view: value }))
    this.selectView = view.select
    const binding = choices<BindingChoice>('Encadernação', 'chips', [['auto', 'Automática'], ['side', 'Na lateral'], ['top', 'No topo']], settings.binding, (value) => events.onChange({ binding: value }))
    const rotate = el('button', { type: 'button', className: 'quiet add', textContent: 'Girar as páginas 90°' })
    rotate.addEventListener('click', () => events.onRotate())
    const still = el('input', { type: 'checkbox', id: 'menos-movimento', checked: settings.still })
    still.addEventListener('change', () => events.onChange({ still: still.checked }))

    panel.append(
      el('h2', { textContent: 'Hora do dia' }),
      hours.group,
      el('h2', { textContent: 'Luminária' }),
      el('div', { className: 'field' }, el('span', { className: 'hint', textContent: 'Luz sobre a página' }), auto, lamp),
      el('h2', { textContent: 'Papel' }),
      paper.group,
      el('h2', { textContent: 'Páginas à vista' }),
      view.group,
      el('h2', { textContent: 'Encadernação' }),
      binding.group,
      el('p', { className: 'hint', textContent: 'Na automática, PDFs na horizontal abrem para cima, como um calendário.' }),
      rotate,
      el('label', { className: 'check' }, still, 'Menos movimento na cena'),
    )
  }

  setHour(hour: Hour): void {
    this.selectHour(hour)
  }

  setView(view: ViewChoice): void {
    this.selectView(view)
  }

  setLamp(level: number, automatic: boolean): void {
    this.showLamp(level, automatic)
  }
}
