import * as THREE from 'three'
import type { Surfaces } from '../surfaces'

export function brassMaterial(surfaces: Surfaces): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ ...surfaces.get('brass'), metalness: 1 })
}

/** Textura pintada em um canvas. */
export function painted(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = colorSpace
  texture.anisotropy = 8
  return texture
}
