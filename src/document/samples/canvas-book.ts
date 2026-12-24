import type { Size } from '../layout'
import type { BookSource } from '../source'

/** Livro desenhado em canvas: cada página recebe um contexto já na escala da folha. */
export function canvasBook(
  info: { id: string; title: string; author: string; page: Size },
  pages: ((ctx: CanvasRenderingContext2D) => void)[],
): BookSource {
  return {
    id: info.id,
    title: info.title,
    author: info.author,
    pageCount: pages.length,
    formats: [info.page],
    size: async () => info.page,
    async draw(page, canvas, box, signal) {
      await fonts()
      if (signal.aborted) return
      const ctx = canvas.getContext('2d')!
      ctx.save()
      ctx.translate(box.x, box.y)
      ctx.scale(box.width / info.page.width, box.height / info.page.height)
      pages[page - 1](ctx)
      ctx.restore()
    },
    close() {},
  }
}

export const SERIF = '"Literata Variable", Georgia, serif'

/** As medidas do texto só valem depois que a fonte chegou. */
export function fonts(): Promise<unknown> {
  return Promise.all([
    document.fonts.load(`16px ${SERIF}`),
    document.fonts.load(`italic 16px ${SERIF}`),
    document.fonts.load(`600 16px ${SERIF}`),
  ]).catch(() => undefined)
}
