import { expect, it } from 'vitest'
import { wav } from '../src/audio/wav'

it('escreve um WAV de 16 bits com os canais intercalados e sem estourar', async () => {
  const file = await wav([new Float32Array([0, 1, 2]), new Float32Array([-1, 0.5, -2])], 32000)
  const bytes = new DataView(await file.arrayBuffer())
  const text = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => bytes.getUint8(at + i)))
  expect([text(0), text(8), text(36)]).toEqual(['RIFF', 'WAVE', 'data'])
  expect(bytes.byteLength).toBe(56)
  expect(bytes.getUint32(4, true)).toBe(48)
  expect(bytes.getUint32(24, true)).toBe(32000)
  expect(bytes.getUint32(28, true)).toBe(128000)
  expect([0, 1, 2, 3, 4, 5].map((i) => bytes.getInt16(44 + i * 2, true))).toEqual([0, -32767, 32767, 16383, 32767, -32767])
})
