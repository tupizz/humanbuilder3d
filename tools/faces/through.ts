/**
 * What of the inside of a mouth is seen through the skin, as somebody looking at the face would see it: rays go through the mouth from several sides, and one that meets a tooth, a gum,
 * the tongue or the lining first and right behind it skin that faces the eye has gone through a face with a hole. Rays that enter between the lips meet no such skin, for what lies there faces inwards.
 * Each side of a mouth is judged from the front and from its own side: from the other one a tooth is rightly seen before the skin beyond the corner.
 */
import { Region } from '../../src/head/cage.ts'
import type { Built } from '../../src/head/base/face.ts'
import { INNER, type Inner, type Mouth } from '../../src/head/base/mouth.ts'

/** Metres from ray to ray, how far around the mouth they go, how far behind the inner thing the skin may lie, and the sides in degrees. */
const STEP = 0.00025, WIDE = 0.05, UP = 0.03, DOWN = 0.05, BEHIND = 0.004, SIDES = [-65, -35, 0, 35, 65]
const PARTS = ['upper', 'lower', 'gums', 'tongue', 'lining'] as const
export type Through = Record<(typeof PARTS)[number], { /** square millimetres, from the side that shows most */ area: number; /** how far the worst place stands out along the ray, mm */ deep: number }>

function lay(width: number, height: number, triangles: ArrayLike<number>, at: (v: number) => readonly [number, number, number], put: (pixel: number, z: number) => void) {
  for (let t = 0; t < triangles.length; t += 3) {
    const [ax, ay, az] = at(triangles[t]), [bx, by, bz] = at(triangles[t + 1]), [cx, cy, cz] = at(triangles[t + 2]), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (!area) continue
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), right = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx))), low = Math.max(0, Math.ceil(Math.min(ay, by, cy))), high = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)))
    for (let y = low; y <= high; y++) for (let x = left; x <= right; x++) {
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, w = 1 - u - v
      if (u >= 0 && v >= 0 && w >= 0) put(y * width + x, u * az + v * bz + w * cz)
    }
  }
}

export function through({ head: { positions, indices, zone, landmarks: { sto } }, parts }: Built, sides = SIDES): Through {
  const width = Math.round((2 * WIDE) / STEP), height = Math.round((UP + DOWN) / STEP), outer: number[] = [], lips: number[] = [], lining: number[] = []
  const near = (v: number) => positions[v * 3 + 1] > sto[1] - DOWN - 0.01 && positions[v * 3 + 1] < sto[1] + UP + 0.01 && positions[v * 3 + 2] > sto[2] - 0.08
  for (let t = 0; t < indices.length; t += 3) {
    const face = [indices[t], indices[t + 1], indices[t + 2]]
    if (!face.every(near)) continue
    if (face.every((v) => zone[v] === Region.lip)) lips.push(...face)
    else if (face.every((v) => zone[v] === Region.skin || zone[v] === Region.lip)) outer.push(...face)
    else if (face.some((v) => zone[v] === Region.mouth)) lining.push(...face)
  }
  const out = Object.fromEntries(PARTS.map((name) => [name, { area: 0, deep: 0 }])) as Through
  for (const side of sides) {
    const a = (side * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
    // across, up and towards the eye, in steps for the first two and metres for the last
    const eye = (p: Float32Array) => (v: number) => [((p[v * 3] * c - (p[v * 3 + 2] - sto[2]) * s) + WIDE) / STEP, (p[v * 3 + 1] - sto[1] + DOWN) / STEP, p[v * 3] * s + (p[v * 3 + 2] - sto[2]) * c] as const
    const first = new Float32Array(width * height).fill(-1), what = new Int8Array(width * height).fill(-1), own = eye(positions)
    /** the triangles that turn towards the eye: the page draws no others of the skin, and the lining is skin */
    const seenOf = (list: number[]) => { const facing: number[] = []; for (let t = 0; t < list.length; t += 3) { const [p, q, r] = [own(list[t]), own(list[t + 1]), own(list[t + 2])]; if ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]) > 0) facing.push(list[t], list[t + 1], list[t + 2]) } return facing }
    PARTS.forEach((name, i) => {
      const p = name === 'lining' ? positions : parts[name].positions
      lay(width, height, name === 'lining' ? seenOf(lining) : parts[name].indices, eye(p), (pixel, z) => { if (z > first[pixel]) (first[pixel] = z), (what[pixel] = i) })
    })
    // only skin that faces the eye, and the foremost of it; the red of the lips from the front alone, for from the side the inner face of the far lip is seen through an open mouth
    const facing = seenOf(side ? outer : [...outer, ...lips])
    const skin = new Float32Array(width * height).fill(-1)
    lay(width, height, facing, own, (pixel, z) => { if (z > skin[pixel]) skin[pixel] = z })
    const seen = PARTS.map(() => ({ count: 0, deep: 0 }))
    for (let i = 0; i < first.length; i++) if (what[i] >= 0 && skin[i] > -1 && first[i] > skin[i] + 1e-6 && first[i] < skin[i] + BEHIND && ((i % width) * STEP - WIDE) * c * s + first[i] * s * s >= -0.002 * Math.abs(s)) seen[what[i]].count++, (seen[what[i]].deep = Math.max(seen[what[i]].deep, first[i] - skin[i]))
    PARTS.forEach((name, i) => { out[name].area = Math.max(out[name].area, seen[i].count * (STEP * 1000) ** 2); out[name].deep = Math.max(out[name].deep, seen[i].deep * 1000) })
  }
  return out
}
export const worst = (seen: Through) => Object.values(seen).reduce((a, b) => ({ area: a.area + b.area, deep: Math.max(a.deep, b.deep) }), { area: 0, deep: 0 })

/** A face with an expression and with the inside of the mouth that was fitted for it, as the page puts them together. */
export function opened(built: Built, mouth: Mouth, jaw: Record<Inner, Float32Array>, open = 0): Built {
  const positions = built.head.positions.slice()
  mouth.lining.at.forEach((v, i) => { for (let k = 0; k < 3; k++) positions[v * 3 + k] += mouth.lining.by[i * 3 + k] })
  return { ...built, head: { ...built.head, positions }, parts: { ...built.parts, ...Object.fromEntries(INNER.map((name) => [name, { indices: mouth.parts[name].indices, positions: mouth.parts[name].positions.map((p, i) => p + open * jaw[name][i]) }])) } }
}
