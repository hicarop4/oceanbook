import * as THREE from 'three'

export type Hour = 'manha' | 'dia' | 'tarde' | 'noite'

/** Tudo o que muda com a hora: céu, mar e as luzes do quarto. */
export interface Daylight {
  zenith: THREE.Color
  horizon: THREE.Color
  deep: THREE.Color
  shallow: THREE.Color
  sun: THREE.Color
  sunPower: number
  /** Direção do astro visto da janela. */
  sunX: number
  sunY: number
  stars: number
  /** Luz da janela que entra no quarto. */
  beam: THREE.Color
  beamPower: number
  /** Quanto dessa luz aparece no ar, em feixes. */
  haze: number
  /** Claridade geral do quarto. */
  room: THREE.Color
  roomPower: number
  /** Luz sobre a página, vinda da frente do quarto. */
  key: THREE.Color
  keyPower: number
  lamp: number
}

const c = (hex: string) => new THREE.Color(hex)

export const HOURS: Record<Hour, Daylight> = {
  manha: {
    zenith: c('#6f9fc4'), horizon: c('#ffd9b0'), deep: c('#2c6f86'), shallow: c('#a9cfc6'),
    sun: c('#ffe2b0'), sunPower: 1.1, sunX: -0.31, sunY: 0.12, stars: 0,
    beam: c('#ffd6a3'), beamPower: 2.4, haze: 0.035, room: c('#cfdde6'), roomPower: 1.15,
    key: c('#fff3e2'), keyPower: 96, lamp: 0,
  },
  dia: {
    zenith: c('#2f82c2'), horizon: c('#cfe9f2'), deep: c('#0d6480'), shallow: c('#6cc6c4'),
    sun: c('#fff8e6'), sunPower: 1.3, sunX: 0.35, sunY: 0.62, stars: 0,
    beam: c('#fff3dc'), beamPower: 3, haze: 0.012, room: c('#dfeaf0'), roomPower: 1.35,
    key: c('#ffffff'), keyPower: 96, lamp: 0,
  },
  tarde: {
    zenith: c('#4a4f86'), horizon: c('#ffab6a'), deep: c('#2d3f66'), shallow: c('#c98a80'),
    sun: c('#ffc27a'), sunPower: 1.35, sunX: 0.3, sunY: 0.052, stars: 0.1,
    beam: c('#ff9d5c'), beamPower: 2.6, haze: 0.035, room: c('#b3b4c4'), roomPower: 0.85,
    key: c('#ffeed8'), keyPower: 96, lamp: 0.55,
  },
  noite: {
    zenith: c('#050c1d'), horizon: c('#1d3757'), deep: c('#04101f'), shallow: c('#1c3a55'),
    sun: c('#dfe8f5'), sunPower: 0.55, sunX: -0.36, sunY: 0.3, stars: 1,
    beam: c('#8fb0e0'), beamPower: 0.85, haze: 0.06, room: c('#6e86ad'), roomPower: 0.3,
    key: c('#ffe2bb'), keyPower: 74, lamp: 1,
  },
}

export function cloneDaylight(from: Daylight): Daylight {
  const copy = { ...from } as Record<string, unknown>
  for (const [k, v] of Object.entries(from)) if (v instanceof THREE.Color) copy[k] = v.clone()
  return copy as unknown as Daylight
}

export function blendDaylight(out: Daylight, to: Daylight, amount: number): void {
  const a = out as unknown as Record<string, number | THREE.Color>
  const b = to as unknown as Record<string, number | THREE.Color>
  for (const key of Object.keys(a)) {
    const value = a[key]
    const goal = b[key]
    if (value instanceof THREE.Color) value.lerp(goal as THREE.Color, amount)
    else a[key] = value + ((goal as number) - value) * amount
  }
}
