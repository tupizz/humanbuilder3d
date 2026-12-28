/** The pattern of a garment: body triangles cut along lines, the same for everybody. */

/** A vertex of a garment: body vertices and their shares. */
export type Anchor = [vertex: number, share: number][]

export interface Pattern {
  anchors: Anchor[]
  /** 3 per triangle, into anchors */
  corners: number[]
  /** what each triangle belongs to */
  part: number[]
}

export function whole(indices: ArrayLike<number>, keep: (a: number, b: number, c: number) => boolean): Pattern {
  const id = new Map<number, number>(), out: Pattern = { anchors: [], corners: [], part: [] }
  const at = (v: number) => {
    let i = id.get(v)
    if (i === undefined) id.set(v, (i = out.anchors.length)), out.anchors.push([[v, 1]])
    return i
  }
  for (let t = 0; t < indices.length; t += 3) {
    if (!keep(indices[t], indices[t + 1], indices[t + 2])) continue
    for (let k = 0; k < 3; k++) out.corners.push(at(indices[t + k]))
    out.part.push(0)
  }
  return out
}

const between = (a: Anchor, b: Anchor, s: number): Anchor => {
  const sum = new Map<number, number>()
  for (const [v, w] of a) sum.set(v, w * (1 - s))
  for (const [v, w] of b) sum.set(v, (sum.get(v) ?? 0) + w * s)
  return [...sum]
}

/** Cuts along field = 0. The side below is thrown away, or becomes the part `below`. */
export function cut(p: Pattern, field: (anchor: Anchor) => number, below?: number): Pattern {
  const f = p.anchors.map(field), made = new Map<string, number>(), out: Pattern = { anchors: p.anchors.slice(), corners: [], part: [] }
  const cross = (a: number, b: number) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`
    let i = made.get(key)
    if (i === undefined) made.set(key, (i = out.anchors.length)), out.anchors.push(between(p.anchors[a], p.anchors[b], f[a] / (f[a] - f[b])))
    return i
  }
  const add = (part: number, up: boolean, ...v: number[]) => {
    if (!up && below === undefined) return
    out.corners.push(...v)
    out.part.push(up ? part : below!)
  }
  p.part.forEach((part, t) => {
    const v = p.corners.slice(t * 3, t * 3 + 3), up = v.map((i) => f[i] >= 0), n = up.filter(Boolean).length
    if (n === 0 || n === 3) return add(part, n === 3, ...v)
    const lone = up.indexOf(n === 1), a = v[lone], b = v[(lone + 1) % 3], c = v[(lone + 2) % 3], ab = cross(a, b), ac = cross(a, c)
    add(part, n === 1, a, ab, ac)
    add(part, n !== 1, ab, b, c)
    add(part, n !== 1, ab, c, ac)
  })
  return tidy(out)
}

/** Halves the edges that `long` picks, so that a line cut there runs round. */
export function refine(p: Pattern, long: (a: Anchor, b: Anchor) => boolean): Pattern {
  const made = new Map<string, number>(), out: Pattern = { anchors: p.anchors.slice(), corners: [], part: [] }
  const half = (a: number, b: number) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`
    let i = made.get(key)
    if (i === undefined) made.set(key, (i = long(p.anchors[a], p.anchors[b]) ? out.anchors.push(between(p.anchors[a], p.anchors[b], 0.5)) - 1 : -1))
    return i
  }
  p.part.forEach((part, t) => {
    const v = p.corners.slice(t * 3, t * 3 + 3), ring = v.flatMap((a, k) => { const m = half(a, v[(k + 1) % 3]); return m < 0 ? [a] : [a, m] })
    const add = (...c: number[]) => (out.corners.push(...c), out.part.push(part))
    if (ring.length === 6) return add(ring[1], ring[3], ring[5]), add(ring[0], ring[1], ring[5]), add(ring[1], ring[2], ring[3]), add(ring[3], ring[4], ring[5])
    // a fan from a new vertex, so that no triangle is flat
    const from = Math.max(0, ring.findIndex((i) => !v.includes(i)))
    for (let k = 1; k + 1 < ring.length; k++) {
      const c = [from, (from + k) % ring.length, (from + k + 1) % ring.length].map((i) => ring[i])
      add(c[0], c[1], c[2])
    }
  })
  return out
}

/** Without the vertices nobody uses. */
function tidy(p: Pattern): Pattern {
  const to = new Map<number, number>(), anchors: Anchor[] = []
  const corners = p.corners.map((v) => {
    let i = to.get(v)
    if (i === undefined) to.set(v, (i = anchors.length)), anchors.push(p.anchors[v])
    return i
  })
  return { anchors, corners, part: p.part }
}

/** Closed rings of the open edges, each in the order its triangles run. */
export function rings(corners: ArrayLike<number>): number[][] {
  const next = new Map<number, number>(), seen = new Set<string>()
  for (let i = 0; i < corners.length; i++) seen.add(`${corners[i]}:${corners[i % 3 === 2 ? i - 2 : i + 1]}`)
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[i % 3 === 2 ? i - 2 : i + 1]
    if (!seen.has(`${b}:${a}`)) next.set(a, b)
  }
  const out: number[][] = []
  while (next.size) {
    const ring: number[] = []
    for (let v = next.keys().next().value as number | undefined; v !== undefined && next.has(v); ) {
      ring.push(v)
      const n: number = next.get(v)!
      next.delete(v)
      v = n
    }
    out.push(ring)
  }
  return out
}

/** The largest piece that hangs together. */
export function largest(p: Pattern): Pattern {
  const up = p.anchors.map((_, i) => i)
  const root = (v: number): number => (up[v] === v ? v : (up[v] = root(up[v])))
  p.corners.forEach((v, i) => (up[root(v)] = root(p.corners[i % 3 === 2 ? i - 2 : i + 1])))
  const size = new Map<number, number>()
  for (const v of p.corners) size.set(root(v), (size.get(root(v)) ?? 0) + 1)
  const best = [...size].sort((a, b) => b[1] - a[1])[0][0], keep = p.part.map((_, t) => root(p.corners[t * 3]) === best)
  return tidy({ anchors: p.anchors, corners: p.corners.filter((_, i) => keep[(i / 3) | 0]), part: p.part.filter((_, t) => keep[t]) })
}
