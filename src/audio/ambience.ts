import { between, pick } from '../random'
import { chain, filter, gain, grainBuffer, lfo, loop, noiseBuffer, pan, reverb } from './noise'
import type { Voice, VoiceMaker } from './voice'

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const random = Math.random

/** Desliga fontes contínuas de uma vez. */
const stopAll = (sources: AudioScheduledSourceNode[]) => sources.forEach((s) => s.stop())

/** Suaviza mudanças de ajuste para não haver degraus no som. */
const slide = (ctx: BaseAudioContext, param: AudioParam, value: number, seconds = 0.6) =>
  param.setTargetAtTime(value, ctx.currentTime, seconds)

/** Chuva: chiado distante, gotas no vidro e o peso da água forte. */
export const rain: VoiceMaker = (ctx, out, character) => {
  const hiss = loop(ctx, noiseBuffer(ctx, 'pink'))
  const hissLow = filter(ctx, 'lowpass', 6000)
  const hissGain = gain(ctx, 0)
  chain(hiss, filter(ctx, 'highpass', 380), hissLow, hissGain, out)

  const drops = loop(
    ctx,
    grainBuffer(ctx, 'gotas', 11, 2600, (r) => ({ freq: between(r, 1100, 5600), decay: between(r, 0.0012, 0.006), gain: r() ** 3 * 0.55 + 0.03, tone: 0.45 })),
  )
  const dropsGain = gain(ctx, 0)
  chain(drops, filter(ctx, 'highpass', 700), dropsGain, out)

  const sill = loop(ctx, grainBuffer(ctx, 'peitoril', 13, 34, (r) => ({ freq: between(r, 420, 1150), decay: between(r, 0.012, 0.03), gain: between(r, 0.12, 0.34), tone: 0.85 })))
  const sillGain = gain(ctx, 0)
  chain(sill, sillGain, reverb(ctx, out, 1.1, 0.6, 0.35))

  const roar = loop(ctx, noiseBuffer(ctx, 'brown'))
  const roarGain = gain(ctx, 0)
  chain(roar, filter(ctx, 'lowpass', 520), roarGain, out)
  const gusts = lfo(ctx, hissGain.gain, 0.09, 0.05)

  const tune = (c: number) => {
    slide(ctx, hissGain.gain, mix(0.14, 0.62, c))
    slide(ctx, hissLow.frequency, mix(8200, 5200, c))
    slide(ctx, dropsGain.gain, mix(0.55, 1, c))
    slide(ctx, sillGain.gain, mix(0.8, 0.35, c))
    slide(ctx, roarGain.gain, mix(0, 0.5, c * c))
  }
  tune(character)
  return { tune, stop: () => stopAll([hiss, drops, sill, roar, gusts]) }
}

/** Trovoada: cada trovão é um relâmpago visto antes de ouvido, mais longe ou mais perto. */
export const storm: VoiceMaker = (ctx, out, character, cues) => {
  const sky = reverb(ctx, out, 4.2, 0.78, 0.9)
  const bed = loop(ctx, noiseBuffer(ctx, 'brown'))
  chain(bed, filter(ctx, 'lowpass', 130), gain(ctx, 0.28), out)
  let frequency = character
  let next = ctx.currentTime + 1.2

  const thunder = (at: number) => {
    const closeness = random() ** 1.6
    const heard = at + mix(2.4, 0.35, closeness)
    cues.onStrike(mix(0.35, 1, closeness), at - ctx.currentTime)
    const length = between(random, 4.5, 8.5)

    const rumble = loop(ctx, noiseBuffer(ctx, 'brown'), between(random, 0.75, 1.1))
    const tone = filter(ctx, 'lowpass', 400, 0.4)
    tone.frequency.setValueAtTime(mix(260, 1100, closeness), heard)
    tone.frequency.exponentialRampToValueAtTime(75, heard + length)
    const level = gain(ctx, 0)
    level.gain.setValueAtTime(0, heard)
    // Vários ecos sobrepostos: o som do raio chega de trechos a distâncias diferentes.
    let t = heard
    let power = mix(0.7, 1.5, closeness)
    while (t < heard + length * 0.8) {
      level.gain.linearRampToValueAtTime(power * between(random, 0.65, 1), t + between(random, 0.04, 0.22))
      t += between(random, 0.25, 0.8)
      level.gain.linearRampToValueAtTime(power * between(random, 0.25, 0.5), t)
      t += 0.05
      power *= 0.76
    }
    level.gain.linearRampToValueAtTime(0, heard + length)
    chain(rumble, tone, level, pan(ctx, between(random, -0.55, 0.55)), sky)
    rumble.stop(heard + length + 0.1)

    if (closeness > 0.45) {
      const crack = loop(ctx, noiseBuffer(ctx, 'white'))
      const snap = gain(ctx, 0)
      snap.gain.setValueAtTime(0, heard)
      snap.gain.linearRampToValueAtTime(closeness * 0.55, heard + 0.012)
      snap.gain.exponentialRampToValueAtTime(0.001, heard + between(random, 0.35, 0.8))
      chain(crack, filter(ctx, 'bandpass', between(random, 900, 1900), 0.5), snap, sky)
      crack.stop(heard + 1)
    }
  }

  return {
    schedule(until) {
      while (next < until) {
        thunder(next)
        next += mix(42, 8, frequency) * between(random, 0.6, 1.5)
      }
    },
    tune(c) {
      frequency = c
      next = Math.min(next, ctx.currentTime + mix(42, 8, c))
    },
    stop: () => bed.stop(),
  }
}

/** Ondas: cada uma cresce, quebra e escorre de volta pela areia. */
export const waves: VoiceMaker = (ctx, out, character) => {
  const deep = loop(ctx, noiseBuffer(ctx, 'brown'))
  const deepGain = gain(ctx, 0.4)
  chain(deep, filter(ctx, 'lowpass', 240), deepGain, out)
  const far = loop(ctx, noiseBuffer(ctx, 'pink'), 0.8)
  chain(far, filter(ctx, 'bandpass', 620, 0.5), gain(ctx, 0.14), out)
  let force = character
  let next = ctx.currentTime + 0.1

  const wave = (at: number) => {
    const size = between(random, 0.55, 1) * mix(0.6, 1.15, force)
    const rise = between(random, 1.8, 3)
    const wash = between(random, 3.6, 5.6)
    const break_ = at + rise
    const end = break_ + wash
    const side = between(random, -0.6, 0.6)

    const water = loop(ctx, noiseBuffer(ctx, 'pink'), between(random, 0.85, 1.15))
    const tone = filter(ctx, 'lowpass', 260, 0.3)
    tone.frequency.setValueAtTime(260, at)
    tone.frequency.exponentialRampToValueAtTime(mix(1500, 3600, size), break_ + 0.25)
    tone.frequency.exponentialRampToValueAtTime(520, end)
    const level = gain(ctx, 0)
    level.gain.setValueAtTime(0, at)
    level.gain.linearRampToValueAtTime(size * 0.24, at + rise * 0.7)
    level.gain.linearRampToValueAtTime(size, break_ + 0.2)
    level.gain.exponentialRampToValueAtTime(size * 0.3, break_ + wash * 0.4)
    level.gain.linearRampToValueAtTime(0, end)
    const place = pan(ctx, side)
    place.pan.setValueAtTime(side, at)
    place.pan.linearRampToValueAtTime(-side * 0.5, end)
    chain(water, tone, level, place, out)
    water.stop(end + 0.1)

    // Espuma: chiado fino que fica na areia.
    const foam = loop(ctx, noiseBuffer(ctx, 'white'))
    const fizz = gain(ctx, 0)
    fizz.gain.setValueAtTime(0, break_)
    fizz.gain.linearRampToValueAtTime(size * 0.075, break_ + 0.7)
    fizz.gain.exponentialRampToValueAtTime(0.0008, end + 1)
    chain(foam, filter(ctx, 'highpass', 3400), fizz, pan(ctx, -side * 0.6), out)
    foam.stop(end + 1.1)
  }

  return {
    schedule(until) {
      while (next < until) {
        wave(next)
        next += mix(7.2, 3.4, force) * between(random, 0.75, 1.25)
      }
    },
    tune(c) {
      force = c
      slide(ctx, deepGain.gain, mix(0.25, 0.7, c))
    },
    stop: () => stopAll([deep, far]),
  }
}

/** Pássaros: três cantos diferentes, cada um com seu lugar na mata. */
export const birds: VoiceMaker = (ctx, out, character) => {
  const woods = reverb(ctx, out, 1.9, 0.45, 0.6)
  let amount = character
  const singers = [
    { place: -0.7, distance: 0.55, base: 3300, song: 'trinado' as const, next: 0.3 },
    { place: 0.55, distance: 1, base: 2250, song: 'melodia' as const, next: 1.4 },
    { place: 0.1, distance: 0.35, base: 4300, song: 'pio' as const, next: 0.9 },
    { place: 0.85, distance: 0.45, base: 2800, song: 'melodia' as const, next: 5 },
    { place: -0.3, distance: 0.7, base: 3800, song: 'pio' as const, next: 3.2 },
  ].map((s) => ({ ...s, next: ctx.currentTime + s.next }))

  const note = (at: number, from: number, to: number, length: number, level: number, place: number) => {
    const voice = ctx.createOscillator()
    voice.frequency.setValueAtTime(from, at)
    voice.frequency.exponentialRampToValueAtTime(to, at + length)
    const second = ctx.createOscillator()
    second.frequency.setValueAtTime(from * 2, at)
    second.frequency.exponentialRampToValueAtTime(to * 2, at + length)
    const envelope = gain(ctx, 0)
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(level, at + Math.min(0.02, length * 0.3))
    envelope.gain.setValueAtTime(level * 0.85, at + length * 0.6)
    envelope.gain.linearRampToValueAtTime(0, at + length)
    chain(voice, envelope, pan(ctx, place), woods)
    chain(second, gain(ctx, 0.12), envelope)
    for (const o of [voice, second]) {
      o.start(at)
      o.stop(at + length + 0.02)
    }
  }

  const sing = (bird: (typeof singers)[number], at: number): number => {
    const level = 0.17 * bird.distance
    const { base, place } = bird
    let t = at
    if (bird.song === 'trinado') {
      const count = Math.floor(between(random, 7, 16))
      for (let i = 0; i < count; i++) {
        note(t, base * 1.12, base * 0.94, 0.045, level * (0.5 + 0.5 * Math.sin((i / count) * Math.PI)), place)
        t += 0.072
      }
    } else if (bird.song === 'pio') {
      for (let i = 0, n = Math.floor(between(random, 1, 4)); i < n; i++) {
        const lift = between(random, 0.85, 1.1)
        note(t, base * lift * 0.82, base * lift * 1.18, 0.06, level, place)
        note(t + 0.065, base * lift * 1.18, base * lift * 0.8, 0.09, level, place)
        t += between(random, 0.24, 0.42)
      }
    } else {
      // Frase flauteada, no estilo do sabiá: notas longas da mesma escala.
      const scale = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3]
      let degree = pick(random, scale)
      for (let i = 0, n = Math.floor(between(random, 4, 8)); i < n; i++) {
        const following = pick(random, scale)
        const length = between(random, 0.12, 0.3)
        note(t, base * degree * 0.8, base * mix(degree, following, 0.35) * 0.8, length, level, place)
        t += length + between(random, 0.03, 0.12)
        degree = following
      }
    }
    return t
  }

  return {
    schedule(until) {
      for (const bird of singers) {
        while (bird.next < until) bird.next = sing(bird, bird.next) + mix(9, 1.6, amount) * between(random, 0.5, 1.7)
      }
    },
    tune(c) {
      amount = c
      for (const bird of singers) bird.next = Math.min(bird.next, ctx.currentTime + mix(9, 1.6, c) * between(random, 0.5, 1.2))
    },
    stop() {},
  }
}

/** Vento: sopros que vão e vêm, com um assobio fino nas frestas. */
export const wind: VoiceMaker = (ctx, out, character) => {
  const layers = [
    { rate: 0.7, freq: 280, q: 0.8, level: 0.95, slow: 0.061, place: -0.35 },
    { rate: 1, freq: 520, q: 1.1, level: 0.6, slow: 0.093, place: 0.4 },
  ].map(({ rate, freq, q, level, slow, place }) => {
    const source = loop(ctx, noiseBuffer(ctx, 'pink'), rate)
    const band = filter(ctx, 'bandpass', freq, q)
    const breath = gain(ctx, level * 0.62)
    const swell = lfo(ctx, breath.gain, slow, level * 0.36)
    const drift = lfo(ctx, band.frequency, slow * 1.7, freq * 0.36)
    const force = gain(ctx, 0)
    chain(source, band, breath, force, pan(ctx, place), out)
    return { sources: [source, swell, drift], force }
  })
  const air = loop(ctx, noiseBuffer(ctx, 'white'))
  const crack = filter(ctx, 'bandpass', 1450, 14)
  const whistle = gain(ctx, 0)
  const bend = lfo(ctx, crack.frequency, 0.13, 260)
  const breath = gain(ctx, 0.5)
  const swell = lfo(ctx, breath.gain, 0.077, 0.45)
  chain(air, crack, breath, whistle, out)

  const tune = (c: number) => {
    for (const { force } of layers) slide(ctx, force.gain, mix(0.9, 2.3, c))
    slide(ctx, whistle.gain, mix(0, 0.75, c * c))
  }
  tune(character)
  return { tune, stop: () => stopAll([...layers.flatMap((l) => l.sources), air, bend, swell]) }
}

/** Lareira: base grave que respira e brasas estalando. */
export const fire: VoiceMaker = (ctx, out, character) => {
  const body = loop(ctx, noiseBuffer(ctx, 'brown'))
  const bodyGain = gain(ctx, 0)
  const flutter = gain(ctx, 0.8)
  const breathing = [lfo(ctx, flutter.gain, 0.7, 0.14), lfo(ctx, flutter.gain, 2.9, 0.09)]
  chain(body, filter(ctx, 'lowpass', 260), flutter, bodyGain, out)
  const embers = loop(ctx, grainBuffer(ctx, 'brasas', 12, 900, (r) => ({ freq: between(r, 1800, 7000), decay: between(r, 0.0008, 0.003), gain: r() ** 4 * 0.5 + 0.02, tone: 0.1 })))
  const embersGain = gain(ctx, 0)
  chain(embers, embersGain, out)
  const pops = loop(ctx, grainBuffer(ctx, 'estalos', 17, 46, (r) => ({ freq: between(r, 500, 2400), decay: between(r, 0.004, 0.014), gain: between(r, 0.35, 1), tone: 0.2 })))
  const popsGain = gain(ctx, 0)
  chain(pops, popsGain, reverb(ctx, out, 0.7, 0.6, 0.3))
  const tune = (c: number) => {
    slide(ctx, bodyGain.gain, mix(0.35, 1.2, c))
    slide(ctx, embersGain.gain, mix(0.8, 1.7, c))
    slide(ctx, popsGain.gain, mix(0.35, 0.9, c))
  }
  tune(character)
  return { tune, stop: () => stopAll([body, embers, pops, ...breathing]) }
}

/** Grilos: poucos, afinados perto um do outro, cada um no seu compasso. */
export const crickets: VoiceMaker = (ctx, out, character) => {
  const night = reverb(ctx, out, 1.2, 0.4, 0.35)
  let crowd = character
  const singers = [
    { pitch: 4350, every: 0.92, place: -0.65, level: 0.1 },
    { pitch: 4620, every: 0.71, place: 0.5, level: 0.075 },
    { pitch: 4180, every: 1.24, place: 0.15, level: 0.055 },
    { pitch: 4890, every: 0.58, place: 0.85, level: 0.045 },
    { pitch: 4480, every: 0.83, place: -0.25, level: 0.05 },
  ].map((s, i) => {
    const voice = ctx.createOscillator()
    voice.frequency.value = s.pitch
    const pulse = gain(ctx, 0)
    const presence = gain(ctx, i === 0 ? 1 : 0)
    chain(voice, pulse, presence, pan(ctx, s.place), night)
    voice.start()
    return { ...s, voice, pulse, presence, next: ctx.currentTime + 0.1 + i * 0.27 }
  })
  const tune = (c: number) => {
    crowd = c
    singers.forEach((s, i) => slide(ctx, s.presence.gain, i / singers.length <= crowd ? 1 : 0, 0.8))
  }
  tune(character)
  return {
    schedule(until) {
      for (const s of singers) {
        while (s.next < until) {
          for (let k = 0; k < 3; k++) {
            const t = s.next + k * 0.034
            s.pulse.gain.setValueAtTime(0, t)
            s.pulse.gain.linearRampToValueAtTime(s.level * (0.7 + k * 0.15), t + 0.008)
            s.pulse.gain.linearRampToValueAtTime(0, t + 0.026)
          }
          s.next += s.every * between(random, 0.94, 1.08) + (random() < 0.06 ? s.every * 3 : 0)
        }
      }
    },
    tune,
    stop: () => stopAll(singers.map((s) => s.voice)),
  } satisfies Voice
}
