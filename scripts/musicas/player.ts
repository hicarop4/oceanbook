import { between, seeded } from '../../src/random'
import { chain, filter, gain, loop } from '../../src/audio/nodes'
import { INSTRUMENTS } from './instruments'
import type { Score } from './score'
import { grainBuffer, lfo, noiseBuffer, reverb } from './synth'

export interface Sound {
  /** Corte de agudos da fita, em Hz. */
  warmth: number
  /** Oscilação de rotação: 0 é firme, 1 é uma fita gasta e acima disso ela já cambaleia. */
  wobble: number
  /** Chiado e estalos de disco. */
  dust: number
  room: { seconds: number; wet: number }
}

const RATE = 48000
/** Quanto a partitura é escrita à frente: anotar tudo de uma vez deixa a gravação muito mais lenta. */
const AHEAD = 2

/** Grava `bars` compassos a partir de `from`, mais `tail` segundos para as últimas notas morrerem. */
export async function record(score: Score, sound: Sound, { from, bars, tail }: { from: number; bars: number; tail: number }): Promise<AudioBuffer> {
  const measure = (score.beats * 60) / score.bpm
  const body = bars * measure
  const ctx = new OfflineAudioContext(2, Math.round((body + tail) * RATE), RATE)
  const beat = 60 / score.bpm
  const random = seeded(from + score.bpm)

  const tape = gain(ctx, 1)
  const wow = ctx.createDelay(0.1)
  wow.delayTime.value = 0.02
  lfo(ctx, wow.delayTime, 0.55, 0.0011 * sound.wobble)
  lfo(ctx, wow.delayTime, 5.7, 0.00009 * sound.wobble)
  chain(tape, filter(ctx, 'highpass', 38), filter(ctx, 'lowpass', sound.warmth, 0.4), wow, ctx.destination)
  const room = reverb(ctx, tape, sound.room.seconds, 0.5, sound.room.wet)
  const top = filter(ctx, 'lowpass', Math.max(8000, sound.warmth), 0.4)
  top.connect(ctx.destination)
  const desk = { dry: tape, room, top }

  if (sound.dust) {
    // O chiado entra e sai aos poucos: o trecho seguinte começa por cima do fim deste, sem emenda.
    const surface = gain(ctx, 0)
    const rise = Float32Array.from({ length: 65 }, (_, i) => sound.dust * Math.sin((i / 64) * (Math.PI / 2)))
    surface.gain.setValueCurveAtTime(rise, 0, 1)
    surface.gain.setValueCurveAtTime(rise.toReversed(), body, 1)
    surface.connect(ctx.destination)
    const grains = grainBuffer(ctx, 'disco', 14, 420, (r) => ({ freq: between(r, 1500, 6500), decay: between(r, 0.0003, 0.0012), gain: r() ** 5 * 0.6 + 0.02, tone: 0 }))
    chain(loop(ctx, grains), gain(ctx, 0.55), surface)
    chain(loop(ctx, noiseBuffer(ctx, 'pink')), gain(ctx, 0.02), surface)
  }

  let done = 0
  const write = (until: number) => {
    for (; done < bars && done * measure < until; done++) {
      const bar = from + done
      const motif = seeded(score.bpm + Math.floor(bar / 4) * 13 + (bar % 2))
      for (const event of score.bar(bar, random, motif)) {
        const off = Math.abs((event.beat % 1) - 0.5) < 0.12 ? score.swing : 0
        const at = Math.max(ctx.currentTime, done * measure + Math.max(0, event.beat + off) * beat)
        INSTRUMENTS[event.instrument](ctx, desk, at, event.note, event.length * beat, event.velocity)
      }
    }
  }
  write(AHEAD)
  for (let t = 1; t < body; t++) void ctx.suspend(t).then(() => (write(t + AHEAD), ctx.resume()))
  return ctx.startRendering()
}
