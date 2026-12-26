import { between, pick } from '../random'
import { chain, gain, loop, pan } from './nodes'
import { decode, seamless } from './recordings'
import type { VoiceMaker } from './voice'

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const random = Math.random

/** Duas gravações do mesmo ambiente: o ajuste passa da calma para a intensa. */
function scene(calm: string, intense: string, blend = 2): VoiceMaker {
  return (ctx, out, character, cues) => {
    const layers = [
      { name: calm, level: gain(ctx, 0), amount: (c: number) => Math.cos((c * Math.PI) / 2) },
      { name: intense, level: gain(ctx, 0), amount: (c: number) => Math.sin((c * Math.PI) / 2) },
    ]
    const sources: AudioBufferSourceNode[] = []
    let current = character
    let stopped = false

    const tune = (c: number) => {
      current = c
      const strength = mix(0.85, 1.25, c)
      for (const { level, amount } of layers) level.gain.setTargetAtTime(amount(c) * strength, ctx.currentTime, 0.3)
    }

    const loads = layers.map(({ name, level }) => {
      level.connect(out)
      return decode(name).then((buffer) => {
        if (stopped) return
        const source = loop(ctx, seamless(buffer, blend))
        sources.push(source)
        source.connect(level)
        tune(current)
      }, cues.onMissing)
    })
    return {
      tune,
      settled: () => Promise.all(loads),
      stop() {
        stopped = true
        for (const source of sources) source.stop()
      },
    }
  }
}

export const rain = scene('chuva-leve', 'chuva-forte', 1.5)
export const waves = scene('mar-calmo', 'mar-bravo', 3)
export const birds = scene('passaros-poucos', 'passaros-muitos', 1.5)
export const wind = scene('brisa', 'ventania', 3)
export const fire = scene('brasa', 'fogo-alto', 1)
export const crickets = scene('grilo', 'grilos-muitos', 0.5)

const NEAR = ['trovao-perto-1', 'trovao-perto-2', 'trovao-perto-3', 'trovao-perto-4']
const FAR = ['trovao-longe-1', 'trovao-longe-2', 'trovao-longe-3']

/** Trovoada: cada trovão é um relâmpago visto antes de ouvido, mais longe ou mais perto. */
export const storm: VoiceMaker = (ctx, out, character, cues) => {
  const claps = new Map<string, AudioBuffer>()
  const playing = new Set<AudioBufferSourceNode>()
  let frequency = character
  let next = ctx.currentTime + 1
  let last = ''
  let stopped = false
  const loads = [...NEAR, ...FAR].map((name) => decode(name).then((buffer) => void claps.set(name, buffer), cues.onMissing))

  const pause = () => mix(34, 7, frequency) * between(random, 0.6, 1.5)

  const thunder = (at: number) => {
    const closeness = random()
    const near = closeness > 0.42
    // O mesmo trovão nunca toca duas vezes seguidas.
    const options = (near ? NEAR : FAR).filter((name) => claps.has(name) && name !== last)
    if (!options.length) return
    last = pick(random, options)
    const source = ctx.createBufferSource()
    source.buffer = claps.get(last)!
    source.playbackRate.value = between(random, 0.92, 1.08)
    const level = near ? mix(0.7, 1.1, closeness) : between(random, 0.45, 0.8)
    chain(source, gain(ctx, level), pan(ctx, between(random, -0.5, 0.5)), out)
    source.start(at + mix(2.2, 0.15, closeness))
    playing.add(source)
    source.onended = () => playing.delete(source)
    cues.onStrike(mix(0.35, 1, closeness), at - ctx.currentTime)
  }

  return {
    settled: () => Promise.all(loads),
    schedule(until) {
      if (stopped || !claps.size) return
      next = Math.max(next, ctx.currentTime)
      while (next < until) {
        thunder(next)
        next += pause()
      }
    },
    tune(c) {
      frequency = c
      next = Math.min(next, ctx.currentTime + pause())
    },
    stop() {
      stopped = true
      for (const source of playing) source.stop()
    },
  }
}
