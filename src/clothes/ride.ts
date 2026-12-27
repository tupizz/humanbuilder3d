/** Cloth over a body that moves: it may leave the skin it was cut from a little, never enter it. */
import { vertexNormals } from '../person/part.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Anchor } from './cut.ts'
import { smooth, type Garment } from './drape.ts'

const ROUNDS = 6, NEAR = 6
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

/** Evens out how cloth moved within some 2 cm, by `firm` at each vertex; what turns, slides or stretches as a whole passes unchanged. */
function evener(rest: Float32Array, firm: Float32Array) {
  const kin: { v: number; from: number[]; share: number[] }[] = []
  firm.forEach((f, v) => {
    if (f < 0.01) return
    const from: number[] = [], g: number[] = [], d: Vec3[] = [], A: number[][] = Array.from({ length: 4 }, (_, i) => Array.from({ length: 5 }, (_, j) => (i && i === j ? 1e-6 : 0)))
    for (let o = 0; o < rest.length; o += 3) {
      const e: Vec3 = [rest[o] - rest[v * 3], rest[o + 1] - rest[v * 3 + 1], rest[o + 2] - rest[v * 3 + 2]], far = Math.hypot(...e)
      if (far < 0.055) (from.push(o), d.push(e), g.push(Math.exp(-((far / 0.022) ** 2))))
    }
    // weights that sum to one round the vertex itself, also at an open edge
    d.forEach((e, k) => { const row = [1, ...e]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) A[i][j] += g[k] * row[i] * row[j] })
    A[0][4] = 1
    for (let i = 0; i < 4; i++) for (let r = 0; r < 4; r++) if (r !== i) { const q = A[r][i] / A[i][i]; for (let j = i; j < 5; j++) A[r][j] -= q * A[i][j] }
    const c = A.map((row, i) => row[4] / row[i])
    kin.push({ v: v * 3, from, share: g.map((w, k) => w * (c[0] + c[1] * d[k][0] + c[2] * d[k][1] + c[3] * d[k][2])) })
  })
  const who = Uint32Array.from(kin, (q) => q.v), ends = new Uint32Array(kin.length + 1), from = Uint32Array.from(kin.flatMap((q) => q.from)), share = Float32Array.from(kin.flatMap((q) => q.share)), bow = new Float32Array(kin.length * 3), to = bow.slice()
  kin.forEach((q, n) => (ends[n + 1] = ends[n] + q.from.length))
  const gathered = (p: Float32Array) => {
    for (let n = 0; n < who.length; n++) {
      let x = 0, y = 0, z = 0
      for (let i = ends[n]; i < ends[n + 1]; i++) { const o = from[i], w = share[i]; x += w * p[o]; y += w * p[o + 1]; z += w * p[o + 2] }
      to[n * 3] = x; to[n * 3 + 1] = y; to[n * 3 + 2] = z
    }
  }
  gathered(rest)
  for (let i = 0; i < bow.length; i++) bow[i] = rest[who[(i / 3) | 0] + (i % 3)] - to[i]
  return (p: Float32Array) => {
    gathered(p)
    for (let n = 0; n < who.length; n++) for (let k = 0, v = who[n]; k < 3; k++) p[v + k] += firm[v / 3] * (to[n * 3 + k] + bow[n * 3 + k] - p[v + k])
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
  const even = evener(g.positions.subarray(0, n * 3), firm)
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

  const stand = new Float32Array(n)
  /** Moves the skinned cloth `posed` over the skinned body; `settle` tells how far each vertex lies down on the skin. */
  const fit = (posed: Float32Array, skin: Float32Array, normals: Float32Array, settle?: (v: number) => number) => {
    place(skin, normals)
    if (settle) for (let v = 0; v < n; v++) {
      const share = settle(v), i = v * 3
      if (share) for (let k = i; k < i + 3; k++) posed[k] += share * (at[k] + out[k] * Math.min(loft, Math.max(keep[v], rest[v])) - posed[k])
    }
    even(posed)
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
    // a collar that had to give way finds its line again
    for (const share of [1, 1, 0.5]) {
      even(posed)
      firm.forEach((f, v) => { if (f > 0) { const i = v * 3, short = Math.max(0, share * keep[v] - off(posed, i)); for (let k = 0; k < 3; k++) posed[i + k] += short * out[i + k] } })
    }
    for (let v = 0; v < n; v++) stand[v] = off(posed, v * 3)
    gather(hems, vertexNormals(posed.subarray(0, n * 3), outer), facing)
    gather(hems, posed, hem)
    for (let i = 0; i < hem.length; i++) posed[n * 3 + i] = hem[i] - inward[(i / 3) | 0] * facing[i]
    return posed
  }
  return { fit, stand }
}

/** What lies over another garment keeps clear of it: sets `keep` from how far off the skin the one beneath stands near each vertex. */
export function clear(over: Garment, below: Garment, worn: Uint32Array, covers: (v: number) => boolean, stand: Float32Array, keep: Float32Array): () => void {
  const least = keep.slice(), who: number[] = [], near: number[] = [], share: number[] = [], P = over.positions, Q = below.positions, drawn = [...new Set(worn)].filter((o) => o < below.outer)
  for (let v = 0; v < over.outer; v++) {
    if (!covers(v)) continue
    const all: [number, number][] = []
    for (const o of drawn) { const d = (P[v * 3] - Q[o * 3]) ** 2 + (P[v * 3 + 1] - Q[o * 3 + 1]) ** 2 + (P[v * 3 + 2] - Q[o * 3 + 2]) ** 2; if (d < 0.09 ** 2) all.push([d, o]) }
    if (!all.length) continue
    all.sort((a, b) => a[0] - b[0])
    who.push(v)
    // beyond the edge of the one beneath it lets go little by little
    for (let k = 0; k < NEAR; k++) { const [d, o] = all[Math.min(k, all.length - 1)]; near.push(o); share.push(smooth(0.09, 0.01, Math.sqrt(d))) }
  }
  return () => who.forEach((v, i) => {
    let most = 0
    for (let k = i * NEAR; k < (i + 1) * NEAR; k++) most = Math.max(most, share[k] * (stand[near[k]] + 0.008))
    keep[v] = Math.max(least[v], most)
  })
}

function angle(from: Vec3, to: Vec3, down: Vec3): number {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...d) * Math.hypot(...down)
  return Math.acos(Math.max(-1, Math.min(1, (d[0] * down[0] + d[1] * down[1] + d[2] * down[2]) / l)))
}

/** In a deep bend of the hip, beyond any walk, a shirt lies down on the seat: 0 up to 45 degrees, 1 from 90. */
export function bent(hip: Vec3, knee: Vec3, down: Vec3): number {
  return smooth(Math.PI / 4, Math.PI / 2, angle(hip, knee, down))
}

/** An arm lifted beyond the shoulder takes the cloth along: 0 up to 80 degrees from hanging, 1 from 165. */
export function lifted(shoulder: Vec3, elbow: Vec3, down: Vec3): number {
  return smooth(1.4, 2.88, angle(shoulder, elbow, down))
}

/** Triangles of the garment beneath that lie more than 90 mm inside the hem of the one above, which rises with the arms. */
export function tucked(below: Garment, hem: number): Uint8Array {
  return Uint8Array.from({ length: below.indices.length / 3 }, (_, t) => +[0, 1, 2].every((k) => below.positions[below.indices[t * 3 + k] * 3 + 1] > hem + 0.09))
}
