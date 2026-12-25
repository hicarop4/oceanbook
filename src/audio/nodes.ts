import { between } from '../random'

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
