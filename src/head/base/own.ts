// What the model of heads gives everybody alike and people do not share: the size and set of the ears, the height of
// the skull, the line of the mouth. Every push is smooth and is laid over the head before any expression.
import { createRng } from '../../person/rng.ts'
import type { Person } from '../../person/person.ts'
import { clamp, distance, lerp, smoothstep, type V3 } from '../math.ts'

export type Ear = { vertices: Uint32Array; weights: Float32Array; rim: Uint32Array; near: number[][] }

/** Both ears, left first: how far each vertex goes with the ear, and the rim where it grows from the head. */
export function findEars(positions: ArrayLike<number>, skin: Uint32Array, indices: Uint32Array, isEar: (vertex: number) => boolean): Ear[] {
  const near = Array.from(skin, () => new Set<number>())
  for (let t = 0; t < indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) near[indices[t + a]].add(indices[t + b]), near[indices[t + b]].add(indices[t + a])
  return [1, -1].map((side) => {
    const ear = Array.from(skin, (v) => isEar(v) && positions[v * 3] * side > 0)
    // Outside the ear the skin follows less and less, over the next rows of the mesh.
    let weights = Float32Array.from(ear, Number)
    for (let pass = 0; pass < 6; pass++) weights = weights.map((w, i) => (ear[i] ? 1 : (w + [...near[i]].reduce((sum, j) => sum + weights[j], 0) / near[i].size) / 2))
    const all = [...skin.keys()], moved = all.filter((i) => weights[i] > 0.004)
    return {
      vertices: Uint32Array.from(moved, (i) => skin[i]), weights: Float32Array.from(moved, (i) => weights[i]),
      rim: Uint32Array.from(all.filter((i) => ear[i] && [...near[i]].some((j) => !ear[j])), (i) => skin[i]),
      near: moved.map((i) => Array.from(near[i], (j) => skin[j])),
    }
  })
}

/** Millimetres, women then men: the spread of ANSUR II (docs/SOURCES.md). */
const EAR = { length: [3.9, 4.5], out: [2.7, 3] }
/** The model sets the ears lower than people wear them (docs/face-base.md). */
const RAISE = 0.009
/** The skull of the model is short above the brows and behind the ears, women then men (docs/face-base.md). */
const SKULL = { up: [0.0062, 0.008], back: [0.0022, 0.0046] }
/** The lids of the model meet before the inner corner: how far the end of the slit and the corner itself go towards the nose. */
const CORNER = { slit: [0.0033, 0.0038], corner: [0.001, 0.0015] }

/** How far up from its end the lobe is rounded, metres. */
const ROUND = 0.009

/** The model ends every ear in a point at its lower front corner, joined to the cheek. The corner is worn round, then the edge behind it hangs lower than the corner. */
function roundLobe(all: Float32Array, skin: Uint32Array, { vertices, weights, near }: Ear, side: number) {
  const at = (v: number): V3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]], ear = vertices.filter((_, i) => weights[i] === 1), lowest = () => ear.reduce((low, v) => (all[v * 3 + 1] < all[low * 3 + 1] ? v : low))
  const tip = at(lowest()), much = Array.from(vertices, (v) => 0.8 * smoothstep(0.012, 0.003, distance(at(v), tip)))
  const worn = [...vertices.keys()].filter((i) => much[i] > 0), next = new Float64Array(worn.length * 3)
  for (let pass = 0; pass < 16; pass++) {
    worn.forEach((i, n) => {
      for (let k = 0; k < 3; k++) {
        let sum = 0
        for (const j of near[i]) sum += all[j * 3 + k]
        next[n * 3 + k] = lerp(all[vertices[i] * 3 + k], sum / near[i].length, much[i])
      }
    })
    worn.forEach((i, n) => { for (let k = 0; k < 3; k++) all[vertices[i] * 3 + k] = next[n * 3 + k] })
  }
  const [, low] = at(lowest()), front = tip[2]
  for (const v of skin) {
    const behind = (front - all[v * 3 + 2]) * 1000, above = (all[v * 3 + 1] - low) * 1000
    if (behind < -12 || behind > 24 || all[v * 3] * side < 0.03) continue
    const up = 7 * Math.exp(-Math.max(0, behind) / 3.8) - 2.5
    all[v * 3 + 1] += (up / 1000) * smoothstep(-12, -2, behind) * smoothstep(24, 12, behind) * smoothstep(20, 3, above) * smoothstep(-14, -1, above)
  }
  // From the front the lobe ends in a flat cut with a sharp outer corner: the edge bends in towards the neck like the rim of a coin.
  const end = at(lowest())[1], lobe = Array.from(ear).filter((v) => all[v * 3 + 1] < end + ROUND), out = lobe.map((v) => all[v * 3] * side), outer = Math.max(...out), inner = Math.min(...out)
  for (const [i, v] of lobe.entries()) {
    const left = 1 - (all[v * 3 + 1] - end) / ROUND, share = clamp((out[i] - inner) / (outer - inner), 0, 1)
    all[v * 3] -= side * Math.min(ROUND, 0.7 * (outer - inner)) * share * (1 - Math.sqrt(1 - left * left))
  }
}

export function shapeOwn(all: Float32Array, skin: Uint32Array, ears: Ear[], person: Person, mouth: { middle: V3; corner: V3 }, eyes: { slit: V3; corner: V3 }[], brow: number) {
  const random = createRng(person.seed, 'face.apart'), draw = (limit = 2) => clamp(random.normal(), -limit, limit)
  const by = ([woman, man]: number[]) => woman + (man - woman) * person.sex

  // The ears are drawn by themselves, not with the face: how long, and how far they stand out.
  const long = by(EAR.length) * draw(), out = by(EAR.out) * draw(), tilt = 0.07 * draw()
  for (const ear of ears) {
    const { vertices, weights, rim } = ear
    const root: V3 = [0, 0, 0]
    for (const v of rim) for (let k = 0; k < 3; k++) root[k] += all[v * 3 + k] / rim.length
    const side = Math.sign(root[0])
    let low = Infinity, high = -Infinity, far = 0, reach = 0
    vertices.forEach((v, i) => {
      if (weights[i] < 1) return
      low = Math.min(low, all[v * 3 + 1])
      high = Math.max(high, all[v * 3 + 1])
      if (all[v * 3] * side > far) (far = all[v * 3] * side), (reach = Math.max(0.012, root[2] - all[v * 3 + 2]))
    })
    // Departures from the average ear (18 mm from root to edge), of which each head keeps a third of its own.
    const usual = 0.0585 + 0.0045 * person.sex, height = high - low, size = clamp((usual + (height - usual) / 3 + long / 1000) / height, 0.8, 1.2)
    const angle = Math.asin(clamp((out / 1000 - (far - Math.abs(root[0]) - 0.018) * (2 / 3)) / reach, -0.4, 0.4)) * side
    const [c, s, a, b] = [Math.cos(angle), Math.sin(angle), Math.cos(tilt), Math.sin(tilt)]
    vertices.forEach((v, i) => {
      const p = [0, 1, 2].map((k) => (all[v * 3 + k] - root[k]) * size)
      // A turn about the upright line of the root swings the back of the ear; a second one leans it in its own plane.
      const x = p[0] * c - p[2] * s, z = p[2] * c + p[0] * s, moved = [x, p[1] * a - z * b, z * a + p[1] * b]
      for (let k = 0; k < 3; k++) all[v * 3 + k] += weights[i] * (root[k] + moved[k] - all[v * 3 + k])
    })
    // All the skin around an ear goes up with it, or the lobe tears from the cheek.
    for (const v of skin) {
      const x = all[v * 3], y = all[v * 3 + 1], z = all[v * 3 + 2]
      if (x * side <= 0.03) continue
      const off = Math.hypot(Math.max(low - y, 0, y - high), Math.max(Math.abs(z - root[2] + 0.008) - 0.02, 0))
      all[v * 3 + 1] += RAISE * smoothstep(0.036, 0.008, off) * smoothstep(0.03, 0.055, x * side)
    }
    roundLobe(all, skin, ear, side)
  }

  for (const { slit, corner } of eyes) {
    const side = Math.sign(slit[0]), from = Math.abs(slit[0]), to = Math.abs(corner[0]), [most, least] = [by(CORNER.slit), by(CORNER.corner)]
    for (const v of skin) {
      if (all[v * 3 + 2] <= corner[2] - 0.03) continue
      const x = all[v * 3] * side, y = all[v * 3 + 1], along = clamp((x - to) / (from - to), 0, 1), line = corner[1] + (slit[1] - corner[1]) * along
      const near = Math.exp(-(((y - line) / 0.007) ** 2)) * smoothstep(corner[2] - 0.03, corner[2] - 0.018, all[v * 3 + 2])
      if (near > 0.001) all[v * 3] -= side * near * (least + (most - least) * along) * smoothstep(from + 0.01, from, x) * smoothstep(to - 0.009, to, x)
    }
  }

  // Skulls differ in height twice as much as the model shows; and foreheads in how they lean.
  let top = 0
  for (const v of skin) top = Math.max(top, all[v * 3 + 1])
  const taller = by(SKULL.up) + 0.0045 * draw(1.8), lean = 0.0028 * draw(1.8), behind = by(SKULL.back), ear = ears[0].rim.reduce((sum, v) => sum + all[v * 3 + 2], 0) / ears[0].rim.length, low = ears[0].rim.reduce((sum, v) => sum + all[v * 3 + 1], 0) / ears[0].rim.length
  // The line between the lips: corners up or down, a dip or a bow in the middle, a little askew.
  const young = smoothstep(42, 24, person.age), corners = 0.0009 + 0.0005 * young + 0.0011 * draw() * (1 - 0.5 * young), bow = 0.00045 * draw(), askew = 0.0004 * draw()
  const { middle, corner } = mouth
  for (const v of skin) {
    const x = all[v * 3], y = all[v * 3 + 1], z = all[v * 3 + 2], up = clamp((y - brow - 0.008) / (top - brow - 0.008), 0, 1)
    if (up > 0) {
      all[v * 3 + 1] += taller * up * up
      all[v * 3 + 2] += lean * Math.sin(Math.PI * Math.min(1, up * 1.15)) * smoothstep(0.03, 0.08, z)
    }
    if (z < ear) all[v * 3 + 2] -= behind * smoothstep(ear, ear - 0.07, z) * smoothstep(low - 0.03, low + 0.015, y)
    const u = x / corner[0], close = Math.exp(-(((y - middle[1]) / 0.011) ** 2)) * smoothstep(middle[2] - 0.045, middle[2] - 0.022, z)
    if (close > 0.001) all[v * 3 + 1] += close * (corners * Math.exp(-(((Math.abs(u) - 1.05) / 0.5) ** 2)) + bow * (1 - (u / 0.3) ** 2) * Math.exp(-((u / 0.3) ** 2)) + askew * u * Math.exp(-(u * u) / 2))
  }
}
