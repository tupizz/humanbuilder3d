import { ATLAS_COLUMNS, lockAtlas } from '../hair/atlas.ts'
import type { HairData } from '../hair/build.ts'
import { greyOf } from '../hair/color.ts'
import { drawnAt, farOf, type Part } from '../hair/far.ts'
import { clamp, smoothstep } from '../head/math.ts'
import type { Person } from '../person/person.ts'
import { cross, normalize, type Vec3 } from '../person/vec.ts'
import type { Whole } from '../person/whole.ts'
import { GRAIN, skinGrain } from '../skin/grain.ts'
import type { SkinPaint } from '../skin/paint.ts'
import { irisColor } from '../viewer/face/look.ts'
import { png } from './png.ts'

const byte = (x: number) => Math.round(clamp(x, 0, 255))
export function linear(color: number | string) {
  const rgb = typeof color === 'string' ? parseInt(color.slice(1), 16) : color
  return [16, 8, 0].map(n => {
    const c = ((rgb >> n) & 255) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
}

function tile(n: number, sample: (x: number, y: number) => number[]) {
  const pixels = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4
    pixels.set(sample(x, y), i)
    pixels[i + 3] = 255
  }
  return png(n, n, pixels)
}

let grain: ReturnType<typeof skinGrain> | undefined
const SPAN = 0.34
/** Skin pigment is interpolated in linear light. The texture carries detail smaller than a triangle. */
export function complexion(whole: Whole, level: number) {
  const { head, moles } = whole, n = 1024 >> level
  const marks = moles.map(({ on, by, radius, tone }) => ({
    x: (head.positions[on * 3] + by[0]) / SPAN + 0.5, y: 0.5 - (head.positions[on * 3 + 1] + by[1] - head.origin[1]) / SPAN,
    r: radius / SPAN, tone,
  }))
  const { coarse, fine } = grain ??= skinGrain()
  return tile(n, (x, y) => {
    const i = 4 * ((y % GRAIN) * GRAIN + x % GRAIN)
    let c = 250 + (coarse[i + 2] - 128) * 0.09 - Math.abs(fine[i] - 128) * 0.32
    for (const mark of marks) {
      const dx = x / n - mark.x, dy = y / n - mark.y
      c *= 1 - 0.7 * mark.tone * smoothstep(1.5, 0.45, (dx * dx + dy * dy) / (mark.r * mark.r))
    }
    return [byte(c + 1), byte(c), byte(c - 1)]
  })
}

export function skinPaint(p: SkinPaint, positions: Float32Array, origin?: Vec3) {
  const color = p.color.map((c, i) => {
    const v = Math.floor(i / 3)
    return clamp(c * (1 - 0.56 * p.cavity[v]) * (1 - 0.27 * p.stubble[v]) * 1.06, 0, 1)
  })
  const uv = new Float32Array(positions.length / 3 * 2)
  for (let v = 0; v < uv.length / 2; v++) {
    const x = positions[3 * v], y = positions[3 * v + 1], z = positions[3 * v + 2]
    // Clamp the back of the head and the body outside the band occupied by facial marks.
    uv[v * 2] = 0.5 + x / SPAN
    uv[v * 2 + 1] = origin ? 0.5 - (y - origin[1]) / SPAN : 0.04
    if (!origin || z < origin[2] + 0.025) uv[v * 2 + 1] = 0.04 + 0.02 * Math.sin(100 * y)
  }
  return { color, uv }
}

export function iris(person: Person, level: number) {
  const color = linear(irisColor(person)), n = 256 >> level
  return tile(n, (x, y) => {
    const u = 30 * ((x + 0.5) / n - 0.5), v = 30 * (0.5 - (y + 0.5) / n)
    const r = Math.hypot(u, v), a = Math.atan2(v, u)
    const fibres = 1.08 + 0.19 * Math.sin(a * 65 + Math.sin(a * 31 + r)) + 0.16 * Math.cos(a * 107 - r * 0.7)
    const shade = (0.22 + 0.78 * smoothstep(5, 0.6, v + u * u / 40)) * (1 - 0.65 * smoothstep(5, 11, Math.abs(u)))
    const edge = smoothstep(5.1, 5.95, r), pupil = smoothstep(1.66, 1.9, r)
    return color.map((c, k) => {
      const tint = c * fibres * (1 - 0.88 * smoothstep(4.3, 5.5, r))
      const light = ((tint * pupil + 0.0015 * (1 - pupil)) * (1 - edge) + [0.38, 0.337, 0.295][k] * edge) * shade
      return byte(255 * light ** (1 / 2.2))
    })
  })
}

export function weave() {
  return tile(64, (x, y) => {
    const c = byte(245 + 5 * Math.cos(x * Math.PI / 2) + 5 * Math.sin((y + 0.5 * x) * Math.PI / 2))
    return [c, c, c]
  })
}

let atlas: ReturnType<typeof lockAtlas> | undefined
const ink: (Promise<Uint8Array> | undefined)[] = []
export function hairMap(level: number) {
  if (ink[level]) return ink[level]
  const { width, height, data } = (atlas ??= lockAtlas()).levels[level]
  const rgba = new Uint8Array(data.length).fill(255)
  for (let i = 0; i < rgba.length; i += 4) {
    const c = byte(230 + 0.18 * data[i + 2])
    rgba[i] = rgba[i + 1] = rgba[i + 2] = c
    rgba[i + 3] = byte(data[i] * 1.7)
  }
  return ink[level] = png(width, height, rgba)
}

/** Open the ribbons against their own surface, so the export needs no camera-dependent vertex shader. */
export function ribbons(hair: HairData, part: Part, level: number) {
  const r = hair.parts[part], { wide, share } = farOf[part]([0.00012, 0.003, 0.012][level])
  const { positions: p, tangents: t, mass, hair: h, skinIndex, skinWeight } = r
  const positions = p.slice(), normals = new Float32Array(p.length), color = normals.slice(), uv = new Float32Array(p.length / 3 * 2)
  const grey = greyOf(part, hair.spec, hair.spec.grey)
  for (let i = 0; i < p.length / 3; i++) {
    const a = i * 3, b = i * 4, tangent: Vec3 = [t[a], t[a + 1], t[a + 2]], out: Vec3 = [mass[b], mass[b + 1], mass[b + 2]]
    const across = normalize(cross(tangent, out)), side = i % 2 ? 1 : -1
    const width = Math.abs(h[b]) * (i * 3 < r.ropes ? 1 : wide)
    const white = part === 'beard' ? hair.colors.grizzle : hair.colors.white
    const tone = mass[b + 3] < grey ? white : hair.colors[part]
    for (let k = 0; k < 3; k++) {
      positions[a + k] += across[k] * width * side
      normals[a + k] = out[k]
      color[a + k] = clamp(tone[k] ** 0.84 * (0.87 + 0.26 * mass[b + 3]), 0, 1)
    }
    uv.set([(h[b + 1] + side * 0.49 + 0.5) / ATLAS_COLUMNS, h[b + 2]], i * 2)
  }
  return { positions, normals, uv, color, skinIndex, skinWeight, indices: r.indices.subarray(0, drawnAt(r, share)) }
}
