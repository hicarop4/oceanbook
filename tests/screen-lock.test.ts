import { describe, expect, it } from 'vitest'
import { ScreenLock } from '../src/ui/screen-lock'

/** Aparelho de mentira, que entrega as travas só quando `answer` é chamado. */
function phone() {
  const locks: { released: boolean }[] = []
  const waiting: (() => void)[] = []
  const request = () =>
    new Promise<WakeLockSentinel>((resolve) => {
      waiting.push(() => {
        const lock = { released: false, release: async () => void (lock.released = true) }
        locks.push(lock)
        resolve(lock as unknown as WakeLockSentinel)
      })
    })
  return {
    device: { request },
    locks,
    answer: () => waiting.splice(0).forEach((give) => give()),
    held: () => locks.filter((lock) => !lock.released).length,
  }
}

describe('trava da tela', () => {
  it('pedida duas vezes seguidas, é uma só, e sai inteira', async () => {
    const { device, locks, answer, held } = phone()
    const screen = new ScreenLock(device)
    const asked = [screen.hold(true), screen.hold(true)]
    answer()
    await Promise.all(asked)
    expect(locks).toHaveLength(1)
    await screen.hold(true)
    expect(locks).toHaveLength(1)
    await screen.hold(false)
    expect(held()).toBe(0)
  })

  it('dispensada antes de o aparelho responder, não fica presa', async () => {
    const { device, answer, held } = phone()
    const screen = new ScreenLock(device)
    const asked = screen.hold(true)
    await screen.hold(false)
    answer()
    await asked
    expect(held()).toBe(0)
  })

  it('volta a ser pedida quando o navegador a soltou', async () => {
    const { device, locks, answer, held } = phone()
    const screen = new ScreenLock(device)
    const first = screen.hold(true)
    answer()
    await first
    locks[0].released = true
    const second = screen.hold(true)
    answer()
    await second
    expect(held()).toBe(1)
  })

  it('sem suporte ou com o pedido negado, não faz nada', async () => {
    await expect(new ScreenLock(undefined).hold(true)).resolves.toBeUndefined()
    const denied = new ScreenLock({ request: () => Promise.reject(new Error('negado')) })
    await expect(denied.hold(true)).resolves.toBeUndefined()
    await expect(denied.hold(false)).resolves.toBeUndefined()
  })
})
