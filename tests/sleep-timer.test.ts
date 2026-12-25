import { describe, expect, it } from 'vitest'
import { SleepTimer } from '../src/audio/sleep-timer'

const MINUTE = 60_000
const BEDTIME = Date.UTC(2026, 11, 25, 23, 0)

describe('temporizador de dormir', () => {
  it('sem prazo, os sons nunca param', () => {
    const timer = new SleepTimer()
    timer.start(null, BEDTIME)
    expect(timer.endsAt).toBeNull()
    expect(timer.level(BEDTIME + 12 * 60 * MINUTE)).toBe(1)
    expect(timer.over(BEDTIME + 12 * 60 * MINUTE)).toBe(false)
  })

  it('toca no volume cheio até os últimos minutos', () => {
    const timer = new SleepTimer()
    timer.start(30, BEDTIME)
    expect(timer.endsAt).toBe(BEDTIME + 30 * MINUTE)
    expect(timer.level(BEDTIME)).toBe(1)
    expect(timer.level(BEDTIME + 26 * MINUTE)).toBe(1)
  })

  it('baixa aos poucos e termina em silêncio na hora marcada', () => {
    const timer = new SleepTimer()
    timer.start(30, BEDTIME)
    const late = [27.5, 28, 29, 29.9].map((minute) => timer.level(BEDTIME + minute * MINUTE))
    expect(late).toEqual([...late].sort((a, b) => b - a))
    expect(late[0]).toBeLessThan(1)
    expect(late[3]).toBeGreaterThan(0)
    expect(timer.over(BEDTIME + 29.9 * MINUTE)).toBe(false)
    expect(timer.level(BEDTIME + 30 * MINUTE)).toBe(0)
    expect(timer.over(BEDTIME + 30 * MINUTE)).toBe(true)
  })

  it('escolher outro prazo recomeça a contagem', () => {
    const timer = new SleepTimer()
    timer.start(15, BEDTIME)
    timer.start(60, BEDTIME + 14 * MINUTE)
    expect(timer.level(BEDTIME + 15 * MINUTE)).toBe(1)
    expect(timer.endsAt).toBe(BEDTIME + 74 * MINUTE)
  })
})
