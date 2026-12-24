import type { Reader } from '../reader'
import type { Stage } from '../scene/stage'

const CLICK_SLOP = 6
const SWIPE = 44
/** Faixa externa da folha em que o ponteiro levanta a borda. */
const EDGE = 0.8

/** Mouse, toque e roda sobre o livro: virar, arrastar, aproximar. */
export function bindGestures(canvas: HTMLCanvasElement, stage: Stage, reader: Reader): void {
  type Mode = 'waiting' | 'flip' | 'pan' | 'swipe' | 'pinch'
  const pointers = new Map<number, { x: number; y: number }>()
  let mode: Mode = 'waiting'
  let start = { x: 0, y: 0 }
  let moved = 0
  let spread = 0
  let last = 0

  const locate = (x: number, y: number) => reader.current?.locate(stage.ray(x, y)) ?? null
  const nearEdge = (x: number) => Math.abs(x) > (reader.plan?.leaf.reach ?? 1) * EDGE
  /** Componente do gesto na direção em que as folhas viram. */
  const along = (dx: number, dy: number) => (reader.plan?.binding === 'top' ? dy : dx)

  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.size === 2) {
      if (mode === 'flip') reader.current?.endDrag()
      mode = 'pinch'
      spread = distance()
      return
    }
    mode = 'waiting'
    start = { x: event.clientX, y: event.clientY }
    moved = 0
    last = performance.now()
  })

  canvas.addEventListener('pointermove', (event) => {
    const before = pointers.get(event.pointerId)
    if (!before) return hover(event)
    const now = { x: event.clientX, y: event.clientY }
    pointers.set(event.pointerId, now)
    const dx = now.x - before.x
    const dy = now.y - before.y
    moved += Math.hypot(dx, dy)

    if (mode === 'pinch' && pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      const size = distance()
      stage.zoomBy(size / Math.max(1, spread), (a.x + b.x) / 2, (a.y + b.y) / 2)
      stage.panBy(dx / 2, dy / 2)
      spread = size
      return
    }
    if (mode === 'waiting' && moved > CLICK_SLOP) mode = decide(now)
    if (mode === 'pan') stage.panBy(dx, dy)
    if (mode === 'flip') {
      const at = locate(now.x, now.y)
      const time = performance.now()
      if (at) reader.current?.drag(at.x, Math.max(0.004, (time - last) / 1000))
      last = time
    }
  })

  const finish = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return
    if (mode === 'pinch') {
      if (pointers.size === 0) mode = 'waiting'
      return
    }
    if (mode === 'flip') reader.current?.endDrag()
    else if (mode === 'swipe') {
      const travel = along(event.clientX - start.x, event.clientY - start.y)
      if (Math.abs(travel) > SWIPE) travel < 0 ? reader.next() : reader.previous()
    } else if (mode === 'waiting' && event.type === 'pointerup' && moved <= CLICK_SLOP) click(event)
    mode = 'waiting'
  }
  canvas.addEventListener('pointerup', finish)
  canvas.addEventListener('pointercancel', finish)
  canvas.addEventListener('pointerleave', () => reader.current?.peek(null))

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      const lines = event.deltaMode === 1 ? 32 : 1
      stage.zoomBy(Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.0014)), event.clientX, event.clientY)
    },
    { passive: false },
  )

  function decide(now: { x: number; y: number }): Mode {
    const at = locate(start.x, start.y)
    if (!at?.inside || reader.closed) return stage.zoomLevel > 1.15 ? 'pan' : 'swipe'
    if (stage.zoomLevel > 1.15 && !nearEdge(at.x)) return 'pan'
    const travel = along(now.x - start.x, now.y - start.y)
    const lifts = at.x >= 0 ? travel < 0 : travel > 0
    // Com uma página na tela, só vira a folha quem puxa da borda para a lombada.
    if (reader.view === 'single' && !lifts) return 'swipe'
    return reader.current?.beginDrag(at.x, at.grab) ? 'flip' : 'swipe'
  }

  function click(event: PointerEvent): void {
    const at = locate(event.clientX, event.clientY)
    if (!at?.inside) return
    if (reader.closed) return reader.next()
    if (stage.zoomLevel > 1.15 && !nearEdge(at.x)) return
    if (reader.view === 'single') {
      const { left, top, width, height } = canvas.getBoundingClientRect()
      const forward = reader.plan?.binding === 'top' ? event.clientY - top > height / 2 : event.clientX - left > width / 2
      return forward ? reader.next() : reader.previous()
    }
    if (at.x >= 0) reader.next()
    else reader.previous()
  }

  function hover(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return
    const at = locate(event.clientX, event.clientY)
    const onEdge = !!at?.inside && !reader.closed && nearEdge(at.x)
    canvas.style.cursor = onEdge || (at?.inside && reader.closed) ? 'pointer' : stage.zoomLevel > 1.15 ? 'grab' : ''
    reader.current?.peek(onEdge ? (at.x > 0 ? 'right' : 'left') : null, at?.grab)
  }

  function distance(): number {
    const [a, b] = [...pointers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
}
