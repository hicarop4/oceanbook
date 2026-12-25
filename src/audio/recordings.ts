/** Gravações reais preparadas por `scripts/make_recordings.py`. */
const FILES = import.meta.glob<string>('./recordings/*.mp3', { query: '?url', import: 'default', eager: true })

/** Quem gravou os sons, para mostrar ao lado do mixer. */
export const RECORDING_CREDITS =
  'Gravações reais: Joseph Sardin, BigSoundBank.com (CC0). Trovões: também Richard Humphries, via Freesound e Wikimedia Commons (CC BY 3.0 e 4.0), cortados e nivelados.'

const RATE = 32000
/** O MP3 pode trazer um respiro de silêncio nas pontas. */
const PADDING = 0.08

/** Baixa e decodifica só na hora de tocar: aberta, uma gravação ocupa vinte vezes o tamanho do arquivo. */
export async function decode(name: string): Promise<AudioBuffer> {
  const url = FILES[`./recordings/${name}.mp3`]
  if (url === undefined) throw new Error(`Gravação inexistente: ${name}`)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Gravação ${name}: ${response.status}`)
  return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await response.arrayBuffer())
}

/** Funde o fim com o começo, para o trecho se repetir sem emenda. */
export function seamless(source: AudioBuffer, blend: number): AudioBuffer {
  const { sampleRate, numberOfChannels } = source
  const skip = Math.round(PADDING * sampleRate)
  const overlap = Math.round(blend * sampleRate)
  const length = source.length - 2 * skip - overlap
  const result = new AudioBuffer({ length, numberOfChannels, sampleRate })
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const from = source.getChannelData(channel).subarray(skip)
    const to = result.getChannelData(channel)
    to.set(from.subarray(0, length))
    for (let i = 0; i < overlap; i++) {
      const t = (i / overlap) * (Math.PI / 2)
      to[i] = from[length + i] * Math.cos(t) + from[i] * Math.sin(t)
    }
  }
  return result
}
