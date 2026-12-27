/**
 * Cuts the triangles of the model along the hems, once, on the average body, and says what each triangle is.
 * New vertices go at the end of every array, so the makers' own keep their numbers.
 */
import { MARK } from '../../src/body/skin.ts'
import type { V3 } from './algebra.ts'
import type { Mhr } from './mhr.ts'

type Grown = { from: number; to: number; share: number }

/** Adds one vertex per entry, on the way from one old vertex to another, to every array that has a row per vertex. */
function grow(m: Mhr, made: Grown[]): void {
  const n = m.base.length / 3, total = n + made.length
  const between = (rows: Float32Array, at = 0) => {
    const out = new Float32Array(total * 3)
    out.set(rows.subarray(at, at + n * 3))
    made.forEach(({ from, to, share }, i) => {
      for (let k = 0; k < 3; k++) out[(n + i) * 3 + k] = out[from * 3 + k] + (out[to * 3 + k] - out[from * 3 + k]) * share
    })
    return out
  }
  const components = m.identity.length / (n * 3), identity = new Float32Array(components * total * 3)
  for (let c = 0; c < components; c++) identity.set(between(m.identity, c * n * 3), c * total * 3)
  const skinIndex = new Int32Array(total * 4), skinWeight = new Float32Array(total * 4)
  skinIndex.set(m.skinIndex)
  skinWeight.set(m.skinWeight)
  const children = new Map<number, [vertex: number, share: number][]>()
  made.forEach(({ from, to, share }, i) => {
    const weights = new Map<number, number>()
    for (const [parent, part] of [[from, 1 - share], [to, share]] as const) {
      if (!part) continue
      children.set(parent, [...(children.get(parent) ?? []), [n + i, part]])
      for (let k = parent * 4; k < parent * 4 + 4; k++) if (skinWeight[k]) weights.set(skinIndex[k], (weights.get(skinIndex[k]) ?? 0) + skinWeight[k] * part)
    }
    const best = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((s, w) => s + w[1], 0)
    best.forEach(([joint, w], k) => ((skinIndex[(n + i) * 4 + k] = joint), (skinWeight[(n + i) * 4 + k] = w / sum)))
  })
  const start = [0], vertex: number[] = [], delta: number[] = []
  for (let c = 0; c < m.start.length - 1; c++) {
    const extra = new Map<number, V3>()
    for (let i = m.start[c]; i < m.start[c + 1]; i++) {
      const d: V3 = [m.delta[i * 3], m.delta[i * 3 + 1], m.delta[i * 3 + 2]]
      vertex.push(m.vertex[i])
      delta.push(...d)
      for (const [child, part] of children.get(m.vertex[i]) ?? []) {
        const e = extra.get(child) ?? [0, 0, 0]
        extra.set(child, [e[0] + d[0] * part, e[1] + d[1] * part, e[2] + d[2] * part])
      }
    }
    for (const [child, d] of extra) vertex.push(child), delta.push(...d)
    start.push(vertex.length)
  }
  Object.assign(m, { base: between(m.base), identity, skinIndex, skinWeight, start: Int32Array.from(start), vertex: Int32Array.from(vertex), delta: Float32Array.from(delta) })
}

/** Splits every triangle of one mark where the field is zero; those on its positive side take the new mark. */
function cut(m: Mhr, mark: Uint8Array, field: Float32Array, was: number, becomes: number): Uint8Array {
  const n = m.base.length / 3, tri = m.triangles, value = field.slice(), nearest = new Float32Array(n).fill(1)
  for (let t = 0; t < tri.length; t++) {
    const a = tri[t], b = tri[t % 3 === 2 ? t - 2 : t + 1]
    if (value[a] > 0 === value[b] > 0) continue
    const share = Math.abs(value[a] / (value[a] - value[b]))
    nearest[a] = Math.min(nearest[a], share)
    nearest[b] = Math.min(nearest[b], 1 - share)
  }
  // a vertex almost on the line is taken as on it, so no sliver appears
  for (let v = 0; v < n; v++) if (nearest[v] < 0.1) value[v] = 0
  const made: Grown[] = [], known = new Map<number, number>()
  const on = (a: number, b: number) => {
    const from = Math.min(a, b), to = Math.max(a, b), key = from * 1e6 + to
    let id = known.get(key)
    if (id === undefined) {
      id = n + made.length
      known.set(key, id)
      made.push({ from, to, share: value[from] / (value[from] - value[to]) })
    }
    return id
  }
  const triangles: number[] = [], marks: number[] = []
  const put = (inside: boolean, ...v: number[]) => (triangles.push(...v), marks.push(inside ? becomes : was))
  for (let t = 0; t < tri.length; t += 3) {
    const v = [tri[t], tri[t + 1], tri[t + 2]]
    if (mark[t / 3] !== was) {
      triangles.push(...v)
      marks.push(mark[t / 3])
      continue
    }
    const side = v.map((q) => Math.sign(value[q])), up = side.filter((s) => s > 0).length, down = side.filter((s) => s < 0).length
    if (!up || !down) put(up > 0, ...v)
    else if (up + down === 2) {
      const z = side.indexOf(0), [a, b, c] = [v[z], v[(z + 1) % 3], v[(z + 2) % 3]], middle = on(b, c)
      put(value[b] > 0, a, b, middle)
      put(value[c] > 0, a, middle, c)
    } else {
      const lone = side.indexOf(up === 1 ? 1 : -1), [a, b, c] = [v[lone], v[(lone + 1) % 3], v[(lone + 2) % 3]], ab = on(a, b), ac = on(a, c), inside = value[a] > 0
      put(inside, a, ab, ac)
      put(!inside, ab, b, c)
      put(!inside, ab, c, ac)
    }
  }
  grow(m, made)
  m.triangles = Uint32Array.from(triangles)
  return Uint8Array.from(marks)
}

/** Gives the collar of the shoe a ring of its own, joined to the skin by a narrow strip, so the leather ends in an edge. */
function freeCollar(m: Mhr, mark: Uint8Array): Uint8Array {
  const shoe = new Set<number>(), skin = new Set<number>()
  mark.forEach((k, t) => m.triangles.subarray(t * 3, t * 3 + 3).forEach((v) => (k === MARK.shoe || k === MARK.sole ? shoe : skin).add(v)))
  const n = m.base.length / 3, ring = [...shoe].filter((v) => skin.has(v)), twin = new Map(ring.map((v, i) => [v, n + i]))
  const triangles = Array.from(m.triangles), strip: number[] = []
  mark.forEach((k, t) => {
    if (k !== MARK.shoe && k !== MARK.sole) return
    const v = triangles.slice(t * 3, t * 3 + 3)
    v.forEach((a, i) => {
      const b = v[(i + 1) % 3]
      if (twin.has(a) && twin.has(b)) strip.push(a, b, twin.get(b)!, a, twin.get(b)!, twin.get(a)!)
      if (twin.has(a)) triangles[t * 3 + i] = twin.get(a)!
    })
  })
  grow(m, ring.map((v) => ({ from: v, to: v, share: 0 })))
  m.triangles = Uint32Array.from([...triangles, ...strip])
  return Uint8Array.from([...mark, ...new Array(strip.length / 3).fill(MARK.shoe)])
}

/** `mesh` draws the average body in the rest pose, floor at zero, with whatever vertices the model has by then. */
export function dress(m: Mhr, mesh: () => Float32Array, at: (joint: string) => V3, notch: number): Uint8Array {
  const share = (names: RegExp) => Float32Array.from({ length: m.base.length / 3 }, (_, v) => {
    let sum = 0
    for (let k = v * 4; k < v * 4 + 4; k++) if (names.test(m.joints[m.skinIndex[k]])) sum += m.skinWeight[k]
    return sum
  })
  const HAND = /wrist$|thumb|index|middle|ring|pinky/, ARM = /uparm|lowarm|wrist|thumb|index|middle|ring|pinky/, HEAD = /c_head|c_jaw/
  let mark: Uint8Array = Uint8Array.from({ length: m.triangles.length / 3 }, () => MARK.body)
  const head = share(HEAD), hand = share(HAND), first = mesh()
  // the palm is the side of the hand that looks where the thumb side and the knuckles say
  const wrist = at('l_wrist'), index = at('l_index1'), little = at('l_pinky1')
  const a = [0, 1, 2].map((k) => index[k] - wrist[k]), b = [0, 1, 2].map((k) => little[k] - wrist[k])
  const palm = [a[2] * b[1] - a[1] * b[2], a[0] * b[2] - a[2] * b[0], a[1] * b[0] - a[0] * b[1]]
  const inward = Math.sign(-palm[0]) || 1
  mark.forEach((_, t) => {
    const v = [...m.triangles.subarray(t * 3, t * 3 + 3)]
    if (v.every((q) => head[q] > 0.5)) mark[t] = MARK.head
    if (!v.every((q) => hand[q] > 0.5)) return
    const [p, q, r] = v.map((i) => first.subarray(i * 3, i * 3 + 3)), u = [0, 1, 2].map((k) => q[k] - p[k]), w = [0, 1, 2].map((k) => r[k] - p[k])
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...normal) * Math.hypot(...palm)
    const side = Math.sign(p[0])
    if (((normal[0] * side * palm[0] + normal[1] * palm[1] + normal[2] * palm[2]) * inward) / size > 0.35) mark[t] = MARK.palm
  })

  const wear = (was: number, becomes: number, field: (x: number, y: number, z: number, v: number) => number) => {
    const p = mesh()
    mark = cut(m, mark, Float32Array.from({ length: p.length / 3 }, (_, v) => field(Math.abs(p[v * 3]), p[v * 3 + 1], p[v * 3 + 2], v)), was, becomes)
  }
  const hip = at('l_upleg'), knee = at('l_lowleg'), shoulder = at('l_uparm'), neck = at('c_neck'), ankle = at('l_foot')
  const level = (s: number) => hip[1] + (shoulder[1] - hip[1]) * s

  const low = share(/foot|talocrural|subtalar|transversetarsal|ball|lowleg/)
  wear(MARK.body, MARK.shoe, (_x, y, z, v) => (low[v] < 0.5 ? -1 : 0.07 + 0.12 * (z - ankle[2]) - y))
  let arm = share(ARM)
  wear(MARK.body, MARK.shorts, (_x, y, _z, v) => (arm[v] > 0.3 ? -1 : Math.min(level(0.2) - y, y - (hip[1] + knee[1]) / 2)))
  // the shirt: a round neckline from just under the notch to the seventh vertebra, armholes down from the end of the shoulder
  arm = share(ARM)
  const throat = share(HEAD), front = [first[notch * 3 + 1] - 0.012, first[notch * 3 + 2]], back = [neck[1] + 0.012, neck[2] - 0.065]
  const middle = [(front[0] + back[0]) / 2, (front[1] + back[1]) / 2], half = Math.hypot(back[0] - front[0], back[1] - front[1]) / 2
  const along = [(back[0] - front[0]) / 2 / half, (back[1] - front[1]) / 2 / half], lean = 0.12
  wear(MARK.body, MARK.shirt, (x, y, z, v) => {
    if (y < level(0.1) || throat[v] > 0.3) return -1
    const t = ((y - middle[0]) * along[0] + (z - middle[1]) * along[1]) / half, up = (z - middle[1]) * along[0] - (y - middle[0]) * along[1]
    const collar = Math.min(Math.max((Math.hypot(x / 0.078, t) - 1) * 0.07, -up - 0.04), 0.012 + 0.03 * Math.max(0, t) + 0.45 * x - up)
    const armhole = -((x - shoulder[0] + 0.004) * Math.cos(lean) + (y - shoulder[1]) * Math.sin(lean))
    return Math.min(collar, Math.max(armhole, (0.12 - arm[v]) * 0.12))
  })
  wear(MARK.shoe, MARK.sole, (_x, y) => 0.02 - y)
  return freeCollar(m, mark)
}
