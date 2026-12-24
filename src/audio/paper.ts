import { between } from '../random'
import { chain, filter, gain, noiseBuffer, pan } from './noise'

const random = Math.random

/** Folha virando: atrito, um estalo do papel no alto da curva e o pouso. */
export function pageTurn(ctx: BaseAudioContext, out: AudioNode, effort: number): void {
  const at = ctx.currentTime + 0.01
  const length = between(random, 0.55, 0.75)
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer(ctx, 'pink')
  source.playbackRate.value = between(random, 0.9, 1.25)
  const band = filter(ctx, 'bandpass', 1400, 0.7)
  band.frequency.setValueAtTime(between(random, 1100, 1600), at)
  band.frequency.exponentialRampToValueAtTime(between(random, 3400, 4800), at + length * 0.45)
  band.frequency.exponentialRampToValueAtTime(1300, at + length)
  // Contorno irregular: o papel raspa e solta várias vezes.
  const steps = 48
  const curve = new Float32Array(steps)
  let rough = 0.6
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1)
    rough += (between(random, 0.25, 1) - rough) * 0.55
    curve[i] = Math.sin(Math.PI * t ** 0.8) ** 1.4 * rough * effort * 1.5
  }
  curve[steps - 1] = 0
  const level = gain(ctx, 0)
  level.gain.setValueCurveAtTime(curve, at, length)
  const travel = pan(ctx, 0.45)
  travel.pan.setValueAtTime(0.45, at)
  travel.pan.linearRampToValueAtTime(-0.45, at + length)
  chain(source, filter(ctx, 'highpass', 500), band, level, travel, out)
  source.start(at, between(random, 0, 6), length * 1.5)

  thud(ctx, out, at + length * 0.86, 0.22 * effort, 240)
}

export function coverMove(ctx: BaseAudioContext, out: AudioNode, opening: boolean): void {
  const at = ctx.currentTime + 0.02
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer(ctx, 'brown')
  const level = gain(ctx, 0)
  level.gain.setValueAtTime(0, at)
  level.gain.linearRampToValueAtTime(0.35, at + 0.5)
  level.gain.linearRampToValueAtTime(0, at + 1.3)
  chain(source, filter(ctx, 'bandpass', 700, 0.6), level, out)
  source.start(at, between(random, 0, 6), 1.5)
  thud(ctx, out, at + 1.2, opening ? 0.5 : 0.9, 130)
}

function thud(ctx: BaseAudioContext, out: AudioNode, at: number, level: number, cutoff: number): void {
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer(ctx, 'brown')
  const envelope = gain(ctx, 0)
  envelope.gain.setValueAtTime(0, at)
  envelope.gain.linearRampToValueAtTime(level, at + 0.008)
  envelope.gain.exponentialRampToValueAtTime(0.0005, at + 0.16)
  chain(source, filter(ctx, 'lowpass', cutoff), envelope, out)
  source.start(at, between(random, 0, 6), 0.25)
}
