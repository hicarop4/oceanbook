import type { AudioEngine } from '../audio/engine'
import type { Mixer } from '../audio/mixer'
import { SleepTimer } from '../audio/sleep-timer'
import { load, save } from '../storage'
import { isTouch } from '../touch'
import { $, choices, cover } from './dom'
import { setIcon } from './icons'
import { ScreenLock } from './screen-lock'
import { LULLABY, playSomething } from './sound-panel'
import { setTitle } from './title'

const TIMES = { sempre: null, 15: 15, 30: 30, 60: 60, 120: 120 } as const
type Time = `${keyof typeof TIMES}`
const TIME_NAMES: [Time, string][] = [['sempre', 'Não parar'], ['15', '15 min'], ['30', '30 min'], ['60', '1 hora'], ['120', '2 horas']]

/** Duração do anoitecer da tela, igual à do estilo, em ms. */
const DUSK = 900

const clock = (time: number) => new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

export interface SleepScreenEvents {
  /** A tela cobriu o quarto por inteiro, ou vai deixar de cobrir. */
  onCover(covered: boolean): void
}

/** Só os sons, no escuro: um relógio, o prazo para parar e o mixer. O livro fica guardado atrás. */
export class SleepScreen {
  private readonly timer = new SleepTimer()
  private readonly play = $<HTMLButtonElement>('#sleep-play')
  private readonly status = $('#sleep-status')
  private time: Time
  private ticking = 0
  private covering = 0
  private quiet = false
  /** Quando o prazo calou os sons. */
  private stoppedAt: number | null = null
  private readonly screen = new ScreenLock()
  private uncover: (() => void) | null = null

  constructor(
    private readonly root: HTMLElement,
    /** O mixer da leitura, que passa para cá enquanto esta tela está aberta. */
    private readonly sounds: HTMLElement,
    private readonly mixer: Mixer,
    private readonly audio: AudioEngine,
    private readonly events: SleepScreenEvents,
  ) {
    const saved = String(load('dormir')) as Time
    this.time = Object.hasOwn(TIMES, saved) ? saved : 'sempre'
    const times = choices<Time>('Parar os sons em', 'chips', TIME_NAMES, this.time, (time) => {
      this.time = time
      save('dormir', time)
      this.restart()
    })
    $('#sleep-times').append(times.group)
    this.play.addEventListener('click', () => this.toggle())
    mixer.subscribe(() => this.open && this.follow())
    document.addEventListener('visibilitychange', () => this.open && !document.hidden && this.holdScreen())
  }

  get open(): boolean {
    return !this.root.hidden
  }

  enter(): void {
    if (this.open) return
    this.root.append(this.sounds)
    this.sounds.hidden = false
    this.root.hidden = false
    document.body.classList.add('sleeping')
    this.uncover = cover(this.root)
    this.covering = window.setTimeout(() => this.events.onCover(true), DUSK)
    playSomething(this.mixer, LULLABY)
    this.quiet = false
    this.restart()
    this.holdScreen()
    this.ticking = window.setInterval(() => this.tick(), 1000)
    this.play.focus({ preventScroll: true })
  }

  leave(): void {
    if (!this.open) return
    clearTimeout(this.covering)
    clearInterval(this.ticking)
    this.events.onCover(false)
    this.root.hidden = true
    setTitle('sleep', null)
    this.sounds.hidden = true
    this.root.before(this.sounds)
    document.body.classList.remove('sleeping')
    this.uncover?.()
    this.timer.start(null, Date.now())
    this.audio.fade = 1
    this.holdScreen()
  }

  toggle(): void {
    this.mixer.setSilenced(!this.mixer.silenced)
  }

  /** Os sons podem parar e voltar por aqui, pelo mixer ou por um clima: o prazo sempre recomeça na volta. */
  private follow(): void {
    const { silenced } = this.mixer
    if (silenced !== this.quiet) {
      this.quiet = silenced
      if (silenced) this.timer.start(null, Date.now())
      else this.restart()
    }
    this.holdScreen()
    this.show()
  }

  private restart(): void {
    this.stoppedAt = null
    if (!this.mixer.silenced) this.timer.start(TIMES[this.time], Date.now())
    this.tick()
  }

  private tick(): void {
    const now = Date.now()
    if (this.timer.over(now)) {
      this.stoppedAt = this.timer.endsAt
      this.timer.start(null, now)
      this.mixer.setSilenced(true)
    }
    this.audio.fade = this.timer.level(now)
    this.holdScreen()
    this.show()
  }

  private show(): void {
    const { mixer, timer, playing } = this
    $('#clock').textContent = clock(Date.now())
    setTitle('sleep', mixer.silenced ? 'Sons pausados' : 'Só os sons')
    const next = mixer.silenced ? 'Tocar' : 'Pausar'
    if (this.play.title !== next) {
      this.play.title = next
      this.play.setAttribute('aria-label', next)
      setIcon($<SVGElement>('svg', this.play), mixer.silenced ? 'play' : 'pause')
    }
    const text =
      mixer.silenced && this.stoppedAt !== null ? `Os sons pararam às ${clock(this.stoppedAt)}.`
      : mixer.silenced ? 'Sons pausados.'
      : !playing ? 'Escolha um clima ou ligue um som.'
      : timer.endsAt !== null ? `Os sons baixam aos poucos e param às ${clock(timer.endsAt)}.`
      : 'Os sons tocam até você parar.'
    // É lido em voz alta a cada mudança, então só muda quando há novidade.
    if (this.status.textContent !== text) this.status.textContent = text
  }

  /** Alguma fonte ligada e com volume. */
  private get playing(): boolean {
    const { mixer } = this
    return [...mixer.ids('ambience'), ...mixer.ids('music')].some((id) => mixer.gain(id) > 0)
  }

  /** O som ao vivo para se o celular bloquear, então a tela fica acesa, só que preta, até a faixa única assumir. */
  private holdScreen(): void {
    if (isTouch()) void this.screen.hold(this.open && this.playing && this.mixer.masterGain() > 0 && !this.audio.lockProof)
  }
}
