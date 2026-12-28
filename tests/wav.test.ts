import { describe, expect, it } from 'vitest'
import { wrap } from '../src/audio/bed'
import { pcm, wav } from '../src/audio/wav'

describe('faixa em WAV', () => {
  it('intercala os canais em 16 bits, sem estourar', async () => {
    const samples = await pcm([new Float32Array([0, 1, 2]), new Float32Array([-1, 0.5, -2])])
    expect([...samples]).toEqual([0, -32767, 32767, 16383, 32767, -32767])
  })

  it('repete o trecho inteiro, sem baixar o volume em ponto nenhum', async () => {
    const samples = Int16Array.from([100, -100, 200, -200, 300, -300, 400, -400])
    const file = await wav(samples, 32000, 3).arrayBuffer()
    const bytes = new DataView(file)
    const text = (at: number) => String.fromCharCode(...new Uint8Array(file, at, 4))
    expect([text(0), text(8), text(36)]).toEqual(['RIFF', 'WAVE', 'data'])
    expect(file.byteLength).toBe(44 + 48)
    expect(bytes.getUint32(4, true)).toBe(36 + 48)
    expect(bytes.getUint32(40, true)).toBe(48)
    expect(bytes.getUint32(28, true)).toBe(128000)
    const left = [...new Int16Array(file, 44)].filter((_, i) => i % 2 === 0)
    expect(left).toEqual([100, 200, 300, 400, 100, 200, 300, 400, 100, 200, 300, 400])
  })

  it('soma a sobra ao começo do trecho', () => {
    expect([...wrap(Float32Array.from([1, 2, 3, 4, 5]), 3)]).toEqual([5, 7, 3])
  })
})
