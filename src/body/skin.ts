/**
 * The skin of a person at rest: an average body and columns added to it, learned from real people.
 * Based on MHR, Copyright (c) Meta Platforms, Inc. and affiliates, Apache 2.0 (docs/licences/mhr.txt).
 */
import type { JoinedPerson } from '../person/join.ts'
import { regionId, vertexNormals } from '../person/part.ts'
import type { Solution } from '../person/solve.ts'
import { unpack } from './packed.ts'

/** What each triangle is. */
export const MARK = { body: 0, hidden: 1, head: 2, shirt: 3, shorts: 4, shoe: 5, palm: 6, sole: 7, nail: 8 } as const

export interface SkinData {
  count: number
  indices: Uint32Array
  mark: Uint8Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  /** the average body, then what one unit of each number of a person adds */
  columns: Float32Array[]
  shoe: ShoePlan
}

export async function readSkin(bytes: Uint8Array): Promise<SkinData> {
  const file = await unpack(bytes)
  const steps = file.array('triangles') as Int16Array, indices = new Uint32Array(steps.length)
  for (let i = 0; i < steps.length; i++) indices[i] = (steps[i] + (i > 2 ? indices[i - 3] : 0)) & 0xffff
  const weights = file.array('skinWeight') as Uint16Array, count = weights.length / 4, skinWeight = new Float32Array(weights.length)
  for (let v = 0; v < count; v++) {
    const sum = weights[v * 4] + weights[v * 4 + 1] + weights[v * 4 + 2] + weights[v * 4 + 3]
    for (let k = v * 4; k < v * 4 + 4; k++) skinWeight[k] = weights[k] / sum
  }
  const mark = Uint8Array.from(file.array('mark'))
  const columns = [...file.rows('average', count), ...file.rows('shapes', count), ...file.rows('sizes', count)]
  return { count, indices, mark, skinIndex: Uint16Array.from(file.array('skinIndex')), skinWeight, columns, shoe: planShoe(count, indices, mark) }
}

/** The bare body in the units of the model, before it is scaled to the person. */
export function bare(data: SkinData, numbers: ArrayLike<number>, out = new Float32Array(data.count * 3)): Float32Array {
  out.set(data.columns[0])
  for (let c = 1; c < data.columns.length; c++) {
    const w = numbers[c], column = data.columns[c]
    if (w) for (let i = 0; i < out.length; i++) out[i] += w * column[i]
  }
  return out
}

/** The dressed person at rest: metres, soles on the floor, ankles over the origin. */
export function learnedSkin(data: SkinData, person: Solution): JoinedPerson {
  const positions = bare(data, person.numbers)
  let low = Infinity
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i])
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= person.scale
    positions[i + 1] = (positions[i + 1] - low) * person.scale
    positions[i + 2] = (positions[i + 2] - person.ankle) * person.scale
  }
  wearShoes(data, positions, person.scale)
  const uvs = new Float32Array(data.count * 2), region = new Uint8Array(data.count), garment = regionId('garment')
  for (let v = 0; v < data.count; v++) {
    uvs[v * 2] = 0.5 + Math.atan2(positions[v * 3], positions[v * 3 + 2]) / (2 * Math.PI)
    uvs[v * 2 + 1] = positions[v * 3 + 1] / person.height
  }
  data.mark.forEach((k, t) => {
    if (k === MARK.shirt || k === MARK.shorts || k === MARK.shoe || k === MARK.sole) for (let i = t * 3; i < t * 3 + 3; i++) region[data.indices[i]] = garment
    if (k === MARK.palm) for (let i = t * 3; i < t * 3 + 3; i++) region[data.indices[i]] ||= regionId('palm')
  })
  return { positions, indices: data.indices, normals: vertexNormals(positions, data.indices), uvs, skinIndex: data.skinIndex, skinWeight: data.skinWeight, region, morphs: {}, headVertex: new Uint32Array(0) }
}

interface ShoePlan { feet: [number[], number[]]; edge: Uint8Array; under: Uint8Array; near: number[][] }

function planShoe(count: number, indices: Uint32Array, mark: Uint8Array): ShoePlan {
  const leather = new Uint8Array(count), sole = new Uint8Array(count), skin = new Uint8Array(count)
  indices.forEach((v, i) => ((mark[(i / 3) | 0] === MARK.shoe ? leather : mark[(i / 3) | 0] === MARK.sole ? sole : skin)[v] = 1))
  const worn = (v: number) => (leather[v] || sole[v]) && !skin[v]
  const near: number[][] = Array.from({ length: count }, () => [])
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i], b = indices[i % 3 === 2 ? i - 2 : i + 1]
    if (worn(a) && worn(b)) near[a].push(b), near[b].push(a)
  }
  const reach = (from: number) => {
    const seen = new Set([from]), queue = [from]
    for (const v of queue) for (const u of near[v]) if (!seen.has(u)) seen.add(u), queue.push(u)
    return [...seen].sort((a, b) => a - b)
  }
  const first = near.findIndex((l) => l.length), one = reach(first), rest = new Set(one)
  const other = reach(near.findIndex((l, v) => l.length > 0 && !rest.has(v)))
  return { feet: [one, other], edge: Uint8Array.from({ length: count }, (_, v) => (leather[v] && sole[v] ? 1 : 0)), under: Uint8Array.from({ length: count }, (_, v) => (sole[v] && !leather[v] ? 1 : 0)), near }
}

const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** The outline of points seen from above, without its hollows. */
function outline(points: [number, number][]): [number, number][] {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: [number, number][]) => {
    const out: [number, number][] = []
    for (const p of list) {
      while (out.length > 1) {
        const [o, a] = [out[out.length - 2], out[out.length - 1]]
        if ((a[0] - o[0]) * (p[1] - o[1]) - (a[1] - o[1]) * (p[0] - o[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(points), ...half(points.slice().reverse())]
}

/** Cuts every corner at a quarter of its sides. */
const rounded = (line: [number, number][]) => line.flatMap((a, i): [number, number][] => {
  const b = line[(i + 1) % line.length]
  return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]
})

/** Thickness of the sole, metres on a person of middle height. */
const SOLE = 0.02
/** how much each place under the foot holds on to where it stood while they spread out */
const HOLD = 0.1

/** Closed shoes over the bare feet: a flat sole along the outline of the foot, a round front, leather 4 mm out. */
function wearShoes(data: SkinData, p: Float32Array, s: number): void {
  const { feet, edge, under: below, near } = data.shoe, normals = vertexNormals(p, data.indices)
  for (const foot of feet) {
    const hull = rounded(rounded(rounded(outline(foot.filter((v) => p[v * 3 + 1] < 0.045 * s).map((v) => [p[v * 3], p[v * 3 + 2]])))))
    const toe = Math.max(...hull.map((q) => q[1]))
    // how far inside the outline a place is, and which way is out
    const border = (x: number, z: number) => {
      let inside = Infinity, nx = 0, nz = 0
      hull.forEach((a, i) => {
        const b = hull[(i + 1) % hull.length], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz)
        const d = ((x - a[0]) * -dz + (z - a[1]) * dx) / length
        if (d < inside) [inside, nx, nz] = [d, dz / length, -dx / length]
      })
      return { inside, nx, nz }
    }
    const moved = new Map<number, [number, number, number]>()
    for (const v of foot) {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2], ny = normals[v * 3 + 1], { inside, nx, nz } = border(x, z)
      const back = smooth(toe - 0.15 * s, toe - 0.21 * s, z)
      // how far the wall of the shoe goes out to the outline of the sole
      const wall = below[v] || edge[v] ? 1 - smooth(0.008, 0.02, inside) : (1 - smooth((0.02 + 0.02 * back) * s, (0.05 + 0.04 * back) * s, y)) * (1 - smooth(0.004 * s, (0.016 + 0.01 * back) * s, inside))
      const out = (inside + 0.005 * s) * wall, leather = below[v] ? 0 : 0.004 * s * (1 - wall)
      const height = edge[v] ? SOLE * s : below[v] ? 0 : Math.max(SOLE * s, y + Math.max(0, ny) * 0.004 * s)
      moved.set(v, [x + nx * out + normals[v * 3] * leather, height, z + nz * out + normals[v * 3 + 2] * leather])
    }
    const smoothen = (free: number[], rounds: number) => {
      for (let round = 0; round < rounds; round++) {
        const next = free.map((v) => [0, 1, 2].map((k) => near[v].reduce((sum, u) => sum + moved.get(u)![k], 0) / near[v].length))
        free.forEach((v, i) => {
          const q = moved.get(v)!
          for (let k = 0; k < 3; k++) q[k] += 0.6 * (next[i][k] - q[k])
        })
      }
    }
    // the bumps of the toes do not print through leather, and their undersides lie flat side by side
    smoothen(foot.filter((v) => !edge[v] && !below[v] && near[v].length > 3 && p[v * 3 + 1] < 0.06 * s && p[v * 3 + 2] > toe - 0.18 * s), 12)
    const under = foot.filter((v) => below[v] && !near[v].some((u) => edge[u])), stood = under.map((v) => [...moved.get(v)!])
    for (let round = 0; round < 60; round++) under.forEach((v, i) => {
      const q = moved.get(v)!
      for (const k of [0, 2]) q[k] = HOLD * stood[i][k] + (1 - HOLD) * (near[v].reduce((sum, u) => sum + moved.get(u)![k], 0) / near[v].length)
    })
    // a round toe box, high enough for toes
    for (const [v, q] of moved) {
      if (edge[v] || below[v]) continue
      const front = smooth(toe - 0.2 * s, toe - 0.08 * s, q[2]), across = Math.min(1, Math.max(0, (border(q[0], q[2]).inside + 0.005 * s) / (0.04 * s)))
      q[1] = Math.max(q[1], q[1] + front * ((SOLE + 0.029 * Math.cbrt(1 - (1 - across) ** 3)) * s - q[1]))
    }
    for (const [v, q] of moved) p.set(q, v * 3)
  }
}
