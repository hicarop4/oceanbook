import type { SoundDef } from './catalog'
import { chain, gain, limiter } from './nodes'
import { PARTS, TRACKS } from './tracks'
import { pcm, wav } from './wav'

export interface Layer {
  sound: SoundDef
  /** Ganho da fonte, já com o nivelamento dela. */
  level: number
  character: number
}

export interface Bed {
  file: Blob
  /** Duração do trecho que se repete dentro do arquivo, em segundos. */
  cycle: number
  /** Relâmpagos de cada trecho, para a cena acompanhar os trovões. */
  strikes: { at: number; power: number }[]
}

/** A taxa das gravações: mais que isso só ocuparia memória. */
const RATE = 32000
const CYCLE = 180
/** Duração do arquivo: a cada recomeço o navegador deixa um respiro, então ele precisa ser raro. */
const LENGTH = 30 * 60
/** Quanto o fim de um trecho soa por cima do começo do seguinte. Cobre o fim das notas de uma música. */
const OVERLAP = 7
/** Subida no começo do arquivo e descida no fim. */
const EDGE = 0.8

/**
 * Mistura os sons ligados em uma faixa só. Um arquivo tocando é o que o celular mantém com a tela
 * bloqueada, e custa o mínimo: nada mais é calculado enquanto ele toca.
 */
export async function makeBed(layers: Layer[], master: number): Promise<Bed> {
  // Com música, a faixa dura o ciclo inteiro dela, para não cortá-la no meio.
  const song = layers.find(({ sound }) => sound.id in TRACKS)
  const cycle = song ? PARTS * TRACKS[song.sound.id as keyof typeof TRACKS] : CYCLE
  const ctx = new OfflineAudioContext(2, Math.round((cycle + OVERLAP) * RATE), RATE)
  const strikes: Bed['strikes'] = []
  let missing = false
  const cues = {
    onStrike: (power: number, at: number) => void strikes.push({ at, power }),
    onMissing: () => void (missing = true),
  }

  const mix = gain(ctx, master)
  chain(mix, limiter(ctx), ctx.destination)

  const voices = layers.map(({ sound, level, character }) => {
    const strip = gain(ctx, level)
    if (sound.kind === 'ambience') blendEnds(strip.gain, level, cycle)
    strip.connect(mix)
    return sound.make(ctx, strip, character, cues)
  })
  // A cada volta entra um trecho de cada música; os trovões precisam da segunda, já baixados.
  for (let round = 0; round < PARTS; round++) {
    for (const voice of voices) voice.schedule?.(cycle)
    await Promise.all(voices.map((voice) => voice.settled()))
  }
  if (missing) throw new Error('faltou uma gravação para a faixa')
  const sound = await ctx.startRendering()
  const channels = [sound.getChannelData(0), sound.getChannelData(1)].map((data) => wrap(data, Math.round(cycle * RATE)))
  return { file: wav(await pcm(channels), RATE, Math.round(LENGTH / cycle), EDGE * RATE), cycle, strikes }
}

/** Entrada e saída que se completam: somadas pelo `wrap`, a chuva não sobe nem desce na emenda. */
function blendEnds(target: AudioParam, level: number, cycle: number): void {
  const rise = Float32Array.from({ length: 129 }, (_, i) => level * Math.sin((i / 128) * (Math.PI / 2)))
  target.setValueCurveAtTime(rise, 0, OVERLAP)
  target.setValueCurveAtTime(rise.toReversed(), cycle, OVERLAP)
}

/** Soma ao começo o que passou de `length`, para o trecho se repetir sem emenda. */
export function wrap(data: Float32Array, length: number): Float32Array {
  for (let i = length; i < data.length; i++) data[i - length] += data[i]
  return data.subarray(0, length)
}
