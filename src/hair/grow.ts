// Head hair: every lock walks over the skin from its root, combed, resting on the hair below it,
// pulled down by its weight and kept clear of head, ears, neck and shoulders. Then neighbours gather and curl.
import { add, cross, normalize, scale, smoothstep, type V3 } from '../head/math.ts'
import { createRng, type Rng } from '../person/rng.ts'
import { Column, type Strand } from './strand.ts'
import type { Field, Root } from './surface.ts'
import type { Scalp } from './scalp.ts'
import type { HairSpec } from './spec.ts'
import type { Head } from '../head/head.ts'

export interface Growth {
  head: Head
  spec: HairSpec
  scalp: Scalp
  field: Field
  draw: (random: Rng) => Root
  /** cm2 of skin that `draw` covers */
  area: number
  seed: number
}

interface Lock { root: Root; q: V3; length: number; rank: number; points: V3[]; width: number; column: number }

/** Roots spread evenly, closer together where `share` is high. `count` is what a full share everywhere would give. */
function spread(g: Growth, count: number, stream: string, share: (q: V3) => number): { root: Root; q: V3 }[] {
  const random = createRng(g.seed, stream)
  // Distance between neighbours in a loose even packing of that many points.
  const apart = Math.sqrt((g.area * 1e-4) / count) * 0.8
  const cell = apart
  const cells = new Map<number, number[]>()
  const key = (x: number, y: number, z: number) => (x + 512) + 1024 * ((y + 512) + 1024 * (z + 512))
  const out: { root: Root; q: V3 }[] = []
  const [ox, oy, oz] = g.head.origin
  for (let tries = 0; tries < count * 5; tries++) {
    const root = g.draw(random)
    const q = g.scalp.local(root.p)
    const want = share(q)
    if (want <= 0 || random.next() > want) continue
    const x = root.p[0] - ox, y = root.p[1] - oy, z = root.p[2] - oz
    const i = Math.floor(x / cell), j = Math.floor(y / cell), k = Math.floor(z / cell)
    const reach = (apart * (1 - (0.35 * tries) / (count * 5))) ** 2
    let free = true
    for (let a = -1; free && a <= 1; a++) for (let b = -1; free && b <= 1; b++) for (let c = -1; free && c <= 1; c++) {
      const list = cells.get(key(i + a, j + b, k + c))
      if (list) for (let m = 0; m < list.length; m += 3) if ((list[m] - x) ** 2 + (list[m + 1] - y) ** 2 + (list[m + 2] - z) ** 2 < reach) { free = false; break }
    }
    if (!free) continue
    const at = key(i, j, k), list = cells.get(at)
    if (list) list.push(x, y, z)
    else cells.set(at, [x, y, z])
    out.push({ root, q })
  }
  return out
}

/** Smooth noise over the head, -1..1, so that neighbours do nearly the same. `p` in mm, `size` in mm. */
function drift(seed: number, p: V3, size: number): number {
  const a = seed * 1.7
  return (
    Math.sin(p[0] / size + a + 1.3 * Math.sin(p[1] / size + a * 2.1)) +
    Math.sin(p[1] / size * 1.13 + a * 3.7 + 1.3 * Math.sin(p[2] / size + a)) +
    Math.sin(p[2] / size * 0.91 + a * 5.3 + 1.3 * Math.sin(p[0] / size + a * 0.7))
  ) / 3
}

/** The path of one lock. `length` and `height` in mm; `height` is how far off the skin it lies once it has left it. */
function walk(g: Growth, root: Root, length: number, height: number, segments: number, stiff: number, lean = 0): V3[] {
  const { scalp, field } = g
  const inner = Math.max(1, Math.ceil(length / segments / 7))
  const ds = length / segments / inner
  // Cut hair leaves the skin at an angle and bends over; the longer it is the less that shows.
  const rise = Math.min(length * 0.55, Math.max(height * 1.6, 6))
  let p: V3 = add(root.p, scale(root.n, -0.0005))
  let n = root.n
  const flow = (q: V3, m: V3): V3 => {
    const f = scalp.comb(q, m)
    return lean === 0 ? f : normalize(add(f, scale(cross(m, f), lean)))
  }
  let d = normalize(add(flow(scalp.local(p), n), scale(n, Math.min(2.5, (1.6 * height) / rise + 0.25))))
  const out: V3[] = [p]
  for (let i = 1; i <= segments * inner; i++) {
    const s = i * ds
    const off = field.distance(p[0], p[1], p[2]) * 1000
    const near = off < 15
    if (near) n = field.normal(p, n)
    const want = height * smoothstep(0, rise, s)
    if (near) {
      const slope = Math.max(-0.7, Math.min(1.2, (want - off) / Math.max(ds, 4)))
      const f = flow(scalp.local(p), n)
      const goal = normalize(add(f, scale(n, slope)))
      d = normalize(add(scale(d, stiff), scale(goal, 1 - stiff)))
    }
    d = normalize(add(d, [0, (-0.0022 * ds * Math.min(s, 120)) / 12, 0]))
    p = add(p, scale(d, ds / 1000))
    field.clear(p, 0.0006)
    if (i % inner === 0) out.push(p)
  }
  return out
}

/** Pulls the outer part of each lock towards a few of its neighbours, so the mass breaks into tufts of unequal size. */
function gather(locks: Lock[], heads: number, strength: number, size: number, random: Rng) {
  const centres: Lock[] = []
  for (let k = 0; k < heads && locks.length; k++) centres.push(locks[Math.floor(random.next() * locks.length)])
  const pull = centres.map(() => 0.35 + 0.65 * random.next())
  for (const lock of locks) {
    let best = -1, least = Infinity
    centres.forEach((c, i) => {
      const d = (c.q[0] - lock.q[0]) ** 2 + (c.q[1] - lock.q[1]) ** 2 + (c.q[2] - lock.q[2]) ** 2
      if (d < least) (least = d), (best = i)
    })
    const c = centres[best]
    if (!c || c === lock || least > size * size) continue
    const k = strength * pull[best] * (0.6 + 0.6 * random.next()) * (1 - Math.sqrt(least) / size * 0.4)
    const last = lock.points.length - 1
    for (let i = 1; i <= last; i++) {
      const t = i / last
      const j = Math.min(c.points.length - 1.001, (t * last * lock.length) / c.length * ((c.points.length - 1) / last))
      const a = Math.floor(j), f = j - a, A = c.points[a], B = c.points[a + 1], w = k * t ** 1.6, P = lock.points[i]
      lock.points[i] = [P[0] + (A[0] + (B[0] - A[0]) * f - P[0]) * w, P[1] + (A[1] + (B[1] - A[1]) * f - P[1]) * w, P[2] + (A[2] + (B[2] - A[2]) * f - P[2]) * w]
    }
  }
}

/** Thickness in mm of hair lying on the head: solid hair over how loosely it packs. */
export function thickness(spec: HairSpec, length: number): number {
  const fibre = Math.PI * (spec.diameter / 2000) ** 2 // mm2
  const solid = (spec.density / 100) * Math.min(length, 130) * fibre
  return solid / 0.05
}

export function growHead(g: Growth): Strand[] {
  const { spec, scalp, field } = g
  const random = createRng(g.seed, 'hair.grow')
  const out: Strand[] = []
  const push = (points: V3[], width: number, column: number, from = 0, tip = 0.6, shade = random.next()) => {
    out.push({ points: points.flat(), width: width / 2000, tip, column, from, random: shade, white: random.next() < spec.grey })
  }
  const noise = g.seed % 97
  const CUT = 14 // mm: shorter hair is drawn as clipped patches
  const lengthAt = (q: V3) => scalp.length(q)

  // Long enough to lie down: locks.
  const locks: Lock[] = spread(g, 3300, 'hair.locks', (q) => (lengthAt(q) < CUT * 0.8 ? 0 : scalp.density(q))).map(({ root, q }) => {
    const length = Math.max(CUT * 0.7, lengthAt(q) * (0.86 + 0.24 * random.next()))
    const rank = random.next()
    const inside = scalp.inside(q)
    const edge = smoothstep(0, 16, inside)
    const front = smoothstep(35, 80, q[2]) * smoothstep(40, 70, q[1])
    const tall = thickness(spec, length) * (0.15 + 0.95 * rank) * (0.35 + 0.65 * edge) * (1 + spec.lift * front * 1.3) * (1 + 0.3 * drift(noise, q, 14))
    const lean = 0.35 * drift(noise + 3, q, 17) + 0.16 * random.normal()
    const segments = length < 16 ? 2 : length < 32 ? 3 : 4
    const roll = random.next()
    const column = edge < 0.35 ? Column.wisp : rank < 0.5 ? (roll < 0.8 ? Column.full : Column.lock) : roll < 0.4 ? Column.lock : roll < 0.8 ? Column.thin : Column.wisp
    return { root, q, length, rank, points: walk(g, root, length, tall, segments, 0.45, lean), width: (rank < 0.5 ? 5.5 : 3.4) * Math.min(1, 0.35 + length / 45) * (0.75 + 0.5 * random.next()) * (0.65 + 0.35 * edge), column }
  })
  gather(locks, 330, 0.75, 17, random)
  for (const l of locks) {
    for (let i = 1; i < l.points.length; i++) field.clear(l.points[i], 0.0006)
    push(l.points, l.width, l.column, 0, 0.6, Math.min(1, Math.max(0, 0.5 + 0.22 * drift(noise + 9, l.q, 10) + 0.5 * (random.next() - 0.5))))
  }

  // Clipped: patches of many short hairs, as long as the hair is there.
  for (const { root, q } of spread(g, 6500, 'hair.clipped', (q) => scalp.density(q) * smoothstep(CUT * 1.5, CUT * 0.7, lengthAt(q)))) {
    const hair = lengthAt(q)
    const long = Math.max(6, hair * 1.8) * (0.75 + 0.5 * random.next())
    push(walk(g, root, long, Math.min(2.5, 0.3 + hair * 0.28), 1, 0.2, 0.3 * random.normal()), 3.5 + 3 * random.next(), Column.clipped, 0, 1)
  }

  // Single hairs that stray and break the outline.
  for (const { root, q } of spread(g, 420, 'hair.stray', (q) => (lengthAt(q) < CUT ? 0 : scalp.density(q)))) {
    const length = lengthAt(q) * (0.7 + 0.4 * random.next())
    push(walk(g, root, length, thickness(spec, length) * (0.9 + 0.7 * random.next() ** 2), 4, 0.6, 0.5 * random.normal()), 0.11, Column.hair, 0, 0.3)
  }
  // Short fine hairs along the hairline.
  for (const { root, q } of spread(g, 5200, 'hair.fine', (q) => { const d = scalp.inside(q); return d > -3 && d < 6 && lengthAt(q) > CUT ? 0.4 : 0 })) {
    const length = Math.min(lengthAt(q), 4 + 14 * random.next() ** 2)
    push(walk(g, root, length, 1 + 2 * random.next(), 2, 0.4, 0.4 * random.normal()), 0.07, Column.hair, 0, 0.2)
  }
  return out
}

/** Share of a hair's length that its path keeps once it winds. */
export function shrinkage(spec: Pick<HairSpec, 'radius' | 'pitch' | 'curl'>): number {
  const turn = (2 * Math.PI * spec.radius) / spec.pitch
  return 1 / Math.sqrt(1 + turn * turn * (spec.curl === 'wavy' ? 0.5 : 1))
}
