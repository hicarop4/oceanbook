import { between, pick } from '../random'
import { chain, filter, gain, pan } from './noise'
import { decode } from './recordings'

const random = Math.random
const SHEETS = ['folha-1', 'folha-2', 'folha-3', 'folha-4', 'folha-5']
const COVERS = ['capa-1', 'capa-2']

/** Os sons do livro na mão do leitor: folhas e capa. */
export class PaperSounds {
  private readonly buffers = new Map<string, AudioBuffer>()
  private last = ''

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
  ) {
    for (const name of [...SHEETS, ...COVERS]) {
      // Sem uma delas o livro só fica mais quieto, e não vale interromper a leitura por isso.
      decode(name).then((buffer) => this.buffers.set(name, buffer), (error) => console.warn('Som de folha não baixado', error))
    }
  }

  /** `effort` 0..1: uma folha solta soa mais que uma no meio de várias. */
  turn(effort: number): void {
    this.last = pick(random, SHEETS.filter((name) => name !== this.last))
    this.play(this.last, { level: effort * between(random, 0.75, 1), rate: between(random, 0.88, 1.1), place: between(random, -0.2, 0.35) })
  }

  cover(opening: boolean): void {
    this.play('folha-4', { level: 0.5, rate: 0.72, bright: 2600 })
    this.play(opening ? 'capa-2' : 'capa-1', { level: opening ? 0.45 : 0.9, rate: 0.8, delay: 1.15, bright: 3000 })
  }

  private play(name: string, { level = 1, rate = 1, delay = 0, place = 0, bright = 14000 }): void {
    const buffer = this.buffers.get(name)
    if (!buffer) return
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    chain(source, filter(this.ctx, 'lowpass', bright), gain(this.ctx, level), pan(this.ctx, place), this.out)
    source.start(this.ctx.currentTime + delay)
  }
}
