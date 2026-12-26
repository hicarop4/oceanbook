import { PAGE_TURN, type SoundDef } from './catalog'
import type { Mixer } from './mixer'
import { chain, gain } from './nodes'
import { PaperSounds } from './paper'
import type { Voice, VoiceCues } from './voice'

/** Quanto o som é programado à frente; cobre a lentidão dos relógios em abas de fundo. */
const AHEAD = 1.8
const FADE = 0.12

/** Ainda fora dos tipos do TypeScript; hoje só o Safari tem. */
type WithAudioSession = Navigator & { audioSession?: { type: string } }

interface Strip {
  gain: GainNode
  voice: Voice
  character: number
}

interface OwnTrack {
  element: HTMLAudioElement
  url: string
}

/** Liga o estado do mixer ao Web Audio: uma faixa independente por fonte. */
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

  constructor(
    private readonly mixer: Mixer,
    private readonly sounds: SoundDef[],
    private readonly cues: VoiceCues,
  ) {
    mixer.subscribe((id) => (id === null ? this.syncAll() : this.sync(id)))
    setInterval(() => this.schedule(), 350)
  }

  get running(): boolean {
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
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -9
      limiter.knee.value = 8
      limiter.ratio.value = 12
      limiter.attack.value = 0.004
      limiter.release.value = 0.22
      chain(this.master, limiter, ctx.destination)
      this.paper = gain(ctx, this.mixer.gain(PAGE_TURN.id))
      this.paper.connect(this.master)
    }
    this.fetchSheets()
    // Depois de uma ligação ou da tela bloqueada o iPhone usa um estado só dele, 'interrupted'. E lá a
    // promessa pode nunca se cumprir, então nada espera por ela.
    if (!this.running) this.ctx.resume().catch(() => undefined)
    this.syncAll()
    for (const { voice } of this.strips.values()) voice.wake?.()
  }

  /** Há um livro aberto: daqui em diante as folhas e a capa também soam. */
  startReading(): void {
    this.reading = true
    this.fetchSheets()
  }

  /** Quem só ouve os sons não precisa baixar os do papel. */
  private fetchSheets(): void {
    if (this.reading && this.ctx) this.sheets ??= new PaperSounds(this.ctx, this.paper!)
  }

  /** Parte do volume geral que resta, 0..1, para os sons irem embora aos poucos. */
  set fade(level: number) {
    if (level === this.faded) return
    this.faded = level
    this.syncMaster()
  }

  turnPage(effort: number): void {
    if (this.running && this.mixer.gain(PAGE_TURN.id) > 0) this.sheets?.turn(effort)
  }

  moveCover(opening: boolean): void {
    if (this.running && this.mixer.gain(PAGE_TURN.id) > 0) this.sheets?.cover(opening)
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
    if (mixer.silenced) this.resting = window.setTimeout(() => void ctx.suspend(), FADE * 10_000)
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
      strip = { gain: node, voice, character }
      this.strips.set(id, strip)
      voice.schedule?.(now + AHEAD)
    }
    strip.gain.gain.setTargetAtTime(level * (sound?.trim ?? 1), now, FADE)
    if (strip.character !== character) {
      strip.character = character
      strip.voice.tune?.(character)
    }
  }

  /** Some aos poucos e só então encerra, sem estalo. */
  private close(id: string, after?: () => void): void {
    const strip = this.strips.get(id)
    if (!strip || !this.ctx) return after?.()
    this.strips.delete(id)
    strip.gain.gain.setTargetAtTime(0, this.ctx.currentTime, FADE)
    setTimeout(() => {
      strip.voice.stop()
      strip.gain.disconnect()
      after?.()
    }, FADE * 7000)
  }

  private schedule(): void {
    if (!this.running) return
    for (const { voice } of this.strips.values()) voice.schedule?.(this.ctx!.currentTime + AHEAD)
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
    return { wake, stop: () => element.pause() }
  }
}
