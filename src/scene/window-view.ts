import * as THREE from 'three'
import type { Daylight } from './daylight'
import type { Weather } from './weather'

/** Vão da janela no plano da parede do fundo. */
export interface Opening {
  x: number
  y: number
  width: number
  height: number
  z: number
}

const NOISE = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 hash3(vec2 p) { return vec3(hash(p), hash(p + 17.3), hash(p + 71.9)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}`

const FULLSCREEN = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

const OUTSIDE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime, uRain, uStorm, uWaves, uBirds, uStars, uSunPower, uFlash, uBolt, uPlane;
uniform vec3 uEye, uZenith, uHorizon, uDeep, uShallow, uSun, uSunDir;
uniform vec4 uRect;
${NOISE}

const float SEA = 9.0;

vec3 airlight(vec3 dir) {
  float h = max(dir.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, 1.0 - exp(-h * 5.5));
  float toSun = max(dot(dir, uSunDir), 0.0);
  col += uSun * uSunPower * (0.28 * pow(toSun, 9.0) + 0.5 * pow(toSun, 90.0)) * (1.0 - 0.8 * uRain);
  return col;
}

vec3 sky(vec3 dir) {
  vec3 col = airlight(dir);
  vec2 polar = vec2(dir.x / max(-dir.z, 0.15), dir.y);
  float gray = clamp(uRain * 0.85 + uStorm * 0.5, 0.0, 1.0);

  vec2 grid = polar * vec2(150.0, 160.0);
  vec3 star = hash3(floor(grid));
  float spark = smoothstep(0.24, 0.02, length(fract(grid) - 0.25 - star.xy * 0.5)) * step(0.955, star.z) * (0.25 + star.x * star.x * 1.1);
  col += vec3(0.8, 0.9, 1.0) * spark * uStars * (0.55 + 0.45 * sin(uTime * (1.0 + star.x * 3.0) + star.y * 40.0)) * (1.0 - gray);

  float disk = smoothstep(0.99925, 0.99955, dot(dir, uSunDir));
  col += uSun * uSunPower * disk * 4.0 * (1.0 - gray * 0.95);

  vec2 p = vec2(polar.x * 1.7 + uTime * 0.006, polar.y * 8.0);
  float mass = fbm(p + fbm(p * 1.7 + uTime * 0.004) * 0.7);
  float cover = smoothstep(mix(0.5, 0.18, gray), mix(0.85, 0.55, gray), mass);
  float lit = pow(max(dot(dir, uSunDir), 0.0), 5.0);
  vec3 cloud = mix(uHorizon * 0.95 + 0.05, uZenith * 0.7 + uHorizon * 0.35, smoothstep(0.35, 0.9, mass));
  cloud += uSun * lit * 0.45 * uSunPower;
  cloud = mix(cloud, vec3(dot(cloud, vec3(0.3, 0.5, 0.2))) * vec3(0.62, 0.7, 0.78), gray);
  col = mix(col, cloud, cover * mix(0.6, 0.96, gray) * smoothstep(-0.01, 0.05, dir.y));

  // Relâmpago: clarão nas nuvens e o raio.
  col += vec3(0.62, 0.7, 1.0) * uFlash * (0.35 + mass);
  float path = uBolt + (noise(vec2(dir.y * 26.0, uBolt * 40.0)) - 0.5) * 0.12 + (noise(vec2(dir.y * 110.0, uBolt * 90.0)) - 0.5) * 0.03;
  float d = abs(polar.x - path);
  col += vec3(0.8, 0.86, 1.0) * uFlash * uFlash * (0.0022 / (d + 0.0007)) * smoothstep(0.5, 0.3, dir.y);
  return col;
}

// Soma de ondas com crista fina: devolve inclinação (xy) e altura (z).
vec3 swell(vec2 p, float far, float force) {
  vec3 sum = vec3(0.0);
  float f = 0.16, a = 1.0, angle = 1.25;
  for (int i = 0; i < 7; i++) {
    vec2 d = vec2(cos(angle), sin(angle));
    float phase = dot(p, d) * f + uTime * sqrt(9.8 * f) * 0.55 + float(i) * 2.1 + noise(p * f * 0.6) * 2.2;
    float crest = exp(sin(phase) - 1.0);
    float keep = exp(-far * f * 0.012);
    sum.xy += d * cos(phase) * crest * a * f * keep;
    sum.z += crest * a * keep;
    f *= 1.72; a *= 0.6; angle += 1.7;
  }
  return sum * vec3(vec2(force), 1.0);
}

vec3 sea(vec3 dir) {
  float far = SEA / max(-dir.y, 0.0025);
  vec2 p = uEye.xz + dir.xz * far;
  float force = 0.5 + uWaves * 1.5 + uStorm * 0.5;
  vec3 wave = swell(p, far, force);
  vec3 n = normalize(vec3(-wave.x, 1.0, -wave.y));
  float facing = max(dot(n, -dir), 0.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
  vec3 bounce = reflect(dir, n);
  bounce.y = abs(bounce.y);
  vec3 mirrored = airlight(normalize(bounce));
  float gray = clamp(uRain * 0.85 + uStorm * 0.5, 0.0, 1.0);
  mirrored = mix(mirrored, vec3(dot(mirrored, vec3(0.33))) * vec3(0.6, 0.68, 0.76), gray);
  float light = 0.25 + 0.75 * clamp(dot(uHorizon, vec3(0.4)), 0.0, 1.0);
  vec3 body = mix(uDeep, uShallow, clamp(0.1 + wave.z * 0.2 + 18.0 / far, 0.0, 0.8)) * light;
  body = mix(body, vec3(dot(body, vec3(0.33))) * vec3(0.8, 0.95, 1.0), gray * 0.6);
  vec3 col = mix(body, mirrored, clamp(fresnel, 0.0, 0.85));

  float glitter = pow(max(dot(normalize(bounce), uSunDir), 0.0), 240.0);
  col += uSun * uSunPower * glitter * 3.2 * (1.0 - gray);

  // Carneirinhos no mar aberto e linhas de arrebentação perto da praia.
  float froth = fbm(p * 0.9 + uTime * 0.25);
  float caps = smoothstep(1.55 - uWaves * 0.35, 2.1, wave.z) * smoothstep(0.45, 0.7, froth) * uWaves;
  float line = p.y * 0.19 - uTime * 0.42 + noise(vec2(p.x * 0.07, uTime * 0.06)) * 3.5;
  float surf = pow(0.5 + 0.5 * sin(line), 9.0) * smoothstep(75.0, 34.0, far) * smoothstep(0.3, 0.62, froth);
  float foam = clamp(caps * exp(-far * 0.008) + surf * (0.18 + uWaves * 0.95), 0.0, 1.0);
  col = mix(col, (uHorizon * 0.5 + 0.5) * (0.25 + 0.75 * light), foam * 0.85);
  col += vec3(0.5, 0.6, 0.9) * uFlash * 0.35 * (0.3 + fresnel);
  return mix(col, airlight(normalize(vec3(dir.x, 0.004, dir.z))) * mix(1.0, 0.6, gray), 1.0 - exp(-far * 0.0011));
}

// Costão com farol, à esquerda.
vec4 headland(vec2 at) {
  float span = smoothstep(-0.3, -0.52, at.x);
  float ridge = span * (0.03 + 0.028 * noise(vec2(at.x * 9.0, 3.0)) + 0.008 * noise(vec2(at.x * 60.0, 1.0))) - 0.004;
  float land = smoothstep(0.0016, 0.0, at.y - ridge) * smoothstep(-0.007, -0.004, at.y);
  float tower = step(abs(at.x + 0.44), 0.0042 - max(at.y - 0.02, 0.0) * 0.02) * step(0.0, at.y) * step(at.y, 0.082);
  vec3 col = mix(mix(uZenith, uHorizon, 0.42) * 0.42, uHorizon * 0.62 + 0.03, tower);
  return vec4(col, max(land, tower));
}

vec3 beacon(vec2 at) {
  vec2 p = at - vec2(-0.44, 0.086);
  float turn = uTime * 0.7;
  float flare = exp(-length(p) * 95.0) * (0.3 + 2.4 * pow(max(cos(turn), 0.0), 26.0));
  float sweep = exp(-abs(p.y - p.x * 0.05) * 170.0) * exp(-abs(p.x) * 2.2) * step(0.0, p.x * cos(turn * 0.5)) * pow(abs(sin(turn * 0.5)), 3.0);
  return vec3(1.0, 0.86, 0.58) * (flare * 1.6 + sweep * 0.22) * clamp(0.1 + uStars + uRain * 0.4, 0.0, 1.0);
}

float bird(vec2 p, float size, float beat) {
  p /= size;
  float x = abs(p.x);
  float wing = beat * x * 0.75 - x * x * 0.35 * (0.6 + beat);
  float body = smoothstep(0.17, 0.05, length(p * vec2(1.0, 2.1)));
  return max(body, smoothstep(0.13 * (1.05 - x), 0.0, abs(p.y - wing)) * step(x, 1.0));
}

float flock(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < 11; i++) {
    float k = float(i);
    vec3 h = hash3(vec2(k, 4.0));
    if (k / 11.0 > uBirds) break;
    float group = step(6.5, k);
    float travel = fract(uTime * mix(0.021, 0.013, group) + group * 0.45 + h.x * 0.035);
    float side = mix(1.0, -1.0, group);
    vec2 at = vec2((travel * 2.6 - 1.3) * side + (h.x - 0.5) * 0.24, 0.105 + group * 0.05 + (h.y - 0.5) * 0.07 + sin(uTime * 0.5 + k) * 0.008);
    float glide = smoothstep(-0.3, 0.5, sin(uTime * 0.6 + k * 1.7));
    float beat = mix(0.35, sin(uTime * (6.0 + h.z * 2.5) + k * 2.0), glide);
    sum = max(sum, bird(p - at, 0.012 + h.z * 0.009, beat));
  }
  return sum;
}

float downpour(vec2 uv) {
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 p = uv * vec2(70.0 + k * 45.0, 2.4 + k) + vec2(uv.y * (3.0 + k), 0.0);
    float column = hash(vec2(floor(p.x), k));
    p.y += uTime * (3.4 + k * 0.7 + column) + column * 9.0;
    float drop = smoothstep(0.75, 1.0, fract(p.y)) * smoothstep(0.5, 0.1, abs(fract(p.x) - 0.5));
    sum += drop * step(1.0 - uRain * 0.75, hash(vec2(floor(p.x) + 3.0, floor(p.y)))) * (0.5 - k * 0.11);
  }
  return sum;
}

void main() {
  vec3 dir = normalize(vec3(uRect.xy + vUv * uRect.zw, uPlane) - uEye);
  vec3 col = dir.y > 0.0 ? sky(dir) : sea(dir);
  vec2 at = dir.xy / max(-dir.z, 0.15);
  vec4 land = headland(at);
  col = mix(col, land.rgb, land.a * mix(1.0, 0.45, uRain)) + beacon(at);
  if (uBirds > 0.01) col = mix(col, uZenith * 0.22, flock(at) * 0.85);
  vec3 veil = mix(uHorizon, uZenith, 0.5) * 0.55;
  col = mix(col, vec3(dot(veil, vec3(0.33))) * vec3(0.85, 0.95, 1.05), uRain * 0.3);
  col += (uHorizon * 0.35 + 0.08) * downpour(vUv) * 0.55;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`

const GLASS_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const GLASS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uView;
uniform float uTime, uRain, uAspect;
${NOISE}

// Gotas paradas que crescem e secam. xy = desvio da imagem, z = área limpa.
vec3 beads(vec2 uv, float scale, float seed) {
  vec2 p = uv * vec2(uAspect, 1.0) * scale;
  vec2 id = floor(p);
  vec3 h = hash3(id + seed);
  vec2 q = fract(p) - 0.5 - (h.xy - 0.5) * 0.55;
  float life = fract(uTime * (0.03 + h.z * 0.05) + h.x * 7.0);
  float size = (0.07 + 0.2 * h.y) * smoothstep(0.0, 0.25, life) * smoothstep(1.0, 0.75, life);
  size *= step(1.0 - uRain * 0.8, hash(id + seed + 5.0));
  float inside = smoothstep(size, size * 0.55, length(q));
  return vec3(q / max(size, 0.01) * inside, inside);
}

// Gotas que escorrem em trancos e deixam um rastro limpo.
vec3 runs(vec2 uv, float columns, float seed) {
  vec2 p = uv * vec2(uAspect * columns, 1.0);
  float col = floor(p.x);
  vec3 h = hash3(vec2(col, seed));
  float t = uTime * (0.05 + h.x * 0.07) + h.y * 11.0;
  float cycle = floor(t);
  float fall = fract(t);
  fall = fall + 0.055 * sin(fall * 38.0 + h.z * 6.0) * (1.0 - fall);
  float y = 1.08 - fall * 1.25;
  float x = 0.5 + (hash(vec2(col, cycle + seed)) - 0.5) * 0.5 + sin(uv.y * 23.0 + h.x * 30.0) * 0.09;
  float on = step(1.0 - uRain * 0.85, hash(vec2(col + 9.0, cycle)));
  vec2 q = vec2((fract(p.x) - x) / columns, uv.y - y);
  float size = (0.0075 + 0.006 * h.z) * on;
  float head = smoothstep(size, size * 0.4, length(q * vec2(1.0, 0.72)));
  float trail = smoothstep(size * 0.55, size * 0.2, abs(q.x)) * step(0.0, q.y) * exp(-q.y * 5.5) * on;
  return vec3(q / max(size, 0.001) * head + vec2(q.x / max(size, 0.001) * trail * 0.35, 0.0), max(head, trail * 0.8));
}

void main() {
  vec3 drops = vec3(0.0);
  if (uRain > 0.01) {
    drops += beads(vUv, 26.0, 1.0) + beads(vUv, 44.0, 8.0) * 0.8;
    drops += runs(vUv, 9.0, 2.0) + runs(vUv, 15.0, 6.0);
  }
  float clear = clamp(drops.z, 0.0, 1.0);
  vec2 uv = clamp(vUv - drops.xy * vec2(0.035 / uAspect, 0.035), 0.0, 1.0);
  float blur = 0.55 + uRain * 2.6 * (1.0 - clear);
  vec3 col = textureLod(uView, uv, blur).rgb;
  // Vidro embaçado clareia um pouco; a gota ganha brilho em cima e sombra embaixo.
  col = mix(col, vec3(dot(col, vec3(0.33))) + 0.015, uRain * 0.22 * (1.0 - clear));
  col *= 1.0 + clamp(drops.y, -1.0, 1.0) * 0.32 * clear;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Mar, céu e tempo do lado de fora, vistos por um vidro que recebe a chuva. */
export class WindowView {
  readonly glass: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly target: THREE.WebGLRenderTarget
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.Camera()
  private readonly outside: THREE.ShaderMaterial
  private flash = 0
  private flicker: number[] = []

  constructor(private readonly opening: Opening) {
    this.target = new THREE.WebGLRenderTarget(16, 16, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearMipmapLinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
    })
    this.resize(1100)
    const u = (value: unknown) => ({ value })
    this.outside = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN,
      fragmentShader: OUTSIDE,
      depthTest: false,
      uniforms: {
        uTime: u(0), uRain: u(0), uStorm: u(0), uWaves: u(0), uBirds: u(0), uStars: u(0), uSunPower: u(1), uFlash: u(0), uBolt: u(0.4),
        uEye: u(new THREE.Vector3()), uZenith: u(new THREE.Color()), uHorizon: u(new THREE.Color()), uDeep: u(new THREE.Color()),
        uShallow: u(new THREE.Color()), uSun: u(new THREE.Color()), uSunDir: u(new THREE.Vector3(0, 0, -1)),
        uRect: u(new THREE.Vector4(opening.x - opening.width / 2, opening.y, opening.width, opening.height)), uPlane: u(opening.z),
      },
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.outside)
    quad.frustumCulled = false
    this.scene.add(quad)

    this.glass = new THREE.Mesh(
      new THREE.PlaneGeometry(opening.width, opening.height),
      new THREE.ShaderMaterial({
        vertexShader: GLASS_VERTEX,
        fragmentShader: GLASS,
        uniforms: { uView: u(this.target.texture), uTime: u(0), uRain: u(0), uAspect: u(opening.width / opening.height) },
      }),
    )
    this.glass.position.set(opening.x, opening.y + opening.height / 2, opening.z)
  }

  /** Clarão atual, para a cena iluminar o quarto junto. */
  get lightning(): number {
    return this.flash
  }

  resize(width: number): void {
    this.target.setSize(width, Math.round((width * this.opening.height) / this.opening.width))
  }

  /** Dois pulsos por relâmpago: realista e abaixo do limite de segurança para fotossensíveis. */
  strike(power: number): void {
    this.outside.uniforms.uBolt.value = (Math.random() < 0.5 ? -1 : 1) * (0.34 + Math.random() * 0.22)
    this.flicker = [power, power * 0.2, power * 0.8]
  }

  render(renderer: THREE.WebGLRenderer, eye: THREE.Vector3, time: number, dt: number, light: Daylight, weather: Weather): void {
    if (this.flicker.length) {
      this.flash += (this.flicker[0] - this.flash) * Math.min(1, dt * 55)
      if (Math.abs(this.flash - this.flicker[0]) < 0.06) this.flicker.shift()
    } else this.flash *= Math.exp(-dt * 5)

    const u = this.outside.uniforms
    u.uTime.value = time
    u.uRain.value = weather.rain
    u.uStorm.value = weather.storm
    u.uWaves.value = weather.waves
    u.uBirds.value = weather.birds
    u.uStars.value = light.stars
    u.uSunPower.value = light.sunPower
    u.uFlash.value = this.flash
    u.uEye.value.copy(eye)
    u.uZenith.value.copy(light.zenith)
    u.uHorizon.value.copy(light.horizon)
    u.uDeep.value.copy(light.deep)
    u.uShallow.value.copy(light.shallow)
    u.uSun.value.copy(light.sun)
    u.uSunDir.value.set(light.sunX, light.sunY, -1).normalize()

    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(this.target)
    renderer.render(this.scene, this.camera)
    renderer.setRenderTarget(before)

    this.glass.material.uniforms.uTime.value = time
    this.glass.material.uniforms.uRain.value = weather.rain
  }
}
