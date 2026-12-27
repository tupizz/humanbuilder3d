/**
 * A plain head that closes the body for pictures and volume until the face session's head is joined.
 * It starts from the same neck ring, as the contract asks.
 */
import type { Measures } from '../person/measure.ts'
import { NECK_RING, neckRing } from '../person/neck.ts'
import { regionId, type SkinnedPart } from '../person/part.ts'
import { bone } from './skeleton.ts'

/** height from the chin, front, back and half width as shares of the head's size */
const PROFILE = [
  [0.02, 0.9, -0.62, 0.66],
  [0.13, 0.92, -0.76, 0.76],
  [0.27, 0.88, -0.85, 0.82],
  [0.4, 0.99, -0.9, 0.86],
  [0.5, 0.82, -0.98, 0.92],
  [0.62, 0.93, -1.0, 0.98],
  [0.76, 0.87, -0.98, 1.0],
  [0.88, 0.64, -0.82, 0.86],
  [0.96, 0.36, -0.55, 0.57],
]

export function headStandin(m: Measures): SkinnedPart {
  const ring = neckRing(m)
  const h = m.head
  const rows: number[][][] = []
  const at = (row: (typeof PROFILE)[number], i: number) => {
    const [f, front, back, width] = row
    const t = (2 * Math.PI * i) / NECK_RING
    const zc = ((front + back) / 2) * (h.length / 2)
    const half = front * (h.length / 2) - zc
    const sin = Math.sin(t), cos = Math.cos(t)
    const x = (h.breadth / 2) * width * Math.sign(sin) * Math.abs(sin) ** 0.9
    return [i === 0 || i === NECK_RING / 2 ? 0 : x, h.chinY + f * h.height, h.centreZ + zc + half * Math.sign(cos) * Math.abs(cos) ** 0.9]
  }
  const neck = Array.from({ length: NECK_RING }, (_, i) => [...ring.positions.subarray(i * 3, i * 3 + 3)])
  rows.push(neck)
  // the neck rises as a column; only its front swings out to meet the chin
  const front = (i: number) => Math.max(0, Math.cos((2 * Math.PI * i) / NECK_RING))
  for (const [rise, swing, narrow] of [[0.45, 0.04, 0.95], [0.85, 0.16, 0.93], [1.05, 0.7, 0.93]] as const) {
    rows.push(neck.map((p, i) => {
      const q = at(PROFILE[0], i)
      const k = swing * front(i) ** 1.5
      const y = p[1] + (Math.max(h.chinY, p[1] + 0.012) - p[1]) * rise
      return [p[0] * narrow, y, p[2] * narrow + (q[2] - p[2] * narrow) * k]
    }))
  }
  for (const row of PROFILE) rows.push(Array.from({ length: NECK_RING }, (_, i) => at(row, i)))

  const count = rows.length * NECK_RING + 1
  const positions = new Float32Array(count * 3)
  rows.forEach((row, r) => row.forEach((p, i) => positions.set(p, (r * NECK_RING + i) * 3)))
  positions.set([0, m.stature, h.centreZ - 0.06 * (h.length / 2)], (count - 1) * 3)
  const indices: number[] = []
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let i = 0; i < NECK_RING; i++) {
      const a = r * NECK_RING + i, b = r * NECK_RING + ((i + 1) % NECK_RING)
      indices.push(a, b, b + NECK_RING, a, b + NECK_RING, a + NECK_RING)
    }
  }
  const top = (rows.length - 1) * NECK_RING
  for (let i = 0; i < NECK_RING; i++) indices.push(top + i, top + ((i + 1) % NECK_RING), count - 1)

  const skinIndex = new Uint16Array(count * 4)
  const skinWeight = new Float32Array(count * 4)
  for (let v = 0; v < count; v++) {
    if (v < NECK_RING) {
      skinIndex.set([bone('neck_01'), bone('neck_02')], v * 4)
      skinWeight.set([ring.weights[v * 2], ring.weights[v * 2 + 1]], v * 4)
    } else {
      const row = Math.floor(v / NECK_RING)
      skinIndex.set([bone('head'), bone('neck_02')], v * 4)
      const head = Math.min(1, row / 4)
      skinWeight.set([head, 1 - head], v * 4)
    }
  }
  return {
    positions,
    indices: new Uint32Array(indices),
    uvs: new Float32Array(count * 2),
    skinIndex,
    skinWeight,
    region: new Uint8Array(count).fill(regionId('skin')),
    morphs: {},
    seam: Uint32Array.from({ length: NECK_RING }, (_, i) => i),
  }
}
