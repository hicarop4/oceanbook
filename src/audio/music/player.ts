import { between, seeded } from '../../random'
import { chain, filter, gain, grainBuffer, lfo, loop, noiseBuffer, reverb } from '../noise'
import type { VoiceMaker } from '../voice'
import { INSTRUMENTS } from './instruments'
import type { Score } from './score'

export interface Sound {
  /** Corte de agudos da fita, em Hz. */
  warmth: number
  /** Oscilação de rotação: 0 é firme, 1 é uma fita gasta e acima disso ela já cambaleia. */
  wobble: number
  /** Chiado e estalos de disco. */
  dust: number
  room: { seconds: number; wet: number }
}

/** Toca uma partitura generativa: a harmonia se repete, a execução nunca é igual. */
export function musicVoice(score: Score, sound: Sound): VoiceMaker {
  return (ctx, out) => {
    const take = Math.floor(Math.random() * 1e6)
    const random = seeded(take)
    const beat = 60 / score.bpm

    const tape = gain(ctx, 1)
    const wow = ctx.createDelay(0.1)
    wow.delayTime.value = 0.02
    const drifts = [lfo(ctx, wow.delayTime, 0.55, 0.0011 * sound.wobble), lfo(ctx, wow.delayTime, 5.7, 0.00009 * sound.wobble)]
    chain(tape, filter(ctx, 'highpass', 38), filter(ctx, 'lowpass', sound.warmth, 0.4), wow, out)
    const room = reverb(ctx, tape, sound.room.seconds, 0.5, sound.room.wet)
    const top = filter(ctx, 'lowpass', Math.max(8000, sound.warmth), 0.4)
    top.connect(out)
    const desk = { dry: tape, room, top }

    const surface = [
      { source: loop(ctx, grainBuffer(ctx, 'disco', 14, 420, (r) => ({ freq: between(r, 1500, 6500), decay: between(r, 0.0003, 0.0012), gain: r() ** 5 * 0.6 + 0.02, tone: 0 }))), level: 0.55 },
      { source: loop(ctx, noiseBuffer(ctx, 'pink')), level: 0.02 },
    ]
    for (const { source, level } of surface) chain(source, gain(ctx, level * sound.dust), out)

    let bar = 0
    let next = ctx.currentTime + 0.15
    return {
      schedule(until) {
        while (next < until) {
          const motif = seeded(take + Math.floor(bar / 4) * 13 + (bar % 2))
          for (const event of score.bar(bar, random, motif)) {
            const off = Math.abs((event.beat % 1) - 0.5) < 0.12 ? score.swing : 0
            const at = Math.max(ctx.currentTime, next + Math.max(0, event.beat + off) * beat)
            INSTRUMENTS[event.instrument](ctx, desk, at, event.note, event.length * beat, event.velocity)
          }
          next += score.beats * beat
          bar++
        }
      },
      stop() {
        for (const node of [...drifts, ...surface.map((s) => s.source)]) node.stop()
      },
    }
  }
}
