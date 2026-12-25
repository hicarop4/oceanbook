const MINUTE = 60_000
/** Quanto antes do fim os sons começam a ir embora, em ms. */
const FAREWELL = 3 * MINUTE

/** Prazo para os sons pararem sozinhos. Horas em ms, como as de `Date.now()`. */
export class SleepTimer {
  private end: number | null = null

  /** `null` toca até alguém parar. */
  start(minutes: number | null, now: number): void {
    this.end = minutes === null ? null : now + minutes * MINUTE
  }

  get endsAt(): number | null {
    return this.end
  }

  /** Parte do volume que ainda soa, 0..1. */
  level(now: number): number {
    if (this.end === null) return 1
    const left = Math.min(1, Math.max(0, (this.end - now) / FAREWELL))
    // O ouvido percebe volume em escala logarítmica: o quadrado deixa a descida uniforme.
    return left * left
  }

  over(now: number): boolean {
    return this.end !== null && now >= this.end
  }
}
