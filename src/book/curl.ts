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

/** Folga entre duas folhas empilhadas. */
const GAP = 0.0028

/**
 * Quanto cada ponto da folha já virou, da lombada à borda: 0 deitado à direita, 1 à esquerda.
 * Tem duas amostras por trecho, a do começo e a do meio.
 */
export type Fold = Float32Array

export function foldLeaf(pose: LeafPose, segments: number): Fold {
  const fold = new Float32Array(segments * 2 + 1)
  const lead = LEAD * pose.bend * Math.sin(2 * Math.PI * pose.progress) * 2
  const flutter = (pose.flutter ?? 0) / Math.PI
  for (let i = 0; i < fold.length; i++) {
    const s = i / (fold.length - 1)
    fold[i] = Math.min(1, Math.max(0, pose.progress + lead * (s - 0.42) + flutter * s * s))
  }
  return fold
}

/**
 * Impede que folhas vizinhas se atravessem. Recebe a pilha da esquerda para a direita, com as páginas em
 * repouso nas pontas: nenhum ponto pode ter virado mais que o mesmo ponto da folha à sua esquerda, nem
 * menos que o da folha à sua direita.
 */
export function stackFolds(folds: Fold[]): void {
  for (let k = 1; k < folds.length; k++) {
    for (let i = 0; i < folds[k].length; i++) folds[k][i] = Math.min(folds[k][i], folds[k - 1][i])
  }
}

/** Quantas folhas soltas há sob esta quando ela deita de cada lado, contando com ela. */
export interface Layer {
  right: number
  left: number
}

export function leafProfile(shape: LeafShape, fold: Fold, layer: Layer = { right: 0, left: 0 }): CurlPoint[] {
  const segments = (fold.length - 1) / 2
  const points: CurlPoint[] = new Array(segments + 1)
  const ds = shape.reach / segments
  let x = 0
  let y = shape.gutter
  for (let i = 0; i <= segments; i++) {
    if (i > 0) {
      const middle = angleAt(shape, fold[i * 2 - 1], (i - 0.5) / segments)
      x += Math.cos(middle) * ds
      y += Math.sin(middle) * ds
    }
    const turned = fold[i * 2]
    const angle = angleAt(shape, turned, i / segments)
    const lift = GAP * (layer.right * (1 - turned) - layer.left * turned)
    points[i] = { x: x - Math.sin(angle) * lift, y: y + Math.cos(angle) * lift, angle }
  }
  return points
}

function angleAt(shape: LeafShape, turned: number, s: number): number {
  const right = restAngle(shape.right - shape.gutter, shape.reach, s)
  const left = Math.PI - restAngle(shape.left - shape.gutter, shape.reach, s)
  return right + (left - right) * turned
}

/** Inclinação de uma página em repouso: sai da costura e assenta no topo do bloco. */
function restAngle(rise: number, reach: number, s: number): number {
  const run = GUTTER_RUN * reach
  return Math.atan((rise / run) * Math.exp((-s * reach) / run))
}
