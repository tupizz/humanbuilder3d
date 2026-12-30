/**
 * The hair as the page draws it, without a browser: the same ribbons, atlas, camera, lights and tone curve,
 * several samples a pixel. The formulas of src/render/hair.ts are written again here; change both together.
 */
import { ATLAS_COLUMNS, lockAtlas } from '../src/hair/atlas.ts'
import type { HairData } from '../src/hair/build.ts'
import { floorOf, glossOf, greyOf, grownOut, shadeOf } from '../src/hair/color.ts'
import { BLENDS, CLOSED, drawnAt, farOf, firmAt, LASH_END, LONE, softEnds } from '../src/hair/far.ts'
import type { Ribbons } from '../src/hair/geometry.ts'
import { BACKDROP, COLOUR, EXPOSURE, KEY, LENS, RIM, ROOM, TOE, towards, WINDOWS, windowLight, type Skull } from '../src/render/light.ts'
import { Column, isFlat, isRope } from '../src/hair/strand.ts'
import type { Picture } from './preview/raster.ts'

export interface Solid { positions: Float32Array; indices: Uint32Array; normals: Float32Array; colors: Float32Array; stubble?: Float32Array; cavity?: Float32Array }
export interface View { target: [number, number, number]; span: number; azimuth: number; elevation?: number; light?: 'studio' | 'side' | 'back'; skull?: Skull; /** metres a pixel spans for the choice of the locks alone, to see other hair at the same size */ pixel?: number; /** cells across the map of the shadows: a small picture needs few */ map?: number }

type V = [number, number, number]
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

const linear = (hex: number, by = 1) => [16, 8, 0].map((shift) => {
  const v = ((hex >> shift) & 255) / 255
  return by * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
}) as V
const mixed = (a: V, b: V, t: number) => a.map((v, k) => v + (b[k] - v) * t) as V

/** What the painted room of src/render/stage.ts gives a surface, as nine harmonics, before the rig is turned. */
const bands = (n: ArrayLike<number>) => [0.282095, 0.488603 * n[1], 0.488603 * n[2], 0.488603 * n[0], 1.092548 * n[0] * n[1], 1.092548 * n[1] * n[2], 0.315392 * (3 * n[2] * n[2] - 1), 1.092548 * n[0] * n[2], 0.546274 * (n[0] * n[0] - n[1] * n[1])]
const room = (() => {
  const sum = Array.from({ length: 9 }, () => [0, 0, 0]), count = 20000
  const panes = WINDOWS.map((w) => {
    const to = towards(w), right = unit([to[2], 0, -to[0]])
    return { to, right, up: [to[1] * right[2], to[2] * right[0] - to[0] * right[2], -to[1] * right[0]] as V, half: w.size.map((v) => v / 2 / w.away), light: linear(w.color, w.radiance) }
  })
  const [floor, wall, sky] = [ROOM.floor, ROOM.wall, ROOM.sky].map((c) => linear(c, ROOM.radiance))
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - y * y), t = i * 2.399963
    const d: V = [r * Math.cos(t), y, r * Math.sin(t)]
    const pane = panes.find((p) => { const k = dot(d, p.to); return k > 0 && Math.abs(dot(d, p.right)) < p.half[0] * k && Math.abs(dot(d, p.up)) < p.half[1] * k })
    const c = pane?.light ?? mixed(mixed(floor, wall, step(-0.5, 0, y)), sky, step(0, 0.7, y))
    bands(d).forEach((b, k) => c.forEach((v, ch) => (sum[k][ch] += (v * b * 4 * Math.PI) / count)))
  }
  return sum.map((c, k) => c.map((v) => v * (k ? (k < 4 ? 2.094395 : 0.785398) : Math.PI)))
})()

/** Light from everywhere but the lamps on a surface facing n, with the rig turned by `turn` radians. */
function around(n: ArrayLike<number>, turn: number, out: V) {
  const c = Math.cos(turn), s = Math.sin(turn), b = bands([c * n[0] - s * n[2], n[1], s * n[0] + c * n[2]])
  for (let k = 0; k < 3; k++) out[k] = Math.max(0, room.reduce((all, band, i) => all + band[k] * b[i], 0))
}

/** How much of a lamp towards L gets past head and neck: `blocker` of src/render/light.ts. */
function past(skull: Skull | undefined, p: V, L: V): number {
  if (!skull) return 1
  const from: V = [skull.ball[0] - p[0], skull.ball[1] - p[1], skull.ball[2] - p[2]], along = dot(from, L), r = skull.radius
  const head = step(-r * 1.1, -r * 0.75, -Math.hypot(from[0] - L[0] * along, from[1] - L[1] * along, from[2] - L[2] * along)) * step(0, r * 0.6 + 1e-5, along)
  const x = skull.neck[0] - p[0], z = skull.neck[1] - p[2], travel = (x * L[0] + z * L[2]) / Math.max(L[0] ** 2 + L[2] ** 2, 1e-4)
  const throat = step(-skull.breadth * 1.1, -skull.breadth * 0.6, -Math.hypot(travel * L[0] - x, travel * L[2] - z)) * step(0, 0.03, travel) * step(-skull.top - 0.03, -skull.top + 0.02, -(p[1] + L[1] * travel))
  return (1 - head) * (1 - throat)
}

/** As in src/render/hair.ts, where they are told. */
const BEHIND = 0.7, AROUND = 1.2, ROLL = 0.7, ALONG = [0.6, 0.9] as const, OUTLINE = [0.05, 0.4] as const, EDGED = 0.2, BEGINS = 0.08, FADES = 0.03
const WORN = 0.78, INNER = 0.54, TINT = 0.25
const lobe = (x: number, w: number) => Math.exp((-x * x) / (2 * w * w)) / (w * 2.5066)
const fresnel = (c: number) => 0.047 + 0.45 * (1 - clamp(c)) ** 5

/**
 * One hair lit from L with the share `open` of the light arriving; adds to out.
 * The curves across the fibre of the second and third path are fitted ones from Karis, "Physically Based Hair Shading in Unreal" (Epic Games, 2016).
 */
export function fibre(T: V, N: V, V_: V, L: V, light: V, color: V, open: number, thin: number, shift: number, out: V, soft = 1, gloss = 1, floor = 0, inner = 1) {
  const sinL = clamp(dot(T, L), -0.999, 0.999), sinV = clamp(dot(T, V_), -0.999, 0.999)
  const cosL = Math.sqrt(1 - sinL * sinL)
  const cosD = Math.max(0.05, Math.cos(Math.abs(Math.asin(sinV) - Math.asin(sinL)) / 2))
  const across: V = [L[0] - T[0] * sinL, L[1] - T[1] * sinL, L[2] - T[2] * sinL], seen: V = [V_[0] - T[0] * sinV, V_[1] - T[1] * sinV, V_[2] - T[2] * sinV]
  const cosPhi = clamp(dot(across, seen) / Math.sqrt(dot(across, across) * dot(seen, seen) + 1e-4), -1, 1)
  const half = Math.sqrt(clamp(0.5 + 0.5 * cosPhi))
  const x = sinL + sinV + shift
  const r = gloss * lobe(x + 0.14, 0.13 * soft) * half * fresnel(Math.sqrt(clamp(0.5 + 0.5 * dot(V_, L))))
  const h = (1 + half * (0.6 - 0.8 * cosPhi)) * half * 0.6
  const tt = lobe(x - 0.07, 0.12) * Math.exp(-3.65 * cosPhi - 3.98) * 0.7
  const trt = lobe(x - 0.2, 0.34 * soft) * (Math.exp(17 * cosPhi - 16.78) * 0.5 + 0.12) * 0.55 * inner
  const nl = dot(N, L)
  const facing = step(-0.3, 0.45, nl)
  const wrap = clamp((nl + 0.35) / 1.35)
  const most = Math.max(...color)
  for (let k = 0; k < 3; k++) {
    const c = color[k]
    const through = c ** (Math.sqrt(1 - Math.min(0.95, h * h * 0.416)) * 0.35 / cosD), back = c ** (0.55 / cosD)
    out[k] += light[k] * cosL * ((r * (1 - TINT + (TINT * c) / most) + back * trt) * facing * open + through * tt * open * open * thin)
    out[k] += (light[k] * (c ** (0.85 - 0.15 * open) + floor) * wrap * open * (0.45 + 0.55 * cosL)) / Math.PI
  }
}

/** The curve of src/render/stage.ts, to sRGB bytes. */
export function tone(light: V): V {
  const all = light.map((v) => Math.max(0, v * EXPOSURE)) as V, grey = dot(all, [0.2126, 0.7152, 0.0722])
  const lit = all.map((v) => grey + (v - grey) * COLOUR), low = Math.min(...lit)
  let c = lit.map((v) => v - (low < 0.08 ? low - 6.25 * low * low : 0.04) * TOE) as V
  const peak = Math.max(...c)
  if (peak >= 0.76) {
    const top = 1 - 0.24 ** 2 / (peak + 0.24 - 0.76), t = 1 / (0.15 * (peak - top) + 1)
    c = c.map((v) => top + ((v * top) / peak - top) * t) as V
  }
  return c.map((x) => (x = clamp(x), 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))) as V
}
const shown = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as V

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
function turned(r: Ribbons, eye: Eye, thin: number, wide: number, soft: boolean, tied: boolean) {
  const P = r.positions, T = r.tangents, n = P.length / 3
  const positions = new Float32Array(n * 3), share = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const a = i * 3
    const lies = isFlat(r.hair[i * 4 + 1]), m = i * 4
    let vx = eye.flat ? -eye.to[0] : eye.at[0] - P[a], vy = eye.flat ? -eye.to[1] : eye.at[1] - P[a + 1], vz = eye.flat ? -eye.to[2] : eye.at[2] - P[a + 2]
    const away = Math.hypot(vx, vy, vz), [ex, ey, ez] = [vx, vy, vz]
    if (lies) { vx = r.mass[m]; vy = r.mass[m + 1]; vz = r.mass[m + 2] }
    // Seen along its length a lock lies on the hair below, or it would stand up as a card.
    else if (r.hair[m + 1] <= Column.wisp) {
      const t = step(...ALONG, Math.abs(T[a] * vx + T[a + 1] * vy + T[a + 2] * vz) / away)
      vx += (r.mass[m] * away - vx) * t; vy += (r.mass[m + 1] * away - vy) * t; vz += (r.mass[m + 2] * away - vz) * t
    }
    let sx = T[a + 1] * vz - T[a + 2] * vy, sy = T[a + 2] * vx - T[a] * vz, sz = T[a] * vy - T[a + 1] * vx
    const l = Math.hypot(sx, sy, sz) || 1
    const real = r.hair[i * 4] * (isRope(r.hair[i * 4 + 1]) ? 1 : soft && r.hair[i * 4 + 1] <= Column.wisp ? wide + (1 - wide) * step(0.35, 0.9, r.hair[i * 4 + 3]) : wide)
    const pixel = eye.flat ? 1 / eye.focal : away / eye.focal
    const drawn = Math.max(Math.abs(real), pixel * thin)
    share[i] = Math.abs(real) / drawn
    const w = (Math.sign(real) * drawn) / l
    // Rolled about its own axis, one lock comes out of another along a wedge and not at a square cut.
    if (r.hair[m + 1] <= Column.wisp) {
      const t = (((r.mass[m + 3] * 43.7) % 1) - 0.5) * 2 * ROLL * step(0.08, 0.35, r.hair[m + 3]) * (tied ? EDGED + (1 - EDGED) * step(...OUTLINE, Math.abs(r.mass[m] * ex + r.mass[m + 1] * ey + r.mass[m + 2] * ez) / away) : 1)
      const fx = sy * T[a + 2] - sz * T[a + 1], fy = sz * T[a] - sx * T[a + 2], fz = sx * T[a + 1] - sy * T[a]
      sx += fx * t; sy += fy * t; sz += fz * t
    }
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

export function picture(solids: Solid[], hair: HairData | undefined, view: View, width: number, height: number, ss = 3): Picture & { lightness: number[]; /** the share of each pixel that hair of the head fills */ filled: Float32Array } {
  atlas ??= lockAtlas()
  const w = width * ss, h = height * ss
  const tan = Math.tan((LENS.face * Math.PI) / 360)
  const a = (view.azimuth * Math.PI) / 180, e = ((view.elevation ?? 0) * Math.PI) / 180
  const far = view.span / (2 * tan)
  const at: V = [view.target[0] + far * Math.sin(a) * Math.cos(e), view.target[1] + far * Math.sin(e), view.target[2] + far * Math.cos(a) * Math.cos(e)]
  const eye = eyeAt(at, view.target, h / (2 * tan))
  // The rig stands beside the camera, as on the page.
  const rig = view.azimuth + { studio: 0, side: -50, back: 180 }[view.light ?? 'studio'], turn = (rig * Math.PI) / 180
  const along = (l: { turn: number; up: number }) => towards({ turn: l.turn + rig, up: l.up })
  const L = along(KEY), key = linear(KEY.color, KEY.intensity), rimAt = along(RIM), rim = linear(RIM.color, RIM.intensity)
  // A hair sees less of a wide window than a plane does.
  const panes = WINDOWS.map((w) => ({ at: along(w), light: linear(w.color, 0.64 * windowLight(w)) }))
  const middle = shown(BACKDROP.middle), corner = shown(BACKDROP.corner)
  const parts = hair ? (['head', 'brows', 'lashes', 'beard'] as const).map((name) => {
    const { share, wide } = farOf[name](view.pixel ?? view.span / height), whole = hair.parts[name]
    return { name, wide, soft: softEnds(hair.spec, name), firm: firmAt(hair.spec, name, wide), ribbons: { ...whole, indices: whole.indices.subarray(0, drawnAt(whole, share)) }, color: hair.colors[name] }
  }).filter((p) => p.ribbons.indices.length) : []

  const shades = parts.map((p) => shadeOf(p.name, hair!.spec))
  const greys = parts.map((p) => greyOf(p.name, hair!.spec, hair!.spec.grey))
  // Shadow of everything on the skin; of the hair where it covers more than the page lets through.
  const S = view.map ?? 1200, span = Math.max(0.45, view.span * 1.2)
  const lamp = eyeAt([view.target[0] + L[0] * 2, view.target[1] + L[1] * 2, view.target[2] + L[2] * 2], view.target, S / span, true)
  const solidMap = new Float32Array(S * S).fill(Infinity), hairMap = new Float32Array(S * S).fill(Infinity)
  for (const s of solids) raster(s.positions, s.indices, lamp, S, S, solidMap, (i, _t, _u, _v, z) => (solidMap[i] = z))
  const texel = new Float32Array(4), coarse = new Float32Array(4)
  const cover = (r: Ribbons, share: Float32Array, t: number, u: number, v: number, level: number, least = 0, wide = 1, firm = 1, closes = false) => {
    const A = r.indices[t], B = r.indices[t + 1], C = r.indices[t + 2], o = 1 - u - v
    const side = o * Math.sign(r.hair[A * 4]) + u * Math.sign(r.hair[B * 4]) + v * Math.sign(r.hair[C * 4])
    const along = o * r.hair[A * 4 + 2] + u * r.hair[B * 4 + 2] + v * r.hair[C * 4 + 2]
    sample((r.hair[A * 4 + 1] + 0.5 + side * 0.49) / ATLAS_COLUMNS, along, level, texel)
    if (closes && r.hair[A * 4 + 1] <= Column.wisp) sample((r.hair[A * 4 + 1] + 0.5 + side * 0.49) / ATLAS_COLUMNS, along, Math.min(level + CLOSED.coarser, CLOSED.most), coarse)
    else coarse[0] = 0
    // Faint coverage would show as an even grey rim; what is left of it gets firmer.
    const thin = o * share[A] + u * share[B] + v * share[C]
    const gone = wide > 1 && r.hair[A * 4 + 1] <= Column.wisp ? step(0.35, 0.9, o * r.hair[A * 4 + 3] + u * r.hair[B * 4 + 3] + v * r.hair[C * 4 + 3]) : 0
    const bare = isFlat(r.hair[A * 4 + 1]) ? texel[0] : Math.max(0, texel[0] * 1.45 - 0.17)
    if (coarse[0]) for (let k = 1, own = Math.min(1, texel[0] * 2); k < 4; k++) texel[k] = coarse[k] + (texel[k] - coarse[k]) * own
    const beside = closes && r.hair[A * 4 + 1] <= Column.wisp ? Math.max(step(LONE.from, LONE.to, coarse[0]), step(...LONE.end, o * r.hair[A * 4 + 3] + u * r.hair[B * 4 + 3] + v * r.hair[C * 4 + 3])) : 1
    const begun = hair!.spec.cut === 'tied' && r.hair[A * 4 + 1] <= Column.wisp ? step(0, FADES, o * r.hair[A * 4 + 3] + u * r.hair[B * 4 + 3] + v * r.hair[C * 4 + 3] - texel[2] * BEGINS) : 1
    return thin < least ? 0 : Math.min(1, Math.max(step(CLOSED.open, CLOSED.shut, coarse[0]), bare * (r.hair[A * 4 + 1] <= Column.wisp ? firm * beside : 1))) * thin * begun * (1 + (1 / wide - 1) * gone)
  }
  // The samples of a pixel fill in the same order everywhere, as alpha to coverage does on the card.
  const dither = (i: number, wide: number) => (((i % wide % ss) * (ss + 1) + (((i / wide) | 0) % ss) * ss * 2) % (ss * ss) + 0.5) / (ss * ss)
  // Grain between the few coverages a pixel can hold, as on the page.
  const grain = (i: number, own: number) => {
    const v = ((((i % w) / ss) | 0) * 0.06711056 + ((((i / w) | 0) / ss) | 0) * 0.00583715) % 1
    return ((((v * 52.9829189) % 1) + own * 97.31) % 1 - 0.5) / (2 * ss * ss)
  }
  for (const p of parts) {
    if (p.name !== 'head') continue
    const t = turned(p.ribbons, lamp, 0.5, p.wide, p.soft, hair!.spec.cut === 'tied')
    raster(t.positions, p.ribbons.indices, lamp, S, S, hairMap, (i, k, u, v, z) => { if (cover(p.ribbons, t.share, k, u, v, 2) > 0.4) hairMap[i] = z })
  }

  const depth = new Float32Array(w * h).fill(Infinity)
  const who = new Int16Array(w * h).fill(-1), tri = new Int32Array(w * h), bu = new Float32Array(w * h), bv = new Float32Array(w * h)
  const mark = (id: number) => (i: number, t: number, u: number, v: number, z: number) => { depth[i] = z; who[i] = id; tri[i] = t; bu[i] = u; bv[i] = v }
  solids.forEach((s, id) => raster(s.positions, s.indices, eye, w, h, depth, mark(id)))
  const turnedParts = parts.map((p, id) => {
    const t = turned(p.ribbons, eye, 0.62 * ss, p.wide, p.soft, hair!.spec.cut === 'tied')
    const put = mark(100 + id)
    // Nine samples share one reading of the texture's level, as a pixel does on the card.
    const levelOf = (k: number) => {
      const half = Math.abs(p.ribbons.hair[p.ribbons.indices[k] * 4])
      return Math.max(0, Math.round(Math.log2((128 / ((half * p.wide * 2 * eye.focal) / ss / far)) * 0.7)))
    }
    raster(t.positions, p.ribbons.indices, eye, w, h, depth, (i, k, u, v, z) => { const c = cover(p.ribbons, t.share, k, u, v, levelOf(k), p.name === 'lashes' ? LASH_END : 0, p.soft ? p.wide : 1, p.firm, !p.soft); if (c > 0.004 && c + grain(i, p.ribbons.mass[p.ribbons.indices[k] * 4 + 3]) > dither(i, w)) put(i, k, u, v, z) })
    return { ...t, levelOf }
  })

  const sum = new Float32Array(width * height * 3), covered = new Uint8Array(width * height)
  const ambient: V = [0, 0, 0], N: V = [0, 0, 0], T: V = [0, 0, 0], P: V = [0, 0, 0]
  const shadowAt = (map: Float32Array, p: V, bias: number) => {
    const d: V = [p[0] - lamp.at[0], p[1] - lamp.at[1], p[2] - lamp.at[2]]
    const x = S / 2 + dot(d, lamp.right) * lamp.focal, y = S / 2 - dot(d, lamp.up) * lamp.focal, z = dot(d, lamp.to)
    let lit = 0
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const u = (x + i) | 0, v = (y + j) | 0
      if (u < 0 || v < 0 || u >= S || v >= S || z < map[v * S + u] + bias) lit++
    }
    return lit / 49
  }
  for (let i = 0; i < w * h; i++) {
    const px = (((i / w) | 0) / ss | 0) * width + (((i % w) / ss) | 0)
    const c: V = [0, 0, 0]
    const id = who[i]
    if (id < 0) {
      const away = Math.hypot(((i % w) / w - BACKDROP.at[0]) / BACKDROP.reach[0], (((i / w) | 0) / h - BACKDROP.at[1]) / BACKDROP.reach[1])
      mixed(middle, corner, step(0, 1, away)).forEach((v, k) => (sum[px * 3 + k] += v))
      continue
    } else {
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
        around(N, turn, ambient)
        const behind = past(view.skull, P, rimAt), nr = dot(N, rimAt)
        const root = s.stubble ? o * s.stubble[A] + u * s.stubble[B] + v * s.stubble[C] : 0
        // As in src/render/skin.ts: what lies deep is darker, gets less of the sky and does not shine.
        const deep = s.cavity ? o * s.cavity[A] + u * s.cavity[B] + v * s.cavity[C] : 0
        // As in src/render/light.ts: where hair stands on the skin only the light that falls straight into it gets down.
        const parted = (facing: number) => (hair && hair.spec.cut !== 'shaved' && hair.spec.cut !== 'bald' ? 1 - step(0.35, 0.8, root) * (1 - step(0.55, 0.9, facing)) : 1)
        const shine = 0.03 * (1 - 0.95 * deep) * clamp(dot(N, unit([L[0] + V_[0], L[1] + V_[1], L[2] + V_[2]]))) ** 14
        for (let k = 0; k < 3; k++) {
          let base = o * s.colors[A * 3 + k] + u * s.colors[B * 3 + k] + v * s.colors[C * 3 + k]
          if (hair) base += (hair.colors.head[k] - base) * Math.min(1, root * 0.3)
          base *= 1 - 0.38 * deep
          const soft = clamp((nl + wrap[k]) / (1 + wrap[k])) ** 1.25
          c[k] = (base / Math.PI) * (key[k] * soft * lit * parted(nl) + ambient[k] * (1 - 0.6 * deep)) + key[k] * shine * lit * parted(nl) * step(0, 0.2, nl) + (base / Math.PI) * rim[k] * clamp((nr + wrap[k]) / (1 + wrap[k])) ** 1.25 * behind * parted(nr)
        }
      } else {
        const { ribbons: r, color } = parts[id - 100], t2 = turnedParts[id - 100]
        cover(r, t2.share, t, u, v, t2.levelOf(t), 0, 1, parts[id - 100].firm, !parts[id - 100].soft)
        for (let k = 0; k < 3; k++) {
          T[k] = o * r.tangents[A * 3 + k] + u * r.tangents[B * 3 + k] + v * r.tangents[C * 3 + k]
          N[k] = o * r.mass[A * 4 + k] + u * r.mass[B * 4 + k] + v * r.mass[C * 4 + k]
        }
        const near = texel[1], own = texel[2], lean = (texel[3] - 128 / 255) * Math.PI
        const side = unit([T[1] * V_[2] - T[2] * V_[1], T[2] * V_[0] - T[0] * V_[2], T[0] * V_[1] - T[1] * V_[0]])
        const t0 = unit(T), n0 = unit(N)
        const dir = unit([t0[0] * Math.cos(lean) + side[0] * Math.sin(lean), t0[1] * Math.cos(lean) + side[1] * Math.sin(lean), t0[2] * Math.cos(lean) + side[2] * Math.sin(lean)])
        const shade = shades[id - 100], mean = shade * (o * r.depth[A * 3] + u * r.depth[B * 3] + v * r.depth[C * 3]), less = shade * (o * r.depth[A * 3 + 1] + u * r.depth[B * 3 + 1] + v * r.depth[C * 3 + 1])
        const lock = r.mass[A * 4 + 3], single = r.hair[A * 4 + 1] === Column.hair
        const along = o * r.hair[A * 4 + 3] + u * r.hair[B * 4 + 3] + v * r.hair[C * 4 + 3]
        // White hairs are whole hairs; from afar their share is what remains.
        const all = greys[id - 100], some = clamp(all * (0.7 + 0.6 * lock)), g = some + (1 - some) * step(0.85, 0.95, all), far = clamp(t2.levelOf(t) / 2.5)
        const merged = step(...BLENDS, parts[id - 100].wide)
        const white = Math.min(1, g * (single ? 40 : 10)) * (single ? step(0.98 - g, 1.02 - g, (lock * 7.31) % 1) * (1 - merged) + g * merged : step(0.9 - g, 1.1 - g, own) * (1 - far) + g * far)
        const grey = parts[id - 100].name === 'beard' ? hair!.colors.grizzle : hair!.colors.white
        const p = clamp(1.12 - 0.3 * lock - 0.35 * (own - 0.5) - 0.07 * along, 0.5, 1.5)
        const reach = grownOut(hair!.spec.top), dye = step(reach * 0.3, reach, along), roots = parts[id - 100].name === 'head' ? hair!.colors.root : color
        const base = color.map((c, k) => { const x = roots[k] + (c - roots[k]) * dye; return (x + (grey[k] - x) * white) ** p }) as V
        const aged = o * r.depth[A * 3 + 2] + u * r.depth[B * 3 + 2] + v * r.depth[C * 3 + 2], inner = 1 - INNER * aged, shine = glossOf(hair!.spec, parts[id - 100].name) * (1 - Math.max(WORN * step(0.35, 0.9, along), aged)), floor = floorOf(parts[id - 100].name, color)
        const front = 0.22 + 0.78 * near, seenThrough = BEHIND * Math.max(0, mean - less * dot(n0, V_))
        for (const [to, light] of [[L, key], [rimAt, rim]] as const) {
          const seen = past(view.skull, P, to) * (to === L && parts[id - 100].name !== 'head' ? shadowAt(solidMap, P, 0.003) * shadowAt(hairMap, P, 0.003) : 1)
          if (seen) fibre(dir, n0, V_, to, light.map((v) => v * seen) as V, base, Math.exp(-0.75 * Math.max(0, mean - less * dot(n0, to) - seenThrough)) * front, Math.exp(-mean), (own - 0.5) * 0.22, c, 1, shine, floor, inner)
        }
        // The room: its light through the hair, and its windows as broad second shines.
        around(n0, turn, ambient)
        const sky = (0.18 + 0.82 * Math.exp(-0.5 * Math.max(0, mean - less * 0.85 - seenThrough))) * front
        for (let k = 0; k < 3; k++) c[k] += (ambient[k] * (base[k] ** 0.85 + floor) * sky) / Math.PI
        for (const { at, light } of panes) {
          const open = past(view.skull, P, at)
          fibre(dir, n0, V_, at, light.map((x) => x * open) as V, base, sky, Math.exp(-mean), (own - 0.5) * 0.22, c, 1.6, shine, floor, inner)
          for (let k = 0; k < 3; k++) c[k] += (light[k] * (1 - open) * base[k] ** 0.6 * front * AROUND) / Math.PI
        }
      }
    }
    const [r, g, b] = tone(c)
    if (id === 100) covered[px]++
    sum[px * 3] += r; sum[px * 3 + 1] += g; sum[px * 3 + 2] += b
  }
  const rgb = new Uint8Array(sum.length)
  for (let i = 0; i < sum.length; i++) rgb[i] = sum[i] / (ss * ss)
  // L* of the pixels that the hair of the head fills.
  const lightness: number[] = []
  covered.forEach((n, i) => {
    if (n < ss * ss) return
    const y = dot(linear((rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2]), [0.2126, 0.7152, 0.0722])
    lightness.push(y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y)
  })
  return { width, height, rgb, lightness, filled: Float32Array.from(covered, (n) => n / (ss * ss)) }
}
