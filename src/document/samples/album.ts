import { between, seeded } from '../../random'
import type { BookSource } from '../source'
import { SERIF } from '../../fonts'
import { canvasBook } from './canvas-book'

interface Plate {
  title: string
  note: string
  /** Céu do zênite ao horizonte, depois mar do horizonte à areia. */
  sky: [string, string, string]
  sea: [string, string, string]
  sun?: { x: number; y: number; r: number; color: string }
  swell: number
}

const PLATES: Plate[] = [
  { title: 'Antes do sol', note: '5h10, maré vazia', sky: ['#1b2a4a', '#4b5f86', '#e3a78f'], sea: ['#8d8396', '#34486a', '#1a2a44'], swell: 0.35 },
  { title: 'Primeira luz', note: '5h55, maré enchendo', sky: ['#5f86ab', '#f0c9a2', '#ffe3b0'], sea: ['#f3cf9f', '#6f97a5', '#2f5f73'], sun: { x: 0.66, y: 0.5, r: 46, color: '#fff3cf' }, swell: 0.4 },
  { title: 'Café na varanda', note: '7h30, vento de terra', sky: ['#6fb1d6', '#a9d6e6', '#e7f3ee'], sea: ['#a8d7d6', '#3f98a6', '#1d6d80'], swell: 0.5 },
  { title: 'Meio-dia', note: '12h00, maré cheia', sky: ['#2f86c4', '#69b3dd', '#c9e7ef'], sea: ['#7fd0cf', '#1f94a3', '#0f6076'], sun: { x: 0.3, y: 0.12, r: 34, color: '#fffdf0' }, swell: 0.6 },
  { title: 'Nuvem de passagem', note: '14h20, ressaca', sky: ['#5c7386', '#8ca3ad', '#c6d0cc'], sea: ['#9fb5b2', '#4e7780', '#274a56'], swell: 1 },
  { title: 'Depois da chuva', note: '16h45, maré vazando', sky: ['#7f93b0', '#c9b8bd', '#f2d8bd'], sea: ['#dcc7b8', '#7a98a3', '#3a6474'], swell: 0.55 },
  { title: 'Última luz', note: '18h05, mar de óleo', sky: ['#3b3a63', '#c4617a', '#ffb16b'], sea: ['#ffb271', '#a35a74', '#3a3158'], sun: { x: 0.44, y: 0.53, r: 58, color: '#ffe0a0' }, swell: 0.25 },
  { title: 'Lua no canal', note: '21h30, maré enchendo', sky: ['#071226', '#122a4d', '#2f4f74'], sea: ['#35577a', '#12304f', '#081a30'], sun: { x: 0.7, y: 0.2, r: 30, color: '#f3f1df' }, swell: 0.4 },
]

const PAGE = { width: 1600, height: 1000 }

export async function albumSample(): Promise<BookSource> {
  return canvasBook({ id: 'amostra:album-de-mares', title: 'Álbum de marés', author: 'Oito horas à beira-mar', page: PAGE }, [
    cover,
    ...PLATES.map((plate, i) => (ctx: CanvasRenderingContext2D) => drawPlate(ctx, plate, i)),
    closing,
  ])
}

function drawPlate(ctx: CanvasRenderingContext2D, plate: Plate, index: number) {
  const frame = { x: 90, y: 80, w: PAGE.width - 180, h: PAGE.height - 260 }
  ctx.save()
  ctx.beginPath()
  ctx.rect(frame.x, frame.y, frame.w, frame.h)
  ctx.clip()
  ctx.translate(frame.x, frame.y)
  seascape(ctx, frame.w, frame.h, plate, index + 1)
  ctx.restore()
  ctx.fillStyle = '#1f2f33'
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.font = `500 46px ${SERIF}`
  ctx.fillText(plate.title, frame.x, PAGE.height - 98)
  ctx.font = `italic 28px ${SERIF}`
  ctx.fillText(plate.note, frame.x, PAGE.height - 54)
  ctx.textAlign = 'right'
  ctx.font = `28px ${SERIF}`
  ctx.fillText(String(index + 2), PAGE.width - 90, PAGE.height - 54)
}

function seascape(ctx: CanvasRenderingContext2D, w: number, h: number, plate: Plate, seed: number) {
  const random = seeded(seed * 97)
  const horizon = h * 0.56
  ctx.fillStyle = vertical(ctx, 0, horizon, plate.sky)
  ctx.fillRect(0, 0, w, horizon + 1)
  clouds(ctx, w, horizon, random, plate.sky[2])
  if (plate.sun) glow(ctx, plate.sun.x * w, plate.sun.y * h, plate.sun.r, plate.sun.color, horizon, w)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, horizon, w, h - horizon)
  ctx.clip()
  ctx.fillStyle = vertical(ctx, horizon, h, plate.sea)
  ctx.fillRect(0, horizon, w, h)
  for (let i = 0; i < 90; i++) {
    const depth = (i / 90) ** 2.1
    const y = horizon + depth * (h - horizon)
    const shine = plate.sun ? Math.exp(-(((random() - 0.5) * 3) ** 2)) : 0
    const x = plate.sun && random() < 0.6 ? plate.sun.x * w + (random() - 0.5) * w * (0.12 + depth * 0.5) : random() * w
    ctx.globalAlpha = 0.1 + 0.34 * shine * (1 - depth * 0.5)
    ctx.strokeStyle = plate.sun?.color ?? '#ffffff'
    ctx.lineWidth = 1 + depth * 6
    crest(ctx, x, y, 30 + depth * 330, depth * 13 * plate.swell, random)
  }
  for (let i = 0; i < 3; i++) {
    const y = h - 26 - i * (42 + 34 * plate.swell)
    ctx.globalAlpha = 0.5 - i * 0.13
    ctx.strokeStyle = '#fbfdf8'
    ctx.lineWidth = 9 * plate.swell + 4 - i * 2
    crest(ctx, w / 2, y, w * 1.1, 16 * plate.swell, random)
  }
  ctx.restore()
}

function clouds(ctx: CanvasRenderingContext2D, w: number, horizon: number, random: () => number, tint: string) {
  ctx.save()
  ctx.filter = 'blur(14px)'
  ctx.fillStyle = tint
  for (let i = 0; i < 9; i++) {
    const x = random() * w
    const y = horizon * between(random, 0.12, 0.85)
    ctx.globalAlpha = between(random, 0.12, 0.4)
    for (let j = 0; j < 6; j++) {
      ctx.beginPath()
      ctx.ellipse(x + (random() - 0.5) * 300, y + (random() - 0.5) * 26, between(random, 60, 190), between(random, 7, 24), 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, horizon: number, w: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, w, horizon)
  ctx.clip()
  const halo = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 7)
  halo.addColorStop(0, `${color}aa`)
  halo.addColorStop(1, `${color}00`)
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, w, horizon)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function crest(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, random: () => number) {
  const phase = random() * 6
  ctx.beginPath()
  for (let i = 0; i <= 40; i++) {
    const t = i / 40
    ctx.lineTo(x + (t - 0.5) * width, y - Math.sin(t * Math.PI * 3 + phase) * height * Math.sin(t * Math.PI))
  }
  ctx.stroke()
}

function vertical(ctx: CanvasRenderingContext2D, from: number, to: number, colors: string[]) {
  const gradient = ctx.createLinearGradient(0, from, 0, to)
  colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c))
  return gradient
}

function cover(ctx: CanvasRenderingContext2D) {
  seascape(ctx, PAGE.width, PAGE.height, PLATES[1], 5)
  ctx.fillStyle = '#17323a'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `500 128px ${SERIF}`
  ctx.fillText('Álbum de marés', 110, 230)
  ctx.font = `italic 40px ${SERIF}`
  ctx.fillText('Um livro na horizontal vira para cima, como um calendário', 116, 300)
}

function closing(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = PLATES[7].sky[1]
  ctx.fillRect(0, 0, PAGE.width, PAGE.height)
  ctx.fillStyle = '#e8efe9'
  ctx.textAlign = 'center'
  ctx.font = `italic 52px ${SERIF}`
  ctx.fillText('Amanhã, às 5h10, começa de novo.', PAGE.width / 2, PAGE.height / 2)
}
