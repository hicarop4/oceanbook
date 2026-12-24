import * as THREE from 'three'
import { seeded } from '../random'

/** Madeira com veios ao longo de X, feita uma vez e usada em toda a mobília. */
export function woodTextures(tone: [number, number, number], planks: number, seed: number) {
  const w = 1024
  const h = 512
  const noise = valueNoise(seed)
  const random = seeded(seed)
  const offsets = Array.from({ length: planks }, () => [random() * 90, random() * 90, 0.88 + random() * 0.24])
  const color = new Uint8ClampedArray(w * h * 4)
  const rough = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const at = (y / h) * planks
    const plank = Math.floor(at)
    const [ox, oy, shade] = offsets[plank]
    const seam = Math.min(1, Math.min(at - plank, plank + 1 - at) * (h / planks) * 0.45)
    for (let x = 0; x < w; x++) {
      const u = (x / w) * 7 + ox
      const v = (at - plank) * 5 + oy
      const warp = noise(u * 0.4, v * 0.8) * 1.5
      const ring = Math.abs((((v * 1.7 + warp) % 1) + 1) % 1 - 0.5) * 2
      const pore = noise(u * 9, v * 62)
      const fine = noise(u * 2.2, v * 24)
      const light = shade * (0.76 + 0.1 * ring + 0.24 * fine - 0.3 * Math.max(0, pore - 0.62)) * (0.45 + 0.55 * seam)
      const i = (y * w + x) * 4
      for (let k = 0; k < 3; k++) color[i + k] = tone[k] * light * (1 + (k === 0 ? 0.03 : -0.01) * ring)
      color[i + 3] = 255
      rough[i + 1] = 110 + 70 * (1 - ring) + 60 * Math.max(0, pore - 0.5) + 50 * (1 - seam)
      rough[i + 3] = 255
    }
  }
  const map = asTexture(color, w, h)
  map.colorSpace = THREE.SRGBColorSpace
  return { map, roughnessMap: asTexture(rough, w, h) }
}

function asTexture(pixels: Uint8ClampedArray<ArrayBuffer>, w: number, h: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, w, h), 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

export function valueNoise(seed: number): (x: number, y: number) => number {
  const random = seeded(seed)
  const table = Float32Array.from({ length: 65536 }, () => random())
  const at = (x: number, y: number) => table[((x & 255) << 8) | (y & 255)]
  return (x, y) => {
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const fx = x - ix
    const fy = y - iy
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx
    return top + (bottom - top) * sy
  }
}
