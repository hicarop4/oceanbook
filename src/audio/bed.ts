import type { SoundDef } from './catalog'
import { chain, gain, limiter } from './nodes'
import { PARTS, TRACKS } from './tracks'
import { wav } from './wav'

export interface Layer {
  sound: SoundDef
  /** Ganho da fonte, já com o nivelamento dela. */
  level: number
  character: number
}

export interface Bed {
  file: Blob
  /** Relâmpagos da faixa, para a cena acompanhar os trovões. */
  strikes: { at: number; power: number }[]
}

/** A taxa das gravações: mais que isso só ocuparia memória. */
const RATE = 32000
const SECONDS = 180
/** A faixa se repete baixando e subindo rápido, porque o navegador deixa um respiro na emenda. */
const SEAM = 0.8

/**
 * Mistura os sons ligados em uma faixa só. Um arquivo tocando é o que o celular mantém com a tela
 * bloqueada, e custa o mínimo: nada mais é calculado enquanto ele toca.
 */
export async function makeBed(layers: Layer[], master: number): Promise<Bed> {
  // Com música, a faixa dura o ciclo inteiro dela, para não cortá-la no meio.
  const song = layers.find(({ sound }) => sound.id in TRACKS)
  const seconds = song ? PARTS * TRACKS[song.sound.id as keyof typeof TRACKS] : SECONDS
  const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE)
  const strikes: Bed['strikes'] = []
  let missing = false
  const cues = {
    onStrike: (power: number, at: number) => void strikes.push({ at, power }),
    onMissing: () => void (missing = true),
  }

  const mix = gain(ctx, master)
  const seam = gain(ctx, 0)
  seam.gain.setValueAtTime(0, 0)
  seam.gain.linearRampToValueAtTime(1, SEAM)
  seam.gain.setValueAtTime(1, seconds - SEAM)
  seam.gain.linearRampToValueAtTime(0, seconds)
  chain(mix, limiter(ctx), seam, ctx.destination)

  const voices = layers.map(({ sound, level, character }) => {
    const strip = gain(ctx, level)
    strip.connect(mix)
    return sound.make(ctx, strip, character, cues)
  })
  // A cada volta entra um trecho de cada música; os trovões precisam da segunda, já baixados.
  for (let round = 0; round < PARTS; round++) {
    for (const voice of voices) voice.schedule?.(seconds)
    await Promise.all(voices.map((voice) => voice.settled()))
  }
  if (missing) throw new Error('faltou uma gravação para a faixa')
  const sound = await ctx.startRendering()
  return { file: await wav([sound.getChannelData(0), sound.getChannelData(1)], RATE), strikes }
}
