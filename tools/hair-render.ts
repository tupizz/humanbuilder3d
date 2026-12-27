/**
 * The hair as the page draws it, without a browser: the same ribbons, atlas, camera, lights and tone curve,
 * several samples a pixel. The formulas of src/render/hair.ts are written again here; change both together.
 */
import { ATLAS_COLUMNS, lockAtlas } from '../src/hair/atlas.ts'
import type { HairData } from '../src/hair/build.ts'
import { drawnAt, farOf, LASH_END } from '../src/hair/far.ts'
import type { Ribbons } from '../src/hair/geometry.ts'
import { Column, isFlat, isRope } from '../src/hair/strand.ts'
import type { Picture } from './preview/raster.ts'

export interface Solid { positions: Float32Array; indices: Uint32Array; normals: Float32Array; colors: Float32Array; stubble?: Float32Array }
export interface View { target: [number, number, number]; span: number; azimuth: number; elevation?: number; light?: 'studio' | 'side' | 'back' }

type V = [number, number, number]
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

const KEY: V = [2.4, 2.4 * 0.88, 2.4 * 0.745]
const panels: [V, V][] = [[unit([-4, 4, 4]), [1.5, 1.3, 1.15]], [unit([6, 1.5, 0]), [0.4, 0.45, 0.55]], [unit([0, 4, -6]), [0.6, 0.6, 0.6]]]

/** Light from everywhere but the lamp, on a surface facing n. */
function around(n: ArrayLike<number>, out: V) {
  const up = 0.5 + 0.5 * n[1]
  out[0] = 0.9 * (0.32 + 0.31 * up) + 2.67 * (0.06 + 0.15 * up)
  out[1] = 0.9 * (0.25 + 0.44 * up) + 2.67 * (0.055 + 0.18 * up)
  out[2] = 0.9 * (0.18 + 0.64 * up) + 2.67 * (0.05 + 0.22 * up)
  for (const [d, c] of panels) {
    const k = Math.max(0, dot(n, d) * 0.7 + 0.3) ** 1.5
    for (let i = 0; i < 3; i++) out[i] += c[i] * k * 0.85
  }
}

const lobe = (x: number, w: number) => Math.exp((-x * x) / (2 * w * w)) / (w * 2.5066)
const fresnel = (c: number) => 0.047 + 0.45 * (1 - clamp(c)) ** 5

/** One hair lit from L with the share `open` of the light arriving; adds to out. */
export function fibre(T: V, N: V, V_: V, L: V, light: V, color: V, open: number, thin: number, shift: number, out: V, soft = 1) {
  const sinL = clamp(dot(T, L), -0.999, 0.999), sinV = clamp(dot(T, V_), -0.999, 0.999)
  const cosL = Math.sqrt(1 - sinL * sinL)
  const cosD = Math.max(0.05, Math.cos(Math.abs(Math.asin(sinV) - Math.asin(sinL)) / 2))
  const across: V = [L[0] - T[0] * sinL, L[1] - T[1] * sinL, L[2] - T[2] * sinL], seen: V = [V_[0] - T[0] * sinV, V_[1] - T[1] * sinV, V_[2] - T[2] * sinV]
  const cosPhi = clamp(dot(across, seen) / Math.sqrt(dot(across, across) * dot(seen, seen) + 1e-4), -1, 1)
  const half = Math.sqrt(clamp(0.5 + 0.5 * cosPhi))
  const x = sinL + sinV + shift
  const r = lobe(x + 0.14, 0.2 * soft) * 0.25 * half * fresnel(Math.sqrt(clamp(0.5 + 0.5 * dot(V_, L)))) * 1.6
  const h = (1 + half * (0.6 - 0.8 * cosPhi)) * half * 0.6
  const tt = lobe(x - 0.07, 0.12) * Math.exp(-3.65 * cosPhi - 3.98) * 0.7
  const trt = lobe(x - 0.2, 0.34 * soft) * (Math.exp(17 * cosPhi - 16.78) * 0.5 + 0.12) * 0.55
  const nl = dot(N, L)
  const facing = step(-0.3, 0.45, nl)
  const wrap = clamp((nl + 0.35) / 1.35)
  for (let k = 0; k < 3; k++) {
    const c = color[k]
    const through = c ** (Math.sqrt(1 - Math.min(0.95, h * h * 0.416)) * 0.35 / cosD), back = c ** (0.55 / cosD)
    out[k] += light[k] * cosL * ((r + back * trt) * facing * open + through * tt * open * open * thin)
    out[k] += (light[k] * c ** (0.85 - 0.15 * open) * wrap * open * (0.45 + 0.55 * cosL)) / Math.PI
  }
}

const IN = [0.856627153315983, 0.0951212405381588, 0.0482516061458583, 0.137318972929847, 0.761241990602591, 0.101439036467562, 0.11189821299995, 0.0767994186031903, 0.811302368396859]
const OUT = [1.1271005818144368, -0.11060664309660323, -0.016493938717834573, -0.1413297634984383, 1.157823702216272, -0.016493938717834257, -0.14132976349843826, -0.11060664309660294, 1.2519364065950405]
const TO2020 = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0113, 0.0164, 0.088, 0.8956]
const TO709 = [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187]
const times = (m: number[], c: V): V => [m[0] * c[0] + m[1] * c[1] + m[2] * c[2], m[3] * c[0] + m[4] * c[1] + m[5] * c[2], m[6] * c[0] + m[7] * c[1] + m[8] * c[2]]
/** AgX as three.js has it, exposure 1.15, to sRGB bytes. */
export function tone(c: V): V {
  let v = times(IN, times(TO2020, [c[0] * 1.15, c[1] * 1.15, c[2] * 1.15]))
  v = v.map((x) => {
    const t = clamp((Math.log2(Math.max(x, 1e-10)) + 12.47393) / 16.5)
    const t2 = t * t, t4 = t2 * t2
    return 15.5 * t4 * t2 - 40.14 * t4 * t + 31.96 * t4 - 6.868 * t2 * t + 0.4298 * t2 + 0.1191 * t - 0.00232
  }) as V
  v = times(TO709, times(OUT, v).map((x) => Math.max(0, x) ** 2.2) as V)
  return v.map((x) => (x = clamp(x), 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))) as V
}

let atlas: ReturnType<typeof lockAtlas> | undefined
function sample(u: number, v: number, level: number, out: Float32Array) {
  const l = atlas!.levels[Math.min(level, atlas!.levels.length - 1)]
  const x = clamp(u * l.width - 0.5, 0, l.width - 1.001), y = clamp((v >= 0 && v <= 1 ? v : v - Math.floor(v)) * l.height - 0.5, 0, l.height - 1.001)
  const i = x | 0, j = y | 0, fx = x - i, fy = y - j
  const a = (j * l.width + i) * 4, down = j + 1 < l.height ? l.width * 4 : 0, right = i + 1 < l.width ? 4 : 0
  for (let k = 0; k < 4; k++) out[k] = ((l.data[a + k] * (1 - fx) + l.data[a + right + k] * fx) * (1 - fy) + (l.data[a + down + k] * (1 - fx) + l.data[a + down + right + k] * fx) * fy) / 255
}

interface Eye { at: V; right: V; up: V; to: V; focal: number; flat?: boolean }
const eyeAt = (at: V, target: V, focal: number, flat = false): Eye => {
  const to = unit([target[0] - at[0], target[1] - at[1], target[2] - at[2]])
  const right = unit([-to[2], 0, to[0]])
  const up: V = [right[1] * to[2] - right[2] * to[1], right[2] * to[0] - right[0] * to[2], right[0] * to[1] - right[1] * to[0]]
  return { at, right, up, to, focal, flat }
}

/** Corners of the ribbons turned to this eye, never thinner than `thin` pixels. */
function turned(r: Ribbons, eye: Eye, thin: number, wide: number) {
  const P = r.positions, T = r.tangents, n = P.length / 3
  const positions = new Float32Array(n * 3), share = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = i * 3
    const lies = isFlat(r.hair[i * 4 + 1]), m = i * 4
    let vx = eye.flat ? -eye.to[0] : eye.at[0] - P[a], vy = eye.flat ? -eye.to[1] : eye.at[1] - P[a + 1], vz = eye.flat ? -eye.to[2] : eye.at[2] - P[a + 2]
    const away = Math.hypot(vx, vy, vz)
    if (lies) { vx = r.mass[m]; vy = r.mass[m + 1]; vz = r.mass[m + 2] }
    let sx = T[a + 1] * vz - T[a + 2] * vy, sy = T[a + 2] * vx - T[a] * vz, sz = T[a] * vy - T[a + 1] * vx
    const l = Math.hypot(sx, sy, sz) || 1
    const real = r.hair[i * 4] * (isRope(r.hair[i * 4 + 1]) ? 1 : wide)
    const pixel = eye.flat ? 1 / eye.focal : away / eye.focal
    const drawn = Math.max(Math.abs(real), pixel * thin)
    share[i] = Math.abs(real) / drawn
    const w = (Math.sign(real) * drawn) / l
    positions[a] = P[a] + sx * w; positions[a + 1] = P[a + 1] + sy * w; positions[a + 2] = P[a + 2] + sz * w
  }
  return { positions, share }
}

function raster(positions: Float32Array, indices: Uint32Array, eye: Eye, w: number, h: number, depth: Float32Array, hit: (i: number, t: number, u: number, v: number, z: number) => void) {
  const n = positions.length / 3
  const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3] - eye.at[0], y = positions[i * 3 + 1] - eye.at[1], z = positions[i * 3 + 2] - eye.at[2]
    const d = x * eye.to[0] + y * eye.to[1] + z * eye.to[2]
    const k = eye.focal / (eye.flat ? 1 : Math.max(d, 1e-3))
    X[i] = w / 2 + (x * eye.right[0] + y * eye.right[1] + z * eye.right[2]) * k
    Y[i] = h / 2 - (x * eye.up[0] + y * eye.up[1] + z * eye.up[2]) * k
    Z[i] = d
  }
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2]
    const area = (X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a])
    if (area === 0) continue
    const x0 = Math.max(0, Math.ceil(Math.min(X[a], X[b], X[c]) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(X[a], X[b], X[c]) - 0.5))
    const y0 = Math.max(0, Math.ceil(Math.min(Y[a], Y[b], Y[c]) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(Y[a], Y[b], Y[c]) - 0.5))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5
      const u = ((X[c] - px) * (Y[a] - py) - (X[a] - px) * (Y[c] - py)) / area
      if (u < 0) continue
      const v = ((X[a] - px) * (Y[b] - py) - (X[b] - px) * (Y[a] - py)) / area
      if (v < 0 || u + v > 1) continue
      const z = Z[a] + (Z[b] - Z[a]) * u + (Z[c] - Z[a]) * v
      const i = y * w + x
      if (z < depth[i]) hit(i, t, u, v, z)
    }
  }
  return { X, Y }
}

/** How much of the head's grey each part shows. */
const GREY = { head: 1, brows: 0.8, lashes: 0, beard: 1.25 }

export function picture(solids: Solid[], hair: HairData | undefined, view: View, width: number, height: number, ss = 3): Picture {
  atlas ??= lockAtlas()
  const w = width * ss, h = height * ss
  const tan = Math.tan((13 * Math.PI) / 180)
  const a = (view.azimuth * Math.PI) / 180, e = ((view.elevation ?? 0) * Math.PI) / 180
  const far = view.span / (2 * tan)
  const at: V = [view.target[0] + far * Math.sin(a) * Math.cos(e), view.target[1] + far * Math.sin(e), view.target[2] + far * Math.cos(a) * Math.cos(e)]
  const eye = eyeAt(at, view.target, h / (2 * tan))
  const from: V = { studio: [-2.2, 2.4, 2.8] as V, side: [-3.2, 0.3, 0.4] as V, back: [1.2, 1.4, -3] as V }[view.light ?? 'studio']
  const L = unit(from)
  const key = KEY.map((v) => v * (view.light === 'side' ? 1.4 : view.light === 'back' ? 1.65 : 1)) as V
  const parts = hair ? (['head', 'brows', 'lashes', 'beard'] as const).map((name) => {
    const { share, wide } = farOf[name](view.span / height), whole = hair.parts[name]
    return { name, wide, ribbons: { ...whole, indices: whole.indices.subarray(0, drawnAt(whole, share)) }, color: hair.colors[name] }
  }).filter((p) => p.ribbons.indices.length) : []

  const greyOf = parts.map((p) => GREY[p.name])
  // Shadow of everything on the skin.
  const S = 1200, span = Math.max(0.45, view.span * 1.2)
  const lamp = eyeAt([view.target[0] + L[0] * 2, view.target[1] + L[1] * 2, view.target[2] + L[2] * 2], view.target, S / span, true)
  const solidMap = new Float32Array(S * S).fill(Infinity), hairMap = new Float32Array(S * S).fill(Infinity)
  for (const s of solids) raster(s.positions, s.indices, lamp, S, S, solidMap, (i, _t, _u, _v, z) => (solidMap[i] = z))
  const texel = new Float32Array(4)
  const cover = (r: Ribbons, share: Float32Array, t: number, u: number, v: number, level: number, least = 0) => {
    const A = r.indices[t], B = r.indices[t + 1], C = r.indices[t + 2], o = 1 - u - v
    const side = o * Math.sign(r.hair[A * 4]) + u * Math.sign(r.hair[B * 4]) + v * Math.sign(r.hair[C * 4])
    const along = o * r.hair[A * 4 + 2] + u * r.hair[B * 4 + 2] + v * r.hair[C * 4 + 2]
    sample((r.hair[A * 4 + 1] + 0.5 + side * 0.49) / ATLAS_COLUMNS, along, level, texel)
    // Faint coverage would show as an even grey rim; what is left of it gets firmer.
    const thin = o * share[A] + u * share[B] + v * share[C]
    return thin < least ? 0 : Math.max(0, texel[0] * 1.45 - 0.17) * thin
  }
  // The samples of a pixel fill in the same order everywhere, as alpha to coverage does on the card.
  const dither = (i: number, wide: number, n = ss) => (((i % wide % n) * (n + 1) + (((i / wide) | 0) % n) * n * 2) % (n * n) + 0.5) / (n * n)
  // Grain between the few coverages a pixel can hold, as on the page.
  const grain = (i: number, own: number) => {
    const v = ((((i % w) / ss) | 0) * 0.06711056 + ((((i / w) | 0) / ss) | 0) * 0.00583715) % 1
    return ((((v * 52.9829189) % 1) + own * 97.31) % 1 - 0.5) / (2 * ss * ss)
  }
  for (const p of parts) {
    const t = turned(p.ribbons, lamp, 0.5, p.wide)
    raster(t.positions, p.ribbons.indices, lamp, S, S, hairMap, (i, k, u, v, z) => { if (cover(p.ribbons, t.share, k, u, v, 2) > dither(i, S, 1)) hairMap[i] = z })
  }

  const depth = new Float32Array(w * h).fill(Infinity)
  const who = new Int16Array(w * h).fill(-1), tri = new Int32Array(w * h), bu = new Float32Array(w * h), bv = new Float32Array(w * h)
  const mark = (id: number) => (i: number, t: number, u: number, v: number, z: number) => { depth[i] = z; who[i] = id; tri[i] = t; bu[i] = u; bv[i] = v }
  solids.forEach((s, id) => raster(s.positions, s.indices, eye, w, h, depth, mark(id)))
  const turnedParts = parts.map((p, id) => {
    const t = turned(p.ribbons, eye, 0.62 * ss, p.wide)
    const put = mark(100 + id)
    // Nine samples share one reading of the texture's level, as a pixel does on the card.
    const levelOf = (k: number) => {
      const half = Math.abs(p.ribbons.hair[p.ribbons.indices[k] * 4])
      return Math.max(0, Math.round(Math.log2((128 / ((half * p.wide * 2 * eye.focal) / ss / far)) * 0.7)))
    }
    raster(t.positions, p.ribbons.indices, eye, w, h, depth, (i, k, u, v, z) => { const c = cover(p.ribbons, t.share, k, u, v, levelOf(k), p.name === 'lashes' ? LASH_END : 0); if (c > 0.004 && c + grain(i, p.ribbons.mass[p.ribbons.indices[k] * 4 + 3]) > dither(i, w)) put(i, k, u, v, z) })
    return { ...t, levelOf }
  })

  const sum = new Float32Array(width * height * 3)
  const ambient: V = [0, 0, 0], N: V = [0, 0, 0], T: V = [0, 0, 0], P: V = [0, 0, 0]
  const shadowAt = (map: Float32Array, p: V, bias: number) => {
    const d: V = [p[0] - lamp.at[0], p[1] - lamp.at[1], p[2] - lamp.at[2]]
    const x = S / 2 + dot(d, lamp.right) * lamp.focal, y = S / 2 - dot(d, lamp.up) * lamp.focal, z = dot(d, lamp.to)
    let lit = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const u = (x + i * 2.5) | 0, v = (y + j * 2.5) | 0
      if (u < 0 || v < 0 || u >= S || v >= S || z < map[v * S + u] + bias) lit++
    }
    return lit / 9
  }
  for (let i = 0; i < w * h; i++) {
    const px = (((i / w) | 0) / ss | 0) * width + (((i % w) / ss) | 0)
    const c: V = [0, 0, 0]
    const id = who[i]
    if (id < 0) c.fill(0.4)
    else {
      const source = id < 100 ? solids[id] : parts[id - 100].ribbons
      const t = tri[i], A = source.indices[t], B = source.indices[t + 1], C = source.indices[t + 2], u = bu[i], v = bv[i], o = 1 - u - v
      const pos = source.positions
      for (let k = 0; k < 3; k++) P[k] = o * pos[A * 3 + k] + u * pos[B * 3 + k] + v * pos[C * 3 + k]
      const V_ = unit([eye.at[0] - P[0], eye.at[1] - P[1], eye.at[2] - P[2]])
      if (id < 100) {
        const s = solids[id]
        for (let k = 0; k < 3; k++) N[k] = o * s.normals[A * 3 + k] + u * s.normals[B * 3 + k] + v * s.normals[C * 3 + k]
        const l = Math.hypot(...N) || 1
        for (let k = 0; k < 3; k++) N[k] /= l
        const nl = dot(N, L)
        const lit = shadowAt(solidMap, P, 0.006) * shadowAt(hairMap, P, 0.003)
        const wrap = [0.17, 0.09, 0.05]
        around(N, ambient)
        const root = s.stubble ? o * s.stubble[A] + u * s.stubble[B] + v * s.stubble[C] : 0
        const shine = 0.03 * clamp(dot(N, unit([L[0] + V_[0], L[1] + V_[1], L[2] + V_[2]]))) ** 14
        for (let k = 0; k < 3; k++) {
          let base = o * s.colors[A * 3 + k] + u * s.colors[B * 3 + k] + v * s.colors[C * 3 + k]
          if (hair) base += (hair.colors.head[k] - base) * Math.min(1, root * 0.3)
          const soft = clamp((nl + wrap[k]) / (1 + wrap[k])) ** 1.25
          c[k] = (base / Math.PI) * (key[k] * soft * lit + ambient[k]) + key[k] * shine * lit * step(0, 0.2, nl)
        }
      } else {
        const { ribbons: r, color } = parts[id - 100], t2 = turnedParts[id - 100]
        cover(r, t2.share, t, u, v, t2.levelOf(t))
        for (let k = 0; k < 3; k++) {
          T[k] = o * r.tangents[A * 3 + k] + u * r.tangents[B * 3 + k] + v * r.tangents[C * 3 + k]
          N[k] = o * r.mass[A * 4 + k] + u * r.mass[B * 4 + k] + v * r.mass[C * 4 + k]
        }
        const near = texel[1], own = texel[2], lean = (texel[3] - 128 / 255) * Math.PI
        const side = unit([T[1] * V_[2] - T[2] * V_[1], T[2] * V_[0] - T[0] * V_[2], T[0] * V_[1] - T[1] * V_[0]])
        const t0 = unit(T), n0 = unit(N)
        const dir = unit([t0[0] * Math.cos(lean) + side[0] * Math.sin(lean), t0[1] * Math.cos(lean) + side[1] * Math.sin(lean), t0[2] * Math.cos(lean) + side[2] * Math.sin(lean)])
        const mean = o * r.depth[A * 2] + u * r.depth[B * 2] + v * r.depth[C * 2], less = o * r.depth[A * 2 + 1] + u * r.depth[B * 2 + 1] + v * r.depth[C * 2 + 1]
        const lock = r.mass[A * 4 + 3], single = r.hair[A * 4 + 1] === Column.hair
        const along = o * r.hair[A * 4 + 3] + u * r.hair[B * 4 + 3] + v * r.hair[C * 4 + 3]
        // White hairs are whole hairs; from afar their share is what remains.
        const g = clamp(hair!.spec.grey * greyOf[id - 100] * (0.7 + 0.6 * lock)), far = clamp(t2.levelOf(t) / 2.5)
        const white = single ? step(0.98 - g, 1.02 - g, (lock * 7.31) % 1) : step(0.9 - g, 1.1 - g, own) * (1 - far) + g * far
        const grey = hair!.colors.white
        const p = clamp(1.12 - 0.3 * lock - 0.35 * (own - 0.5) - 0.07 * along, 0.5, 1.5)
        const base = color.map((x, k) => (x + (grey[k] - x) * white) ** p) as V
        const front = 0.22 + 0.78 * near
        const open = Math.exp(-0.75 * Math.max(0, mean - less * dot(n0, L))) * front
        fibre(dir, n0, V_, L, key, base, open, Math.exp(-mean), (own - 0.5) * 0.22, c)
        // The room: its light through the hair, and its big window as a broad second shine.
        around(n0, ambient)
        const sky = (0.18 + 0.82 * Math.exp(-0.5 * Math.max(0, mean - less * 0.85))) * front
        for (let k = 0; k < 3; k++) c[k] += (ambient[k] * base[k] ** 0.85 * sky) / Math.PI
        for (const [d, light] of panels) fibre(dir, n0, V_, d, light.map((x) => x * 0.6) as V, base, sky, Math.exp(-mean), (own - 0.5) * 0.22, c, 1.6)
      }
    }
    const [r, g, b] = tone(c)
    sum[px * 3] += r; sum[px * 3 + 1] += g; sum[px * 3 + 2] += b
  }
  const rgb = new Uint8Array(sum.length)
  for (let i = 0; i < sum.length; i++) rgb[i] = sum[i] / (ss * ss)
  return { width, height, rgb }
}
