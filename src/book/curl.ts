/**
 * Curva de uma folha vista de topo, da lombada (0) à borda (reach).
 *
 * A folha é uma tira que não estica: cada trecho tem um ângulo e a posição é a soma
 * dos trechos. Em repouso o ângulo segue o bloco de páginas; ao virar, a ponta sai
 * na frente e, ao pousar, fica para trás segurada pelo ar.
 */

export interface LeafShape {
  /** Distância da lombada à borda. */
  reach: number
  /** Altura da folha na lombada. */
  gutter: number
  /** Altura do bloco de páginas de cada lado. */
  left: number
  right: number
}

export interface LeafPose {
  /** 0 = repousa à direita, 1 = repousa à esquerda. */
  progress: number
  /** Flexibilidade: 0 é uma placa, 1 é papel. */
  bend: number
  /** Ondulação extra da ponta, em radianos (vento, arrasto). */
  flutter?: number
}

export interface CurlPoint {
  x: number
  y: number
  /** Ângulo da folha neste ponto; a normal é (-sen, cos). */
  angle: number
}

/** Trecho junto à lombada em que a página desce para a costura, relativo ao alcance. */
const GUTTER_RUN = 0.11
const LEAD = 0.2

export function leafProfile(shape: LeafShape, pose: LeafPose, segments: number): CurlPoint[] {
  const points: CurlPoint[] = new Array(segments + 1)
  const ds = shape.reach / segments
  let x = 0
  let y = shape.gutter
  let angle = angleAt(shape, pose, 0)
  points[0] = { x, y, angle }
  for (let i = 1; i <= segments; i++) {
    const middle = angleAt(shape, pose, (i - 0.5) / segments)
    x += Math.cos(middle) * ds
    y += Math.sin(middle) * ds
    angle = angleAt(shape, pose, i / segments)
    points[i] = { x, y, angle }
  }
  return points
}

function angleAt(shape: LeafShape, pose: LeafPose, s: number): number {
  const right = restAngle(shape.right - shape.gutter, shape.reach, s)
  const left = Math.PI - restAngle(shape.left - shape.gutter, shape.reach, s)
  const lead = LEAD * pose.bend * Math.sin(2 * Math.PI * pose.progress) * (s - 0.42) * 2
  const local = Math.min(1, Math.max(0, pose.progress + lead))
  return right + (left - right) * local + (pose.flutter ?? 0) * s * s
}

/** Inclinação de uma página em repouso: sai da costura e assenta no topo do bloco. */
function restAngle(rise: number, reach: number, s: number): number {
  const run = GUTTER_RUN * reach
  return Math.atan((rise / run) * Math.exp((-s * reach) / run))
}
