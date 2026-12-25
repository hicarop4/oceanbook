import { PAGE_TURN, SOUNDS } from './audio/catalog'
import { AudioEngine } from './audio/engine'
import { Mixer } from './audio/mixer'
import { load } from './storage'
import { $ } from './ui/dom'
import { LoadingScreen } from './ui/loading'
import { Presence } from './ui/presence'

/* O que a tela inicial, a de dormir e a leitura dividem. Nada aqui pode depender da cena 3D. */

/** O navegador ou a placa de vídeo não conseguiu montar a cena. */
export class NoScene extends Error {
  constructor(cause: unknown) {
    super('sem cena 3D', { cause })
  }
}

export const canvas = $<HTMLCanvasElement>('#scene')
export const loading = new LoadingScreen($('#loading'))
export const presence = new Presence()
export const mixer = new Mixer([...SOUNDS, PAGE_TURN], load('mixer'))

const thunder = new Set<(power: number) => void>()
/** Avisa de cada trovão na hora do clarão. */
export const onStrike = (listener: (power: number) => void): void => void thunder.add(listener)

export const audio = new AudioEngine(mixer, SOUNDS, {
  onStrike(power, inSeconds) {
    setTimeout(() => mixer.channel('trovoada').on && thunder.forEach((tell) => tell(power)), Math.max(0, inSeconds) * 1000)
  },
  onMissing: () => notify('Um dos sons não pôde ser baixado. Confira a internet, desligue-o e ligue de novo.', { error: true }),
})

let noticeTimer = 0
export function notify(text: string, { error = false } = {}): void {
  const notice = $('#notice')
  clearTimeout(noticeTimer)
  notice.classList.toggle('show', text !== '')
  notice.classList.toggle('error', error)
  if (text) notice.textContent = text
  if (text) noticeTimer = window.setTimeout(() => notice.classList.remove('show'), 6000)
}
