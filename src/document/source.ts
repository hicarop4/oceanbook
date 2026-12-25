import type { Rect, Size } from './layout'

/** Um documento que pode virar livro. PDFs e livros de amostra seguem o mesmo contrato. */
export interface BookSource {
  /** Identifica o documento entre visitas, para lembrar a página. */
  id: string
  title: string
  author: string
  pageCount: number
  /** Amostra dos tamanhos de página, suficiente para decidir o formato do livro. */
  formats: Size[]
  size(page: number): Promise<Size>
  /** Desenha a página inteira dentro de `box` (em pixels do canvas). */
  draw(page: number, canvas: HTMLCanvasElement, box: Rect, signal: AbortSignal): Promise<void>
  close(): void
}

/** Por que um documento não abriu: a pessoa desistiu, o arquivo não serve ou o leitor não foi baixado. */
export type OpenFailure = 'cancelled' | 'invalid' | 'offline'

export class OpenError extends Error {
  constructor(readonly reason: OpenFailure) {
    super(reason)
  }
}

/** O mesmo documento com todas as páginas giradas em quartos de volta no sentido horário. */
export function rotated(source: BookSource, quarterTurns: number): BookSource {
  const turns = ((quarterTurns % 4) + 4) % 4
  if (turns === 0) return source
  const turn = (s: Size): Size => (turns % 2 ? { width: s.height, height: s.width } : s)
  return {
    ...source,
    formats: source.formats.map(turn),
    size: async (page) => turn(await source.size(page)),
    async draw(page, canvas, box, signal) {
      const upright = turn(box)
      const sheet = document.createElement('canvas')
      sheet.width = Math.round(upright.width)
      sheet.height = Math.round(upright.height)
      await source.draw(page, sheet, { x: 0, y: 0, width: sheet.width, height: sheet.height }, signal)
      if (signal.aborted) return
      const ctx = canvas.getContext('2d')!
      ctx.save()
      ctx.translate(box.x + box.width / 2, box.y + box.height / 2)
      ctx.rotate((turns * Math.PI) / 2)
      ctx.drawImage(sheet, -upright.width / 2, -upright.height / 2, upright.width, upright.height)
      ctx.restore()
    },
  }
}
