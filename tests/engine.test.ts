import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBed } from '../src/audio/bed'
import { PAGE_TURN, type SoundDef } from '../src/audio/catalog'
import { AudioEngine } from '../src/audio/engine'
import { Mixer } from '../src/audio/mixer'

vi.mock('../src/audio/bed', () => ({ makeBed: vi.fn() }))

const param = () => ({ value: 0, setTargetAtTime: vi.fn() })
const node = () => ({
  connect: (to: unknown) => to, disconnect: vi.fn(),
  gain: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
})

class FakeContext {
  static last: FakeContext
  /** O iPhone pode nunca responder ao pedido para tocar. */
  static stuck = false
  state = 'suspended'
  currentTime = 0
  destination = {}
  createGain = node
  createDynamicsCompressor = node
  resume = vi.fn(() => {
    if (FakeContext.stuck) return new Promise<void>(() => undefined)
    this.state = 'running'
    return Promise.resolve()
  })
  suspend = vi.fn(async () => void (this.state = 'suspended'))
  constructor() {
    FakeContext.last = this
  }
}

class FakeAudio {
  static last: FakeAudio
  static blocked = false
  src = ''
  loop = false
  volume = 1
  paused = true
  currentTime = 0
  constructor() {
    FakeAudio.last = this
  }
  async play() {
    if (FakeAudio.blocked) throw new Error('sem gesto')
    this.paused = false
  }
  pause() {
    this.paused = true
  }
}

const audioSession = { type: 'auto' }
const buttons: Record<string, () => void> = {}

function setup({ own = false } = {}) {
  const stop = vi.fn()
  const make = vi.fn(() => ({ stop, settled: () => Promise.resolve() }))
  const sound = { id: 'chuva', kind: 'ambience', name: 'Chuva', volume: 0.6, on: true, trim: 1, make } as unknown as SoundDef
  const extra = own ? [{ id: 'minha', kind: 'music', volume: 0.5, on: true, own: true } as const] : []
  const mixer = new Mixer([sound, PAGE_TURN, ...extra])
  const onStrike = vi.fn()
  const engine = new AudioEngine(mixer, [sound], { onStrike, onMissing: vi.fn() })
  engine.unlock()
  return { engine, mixer, make, stop, onStrike }
}

const bedIsPlaying = () => FakeAudio.last.src.startsWith('blob:') && !FakeAudio.last.paused

beforeEach(() => {
  vi.useFakeTimers()
  audioSession.type = 'auto'
  FakeContext.stuck = FakeAudio.blocked = false
  vi.mocked(makeBed).mockReset().mockResolvedValue({ file: new Blob(['faixa']), cycle: 10, strikes: [] })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { baseURI: 'https://exemplo.test/' })
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('MediaMetadata', class {})
  vi.stubGlobal('navigator', { audioSession, mediaSession: { setActionHandler: (name: string, run: () => void) => (buttons[name] = run) } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('liberar o som no iPhone', () => {
  it('pede para tocar mesmo com a chave no silencioso', () => {
    setup()
    expect(audioSession.type).toBe('playback')
  })

  it('funciona em navegadores sem essas opções', () => {
    vi.stubGlobal('navigator', {})
    expect(() => setup()).not.toThrow()
  })

  it('prepara os sons sem esperar a resposta do aparelho', () => {
    FakeContext.stuck = true
    expect(setup().make).toHaveBeenCalledOnce()
  })

  it('retoma depois de uma ligação ou da tela bloqueada', () => {
    const { engine } = setup()
    FakeContext.last.state = 'interrupted'
    engine.unlock()
    expect(FakeContext.last.state).toBe('running')
  })
})

describe('faixa única para a tela bloqueada', () => {
  it('assume quando a pessoa para de mexer, e o som ao vivo é desligado', async () => {
    const { engine, stop } = setup()
    expect(engine.lockProof).toBe(false)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(bedIsPlaying()).toBe(true)
    expect(FakeAudio.last.loop).toBe(true)
    expect(engine.lockProof).toBe(true)
    expect(stop).toHaveBeenCalledOnce()
    expect(FakeContext.last.state).toBe('suspended')
  })

  it('volta ao vivo a cada ajuste e refaz a faixa uma vez só', async () => {
    const { engine, mixer, make } = setup()
    await vi.advanceTimersByTimeAsync(15_000)
    for (const volume of [0.5, 0.4, 0.3]) mixer.setVolume('chuva', volume)
    expect(engine.lockProof).toBe(false)
    // Sem buraco: a faixa antiga só para com os sons ao vivo já prontos.
    expect(bedIsPlaying()).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(bedIsPlaying()).toBe(false)
    expect(make).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(engine.lockProof).toBe(true)
    expect(makeBed).toHaveBeenCalledTimes(2)
  })

  it('obedece aos botões da tela bloqueada sem precisar do som ao vivo', async () => {
    const { engine, mixer } = setup()
    await vi.advanceTimersByTimeAsync(15_000)
    const resumes = FakeContext.last.resume.mock.calls.length
    buttons.pause()
    expect(mixer.silenced).toBe(true)
    expect(bedIsPlaying()).toBe(false)
    buttons.play()
    await vi.advanceTimersByTimeAsync(0)
    expect(engine.lockProof).toBe(true)
    expect(FakeContext.last.resume).toHaveBeenCalledTimes(resumes)
    expect(makeBed).toHaveBeenCalledOnce()
  })

  it('segue ao vivo se o navegador barrar a faixa', async () => {
    const { engine } = setup()
    FakeAudio.blocked = true
    await vi.advanceTimersByTimeAsync(15_000)
    expect(engine.lockProof).toBe(false)
    expect(engine.running).toBe(true)
  })

  it('segue ao vivo se a faixa não puder ser feita', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.mocked(makeBed).mockRejectedValue(new Error('sem rede'))
    const { engine } = setup()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(engine.running).toBe(true)
    expect(makeBed).toHaveBeenCalledOnce()
  })

  it('não tenta com arquivos da pessoa', async () => {
    setup({ own: true })
    await vi.advanceTimersByTimeAsync(15_000)
    expect(makeBed).not.toHaveBeenCalled()
  })

  it('na leitura, mantém o som ao vivo ligado para as folhas', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', () => Promise.reject(new Error('sem rede')))
    const { engine } = setup()
    engine.startReading()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(engine.lockProof).toBe(true)
    expect(FakeContext.last.state).toBe('running')
  })

  it('avisa de cada relâmpago uma vez por trecho', async () => {
    vi.mocked(makeBed).mockResolvedValue({ file: new Blob(['faixa']), cycle: 10, strikes: [{ at: 5, power: 0.7 }] })
    const { onStrike } = setup()
    await vi.advanceTimersByTimeAsync(4000)
    const run = async (from: number) => {
      for (let t = from; t < from + 10; t += 0.35) {
        FakeAudio.last.currentTime = t
        await vi.advanceTimersByTimeAsync(350)
      }
    }
    await run(0)
    expect(onStrike).toHaveBeenCalledOnce()
    await run(10)
    expect(onStrike).toHaveBeenCalledTimes(2)
  })
})
