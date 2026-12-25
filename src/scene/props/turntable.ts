import * as THREE from 'three'
import { SERIF } from '../../fonts'
import { seeded } from '../../random'
import { fuse } from '../fuse'
import { box, lathe, rod } from '../shapes'
import type { Surfaces } from '../surfaces'
import { brassMaterial, painted } from './common'

/** Toca-discos: gira enquanto houver música. */
export class Turntable {
  readonly group = new THREE.Group()
  private readonly record = new THREE.Group()
  private readonly arm = new THREE.Group()
  private readonly dial = new THREE.MeshBasicMaterial()
  private spin = 0

  constructor(surfaces: Surfaces) {
    const wood = new THREE.MeshPhysicalMaterial({ ...surfaces.get('walnut'), clearcoat: 0.6, clearcoatRoughness: 0.18 })
    const brass = brassMaterial(surfaces)
    const steel = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.24, metalness: 1 })
    const black = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.62 })

    this.group.add(
      box([1.42, 0.17, 1.1], [0, 0.125, 0], wood, { radius: 0.035, tile: 1.7, along: 'x' }),
      box([1.36, 0.014, 1.04], [0, 0.214, 0], black, { radius: 0.006 }),
    )
    for (const x of [-0.58, 0.58]) for (const z of [-0.42, 0.42]) {
      const foot = lathe([[0, 0], [0.062, 0], [0.066, 0.012], [0.056, 0.045], [0, 0.045]], steel)
      foot.position.set(x, 0, z)
      this.group.add(foot)
    }

    const platter = lathe([[0, 0], [0.49, 0], [0.5, 0.006], [0.5, 0.03], [0.492, 0.036], [0, 0.036]], steel, [1, 1])
    const vinyl = new THREE.MeshPhysicalMaterial({
      color: '#0a0a0b', roughness: 0.34, bumpMap: grooves(), bumpScale: 0.6, anisotropy: 0.9, anisotropyMap: radial(), clearcoat: 0.35, clearcoatRoughness: 0.12,
    })
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.47, 128), vinyl)
    disc.rotation.x = -Math.PI / 2
    disc.position.y = 0.052
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.012, 96, 1, true), new THREE.MeshStandardMaterial({ color: '#0a0a0b', roughness: 0.3 }))
    rim.position.y = 0.046
    const label = new THREE.Mesh(new THREE.CircleGeometry(0.16, 64), new THREE.MeshStandardMaterial({ map: recordLabel(), roughness: 0.75 }))
    label.rotation.x = -Math.PI / 2
    label.position.y = 0.0535
    const pin = lathe([[0.009, 0.05], [0.009, 0.082], [0.004, 0.09], [0, 0.09]], steel)
    disc.receiveShadow = label.receiveShadow = true
    this.record.add(platter, disc, rim, label, pin)
    this.record.position.set(-0.16, 0.222, 0)

    this.arm.position.set(0.52, 0.222, -0.36)
    this.arm.add(
      lathe([[0, 0], [0.085, 0], [0.088, 0.01], [0.07, 0.026], [0.042, 0.034], [0.036, 0.09], [0.028, 0.1], [0, 0.1]], steel),
      rod([0, 0.088, -0.15], [0, 0.088, 0.56], 0.0095, steel),
      rod([0, 0.088, 0.56], [-0.05, 0.074, 0.69], 0.0085, steel),
      rod([0, 0.088, -0.185], [0, 0.088, -0.095], 0.036, black),
      box([0.042, 0.018, 0.1], [-0.064, 0.068, 0.726], black, { radius: 0.006 }),
    )
    const lit = new THREE.Mesh(new THREE.CircleGeometry(0.013, 20), this.dial)
    lit.position.set(0.6, 0.125, 0.5515)
    this.group.add(this.record, this.arm, lit)
    for (const [x, r] of [[0.36, 0.035], [0.48, 0.035]]) {
      const knob = lathe([[0, 0.05], [r * 0.86, 0.05], [r, 0.044], [r, 0.004], [r * 1.08, 0]], brass, [1, 1])
      knob.rotation.x = Math.PI / 2
      knob.position.set(x, 0.125, 0.549)
      this.group.add(knob)
    }
    fuse(this.record)
    fuse(this.arm)
    fuse(this.group, this.record, this.arm)
    this.group.position.set(2.75, 0, -0.55)
    this.group.rotation.y = -0.22
  }

  update(time: number, dt: number, playing: boolean): void {
    // O prato ganha e perde rotação aos poucos, como um motor de verdade.
    this.spin += ((playing ? 3.49 : 0) - this.spin) * Math.min(1, dt * 1.6)
    this.record.rotation.y -= this.spin * dt
    const goal = playing ? -0.42 - ((time * 0.0016) % 0.24) : 0.06
    this.arm.rotation.y += (goal - this.arm.rotation.y) * Math.min(1, dt * 1.4)
    this.dial.color.setRGB(1, 0.72, 0.32).multiplyScalar(playing ? 2.4 : 0.15)
  }
}

function grooves(): THREE.Texture {
  return painted(1024, 1024, (ctx) => {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, 1024, 1024)
    const random = seeded(2)
    // Faixas do disco, separadas por anéis lisos.
    const gaps = [252, 330, 402, 455]
    for (let r = 180; r < 500; r += 1.6) {
      if (gaps.some((gap) => Math.abs(gap - r) < 5)) continue
      const v = 80 + random() * 110
      ctx.strokeStyle = `rgb(${v},${v},${v})`
      ctx.beginPath()
      ctx.arc(512, 512, r, 0, Math.PI * 2)
      ctx.stroke()
    }
  }, THREE.NoColorSpace)
}

/** Direção dos sulcos em cada ponto: é ela que abre o reflexo do vinil em leque. */
function radial(): THREE.Texture {
  const size = 256
  return painted(size, size, (ctx) => {
    const image = ctx.createImageData(size, size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const angle = Math.atan2(size / 2 - y, x - size / 2) + Math.PI / 2
        image.data.set([(Math.cos(angle) * 0.5 + 0.5) * 255, (Math.sin(angle) * 0.5 + 0.5) * 255, 255, 255], (y * size + x) * 4)
      }
    }
    ctx.putImageData(image, 0, 0)
  }, THREE.NoColorSpace)
}

function recordLabel(): THREE.Texture {
  return painted(512, 512, (ctx) => {
    ctx.fillStyle = '#d8a24a'
    ctx.fillRect(0, 0, 512, 512)
    ctx.fillStyle = '#1d4a47'
    ctx.fillRect(0, 256, 512, 256)
    ctx.fillStyle = '#f1ecd9'
    ctx.font = `600 68px ${SERIF}`
    ctx.textAlign = 'center'
    ctx.fillText('Lo-fi', 256, 184)
    ctx.fillText('Lado A', 256, 380)
  })
}
