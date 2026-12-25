import type { Weather } from '../scene/weather'
import { birds, crickets, fire, rain, storm, waves, wind } from './ambience'
import type { ChannelDef } from './mixer'
import { musicVoice } from './music/player'
import { bossaGuitar, lofiAfternoon, lofiNight, pianoRoom } from './music/score'
import type { VoiceMaker } from './voice'

export interface SoundDef extends ChannelDef {
  name: string
  make: VoiceMaker
  /** Nivela a fonte com as outras, para o mesmo volume soar parecido. */
  trim: number
  /** Fenômeno da cena que acompanha o volume. */
  weather?: keyof Weather
  /** Extremos do ajuste fino. */
  range?: [low: string, high: string]
}

export const SOUNDS: SoundDef[] = [
  { id: 'chuva', kind: 'ambience', name: 'Chuva', volume: 0.6, character: 0.4, make: rain, trim: 2.45, weather: 'rain', range: ['Garoa', 'Temporal'] },
  { id: 'trovoada', kind: 'ambience', name: 'Trovoada', volume: 0.6, character: 0.45, make: storm, trim: 1.4, weather: 'storm', range: ['Rara', 'Frequente'] },
  { id: 'ondas', kind: 'ambience', name: 'Ondas do mar', volume: 0.6, character: 0.4, make: waves, trim: 2, weather: 'waves', range: ['Mar calmo', 'Ressaca'] },
  { id: 'passaros', kind: 'ambience', name: 'Pássaros', volume: 0.5, character: 0.45, make: birds, trim: 2.1, weather: 'birds', range: ['Poucos', 'Revoada'] },
  { id: 'vento', kind: 'ambience', name: 'Vento', volume: 0.5, character: 0.35, make: wind, trim: 2.35, weather: 'wind', range: ['Brisa', 'Ventania'] },
  { id: 'lareira', kind: 'ambience', name: 'Lareira', volume: 0.55, character: 0.45, make: fire, trim: 2.5, weather: 'fire', range: ['Brasa', 'Fogo alto'] },
  { id: 'grilos', kind: 'ambience', name: 'Grilos', volume: 0.45, character: 0.5, make: crickets, trim: 1.9, weather: 'crickets', range: ['Um só', 'Muitos'] },

  { id: 'lofi-tarde', kind: 'music', name: 'Lo-fi da tarde', volume: 0.6, trim: 1.28, make: musicVoice(lofiAfternoon, { warmth: 3400, wobble: 1, dust: 1, room: { seconds: 1.4, wet: 0.35 } }) },
  { id: 'lofi-madrugada', kind: 'music', name: 'Lo-fi da madrugada', volume: 0.6, trim: 1.25, make: musicVoice(lofiNight, { warmth: 2600, wobble: 1.3, dust: 0.8, room: { seconds: 2.4, wet: 0.55 } }) },
  { id: 'piano', kind: 'music', name: 'Piano na sala', volume: 0.6, trim: 1.9, make: musicVoice(pianoRoom, { warmth: 6500, wobble: 0.15, dust: 0, room: { seconds: 2.8, wet: 0.6 } }) },
  { id: 'bossa', kind: 'music', name: 'Violão de bossa', volume: 0.6, trim: 1.55, make: musicVoice(bossaGuitar, { warmth: 7000, wobble: 0.1, dust: 0, room: { seconds: 1.1, wet: 0.3 } }) },
]

/** Som das folhas e da capa. */
export const PAGE_TURN: ChannelDef & { name: string } = { id: 'folhas', kind: 'effect', name: 'Virar de página', volume: 0.55, on: true }
