/** Cloth over a body that moves: it may leave the skin it was cut from a little, never enter it. */
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Anchor } from './cut.ts'
import { smooth, type Garment } from './drape.ts'

const ROUNDS = 6
/** how much further than at rest cloth may stand off before its weight brings it down */
const SLACK = 0.02

/** Three points and their shares for each anchor, side by side. */
const flat = (anchors: Anchor[]) => ({ at: Uint32Array.from(anchors.flatMap((a) => [0, 1, 2].map((k) => (a[k]?.[0] ?? 0) * 3))), share: Float32Array.from(anchors.flatMap((a) => [0, 1, 2].map((k) => a[k]?.[1] ?? 0))) })
function gather({ at, share }: ReturnType<typeof flat>, from: Float32Array, to: Float32Array) {
  for (let i = 0; i < at.length; i += 3) {
    const a = at[i], b = at[i + 1], c = at[i + 2], u = share[i], v = share[i + 1], w = share[i + 2]
    to[i] = from[a] * u + from[b] * v + from[c] * w
    to[i + 1] = from[a + 1] * u + from[b + 1] * v + from[c + 1] * w
    to[i + 2] = from[a + 2] * u + from[b + 2] * v + from[c + 2] * w
  }
}

/** Fits one garment to one person, frame by frame. `keep` is the least distance to the skin at each vertex, `firm` how much of its own shape it holds where the skin folds, `loft` the most it keeps off the skin where it settles. */
export function rider(g: Garment, restSkin: Float32Array, restNormals: Float32Array, keep: Float32Array, firm = new Float32Array(g.outer), loft = Infinity) {
  const n = g.outer, anchors = flat(g.from.slice(0, n)), hems = flat(g.turnedIn.map((h) => h.on)), inward = Float32Array.from(g.turnedIn, (h) => h.inward), outer = g.indices.slice(0, g.outerIndices)
  const at = new Float32Array(n * 3), out = new Float32Array(n * 3), hem = new Float32Array(inward.length * 3), facing = new Float32Array(inward.length * 3)
  let push = new Float32Array(n * 3), next = new Float32Array(n * 3)
  const near: Set<number>[] = Array.from({ length: n }, () => new Set())
  outer.forEach((a, i) => { const b = outer[i % 3 === 2 ? i - 2 : i + 1]; near[a].add(b * 3); near[b].add(a * 3) })
  const start = new Uint32Array(n + 1); near.forEach((s, i) => (start[i + 1] = start[i] + s.size))
  const list = Uint32Array.from(near.flatMap((s) => [...s]))
  const mean = (p: ArrayLike<number>, v: number, k: number) => { let s = 0; for (let j = start[v]; j < start[v + 1]; j++) s += p[list[j] + k]; return s / (start[v + 1] - start[v]) }
  const stiff = [...firm.keys()].filter((v) => firm[v] > 0.01), bow = stiff.map((v) => [0, 1, 2].map((k) => g.positions[v * 3 + k] - mean(g.positions, v, k)))
  const place = (skin: Float32Array, normals: Float32Array) => {
    gather(anchors, skin, at)
    gather(anchors, normals, out)
    for (let i = 0; i < n * 3; i += 3) {
      const l = 1 / (Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2) || 1)
      out[i] *= l; out[i + 1] *= l; out[i + 2] *= l
    }
  }
  const off = (p: Float32Array, i: number) => (p[i] - at[i]) * out[i] + (p[i + 1] - at[i + 1]) * out[i + 1] + (p[i + 2] - at[i + 2]) * out[i + 2]
  place(restSkin, restNormals)
  const rest = Float32Array.from({ length: n }, (_, v) => off(g.positions, v * 3))

  /** Moves the skinned cloth `posed` over the skinned body; `settle` tells how far each vertex lies down on the skin. */
  return (posed: Float32Array, skin: Float32Array, normals: Float32Array, settle?: (v: number) => number) => {
    place(skin, normals)
    if (settle) for (let v = 0; v < n; v++) {
      const share = settle(v), i = v * 3
      if (share) for (let k = i; k < i + 3; k++) posed[k] += share * (at[k] + out[k] * Math.min(loft, Math.max(keep[v], rest[v])) - posed[k])
    }
    for (let round = 0; round < 4; round++) stiff.forEach((v, i) => { for (let k = 0; k < 3; k++) posed[v * 3 + k] += 0.5 * firm[v] * (mean(posed, v, k) + bow[i][k] - posed[v * 3 + k]) })
    push.fill(0)
    for (let round = 0; round <= ROUNDS; round++) {
      // what one vertex gives way its neighbours follow, so that no single point sticks out
      for (let v = 0; v < n; v++) {
        const i = v * 3, from = start[v], to = start[v + 1]
        let x = 0, y = 0, z = 0
        for (let j = from; j < to; j++) { const o = list[j]; x += push[o]; y += push[o + 1]; z += push[o + 2] }
        x /= to - from; y /= to - from; z /= to - from
        const gap = off(posed, i) + x * out[i] + y * out[i + 1] + z * out[i + 2], short = Math.max(keep[v] - gap, Math.min(0, rest[v] + SLACK - gap))
        next[i] = x + short * out[i]; next[i + 1] = y + short * out[i + 1]; next[i + 2] = z + short * out[i + 2]
      }
      ;[push, next] = [next, push]
    }
    for (let i = 0; i < n * 3; i++) posed[i] += push[i]
    gather(hems, vertexNormals(posed.subarray(0, n * 3), outer), facing)
    gather(hems, posed, hem)
    for (let i = 0; i < hem.length; i++) posed[n * 3 + i] = hem[i] - inward[(i / 3) | 0] * facing[i]
    return posed
  }
}

/** In a deep bend of the hip, beyond any walk, a shirt lies down on the seat: 0 up to 45 degrees, 1 from 90. */
export function bent(hip: Vec3, knee: Vec3, down: Vec3): number {
  const d = [knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]], l = Math.hypot(...d) * Math.hypot(...down)
  return smooth(Math.PI / 4, Math.PI / 2, Math.acos(Math.max(-1, Math.min(1, (d[0] * down[0] + d[1] * down[1] + d[2] * down[2]) / l))))
}

/** Triangles of the garment beneath that lie more than 60 mm inside the hem of the one above. */
export function tucked(below: Garment, hem: number): Uint8Array {
  return Uint8Array.from({ length: below.indices.length / 3 }, (_, t) => +[0, 1, 2].every((k) => below.positions[below.indices[t * 3 + k] * 3 + 1] > hem + 0.06))
}
