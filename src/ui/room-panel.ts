import type { BindingChoice } from '../document/layout'
import type { ViewChoice } from '../reader'
import { HOURS, type Hour } from '../scene/daylight'
import type { QualityChoice } from '../scene/quality'
import { PAPERS, type Paper, type Settings } from '../settings'
import { choices, el, setSlider, slider } from './dom'

const HOUR_NAMES: [Hour, string][] = [['manha', 'Manhã'], ['dia', 'Dia'], ['tarde', 'Tarde'], ['noite', 'Noite']]

/** Miniatura do céu e do mar daquela hora. */
function sky(hour: Hour): string {
  const [zenith, horizon, deep, shallow] = (['zenith', 'horizon', 'deep', 'shallow'] as const).map((part) => `#${HOURS[hour][part].getHexString()}`)
  return `linear-gradient(${zenith}, ${horizon} 60%, ${deep} 61%, ${shallow})`
}

export interface RoomPanelEvents {
  onChange(change: Partial<Settings>): void
  onRotate(): void
}

/** Luz, papel e disposição do livro. */
export class RoomPanel {
  readonly selectHour: (hour: Hour) => void
  readonly selectView: (view: ViewChoice) => void
  readonly showLamp: (level: number, automatic: boolean) => void

  constructor(panel: HTMLElement, settings: Settings, events: RoomPanelEvents) {
    const hours = choices<Hour>('Hora do dia', 'hours', HOUR_NAMES, settings.hour, (hour) => events.onChange({ hour }))
    hours.group.querySelectorAll('button').forEach((button, i) => button.style.setProperty('--sky', sky(HOUR_NAMES[i][0])))
    this.selectHour = hours.select

    const lamp = slider('Luminária', 'luminaria', settings.lamp ?? 0.5, (v) => events.onChange({ lamp: v }))
    const auto = el('button', { type: 'button', className: 'tool', textContent: 'Automática' })
    auto.addEventListener('click', () => events.onChange({ lamp: null }))
    this.showLamp = (level, automatic) => {
      setSlider(lamp, level)
      auto.disabled = automatic
    }

    const paper = choices<Paper>('Papel', 'chips', Object.entries(PAPERS).map(([id, { name }]) => [id as Paper, name]), settings.paper, (value) => events.onChange({ paper: value }))
    const view = choices<ViewChoice>('Páginas à vista', 'chips', [['auto', 'Automático'], ['spread', 'Duas'], ['single', 'Uma']], settings.view, (value) => events.onChange({ view: value }))
    this.selectView = view.select
    const binding = choices<BindingChoice>('Encadernação', 'chips', [['auto', 'Automática'], ['side', 'Na lateral'], ['top', 'No topo']], settings.binding, (value) => events.onChange({ binding: value }))
    const rotate = el('button', { type: 'button', className: 'quiet add', textContent: 'Girar as páginas 90°' })
    rotate.addEventListener('click', () => events.onRotate())
    const quality = choices<QualityChoice>('Qualidade da imagem', 'chips', [['auto', 'Automática'], ['max', 'Máxima'], ['light', 'Leve']], settings.quality, (value) => events.onChange({ quality: value }))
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
      el('h2', { textContent: 'Qualidade da imagem' }),
      quality.group,
      el('p', { className: 'hint', textContent: 'A automática é leve e diminui mais se a animação perder a fluidez. A máxima capricha em sombras e reflexos, mas pede uma boa placa de vídeo.' }),
      el('label', { className: 'check' }, still, 'Menos movimento na cena'),
    )
  }
}
