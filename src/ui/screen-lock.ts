/** Pede ao aparelho para não bloquear a tela. Guarda uma trava só, por mais vezes que se peça. */
export class ScreenLock {
  private wanted = false
  private asking = false
  private lock: WakeLockSentinel | null = null

  constructor(private readonly device: Pick<WakeLock, 'request'> | undefined = navigator.wakeLock) {}

  async hold(on: boolean): Promise<void> {
    this.wanted = on
    if (this.asking) return
    // O navegador solta a trava por conta própria quando a pessoa troca de aplicativo.
    if (on && this.device && this.lock?.released !== false) {
      this.asking = true
      this.lock = await this.device.request('screen').catch(() => null)
      this.asking = false
    }
    // A resposta pode chegar quando ninguém precisa mais dela.
    if (this.wanted) return
    const { lock } = this
    this.lock = null
    await lock?.release()
  }
}
