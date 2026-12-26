/** Um instante de silêncio, para o tocador ser liberado no toque da pessoa antes de haver o que tocar. */
const SILENCE = `data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA`

/** Toca uma faixa em repetição, com a tela bloqueada inclusive, e responde aos botões do bloqueio. */
export class Player {
  private readonly element = new Audio()
  private url = ''

  constructor(controls: { play(): void; pause(): void }) {
    const { mediaSession } = navigator
    if (!mediaSession) return
    mediaSession.metadata = new MediaMetadata({
      title: 'Sons ambientes',
      artist: 'OceanBook',
      artwork: [{ src: new URL('icone-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }],
    })
    mediaSession.setActionHandler('play', () => controls.play())
    mediaSession.setActionHandler('pause', () => controls.pause())
  }

  /** O iPhone só deixa tocar depois, sem toque, um tocador que já tocou em um toque. */
  prime(): void {
    if (this.url || this.playing) return
    this.element.src = SILENCE
    this.element.play().catch(() => undefined)
  }

  load(file: Blob): void {
    const old = this.url
    this.url = URL.createObjectURL(file)
    this.element.src = this.url
    this.element.loop = true
    if (old) URL.revokeObjectURL(old)
  }

  play(): Promise<void> {
    return this.element.play()
  }

  pause(): void {
    this.element.pause()
  }

  get playing(): boolean {
    return !this.element.paused
  }

  get time(): number {
    return this.element.currentTime
  }

  /** O iPhone ignora: lá o volume é só o dos botões do aparelho. */
  set volume(level: number) {
    this.element.volume = level
  }
}
