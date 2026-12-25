import { getDocument, GlobalWorkerOptions, PasswordResponses, PDFWorker, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist'
// Embutidos como workers clássicos: páginas abertas do disco recusam workers em módulo.
import Renderer from 'pdfjs-dist/build/pdf.renderer.min.mjs?worker&inline'
import Parser from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'
import { fromBase64 } from '../bytes'
import type { Rect, Size } from './layout'
import type { BookSource } from './source'

/**
 * O que o pdf.js busca sob demanda: decodificadores de JPEG 2000 e JBIG2 (livros
 * digitalizados), as fontes padrão que um PDF pode citar sem trazer, e as tabelas
 * de caracteres para chinês, japonês e coreano.
 */
const RESOURCES = import.meta.glob<string>(
  ['/node_modules/pdfjs-dist/wasm/{openjpeg,jbig2}.wasm', '/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', '/node_modules/pdfjs-dist/cmaps/*.bcmap'],
  { query: '?base64', import: 'default', eager: true },
)
const byName = new Map(Object.entries(RESOURCES).map(([path, text]) => [path.slice(path.lastIndexOf('/') + 1), text]))

class EmbeddedData {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const embedded = byName.get(filename)
    if (embedded === undefined) throw new Error(`Recurso não incluído: ${filename}`)
    return fromBase64(embedded)
  }
}

export type OpenFailure = 'cancelled' | 'invalid'

export class OpenError extends Error {
  constructor(readonly reason: OpenFailure) {
    super(reason)
  }
}

export interface OpenOptions {
  /** Pede a senha; `null` desiste de abrir. */
  askPassword(wrong: boolean): Promise<string | null>
  onProgress?(fraction: number): void
}

const FORMAT_SAMPLES = 48

export async function openPdf(file: File, options: OpenOptions): Promise<BookSource> {
  const data = new Uint8Array(await file.arrayBuffer())
  // Cada documento tem o seu par: o próximo começa a abrir com o anterior ainda na mesa.
  const parser = new Parser()
  const renderer = new Renderer()
  GlobalWorkerOptions.rendererPorts = [renderer]
  const worker = PDFWorker.create({ port: parser })
  const task = getDocument({
    worker,
    data,
    BinaryDataFactory: EmbeddedData,
    // Os endereços só ligam cada recurso; quem responde é o EmbeddedData.
    wasmUrl: 'embutido/',
    standardFontDataUrl: 'embutido/',
    cMapUrl: 'embutido/',
    useWorkerFetch: false,
  } as Parameters<typeof getDocument>[0])

  const close = () => {
    void task.destroy().finally(() => {
      worker.destroy()
      parser.terminate()
      renderer.terminate()
    })
  }

  let cancelled = false
  task.onPassword = (submit: (password: string) => void, reason: number) => {
    void options.askPassword(reason === PasswordResponses.INCORRECT_PASSWORD).then((password) => {
      if (password !== null) return submit(password)
      cancelled = true
      close()
    })
  }

  let pdf: PDFDocumentProxy
  try {
    pdf = await task.promise
  } catch (error) {
    if (!cancelled) {
      console.warn('Falha ao abrir o PDF', error)
      close()
    }
    throw new OpenError(cancelled ? 'cancelled' : 'invalid')
  }

  const size = async (page: number): Promise<Size> => {
    const { width, height } = (await pdf.getPage(page)).getViewport({ scale: 1 })
    return { width, height }
  }
  const samples = samplePages(pdf.numPages)
  let measured = 0
  const formats = await Promise.all(
    samples.map(async (page) => {
      // Uma página estragada fica em branco no livro, mas não impede a leitura das outras.
      const format = await size(page).catch(() => null)
      options.onProgress?.(++measured / samples.length)
      return format
    }),
  ).then((all) => all.filter((format) => format !== null))
  if (!formats.length) {
    close()
    throw new OpenError('invalid')
  }
  const info = await readInfo(pdf)

  return {
    id: `pdf:${pdf.fingerprints[0] ?? file.name}`,
    title: cleanTitle(info.title, file.name),
    author: info.author,
    pageCount: pdf.numPages,
    formats,
    size,
    draw: (page, canvas, box, signal) => drawPage(pdf, page, canvas, box, signal),
    close,
  }
}

async function drawPage(pdf: PDFDocumentProxy, number: number, canvas: HTMLCanvasElement, box: Rect, signal: AbortSignal) {
  const page = await pdf.getPage(number)
  if (signal.aborted) return
  const viewport = page.getViewport({ scale: box.width / page.getViewport({ scale: 1 }).width })
  // O pdf.js toma o canvas para si, então a página é desenhada à parte e depois posicionada na folha.
  const sheet = document.createElement('canvas')
  sheet.width = Math.max(1, Math.round(box.width))
  sheet.height = Math.max(1, Math.round(box.height))
  const task: RenderTask = page.render({ canvas: sheet, viewport })
  const cancel = () => task.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await task.promise
    if (!signal.aborted) canvas.getContext('2d')!.drawImage(sheet, box.x, box.y, box.width, box.height)
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

/** Páginas espalhadas pelo documento: um PDF de mil páginas não precisa ser medido inteiro. */
function samplePages(total: number): number[] {
  if (total <= FORMAT_SAMPLES) return Array.from({ length: total }, (_, i) => i + 1)
  return Array.from({ length: FORMAT_SAMPLES }, (_, i) => 1 + Math.floor((i * total) / FORMAT_SAMPLES))
}

async function readInfo(pdf: PDFDocumentProxy): Promise<{ title: string; author: string }> {
  try {
    const { info } = (await pdf.getMetadata()) as { info: { Title?: unknown; Author?: unknown } }
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
    return { title: text(info.Title), author: /^\(?(anonymous|unknown|user|admin)\)?$/i.test(text(info.Author)) ? '' : text(info.Author) }
  } catch {
    return { title: '', author: '' }
  }
}

/** Muitos PDFs guardam no título o nome do arquivo de origem ou um texto genérico. */
function cleanTitle(title: string, fileName: string): string {
  const generic = !title || /^(microsoft|untitled|sem t[ií]tulo|\(anonymous\))|\.(docx?|pptx?|indd|xlsx?|pdf|tex|dvi)$/i.test(title)
  if (!generic) return title
  return fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Documento'
}
