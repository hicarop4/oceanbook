import { PARTS, TRACKS } from '../../src/audio/tracks'
import { record, type Sound } from './player'
import { bossaGuitar, lofiAfternoon, lofiNight, pianoRoom, type Score } from './score'

/* Aberta por `scripts/make_music.py`: grava cada trecho e devolve o som para ele gerar o MP3. */

const RECIPES: Record<keyof typeof TRACKS, { score: Score; sound: Sound }> = {
  'lofi-tarde': { score: lofiAfternoon, sound: { warmth: 3400, wobble: 1, dust: 1, room: { seconds: 1.4, wet: 0.35 } } },
  'lofi-madrugada': { score: lofiNight, sound: { warmth: 2600, wobble: 1.3, dust: 0.8, room: { seconds: 2.4, wet: 0.55 } } },
  piano: { score: pianoRoom, sound: { warmth: 6500, wobble: 0.15, dust: 0, room: { seconds: 2.8, wet: 0.6 } } },
  bossa: { score: bossaGuitar, sound: { warmth: 7000, wobble: 0.1, dust: 0, room: { seconds: 1.1, wet: 0.3 } } },
}
/** Os primeiros compassos são uma introdução, que não pode voltar no meio da música. */
const INTRO = 8
const TAIL = 7

const status = document.querySelector('p')!
for (const [name, seconds] of Object.entries(TRACKS)) {
  const { score, sound } = RECIPES[name as keyof typeof TRACKS]
  const bars = Math.round(seconds / ((score.beats * 60) / score.bpm))
  for (let part = 0; part < PARTS; part++) {
    status.textContent = `Gravando ${name}, trecho ${part + 1}`
    const buffer = await record(score, sound, { from: INTRO + part * bars, bars, tail: TAIL })
    const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)]
    const mixed = new Float32Array(left.length * 2)
    for (let i = 0; i < left.length; i++) {
      mixed[i * 2] = left[i]
      mixed[i * 2 + 1] = right[i]
    }
    await fetch(`http://127.0.0.1:5182/${name}-${part + 1}`, { method: 'POST', body: mixed })
  }
}
status.textContent = 'Pronto'
document.title = 'Pronto'
