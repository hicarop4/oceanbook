import * as THREE from 'three'
import { SERIF } from '../../fonts'
import { between, seeded } from '../../random'
import { fuse } from '../fuse'
import { box } from '../shapes'
import { projectUv, type Surfaces } from '../surfaces'
import { painted } from './common'

/** Romances de capa dura empilhados, com o título na lombada. */
export function bookStack(surfaces: Surfaces): THREE.Group {
  const stack = new THREE.Group()
  const random = seeded(44)
  const cloth = surfaces.get('buckram')
  const paper = new THREE.MeshStandardMaterial(surfaces.get('sheets'))
  let y = 0
  for (const [color, title] of [['#5e2430', 'Os Sertões'], ['#1f4259', 'Dom Casmurro'], ['#8f7642', 'Iracema'], ['#30503a', 'O Cortiço']]) {
    const w = between(random, 0.95, 1.25)
    const t = between(random, 0.11, 0.17)
    const d = between(random, 0.7, 0.82)
    const cover = new THREE.MeshStandardMaterial({ ...cloth, color, normalScale: new THREE.Vector2(0.9, 0.9) })
    const tile = 0.34
    const book = new THREE.Group()
    const back = new THREE.CylinderGeometry(t / 2, t / 2, w, 40, 1, false, 0, Math.PI)
    back.rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, 0.32)
    // A lombada arredondada olha para o leitor.
    back.computeBoundingBox()
    if (back.boundingBox!.max.z < 0.01) back.rotateY(Math.PI)
    projectUv(back, tile)
    const spine = new THREE.Mesh(back, cover)
    spine.position.set(0, t / 2, d / 2 - 0.012)
    spine.castShadow = spine.receiveShadow = true
    const foil = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, t * 0.62), spineTitle(title, (w * 0.9) / (t * 0.62)))
    foil.position.set(0, t / 2, d / 2 + t * 0.16 - 0.0105)
    book.add(
      box([w, 0.02, d], [0, 0.01, 0], cover, { radius: 0.007, tile }),
      box([w, 0.02, d], [0, t - 0.01, 0], cover, { radius: 0.007, tile }),
      box([w - 0.05, t - 0.038, d - 0.05], [0, t / 2, -0.012], paper, { radius: 0.004, tile: 0.12, along: 'x' }),
      spine, foil,
    )
    book.position.set(-3.55 + between(random, -0.05, 0.05), y, -2.0)
    book.rotation.y = between(random, -0.16, 0.2)
    stack.add(book)
    y += t
  }
  return fuse(stack)
}

/** Título em película dourada, com um filete de cada lado. */
function spineTitle(title: string, aspect: number): THREE.Material {
  const mask = painted(1024, Math.round(1024 / aspect), (ctx) => {
    const { width, height } = ctx.canvas
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#ffffff'
    ctx.font = `600 ${height * 0.56}px ${SERIF}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, width / 2, height * 0.54)
    for (const x of [width * 0.06, width * 0.075, width * 0.925, width * 0.94]) ctx.fillRect(x - 2, 0, 5, height)
  }, THREE.NoColorSpace)
  return new THREE.MeshStandardMaterial({ color: '#d9b565', metalness: 1, roughness: 0.36, alphaMap: mask, transparent: true, depthWrite: false })
}
