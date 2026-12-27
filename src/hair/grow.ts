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

/** The path of one cut lock. `length` and `height` in mm; `height` is how far off the skin it lies once it has left it. */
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
    if (off < 15) {
      n = field.normal(p, n)
      const slope = Math.max(-0.7, Math.min(1.2, (height * smoothstep(0, rise, s) - off) / Math.max(ds, 4)))
      const goal = normalize(add(flow(scalp.local(p), n), scale(n, slope)))
      d = normalize(add(scale(d, stiff), scale(goal, 1 - stiff)))
    }
    d = normalize(add(d, [0, (-0.0022 * ds * Math.min(s, 120)) / 12, 0]))
    p = add(p, scale(d, ds / 1000))
    field.clear(p, 0.0006)
    if (i % inner === 0) out.push(p)
  }
  return out
}

/** The path of hair that hangs: combed over the skull to its widest place, then straight down until neck or shoulder turns it. */
function hang(g: Growth, root: Root, length: number, height: number, segments: number, lean: number, forward: boolean): V3[] {
  const { scalp, field } = g
  const inner = Math.max(1, Math.ceil(length / segments / 7))
  const ds = length / segments / inner
  const fan = lean * 2.2
  let p: V3 = add(root.p, scale(root.n, -0.0005))
  let n = root.n
  let d = normalize(add(scalp.comb(scalp.local(p), n), scale(n, 0.35)))
  const out: V3[] = [p]
  for (let i = 1; i <= segments * inner; i++) {
    const s = i * ds
    const q = scalp.local(p)
    const off = field.distance(p[0], p[1], p[2]) * 1000
    const want = height * smoothstep(0, 70, s)
    // Below the ears it falls straight, some of it brought forward, and spreads a little.
    const fall = smoothstep(10, -60, q[1]) * smoothstep(-190, -120, q[1])
    let goal: V3 = [fan * 0.25, -1, (forward ? 0.3 * smoothstep(75, 40, q[2]) : -0.1) * fall]
    if (off < 15) {
      n = field.normal(p, n)
      const held = smoothstep(0, 55, q[1])
      if (held > 0) {
        const f = scalp.comb(q, n)
        goal = normalize(add(scale(add(f, scale(cross(n, f), lean)), held), scale(goal, 1 - held)))
      } else if (n[1] > 0.25) {
        // On a shoulder it slides off to the front or to the back, not outwards.
        goal = normalize([-Math.sign(q[0]) * 0.2 + fan, -0.5, forward ? 1.2 : -1.2])
      }
      const into = goal[0] * n[0] + goal[1] * n[1] + goal[2] * n[2]
      const lift = Math.max(-0.12 * held, Math.min(0.5, (want - off) / 22))
      goal = normalize(add(goal, scale(n, lift - Math.min(0, into) * smoothstep(want + 4, want, off))))
    }
    const turn = 1 - Math.exp(-ds / 16)
    d = normalize(add(scale(d, 1 - turn), scale(goal, turn)))
    p = add(p, scale(d, ds / 1000))
    field.clear(p, (0.6 + 0.6 * want * smoothstep(20, 90, s)) / 1000)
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
  const { spec } = g
  if (spec.curl === 'coily') return growCoils(g)
  return spec.top > 120 ? growLong(g) : growShort(g)
}

function collector(g: Growth, stream: string) {
  const random = createRng(g.seed, stream)
  const out: Strand[] = []
  const push = (points: V3[], width: number, column: number, from = 0, tip = 0.6, shade = random.next()) => {
    out.push({ points: points.flat(), width: width / 2000, tip, column, from, random: Math.min(1, Math.max(0, shade)), white: random.next() < g.spec.grey })
  }
  return { random, out, push }
}

/** Lays the wave of the person on a path: side to side, a little in and out, stronger towards the tip. */
function wave(points: V3[], length: number, radius: number, pitch: number, phase: number, centre: V3): V3[] {
  const last = points.length - 1
  return points.map((p, i) => {
    if (i === 0) return p
    const a = points[i - 1], b = points[Math.min(last, i + 1)]
    const t = normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]])
    const out = normalize([p[0] - centre[0], (p[1] - centre[1]) * 0.3, p[2] - centre[2]])
    const flat = normalize(cross(t, out))
    const s = (i / last) * length
    const turn = (2 * Math.PI * s) / pitch + phase
    const r = (radius * smoothstep(20, 130, s)) / 1000
    return add(p, add(scale(flat, r * Math.sin(turn)), scale(out, r * 0.6 * Math.cos(turn))))
  })
}

/** Hair that hangs: what grows high on the head lies over what grows below it. */
function growLong(g: Growth): Strand[] {
  const { spec, scalp, field, head } = g
  const { random, out, push } = collector(g, 'hair.long')
  const noise = g.seed % 97
  const centre = add(head.origin, [0, 0.03, -0.01])
  const curly = spec.curl === 'curly'
  const radius = spec.curl === 'straight' ? 1.2 : curly ? 5 : spec.radius
  const pitch = spec.curl === 'straight' ? 160 : curly ? 45 : spec.pitch * 1.25
  const shrink = curly ? 0.62 : 1
  // Hair of the whole crown passes over the sides: its solid section spread round the head, loosely packed.
  const mass = thickness(spec, 130) * (curly ? 1.5 : spec.curl === 'wavy' ? 0.95 : 0.7)
  // How far back the hair that hangs in front of the shoulders starts.
  const reach = random.range(-25, 35)
  const lockOf = ({ root, q }: { root: Root; q: V3 }, loose: number): Lock => {
    const length = scalp.length(q) * shrink * (0.84 + 0.2 * random.next()) * (1 - 0.12 * smoothstep(20, 80, q[2]))
    const rank = Math.min(1, Math.max(0, scalp.inside(q) / 105 + 0.25 * (random.next() - 0.5)))
    const height = mass * (0.12 + 0.88 * rank) * (1 + 0.25 * drift(noise, q, 25)) + loose
    const segments = Math.max(6, Math.round(length / (rank < 0.35 ? 24 : curly ? 9 : spec.curl === 'wavy' ? 13 : 17)))
    const points = hang(g, root, length, height, segments, 0.12 * drift(noise + 3, q, 30) + 0.06 * random.normal(), q[2] + 22 * drift(noise + 7, q, 28) + 10 * random.normal() > reach)
    return { root, q, length, rank, points, width: 0, column: 0 }
  }
  const locks = spread(g, 560, 'hair.locks', (q) => scalp.density(q)).map((r) => lockOf(r, 0))
  gather(locks, 95, curly ? 0.7 : 0.55, 34, random)
  for (const l of locks) {
    const roll = random.next()
    const edge = smoothstep(0, 14, scalp.inside(l.q)) * smoothstep(1, 10, Math.abs(scalp.parting(l.q)))
    const column = curly ? (roll < 0.75 ? Column.coil : Column.frizz) : l.rank < 0.45 ? Column.full : roll < 0.35 ? Column.full : roll < 0.75 ? Column.lock : Column.thin
    const width = (curly ? 15 : l.rank < 0.45 ? 11 : 8) * (0.7 + 0.6 * random.next()) * (0.45 + 0.55 * edge)
    const points = wave(l.points, l.length, radius * (0.75 + 0.5 * random.next()), pitch * (0.9 + 0.2 * random.next()), 2.4 * drift(noise + 5, l.q, 24) + 0.5 * random.normal(), centre)
    for (let i = 1; i < points.length; i++) field.clear(points[i], 0.0008)
    push(points, width, column, curly ? Math.max(0, 1 - l.length / (width * 6.6)) : 0, 0.45, 0.5 + 0.2 * drift(noise + 9, l.q, 16) + 0.55 * (random.next() - 0.5))
  }
  for (const r of spread(g, 90, 'hair.stray', (q) => scalp.density(q))) {
    const l = lockOf(r, 2 + 5 * random.next())
    push(wave(l.points, l.length, radius * 1.3, pitch, 6.28 * random.next(), centre), 0.11, Column.hair, 0, 0.3)
  }
  fineHairs(g, push, random)
  return out
}

/** Tight coils stand away from the head and hold each other up: tufts of coils on a rounded form. */
function growCoils(g: Growth): Strand[] {
  const { scalp, field, head } = g
  const { random, out, push } = collector(g, 'hair.coils')
  const noise = g.seed % 97
  const middle = add(head.origin, [0, 0.03, -0.01])
  // A coil keeps under half of its hair's length, and the outside is an even surface with small lumps.
  const formAt = (q: V3) => scalp.length(q) * 0.42 * (0.3 + 0.7 * smoothstep(0, 22, scalp.inside(q))) * (1 + 0.16 * drift(noise, q, 9) + 0.07 * drift(noise + 2, q, 22))
  const tall = scalp.length([0, 130, 0]) * 0.42
  const count = tall > 26 ? 5200 : 4600
  for (const { root, q } of spread(g, count, 'hair.locks', (q) => scalp.density(q))) {
    const form = formAt(q)
    const rank = random.next()
    const top = Math.max(1.2, form * (rank < 0.35 ? 0.72 : 0.86 + 0.2 * random.next()))
    // Only the outer part of tall hair is seen.
    const start = Math.max(0, top - 24)
    const out3 = normalize(add(root.n, scale(normalize([root.p[0] - middle[0], root.p[1] - middle[1], root.p[2] - middle[2]]), form > 20 ? 1.5 : 0.3)))
    const side = normalize(cross(out3, [random.normal(), random.normal(), random.normal()]))
    const lean = 0.35 + 0.5 * random.next(), bend = random.range(-0.5, 0.9)
    const long = top - start
    const points: V3[] = []
    const steps = long > 10 ? 3 : 2
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const p = add(root.p, add(scale(out3, (start + long * (t - 0.12 * bend * t * t)) / 1000), scale(side, (long * (lean * t + bend * t * t) * 0.6) / 1000)))
      p[1] -= (0.1 * long * t * t) / 1000
      if (i > 0) field.clear(p, 0.0007)
      points.push(p)
    }
    const width = (rank < 0.35 ? 9 : 6) * (0.75 + 0.5 * random.next()) * Math.min(1, 0.3 + form / 11) * (0.45 + 0.55 * smoothstep(0, 9, scalp.inside(q)))
    const real = Math.hypot(...[0, 1, 2].map((k) => points[steps][k] - points[0][k])) * 1000
    push(points, width, rank > 0.88 ? Column.frizz : Column.coil, Math.max(0, 1 - (real / 40) * (6 / width) * 1.4), 1, 0.5 + 0.3 * drift(noise + 9, q, 11) + 0.4 * (random.next() - 0.5))
  }
  for (const { root, q } of spread(g, 26000, 'hair.edge', (q) => { const d = scalp.inside(q); return d > -2.5 && d < 13 ? 0.2 + 0.8 * smoothstep(-2.5, 3, d) - 0.6 * smoothstep(6, 13, d) : 0 })) {
    const long = 1.5 + 3 * random.next() + 0.25 * Math.max(0, scalp.inside(q))
    push(walk(g, root, long, 0.8 + random.next() + long * 0.2, 1, 0.2, 1.4 * random.normal()), 1.6 + 1.4 * random.next(), Column.frizz, 0.8, 1, 0.5 * random.next() + 0.2 * drift(noise, q, 9))
  }
  return out
}

/** Short fine hairs along the hairline. */
function fineHairs(g: Growth, push: ReturnType<typeof collector>['push'], random: Rng) {
  const { scalp } = g
  for (const { root, q } of spread(g, 14000, 'hair.fine', (q) => { const d = scalp.inside(q); return d > -3 && d < 6 && scalp.length(q) > 14 ? 0.4 : 0 })) {
    const length = Math.min(scalp.length(q), 4 + 14 * random.next() ** 2)
    push(walk(g, root, length, 1 + 2 * random.next(), 2, 0.4, 0.4 * random.normal()), 0.09, Column.hair, 0, 0.2)
  }
}

/** Cut hair: locks that lie over one another where it is long enough, patches of clipped hair where it is not. */
function growShort(g: Growth): Strand[] {
  const { spec, scalp, field } = g
  const { random, out, push } = collector(g, 'hair.grow')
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
  fineHairs(g, push, random)
  return out
}

/** Share of a hair's length that its path keeps once it winds. */
export function shrinkage(spec: Pick<HairSpec, 'radius' | 'pitch' | 'curl'>): number {
  const turn = (2 * Math.PI * spec.radius) / spec.pitch
  return 1 / Math.sqrt(1 + turn * turn * (spec.curl === 'wavy' ? 0.5 : 1))
}
