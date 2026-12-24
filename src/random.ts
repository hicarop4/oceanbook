/** Gerador determinístico: a mesma semente produz sempre a mesma cena. */
export type Random = () => number

export function seeded(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const between = (random: Random, min: number, max: number) => min + (max - min) * random()
export const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)]
