import { PAGE_TURN, SOUNDS } from './audio/catalog'
import { AudioEngine } from './audio/engine'
import { Mixer } from './audio/mixer'
import { openPdf, OpenError } from './document/pdf-source'
import type { BookSource } from './document/source'
import { albumSample } from './document/samples/album'
import { novelSample } from './document/samples/novel'
import { Reader } from './reader'
import { HOURS } from './scene/daylight'
import { Stage } from './scene/stage'
import { CALM, type Weather } from './scene/weather'
import { load, loadSettings, PAPERS, recall, remember, save, type Settings } from './settings'
import { isTouch } from './touch'
import { $, paint } from './ui/dom'
import { bindGestures } from './ui/gestures'
import { hydrateIcons, setIcon } from './ui/icons'
import { Presence } from './ui/presence'
import { RoomPanel } from './ui/room-panel'
import { SoundPanel } from './ui/sound-panel'

const NARROW = '(max-width: 700px)'

const settings = loadSettings()
const canvas = $<HTMLCanvasElement>('#scene')
const pdfInput = $<HTMLInputElement>('#pdf-file')
const audioInput = $<HTMLInputElement>('#audio-file')
const scrub = $<HTMLInputElement>('#scrub')
const pageInput = $<HTMLInputElement>('#page')
const wake = $<HTMLButtonElement>('#wake')
const panels = [
  { panel: $('#sounds'), button: $('#sounds-button') },
  { panel: $('#room'), button: $('#room-button') },
]

hydrateIcons()

/* Som */
const mixer = new Mixer([...SOUNDS, PAGE_TURN], load('mixer'))
const audio = new AudioEngine(mixer, SOUNDS, {
  onStrike(power, inSeconds) {
    setTimeout(() => mixer.channel('trovoada').on && stage.strike(power), Math.max(0, inSeconds) * 1000)
  },
})

/* Cena e leitura */
const stage = new Stage(canvas)
const reader = new Reader(stage, {
  onChange: showPosition,
  onTurn: (effort) => audio.turnPage(effort),
  onCover: (opening) => audio.moveCover(opening),
})
bindGestures(canvas, stage, reader)
const presence = new Presence($('#popup'), () => togglePanel(-1))

const roomPanel = new RoomPanel($('#room'), settings, { onChange: change, onRotate: () => reader.rotate() })
const soundPanel = new SoundPanel($('#sounds'), mixer, {
  onMood: (hour) => {
    roomPanel.selectHour(hour)
    change({ hour })
  },
  onAddFiles: () => audioInput.click(),
  onRemoveFile: (id) => {
    audio.removeFile(id)
    mixer.remove(id)
  },
})

mixer.subscribe(() => {
  showWeather()
  save('mixer', mixer.snapshot())
})

reader.setView(settings.view)
reader.setBinding(settings.binding)
applySettings()
showWeather()
void start()

async function start(): Promise<void> {
  layout()
  const cover = await novelSample()
  if (!requests) reader.open(cover, null)
  wake.hidden = !mixer.ids().some((id) => id !== PAGE_TURN.id && mixer.channel(id).on)
}

/* Documentos */
let requests = 0
/** Vale o último pedido: um PDF demorado não toma o lugar do que foi aberto depois dele. */
async function request(load: (current: () => boolean) => Promise<BookSource>): Promise<void> {
  const mine = ++requests
  const source = await load(() => mine === requests)
  if (mine === requests) show(source)
  else source.close()
}

async function openFile(file: File): Promise<void> {
  let current = () => true
  const tell: typeof notify = (...message) => current() && notify(...message)
  try {
    await request((isCurrent) => {
      current = isCurrent
      tell(`Abrindo ${file.name}…`, { sticky: true })
      return openPdf(file, {
        askPassword: (wrong) => (current() ? askPassword(wrong) : Promise.resolve(null)),
        onProgress: (done) => tell(`Encadernando ${file.name}: ${Math.round(done * 100)}%`, { sticky: true }),
      })
    })
    tell('')
  } catch (error) {
    if (error instanceof OpenError && error.reason === 'cancelled') return tell('')
    tell(`Não foi possível abrir ${file.name}. O arquivo pode estar corrompido ou não ser um PDF.`, { error: true })
  }
}

function show(source: BookSource): void {
  document.body.classList.add('reading')
  const { page, rotation } = recall(source.id)
  reader.open(source, page, rotation)
  layout()
  presence.showBars()
  canvas.focus({ preventScroll: true })
}

async function askPassword(wrong: boolean): Promise<string | null> {
  notify('')
  const dialog = $<HTMLDialogElement>('#password')
  // Um pedido novo encerra a pergunta que ficou aberta por outro documento.
  if (dialog.open) {
    const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }))
    dialog.close('cancel')
    await closed
  }
  const input = $<HTMLInputElement>('#password-input')
  $('#password-hint').textContent = wrong ? 'Essa senha não abriu o arquivo. Confira e tente de novo.' : 'Digite a senha para abrir. Ela é usada só aqui, neste navegador.'
  input.value = ''
  dialog.returnValue = 'cancel'
  dialog.showModal()
  input.focus()
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok' ? input.value : null)
      input.value = ''
    }, { once: true })
  })
}

/* Ações dos botões e do teclado */
const actions: Record<string, () => unknown> = {
  open: () => pdfInput.click(),
  'sample-novel': () => void request(novelSample),
  'sample-album': () => void request(albumSample),
  previous: () => reader.previous(),
  next: () => reader.next(),
  view: () => change({ view: reader.otherView }),
  'zoom-in': () => stage.rig.zoomBy(1.3),
  'zoom-out': () => stage.rig.zoomBy(1 / 1.3),
  fullscreen: async () => {
    try {
      // No iPhone a função nem existe, e a chamada falha na hora.
      await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
    } catch {
      notify('Este navegador não liberou a tela cheia.')
    }
  },
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  button.addEventListener('click', () => actions[button.dataset.action!]())
}
panels.forEach(({ button }, i) => button.addEventListener('click', () => togglePanel(i)))

const KEYS: Record<string, () => unknown> = {
  ArrowRight: actions.next,
  ArrowDown: actions.next,
  PageDown: actions.next,
  ' ': actions.next,
  ArrowLeft: actions.previous,
  ArrowUp: actions.previous,
  PageUp: actions.previous,
  Home: () => reader.goTo(1),
  End: () => reader.goTo(reader.total),
  '+': actions['zoom-in'],
  '=': actions['zoom-in'],
  '-': actions['zoom-out'],
  '0': () => stage.rig.reset(),
  o: actions.open,
  f: actions.fullscreen,
  s: () => togglePanel(0),
  a: () => togglePanel(1),
  m: () => mixer.setSilenced(!mixer.silenced),
  Escape: () => togglePanel(-1),
}
addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || $<HTMLDialogElement>('#password').open) return
  const target = event.target as HTMLElement
  const typing = target.matches('input')
  if (typing && event.key !== 'Escape') return
  if (target.matches('button') && (event.key === ' ' || event.key === 'Enter')) return
  const run = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
  if (!run) return
  event.preventDefault()
  run()
})

/* Arquivos */
pdfInput.addEventListener('change', () => {
  const [file] = pdfInput.files ?? []
  pdfInput.value = ''
  if (file) void openFile(file)
})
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
  if (sounds.length) void addTracks(sounds)
  if (book) void openFile(book)
  else if (!sounds.length) notify('Solte um arquivo PDF ou de áudio.', { error: true })
})

/* Barra de páginas */
scrub.addEventListener('input', () => {
  pageInput.value = scrub.value
  paint(scrub)
})
scrub.addEventListener('change', () => reader.goTo(Number(scrub.value)))
$('#jump').addEventListener('submit', (event) => {
  event.preventDefault()
  const page = Number.parseInt(pageInput.value, 10)
  if (Number.isNaN(page)) showPosition()
  else reader.goTo(page)
  pageInput.blur()
})
pageInput.addEventListener('focus', () => pageInput.select())
pageInput.addEventListener('blur', showPosition)

function showPosition(): void {
  const { source, visible, total } = reader
  if (!source) return
  const range = visible.length === 2 ? `${visible[0]}–${visible[1]}` : visible.length ? String(visible[0]) : 'Capa'
  $('#doc-title').textContent = source.title
  $('#doc-author').textContent = source.author
  if (document.activeElement !== pageInput) pageInput.value = range
  $('#total').textContent = `de ${total}`
  scrub.max = String(total)
  scrub.value = String(reader.page ?? 1)
  scrub.setAttribute('aria-valuetext', visible.length ? `Página ${range} de ${total}` : 'Livro fechado')
  paint(scrub)
  const [back, forward] = [$<HTMLButtonElement>('#pager [data-action="previous"]'), $<HTMLButtonElement>('#pager [data-action="next"]')]
  back.disabled = reader.closed
  forward.disabled = reader.atEnd
  // Com a lombada no topo, avançar é para baixo.
  const turn = reader.plan?.binding === 'top' ? '90deg' : '0deg'
  for (const button of [back, forward]) button.style.rotate = turn
  const viewButton = $<HTMLButtonElement>('#pager [data-action="view"]')
  const other = reader.view === 'single' ? 'Ver duas páginas' : 'Ver uma página por vez'
  viewButton.title = other
  viewButton.setAttribute('aria-label', other)
  setIcon($<SVGElement>('svg', viewButton), reader.view === 'single' ? 'spread' : 'single')
  canvas.setAttribute('aria-label', visible.length ? `${source.title}, página ${range} de ${total}` : `${source.title}, livro fechado`)
  if (reader.page !== null) remember(source.id, { page: reader.page, rotation: reader.rotation })
}

/* Painéis e espaço da tela */
function togglePanel(index: number): void {
  // Na abertura a janela da frente ocupa o lugar deles.
  if (index >= 0 && !document.body.classList.contains('reading')) return
  const seen = presence.popupShown
  if (index >= 0) presence.showAll()
  panels.forEach(({ panel, button }, i) => {
    const open = i === index && (panel.hidden || !seen)
    panel.hidden = !open
    button.setAttribute('aria-expanded', String(open))
  })
  layout()
}

function layout(): void {
  const narrow = matchMedia(NARROW).matches
  const open = panels.find(({ panel }) => !panel.hidden)?.panel
  const inset = { left: 0, right: 0, bottom: 0 }
  if (!document.body.classList.contains('reading')) {
    const welcome = $('#welcome')
    if (matchMedia('(max-width: 860px)').matches) inset.bottom = welcome.offsetHeight * 0.8
    else inset.left = welcome.offsetWidth * 0.8
  } else {
    // O livro para acima da barra de páginas, que cobriria as últimas linhas.
    inset.bottom = $('#pager').offsetHeight
    // Com o mouse o painel é um popup passageiro, e o livro fica onde está.
    if (open && isTouch()) {
      if (narrow) inset.bottom = open.offsetHeight
      else inset.right = open.offsetWidth + 20
    }
  }
  stage.inset = inset
  document.documentElement.style.setProperty('--shift', `${-inset.right / 2}px`)
  document.documentElement.style.setProperty('--taken', `${inset.right}px`)
}
stage.onResize = () => {
  layout()
  reader.refresh()
}

/* Preferências */
function change(partial: Partial<Settings>): void {
  Object.assign(settings, partial)
  save('ajustes', settings)
  applySettings()
  if (partial.view) {
    reader.setView(partial.view)
    roomPanel.selectView(partial.view)
  }
  if (partial.binding) reader.setBinding(partial.binding)
}

function applySettings(): void {
  stage.hour = settings.hour
  stage.quality = settings.quality
  stage.lamp = settings.lamp
  stage.still = settings.still
  stage.paper = PAPERS[settings.paper].color
  roomPanel.showLamp(settings.lamp ?? HOURS[settings.hour].lamp, settings.lamp === null)
}

function showWeather(): void {
  const weather: Weather = { ...CALM }
  for (const { id, weather: kind } of SOUNDS) {
    const { on, volume, character } = mixer.channel(id)
    if (on && kind) weather[kind] = 0.3 + 0.35 * volume + 0.35 * character
  }
  weather.music = mixer.ids('music').some((id) => mixer.channel(id).on) ? 1 : 0
  stage.weather = weather
  setIcon($<SVGElement>('#sounds-button svg'), mixer.silenced ? 'mute' : 'sound')
}

/* O primeiro gesto libera o áudio do navegador */
const unlock = () => {
  void audio.unlock().then(() => {
    if (audio.running) wake.hidden = true
  })
}
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => audio.running || unlock(), { capture: true })
mixer.subscribe(() => audio.running || unlock())

let noticeTimer = 0
function notify(text: string, { error = false, sticky = false } = {}): void {
  const notice = $('#notice')
  clearTimeout(noticeTimer)
  notice.classList.toggle('show', text !== '')
  notice.classList.toggle('error', error)
  if (text) notice.textContent = text
  if (text && !sticky) noticeTimer = window.setTimeout(() => notice.classList.remove('show'), 6000)
}

if (import.meta.env.DEV) {
  let clock = performance.now()
  Object.assign(window, {
    app: { stage, reader, mixer, audio, openFile, show },
    /** Avança a cena à mão: com o painel encoberto o navegador suspende a animação. */
    tick(seconds: number) {
      stage.renderer.setAnimationLoop(null)
      clock = Math.max(clock, performance.now())
      for (let t = 0; t < seconds; t += 1 / 60) (stage as unknown as { frame(now: number): void }).frame((clock += 1000 / 60))
    },
  })
}
