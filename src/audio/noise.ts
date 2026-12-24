import { between, seeded, type Random } from '../random'

export type NoiseColor = 'white' | 'pink' | 'brown'

const cache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

/** Guarda por contexto: os buffers são grandes e várias fontes usam os mesmos. */
export function cached(ctx: BaseAudioContext, key: string, make: () => AudioBuffer): AudioBuffer {
  let store = cache.get(ctx)
  if (!store) cache.set(ctx, (store = new Map()))
  let buffer = store.get(key)
  if (!buffer) store.set(key, (buffer = make()))
  return buffer
}

export function noiseBuffer(ctx: BaseAudioContext, color: NoiseColor, seconds = 9): AudioBuffer {
  return cached(ctx, `ruido:${color}:${seconds}`, () => {
    const random = seeded(color.length * 101)
    return fillStereo(ctx, seconds, (data) => {
      // Gera um pouco a mais e funde a sobra no começo, para o laço não dar estalo.
      const overlap = Math.floor(ctx.sampleRate * 0.4)
      const raw = colored(color, data.length + overlap, random)
      data.set(raw.subarray(0, data.length))
      for (let i = 0; i < overlap; i++) {
        const t = i / overlap
        data[i] = raw[data.length + i] * Math.sqrt(1 - t) + raw[i] * Math.sqrt(t)
      }
    })
  })
}

function colored(color: NoiseColor, length: number, random: Random): Float32Array {
  const data = new Float32Array(length)
  const b = new Float64Array(5)
  let brown = 0
  for (let i = 0; i < length; i++) {
    const w = random() * 2 - 1
    if (color === 'white') data[i] = w * 0.5
    else if (color === 'brown') {
      brown = (brown + 0.02 * w) / 1.02
      data[i] = brown * 3.2
    } else {
      b[0] = 0.99886 * b[0] + w * 0.0555179
      b[1] = 0.99332 * b[1] + w * 0.0750759
      b[2] = 0.969 * b[2] + w * 0.153852
      b[3] = 0.8665 * b[3] + w * 0.3104856
      b[4] = 0.55 * b[4] + w * 0.5329522
      data[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + w * 0.2) * 0.13
    }
  }
  return data
}

/** Estalos curtos espalhados no tempo: gotas, brasas, poeira no disco. */
export function grainBuffer(
  ctx: BaseAudioContext,
  key: string,
  seconds: number,
  count: number,
  grain: (random: Random) => { freq: number; decay: number; gain: number; tone: number },
): AudioBuffer {
  return cached(ctx, `graos:${key}`, () => {
    const random = seeded(key.length * 733 + count)
    const rate = ctx.sampleRate
    const buffer = ctx.createBuffer(2, Math.round(seconds * rate), rate)
    const left = buffer.getChannelData(0)
    const right = buffer.getChannelData(1)
    for (let n = 0; n < count; n++) {
      const { freq, decay, gain, tone } = grain(random)
      const start = Math.floor(random() * left.length)
      const pan = random()
      const length = Math.floor(decay * 6 * rate)
      const step = (2 * Math.PI * freq) / rate
      let low = 0
      for (let i = 0; i < length; i++) {
        const envelope = Math.exp(-i / (decay * rate)) * Math.min(1, i / 12)
        low += (random() * 2 - 1 - low) * Math.min(1, step)
        const value = (Math.sin(i * step) * tone + low * (1 - tone)) * envelope * gain
        const at = (start + i) % left.length
        left[at] += value * Math.sqrt(1 - pan)
        right[at] += value * Math.sqrt(pan)
      }
    }
    return buffer
  })
}

/** Resposta de um espaço: difusa, mais escura conforme decai. */
export function spaceBuffer(ctx: BaseAudioContext, seconds: number, darkness: number): AudioBuffer {
  return cached(ctx, `espaco:${seconds}:${darkness}`, () => {
    const random = seeded(Math.round(seconds * 1000))
    return fillStereo(ctx, seconds, (data) => {
      let low = 0
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length
        low += (random() * 2 - 1 - low) * (1 - darkness * (0.35 + 0.6 * t))
        data[i] = low * (1 - t) ** 3.2 * Math.min(1, i / 200)
      }
    })
  })
}

export function loop(ctx: BaseAudioContext, buffer: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.playbackRate.value = rate
  // Começar em pontos diferentes evita que camadas iguais soem em fase.
  source.start(0, between(Math.random, 0, buffer.duration))
  return source
}

export function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  return node
}

export function gain(ctx: BaseAudioContext, value: number): GainNode {
  const node = ctx.createGain()
  node.gain.value = value
  return node
}

export function pan(ctx: BaseAudioContext, value: number): StereoPannerNode {
  const node = ctx.createStereoPanner()
  node.pan.value = value
  return node
}

/** Liga os nós em série e devolve o primeiro. */
export function chain<T extends AudioNode>(first: T, ...rest: AudioNode[]): T {
  rest.reduce<AudioNode>((from, to) => from.connect(to), first)
  return first
}

export function reverb(ctx: BaseAudioContext, out: AudioNode, seconds: number, darkness: number, wet: number): GainNode {
  const input = gain(ctx, 1)
  const convolver = ctx.createConvolver()
  convolver.buffer = spaceBuffer(ctx, seconds, darkness)
  input.connect(out)
  chain(input, convolver, gain(ctx, wet), out)
  return input
}

/** Oscilação lenta aplicada a um parâmetro. */
export function lfo(ctx: BaseAudioContext, target: AudioParam, frequency: number, depth: number): OscillatorNode {
  const oscillator = ctx.createOscillator()
  oscillator.frequency.value = frequency
  const amount = gain(ctx, depth)
  oscillator.connect(amount)
  amount.connect(target)
  oscillator.start()
  return oscillator
}

function fillStereo(ctx: BaseAudioContext, seconds: number, fill: (data: Float32Array) => void): AudioBuffer {
  const buffer = ctx.createBuffer(2, Math.round(seconds * ctx.sampleRate), ctx.sampleRate)
  fill(buffer.getChannelData(0))
  fill(buffer.getChannelData(1))
  return buffer
}
