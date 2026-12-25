import { seeded } from '../../src/random'
import { chain, filter, gain } from '../../src/audio/nodes'
import type { Instrument } from './score'
import { cached, noiseBuffer } from './synth'

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Entradas da mesa em que os instrumentos tocam. */
export interface Desk {
  dry: AudioNode
  room: AudioNode
  /** Passa ao largo do corte de agudos da fita, para pratos e chocalhos continuarem claros. */
  top: AudioNode
}

type Play = (ctx: BaseAudioContext, desk: Desk, at: number, note: number, seconds: number, velocity: number) => void

function envelope(ctx: BaseAudioContext, at: number, attack: number, peak: number, release: number): GainNode {
  const node = gain(ctx, 0)
  node.gain.setValueAtTime(0, at)
  node.gain.linearRampToValueAtTime(peak, at + attack)
  node.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.001), at + attack + release)
  return node
}

function tone(ctx: BaseAudioContext, type: OscillatorType, frequency: number, at: number, until: number): OscillatorNode {
  const node = ctx.createOscillator()
  node.type = type
  node.frequency.value = frequency
  node.start(at)
  node.stop(until)
  return node
}

function burst(ctx: BaseAudioContext, at: number, seconds: number): AudioBufferSourceNode {
  const node = ctx.createBufferSource()
  node.buffer = noiseBuffer(ctx, 'white')
  node.start(at, Math.random() * 6, seconds)
  return node
}

/** Piano elétrico: um diapasão com brilho de sino no ataque. */
const rhodes: Play = (ctx, desk, at, note, seconds, velocity) => {
  const f = hertz(note)
  const end = at + seconds + 1.4
  const body = tone(ctx, 'sine', f, at, end)
  const push = tone(ctx, 'sine', f, at, end)
  const depth = gain(ctx, 0)
  depth.gain.setValueAtTime(f * (0.5 + velocity * 1.3), at)
  depth.gain.exponentialRampToValueAtTime(f * 0.08, at + 0.9)
  push.connect(depth)
  depth.connect(body.frequency)
  const bell = tone(ctx, 'sine', f * 7.02, at, at + 0.35)
  const out = envelope(ctx, at, 0.006, velocity * 0.2, seconds + 1.2)
  chain(body, out)
  chain(bell, envelope(ctx, at, 0.002, velocity * 0.14, 0.22), out)
  out.connect(desk.dry)
  chain(out, gain(ctx, 0.3), desk.room)
}

/** Piano de armário com feltro: harmônicos que somem do agudo para o grave. */
const piano: Play = (ctx, desk, at, note, seconds, velocity) => {
  const f = hertz(note)
  const ring = Math.min(6, 1.2 + seconds + (80 - note) * 0.045)
  const bus = gain(ctx, velocity * 0.34)
  const felt = filter(ctx, 'lowpass', 900 + velocity * 2600 + f, 0.3)
  chain(bus, felt, desk.dry)
  chain(felt, gain(ctx, 0.55), desk.room)
  for (const [k, level] of [[1, 0.62], [2, 0.3], [3, 0.13], [4, 0.07], [5, 0.035]] as const) {
    const stretched = f * k * (1 + 0.0004 * k * k)
    if (stretched > 9000) break
    for (const detune of k === 1 ? [-1.6, 1.6] : [0]) {
      const partial = tone(ctx, 'sine', stretched, at, at + ring + 0.1)
      partial.detune.value = detune
      chain(partial, envelope(ctx, at, 0.004, k === 1 ? level / 2 : level, ring / k ** 0.75), bus)
    }
  }
  chain(burst(ctx, at, 0.05), filter(ctx, 'bandpass', 420 + f * 0.6, 0.9), envelope(ctx, at, 0.001, 0.16, 0.04), bus)
}

/** Corda dedilhada (Karplus-Strong), guardada por nota. */
const guitar: Play = (ctx, desk, at, note, seconds, velocity) => {
  const f = hertz(note)
  const period = Math.floor(ctx.sampleRate / f - 0.5)
  const node = ctx.createBufferSource()
  node.buffer = cached(ctx, `corda:${note}`, () => {
    const length = Math.floor(ctx.sampleRate * 2.6)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    const random = seeded(note * 17)
    let soft = 0
    for (let i = 0; i < period; i++) data[i] = soft += (random() * 2 - 1 - soft) * 0.42
    const mean = data.subarray(0, period).reduce((a, b) => a + b, 0) / period
    for (let i = 0; i < period; i++) data[i] -= mean
    const decay = 0.9965 - Math.max(0, note - 60) * 0.00012
    for (let i = period + 1; i < length; i++) data[i] = decay * 0.5 * (data[i - period] + data[i - period - 1])
    return buffer
  })
  node.playbackRate.value = (f * (period + 0.5)) / ctx.sampleRate
  const out = gain(ctx, velocity * 0.46)
  out.gain.setValueAtTime(velocity * 0.46, at + seconds)
  out.gain.setTargetAtTime(0, at + seconds, 0.14)
  const wood = filter(ctx, 'peaking', 210, 1.1)
  wood.gain.value = 5
  chain(node, wood, filter(ctx, 'lowpass', 3600 + velocity * 2400), out, desk.dry)
  chain(out, gain(ctx, 0.32), desk.room)
  node.start(at)
  node.stop(at + seconds + 0.9)
}

const bass: Play = (ctx, desk, at, note, seconds, velocity) => {
  const f = hertz(note)
  const end = at + seconds + 0.25
  const out = gain(ctx, 0)
  out.gain.setValueAtTime(0, at)
  out.gain.linearRampToValueAtTime(velocity * 0.15, at + 0.012)
  out.gain.setTargetAtTime(velocity * 0.095, at + 0.05, 0.18)
  out.gain.setTargetAtTime(0, at + seconds, 0.06)
  chain(tone(ctx, 'triangle', f, at, end), filter(ctx, 'lowpass', 420), out, desk.dry)
  chain(tone(ctx, 'sine', f, at, end), out)
}

const pad: Play = (ctx, desk, at, note, seconds, velocity) => {
  const f = hertz(note)
  const end = at + seconds + 1.6
  const out = gain(ctx, 0)
  out.gain.setValueAtTime(0, at)
  out.gain.linearRampToValueAtTime(velocity * 0.05, at + 1.1)
  out.gain.setTargetAtTime(0, at + seconds, 0.5)
  const soft = filter(ctx, 'lowpass', 720, 0.5)
  for (const detune of [-7, 6]) {
    const voice = tone(ctx, 'sawtooth', f, at, end)
    voice.detune.value = detune
    voice.connect(soft)
  }
  chain(soft, out, desk.dry)
  chain(out, gain(ctx, 0.8), desk.room)
}

const kick: Play = (ctx, desk, at, _note, _seconds, velocity) => {
  const body = tone(ctx, 'sine', 120, at, at + 0.4)
  body.frequency.setValueAtTime(125, at)
  body.frequency.exponentialRampToValueAtTime(46, at + 0.09)
  chain(body, envelope(ctx, at, 0.003, velocity * 0.62, 0.3), desk.dry)
}

const snare: Play = (ctx, desk, at, _note, _seconds, velocity) => {
  const out = envelope(ctx, at, 0.002, velocity * 0.95, 0.17)
  chain(burst(ctx, at, 0.25), filter(ctx, 'bandpass', 1750, 0.6), out, desk.top)
  chain(tone(ctx, 'triangle', 188, at, at + 0.12), envelope(ctx, at, 0.001, velocity * 0.26, 0.09), desk.dry)
  chain(out, gain(ctx, 0.35), desk.room)
}

const rim: Play = (ctx, desk, at, _note, _seconds, velocity) => {
  const out = envelope(ctx, at, 0.001, velocity * 0.6, 0.05)
  chain(tone(ctx, 'triangle', 820, at, at + 0.08), out, desk.dry)
  chain(burst(ctx, at, 0.03), filter(ctx, 'bandpass', 2600, 1.4), out)
  chain(out, gain(ctx, 0.5), desk.room)
}

const hat: Play = (ctx, desk, at, _note, _seconds, velocity) => {
  chain(burst(ctx, at, 0.08), filter(ctx, 'highpass', 5200), envelope(ctx, at, 0.001, velocity * 0.75, 0.05), desk.top)
}

const shaker: Play = (ctx, desk, at, _note, _seconds, velocity) => {
  chain(burst(ctx, at, 0.12), filter(ctx, 'bandpass', 6400, 0.8), envelope(ctx, at, 0.028, velocity * 0.75, 0.055), desk.top)
}

export const INSTRUMENTS: Record<Instrument, Play> = { rhodes, piano, guitar, bass, pad, kick, snare, rim, hat, shaker }
