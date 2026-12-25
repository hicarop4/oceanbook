import * as THREE from 'three'

/** Óculos de leitura pousados na mesa. */
export function glasses(): THREE.Group {
  const group = new THREE.Group()
  const shell = new THREE.MeshPhysicalMaterial({ color: '#2a150b', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 })
  const lens = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transparent: true, opacity: 0.12, clearcoat: 1, depthWrite: false })
  const tube = (points: [number, number, number][], radius: number, closed = false) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed)
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, radius, 12, closed), shell)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  for (const side of [-1, 1]) {
    const rim = Array.from({ length: 16 }, (_, i): [number, number, number] => {
      const a = (i / 16) * Math.PI * 2
      return [side * 0.155 + Math.cos(a) * 0.118, 0.125 + Math.sin(a) * 0.104 + 0.008 * Math.cos(a * 2), 0]
    })
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.112, 48), lens)
    glass.scale.y = 0.9
    glass.position.set(side * 0.155, 0.125, 0)
    group.add(tube(rim, 0.0115, true), glass, tube([[side * 0.268, 0.165, 0], [side * 0.292, 0.165, -0.02], [side * 0.29, 0.155, -0.34], [side * 0.275, 0.1, -0.52], [side * 0.262, 0.02, -0.62]], 0.0095))
  }
  group.add(tube([[-0.045, 0.15, 0], [-0.02, 0.17, 0.008], [0.02, 0.17, 0.008], [0.045, 0.15, 0]], 0.01))
  return group
}
