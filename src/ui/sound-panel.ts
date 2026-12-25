import { PAGE_TURN, SOUNDS, type SoundDef } from '../audio/catalog'
import type { Mixer } from '../audio/mixer'
import { RECORDING_CREDITS } from '../audio/recordings'
import type { Hour } from '../scene/daylight'
import { el, setSlider, slider } from './dom'
import { icon } from './icons'

interface Mood {
  name: string
  hour: Hour
  levels: Record<string, number>
}

/** O clima que embala a tela de dormir quando nada estava tocando. */
export const LULLABY: Mood = { name: 'Chuva à noite', hour: 'noite', levels: { chuva: 0.55, vento: 0.2 } }

/** O que acompanha a leitura quando nada estava tocando. */
export const COMPANY: Mood = { name: 'Lo-fi com chuva', hour: 'tarde', levels: { 'lofi-tarde': 0.6, chuva: 0.4 } }

/** Combinações prontas de sons e hora do dia. */
const MOODS: Mood[] = [
  { name: 'Tempestade', hour: 'noite', levels: { chuva: 0.7, trovoada: 0.65, vento: 0.35, lareira: 0.4 } },
  { name: 'Manhã na praia', hour: 'manha', levels: { ondas: 0.65, passaros: 0.45, vento: 0.2 } },
  COMPANY,
  { name: 'Madrugada', hour: 'noite', levels: { 'lofi-madrugada': 0.55, grilos: 0.4, lareira: 0.35 } },
  { name: 'Bossa no fim do dia', hour: 'tarde', levels: { bossa: 0.6, ondas: 0.4 } },
  LULLABY,
  { name: 'Mar à noite', hour: 'noite', levels: { ondas: 0.55, grilos: 0.25 } },
]

/** Volta a tocar o que estava ligado na última visita; se não havia nada, toca `mood`. */
export function playSomething(mixer: Mixer, mood: Mood): void {
  if (![...mixer.ids('ambience'), ...mixer.ids('music')].some((id) => mixer.channel(id).on)) mixer.apply(mood.levels)
  if (mixer.silenced) mixer.setSilenced(false)
}

export interface SoundPanelEvents {
  onMood(hour: Hour): void
  onAddFiles(): void
  onRemoveFile(id: string): void
}

/** O mixer na tela: uma linha por fonte, cada uma com liga/desliga e volume próprios. */
export class SoundPanel {
  private readonly rows = new Map<string, () => void>()
  private readonly music = el('div')
  private readonly refreshMaster: () => void

  constructor(
    panel: HTMLElement,
    private readonly mixer: Mixer,
    private readonly events: SoundPanelEvents,
  ) {
    const master = slider('Volume geral', 'volume-geral', mixer.master, (v) => mixer.setMaster(v))
    const silence = el('button', { type: 'button', className: 'quiet', attrs: { 'aria-pressed': 'false' } })
    silence.addEventListener('click', () => mixer.setSilenced(!mixer.silenced))
    this.refreshMaster = () => {
      setSlider(master, mixer.master)
      silence.textContent = mixer.silenced ? 'Voltar o som' : 'Silenciar tudo'
      silence.setAttribute('aria-pressed', String(mixer.silenced))
    }

    const moods = el('div', { className: 'chips' })
    for (const mood of MOODS) {
      const chip = el('button', { type: 'button', textContent: mood.name })
      chip.addEventListener('click', () => {
        mixer.apply(mood.levels)
        events.onMood(mood.hour)
      })
      moods.append(chip)
    }

    const add = el('button', { type: 'button', className: 'quiet add', textContent: 'Adicionar músicas ou sons seus' })
    add.addEventListener('click', () => events.onAddFiles())

    const ambience = SOUNDS.filter((s) => s.kind === 'ambience')
    this.music.append(...SOUNDS.filter((s) => s.kind === 'music').map((s) => this.row(s)))
    panel.append(
      el('div', { className: 'master' }, el('label', { htmlFor: 'volume-geral', textContent: 'Volume geral' }), master, silence),
      el('h2', { textContent: 'Climas' }),
      moods,
      el('h2', { textContent: 'Ambiente' }),
      ...ambience.map((s) => this.row(s)),
      el('h2', { textContent: 'Música' }),
      this.music,
      add,
      el('p', { className: 'hint', textContent: 'MP3, WAV, OGG e outros. Os arquivos valem até você fechar a página.' }),
      el('h2', { textContent: 'Livro' }),
      this.row(PAGE_TURN),
      el('p', { className: 'hint credits', textContent: RECORDING_CREDITS }),
    )
    mixer.subscribe((id) => {
      if (id === null) this.refresh()
      else this.rows.get(id)?.()
    })
    this.refresh()
  }

  addFileRow(id: string, name: string): void {
    this.music.append(this.row({ id, name }, true))
  }

  private refresh(): void {
    this.refreshMaster()
    for (const update of this.rows.values()) update()
  }

  private row(sound: Pick<SoundDef, 'id' | 'name' | 'range'>, own = false): HTMLElement {
    const { mixer } = this
    const { id, name } = sound
    const row = el('div', { className: 'source' })
    const toggle = el('button', { type: 'button', className: 'switch', html: icon(SOUNDS.some((s) => s.id === id && s.kind === 'music') || own ? 'music' : id) })
    toggle.addEventListener('click', () => mixer.toggle(id))
    const label = el('label', { className: 'name', htmlFor: `volume-${id}`, textContent: name, title: name })
    const level = slider(`Volume: ${name}`, `volume-${id}`, 0, (v) => mixer.setVolume(id, v))
    level.classList.add('level')
    row.append(toggle, label, level)

    const output = el('output')
    if (own) {
      const remove = el('button', { type: 'button', className: 'remove', html: icon('remove'), attrs: { 'aria-label': `Remover ${name}` } })
      remove.addEventListener('click', () => {
        this.rows.delete(id)
        row.remove()
        this.events.onRemoveFile(id)
      })
      row.append(remove)
    } else row.append(output)

    let fine: HTMLInputElement | null = null
    if (sound.range) {
      const [low, high] = sound.range
      fine = slider(`${name}: de ${low} a ${high}`, `ajuste-${id}`, 0.5, (v) => mixer.setCharacter(id, v))
      row.append(el('div', { className: 'fine' }, low, fine, high))
    }

    const update = () => {
      const state = mixer.channel(id)
      row.classList.toggle('on', state.on)
      toggle.setAttribute('aria-pressed', String(state.on))
      toggle.setAttribute('aria-label', `${state.on ? 'Silenciar' : 'Tocar'} ${name}`)
      setSlider(level, state.volume)
      output.textContent = state.on ? `${Math.round(state.volume * 100)}%` : 'mudo'
      if (fine) setSlider(fine, state.character)
    }
    this.rows.set(id, update)
    update()
    return row
  }
}
