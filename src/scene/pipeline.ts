import * as THREE from 'three'
import { COVER, FullScreen, GRAIN } from './fullscreen'
import type { Quality } from './quality'

/** Luz que os feixes de sol usam para desenhar o ar do quarto. */
export interface Shafts {
  light: THREE.DirectionalLight
  /** Cor já multiplicada pela força. */
  color: THREE.Color
}

/** Onde a lente está focada, em distância da câmera. Fora da faixa, desfoca. */
export interface Lens {
  near: number
  far: number
}

const SPACE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDepth;
uniform mat4 uToView;
#define PI 3.14159265
vec3 viewAt(vec2 uv) {
  vec4 p = uToView * vec4(vec3(uv, textureLod(uDepth, uv, 0.0).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
${GRAIN}`

/**
 * R: quanta luz ambiente chega a cada ponto, medindo o horizonte à volta dele em fatias.
 * G: quanto de sol atravessa o ar entre a câmera e o ponto. B: distância, para o filtro.
 */
const AIR = /* glsl */ `
${SPACE}
precision highp sampler2DShadow;
uniform sampler2DShadow uSunDepth;
uniform mat4 uToWorld, uToSun;
uniform vec2 uTexel;
uniform float uScale, uSun, uTime;
const float RADIUS = 0.62;
const int SLICES = 3;
const int STEPS = 7;

vec3 facing(vec3 p) {
  vec3 l = p - viewAt(vUv - vec2(uTexel.x, 0.0)), r = viewAt(vUv + vec2(uTexel.x, 0.0)) - p;
  vec3 d = p - viewAt(vUv - vec2(0.0, uTexel.y)), u = viewAt(vUv + vec2(0.0, uTexel.y)) - p;
  return normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
}

float openness(vec3 p, float turn, float jitter) {
  vec3 n = facing(p), v = normalize(-p);
  p += n * 0.004;
  float reach = min(0.35, RADIUS * uScale / -p.z);
  vec2 shape = vec2(uTexel.x / uTexel.y, 1.0) * reach;
  float open = 0.0;
  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + turn) * PI / float(SLICES);
    vec2 way = vec2(cos(phi), sin(phi));
    vec3 flat3 = vec3(way, 0.0);
    vec3 side = flat3 - dot(flat3, v) * v;
    vec3 axis = normalize(cross(flat3, v));
    vec3 cut = n - axis * dot(n, axis);
    float size = max(length(cut), 1e-4);
    float cosine = clamp(dot(cut, v) / size, 0.0, 1.0);
    float tilt = sign(dot(side, cut)) * acos(cosine);
    for (int k = 0; k < 2; k++) {
      float hand = k == 0 ? -1.0 : 1.0;
      float lowest = cos(tilt + hand * PI * 0.5);
      float horizon = lowest;
      for (int i = 0; i < STEPS; i++) {
        float at = (float(i) + jitter) / float(STEPS);
        vec2 uv = vUv + hand * way * shape * max(at * at, 0.004);
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
        vec3 q = viewAt(uv) - p;
        float far = length(q);
        horizon = max(horizon, mix(lowest, dot(q, v) / far, clamp(1.35 - far / RADIUS, 0.0, 1.0)));
      }
      float h = tilt + clamp(hand * acos(clamp(horizon, -1.0, 1.0)) - tilt, -PI * 0.5, PI * 0.5);
      open += size * (cosine + 2.0 * h * sin(tilt) - cos(2.0 * h - tilt)) * 0.25;
    }
  }
  return clamp(open / float(SLICES), 0.0, 1.0);
}

float sunlit(vec3 p, float jitter) {
  vec3 from = (uToWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz, to = (uToWorld * vec4(p, 1.0)).xyz;
  vec3 a = (uToSun * vec4(from, 1.0)).xyz, b = (uToSun * vec4(to, 1.0)).xyz;
  float sum = 0.0;
  for (int i = 0; i < 26; i++) {
    float t = (float(i) + jitter) / 26.0;
    vec3 q = mix(a, b, t);
    vec3 w = mix(from, to, t);
    float mist = 0.72 + 0.28 * sin(w.x * 1.7 + uTime * 0.11) * sin(w.y * 2.3 - uTime * 0.07 + w.z);
    if (all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0)))) sum += texture(uSunDepth, q) * mist;
  }
  return sum / 26.0 * length(p) * 0.1;
}

void main() {
  vec3 p = viewAt(vUv);
  float a = grain(gl_FragCoord.xy), b = grain(gl_FragCoord.yx + 37.0);
  gl_FragColor = vec4(openness(p, a, b), uSun > 0.001 ? sunlit(p, a) : 0.0, -p.z, 1.0);
}`

/** Filtro que alisa o ruído sem atravessar a borda dos objetos. */
const SMOOTH = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uAir;
uniform vec2 uStep;
void main() {
  vec3 here = texture2D(uAir, vUv).rgb;
  vec2 sum = here.rg; float total = 1.0;
  for (int i = -4; i <= 4; i++) {
    if (i == 0) continue;
    vec3 there = texture2D(uAir, vUv + uStep * float(i)).rgb;
    float weight = exp(-float(i * i) * 0.09 - abs(there.b - here.b) * 14.0);
    sum += there.rg * weight; total += weight;
  }
  gl_FragColor = vec4(sum / total, here.b, 1.0);
}`

/** Metade da resolução a cada passo, com a média ponderada que evita cintilação. */
const SHRINK = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uFirst;
vec4 take(float x, float y) {
  vec3 c = min(texture2D(uFrom, vUv + vec2(x, y) * uTexel).rgb, 24.0);
  if (uFirst < 0.5) return vec4(c, 1.0);
  // Só o que passa do branco do papel vira brilho; a página não ganha névoa.
  float top = max(c.r, max(c.g, c.b));
  c *= smoothstep(0.85, 2.2, top);
  return vec4(c, 1.0) / (1.0 + top);
}
void main() {
  vec4 sum = take(0.0, 0.0) * 4.0 + take(-1.0, -1.0) + take(1.0, -1.0) + take(-1.0, 1.0) + take(1.0, 1.0);
  gl_FragColor = vec4(sum.rgb / sum.a, 1.0);
}`

const GROW = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFrom;
uniform vec2 uTexel;
void main() {
  vec3 sum = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    sum += texture2D(uFrom, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
  gl_FragColor = vec4(sum / 16.0, 1.0);
}`

/**
 * Revelação: oclusão, feixes, foco, brilho, tons, vinheta e grão. Passa adiante em `a` a marca
 * de página que o papel deixou na cena.
 */
const DEVELOP = /* glsl */ `
${SPACE}
#include <tonemapping_pars_fragment>
uniform sampler2D uColor, uAir, uGlow;
uniform vec2 uTexel, uAirSize, uFocus;
uniform vec3 uSunColor;
uniform float uAirOn, uGlowOn, uBlur, uTime;

float blurAt(float far) {
  return uBlur * (smoothstep(uFocus.y, uFocus.y * 2.1, far) + 0.8 * smoothstep(uFocus.x, uFocus.x * 0.45, far));
}

vec3 lens(vec3 sharp, float far) {
  float size = blurAt(far);
  if (size < 0.6) return sharp;
  vec3 sum = sharp; float total = 1.0;
  float turn = grain(gl_FragCoord.xy) * 6.2831853;
  for (int i = 0; i < 36; i++) {
    float r = sqrt((float(i) + 0.5) / 36.0), a = float(i) * 2.3999632 + turn;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * size * uTexel;
    // O que está em foco não espalha cor para o fundo.
    float there = blurAt(-viewAt(uv).z);
    float weight = smoothstep(0.0, 1.0, there - r * size + 1.0);
    vec3 c = min(textureLod(uColor, uv, 0.0).rgb, 14.0);
    sum += c * weight; total += weight;
  }
  return sum / total;
}

/** Amplia o mapa do ar respeitando a distância, para a sombra não vazar das bordas. */
vec2 air(float far) {
  vec2 at = vUv * uAirSize - 0.5, base = floor(at), f = at - base;
  vec2 sum = vec2(0.0); float total = 1e-4;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1);
    vec3 s = textureLod(uAir, (base + o + 0.5) / uAirSize, 0.0).rgb;
    float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * exp(-abs(s.b - far) * 10.0) + 1e-5;
    sum += s.rg * w; total += w;
  }
  return sum / total;
}

void main() {
  float far = -viewAt(vUv).z;
  vec4 seen = textureLod(uColor, vUv, 0.0);
  vec3 color = seen.rgb;
  if (uBlur > 0.0) color = lens(color, far);
  if (uAirOn > 0.0) {
    vec2 a = air(far);
    // Canto escuro puxa para a própria cor, como a luz que rebate entre as superfícies.
    vec3 tone = clamp(color / (1.0 + max(color.r, max(color.g, color.b))), 0.0, 1.0);
    vec3 open = mix(vec3(a.x), vec3(1.0), tone * 0.42 * (1.0 - a.x));
    // Onde bate luz direta forte a oclusão pesa menos.
    color *= mix(open, vec3(1.0), 0.45 * smoothstep(0.7, 2.4, dot(color, vec3(0.3, 0.5, 0.2))));
    color += uSunColor * a.y;
  }
  if (uGlowOn > 0.0) color += texture2D(uGlow, vUv).rgb * uGlowOn;
  vec2 c = vUv - 0.5;
  color *= 1.0 - 0.3 * smoothstep(0.22, 0.95, dot(c, c) * 2.0);
  gl_FragColor = sRGBTransferOETF(vec4(NeutralToneMapping(color), seen.a));
  // Grão fino: disfarça as faixas dos tons escuros.
  vec3 q = fract(vec3(gl_FragCoord.xyx) * 0.1031 + fract(uTime * 7.3));
  q += dot(q, q.yzx + 33.33);
  float speck = fract((q.x + q.y) * q.z) - 0.5;
  gl_FragColor.rgb += speck * mix(0.014, 0.005, dot(gl_FragColor.rgb, vec3(0.333)));
}`

/**
 * Acabamento: procura cada degrau que sobrou nas bordas, mede o comprimento dele e o dissolve
 * na vizinhança (a ideia do FXAA). As páginas ficam de fora, para o texto não perder nitidez.
 */
const FINISH = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uTexel;
const vec3 EYE = vec3(0.299, 0.587, 0.114);
float tone(vec2 at) { return dot(textureLod(uImage, at, 0.0).rgb, EYE); }

vec2 smoothed(float m, float n, float s, float e, float w, float range) {
  vec2 t = uTexel;
  float ne = tone(vUv + t), sw = tone(vUv - t), nw = tone(vUv + vec2(-t.x, t.y)), se = tone(vUv + vec2(t.x, -t.y));
  float lying = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e);
  float standing = abs(sw + se - 2.0 * s) + 2.0 * abs(w + e - 2.0 * m) + abs(nw + ne - 2.0 * n);
  bool level = lying >= standing;
  float a = level ? n : e, b = level ? s : w;
  bool ahead = abs(a - m) >= abs(b - m);
  vec2 across = (level ? vec2(0.0, t.y) : vec2(t.x, 0.0)) * (ahead ? 1.0 : -1.0);
  float mean = 0.5 * (m + (ahead ? a : b)), enough = 0.25 * max(abs(a - m), abs(b - m));

  // Anda pela borda para os dois lados até ela acabar.
  vec2 along = level ? vec2(t.x, 0.0) : vec2(0.0, t.y);
  vec2 p = vUv + across * 0.5 + along, q = vUv + across * 0.5 - along;
  float dp = tone(p) - mean, dq = tone(q) - mean, walked = 1.0, far = 1.0, back = 1.0;
  for (int i = 0; i < 7; i++) {
    bool more = abs(dp) < enough, less = abs(dq) < enough;
    if (!more && !less) break;
    walked = i < 4 ? 1.5 : 4.0;
    if (more) { far += walked; p += along * walked; dp = tone(p) - mean; }
    if (less) { back += walked; q -= along * walked; dq = tone(q) - mean; }
  }
  bool mine = ((far < back ? dp : dq) < 0.0) != (m < mean);
  float shift = mine ? 0.5 - min(far, back) / (far + back) : 0.0;
  // Ponto solto, sem borda comprida: mistura conforme destoa da vizinhança.
  float around = (2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0;
  float lone = smoothstep(0.0, 1.0, clamp(abs(around - m) / range, 0.0, 1.0));
  return vUv + across * max(shift, lone * lone * 0.7);
}

void main() {
  vec4 here = textureLod(uImage, vUv, 0.0);
  float m = dot(here.rgb, EYE);
  float n = tone(vUv + vec2(0.0, uTexel.y)), s = tone(vUv - vec2(0.0, uTexel.y));
  float e = tone(vUv + vec2(uTexel.x, 0.0)), w = tone(vUv - vec2(uTexel.x, 0.0));
  float top = max(m, max(max(n, s), max(e, w))), range = top - min(m, min(min(n, s), min(e, w)));
  bool page = here.a < 0.02;
  if (!page && range > max(0.03, top * 0.09)) here = textureLod(uImage, smoothed(m, n, s, e, w, range), 0.0);
  gl_FragColor = vec4(here.rgb, 1.0);
}`

const HALOS = 6

/** Desenha a cena e a revela como uma fotografia. */
export class Pipeline {
  private quality!: Quality
  private frame!: THREE.WebGLRenderTarget
  private developed!: THREE.WebGLRenderTarget
  private air: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null
  private halos: THREE.WebGLRenderTarget[] = []
  private readonly size = new THREE.Vector2(1, 1)
  private readonly screen = new FullScreen()
  private readonly passes = {
    air: pass(AIR, {
      uDepth: null, uSunDepth: null, uToView: new THREE.Matrix4(), uToWorld: new THREE.Matrix4(), uToSun: new THREE.Matrix4(),
      uTexel: new THREE.Vector2(), uScale: 1, uSun: 0, uTime: 0,
    }),
    smooth: pass(SMOOTH, { uAir: null, uStep: new THREE.Vector2() }),
    shrink: pass(SHRINK, { uFrom: null, uTexel: new THREE.Vector2(), uFirst: 0 }),
    grow: pass(GROW, { uFrom: null, uTexel: new THREE.Vector2() }, THREE.AdditiveBlending),
    develop: pass(DEVELOP, {
      uColor: null, uDepth: null, uAir: null, uGlow: null, uToView: new THREE.Matrix4(), uTexel: new THREE.Vector2(), uAirSize: new THREE.Vector2(1, 1),
      uFocus: new THREE.Vector2(1, 10), uSunColor: new THREE.Color(), uAirOn: 0, uGlowOn: 0, uBlur: 0, uTime: 0,
    }),
    finish: pass(FINISH, { uImage: null, uTexel: new THREE.Vector2() }),
  }

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  /** Tamanho em que a cena é desenhada; o acabamento a leva ao tamanho da tela. */
  resize(width: number, height: number, quality: Quality): void {
    this.dispose()
    this.quality = quality
    this.size.set(width, height)
    this.frame = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: quality.samples,
      depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
    })
    this.developed = target(width, height, THREE.UnsignedByteType)
    if (quality.air) {
      const make = () => target(width * quality.air, height * quality.air)
      this.air = [make(), make()]
    }
    if (quality.glow) {
      this.halos = Array.from({ length: HALOS }, (_, i) => target(width / 2 ** (i + 1), height / 2 ** (i + 1)))
    }
  }

  /** Pede a compilação de tudo, já com o que a cena precisa. Exige `resize` antes. */
  compile(scene: THREE.Scene, camera: THREE.Camera): void {
    const { renderer, screen, passes } = this
    renderer.setRenderTarget(this.frame)
    renderer.compile(scene, camera)
    renderer.setRenderTarget(null)
    for (const material of Object.values(passes)) screen.compile(renderer, material, material === passes.finish ? null : this.developed)
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number, { light, color }: Shafts, lens: Lens): void {
    const { renderer, passes, size } = this
    renderer.setRenderTarget(this.frame)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)

    const develop = passes.develop.uniforms
    const depth = this.frame.depthTexture
    if (this.air) {
      const [now, spare] = this.air
      const u = passes.air.uniforms
      u.uDepth.value = depth
      u.uToView.value.copy(camera.projectionMatrixInverse)
      u.uToWorld.value.copy(camera.matrixWorld)
      u.uToSun.value.copy(light.shadow.matrix)
      u.uSunDepth.value = light.shadow.map?.depthTexture ?? null
      u.uSun.value = light.shadow.map ? Math.max(color.r, color.g, color.b) : 0
      u.uTexel.value.set(1 / now.width, 1 / now.height)
      u.uScale.value = camera.projectionMatrix.elements[5] / 2
      u.uTime.value = time
      this.draw(passes.air, now)
      const smooth = passes.smooth.uniforms
      for (const [from, to, x, y] of [[now, spare, 1, 0], [spare, now, 0, 1]] as const) {
        smooth.uAir.value = from.texture
        smooth.uStep.value.set(x / now.width, y / now.height)
        this.draw(passes.smooth, to)
      }
      develop.uAir.value = now.texture
      develop.uAirSize.value.set(now.width, now.height)
    }
    if (this.halos.length) this.glow()

    develop.uColor.value = this.frame.texture
    develop.uDepth.value = depth
    develop.uToView.value.copy(camera.projectionMatrixInverse)
    develop.uTexel.value.set(1 / size.x, 1 / size.y)
    develop.uFocus.value.set(lens.near, lens.far)
    develop.uSunColor.value.copy(color)
    develop.uAirOn.value = this.air ? 1 : 0
    develop.uGlowOn.value = this.halos.length ? 0.16 : 0
    develop.uGlow.value = this.halos[0]?.texture ?? null
    develop.uBlur.value = this.quality.lens ? size.y * 0.0026 : 0
    develop.uTime.value = time
    this.draw(passes.develop, this.developed)
    passes.finish.uniforms.uImage.value = this.developed.texture
    passes.finish.uniforms.uTexel.value.set(1 / size.x, 1 / size.y)
    this.draw(passes.finish, null)
  }

  /** Halo em várias larguras: encolhe a imagem passo a passo e a soma de volta, cada vez mais suave. */
  private glow(): void {
    const { shrink, grow } = this.passes
    let from: THREE.WebGLRenderTarget = this.frame
    this.halos.forEach((to, i) => {
      shrink.uniforms.uFrom.value = from.texture
      shrink.uniforms.uTexel.value.set(1 / from.width, 1 / from.height)
      shrink.uniforms.uFirst.value = i === 0 ? 1 : 0
      this.draw(shrink, to)
      from = to
    })
    for (let i = this.halos.length - 1; i > 0; i--) {
      grow.uniforms.uFrom.value = this.halos[i].texture
      grow.uniforms.uTexel.value.set(1 / this.halos[i].width, 1 / this.halos[i].height)
      this.draw(grow, this.halos[i - 1], false)
    }
  }

  private draw(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, clear = true): void {
    this.screen.draw(this.renderer, material, to, clear)
  }

  private dispose(): void {
    this.frame?.depthTexture?.dispose()
    this.frame?.dispose()
    this.developed?.dispose()
    for (const old of [...(this.air ?? []), ...this.halos]) old.dispose()
    this.air = null
    this.halos = []
  }
}

function pass(fragmentShader: string, values: Record<string, unknown>, blending: THREE.Blending = THREE.NoBlending): THREE.ShaderMaterial {
  const uniforms = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]))
  return new THREE.ShaderMaterial({ vertexShader: COVER, fragmentShader, uniforms, blending, depthTest: false, depthWrite: false })
}

function target(width: number, height: number, type: THREE.TextureDataType = THREE.HalfFloatType): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), { type, depthBuffer: false })
}
