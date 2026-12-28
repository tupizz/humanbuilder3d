/** The skin below the cut, drawn finer: seen up close, the long triangles of the body give the neck and the shoulders a straight, broken outline. */
import type { SkinData } from '../body/skin.ts'
import { MARK } from '../body/skin.ts'
import type { NeckPlan } from './join.ts'

/** How far below the cut it reaches, and the longest edge it leaves; metres on the average body. */
const REACH = 0.06, LONGEST = 0.009

/**
 * The triangles of the body in the band go over to the head, which already follows the body, and are divided there.
 * Not one vertex of the body changes; the new ones come last in the list of the head, the same for everybody.
 */
export function refineNeck(plan: NeckPlan, { columns: [average], indices, mark, skinIndex, skinWeight }: SkinData): NeckPlan {
  type Point = { at: number[]; shares: Map<number, number>; from?: [number, number] }
  const body = (v: number): Point => ({ at: [...average.subarray(v * 3, v * 3 + 3)], shares: new Map([[v, 1]]) })
  const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const ring = plan.cut.map(body), points = new Map(ring.map((p, i) => [i, p])), placed = new Map(plan.cut.map((v, i) => [v, i])), old = plan.skinWeight.length / 4
  let next = old
  const add = (p: Point) => (points.set(next, p), next++), key = (a: number, b: number) => Math.min(a, b) * 1e6 + Math.max(a, b)

  const hidden = plan.hidden.slice(), near = new Map<number, boolean>()
  const close = (v: number) => near.get(v) ?? near.set(v, ring.some((r) => apart(r.at, body(v).at) < REACH)).get(v)!
  let band: { face: number[]; of: number }[] = []
  for (let t = 0; t < indices.length / 3; t++) {
    const face = [...indices.subarray(t * 3, t * 3 + 3)]
    if (hidden[t] || mark[t] !== MARK.body || !face.some(close)) continue
    hidden[t] = 1
    band.push({ of: t, face: face.map((v) => placed.get(v) ?? placed.set(v, add(body(v))).get(v)!) })
  }
  // The strip that joins the ring to the head divides with the ring.
  const strip: typeof band = [], rest: number[] = []
  for (let i = 0; i < plan.indices.length; i += 3) {
    const face = [...plan.indices.subarray(i, i + 3)]
    if (face.filter((v) => v < ring.length).length > 1) strip.push({ face, of: -1 })
    else rest.push(...face)
  }
  band = [...band, ...strip]

  // An edge that only one triangle of the band has is the border, and its neighbour in the body stays whole.
  const uses = new Map<number, number>(), edges = (face: number[]) => face.map((a, k): [number, number] => [a, face[(k + 1) % 3]])
  for (const { face } of band) for (const e of edges(face)) uses.set(key(...e), (uses.get(key(...e)) ?? 0) + 1)
  const border = new Set([...uses].filter(([, n]) => n === 1).map(([k]) => k))
  for (let round = 0; round < 4; round++) {
    const middle = new Map<number, number>()
    for (const { face } of band) for (const [a, b] of edges(face)) {
      const k = key(a, b), p = points.get(a), q = points.get(b)
      if (!p || !q || border.has(k) || middle.has(k) || apart(p.at, q.at) < LONGEST) continue
      const shares = new Map<number, number>()
      for (const side of [p, q]) for (const [v, s] of side.shares) shares.set(v, (shares.get(v) ?? 0) + s / 2)
      middle.set(k, add({ at: p.at.map((x, i) => (x + q.at[i]) / 2), shares, from: [a, b] }))
    }
    if (!middle.size) break
    band = band.flatMap(({ face, of }) => divide(face, edges(face).map(([a, b]) => middle.get(key(a, b))), (a, b) => points.get(a) && points.get(b) ? apart(points.get(a)!.at, points.get(b)!.at) : 0).map((f) => ({ face: f, of })))
  }

  const grow = <T extends Uint16Array | Float32Array>(a: T, size: number) => { const out = new (a.constructor as new (n: number) => T)(size); out.set(a); return out }
  const neck = plan.neck.slice(), curve: number[] = [], bones = grow(plan.skinIndex, next * 4), weights = grow(plan.skinWeight, next * 4)
  for (let v = old; v < next; v++) {
    const { shares, from } = points.get(v)!, sum = new Map<number, number>()
    neck.push({ vertex: v, rule: 1, ids: [...shares.keys()], shares: [...shares.values()] })
    if (from) curve.push(v, ...from)
    for (const [b, s] of shares) for (let k = b * 4; k < b * 4 + 4; k++) sum.set(skinIndex[k], (sum.get(skinIndex[k]) ?? 0) + s * skinWeight[k])
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((s, b) => s + b[1], 0)
    best.forEach(([b, w], k) => ((bones[v * 4 + k] = b), (weights[v * 4 + k] = w / all)))
  }
  return {
    ...plan, hidden, neck, skinIndex: bones, skinWeight: weights, curve: Uint32Array.from(curve),
    indices: Uint32Array.from([...rest, ...band.flatMap((t) => t.face)]), of: Int32Array.from([...Array<number>(rest.length / 3).fill(-1), ...band.map((t) => t.of)]),
  }
}

/** One triangle with a new point on some of its edges: 0-1, 1-2, 2-0. */
function divide(face: number[], on: (number | undefined)[], apart: (a: number, b: number) => number): number[][] {
  const many = on.filter((v) => v !== undefined).length
  if (!many) return [face]
  // turned so that the first edge is a divided one, and the last is whole when there is one
  const turn = many === 3 ? 0 : [0, 1, 2].find((k) => on[k] !== undefined && on[(k + 2) % 3] === undefined)!
  const [a, b, c] = [0, 1, 2].map((k) => face[(k + turn) % 3]), [ab, bc, ca] = [0, 1, 2].map((k) => on[(k + turn) % 3]!)
  if (many === 3) return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
  if (many === 1) return [[a, ab, c], [ab, b, c]]
  return [[ab, b, bc], ...(apart(a, bc) < apart(ab, c) ? [[a, ab, bc], [a, bc, c]] : [[a, ab, c], [ab, bc, c]])]
}
