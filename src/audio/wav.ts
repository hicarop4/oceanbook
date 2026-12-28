const HEADER = 44
/** Quadros convertidos antes de devolver a vez à tela, para nada engasgar. */
const SLICE = 160_000

/** Intercala os canais em 16 bits, o formato que o WAV guarda. */
export async function pcm(channels: Float32Array[]): Promise<Int16Array<ArrayBuffer>> {
  const frames = channels[0].length
  const samples = new Int16Array(frames * channels.length)
  for (let start = 0; start < frames; start += SLICE) {
    const end = Math.min(frames, start + SLICE)
    channels.forEach((data, c) => {
      for (let i = start; i < end; i++) samples[i * channels.length + c] = Math.max(-1, Math.min(1, data[i])) * 32767
    })
    await new Promise((resolve) => setTimeout(resolve))
  }
  return samples
}

/**
 * Arquivo WAV estéreo com o trecho repetido `times` vezes. As repetições apontam para o mesmo pedaço de
 * memória, então meia hora ocupa o mesmo que um trecho.
 */
export function wav(samples: Int16Array<ArrayBuffer>, sampleRate: number, times: number): Blob {
  const block = 4
  const bytes = samples.byteLength * times
  const header = new DataView(new ArrayBuffer(HEADER))
  const text = (at: number, value: string) => [...value].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  header.setUint32(4, HEADER - 8 + bytes, true)
  text(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 2, true)
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * block, true)
  header.setUint16(32, block, true)
  header.setUint16(34, 16, true)
  text(36, 'data')
  header.setUint32(40, bytes, true)

  return new Blob([header, ...Array<Blob>(times).fill(new Blob([samples]))], { type: 'audio/wav' })
}
