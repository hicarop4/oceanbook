import { beforeEach, describe, expect, it, vi } from 'vitest'
import { music } from '../src/audio/music'
import { decode } from '../src/audio/recordings'

vi.mock('../src/audio/recordings', () => ({ decode: vi.fn() }))

/** 24 compassos de quatro tempos a 64 batidas por minuto. */
const PART = 90

function play() {
  const starts: { at: number; buffer: unknown }[] = []
  const stopped = vi.fn()
  const ctx = {
    currentTime: 0,
    createBufferSource: () => {
      const source = { buffer: null as unknown, connect: vi.fn(), start: (at: number) => starts.push({ at, buffer: source.buffer }), stop: stopped }
      return source
    },
  }
  const onMissing = vi.fn()
  const voice = music('lofi-madrugada')(ctx as unknown as BaseAudioContext, {} as AudioNode, 0, { onStrike: vi.fn(), onMissing })
  const at = async (time: number) => {
    ctx.currentTime = time
    voice.schedule!(time + 2)
    await new Promise((resolve) => setTimeout(resolve))
  }
  return { at, starts, stopped, onMissing, voice }
}

describe('música gravada', () => {
  beforeEach(() => {
    vi.mocked(decode).mockReset().mockImplementation(async (name) => name as unknown as AudioBuffer)
  })

  it('emenda os dois trechos no compasso certo, mesmo com o relógio atrasado', async () => {
    const { at, starts } = play()
    await at(0)
    await at(70)
    await at(155)
    const [first, second, third] = starts
    expect(second.at - first.at).toBeCloseTo(PART)
    expect(third.at - second.at).toBeCloseTo(PART)
    expect(second.buffer).not.toBe(first.buffer)
    expect(third.buffer).toBe(first.buffer)
  })

  it('não baixa o trecho seguinte antes da hora', async () => {
    const { at } = play()
    await at(0)
    await at(30)
    expect(decode).toHaveBeenCalledTimes(1)
  })

  it('sem internet no meio, repete o trecho que já tem', async () => {
    const { at, starts, onMissing } = play()
    await at(0)
    vi.mocked(decode).mockRejectedValue(new Error('sem rede'))
    await at(70)
    expect(starts).toHaveLength(2)
    expect(starts[1].buffer).toBe(starts[0].buffer)
    expect(onMissing).not.toHaveBeenCalled()
  })

  it('avisa quando nem o primeiro trecho chega', async () => {
    vi.mocked(decode).mockRejectedValue(new Error('sem rede'))
    const { at, starts, onMissing } = play()
    await at(0)
    expect(starts).toHaveLength(0)
    expect(onMissing).toHaveBeenCalledOnce()
  })

  it('desligada durante o download, não começa a tocar depois', async () => {
    const { at, starts, voice } = play()
    const loading = at(0)
    voice.stop()
    await loading
    expect(starts).toHaveLength(0)
  })
})
