// Head hair: every lock walks over the skin from its root, combed, resting on the hair below it,
// pulled down by its weight and kept clear of head, ears, neck and shoulders. Then neighbours gather and curl.
import { add, cross, dot, normalize, scale, smoothstep, type V3 } from '../head/math.ts'
import { createRng, type Rng } from '../person/rng.ts'
import { Column, type Strand } from './strand.ts'
import type { Field, Root } from './surface.ts'
import type { Scalp } from './scalp.ts'
import type { HairSpec } from './spec.ts'
import type { Places } from './places.ts'

export interface Growth {
  at: Places
  spec: HairSpec
  scalp: Scalp
  field: Field
  /** the skin that grows hair, and the band along its edge; areas in m2 */
  skin: Patch
  edge: Patch
  seed: number
}

interface Patch { draw(random: Rng): Root; area: number }

interface Lock { root: Root; q: V3; length: number; rank: number; points: V3[]; width: number; column: number }

/** So many are single hairs, which may fall anywhere. */
const FINE = 10000
const SLOTS = 1 << 14

/** Roots spread evenly, closer together where `share` is high. `count` is what a full share over all the skin would give. */
function spread(g: Growth, count: number, stream: string, share: (q: V3) => number, patch = g.skin): { root: Root; q: V3 }[] {
  const random = createRng(g.seed, stream)
  if (count > FINE) {
    const found: { root: Root; q: V3 }[] = []
    for (let i = (count * 0.75 * patch.area) / g.skin.area; i > 0; i--) {
      const root = patch.draw(random), q = g.scalp.local(root.p)
      if (random.next() < share(q)) found.push({ root, q })
    }
    return found
  }
  // Distance between neighbours in a loose even packing of that many points.
  const apart = Math.sqrt(g.skin.area / count) * 0.8
  const most = Math.round((count * 4 * patch.area) / g.skin.area)
  // The roots so far, chained by the cell they fall in; cells that share a chain only cost a look.
  const first = new Int32Array(SLOTS), next = new Int32Array(most + 1), found = new Float32Array((most + 1) * 3)
  const slot = (i: number, j: number, k: number) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & (SLOTS - 1)
  const out: { root: Root; q: V3 }[] = []
  const [ox, oy, oz] = g.at.origin
  for (let tries = 0; tries < most; tries++) {
    const root = patch.draw(random)
    const x = root.p[0] - ox, y = root.p[1] - oy, z = root.p[2] - oz
    const i = Math.floor(x / apart), j = Math.floor(y / apart), k = Math.floor(z / apart)
    const reach = (apart * (1 - (0.35 * tries) / most)) ** 2
    let free = true
    for (let a = -1; free && a <= 1; a++) for (let b = -1; free && b <= 1; b++) for (let c = -1; free && c <= 1; c++) {
      for (let m = first[slot(i + a, j + b, k + c)]; m; m = next[m]) if ((found[m * 3] - x) ** 2 + (found[m * 3 + 1] - y) ** 2 + (found[m * 3 + 2] - z) ** 2 < reach) { free = false; break }
    }
    if (!free) continue
    const q = g.scalp.local(root.p)
    const want = share(q)
    if (want <= 0 || random.next() > want) continue
    out.push({ root, q })
    const at = slot(i, j, k), m = out.length
    next[m] = first[at]
    first[at] = m
    found[m * 3] = x
    found[m * 3 + 1] = y
    found[m * 3 + 2] = z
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
  let d = normalize(add(scalp.comb(scalp.local(p), n), scale(n, 0.18 + Math.min(0.5, height / 28))))
  const out: V3[] = [p]
  for (let i = 1; i <= segments * inner; i++) {
    const s = i * ds
    const q = scalp.local(p)
    const off = field.distance(p[0], p[1], p[2]) * 1000
    // It lies closer again where it rests on shoulder, chest and back.
    const want = height * smoothstep(0, 55, s) * (1 - 0.75 * smoothstep(-70, -130, q[1]))
    // Below the ears it falls straight, some of it brought forward, and spreads a little.
    const fall = smoothstep(10, -60, q[1]) * smoothstep(-190, -120, q[1])
    const inward = -0.16 * Math.sign(q[0]) * smoothstep(15, 45, Math.abs(q[0])) * smoothstep(30, -20, q[1]) * smoothstep(-130, -90, q[1]) * smoothstep(35, -10, q[2])
    let goal: V3 = [fan * 0.25 + inward, -1, (forward ? 0.3 * smoothstep(75, 40, q[2]) : -0.1) * fall]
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
function gather(locks: Lock[], heads: number, strength: number, size: number, random: Rng, hold: (lock: Lock) => number = () => 1) {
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
    const k = strength * hold(lock) * pull[best] * (0.6 + 0.6 * random.next()) * (1 - Math.sqrt(least) / size * 0.4)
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

/** mm: longer hair falls by its weight, shorter hair stands as it was combed */
export const HANGS = 62

export function growHead(g: Growth): Strand[] {
  const { spec } = g
  if (spec.cut === 'braids' || spec.cut === 'locs') return growRopes(g)
  if (spec.cut === 'shaved' || spec.cut === 'bald') return growClipped(g)
  if (spec.cut === 'tied') return growTied(g)
  if (spec.curl === 'coily') return growCoils(g)
  return spec.top > HANGS ? growLong(g) : growShort(g)
}

function collector(g: Growth, stream: string) {
  const random = createRng(g.seed, stream)
  const out: Strand[] = []
  const push = (points: V3[], width: number, column: number, from = 0, tip = 0.6, shade = random.next(), normal?: V3) => {
    out.push({ points: points.flat(), width: width / 2000, tip, column, from, random: Math.min(1, Math.max(0, shade)), normal })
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
    const r = (radius * smoothstep(25, 150, s)) / 1000
    return add(p, add(scale(flat, r * Math.sin(turn)), scale(out, r * 0.6 * Math.cos(turn))))
  })
}

/** Hair that hangs: what grows high on the head lies over what grows below it. */
function growLong(g: Growth): Strand[] {
  const { spec, scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.long')
  const noise = g.seed % 97
  const centre = add(at.origin, [0, 0.03, -0.01])
  const curly = spec.curl === 'curly'
  const radius = spec.curl === 'straight' ? 1.2 : curly ? 6.5 : spec.radius * 1.9
  const pitch = spec.curl === 'straight' ? 160 : curly ? 45 : spec.pitch * 1.7
  const shrink = curly ? 0.62 : 1
  // Hair of the whole crown passes over the sides: its solid section spread round the head, loosely packed.
  const mass = thickness(spec, 130) * (curly ? 1.9 : spec.curl === 'wavy' ? 1.1 : 0.7)
  // How far back the hair that hangs in front of the shoulders starts.
  const reach = random.range(-25, 35)
  const lockOf = ({ root, q }: { root: Root; q: V3 }, loose: number): Lock => {
    const length = scalp.length(q) * shrink * (0.8 + 0.22 * Math.sqrt(random.next())) * (1 - 0.12 * smoothstep(20, 80, q[2]))
    const rank = Math.min(1, Math.max(0, scalp.inside(q) / 105 + 0.25 * (random.next() - 0.5)))
    const height = mass * (0.12 + 0.88 * rank) * (1 + 0.25 * drift(noise, q, 25)) + loose
    const segments = Math.max(6, Math.round(length / (curly ? (rank < 0.35 ? 24 : 9) : spec.curl === 'wavy' ? (rank < 0.35 ? 17 : 12.5) : rank < 0.35 ? 24 : 15)))
    const points = hang(g, root, length, height, segments, 0.12 * drift(noise + 3, q, 30) + 0.06 * random.normal(), q[2] + 22 * drift(noise + 7, q, 28) + 10 * random.normal() > reach)
    return { root, q, length, rank, points, width: 0, column: 0 }
  }
  // In front of the ear only fine hair grows; a whole lock from there would hang by itself over the cheek.
  const whisker = (q: V3) => smoothstep(8, 25, q[2]) * smoothstep(50, 25, q[1])
  const locks = spread(g, curly ? 900 : 540, 'hair.locks', (q) => scalp.density(q) * (1 - 0.92 * whisker(q)) * (0.35 + 0.65 * smoothstep(0, 10, scalp.inside(q)))).map((r) => lockOf(r, 0))
  // A few large locks, and finer ones inside them; what lies on top stays looser.
  gather(locks, curly ? 40 : 26, 0.45, 62, random)
  gather(locks.filter((l) => l.rank < 0.8), 150, 0.4, 24, random)
  for (const l of locks) smooth(l.points)
  for (const l of locks) {
    const roll = random.next()
    const edge = smoothstep(0, 16, scalp.inside(l.q)) * smoothstep(1, 10, Math.abs(scalp.parting(l.q)))
    const column = curly && edge > 0.35 ? (roll < 0.82 ? Column.curl : roll < 0.94 ? Column.coil : Column.frizz) : edge < 0.6 ? (roll < 0.4 ? Column.thin : Column.wisp) : l.rank < 0.45 ? Column.full : roll < 0.45 ? Column.full : roll < 0.8 ? Column.lock : Column.thin
    const width = (curly ? 13 : l.rank < 0.45 ? 12 : 9) * (0.35 + 1.1 * random.next()) * (0.25 + 0.75 * edge)
    const points = wave(l.points, l.length, radius * (0.4 + 0.5 * drift(noise + 11, l.q, 33) + 1.0 * random.next()), pitch * (1 + 0.18 * drift(noise + 13, l.q, 45) + 0.06 * random.normal()), 2.4 * drift(noise + 5, l.q, 55) + 0.35 * random.normal(), centre)
    for (let i = 1; i < points.length; i++) field.clear(points[i], 0.0008)
    if (!curly) {
      smooth(points)
      for (let i = 1; i < points.length; i++) field.clear(points[i], 0.0008)
      relax(points, field, 0.0008)
    }
    push(curly ? points : round(points), width, column, column === Column.curl ? 1 - l.length / (width * 5) : curly ? Math.max(0, 1 - l.length / (width * 6.6)) : 0, 0.3, 0.5 + 0.2 * drift(noise + 9, l.q, 16) + 0.55 * (random.next() - 0.5))
  }
  for (const r of spread(g, 90, 'hair.stray', (q) => (scalp.inside(q) > 25 ? scalp.density(q) : 0))) {
    const l = lockOf(r, 2 + 5 * random.next())
    push(wave(l.points, l.length, radius * 1.3, pitch, 6.28 * random.next(), centre), 0.11, Column.hair, 0, 0.3)
  }
  // The first centimetres of single hairs open the hairline and the parting.
  const single = (count: number, stream: string, share: (q: V3) => number, patch?: Patch) => {
    for (const { root, q } of spread(g, count, stream, share, patch)) {
      const length = 25 + 75 * random.next() ** 2
      push(hang(g, root, length, 1.5 + mass * 0.5 * random.next(), 4, 0.35 * random.normal(), q[2] > reach), 0.1, Column.hair, 0, 0.25)
    }
  }
  // The hair runs apart from the parting, so more of it starts there.
  for (const { root, q } of spread(g, 5200, 'hair.parted', (q) => (scalp.inside(q) < 8 ? 0 : 0.8 * scalp.density(q) * Math.max(smoothstep(16, 5, Math.abs(scalp.parting(q))), spec.fringe ? smoothstep(-10, 10, q[2]) * smoothstep(50, 30, q[2]) : 0)))) {
    const length = 45 + 40 * random.next(), width = (curly ? 7 : 5) * (0.6 + 0.8 * random.next())
    const points = hang(g, root, length, mass * 0.3 * random.next(), 4, 0.3 * random.normal(), false)
    push(points, width, curly ? Column.coil : random.next() < 0.5 ? Column.full : Column.lock, 0, 0.4, 0.5 + 0.2 * drift(noise + 9, q, 16) + 0.4 * (random.next() - 0.5))
  }
  single(12000, 'hair.front', (q) => { const d = scalp.inside(q); return d > -2 && d < 12 ? 0.5 * smoothstep(-2, 4, d) : 0 }, g.edge)
  fineHairs(g, push, random)
  return out
}

/** Cuts the corners off a path where it still turns sharply. */
function round(points: V3[]): V3[] {
  for (let pass = 0; pass < 2; pass++) {
    points = points.flatMap((b, i) => {
      if (i === 0 || i === points.length - 1) return [b]
      const a = points[i - 1], c = points[i + 1]
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
      if (dot(u, v) > 0.95 * Math.hypot(...u) * Math.hypot(...v)) return [b]
      return [add(b, scale(u, -0.25)), add(b, scale(v, 0.25))]
    })
  }
  return points
}

/** Draws a path that was pushed round ear, neck or shoulder straight again until it bends no harder than hair does. */
function relax(points: V3[], field: Field, height: number) {
  for (let pass = 0; pass < 8; pass++) {
    let sharp = false
    for (let i = 1; i < points.length - 1 && !sharp; i++) {
      const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
      sharp = dot(u, v) < 0.88 * Math.hypot(...u) * Math.hypot(...v)
    }
    if (!sharp) return
    smooth(points)
    for (let i = 1; i < points.length; i++) field.clear(points[i], height)
  }
}

/** Takes the kinks out of a path that met neck or shoulder. */
function smooth(points: V3[]) {
  for (let pass = 0; pass < 2; pass++) for (let i = 2; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1]
    points[i] = [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4, (a[2] + 2 * b[2] + c[2]) / 4]
  }
}

/** Nothing but stubs: a shaved head, or the ring that is left round a bald one. */
function growClipped(g: Growth): Strand[] {
  const { random, out, push } = collector(g, 'hair.clip')
  stubs(g, push, () => 1)
  if (g.spec.cut === 'bald') for (const { root, q } of spread(g, 7500, 'hair.clipped', (q) => g.scalp.density(q))) {
    const hair = 8 + 4 * random.next()
    // The border of the ring is single hairs.
    if (random.next() > smoothstep(0.35, 0.8, g.scalp.density(q))) {
      push(walk(g, root, hair, 1.5 + random.next(), 1, 0.2, 0.5 * random.normal()), 0.11, Column.hair, 0, 0.3)
      continue
    }
    push(walk(g, root, hair * 1.6, 1.5 + random.next(), 1, 0.2, 0.3 * random.normal()), 2.6 + 2.4 * random.next(), Column.clipped, 0, 1)
  }
  return out
}

/** Braids and locs: each rope hangs from its own square of skin, with the skin showing between them. */
function growRopes(g: Growth): Strand[] {
  const { spec, scalp, field } = g
  const { random, out, push } = collector(g, 'hair.ropes')
  const noise = g.seed % 97, locs = spec.cut === 'locs', reach = random.range(-25, 35)
  for (const { root, q } of spread(g, locs ? 190 : 230, 'hair.locks', (q) => scalp.density(q))) {
    const length = scalp.length(q) * (0.85 + 0.2 * random.next()), rank = Math.min(1, Math.max(0, scalp.inside(q) / 105))
    const points = hang(g, root, length, 3 + 11 * rank, Math.max(5, Math.round(length / 15)), 0.12 * drift(noise + 3, q, 30) + 0.1 * random.normal(), q[2] + 14 * random.normal() > reach)
    smooth(points)
    for (let i = 1; i < points.length; i++) field.clear(points[i], 0.0025)
    const width = (locs ? 8.5 : 7) * (0.85 + 0.3 * random.next())
    push(points, width, locs ? Column.loc : Column.braid, 1 - length / (80 * (width / 7)), locs ? 0.9 : 0.6)
  }
  stubs(g, push, (q) => 0.6 * smoothstep(0, 8, scalp.inside(q)))
  return out
}

/** Hair drawn back over the skull to a tie, and what hangs or stands from it. */
function growTied(g: Growth): Strand[] {
  const { spec, scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.tied')
  const noise = g.seed % 97, coily = spec.curl === 'coily', curly = coily || spec.curl === 'curly'
  const tie: V3 = add(at.origin, [0, 0.04, -0.118])
  const centre = add(at.origin, [0, 0.03, -0.01])
  field.clear(tie, 0.011)
  for (const { root, q } of spread(g, 760, 'hair.locks', (q) => scalp.density(q) * (0.4 + 0.6 * smoothstep(0, 9, scalp.inside(q))))) {
    const points: V3[] = [add(root.p, scale(root.n, -0.0005))]
    const height = 1 + 2.5 * random.next()
    const far = Math.hypot(root.p[0] - tie[0], root.p[1] - tie[1], root.p[2] - tie[2])
    const steps = Math.max(3, Math.round(far / 0.02))
    const end = add(tie, [0.006 * random.normal(), 0.006 * random.normal(), 0])
    for (let i = 1; i <= steps; i++) {
      const p = points[i - 1], left = steps - i + 1
      const next: V3 = [p[0] + (end[0] - p[0]) / left, p[1] + (end[1] - p[1]) / left, p[2] + (end[2] - p[2]) / left]
      if (i < steps) field.clear(next, (height * Math.min(1, i / 2) + 1.5) / 1000)
      points.push(next)
    }
    smooth(points)
    for (let i = 1; i < steps; i++) field.clear(points[i], (height * Math.min(1, i / 2) + 0.8) / 1000)
    relax(points, field, 0.001)
    const edge = smoothstep(0, 12, scalp.inside(q))
    push(round(points), (6 + 4 * random.next()) * (0.5 + 0.5 * edge), edge < 0.6 ? Column.thin : random.next() < 0.6 ? Column.full : Column.lock, 0, 0.8, 0.5 + 0.25 * drift(noise, q, 13) + 0.3 * (random.next() - 0.5))
  }
  if (coily) {
    // A puff: tufts all round the tie.
    const size = Math.min(48, spec.top * 0.33), middle = add(tie, [0, 0.004, -size * 0.0008])
    for (let i = 0; i < 1500; i++) {
      const a = normalize([random.normal(), random.normal(), random.normal()]), side = normalize(cross(a, [random.normal(), random.normal(), random.normal()]))
      const r = size * (0.55 + 0.25 * random.next()) / 1000
      const points = [add(middle, scale(a, r)), add(middle, add(scale(a, r + 0.007), scale(side, 0.003))), add(middle, add(scale(a, r + 0.011), scale(side, 0.01)))]
      for (const p of points) field.clear(p, 0.001)
      push(points, 7 + 3 * random.next(), random.next() < 0.85 ? Column.coil : Column.frizz, 0.55, 1)
    }
    return out
  }
  const length = spec.top * (curly ? 0.6 : 0.85)
  for (let i = 0; i < 130; i++) {
    const a = 2 * Math.PI * random.next(), r = Math.sqrt(random.next()), long = length * (0.65 + 0.38 * random.next())
    const steps = Math.round(long / (curly ? 10 : 15)), points: V3[] = []
    for (let k = 0; k <= steps; k++) {
      const s = (k / steps) * long
      // Out of the tie, over, and down, widest a hand below it.
      const wide = (5 + (curly ? 26 : 15) * smoothstep(0, 90, s) * (1 - 0.45 * smoothstep(90, length, s))) * r
      const p = add(tie, [(Math.cos(a) * wide) / 1000, (12 * smoothstep(0, 25, s) - Math.max(0, s - 22) + Math.sin(a) * 4) / 1000, (-26 * smoothstep(0, 45, s) + Math.sin(a) * wide) / 1000])
      field.clear(p, 0.002)
      points.push(p)
    }
    const width = (curly ? 13 : 8) * (0.6 + 0.8 * random.next())
    push(wave(points, long, curly ? 4 : spec.curl === 'wavy' ? spec.radius * 0.8 : 1, curly ? 40 : 80, a + random.normal() * 0.5, centre), width, curly ? (coily ? Column.coil : Column.curl) : random.next() < 0.5 ? Column.lock : Column.full, curly ? (coily ? Math.max(0, 1 - long / (width * 6.6)) : 1 - long / (width * 5)) : 0, 0.3)
  }
  fineHairs(g, push, random)
  return out
}

/** Tight coils stand away from the head and hold each other up: tufts of coils on a rounded form. */
function growCoils(g: Growth): Strand[] {
  const { scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.coils')
  const noise = g.seed % 97
  const middle = add(at.origin, [0, 0.03, -0.01])
  // A coil keeps under half of its hair's length, and the outside is an even surface with small lumps.
  const formAt = (q: V3) => scalp.length(q) * 0.42 * (0.12 + 0.88 * smoothstep(0, 18 + scalp.length(q) * 0.25, scalp.inside(q)) ** 0.8) * (0.55 + 0.45 * smoothstep(-45, 35, q[1])) * (1 + 0.2 * drift(noise, q, 6) + 0.08 * drift(noise + 2, q, 22))
  const tall = scalp.length([0, 130, 0]) * 0.42
  const count = tall > 26 ? 5600 : 4600
  for (const { root, q } of spread(g, count, 'hair.locks', (q) => scalp.density(q) * smoothstep(1, 9, scalp.inside(q)))) {
    const form = formAt(q)
    const rank = random.next()
    const top = Math.max(1.2, form * (rank < 0.35 ? 0.72 : 0.86 + 0.2 * random.next()))
    // Only the outer part of tall hair is seen.
    const start = Math.max(0, top - 26) * smoothstep(12, 40, scalp.inside(q))
    const out3 = normalize(add(root.n, scale(normalize([root.p[0] - middle[0], root.p[1] - middle[1], root.p[2] - middle[2]]), form > 20 ? 1.5 : 0.3)))
    // Hair over the forehead stands up more than forward.
    out3[1] += 0.55 * smoothstep(20, 80, q[2]) * smoothstep(0, 40, form)
    const side = normalize(cross(out3, [random.normal(), random.normal(), random.normal()]))
    // The end of each tuft winds back on itself, so the outside is made of curls and not of points.
    const long = top - start, wind = Math.min(long, 9 + 5 * random.next()), turn = 1.4 + 1.6 * random.next(), lean = 0.3 * random.normal()
    const steps = 3
    const points: V3[] = [add(root.p, scale(out3, start / 1000))]
    let up = start, over = 0
    for (let i = 1; i <= steps; i++) {
      const straight = Math.max(0, long - wind)
      if (i === 1 && straight > 0) (up += straight), (over += straight * lean)
      else {
        const a = lean + turn * ((i - 0.5) / steps), ds = (wind * 1.25) / (straight > 0 ? steps - 1 : steps)
        up += ds * Math.cos(a)
        over += ds * Math.sin(a)
      }
      const p = add(root.p, add(scale(out3, up / 1000), scale(side, over / 1000)))
      field.clear(p, 0.0007)
      points.push(p)
    }
    const width = (rank < 0.35 ? 9 : 6) * (1 + 0.45 * smoothstep(20, 50, form)) * (0.75 + 0.5 * random.next()) * Math.min(1, 0.3 + form / 11) * (0.35 + 0.65 * smoothstep(1, 12, scalp.inside(q)))
    const real = long * 1.15
    push(points, width, rank > 0.88 ? Column.frizz : Column.coil, Math.max(0, 1 - (real / 40) * (6 / width) * 1.4), 1, 0.5 + 0.3 * drift(noise + 9, q, 11) + 0.4 * (random.next() - 0.5))
  }
  for (const { root, q } of spread(g, 26000, 'hair.edge', (q) => { const d = scalp.inside(q); return d > -2.5 && d < 13 ? 0.2 + 0.8 * smoothstep(-2.5, 3, d) - 0.6 * smoothstep(6, 13, d) : 0 }, g.edge)) {
    const long = 1.5 + 3 * random.next() + 0.25 * Math.max(0, scalp.inside(q))
    if (random.next() < 0.75 - 0.075 * scalp.inside(q)) {
      push(walk(g, root, long * 1.6, 0.6 + random.next() * 1.2, 2, 0.3, 1.8 * random.normal()), 0.075, Column.hair, 0, 0.2)
      continue
    }
    push(walk(g, root, long, 0.8 + random.next() + long * 0.2, 1, 0.2, 1.4 * random.normal()), 1.6 + 1.4 * random.next(), Column.frizz, 0.8, 1, 0.5 * random.next() + 0.2 * drift(noise, q, 9))
  }
  return out
}

/** Short fine hairs along the hairline. */
function fineHairs(g: Growth, push: ReturnType<typeof collector>['push'], random: Rng) {
  const { scalp } = g
  for (const { root, q } of spread(g, 20000, 'hair.fine', (q) => { const d = scalp.inside(q); return d > -5 && d < 7 && scalp.length(q) > 14 ? 0.22 + 0.4 * smoothstep(25, 45, Math.abs(q[0])) * smoothstep(5, 25, q[2]) : 0 }, g.edge)) {
    // Drawn back with the rest, most of them reach the tie.
    const tied = g.spec.cut === 'tied' && random.next() < 0.75
    const length = tied ? 14 + 34 * random.next() : Math.min(scalp.length(q), 4 + 14 * random.next() ** 2)
    push(walk(g, root, length, 1 + 2 * random.next(), tied ? 3 : 2, 0.4, (tied ? 0.12 : 0.4) * random.normal()), 0.09, Column.hair, 0, 0.2)
  }
}

/** Cut hair: locks that lie over one another where it is long enough, patches of clipped hair where it is not. */
function growShort(g: Growth): Strand[] {
  const { spec, scalp, field } = g
  const { random, out, push } = collector(g, 'hair.grow')
  const noise = g.seed % 97
  const CUT = 14 // mm: shorter hair is drawn as clipped patches
  const lengthAt = (q: V3) => scalp.length(q)
  /** 0 at the hairline over the forehead, 1 a centimetre and a half behind it */
  const behind = (q: V3) => smoothstep(1, 15, scalp.inside(q))
  const shade = (q: V3) => 0.5 + 0.22 * drift(noise + 9, q, 10)
  const tallAt = (q: V3, length: number) => thickness(spec, length) * (1 + spec.lift * smoothstep(35, 80, q[2]) * smoothstep(40, 70, q[1]) * 1.6) * (1 + 0.3 * drift(noise, q, 14))

  const locks: Lock[] = spread(g, 3300, 'hair.locks', (q) => scalp.density(q) * smoothstep(CUT * 0.7, CUT * 1.8, lengthAt(q)) * (0.15 + 0.85 * behind(q)) * smoothstep(1, 6, scalp.inside(q))).map(({ root, q }) => {
    const length = Math.max(CUT * 0.7, lengthAt(q) * (0.78 + 0.34 * random.next()) * (0.6 + 0.4 * behind(q)))
    // Where few hairs are left they lie singly, not in tufts.
    const rank = random.next(), edge = behind(q) * smoothstep(0.15, 0.75, scalp.density(q))
    const lean = 0.35 * drift(noise + 3, q, 17) + 0.2 * random.normal()
    const segments = length < 16 ? 2 : length < 32 ? 3 : 4
    const roll = random.next()
    const column = edge < 0.5 ? (roll < 0.35 ? Column.thin : Column.wisp) : rank < 0.5 ? (roll < 0.8 ? Column.full : Column.lock) : roll < 0.4 ? Column.lock : roll < 0.8 ? Column.thin : Column.wisp
    const width = (rank < 0.5 ? 5.5 : 3.4) * Math.min(1, 0.35 + length / 45) * (0.55 + 0.9 * random.next()) * (0.45 + 0.55 * edge)
    return { root, q, length, rank, points: walk(g, root, length, tallAt(q, length) * (0.15 + 0.95 * rank) * (0.45 + 0.55 * edge), segments, 0.45, lean), width, column }
  })
  // Tufts of unequal size, large ones first.
  // Not along the hairline, where they would stand as a row of teeth.
  const hold = (l: Lock) => smoothstep(3, 32, scalp.inside(l.q)) * smoothstep(0.2, 0.8, scalp.density(l.q))
  gather(locks, 70, 0.35, 38, random, hold)
  gather(locks, 260, 0.4, 15, random, hold)
  for (const l of locks) {
    for (let i = 1; i < l.points.length; i++) field.clear(l.points[i], 0.0006)
    push(l.points, l.width, l.column, 0, 0.85, shade(l.q) + 0.5 * (random.next() - 0.5))
  }

  for (const { root, q } of spread(g, 5500, 'hair.clipped', (q) => scalp.density(q) * smoothstep(CUT * 2, CUT, lengthAt(q)) * smoothstep(2.5, 6, lengthAt(q)))) {
    const hair = lengthAt(q)
    // Where it is sparse a patch would float by itself.
    if (random.next() > smoothstep(0.35, 0.8, scalp.density(q))) {
      push(walk(g, root, hair, 1 + random.next(), 1, 0.2, 0.4 * random.normal()), 0.1, Column.hair, 0, 0.3)
      continue
    }
    push(walk(g, root, hair * 1.8 * (0.75 + 0.5 * random.next()), Math.min(2.5, 0.3 + hair * 0.28), 1, 0.2, 0.3 * random.normal()), 2.6 + 2.6 * random.next(), Column.clipped, 0, 1, shade(q))
  }
  stubs(g, push, (q) => smoothstep(9, 4, lengthAt(q)))

  // Single hairs: they cross the locks, stray from the outline and open the hairline.
  for (const { root, q } of spread(g, 900, 'hair.stray', (q) => (lengthAt(q) < CUT ? 0 : scalp.density(q)))) {
    const length = lengthAt(q) * (0.7 + 0.4 * random.next())
    push(walk(g, root, length, tallAt(q, length) * (0.75 + 0.6 * random.next() ** 4), 3, 0.75, 0.6 * random.normal()), 0.11, Column.hair, 0, 0.3)
  }
  for (const { root, q } of spread(g, 16000, 'hair.front', (q) => { const d = scalp.inside(q); return d > -2 && d < 14 && lengthAt(q) > CUT ? 0.55 * smoothstep(-2, 5, d) : 0 }, g.edge)) {
    const length = lengthAt(q) * (0.25 + 0.75 * random.next() * behind(q) + 0.2 * random.next())
    push(walk(g, root, length, tallAt(q, length) * (0.2 + 0.7 * random.next()), 3, 0.6, 0.3 * drift(noise + 3, q, 17) + 0.35 * random.normal()), 0.1, Column.hair, 0, 0.25)
  }
  return out
}

/** Hair of a few millimetres: patches that lie on the skin. */
function stubs(g: Growth, push: ReturnType<typeof collector>['push'], share: (q: V3) => number) {
  const random = createRng(g.seed, 'hair.stubs')
  for (const { root, q } of spread(g, 5200, 'hair.stubble', (q) => g.scalp.density(q) * share(q))) {
    const n = root.n, comb = g.scalp.comb(q, n), size = 10 * (0.8 + 0.4 * random.next())
    const at = (s: number): V3 => add(root.p, add(scale(comb, (s * size) / 1000), scale(n, 0.0004)))
    push([at(-0.5), at(0.5)], size, random.next() < g.scalp.density(q) * 1.3 - 0.35 ? Column.stubble : Column.sparse, 0, 1, random.next(), n)
  }
}

