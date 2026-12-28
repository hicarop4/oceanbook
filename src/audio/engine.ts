import { PAGE_TURN, type SoundDef } from './catalog'
import { makeBed, type Bed, type Layer } from './bed'
import type { Mixer } from './mixer'
import { chain, gain, limiter } from './nodes'
import { PaperSounds } from './paper'
import { Player } from './player'
import type { Voice, VoiceCues } from './voice'

/** Quanto o som é programado à frente; cobre a lentidão dos relógios em abas de fundo. */
const AHEAD = 1.8
const FADE = 0.12
/** Saída lenta dos sons ao vivo, enquanto a faixa entra. */
const HANDOVER = 0.5
const TICK = 350
/** Sem mudanças por este tempo, em ms, os sons viram uma faixa só. */
const CALM = 3000

/** Ainda fora dos tipos do TypeScript; hoje só o Safari tem. */
type WithAudioSession = Navigator & { audioSession?: { type: string } }

interface Strip {
  gain: GainNode
  voice: Voice
  character: number
  /** Já baixou e está soando. */
  ready: boolean
}

interface OwnTrack {
  element: HTMLAudioElement
  url: string
}

/**
 * Liga o estado do mixer ao som. Enquanto a pessoa ajusta, cada fonte toca ao vivo pelo Web Audio, com
 * controle próprio. Quando ela para, tudo vira uma faixa em um tocador comum, que continua com o
 * celular bloqueado e quase não usa o processador.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private readonly strips = new Map<string, Strip>()
  private readonly tracks = new Map<string, OwnTrack>()
  private paper: GainNode | null = null
  private sheets: PaperSounds | null = null
  private reading = false
  private faded = 1
  private resting = 0
  private player: Player | null = null
  private bed: ({ key: string } & Omit<Bed, 'file'>) | null = null
  /** A faixa está no lugar dos sons ao vivo. */
  private onBed = false
  private calming = 0
  private mixing = false
  /** Até que ponto do trecho os relâmpagos já foram avisados, em segundos. */
  private struck = 0

  constructor(
    private readonly mixer: Mixer,
    private readonly sounds: SoundDef[],
    private readonly cues: VoiceCues,
  ) {
    mixer.subscribe((id) => this.update(id))
    setInterval(() => this.tick(), TICK)
  }

  /** Soa tudo o que deveria: na leitura, as folhas também precisam do som ao vivo. */
  get running(): boolean {
    return this.live || (this.lockProof && !this.reading)
  }

  /** Tocando de um jeito que continua com a tela bloqueada. */
  get lockProof(): boolean {
    return this.onBed && this.player!.playing
  }

  private get live(): boolean {
    return this.ctx?.state === 'running'
  }

  /** Navegadores só liberam áudio depois de um gesto; chame a partir de um clique ou tecla. */
  unlock(): void {
    if (!this.ctx) {
      // Sem isto o iPhone cala tudo quando a chave lateral está no silencioso.
      const { audioSession } = navigator as WithAudioSession
      if (audioSession) audioSession.type = 'playback'
      const ctx = new AudioContext({ latencyHint: 'playback' })
      this.ctx = ctx
      this.master = gain(ctx, 0)
      chain(this.master, limiter(ctx), ctx.destination)
      this.paper = gain(ctx, this.mixer.gain(PAGE_TURN.id))
      this.paper.connect(this.master)
      this.player = new Player({ play: () => this.mixer.setSilenced(false), pause: () => this.mixer.setSilenced(true) })
    }
    this.player!.prime()
    this.fetchSheets()
    if (this.reading) this.wakeContext()
    this.update(null)
    for (const { voice } of this.strips.values()) voice.wake?.()
  }

  private wakeContext(): void {
    // Depois de uma ligação ou da tela bloqueada o iPhone usa um estado só dele, 'interrupted'. E lá a
    // promessa pode nunca se cumprir, então nada espera por ela.
    if (!this.live) this.ctx?.resume().catch(() => undefined)
  }

  /** Há um livro aberto: daqui em diante as folhas e a capa também soam. */
  startReading(): void {
    this.reading = true
    this.fetchSheets()
    if (!this.mixer.silenced) this.wakeContext()
    this.syncMaster()
  }

  /** Quem só ouve os sons não precisa baixar os do papel. */
  private fetchSheets(): void {
    if (this.reading && this.ctx) this.sheets ??= new PaperSounds(this.ctx, this.paper!)
  }

  /** Parte do volume geral que resta, 0..1, para os sons irem embora aos poucos. */
  set fade(level: number) {
    if (level === this.faded) return
    this.faded = level
    if (this.player) this.player.volume = level
    this.syncMaster()
  }

  turnPage(effort: number): void {
    if (this.live && this.mixer.gain(PAGE_TURN.id) > 0) this.sheets?.turn(effort)
  }

  moveCover(opening: boolean): void {
    if (this.live && this.mixer.gain(PAGE_TURN.id) > 0) this.sheets?.cover(opening)
  }

  /** Inclui um arquivo de áudio do leitor como mais uma fonte. Devolve o id da fonte. */
  addFile(file: File): Promise<{ id: string; name: string }> {
    const url = URL.createObjectURL(file)
    const element = new Audio(url)
    element.loop = true
    return new Promise((resolve, reject) => {
      element.addEventListener('canplay', () => {
        const id = crypto.randomUUID()
        const name = file.name.replace(/\.[^.]+$/, '')
        this.tracks.set(id, { element, url })
        resolve({ id, name })
      }, { once: true })
      element.addEventListener('error', () => {
        URL.revokeObjectURL(url)
        reject(new Error('formato não suportado'))
      }, { once: true })
    })
  }

  removeFile(id: string): void {
    const track = this.tracks.get(id)
    if (!track) return
    this.tracks.delete(id)
    this.close(id, () => URL.revokeObjectURL(track.url))
  }

  /** Decide entre o som ao vivo e a faixa pronta a cada mudança do mixer. */
  private update(id: string | null): void {
    if (!this.ctx) return
    if (id === PAGE_TURN.id) return this.sync(id)
    clearTimeout(this.calming)
    if (this.mixer.silenced) {
      this.player!.pause()
      return this.syncMaster()
    }
    const key = this.mixKey()
    if (key !== null && key === this.bed?.key) return void this.playBed()
    if (this.onBed) {
      // A faixa segue tocando até os sons ao vivo estarem prontos; `tick` a encerra.
      this.onBed = false
      id = null
    }
    this.wakeContext()
    if (id === null) this.syncAll()
    else this.sync(id)
    if (key !== null) this.calming = window.setTimeout(() => void this.mixDown(), CALM)
  }

  private audible(): Layer[] | null {
    const ids = this.mixer.ids().filter((id) => id !== PAGE_TURN.id && this.mixer.gain(id) > 0)
    const layers = ids.map((id) => {
      const sound = this.sounds.find((s) => s.id === id)
      return sound && { sound, level: this.mixer.gain(id) * sound.trim, character: this.mixer.channel(id).character }
    })
    // Os arquivos da pessoa podem ser longos demais para caber em uma faixa: esses tocam sempre ao vivo.
    return layers.length && layers.every((layer) => layer !== undefined) ? layers : null
  }

  /** Identifica a mistura atual. `null` quando ela não pode virar faixa. */
  private mixKey(): string | null {
    const layers = this.audible()
    return layers && JSON.stringify([this.mixer.masterGain(), layers.map(({ sound, level, character }) => [sound.id, level, character])])
  }

  private async mixDown(): Promise<void> {
    const layers = this.audible()
    const key = this.mixKey()
    // Uma por vez: a que está sendo feita confere no fim se ainda serve.
    if (this.mixing || !layers) return
    this.mixing = true
    try {
      const { file, ...rest } = await makeBed(layers, this.mixer.masterGain())
      if (this.mixer.silenced || key === this.mixKey()) {
        this.player!.load(file)
        this.bed = { key: key!, ...rest }
      }
    } catch (error) {
      console.warn('Os sons seguem ao vivo, sem a faixa única', error)
      return
    } finally {
      this.mixing = false
    }
    this.update(null)
  }

  private async playBed(): Promise<void> {
    if (this.lockProof) return
    this.onBed = true
    this.struck = this.player!.time % this.bed!.cycle
    try {
      await this.player!.play()
    } catch {
      // O navegador barrou ou a pessoa pausou no caminho. O próximo toque tenta de novo.
      this.onBed = false
      if (this.mixer.silenced) return
      this.wakeContext()
      this.syncAll()
      return
    }
    if (!this.onBed) return
    for (const id of [...this.strips.keys()]) this.close(id, undefined, HANDOVER)
    this.syncMaster()
  }

  private syncAll(): void {
    if (!this.ctx) return
    this.syncMaster()
    for (const id of new Set([...this.mixer.ids(), ...this.strips.keys()])) this.sync(id)
  }

  private syncMaster(): void {
    const { ctx, mixer } = this
    if (!ctx) return
    this.master!.gain.setTargetAtTime(mixer.masterGain() * this.faded, ctx.currentTime, FADE)
    // Tudo calado: para de calcular sons que ninguém ouve. `unlock` retoma de onde parou.
    clearTimeout(this.resting)
    if (mixer.silenced || (this.onBed && !this.reading)) this.resting = window.setTimeout(() => void ctx.suspend(), HANDOVER * 10_000)
  }

  private sync(id: string): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (id === PAGE_TURN.id) return void this.paper!.gain.setTargetAtTime(this.mixer.gain(id), now, FADE)
    const known = this.mixer.ids().includes(id)
    const level = known ? this.mixer.gain(id) : 0
    if (level === 0) return this.close(id)

    const sound = this.sounds.find((s) => s.id === id)
    const { character } = this.mixer.channel(id)
    let strip = this.strips.get(id)
    if (!strip) {
      const node = gain(this.ctx, 0)
      node.connect(this.master!)
      const voice = sound ? sound.make(this.ctx, node, character, this.cues) : this.fileVoice(id, node)
      if (!voice) return
      const opened: Strip = { gain: node, voice, character, ready: false }
      strip = opened
      this.strips.set(id, strip)
      voice.schedule?.(now + AHEAD)
      void voice.settled().then(() => (opened.ready = true))
    }
    strip.gain.gain.setTargetAtTime(level * (sound?.trim ?? 1), now, FADE)
    if (strip.character !== character) {
      strip.character = character
      strip.voice.tune?.(character)
    }
  }

  /** Some aos poucos e só então encerra, sem estalo. */
  private close(id: string, after?: () => void, fade = FADE): void {
    const strip = this.strips.get(id)
    if (!strip || !this.ctx) return after?.()
    this.strips.delete(id)
    strip.gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade)
    setTimeout(() => {
      strip.voice.stop()
      strip.gain.disconnect()
      after?.()
    }, fade * 7000)
  }

  private tick(): void {
    if (this.lockProof) return this.strike()
    if (!this.live) return
    const strips = [...this.strips.values()]
    for (const { voice } of strips) voice.schedule?.(this.ctx!.currentTime + AHEAD)
    if (!this.onBed && this.player!.playing && strips.every(({ ready }) => ready)) this.player!.pause()
  }

  /** Avisa dos relâmpagos da faixa que caem até a próxima checagem. */
  private strike(): void {
    const { cycle, strikes } = this.bed!
    const time = this.player!.time % cycle
    const until = time + TICK / 1000
    // O trecho recomeçou.
    if (time < this.struck - 1) this.struck = 0
    for (const { at, power } of strikes) if (at >= this.struck && at < until) this.cues.onStrike(power, at - time)
    this.struck = until
  }

  private fileVoice(id: string, out: AudioNode): Voice | null {
    const track = this.tracks.get(id)
    if (!track) return null
    // Um elemento só pode ser ligado uma vez ao contexto, então cada retomada usa um novo.
    const element = new Audio(track.url)
    element.loop = true
    element.currentTime = track.element.currentTime
    track.element = element
    this.ctx!.createMediaElementSource(element).connect(out)
    const wake = () => {
      // Um arquivo solto na página não conta como gesto: o navegador pode barrar até o primeiro clique.
      if (element.paused) void element.play().catch(() => undefined)
    }
    wake()
    return { wake, settled: () => Promise.resolve(), stop: () => element.pause() }
  }
}
