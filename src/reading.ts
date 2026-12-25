import { SOUNDS } from './audio/catalog'
import { audio, canvas, loading, mixer, NoScene, notify, onStrike, presence } from './common'
import { OpenError, type BookSource } from './document/source'
import { novelSample } from './document/samples/novel'
import { Reader } from './reader'
import { HOURS, type Hour } from './scene/daylight'
import { Stage } from './scene/stage'
import { CALM, type Weather } from './scene/weather'
import { loadSettings, PAPERS, recall, remember, type Settings } from './settings'
import { save } from './storage'
import { isTouch } from './touch'
import { $, paint } from './ui/dom'
import { bindGestures } from './ui/gestures'
import { setIcon } from './ui/icons'
import { RoomPanel } from './ui/room-panel'
import { setTitle } from './ui/title'

/*
 * O livro e o quarto em 3D. É a parte pesada: a página só baixa e executa este arquivo quando a
 * pessoa escolhe ler.
 */

const NARROW = '(max-width: 700px)'

const settings = loadSettings()
const pdfInput = $<HTMLInputElement>('#pdf-file')
const scrub = $<HTMLInputElement>('#scrub')
const pageInput = $<HTMLInputElement>('#page')
const panels = [
  { panel: $('#sounds'), button: $('#sounds-button') },
  { panel: $('#room'), button: $('#room-button') },
]

/* Cena e leitura */
const stage = buildStage()
const reader = new Reader(stage, {
  onChange: showPosition,
  onTurn: (effort) => audio.turnPage(effort),
  onCover: (opening) => audio.moveCover(opening),
})
bindGestures(canvas, stage, reader)
const roomPanel = new RoomPanel($('#room'), settings, { onChange: change, onRotate: () => reader.rotate() })
mixer.subscribe(showWeather)
audio.startReading()
onStrike((power) => stage.strike(power))

reader.setView(settings.view)
reader.setBinding(settings.binding)
applySettings()
showWeather()
/** O quarto está pronto para aparecer. */
export const ready = start()

function buildStage(): Stage {
  try {
    return new Stage(canvas)
  } catch (cause) {
    throw new NoScene(cause)
  }
}

async function start(): Promise<void> {
  try {
    layout()
    reader.open(await novelSample(), null)
    await reader.painted()
    await stage.prepare((done) => loading.progress(done))
  } catch (cause) {
    throw new NoScene(cause)
  }
}

/** Com outra tela por cima, a cena para de ser desenhada. */
export function setCovered(covered: boolean): void {
  stage.running = !covered
}

export function setHour(hour: Hour): void {
  roomPanel.selectHour(hour)
  change({ hour })
}

/* Documentos */
let requests = 0
/** Vale o último pedido: um PDF demorado não toma o lugar do que foi aberto depois dele. */
async function request(load: (current: () => boolean) => Promise<BookSource>): Promise<void> {
  const mine = ++requests
  const source = await load(() => mine === requests)
  if (mine !== requests) return source.close()
  loading.commit()
  show(source)
  await reader.painted()
}

export async function openFile(file: File): Promise<void> {
  await ready
  notify('')
  // A senha pedida por outro documento não interessa mais.
  $<HTMLDialogElement>('#password').close('cancel')
  let current = () => true
  try {
    await request(async (isCurrent) => {
      current = isCurrent
      loading.show(`Encadernando ${file.name}`, () => {
        requests++
        loading.hide()
      })
      const { openPdf } = await import('./document/pdf-source').catch((cause) => {
        console.warn('O leitor de PDF não carregou', cause)
        throw new OpenError('offline')
      })
      return openPdf(file, {
        askPassword: (wrong) => (current() ? askPassword(wrong) : Promise.resolve(null)),
        onProgress: (done) => current() && loading.progress(done * 0.9),
      })
    })
    if (!current()) return
    loading.progress(1)
    loading.hide()
    // Só agora o livro aceita o foco, e a interface aparece para quem esperou.
    canvas.focus({ preventScroll: true })
    presence.wake()
  } catch (error) {
    if (!current()) return
    loading.hide()
    const known = error instanceof OpenError
    if (!known) console.warn('O PDF não abriu', error)
    const reason = known ? error.reason : 'invalid'
    if (reason === 'offline') notify('O leitor de PDF não pôde ser baixado. Confira a internet e tente de novo.', { error: true })
    if (reason === 'invalid') notify(`Não foi possível abrir ${file.name}. O arquivo pode estar corrompido ou não ser um PDF.`, { error: true })
  }
}

function show(source: BookSource): void {
  document.body.classList.add('reading')
  const { page, rotation } = recall(source.id)
  reader.open(source, page, rotation)
  layout()
  presence.wake()
  canvas.focus({ preventScroll: true })
}

async function askPassword(wrong: boolean): Promise<string | null> {
  const dialog = $<HTMLDialogElement>('#password')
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
  previous: () => reader.previous(),
  next: () => reader.next(),
  view: () => change({ view: reader.otherView }),
  'zoom-in': () => stage.rig.zoomBy(1.3),
  'zoom-out': () => stage.rig.zoomBy(1 / 1.3),
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  const run = actions[button.dataset.action!]
  if (run) button.addEventListener('click', run)
}
panels.forEach(({ button }, i) => button.addEventListener('click', () => togglePanel(i)))
// Voltar ao livro dispensa o painel que flutua sobre ele. No toque os dois ficam lado a lado.
canvas.addEventListener('pointerdown', () => isTouch() || closePanels())

export const keys: Record<string, () => unknown> = {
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
  s: () => togglePanel(0),
  a: () => togglePanel(1),
  Escape: closePanels,
}

pdfInput.addEventListener('change', () => {
  const [file] = pdfInput.files ?? []
  pdfInput.value = ''
  if (file) void openFile(file)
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
  const pages = visible.length === 2 ? 'páginas' : 'página'
  const place = visible.length ? `${source.title}, ${pages} ${range} de ${total}` : `${source.title}, livro fechado`
  canvas.setAttribute('aria-label', place)
  setTitle('book', document.body.classList.contains('reading') ? place : 'Abra um PDF')
  if (reader.page !== null) remember(source.id, { page: reader.page, rotation: reader.rotation })
}

/* Painéis e espaço da tela */
function togglePanel(index: number): void {
  // Na abertura a janela da frente ocupa o lugar deles.
  if (index >= 0 && !document.body.classList.contains('reading')) return
  const seen = presence.shown
  if (index >= 0) presence.wake()
  panels.forEach(({ panel, button }, i) => {
    const open = i === index && (panel.hidden || !seen)
    panel.hidden = !open
    button.setAttribute('aria-expanded', String(open))
  })
  layout()
}

export function closePanels(): void {
  togglePanel(-1)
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
    // Com o mouse o painel é passageiro e flutua sobre a cena, e o livro fica onde está.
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
