import { ATLAS_COLUMNS, lockAtlas } from '../hair/atlas.ts'
import type { HairData } from '../hair/build.ts'
import { Column, isFlat, isRope } from '../hair/strand.ts'
import { greyOf, isLoose, toneOf } from '../hair/color.ts'
import { drawnAt, farOf, type Part } from '../hair/far.ts'
import { clamp, smoothstep } from '../head/math.ts'
import type { Person } from '../person/person.ts'
import { cross, lerp, normalize, type Vec3 } from '../person/vec.ts'
import type { Whole } from '../person/whole.ts'
import { COARSE_TILE, GRAIN, skinGrain } from '../skin/grain.ts'
import type { SkinPaint } from '../skin/paint.ts'
import { irisColor } from '../viewer/face/look.ts'
import type { Document, Surface } from './glb.ts'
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

let blotches: Uint8Array | undefined
export const SPAN = 0.34
/** Skin pigment is interpolated in linear light. The texture carries detail smaller than a triangle. */
export function complexion(whole: Whole, level: number) {
  const { head, moles } = whole, n = 1024 >> level
  const marks = moles.map(({ on, by, radius, tone }) => ({
    x: (head.positions[on * 3] + by[0]) / SPAN + 0.5, y: 0.5 - (head.positions[on * 3 + 1] + by[1] - head.origin[1]) / SPAN,
    r: radius / SPAN, tone,
  }))
  // The UV spans 34 cm at every resolution. Pore slopes are too fine to bake into this map.
  const coarse = blotches ??= skinGrain().coarse
  const at = Uint16Array.from({ length: n }, (_, i) => Math.floor(i * SPAN * GRAIN / (n * COARSE_TILE)) % GRAIN)
  return tile(n, (x, y) => {
    const i = 4 * (at[y] * GRAIN + at[x])
    let c = 248 + (coarse[i + 2] - 128) * 0.09
    for (const mark of marks) {
      const dx = x / n - mark.x, dy = y / n - mark.y
      c *= 1 - 0.48 * mark.tone * smoothstep(1.05, 0.05, (dx * dx + dy * dy) / (mark.r * mark.r))
    }
    return [byte(c + 1), byte(c), byte(c - 1)]
  })
}

export function skinPaint(p: SkinPaint, positions: Float32Array, origin?: Vec3) {
  const color = p.color.map((c, i) => {
    const v = Math.floor(i / 3)
    return clamp(c * (1 - 0.41 * p.cavity[v]) * (1 - 0.27 * p.stubble[v]) * 1.06, 0, 1)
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
      // Bake the small reflection of the studio window. An ordinary material cannot refract the iris.
      const window = smoothstep(0.83, 0.35, Math.hypot(u + 1.45, v - 2.2))
      return byte(255 * Math.max(window, light ** (1 / 2.2)))
    })
  })
}

export function weave() {
  return tile(64, (x, y) => {
    const c = byte(251 + 2 * Math.cos(x * Math.PI / 2) + 2 * Math.sin((y + 0.5 * x) * Math.PI / 2))
    return [c, c, c]
  })
}

let atlas: ReturnType<typeof lockAtlas> | undefined
const ink: (Promise<Uint8Array> | undefined)[] = []
// Extend strand color under transparent pixels before mipmapping. Find the closest
// opaque x on each row, then the lower envelope of squared distances along y.
function extendLocks(rgba: Uint8Array, width: number, height: number) {
  const nearest = new Int32Array(width * height).fill(-1)
  for (let c = 0; c < ATLAS_COLUMNS; c++) {
    const start = Math.round(c * width / ATLAS_COLUMNS), end = Math.round((c + 1) * width / ATLAS_COLUMNS)
    for (let y = 0; y < height; y++) {
      const row = width * y
      let found = -1
      for (let x = start; x < end; x++) {
        if (rgba[4 * (row + x) + 3]) found = x
        nearest[row + x] = found
      }
      found = -1
      for (let x = end - 1; x >= start; x--) {
        if (rgba[4 * (row + x) + 3]) found = x
        const left = nearest[row + x]
        if (found >= 0 && (left < 0 || found - x < x - left)) nearest[row + x] = found
      }
    }
  }
  const rows = new Int32Array(height), from = new Float64Array(height), cost = new Int32Array(height)
  for (let x = 0; x < width; x++) {
    let count = 0
    for (let y = 0; y < height; y++) {
      const nx = nearest[y * width + x]
      if (nx < 0) continue
      cost[y] = (x - nx) ** 2 + y ** 2
      while (count) {
        const prev = rows[count - 1]
        from[count] = (cost[y] - cost[prev]) / (2 * (y - prev))
        if (from[count] > from[count - 1]) break
        count--
      }
      if (!count) from[0] = -Infinity
      rows[count++] = y
    }
    if (!count) continue
    for (let y = 0, k = 0; y < height; y++) {
      while (k + 1 < count && from[k + 1] < y) k++
      const i = 4 * (y * width + x), row = rows[k] * width
      if (!rgba[i + 3]) rgba[i] = rgba[i + 1] = rgba[i + 2] = rgba[4 * (row + nearest[row + x])]
    }
  }
}

export function hairMap(level: number) {
  if (ink[level]) return ink[level]
  const { width: original, height, data } = (atlas ??= lockAtlas()).levels[level]
  const width = 2048 >> level, rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = 4 * (y * original + Math.floor((x + 0.5) / width * original)), j = 4 * (y * width + x)
    const c = byte(60 + 0.74 * data[i + 1] + 0.29 * data[i + 2])
    rgba[j] = rgba[j + 1] = rgba[j + 2] = c
    rgba[j + 3] = byte(data[i] * 1.05)
  }
  extendLocks(rgba, width, height)
  return ink[level] = png(width, height, rgba)
}

/** Open the ribbons against their own surface, so the export needs no camera-dependent vertex shader. */
export function ribbons(hair: HairData, part: Part, level: number) {
  // Match the page at portrait distance when baking the brow overlay.
  const pixel = part === 'brows' ? 0.0006 : [0.00012, 0.003, 0.012][level]
  const r = hair.parts[part], { wide, share } = farOf[part](pixel)
  const { positions: p, tangents: t, mass, hair: h, skinIndex, skinWeight } = r
  const positions = p.slice(), normals = new Float32Array(p.length), color = normals.slice(), uv = new Float32Array(p.length / 3 * 2)
  // A fixed card loses light between strands, especially in dark hair pulled straight.
  const dark = hair.spec.curl === 'straight' ? 1.4 : 1.25
  // Brows have no strand atlas. Pale strands and tightly layered coils already
  // pick up more light from the color extended under the transparent texels.
  const base = part === 'head' && hair.spec.curl === 'coily' ? 1 : dark
  const grey = greyOf(part, hair.spec, hair.spec.grey)
  for (let i = 0; i < p.length / 3; i++) {
    const a = i * 3, b = i * 4, tangent: Vec3 = [t[a], t[a + 1], t[a + 2]], out: Vec3 = [mass[b], mass[b + 1], mass[b + 2]]
    const column = h[b + 1], side = i % 2 ? 1 : -1
    const across = normalize(cross(tangent, out)), turn = cross(across, tangent)
    // Hair cards that all lie flat lose the outline of a curl in profile. Fan them about their tangents.
    const roll = isFlat(column) || isRope(column) ? 0 : ((mass[b + 3] * 43.7 % 1) - 0.5) * 1.4 * smoothstep(0.08, 0.35, h[b + 3])
    const curled = column === Column.curl || column === Column.coil || column === Column.ringlet || column === Column.mirrored
    const width = Math.abs(h[b]) * (isRope(column) ? 1 : wide)
    const white = part === 'beard' ? hair.colors.grizzle : hair.colors.white
    // Wide locks share a vertex color. Average the pigments once gray hairs are
    // common enough to cover a lock, while individual strands can still stand out.
    const mixed = (part === 'beard' && grey >= 0.01) || (part === 'head' && grey >= 0.1)
    const patch = mixed && column !== Column.hair && grey < 1
    const tone = patch ? lerp(hair.colors[part], white, clamp((0.7 + 0.6 * mass[b + 3]) * grey, 0, 1))
      : mass[b + 3] < grey ? white : hair.colors[part]
    const gain = part === 'brows' ? 0.78 : base + (1.28 - base) * smoothstep(0.08, 0.32, toneOf(tone))
    for (let k = 0; k < 3; k++) {
      positions[a + k] += (across[k] + roll * turn[k]) * width * side
      normals[a + k] = out[k] + (curled ? 0.36 : 0.12) * across[k] * (side - roll)
      color[a + k] = clamp(gain * tone[k] ** 0.64 * (0.76 + 0.44 * mass[b + 3]), 0, 1)
    }
    uv.set([(h[b + 1] + side * 0.49 + 0.5) / ATLAS_COLUMNS, h[b + 2]], i * 2)
  }
  return { positions, normals, uv, color, skinIndex, skinWeight, indices: r.indices.subarray(0, drawnAt(r, share)) }
}

/** Pick a material for each triangle without drawing overlapping copies that cast shadows in Cycles. */
export function ribbonLayers(doc: Document, hair: HairData, level: number, strands: number, earY: number, editable: boolean) {
  const { spec } = hair, specular = spec.curl === 'straight' ? 0.55 : 0.42
  let short: number | undefined
  const finish = { cutoff: 0.32, specular }
  const regular = () => short ??= doc.material('Hair', 0.83, undefined, strands, finish)
  return (part: Exclude<Part, 'brows'>): Surface[] => {
    const r = ribbons(hair, part, level)
    if (!r.indices.length) return []
    // The upper ribbons turn their backs to the camera as the lids close.
    if (part === 'lashes' && editable) {
      return [{ ...r, material: doc.material('Lashes', 0.83, undefined, strands, { ...finish, doubleSided: true }) }]
    }
    function split(first: (a: number, b: number, c: number) => boolean, one: () => number, two: () => number) {
      const groups: number[][] = [[], []]
      for (let i = 0; i < r.indices.length; i += 3) {
        const a = r.indices[i], b = r.indices[i + 1], c = r.indices[i + 2]
        groups[first(a, b, c) ? 0 : 1].push(a, b, c)
      }
      return groups.flatMap((group, i) => group.length
        ? [{ ...r, indices: Uint32Array.from(group), material: i ? two() : one() }] : [])
    }
    if (part === 'head' && ['medium', 'long', 'tied', 'braids', 'locs'].includes(spec.cut)) {
      // Show the underside of hanging locks. Flipping normals at the crown would leave a black rim.
      const cutoff = spec.cut === 'long' ? 0.12 : 0.32, y = (v: number) => hair.parts.head.positions[3 * v + 1]
      // Start at the bend of each long lock. One horizontal cut leaves a visible step at the temple.
      const falling = (v: number) => isLoose(spec) && hair.parts.head.tangents[3 * v + 1] <= -0.66
      return split((a, b, c) => Math.min(y(a), y(b), y(c)) >= earY && !falling(a),
        spec.cut === 'long' ? () => doc.material('Long hair', 0.83, undefined, strands, { cutoff, specular }) : regular,
        () => doc.material('Hanging hair', 0.83, undefined, strands, { cutoff, specular, doubleSided: true }))
    }
    if (part === 'head' && spec.cut === 'short' && spec.way === 'forward') {
      // Locks that hang over the forehead taper in the atlas. Preserve those partial texels.
      return split(v => {
        const column = hair.parts.head.hair[4 * v + 1]
        // Dense coils support the silhouette. The wisps between them can fade.
        return column === Column.coil || column === Column.clipped || (column === Column.hair && spec.crown === 0)
      }, regular, () => doc.material('Fringe', 0.83, undefined, strands, { blend: 0.9, specular: specular * 0.8 }))
    }
    const full = spec.beard === 'full'
    // Stubble has only individual hairs. A white, full beard needs its opaque volume.
    if (part === 'beard' && spec.beard !== 'stubble' && !(full && greyOf(part, spec, spec.grey) >= 1)) {
      // The shade seed is constant along a ribbon. Scramble it so dark and pale hairs mix in both layers.
      const fraction = full ? 0.44 : 0.37
      return split(v => hair.parts.beard.mass[4 * v + 3] * 43.7 % 1 < fraction,
        () => doc.material('Beard strands', 0.83, undefined, strands, { cutoff: full ? 0.47 : 0.43, specular: 0.25 }),
        () => doc.material('Beard', 0.83, undefined, strands, { blend: full ? 0.92 : 0.61, specular: 0.25 }))
    }
    return [{ ...r, material: regular() }]
  }
}
