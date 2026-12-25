import * as THREE from 'three'
import { compiled } from './compile'
import { COVER, FullScreen } from './fullscreen'

/**
 * Cor, relevo e aspereza de um material, prontos para um `MeshStandardMaterial`.
 * São lidos pelas coordenadas `uv1`, em tamanho real; `uv` fica livre para imagens.
 */
export interface Surface {
  map: THREE.Texture
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture
}

interface Recipe {
  /** Corpo de `void surface(vec2 uv, out vec3 albedo, out float height, out float rough)`. */
  glsl: string
  /** Altura do relevo em relação ao lado do ladrilho. */
  relief: number
  /** Lado da textura, em pixels, na qualidade máxima. */
  size: number
}

const COMMON = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uTexel;
uniform float uRelief;
uniform int uOutput;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 hash3(vec2 p) { return vec3(hash(p), hash(p + 17.31), hash(p + 71.97)); }

// Ruído que se repete a cada 'period' casas: o ladrilho não tem emenda.
float noise(vec2 p, vec2 period) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, period), b = mod(i + 1.0, period);
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
}
float fbm(vec2 uv, vec2 cells, int octaves) {
  float sum = 0.0, weight = 0.5, total = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    sum += weight * noise(uv * cells + float(i) * 13.0, cells);
    total += weight;
    weight *= 0.5;
    cells *= 2.0;
  }
  return sum / total;
}
// Riscos finos e retos em várias direções, como os de anos de uso.
float scratches(vec2 uv, float cells, float seed) {
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i) + seed;
    vec2 dir = floor(vec2(3.0 + 4.0 * hash(vec2(k, 1.0)), 2.0 + 5.0 * hash(vec2(k, 2.0))));
    float across = dot(uv, dir) * cells;
    float along = dot(uv, vec2(-dir.y, dir.x));
    float line = smoothstep(0.035, 0.0, abs(fract(across) - 0.5));
    sum += line * smoothstep(0.72, 0.8, noise(vec2(floor(across), along * 6.0 + k * 7.0), vec2(4096.0)));
  }
  return min(1.0, sum);
}`

const MAIN = /* glsl */ `
void main() {
  vec3 albedo; float height, rough;
  surface(vUv, albedo, height, rough);
  if (uOutput == 0) { gl_FragColor = vec4(max(albedo, 0.0), 1.0); return; }
  if (uOutput == 2) { gl_FragColor = vec4(1.0, clamp(rough, 0.04, 1.0), 0.0, 1.0); return; }
  vec3 skip; float right, up, ignore;
  surface(vUv + vec2(uTexel.x, 0.0), skip, right, ignore);
  surface(vUv + vec2(0.0, uTexel.y), skip, up, ignore);
  vec3 n = normalize(vec3((height - right) * uRelief / uTexel.x, (height - up) * uRelief / uTexel.y, 1.0));
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}`

/**
 * Tábuas cortadas de um tronco: os anéis de crescimento, vistos em corte, formam os
 * arcos e listras do veio; os poros seguem a fibra e o verniz se acomoda neles.
 */
const wood = (light: string, dark: string, { planks, rings, gloss }: { planks: number; rings: number; gloss: number }) => /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float row = uv.y * ${planks.toFixed(1)};
  float id = mod(floor(row), ${planks.toFixed(1)});
  float v = fract(row);
  vec3 h = hash3(vec2(id + 3.0, 9.0));
  float along = uv.x + h.x;
  float bend = fbm(vec2(along, v * 0.18 + id * 0.31), vec2(3.0, 7.0), 3) - 0.5;
  float across = (v - 0.5) / ${planks.toFixed(1)} * 5.0;
  float pith = (h.y - 0.5) * 1.3 + bend * 0.7;
  float cut = 0.1 + 0.5 * h.z + 0.42 * (noise(vec2(along * 2.0, id * 3.0 + 0.5), vec2(2.0, 64.0)) - 0.3);
  float radius = length(vec2(across - pith, cut));
  radius += (fbm(vec2(along, v * 0.5 + id * 0.17), vec2(9.0, 24.0), 4) - 0.5) * 0.055;
  float count = radius * ${rings.toFixed(1)};
  float ring = fract(count);
  float strength = 0.45 + 0.55 * hash(vec2(floor(count), id));
  float late = smoothstep(0.25, 0.86, ring) * (1.0 - smoothstep(0.9, 1.0, ring)) * strength;

  float fibre = fbm(vec2(along, v + id * 0.37), vec2(26.0, ${(planks * 210).toFixed(1)}), 3);
  float lane = (v + id) * ${(1250 / planks).toFixed(1)};
  float vessel = noise(vec2(along * 150.0 + hash(vec2(floor(lane), 2.0)) * 150.0, floor(lane)), vec2(150.0, 65536.0));
  float pore = smoothstep(0.74, 0.86, vessel) * smoothstep(0.5, 0.15, abs(fract(lane) - 0.5)) * (1.0 - 0.8 * late);
  float tone = fbm(vec2(along, v * 0.4 + id * 0.7), vec2(4.0, 9.0), 4);

  vec3 bright = ${light}, deep = ${dark};
  albedo = mix(bright, deep, clamp(late * 0.62 + (fibre - 0.5) * 0.55 + (tone - 0.5) * 0.5, 0.0, 1.0));
  albedo *= 0.86 + 0.28 * h.x;
  albedo *= 1.0 - 0.5 * pore;

  float edge = min(v, 1.0 - v) * ${(5 / planks).toFixed(3)};
  float gap = ${planks > 1 ? 'smoothstep(0.012, 0.003, edge)' : '0.0'};
  float bevel = ${planks > 1 ? 'smoothstep(0.03, 0.008, edge)' : '0.0'};
  albedo *= 1.0 - 0.82 * gap;
  float wear = scratches(uv, 3.0, 2.0);
  height = 0.5 - pore * 0.16 + (fibre - 0.5) * 0.1 - late * 0.05 - bevel * 0.35 - gap * 1.6 - wear * 0.04;
  float touch = fbm(uv, vec2(5.0), 5);
  rough = ${gloss.toFixed(3)} + pore * 0.3 + (1.0 - late) * 0.05 + (touch - 0.5) * 0.3 + gap * 0.4 + wear * 0.12;
}`

/** Trama de fios: `slub` engrossa alguns, como no linho de verdade. */
const weave = (threads: number, slub: number, contrast: number) => /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  const float N = ${threads.toFixed(1)};
  vec2 drift = vec2(noise(uv * vec2(7.0, N), vec2(7.0, N)), noise(uv * vec2(N, 7.0), vec2(N, 7.0))) - 0.5;
  vec2 p = uv * N + drift.yx * 0.5;
  vec2 cell = floor(p), f = fract(p) - 0.5;
  vec2 thick = vec2(
    0.8 + ${slub.toFixed(2)} * (noise(vec2(cell.x, uv.y * 9.0), vec2(N, 9.0)) - 0.4),
    0.8 + ${slub.toFixed(2)} * (noise(vec2(uv.x * 9.0, cell.y), vec2(9.0, N)) - 0.4));
  float over = mod(cell.x + cell.y, 2.0);
  vec2 bulge = f * 2.0 / thick;
  bulge *= bulge;
  float warp = sqrt(max(0.0, 1.0 - bulge.x)) * (over > 0.5 ? cos(f.y * 3.1416) : 0.25);
  float weft = sqrt(max(0.0, 1.0 - bulge.y)) * (over > 0.5 ? 0.25 : cos(f.x * 3.1416));
  height = max(warp, weft);
  float fibre = noise(uv * vec2(N * 5.0, N * 5.0), vec2(N * 5.0));
  float tint = noise(vec2(cell.x, 3.0), vec2(N)) * 0.5 + noise(vec2(5.0, cell.y), vec2(N)) * 0.5;
  albedo = vec3(mix(1.0 - ${contrast.toFixed(2)}, 1.0, height) * (0.9 + 0.14 * fibre) * (0.88 + 0.22 * tint));
  rough = 0.95 - 0.12 * height;
}`

const RECIPES = {
  oak: { glsl: wood('vec3(0.46, 0.262, 0.128)', 'vec3(0.168, 0.078, 0.032)', { planks: 5, rings: 17, gloss: 0.34 }), relief: 0.0021, size: 4096 },
  walnut: { glsl: wood('vec3(0.205, 0.108, 0.056)', 'vec3(0.052, 0.024, 0.013)', { planks: 1, rings: 9, gloss: 0.36 }), relief: 0.0016, size: 2048 },
  linen: { glsl: weave(96, 0.7, 0.42), relief: 0.006, size: 1024 },
  buckram: { glsl: weave(128, 0.25, 0.3), relief: 0.0035, size: 1024 },
  plaster: {
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float wide = fbm(uv, vec2(4.0), 4), fine = fbm(uv + 0.31, vec2(46.0), 4);
  float trowel = fbm(uv + vec2(fbm(uv, vec2(3.0), 3) * 0.2, 0.0), vec2(6.0, 22.0), 4);
  height = wide * 0.4 + fine * 0.22 + trowel * 0.3;
  albedo = vec3(0.9 + 0.12 * wide - 0.08 * fine);
  rough = 0.86 + 0.12 * fine;
}`,
    relief: 0.008,
    size: 1024,
  },
  paint: {
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float brush = fbm(uv, vec2(5.0, 190.0), 3), wide = fbm(uv, vec2(5.0), 4);
  float chip = smoothstep(0.80, 0.83, fbm(uv + 0.4, vec2(24.0), 4));
  height = brush * 0.3 + wide * 0.15 - chip * 0.5;
  albedo = mix(vec3(0.92 + 0.1 * wide), vec3(2.2, 1.7, 1.35), chip * 0.5);
  rough = 0.36 + 0.22 * brush + 0.16 * wide + chip * 0.4;
}`,
    relief: 0.0022,
    size: 1024,
  },
  brass: {
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float patina = fbm(uv, vec2(5.0), 6), lathe = noise(uv * vec2(3.0, 420.0), vec2(3.0, 420.0));
  float finger = smoothstep(0.52, 0.72, fbm(uv + 0.6, vec2(7.0), 5));
  float wear = scratches(uv, 5.0, 6.0);
  height = lathe * 0.12 + patina * 0.1 - wear * 0.15;
  albedo = mix(vec3(0.83, 0.62, 0.3), vec3(0.5, 0.33, 0.15), smoothstep(0.45, 0.8, patina) * 0.75);
  rough = 0.17 + 0.1 * lathe + finger * 0.16 + smoothstep(0.5, 0.85, patina) * 0.24 + wear * 0.1;
}`,
    relief: 0.0008,
    size: 1024,
  },
  ceramic: {
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float glaze = fbm(uv, vec2(6.0), 4);
  vec2 p = uv * 46.0; vec2 id = mod(floor(p), 46.0); vec3 h = hash3(id + 5.0);
  float speck = smoothstep(0.16 * h.z, 0.05 * h.z, length(fract(p) - 0.25 - h.xy * 0.5)) * step(0.5, hash(id));
  height = glaze * 0.5 + speck * 0.05;
  albedo = mix(vec3(0.79, 0.755, 0.66) * (0.93 + 0.12 * glaze), vec3(0.2, 0.12, 0.07), speck * 0.75);
  rough = 0.2 + 0.12 * glaze;
}`,
    relief: 0.012,
    size: 1024,
  },
  leaf: {
    // Ao longo de U a largura da folha, com a nervura central em 0,5; ao longo de V o comprimento.
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float side = abs(uv.x - 0.5) * 2.0;
  float rib = smoothstep(0.055, 0.0, side);
  float slant = uv.y * 15.0 - side * 3.4 + step(0.5, uv.x) * 0.5;
  float vein = smoothstep(0.09, 0.0, abs(fract(slant) - 0.5)) * (1.0 - side * 0.7) * step(0.04, side);
  float net = fbm(uv, vec2(18.0, 60.0), 4);
  float spots = fbm(uv + 0.2, vec2(4.0, 9.0), 4);
  height = 0.5 - rib * 0.6 - vein * 0.25 + (1.0 - abs(fract(slant) - 0.5) * 2.0) * -0.12 + net * 0.12;
  albedo = mix(vec3(0.72 + 0.5 * net * spots), vec3(1.65, 1.6, 1.05), max(rib * 0.6, vein * 0.4));
  albedo *= 1.0 - 0.25 * smoothstep(0.85, 1.0, side);
  rough = 0.34 + 0.2 * net + vein * 0.1;
}`,
    relief: 0.02,
    size: 1024,
  },
  paper: {
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float felt = fbm(uv + (fbm(uv, vec2(11.0), 3) - 0.5) * 0.06, vec2(37.0), 6), fibre = 0.0;
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    vec2 stretch = i < 2 ? vec2(22.0 + k * 9.0, 150.0) : vec2(150.0, 20.0 + k * 9.0);
    fibre = max(fibre, smoothstep(0.62, 0.9, noise(uv * stretch + k * 5.0, stretch)));
  }
  height = felt * 0.95 + fibre * 0.1;
  albedo = vec3(1.0);
  rough = 0.86;
}`,
    relief: 0.0026,
    size: 1024,
  },
  // O corte do miolo: U acompanha a folha, V empilha 96 delas.
  sheets: {
    glsl: /* glsl */ `
void surface(vec2 uv, out vec3 albedo, out float height, out float rough) {
  float wave = (noise(uv * vec2(6.0, 12.0), vec2(6.0, 12.0)) - 0.5) * 0.7;
  float at = uv.y * 96.0 + wave;
  float id = mod(floor(at), 96.0);
  float f = abs(fract(at) - 0.5) * 2.0;
  float tone = hash(vec2(id, 4.0));
  height = (1.0 - smoothstep(0.55, 1.0, f)) * (0.55 + 0.45 * hash(vec2(id, 8.0)));
  albedo = mix(vec3(0.42, 0.36, 0.27), vec3(0.86, 0.81, 0.7), height * (0.75 + 0.25 * tone));
  albedo *= 0.93 + 0.1 * noise(uv * vec2(40.0, 24.0), vec2(40.0, 24.0));
  rough = 0.94;
}`,
    relief: 0.004,
    size: 1024,
  },
} satisfies Record<string, Recipe>

export type SurfaceName = keyof typeof RECIPES

interface Painting {
  surface: Surface
  size: number
  layers: THREE.WebGLRenderTarget[]
  material: THREE.ShaderMaterial
}

/** Desenha os materiais na placa de vídeo, em vez de baixá-los prontos. */
export class Surfaces {
  private readonly made = new Map<SurfaceName, Painting>()
  private readonly screen = new FullScreen()
  private painted = false

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    /** Fração da resolução cheia. */
    private detail: number,
  ) {}

  /** A textura já pode ir para os objetos; a imagem dela chega em `paint`. */
  get(name: SurfaceName): Surface {
    let made = this.made.get(name)
    if (!made) {
      made = this.prepare(RECIPES[name])
      this.made.set(name, made)
      if (this.painted) this.draw(made)
    }
    return made.surface
  }

  /** Desenha tudo o que foi pedido até aqui, sem travar a página enquanto compila. */
  async paint(onStep: (fraction: number) => void): Promise<void> {
    for (const { material, layers } of this.made.values()) this.screen.compile(this.renderer, material, layers[0])
    await compiled(this.renderer, onStep)
    this.restore()
    this.painted = true
  }

  /** O navegador pode tomar de volta a memória de vídeo; aqui tudo é desenhado outra vez. */
  restore(): void {
    for (const made of this.made.values()) this.draw(made)
  }

  set resolution(detail: number) {
    if (detail === this.detail) return
    this.detail = detail
    for (const { size, layers } of this.made.values()) {
      this.sides(size).forEach((side, i) => layers[i].setSize(side, side))
    }
    if (this.painted) this.restore()
  }

  /** Cor, relevo e aspereza; a aspereza varia pouco e fica com metade do tamanho. */
  private sides(size: number): [number, number, number] {
    const side = Math.min(size * this.detail, this.renderer.capabilities.maxTextureSize)
    return [side, side, side / 2]
  }

  private prepare({ glsl, relief, size }: Recipe): Painting {
    const spaces = [THREE.SRGBColorSpace, THREE.NoColorSpace, THREE.NoColorSpace]
    const layers = this.sides(size).map((side, i) => {
      const target = new THREE.WebGLRenderTarget(side, side, {
        colorSpace: spaces[i],
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        anisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      })
      target.texture.channel = 1
      return target
    })
    const material = new THREE.ShaderMaterial({
      vertexShader: COVER,
      fragmentShader: COMMON + glsl + MAIN,
      depthTest: false,
      uniforms: { uTexel: { value: new THREE.Vector2() }, uRelief: { value: relief }, uOutput: { value: 0 } },
    })
    const [map, normalMap, roughnessMap] = layers.map((target) => target.texture)
    return { surface: { map, normalMap, roughnessMap }, size, layers, material }
  }

  private draw({ layers, material }: Painting): void {
    layers.forEach((target, output) => {
      material.uniforms.uOutput.value = output
      material.uniforms.uTexel.value.setScalar(1 / target.width)
      this.screen.draw(this.renderer, material, target)
    })
  }
}

/** Mede a peça para o material sair em tamanho real: `tile` é o lado do ladrilho e `along` o eixo do veio. */
export function projectUv(geometry: THREE.BufferGeometry, tile: number, along: 'x' | 'y' | 'z' = 'x', shift = 0): void {
  const { position, normal } = geometry.attributes
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  const axes = ['x', 'y', 'z'] as const
  const at = new THREE.Vector3()
  const facing = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i)
    facing.fromBufferAttribute(normal, i)
    const out = axes.reduce((best, axis) => (Math.abs(facing[axis]) > Math.abs(facing[best]) ? axis : best))
    const flat = axes.filter((axis) => axis !== out)
    const u = flat.includes(along) ? along : flat[0]
    const v = flat.find((axis) => axis !== u)!
    uv.setXY(i, at[u] / tile + shift, at[v] / tile + shift * 1.7)
  }
  geometry.setAttribute('uv1', uv)
}

/** Aproveita as coordenadas da própria peça, repetidas `x` por `y` vezes. */
export function repeatUv(geometry: THREE.BufferGeometry, x: number, y: number): void {
  const uv = geometry.attributes.uv.clone() as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * x, uv.getY(i) * y)
  geometry.setAttribute('uv1', uv)
}
