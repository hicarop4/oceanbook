import * as THREE from 'three'
import type { Daylight } from './daylight'
import { COVER, FullScreen } from './fullscreen'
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

// Nuvens em um teto plano: perto do horizonte elas se achatam e se juntam, como no céu real.
vec4 clouds(vec3 dir, float gray) {
  vec2 p = dir.xz / (max(dir.y, 0.0) + 0.085) * 0.62 + vec2(uTime * 0.0045, uTime * 0.002);
  vec2 bend = vec2(fbm(p * 0.9 + 3.1), fbm(p * 0.9 + 8.7)) - 0.5;
  float mass = fbm(p + bend * 0.9) + (fbm(p * 5.3 + bend * 3.0) - 0.48) * 0.16;
  float edge = mix(0.45, 0.2, gray), body = smoothstep(edge, edge + mix(0.2, 0.45, gray), mass);
  // Quanto de nuvem há no caminho até o sol define o lado claro e o lado escuro.
  vec2 way = normalize(uSunDir.xz) * 0.16;
  float block = max(0.0, fbm(p + bend * 0.9 + way) - edge) * 6.0 + body * 0.35;
  float lit = exp(-block * 1.9);
  float toSun = max(dot(dir, uSunDir), 0.0);
  vec3 shade = mix(uHorizon, uZenith, 0.62) * 0.66;
  vec3 col = shade + uSun * uSunPower * lit * (0.5 + 1.1 * pow(toSun, 6.0));
  // Borda fina acesa por trás.
  col += uSun * uSunPower * pow(toSun, 24.0) * (1.0 - body) * 1.4;
  float light = dot(uHorizon, vec3(0.3, 0.5, 0.2));
  col = mix(col, vec3(0.62, 0.7, 0.78) * light * (0.35 + 0.75 * lit + 0.25 * mass), gray);
  return vec4(col, body * mix(0.88, 0.98, gray) * smoothstep(0.0, 0.045, dir.y));
}

vec3 sky(vec3 dir) {
  vec3 col = airlight(dir);
  vec2 polar = vec2(dir.x / max(-dir.z, 0.15), dir.y);
  float gray = clamp(uRain * 0.85 + uStorm * 0.5, 0.0, 1.0);

  vec2 grid = polar * vec2(150.0, 160.0);
  vec3 star = hash3(floor(grid));
  float spark = smoothstep(0.24, 0.02, length(fract(grid) - 0.25 - star.xy * 0.5)) * step(0.955, star.z) * (0.25 + star.x * star.x * 1.1);
  col += vec3(0.8, 0.9, 1.0) * spark * uStars * (0.55 + 0.45 * sin(uTime * (1.0 + star.x * 3.0) + star.y * 40.0)) * (1.0 - gray);

  float disk = smoothstep(0.999895, 0.99994, dot(dir, uSunDir));
  col += uSun * uSunPower * disk * 18.0 * (1.0 - gray * 0.95);
  vec4 cloud = clouds(dir, gray);
  col = mix(col, cloud.rgb, cloud.a);

  // Relâmpago: clarão nas nuvens e o raio.
  col += vec3(0.62, 0.7, 1.0) * uFlash * (0.35 + cloud.a * 0.8 * fbm(polar * vec2(3.0, 9.0)));
  float path = uBolt + (noise(vec2(dir.y * 26.0, uBolt * 40.0)) - 0.5) * 0.12 + (noise(vec2(dir.y * 110.0, uBolt * 90.0)) - 0.5) * 0.03;
  float d = abs(polar.x - path);
  col += vec3(0.8, 0.86, 1.0) * uFlash * uFlash * (0.0022 / (d + 0.0007)) * smoothstep(0.5, 0.3, dir.y);
  return col;
}

struct Water { vec2 slope; float height; float rough; };

/**
 * Ondas de vento, da ondulação de fundo às rugas. Cada onda empurra as seguintes para a
 * própria crista, o que afina o topo e alarga o vale. O que fica menor que um pixel vira
 * aspereza, para o mar distante espelhar o céu inteiro em vez de cintilar.
 */
Water water(vec2 p, float far, float force) {
  Water w = Water(vec2(0.0), 0.0, 0.0);
  float f = 0.13, a = 1.0, total = 0.0, spread = 0.6;
  float pixel = far * far * 0.00012;
  for (int i = 0; i < 17; i++) {
    float k = float(i);
    float angle = 1.35 + (hash(vec2(k, 7.0)) - 0.5) * 2.0 * spread;
    vec2 d = vec2(cos(angle), sin(angle));
    float x = dot(p, d) * f + uTime * sqrt(9.8 * f) * 0.62 + k * 2.4;
    float crest = exp(sin(x) - 1.0), lean = crest * cos(x);
    float keep = exp(-pow(pixel * f, 2.0) * 0.25);
    float steep = a * f * force;
    w.slope += d * lean * steep * keep;
    w.rough += steep * steep * (1.0 - keep * keep) * 0.16;
    w.height += crest * a; total += a;
    p -= d * lean * a * 0.9;
    f *= 1.37; a *= 0.735; spread = min(spread + 0.14, 2.6);
  }
  w.height /= total;
  w.rough = sqrt(w.rough + 0.0011);
  return w;
}

vec3 sea(vec3 dir) {
  float far = SEA / max(-dir.y, 0.0025);
  vec2 p = uEye.xz + dir.xz * far;
  float force = 0.22 + uWaves * 0.42 + uStorm * 0.22;
  Water w = water(p, far, force);
  vec3 n = normalize(vec3(-w.slope.x, 1.0, -w.slope.y));
  float gray = clamp(uRain * 0.85 + uStorm * 0.5, 0.0, 1.0);

  float facing = clamp(dot(n, -dir), 0.0, 1.0);
  // De raspão, só as faces viradas para nós aparecem: o espelho nunca chega a 100%.
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0) / (1.0 + 9.0 * w.rough);
  vec3 bounce = reflect(dir, n);
  bounce.y = abs(bounce.y) + w.rough * 0.9;
  bounce = normalize(bounce);
  vec3 mirrored = airlight(bounce);
  vec4 above = clouds(bounce, gray);
  mirrored = mix(mirrored, above.rgb, above.a * 0.75);

  float light = 0.12 + 0.88 * clamp(dot(uHorizon, vec3(0.4)), 0.0, 1.0);
  float toSun = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 4.0);
  // Crista contra o sol deixa a luz passar e acende em verde.
  vec3 body = uDeep * 0.55 + uShallow * (0.1 + 0.55 * smoothstep(0.3, 0.75, w.height) * (0.35 + 0.65 * toSun)) + uShallow * 0.35 * smoothstep(110.0, 40.0, far);
  body *= light;
  body = mix(body, vec3(dot(body, vec3(0.33))) * vec3(0.8, 0.95, 1.0), gray * 0.6);
  vec3 col = mix(body, mirrored, clamp(fresnel, 0.0, 0.92));

  // Rastro do sol: quantas facetas têm exatamente a inclinação que o reflete até nós.
  vec3 h = normalize(uSunDir - dir);
  vec2 miss = -h.xz / h.y - w.slope;
  float spread = w.rough * w.rough + 0.0016;
  float glitter = exp(-dot(miss, miss) / (2.0 * spread)) / (6.28 * spread);
  float gleam = 0.02 + 0.98 * pow(1.0 - clamp(dot(h, -dir), 0.0, 1.0), 5.0);
  col += uSun * uSunPower * min(glitter * gleam * 0.34, 9.0) * (1.0 - gray * 0.97);

  // Espuma rendada: nas cristas em mar aberto e nas linhas de arrebentação.
  vec2 drift = p * 0.55 + vec2(0.0, uTime * 0.32);
  float lace = 1.0 - abs(fbm(drift + fbm(drift * 1.7) * 0.8) * 2.0 - 1.0);
  lace = smoothstep(0.72, 0.98, lace) + 0.55 * smoothstep(0.55, 0.85, fbm(p * 2.6 + uTime * 0.2));
  float caps = smoothstep(0.66 - uWaves * 0.12 - uStorm * 0.08, 0.86, w.height) * (uWaves * 0.9 + uStorm * 0.5) * exp(-far * 0.006);
  float line = p.y * 0.15 - uTime * 0.36 + noise(vec2(p.x * 0.06, uTime * 0.05)) * 4.2 + noise(vec2(p.x * 0.3, 2.0)) * 0.8;
  float roll = fract(line / 6.2832);
  float surf = (smoothstep(0.86, 0.97, roll) + 0.55 * smoothstep(0.0, 0.05, roll) * smoothstep(0.55, 0.05, roll)) * smoothstep(100.0, 52.0, far);
  float foam = clamp((caps * 1.5 + surf * (0.25 + uWaves * 1.1)) * lace, 0.0, 1.0);
  col = mix(col, (uHorizon * 0.45 + 0.42 + uSun * uSunPower * 0.12) * (0.18 + 0.82 * light), foam * 0.9);
  col += vec3(0.5, 0.6, 0.9) * uFlash * 0.35 * (0.3 + fresnel);
  vec3 haze = airlight(normalize(vec3(dir.x, 0.004, dir.z)));
  haze = mix(haze, vec3(0.62, 0.7, 0.78) * dot(uHorizon, vec3(0.3, 0.5, 0.2)) * 0.8, gray);
  return mix(col, haze, 1.0 - exp(-far * 0.00075));
}

// Costão com farol, à esquerda.
vec4 headland(vec2 at) {
  float span = smoothstep(-0.3, -0.52, at.x);
  float ridge = span * (0.03 + 0.028 * noise(vec2(at.x * 9.0, 3.0)) + 0.008 * noise(vec2(at.x * 60.0, 1.0))) - 0.004;
  float land = smoothstep(0.0016, 0.0, at.y - ridge) * smoothstep(-0.007, -0.004, at.y) * step(0.002, span);
  float tower = step(abs(at.x + 0.44), 0.0042 - max(at.y - 0.02, 0.0) * 0.02) * step(0.0, at.y) * step(at.y, 0.082);
  // Rocha em camadas, com mato no alto e a bruma da distância.
  float rock = noise(vec2(at.x * 160.0, at.y * 420.0)) * 0.5 + noise(vec2(at.x * 60.0 + at.y * 90.0, at.y * 900.0)) * 0.5;
  vec3 stone = mix(vec3(0.2, 0.16, 0.13), vec3(0.42, 0.36, 0.3), rock) * (uHorizon * 0.8 + uZenith * 0.3);
  vec3 scrub = vec3(0.12, 0.17, 0.09) * (uHorizon + uZenith * 0.4) * (0.7 + 0.6 * rock);
  vec3 cliff = mix(mix(stone, scrub, smoothstep(ridge * 0.45, ridge * 0.8, at.y + rock * 0.008)), uHorizon * 0.7, 0.28);
  vec3 col = mix(cliff, uHorizon * 0.72 + 0.06, tower);
  return vec4(col, max(land, tower));
}

vec3 beacon(vec2 at) {
  vec2 p = at - vec2(-0.44, 0.086);
  float turn = uTime * 0.7;
  float flare = exp(-length(p) * 95.0) * (0.3 + 2.4 * pow(max(cos(turn), 0.0), 26.0));
  // O facho só se vê no ar úmido, e se abre conforme se afasta da torre.
  float reach = abs(p.x), width = 0.004 + reach * 0.05;
  float across = (p.y - p.x * 0.05) / width;
  float sweep = exp(-across * across) * exp(-reach * 5.0) * smoothstep(0.0, 0.02, p.x * cos(turn * 0.5)) * pow(abs(sin(turn * 0.5)), 3.0);
  return vec3(1.0, 0.86, 0.58) * (flare * 1.6 + sweep * 0.05) * clamp(0.1 + uStars + uRain * 0.4, 0.0, 1.0);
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
  float blur = uRain * 3.1 * (1.0 - clear);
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
  private readonly screen = new FullScreen()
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
    const u = (value: unknown) => ({ value })
    this.outside = new THREE.ShaderMaterial({
      vertexShader: COVER,
      fragmentShader: OUTSIDE,
      depthTest: false,
      uniforms: {
        uTime: u(0), uRain: u(0), uStorm: u(0), uWaves: u(0), uBirds: u(0), uStars: u(0), uSunPower: u(1), uFlash: u(0), uBolt: u(0.4),
        uEye: u(new THREE.Vector3()), uZenith: u(new THREE.Color()), uHorizon: u(new THREE.Color()), uDeep: u(new THREE.Color()),
        uShallow: u(new THREE.Color()), uSun: u(new THREE.Color()), uSunDir: u(new THREE.Vector3(0, 0, -1)),
        uRect: u(new THREE.Vector4(opening.x - opening.width / 2, opening.y, opening.width, opening.height)), uPlane: u(opening.z),
      },
    })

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

  /** A paisagem sem o vidro na frente. */
  get landscape(): THREE.Texture {
    return this.target.texture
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

  compile(renderer: THREE.WebGLRenderer): void {
    this.screen.compile(renderer, this.outside, this.target)
  }

  /** O relâmpago e as gotas no vidro correm a cada quadro, mesmo quando a paisagem não é redesenhada. */
  update(dt: number, time: number, weather: Weather): void {
    this.glass.material.uniforms.uTime.value = time
    this.glass.material.uniforms.uRain.value = weather.rain
    if (this.flicker.length) {
      this.flash += (this.flicker[0] - this.flash) * Math.min(1, dt * 55)
      if (Math.abs(this.flash - this.flicker[0]) < 0.06) this.flicker.shift()
    } else this.flash *= Math.exp(-dt * 5)
  }

  render(renderer: THREE.WebGLRenderer, eye: THREE.Vector3, time: number, light: Daylight, weather: Weather): void {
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

    this.screen.draw(renderer, this.outside, this.target)
  }
}
