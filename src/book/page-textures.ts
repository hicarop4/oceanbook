import * as THREE from 'three'
import { fitPage } from '../document/layout'
import type { BookSource } from '../document/source'

interface Entry {
  texture: THREE.CanvasTexture
  height: number
  used: number
}

/** Alturas de textura, em pixels. Degraus evitam redesenhar a cada pequeno ajuste de zoom. */
const HEIGHTS = [900, 1250, 1700, 2300, 3100, 4096]
const MAX_ENTRIES = 10

/** Desenha páginas sob demanda e guarda as mais recentes na memória de vídeo. */
export class PageTextures {
  readonly blank: THREE.Texture
  private readonly entries = new Map<number, Entry>()
  private wanted: number[] = []
  private job: { page: number; abort: AbortController } | null = null
  private failed = new Set<number>()
  private height = HEIGHTS[1]
  private clock = 0
  private closed = false
  /** Quem espera a próxima página ficar pronta. */
  private waiting: (() => void)[] = []

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly source: BookSource,
    private readonly aspect: number,
  ) {
    this.blank = blankPage()
  }

  /** Melhor imagem disponível agora; a folha fica em branco até a página ser desenhada. */
  get(page: number | null): THREE.Texture {
    const entry = page === null ? undefined : this.entries.get(page)
    if (!entry) return this.blank
    entry.used = ++this.clock
    return entry.texture
  }

  /** Páginas necessárias, da mais urgente para a menos. */
  want(pages: number[]): void {
    this.wanted = pages.filter((p) => p >= 1 && p <= this.source.pageCount)
    if (this.job && !this.wanted.includes(this.job.page)) this.job.abort.abort()
    void this.work()
  }

  /** Espera as páginas mais urgentes, que são as abertas, terem imagem ou não terem conserto. */
  async settled(): Promise<void> {
    const missing = (page: number) => !this.entries.has(page) && !this.failed.has(page)
    while (!this.closed && this.wanted.slice(0, 2).some(missing)) {
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    }
  }

  /** Ajusta a nitidez à altura que a página ocupa na tela, em pixels físicos. */
  setScreenHeight(pixels: number): void {
    const limit = Math.min(4096, this.renderer.capabilities.maxTextureSize)
    const height = Math.min(limit, HEIGHTS.find((h) => h >= pixels * 1.1) ?? limit)
    if (height === this.height) return
    this.height = height
    void this.work()
  }

  dispose(): void {
    this.closed = true
    this.job?.abort.abort()
    this.wakeWaiting()
    for (const { texture } of this.entries.values()) texture.dispose()
    this.entries.clear()
    this.blank.dispose()
  }

  private async work(): Promise<void> {
    if (this.job || this.closed) return
    const page = this.next()
    if (page === undefined) return
    const abort = new AbortController()
    const height = this.targetHeight(page)
    this.job = { page, abort }
    try {
      const canvas = await this.render(page, height, abort.signal)
      if (canvas && !this.closed) this.store(page, canvas, height)
    } catch (error) {
      console.warn(`Página ${page} não pôde ser desenhada`, error)
      this.failed.add(page)
    } finally {
      this.job = null
      this.wakeWaiting()
    }
    void this.work()
  }

  private wakeWaiting(): void {
    for (const resolve of this.waiting.splice(0)) resolve()
  }

  /** Só as páginas abertas usam a nitidez máxima; as vizinhas ficam prontas em tamanho menor. */
  private targetHeight(page: number): number {
    return this.wanted.indexOf(page) < 2 ? this.height : Math.min(this.height, HEIGHTS[2])
  }

  private next(): number | undefined {
    return this.wanted.find((page) => {
      if (this.failed.has(page)) return false
      const entry = this.entries.get(page)
      return !entry || entry.height < this.targetHeight(page)
    })
  }

  private async render(page: number, height: number, signal: AbortSignal): Promise<HTMLCanvasElement | null> {
    const canvas = document.createElement('canvas')
    // Em páginas largas o limite vale para o lado maior.
    const scale = Math.min(1, 4096 / (height * this.aspect))
    canvas.height = Math.round(height * scale)
    canvas.width = Math.round(height * scale * this.aspect)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const fit = fitPage(await this.source.size(page), this.aspect)
    if (signal.aborted) return null
    const box = {
      x: fit.x * canvas.width,
      y: fit.y * canvas.height,
      width: fit.width * canvas.width,
      height: fit.height * canvas.height,
    }
    await this.source.draw(page, canvas, box, signal)
    return signal.aborted ? null : canvas
  }

  private store(page: number, canvas: HTMLCanvasElement, height: number): void {
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    // Envia já para a placa de vídeo, para a virada não engasgar no primeiro uso.
    this.renderer.initTexture(texture)
    this.entries.get(page)?.texture.dispose()
    this.entries.set(page, { texture, height, used: ++this.clock })
    while (this.entries.size > MAX_ENTRIES) {
      const spare = [...this.entries].filter(([p]) => !this.wanted.includes(p))
      if (!spare.length) break
      const [oldest, entry] = spare.reduce((a, b) => (b[1].used < a[1].used ? b : a))
      entry.texture.dispose()
      this.entries.delete(oldest)
    }
  }
}

function blankPage(): THREE.Texture {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
