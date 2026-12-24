/**
 * Movimento de mínima aceleração (o de uma mão): parte da velocidade atual e chega parado.
 * Pode ser redirecionado no meio do caminho sem tranco.
 */
export class Glide {
  velocity = 0
  private from = 0
  private speed = 0
  private to = 0
  private elapsed = 0
  private duration = 0

  constructor(public value = 0) {
    this.from = this.to = value
  }

  get target(): number {
    return this.to
  }

  get resting(): boolean {
    return this.elapsed >= this.duration
  }

  aim(target: number, seconds: number, delay = 0): void {
    this.from = this.value
    this.speed = this.velocity
    this.to = target
    this.elapsed = -delay
    this.duration = seconds
  }

  /** Coloca o valor sob controle direto (arraste), guardando a velocidade para depois. */
  drive(value: number, dt: number): void {
    if (dt > 0) this.velocity += ((value - this.value) / dt - this.velocity) * Math.min(1, dt * 18)
    this.value = this.from = this.to = value
    this.elapsed = this.duration = 0
  }

  update(dt: number): number {
    if (this.resting) {
      this.velocity = 0
      return this.value
    }
    this.elapsed += dt
    if (this.elapsed <= 0) return this.value
    const T = this.duration
    const t = Math.min(this.elapsed, T)
    const d = this.to - this.from
    const v = this.speed
    const c3 = (20 * d - 12 * v * T) / (2 * T ** 3)
    const c4 = (-30 * d + 16 * v * T) / (2 * T ** 4)
    const c5 = (12 * d - 6 * v * T) / (2 * T ** 5)
    this.value = this.from + v * t + c3 * t ** 3 + c4 * t ** 4 + c5 * t ** 5
    this.velocity = v + 3 * c3 * t ** 2 + 4 * c4 * t ** 3 + 5 * c5 * t ** 4
    if (t >= T) this.value = this.to
    return this.value
  }
}
