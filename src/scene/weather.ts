/** Intensidade de cada fenômeno, 0..1. O mixer manda, a cena acompanha. */
export interface Weather {
  rain: number
  storm: number
  waves: number
  birds: number
  wind: number
  fire: number
  crickets: number
  music: number
}

export const CALM: Weather = { rain: 0, storm: 0, waves: 0, birds: 0, wind: 0, fire: 0, crickets: 0, music: 0 }

/** Aproxima o tempo atual do desejado, como nuvens chegando, nunca de repente. */
export function drift(now: Weather, goal: Weather, dt: number): void {
  const pace = 1 - Math.exp(-dt * 1.1)
  for (const key of Object.keys(now) as (keyof Weather)[]) now[key] += (goal[key] - now[key]) * pace
}
