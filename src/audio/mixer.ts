/** Estado do mixer: cada fonte tem volume, liga/desliga e caráter próprios. Não conhece Web Audio. */

export type ChannelKind = 'ambience' | 'music' | 'effect'

export interface ChannelDef {
  id: string
  kind: ChannelKind
  volume: number
  on?: boolean
  character?: number
  /** Arquivo do leitor: vale só nesta visita. */
  own?: boolean
}

export interface ChannelState {
  on: boolean
  /** Posição do controle, 0..1. */
  volume: number
  /** Ajuste próprio do som (garoa ↔ temporal, distante ↔ frequente), 0..1. */
  character: number
}

export interface MixerSnapshot {
  master: number
  channels: Record<string, ChannelState>
}

/** `null` avisa que várias fontes ou o volume geral mudaram. */
export type MixerListener = (id: string | null) => void

interface Channel extends ChannelState {
  kind: ChannelKind
  own: boolean
  /** Volume que volta quando uma fonte zerada é religada. */
  audible: number
}

export class Mixer {
  private channels = new Map<string, Channel>()
  private listeners = new Set<MixerListener>()
  private masterVolume = 0.9
  private isSilenced = false

  constructor(defs: ChannelDef[], saved?: unknown) {
    const snapshot = isRecord(saved) ? saved : {}
    const channels = isRecord(snapshot.channels) ? snapshot.channels : {}
    for (const def of defs) this.insert(def, channels[def.id])
    if (isLevel(snapshot.master)) this.masterVolume = snapshot.master
  }

  get master(): number {
    return this.masterVolume
  }

  get silenced(): boolean {
    return this.isSilenced
  }

  ids(kind?: ChannelKind): string[] {
    return [...this.channels].filter(([, c]) => !kind || c.kind === kind).map(([id]) => id)
  }

  channel(id: string): ChannelState {
    const { on, volume, character } = this.get(id)
    return { on, volume, character }
  }

  /** Ganho que a fonte deve ter agora, sem contar o volume geral. */
  gain(id: string): number {
    const { on, volume } = this.get(id)
    return on ? taper(volume) : 0
  }

  masterGain(): number {
    return this.isSilenced ? 0 : taper(this.masterVolume)
  }

  setVolume(id: string, volume: number): void {
    const channel = this.get(id)
    channel.volume = clamp(volume)
    channel.on = channel.volume > 0
    if (channel.on) channel.audible = channel.volume
    this.notify(id)
  }

  toggle(id: string, on = !this.get(id).on): void {
    const channel = this.get(id)
    channel.on = on
    if (on && channel.volume === 0) channel.volume = channel.audible
    this.notify(id)
  }

  setCharacter(id: string, character: number): void {
    this.get(id).character = clamp(character)
    this.notify(id)
  }

  setMaster(volume: number): void {
    this.masterVolume = clamp(volume)
    this.isSilenced = false
    this.notify(null)
  }

  setSilenced(silenced: boolean): void {
    this.isSilenced = silenced
    this.notify(null)
  }

  /**
   * Liga as fontes do clima nos volumes dados e desliga as demais. Ficam como estão os efeitos do
   * livro e, se o clima não traz música, os arquivos do leitor.
   */
  apply(levels: Record<string, number>): void {
    const bringsMusic = this.ids('music').some((id) => id in levels)
    for (const [id, channel] of this.channels) {
      if (channel.kind === 'effect' || (channel.own && !bringsMusic)) continue
      const level = levels[id]
      channel.on = level !== undefined
      if (level !== undefined) channel.volume = channel.audible = clamp(level)
    }
    this.isSilenced = false
    this.notify(null)
  }

  add(def: ChannelDef): void {
    this.insert(def)
    this.notify(def.id)
  }

  remove(id: string): void {
    this.channels.delete(id)
    this.notify(null)
  }

  subscribe(listener: MixerListener): void {
    this.listeners.add(listener)
  }

  /** O que vale a pena lembrar para a próxima visita. */
  snapshot(): MixerSnapshot {
    const lasting = [...this.channels].filter(([, channel]) => !channel.own)
    return {
      master: this.masterVolume,
      channels: Object.fromEntries(lasting.map(([id]) => [id, this.channel(id)])),
    }
  }

  private insert(def: ChannelDef, saved?: unknown): void {
    const s = isRecord(saved) ? saved : {}
    const volume = isLevel(s.volume) ? s.volume : def.volume
    this.channels.set(def.id, {
      kind: def.kind,
      own: def.own ?? false,
      on: typeof s.on === 'boolean' ? s.on : (def.on ?? false),
      volume,
      character: isLevel(s.character) ? s.character : (def.character ?? 0.5),
      audible: volume || def.volume,
    })
  }

  private get(id: string): Channel {
    const channel = this.channels.get(id)
    if (!channel) throw new Error(`Fonte de áudio desconhecida: ${id}`)
    return channel
  }

  private notify(id: string | null): void {
    for (const listener of this.listeners) listener(id)
  }
}

/** O ouvido percebe volume em escala logarítmica: o quadrado deixa o controle uniforme. */
function taper(volume: number): number {
  return volume * volume
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function isLevel(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
