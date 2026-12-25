import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const NEEDED = ['position', 'normal', 'uv', 'uv1']

/**
 * Junta as peças paradas de `root` que usam o mesmo material em uma só, e a placa de vídeo
 * recebe um pedido em vez de dezenas. O que estiver dentro de `moving` continua solto.
 */
export function fuse<T extends THREE.Object3D>(root: T, ...moving: THREE.Object3D[]): T {
  const groups = new Map<string, THREE.Mesh[]>()
  const visit = (object: THREE.Object3D) => {
    if (moving.includes(object)) return
    if (object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh) && !object.material.transparent && object.geometry.attributes.uv1) {
      const key = `${object.material.uuid} ${object.castShadow} ${object.receiveShadow}`
      groups.set(key, [...(groups.get(key) ?? []), object])
    }
    object.children.forEach(visit)
  }
  root.updateWorldMatrix(true, true)
  root.children.forEach(visit)

  const home = root.matrixWorld.clone().invert()
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue
    const parts = meshes.map((mesh) => {
      const part = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      for (const name of Object.keys(part.attributes)) if (!NEEDED.includes(name)) part.deleteAttribute(name)
      return part.applyMatrix4(home.clone().multiply(mesh.matrixWorld))
    })
    const [{ material, castShadow, receiveShadow }] = meshes
    const whole = new THREE.Mesh(mergeGeometries(parts), material)
    Object.assign(whole, { castShadow, receiveShadow })
    for (const mesh of meshes) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    root.add(whole)
  }
  return root
}
