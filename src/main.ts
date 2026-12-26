import { audio, canvas, loading, mixer, NoScene, notify, presence } from './common'
import { fonts } from './fonts'
import { save } from './storage'
import { $, cover } from './ui/dom'
import { hydrateIcons } from './ui/icons'
import { SleepScreen } from './ui/sleep-screen'
import { COMPANY, playSomething, SoundPanel } from './ui/sound-panel'
import { setTitle } from './ui/title'

type Room = typeof import('./reading')

const start = $('#start')
const audioInput = $<HTMLInputElement>('#audio-file')
/** O quarto com o livro, que só existe para quem escolheu ler. */
let room: Room | null = null

hydrateIcons()
// Nada toca nem é baixado antes da escolha.
mixer.setSilenced(true)
const uncoverRoom = cover(start)

const soundPanel = new SoundPanel($('#sounds'), mixer, {
  onMood: (hour) => room?.setHour(hour),
  onAddFiles: () => audioInput.click(),
  onRemoveFile: (id) => {
    audio.removeFile(id)
    mixer.remove(id)
  },
})
const sleep = new SleepScreen($('#sleep'), $('#sounds'), mixer, audio, {
  onCover: (covered) => room?.setCovered(covered),
})
mixer.subscribe(() => save('mixer', mixer.snapshot()))

/* O navegador só libera o áudio depois de um gesto: a própria escolha serve. */
const unlock = () => {
  if (!mixer.silenced && !audio.running) audio.unlock()
}
for (const type of ['pointerup', 'keydown']) addEventListener(type, unlock, { capture: true })
mixer.subscribe(unlock)
// Quem volta de outro aplicativo encontra o som parado no iPhone.
document.addEventListener('visibilitychange', () => document.hidden || unlock())

/* Tela inicial */
let entry: Promise<Room | null> | null = null
/** Baixa e monta o quarto uma vez só. Devolve `null` se não der, e a tela inicial continua ali. */
function enterBook(): Promise<Room | null> {
  return (entry ??= loadRoom())
}

async function loadRoom(): Promise<Room | null> {
  notify('')
  playSomething(mixer, COMPANY)
  loading.show('Preparando a cena')
  try {
    // A cena escreve nas lombadas e nas capas assim que é montada.
    await fonts()
    const opened = await import('./reading')
    await opened.ready
    room = opened
    loading.hide()
    start.hidden = true
    uncoverRoom()
    $('#welcome button').focus({ preventScroll: true })
    return room
  } catch (error) {
    console.warn('A cena não ficou pronta', error)
    entry = null
    loading.hide()
    setTitle('book', null)
    mixer.setSilenced(true)
    notify(
      error instanceof NoScene
        ? 'Este navegador não conseguiu montar a cena 3D. Ligue a aceleração gráfica nas configurações dele, ou fique só com os sons.'
        : 'O livro não pôde ser baixado. Confira a internet e tente de novo.',
      { error: true },
    )
    return null
  }
}

function toggleSleep(): void {
  room?.closePanels()
  if (!sleep.open) {
    // Primeiro a interface acorda, porque o que está escondido não recebe foco.
    presence.wake()
    const back = $('#sleep-back')
    back.title = room ? 'Voltar ao livro' : 'Voltar ao início'
    back.setAttribute('aria-label', back.title)
    return sleep.enter()
  }
  leaveSleep()
  presence.wake()
  if (document.activeElement === document.body) canvas.focus({ preventScroll: true })
}

function leaveSleep(): void {
  if (!sleep.open) return
  sleep.leave()
  // De volta à tela inicial, a escolha recomeça em silêncio.
  if (!room) mixer.setSilenced(true)
}

async function toggleFullscreen(): Promise<void> {
  try {
    // No iPhone a função nem existe, e a chamada falha na hora.
    await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
  } catch {
    notify('Este navegador não liberou a tela cheia.')
  }
}

const actions: Record<string, () => unknown> = { book: enterBook, sleep: toggleSleep, fullscreen: toggleFullscreen }
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  const run = actions[button.dataset.action!]
  if (run) button.addEventListener('click', run)
}

/** Na tela de dormir não há livro para folhear. */
const NIGHT_KEYS: Record<string, () => unknown> = { ' ': () => sleep.toggle(), m: () => sleep.toggle(), d: toggleSleep, f: toggleFullscreen, Escape: toggleSleep }
const DAY_KEYS: typeof NIGHT_KEYS = { d: toggleSleep, f: toggleFullscreen, m: () => mixer.setSilenced(!mixer.silenced) }
addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || $<HTMLDialogElement>('#password').open) return
  const target = event.target as HTMLElement
  const typing = target.matches('input')
  if (typing && event.key !== 'Escape') return
  if (target.matches('button') && (event.key === ' ' || event.key === 'Enter')) return
  if (loading.shown) {
    if (event.key === 'Escape') loading.abort()
    return
  }
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  const run = sleep.open ? NIGHT_KEYS[key] : room && (DAY_KEYS[key] ?? room.keys[key])
  if (!run) return
  event.preventDefault()
  run()
})

/* Arquivos */
audioInput.addEventListener('change', () => {
  const files = [...(audioInput.files ?? [])]
  audioInput.value = ''
  void addTracks(files)
})

async function addTracks(files: File[]): Promise<void> {
  for (const file of files) {
    try {
      const { id, name } = await audio.addFile(file)
      mixer.add({ id, kind: 'music', volume: 0.6, own: true })
      soundPanel.addFileRow(id, name)
      mixer.toggle(id, true)
    } catch {
      notify(`Este navegador não toca o formato de ${file.name}.`, { error: true })
    }
  }
}

const drop = $('#drop')
addEventListener('dragover', (event) => {
  event.preventDefault()
  drop.hidden = false
})
addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) drop.hidden = true
})
addEventListener('drop', (event) => {
  event.preventDefault()
  drop.hidden = true
  const files = [...(event.dataTransfer?.files ?? [])]
  const sounds = files.filter((f) => f.type.startsWith('audio/'))
  const book = files.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name))
  // Na tela inicial, soltar um PDF já é escolher o livro.
  if (sounds.length) void addTracks(sounds)
  if (book) {
    leaveSleep()
    void enterBook().then((opened) => opened?.openFile(book))
  }
  else if (!sounds.length) notify('Solte um arquivo PDF ou de áudio.', { error: true })
})
