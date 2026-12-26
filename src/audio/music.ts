import { decode } from './recordings'
import { PARTS, TRACKS } from './tracks'
import type { VoiceMaker } from './voice'

/** Quanto antes do fim de um trecho o seguinte é baixado, em segundos. */
const EARLY = 30

/**
 * Música gravada por `scripts/make_music.py`. Cada trecho entra no compasso certo, por cima do fim do
 * anterior, então não há emenda. Tocar arquivos prontos custa quase nada ao celular.
 */
export function music(name: keyof typeof TRACKS): VoiceMaker {
  return (ctx, out, _character, cues) => {
    const playing = new Set<AudioBufferSourceNode>()
    let part = Math.floor(Math.random() * PARTS)
    let next = ctx.currentTime
    let current: AudioBuffer | null = null
    let loading = false
    let load: Promise<void> = Promise.resolve()
    let stopped = false

    const enter = (buffer: AudioBuffer) => {
      if (stopped) return
      current = buffer
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(out)
      const at = Math.max(next, ctx.currentTime + 0.05)
      source.start(at)
      playing.add(source)
      source.onended = () => playing.delete(source)
      next = at + TRACKS[name]
      part = (part + 1) % PARTS
      loading = false
    }
    return {
      settled: () => load,
      schedule(until) {
        if (loading || next > until + EARLY) return
        loading = true
        load = decode(`${name}-${part + 1}`).then(enter, () => {
          // Sem internet no meio da música, o trecho que já está aqui se repete.
          if (current) enter(current)
          else cues.onMissing()
        })
      },
      stop() {
        stopped = true
        for (const source of playing) source.stop()
      },
    }
  }
}
