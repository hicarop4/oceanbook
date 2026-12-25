import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { projectUv, repeatUv } from './surfaces'

type Vec = [number, number, number]

export interface BoxFinish {
  radius?: number
  /** Lado do ladrilho do material, em unidades da cena. */
  tile?: number
  /** Direção do veio. */
  along?: 'x' | 'y' | 'z'
  shift?: number
}

/** Caixa de cantos arredondados, com o material em tamanho real. */
export function box(size: Vec, at: Vec, material: THREE.Material, { radius = 0.02, tile = 1, along, shift }: BoxFinish = {}): THREE.Mesh {
  const geometry = new RoundedBoxGeometry(...size, 4, Math.min(radius, Math.min(...size) * 0.45))
  const longest = size.indexOf(Math.max(...size))
  projectUv(geometry, tile, along ?? (['x', 'y', 'z'] as const)[longest], shift)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...at)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** Peça torneada a partir do perfil `[raio, altura]`; os cantos vivos ganham um leve arredondado. */
export function lathe(profile: [number, number][], material: THREE.Material, repeat: [number, number] = [2, 1]): THREE.Mesh {
  const points: THREE.Vector2[] = []
  profile.forEach(([x, y], i) => {
    const before = profile[i - 1]
    const after = profile[i + 1]
    if (!before || !after) return points.push(new THREE.Vector2(x, y))
    const near = (to: [number, number]) => {
      const length = Math.hypot(to[0] - x, to[1] - y)
      const step = Math.min(0.012, length * 0.35) / length
      return [x + (to[0] - x) * step, y + (to[1] - y) * step]
    }
    const [ax, ay] = near(before)
    const [bx, by] = near(after)
    for (const t of [0, 0.5, 1]) {
      points.push(new THREE.Vector2((1 - t) ** 2 * ax + 2 * t * (1 - t) * x + t * t * bx, (1 - t) ** 2 * ay + 2 * t * (1 - t) * y + t * t * by))
    }
  })
  const geometry = new THREE.LatheGeometry(points, 72)
  repeatUv(geometry, ...repeat)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/** Haste cilíndrica entre dois pontos. */
export function rod(from: Vec, to: Vec, radius: number, material: THREE.Material): THREE.Mesh {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const geometry = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 20)
  repeatUv(geometry, 1, 2)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.copy(a).lerp(b, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize())
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
