import { pick, type Random } from '../../src/random'

export type Instrument = 'rhodes' | 'piano' | 'guitar' | 'bass' | 'pad' | 'kick' | 'snare' | 'rim' | 'hat' | 'shaker'

export interface NoteEvent {
  /** Tempo dentro do compasso, em batidas. */
  beat: number
  instrument: Instrument
  /** Nota MIDI; ignorada na percussão. */
  note: number
  /** Duração em batidas. */
  length: number
  velocity: number
}

interface Chord {
  bass: number
  notes: number[]
}

export interface Score {
  bpm: number
  beats: number
  /** Atraso dos contratempos, em batidas: o balanço do lo-fi. */
  swing: number
  /** Escreve um compasso. `motif` fica igual por alguns compassos, para a melodia ter memória. */
  bar(index: number, random: Random, motif: Random): NoteEvent[]
}

const chord = (bass: number, ...notes: number[]): Chord => ({ bass, notes })

const hit = (instrument: Instrument, beat: number, velocity: number): NoteEvent => ({ beat, instrument, note: 0, length: 0.25, velocity })

const human = (random: Random, amount: number) => (random() - 0.5) * amount

/** Acorde levemente arpejado, como uma mão de verdade. */
function strum(instrument: Instrument, at: number, { notes }: Chord, length: number, velocity: number, random: Random, spread = 0.03): NoteEvent[] {
  return notes.map((note, i) => ({ beat: at + i * spread + random() * 0.012, instrument, note, length, velocity: velocity * (0.85 + random() * 0.25) }))
}

const RHYTHMS = [[0.5, 1, 2.5], [0, 1.5, 2, 3.5], [1, 1.5, 3], [0.5, 2, 2.5, 3], [2.5, 3, 3.5]]

/** Frase curta: caminha pela escala e descansa em uma nota do acorde. */
function phrase(instrument: Instrument, scale: number[], { notes }: Chord, motif: Random, random: Random, velocity: number): NoteEvent[] {
  const rhythm = pick(motif, RHYTHMS)
  let at = Math.floor(motif() * scale.length)
  return rhythm.map((beat, i) => {
    at = Math.min(scale.length - 1, Math.max(0, at + Math.round((motif() - 0.5) * 4)))
    const last = i === rhythm.length - 1
    const rest = scale.reduce((best, n) => (notes.some((c) => (c - n) % 12 === 0) && Math.abs(n - scale[at]) < Math.abs(best - scale[at]) ? n : best), scale[at] + 40)
    const note = last && rest < 120 ? rest : scale[at]
    return { beat: beat + human(random, 0.04), instrument, note, length: last ? 1.6 : 0.7, velocity: velocity * (0.8 + random() * 0.3) }
  })
}

const AFTERNOON = [
  chord(41, 57, 60, 64, 67), chord(40, 55, 59, 62, 66), chord(38, 53, 57, 60, 64), chord(36, 52, 55, 59, 62),
  chord(41, 57, 60, 64, 67), chord(43, 53, 59, 64, 69), chord(40, 55, 59, 62, 64), chord(45, 55, 58, 61, 64),
]

/** Batida arrastada, Rhodes e um violão distraído. */
export const lofiAfternoon: Score = {
  bpm: 76,
  beats: 4,
  swing: 0.09,
  bar(index, random, motif) {
    const now = AFTERNOON[index % AFTERNOON.length]
    const events = [
      ...strum('rhodes', 0, now, 2.4, 0.5, random),
      ...strum('rhodes', 2.5, { ...now, notes: now.notes.slice(1) }, 1.2, 0.34, random),
      { beat: 0, instrument: 'bass', note: now.bass, length: 1.3, velocity: 0.8 } as const,
      { beat: 1.5, instrument: 'bass', note: now.bass, length: 0.5, velocity: 0.5 } as const,
      { beat: 2.5, instrument: 'bass', note: now.bass + (random() < 0.5 ? 7 : 12), length: 1, velocity: 0.62 } as const,
    ]
    const section = Math.floor(index / 8)
    // Os dois primeiros compassos e um respiro a cada quatro seções ficam sem bateria.
    if (index >= 2 && !(section % 4 === 3 && index % 8 < 4)) {
      events.push(hit('kick', 0, 0.9), hit('kick', 2.5 + human(random, 0.02), 0.62), hit('snare', 1.02, 0.62), hit('snare', 3.02, 0.68))
      if (random() < 0.4) events.push(hit('kick', 1.75, 0.38))
      for (let b = 0; b < 4; b += 0.5) events.push(hit('hat', b + human(random, 0.02), (b % 1 ? 0.24 : 0.38) + random() * 0.1))
      if (index % 8 === 7) events.push(hit('snare', 3.5, 0.3), hit('snare', 3.75, 0.42))
    }
    if (index % 4 !== 3 && index > 3) events.push(...phrase('guitar', [60, 62, 64, 67, 69, 72, 74, 76], now, motif, random, 0.72))
    return events
  },
}

const NIGHT = [
  chord(33, 55, 59, 60, 64), chord(41, 53, 57, 60, 64), chord(38, 53, 57, 60, 64), chord(40, 53, 56, 60, 62),
  chord(33, 55, 59, 60, 64), chord(36, 52, 55, 59, 62), chord(41, 53, 57, 60, 67), chord(40, 52, 56, 59, 62),
]

/** Mais lenta e escura: piano esparso sobre uma almofada de sintetizador. */
export const lofiNight: Score = {
  bpm: 64,
  beats: 4,
  swing: 0.07,
  bar(index, random, motif) {
    const now = NIGHT[index % NIGHT.length]
    const events: NoteEvent[] = [
      ...now.notes.map((note) => ({ beat: 0, instrument: 'pad' as const, note, length: 4.2, velocity: 0.5 })),
      ...strum('piano', 0.02, now, 3, 0.36, random, 0.05),
      { beat: 0, instrument: 'bass', note: now.bass + 12 * Number(now.bass < 36), length: 2.6, velocity: 0.7 },
      { beat: 3, instrument: 'bass', note: now.bass + 12 * Number(now.bass < 36), length: 0.8, velocity: 0.4 },
    ]
    if (index >= 4) {
      events.push(hit('kick', 0, 0.72), hit('rim', 2.02, 0.5), hit('kick', 2.75, 0.4))
      for (let b = 0.5; b < 4; b += 1) events.push(hit('hat', b + human(random, 0.03), 0.18 + random() * 0.08))
    }
    if (index % 2 === 1 || random() < 0.35) events.push(...phrase('piano', [64, 67, 69, 71, 72, 74, 76, 79], now, motif, random, 0.42))
    return events
  },
}

const PIANO = [
  chord(38, 57, 61, 64, 66), chord(35, 57, 62, 64, 66), chord(43, 55, 59, 62, 66), chord(45, 57, 59, 62, 64),
  chord(38, 57, 61, 64, 69), chord(42, 57, 61, 64, 66), chord(43, 59, 62, 66, 69), chord(45, 55, 59, 61, 64),
]

/** Piano sozinho na sala, sem pressa. */
export const pianoRoom: Score = {
  bpm: 58,
  beats: 4,
  swing: 0,
  bar(index, random, motif) {
    const now = PIANO[index % PIANO.length]
    const up = [...now.notes, now.notes[1] + 12, now.notes[2], now.notes[3], now.notes[1]]
    const events: NoteEvent[] = [{ beat: 0, instrument: 'piano', note: now.bass, length: 4, velocity: 0.5 }]
    up.slice(0, 7).forEach((note, i) => {
      if (i === 0 || random() < 0.86) events.push({ beat: 0.5 + i * 0.5 + human(random, 0.05), instrument: 'piano', note, length: 2.4, velocity: 0.24 + random() * 0.12 })
    })
    if (index % 4 !== 3) events.push(...phrase('piano', [69, 71, 73, 74, 76, 78, 81], now, motif, random, 0.5).map((n) => ({ ...n, length: n.length * 1.8 })))
    return events
  },
}

const BOSSA = [chord(38, 60, 64, 65, 69), chord(43, 59, 64, 65, 69), chord(36, 59, 62, 64, 67), chord(45, 55, 59, 61, 65)]

/** Violão de bossa: polegar no tempo, acordes na clave. Compasso de oito batidas. */
export const bossaGuitar: Score = {
  bpm: 126,
  beats: 8,
  swing: 0,
  bar(index, random, motif) {
    const now = BOSSA[index % BOSSA.length]
    const fifth = now.bass + (now.bass > 40 ? -5 : 7)
    const events: NoteEvent[] = [0, 2, 4, 6].map((beat) => ({
      beat: beat + human(random, 0.03), instrument: 'guitar', note: beat % 4 ? fifth : now.bass, length: 1.8, velocity: beat % 4 ? 0.44 : 0.6,
    }))
    for (const beat of [0, 1.5, 3, 5, 6.5]) events.push(...strum('guitar', beat, now, 1.1, 0.4, random, 0.014))
    for (let b = 0; b < 8; b += 0.5) events.push(hit('shaker', b + human(random, 0.03), b % 2 === 1 ? 0.34 : 0.16))
    if (index >= 4) for (const beat of [0, 1.5, 3, 5, 6.5]) events.push(hit('rim', beat, 0.2))
    if (index >= 2 && index % 4 !== 1) {
      events.push(...phrase('rhodes', [69, 71, 72, 74, 76, 77, 79, 81], now, motif, random, 0.7).map((n) => ({ ...n, beat: n.beat * 1.8, length: n.length * 1.6 })))
    }
    return events
  },
}
