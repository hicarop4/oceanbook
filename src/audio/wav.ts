const HEADER = 44
/** Quadros convertidos antes de devolver a vez à tela, para nada engasgar. */
const SLICE = 160_000

/** Arquivo WAV de 16 bits com os canais dados: todo navegador toca, e não há nada a comprimir. */
export async function wav(channels: Float32Array[], sampleRate: number): Promise<Blob> {
  const frames = channels[0].length
  const block = channels.length * 2
  const header = new DataView(new ArrayBuffer(HEADER))
  const text = (at: number, value: string) => [...value].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  header.setUint32(4, HEADER - 8 + frames * block, true)
  text(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, channels.length, true)
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * block, true)
  header.setUint16(32, block, true)
  header.setUint16(34, 16, true)
  text(36, 'data')
  header.setUint32(40, frames * block, true)

  const samples = new Int16Array(frames * channels.length)
  for (let start = 0; start < frames; start += SLICE) {
    const end = Math.min(frames, start + SLICE)
    channels.forEach((data, c) => {
      for (let i = start; i < end; i++) samples[i * channels.length + c] = Math.max(-1, Math.min(1, data[i])) * 32767
    })
    await new Promise((resolve) => setTimeout(resolve))
  }
  return new Blob([header, samples], { type: 'audio/wav' })
}
