import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PAGE_TURN, type SoundDef } from '../src/audio/catalog'
import { AudioEngine } from '../src/audio/engine'
import { Mixer } from '../src/audio/mixer'

const param = () => ({ value: 0, setTargetAtTime: vi.fn() })
const node = () => ({
  connect: (to: unknown) => to, disconnect: vi.fn(),
  gain: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
})

/** Contexto que começa parado e, como no iPhone, pode nunca responder ao pedido para tocar. */
class FakeContext {
  static last: FakeContext
  state = 'suspended'
  currentTime = 0
  destination = {}
  resume = vi.fn(() => new Promise<void>(() => undefined))
  createGain = node
  createDynamicsCompressor = node
  constructor() {
    FakeContext.last = this
  }
}

function setup() {
  const make = vi.fn(() => ({ stop: vi.fn() }))
  const sound = { id: 'chuva', kind: 'ambience', name: 'Chuva', volume: 0.6, on: true, trim: 1, make } as unknown as SoundDef
  const engine = new AudioEngine(new Mixer([sound, PAGE_TURN]), [sound], { onStrike: vi.fn(), onMissing: vi.fn() })
  return { engine, make }
}

describe('liberar o som no iPhone', () => {
  const audioSession = { type: 'auto' }
  beforeEach(() => {
    audioSession.type = 'auto'
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('navigator', { audioSession })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('pede para tocar mesmo com a chave no silencioso', () => {
    setup().engine.unlock()
    expect(audioSession.type).toBe('playback')
  })

  it('funciona em navegadores sem essa opção', () => {
    vi.stubGlobal('navigator', {})
    expect(() => setup().engine.unlock()).not.toThrow()
  })

  it('prepara os sons sem esperar a resposta do aparelho', () => {
    const { engine, make } = setup()
    engine.unlock()
    expect(make).toHaveBeenCalledOnce()
  })

  it('retoma depois de uma ligação ou da tela bloqueada', () => {
    const { engine } = setup()
    engine.unlock()
    FakeContext.last.state = 'interrupted'
    engine.unlock()
    expect(FakeContext.last.resume).toHaveBeenCalledTimes(2)
  })
})
