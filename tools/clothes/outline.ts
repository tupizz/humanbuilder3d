/** The outline of a shirt that somebody wears: what a picture from the front and from the side shows of it, and what the arms do to it. */
import { ARM, shareOf, turnOf } from '../../src/clothes/drape.ts'
import type { Dressed } from './clay.ts'
import { DATA } from '../preview/subjects/learned.ts'

const STEP = 0.01
/** Half width, front and back of a surface every centimetre from `low` up, metres. */
export type Outline = [wide: number, front: number, back: number][]
export function outline(p: Float32Array, idx: ArrayLike<number>, keep: (v: number) => boolean, low: number, levels: number, axis: [number, number]): Outline {
  const out: Outline = Array.from({ length: levels }, () => [-Infinity, -Infinity, -Infinity])
  for (let i = 0; i < idx.length; i++) {
    const a = idx[i], b = idx[i % 3 === 2 ? i - 2 : i + 1]
    if (!keep(a) || !keep(b)) continue
    const ya = p[a * 3 + 1], yb = p[b * 3 + 1]
    for (let l = Math.max(0, Math.ceil((Math.min(ya, yb) - low) / STEP)); l < levels && low + l * STEP <= Math.max(ya, yb); l++) {
      const s = ya === yb ? 0 : (low + l * STEP - ya) / (yb - ya), x = p[a * 3] + s * (p[b * 3] - p[a * 3]) - axis[0], z = p[a * 3 + 2] + s * (p[b * 3 + 2] - p[a * 3 + 2]) - axis[1]
      out[l] = [Math.max(out[l][0], Math.abs(x)), Math.max(out[l][1], z), Math.max(out[l][2], -z)]
    }
  }
  return out
}

/** How deep a line sinks at most behind a string drawn tight over it, metres. */
export function hollow(line: number[]): number {
  let most = 0
  for (let a = 0; a < line.length; a++) for (let b = a + 2; b < line.length; b++) {
    let least = Infinity
    for (let l = a + 1; l < b; l++) least = Math.min(least, line[a] + ((line[b] - line[a]) * (l - a)) / (b - a) - line[l])
    if (least > 0) for (let l = a + 1; l < b; l++) most = Math.max(most, line[a] + ((line[b] - line[a]) * (l - a)) / (b - a) - line[l])
  }
  return most
}

/** Shirt and skin of the trunk from the hem to the armpits in a pose, and how deep arms that hang stand in the side of the shirt. */
export function trunk(d: Dressed, pose: string) {
  const q = d.pose(pose), arm = shareOf(d.f.joined, ARM), open = d.shirt.indices.subarray(0, d.shirt.outerIndices), own = d.shirt.arm, on = (v: number) => own[v] < 0.1
  let low = -Infinity, high = Infinity
  const hem = Math.min(...Array.from({ length: d.shirt.outer }, (_, v) => d.shirt.positions[v * 3 + 1]))
  for (let v = 0; v < d.shirt.outer; v++) { const y = q.shirt[v * 3 + 1]; if (d.shirt.positions[v * 3 + 1] < hem + 0.002) low = Math.max(low, y); if (own[v] > 0.4 && own[v] < 0.6) high = Math.min(high, y) }
  const pelvis = q.world.position[1], axis: [number, number] = [pelvis[0], pelvis[2]], levels = Math.max(3, Math.floor((high - low) / STEP))
  const cloth = outline(q.shirt, open, on, low, levels, axis), skin = outline(q.bare, DATA.worn.indices, (v) => arm[v] < 0.1, low, levels, axis), under = outline(q.trousers, d.trousers.indices.subarray(0, d.trousers.outerIndices), () => true, low, levels, axis)
  return { q, low, levels, cloth, skin, under, hollows: [0, 1, 2].map((k) => hollow(cloth.map((l) => l[k]))) }
}

/** How deep the bare skin of an arm stands in the side of the shirt at most, metres. */
export function armIn(d: Dressed, pose: string): number {
  const { bare, shirt, world } = d.pose(pose), [cx, , cz] = world.position[1], arm = shareOf(d.f.joined, ARM), idx = d.shirt.indices, own = d.shirt.arm, TURNS = 180, FINE = 8
  const at = (x: number, y: number, z: number) => Math.round(y / STEP) * TURNS + ((Math.round(turnOf(x - cx, z - cz) * TURNS) + TURNS) % TURNS), far = new Map<number, number>()
  for (let t = 0; t < d.shirt.outerIndices; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]]
    if (v.some((k) => own[k] > 0.1)) continue
    for (let a = 0; a <= FINE; a++) for (let b = 0; b <= FINE - a; b++) {
      const w = [a / FINE, b / FINE, 1 - (a + b) / FINE], [x, y, z] = [0, 1, 2].map((k) => w[0] * shirt[v[0] * 3 + k] + w[1] * shirt[v[1] * 3 + k] + w[2] * shirt[v[2] * 3 + k]), k = at(x, y, z)
      far.set(k, Math.max(far.get(k) ?? 0, Math.hypot(x - cx, z - cz)))
    }
  }
  let most = 0
  for (let v = 0; v < arm.length; v++) if (arm[v] > 0.98 && !d.shirt.under[v]) most = Math.max(most, (far.get(at(bare[v * 3], bare[v * 3 + 1], bare[v * 3 + 2])) ?? 0) - Math.hypot(bare[v * 3] - cx, bare[v * 3 + 2] - cz))
  return most
}
