// Head hair: every lock walks over the skin from its root, combed, resting on the hair below it,
// pulled down by its weight and kept clear of head, ears, neck and shoulders. Then neighbours gather and curl.
import { add, clamp, cross, distance, dot, lerp, nearest, normalize, scale, smoothstep, sub, type V3 } from '../head/math.ts'
import { createRng, type Rng } from '../person/rng.ts'
import { paleness } from './color.ts'
import { Column, type Strand } from './strand.ts'
import type { Close, Field, Root } from './surface.ts'
import { before, island, nape, planted, shavedShare, temple, whisker, type Scalp } from './scalp.ts'
import type { HairSpec } from './spec.ts'
import type { Places } from './places.ts'

export interface Growth {
  at: Places
  spec: HairSpec
  scalp: Scalp
  field: Field
  /** the same skin and cloth by their triangles, for the few that are laid on them one by one */
  close: () => Close
  /** the skin that grows hair, and the band along its edge; areas in m2 */
  skin: Patch
  edge: Patch
  /** the skin round the ears, bare or not */
  ear: Patch
  seed: number
  tufts?: (q: V3) => Tuft
}

/** What the locks of one place on the head have in common, so that neighbours differ from the next group and not from each other. */
interface Tuft {
  /** 1 in its middle to 0 where the next begins */
  near: number
  /** how much of what may be cut away is, 0..1 */
  short: number
  /** how much heavier it falls than its cut has it: negative stands off */
  fall: number
}
const TUFTS = 70, PLAIN: Tuft = { near: 0, short: 0, fall: 0 }

/** The groups of a head. They have a draw of their own, and a head without traits has none. */
function tuftsOf(g: Growth): (q: V3) => Tuft {
  const { fall, layering, clumps } = g.spec.own
  if (!fall && !layering && !clumps) return () => PLAIN
  const random = createRng(g.seed, 'traits.tufts'), noise = g.seed % 89
  const all = Array.from({ length: TUFTS }, () => ({ q: g.scalp.local(g.skin.draw(random).p), short: random.next(), fall: fall * (0.65 + 0.35 * random.next()) }))
  let last: V3 | undefined, found = PLAIN
  return (q) => {
    if (last && q[0] === last[0] && q[1] === last[1] && q[2] === last[2]) return found
    let least = Infinity, next = Infinity, best = all[0]
    // Their borders run in and out, or the head would be laid out in tiles.
    const p = add(q, [5 * drift(noise, q, 9), 0, 5 * drift(noise + 1, q, 9)])
    for (const one of all) {
      const d = (one.q[0] - p[0]) ** 2 + (one.q[1] - p[1]) ** 2 + (one.q[2] - p[2]) ** 2
      if (d < least) (next = least), (least = d), (best = one)
      else if (d < next) next = d
    }
    last = [...q]
    return (found = { near: 1 - Math.sqrt(least / next), short: best.short, fall: best.fall })
  }
}

/** Width of a lock at its tip, and the way over which its hairs end, by how much more than usual it runs to a point. */
const tipOf = ({ own: { taper } }: HairSpec, tip: number) => (taper < 0 ? tip - taper * 0.4 * (1 - tip) : tip * (1 - 0.55 * taper))
const endsOf = ({ own: { taper } }: HairSpec, ends: number) => ends * (1 + 0.8 * taper)
/** How strongly the locks of a tuft pull together. */
const bound = ({ own: { clumps } }: HairSpec, strength: number) => Math.min(0.92, strength * (1 + 0.8 * clumps))

const lerpTo = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

interface Patch { draw(random: Rng): Root; area: number }

interface Lock { /** its number among those of its head, whatever becomes of the others */ id?: number; root: Root; q: V3; length: number; rank: number; points: V3[]; width: number; column: number }

const mm = 0.001

/** Another root on the skin around this one, mostly within `by` mm. */
const beside = (root: Root, by: number, random: Rng): Root => ({ ...root, p: add(root.p, scale(normalize(cross(root.n, [random.normal(), random.normal(), random.normal()])), 1.4 * by * mm * random.normal())) })

/** mm that hanging hair may be pushed clear of the skin, within what the field knows */
const FREE = 14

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

/** How hair grows in front of the ear: down and a little back. */
const BURNS: V3 = [0, -1, -0.38]

/** Metres off the skin at the least. The field is a millimetre off in places, and hair that is pressed down or wound wider than its cut has it lies there everywhere. */
const above = ({ owned, steady, own }: HairSpec, least: number) => (owned ? least + 0.0008 + (steady ? 0.0012 * Math.max(0, -own.volumeTop) : 0) : least)

/** The path of one cut lock. `burns`, 0..1, turns it the way of the sideburn. `length` and `height` in mm; `height` is how far off the skin it lies once it has left it. */
function walk(g: Growth, root: Root, length: number, height: number, segments: number, stiff: number, lean = 0, burns = 0): V3[] {
  const { scalp, field } = g
  const inner = Math.max(1, Math.ceil(length / segments / 7))
  const ds = length / segments / inner
  // Cut hair leaves the skin at an angle and bends over; the longer it is the less that shows.
  const rise = Math.min(length * 0.55, Math.max(height * 1.6, 6)), fall = g.tufts!(scalp.local(root.p)).fall, high = height * (1 - 0.3 * fall)
  let p: V3 = add(root.p, scale(root.n, -0.0005))
  let n = root.n
  const flow = (q: V3, m: V3): V3 => {
    const own = scalp.comb(q, m), f = burns ? normalize(add(scale(own, 1 - burns), scale(BURNS, burns))) : own
    return lean === 0 ? f : normalize(add(f, scale(cross(m, f), lean)))
  }
  let d = normalize(add(flow(scalp.local(p), n), scale(n, Math.min(2.5, (1.6 * height) / rise + 0.25))))
  const out: V3[] = [p]
  for (let i = 1; i <= segments * inner; i++) {
    const s = i * ds
    const off = field.distance(p[0], p[1], p[2]) * 1000
    if (off < 15) {
      n = field.normal(p, n)
      const slope = Math.max(-0.7, Math.min(1.2, (high * scalp.volume(scalp.local(p)) * smoothstep(0, rise, s) - off) / Math.max(ds, 4)))
      const goal = normalize(add(flow(scalp.local(p), n), scale(n, slope)))
      d = normalize(add(scale(d, stiff), scale(goal, 1 - stiff)))
    } else if (g.spec.way !== 'whorl') {
      // High above the skin it still goes the way it was combed, and leans back towards the head.
      const goal = normalize(add(flow(scalp.local(p), n), scale(n, -0.35)))
      d = normalize(add(scale(d, stiff), scale(goal, 1 - stiff)))
    }
    d = normalize(add(d, [0, ((-0.0022 * ds * Math.min(s, 120)) / 12) * (1 + 0.9 * fall), 0]))
    p = add(p, scale(d, ds / 1000))
    field.clear(p, above(g.spec, 0.0006))
    if (i % inner === 0) out.push(p)
  }
  return out
}

/** The path of hair that hangs: combed over the skull to its widest place, then straight down until neck or shoulder turns it. */
function hang(g: Growth, root: Root, length: number, height: number, segments: number, lean: number, forward: boolean): V3[] {
  const { scalp, field } = g
  const inner = Math.max(1, Math.ceil(length / segments / 7))
  const ds = length / segments / inner
  const fan = lean * 2.2, fore = scalp.bangs(scalp.local(root.p)), weight = fore ? 0 : g.tufts!(scalp.local(root.p)).fall
  // Only what reaches the shoulder parts there to the front and to the back.
  const parts = g.spec.level !== null && g.spec.level > -30 ? 0 : 1
  const locs = g.spec.style === 'locs', long = locs || (g.spec.cut === 'long' && g.spec.curl !== 'curly')
  let n = root.n
  // At the parting hair lies on the head and fills out on its way to the side, or the outline from the front would have a notch there.
  const flat = (g.spec.cut === 'medium' || g.spec.cut === 'long') && g.spec.curl !== 'curly'
  const filled = (q: V3) => !flat ? 1 : 0.1 + 0.9 * Math.max(Math.min(1, Math.abs(scalp.parting(q)) / 85) ** 1.6, smoothstep(-20, -50, q[2]))
  // Volume on top begins beside the parting, where the cut itself lies flat.
  const lifted = (q: V3) => (g.spec.own.volumeTop > 0 ? (flat ? 14 : 9) * g.spec.own.volumeTop * smoothstep(70, 100, q[1]) * smoothstep(3, 26, Math.abs(scalp.across(q))) : 0)
  // What rises so slowly must start on the skin: from under it the first centimetre would stay there, and bare scalp show.
  let p: V3 = add(root.p, scale(n, lerp(0.0004, -0.0005, smoothstep(0.3, 0.6, filled(scalp.local(root.p))))))
  let d = normalize(add(scalp.comb(scalp.local(p), n, fore), scale(n, (0.18 + Math.min(0.5, height / 28)) * filled(scalp.local(p)))))
  const out: V3[] = [p]
  for (let i = 1; i <= segments * inner; i++) {
    const s = i * ds
    const q = scalp.local(p)
    const off = field.distance(p[0], p[1], p[2]) * 1000
    // It lies closer again where it rests on shoulder, chest and back.
    const want = Math.max(flat ? 1.3 * smoothstep(0, 6, s) : 0, height * (1 - 0.25 * weight) * scalp.volume(q) * smoothstep(0, 32, s) * filled(q) + lifted(q) * smoothstep(0, 20, s)) * (1 - 0.75 * smoothstep(-70, -130, q[1]))
    // Below the ears it falls straight, some of it brought forward, and spreads a little.
    const fall = smoothstep(10, -60, q[1]) * smoothstep(-190, -120, q[1])
    const inward = -0.16 * Math.sign(q[0]) * smoothstep(15, 45, Math.abs(q[0])) * smoothstep(30, -20, q[1]) * smoothstep(-130, -90, q[1]) * smoothstep(35, -10, q[2])
    // Long hair passes the shoulder as wide as the head and narrows slowly on the back. Locs are heavy and hang close to the neck all round.
    const between = !long ? 0 : locs ? -0.3 * Math.sign(q[0]) * smoothstep(34, 66, Math.abs(q[0])) * smoothstep(5, -45, q[1]) : forward ? 0 : -0.14 * Math.sign(q[0]) * smoothstep(15, 60, Math.abs(q[0])) * smoothstep(-90, -150, q[1])
    // Heavy hair closes in under the ears, light hair swings out.
    const swing = -0.2 * weight * Math.sign(q[0]) * smoothstep(10, 45, Math.abs(q[0])) * (weight > 0 ? 0.7 * smoothstep(12, -40, q[1]) : smoothstep(35, -25, q[1])) * smoothstep(-150, -90, q[1])
    let goal: V3 = [fan * 0.25 + inward + between + swing, -1, (forward ? 0.3 * smoothstep(75, 40, q[2]) : -0.1) * fall * parts]
    // A curtain swings out over the temple into the hair beside it.
    if (fore && g.spec.bangs === 'curtain') goal = [Math.sign(q[0]) * 0.55 * smoothstep(15, 60, q[1]), -1, -0.5 * smoothstep(15, 45, Math.abs(q[0]))]
    if (off < 15) {
      n = field.normal(p, n)
      const held = smoothstep(0, 55, q[1])
      if (held > 0) {
        const f = scalp.comb(q, n, fore)
        goal = normalize(add(scale(add(f, scale(cross(n, f), lean)), held), scale(goal, 1 - held)))
      } else if (n[1] > 0.25) {
        // On a shoulder it slides off to the front or to the back, not outwards.
        goal = normalize([-Math.sign(q[0]) * 0.2 + fan, -0.5, forward ? 1.2 : -1.2])
      }
      const into = goal[0] * n[0] + goal[1] * n[1] + goal[2] * n[2]
      // What was raised on top lies down again on its way to the sides.
      const lift = Math.max(-0.12 * held - (g.spec.own.volumeTop > 0 ? 0.4 * g.spec.own.volumeTop * smoothstep(98, 80, q[1]) * smoothstep(30, 50, q[1]) : 0), Math.min(0.5, (want - off) / 22))
      goal = normalize(add(goal, scale(n, lift - Math.min(0, into) * smoothstep(want + 4, want, off))))
    }
    // Further out than the field reaches nothing else holds it, so fuller hair leaves the head on its way down and slighter hair closes in.
    const wider = fore ? 0 : scalp.bulge(q)
    if (wider) {
      const x = p[0] - g.at.origin[0], z = p[2] - g.at.origin[2], far = Math.hypot(x, z) || 1, much = (0.5 * wider * smoothstep(5, 45, q[1])) / far
      goal = normalize(add(goal, [x * much, 0, z * much]))
    }
    const turn = 1 - Math.exp(-ds / 16)
    d = normalize(add(scale(d, 1 - turn), scale(goal, turn)))
    p = add(p, scale(d, ds / 1000))
    // Further out than the field reaches there is no way out to push it, and it would hang still.
    field.clear(p, Math.min(FREE, 0.6 + 0.6 * want * smoothstep(20, 90, s)) / 1000)
    if (i % inner === 0) out.push(p)
  }
  // Loose curls climb too slowly to get there before they turn down, so the crown is raised as a whole and the sides stay where they are.
  if (!flat && g.spec.own.volumeTop > 0) out.forEach((p, i) => {
    const [, y] = scalp.local(p), from = g.at.origin, away = normalize([p[0] - from[0], p[1] - from[1] - 0.03, p[2] - from[2] + 0.01])
    out[i] = add(p, scale(away, 2 * mm * g.spec.own.volumeTop * smoothstep(72, 100, y) * smoothstep(0, 25, i * inner * ds)))
  })
  return out
}

/** Pulls the outer part of each lock towards a few of its neighbours, so the mass breaks into tufts of unequal size. */
function gather(locks: Lock[], heads: number, strength: number, size: number, random: Rng, hold: (lock: Lock, p: V3) => number = () => 1) {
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
      const a = Math.floor(j), f = j - a, A = c.points[a], B = c.points[a + 1], P = lock.points[i], w = k * hold(lock, P) * t ** 1.6
      lock.points[i] = [P[0] + (A[0] + (B[0] - A[0]) * f - P[0]) * w, P[1] + (A[1] + (B[1] - A[1]) * f - P[1]) * w, P[2] + (A[2] + (B[2] - A[2]) * f - P[2]) * w]
    }
  }
}

/** Does a lock turn by more than 50 degrees within 12 mm below a level? Caught between neck and collar it does, and seen along the bend it looks sawn off. `most` is the cosine of another angle, `where` a smaller place to look at. */
function kinks(points: V3[], below: number, most = 0.64, where: (p: V3) => boolean = () => true): boolean {
  const gone = [0]
  for (let i = 1; i < points.length; i++) gone.push(gone[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]))
  const long = gone[gone.length - 1]
  const at = (t: number) => { let i = 1; while (i < points.length - 1 && gone[i] < t) i++; return lerpTo(points[i - 1], points[i], (t - gone[i - 1]) / Math.max(1e-6, gone[i] - gone[i - 1])) }
  for (let t = 0.012; t < long - 0.006; t += 0.004) {
    const a = at(t - 0.012), b = at(t), c = at(Math.min(long, t + 0.012))
    if (b[1] > below || !where(b)) continue
    const u = normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), v = normalize([c[0] - b[0], c[1] - b[1], c[2] - b[2]])
    if (u[0] * v[0] + u[1] * v[1] + u[2] * v[2] < most) return true
  }
  return false
}

/** Thickness in mm of hair lying on the head: solid hair over how loosely it packs. */
export function thickness(spec: HairSpec, length: number): number {
  const fibre = Math.PI * (spec.diameter / 2000) ** 2 // mm2
  const solid = (spec.density / 100) * Math.min(length, 130) * fibre
  return solid / 0.05
}

/** mm: longer hair falls by its weight, shorter hair stands as it was combed */
const HANGS = 62

/** Does any of it hang below the ears? */
export const hangs = (spec: HairSpec) => Math.max(spec.top, spec.side, spec.nape) > HANGS

/** Is it grown with hair that closes its parting towards the forehead? Shorter hair and coils leave the line open up to its end. */
export const closes = (spec: HairSpec) => spec.side > HANGS && spec.curl !== 'coily'

/** The draw of a single hair that turns white before all others: the shader takes the part of 7.31 times it past the point. */
const WHITENS = 0.1354

/** The first white hairs are seen one by one, and more of them at the temples: some of the single hairs there are, and some that run along with a lock. */
function firstWhites(g: Growth, strands: Strand[]): Strand[] {
  const { spec, scalp } = g, random = createRng(g.seed, 'hair.white'), few = spec.grey * smoothstep(0.7, 0.4, spec.grey)
  if (!few) return strands
  const at = (q: V3) => 0.12 + 0.88 * smoothstep(30, 50, Math.abs(q[0])) * smoothstep(-20, 10, q[2])
  const singles = strands.filter((s) => s.column === Column.hair), locks = strands.filter((s) => s.column < Column.hair && s.points.length > 6)
  const first = (s: Strand) => scalp.local([s.points[0], s.points[1], s.points[2]])
  for (const s of singles) if (random.next() < few * at(first(s))) s.random = WHITENS
  const added = spec.cut === 'braids' || spec.cut === 'locs' ? [] : locks.filter((s) => random.next() < ((3000 * few) / locks.length) * at(first(s))).map((s): Strand => {
    const away = [0, 1, 2].map(() => 0.35 * s.width * random.normal())
    return { ...s, points: s.points.map((v, i) => v + away[i % 3] * Math.min(1, i / 9)), width: 0.1 / 2000, column: Column.hair, from: 0, tip: 0.3, random: WHITENS, ends: undefined }
  })
  return [...strands, ...added]
}

/** Radians between the places of the layer that `settle` looks at, about 8 mm of the head, and how many of them there are across the map. */
const PLACE = 0.075, PLACES = 64
/** mm above the origin of the head where it begins, and how far out of the rounded layer the locks come to lie, or the hair would lose the volume that it is given */
const LOW = 45, OUT = 3.1
/**
 * Every lock climbs by itself to the volume on top. The higher they go the more those side by side differ, and all of them lie lowest at the parting: they stand out of each other like steps, over a flat top with two corners.
 * So they are brought towards the layer they form together, and that layer is rounded. Only points move: which locks there are, and all that was drawn for them, stays.
 */
function settle({ spec, scalp, field }: Growth, strands: Strand[]): Strand[] {
  const much = spec.steady && spec.way === 'parted' && spec.curl !== 'curly' && closes(spec) ? spec.own.volumeTop : 0
  if (much <= 0) return strands
  const sum = new Float64Array(PLACES ** 2), weight = new Float64Array(PLACES ** 2), middle: V3 = [0, 25, -10], softly = 3
  /** how far out a point is from the middle of the head, mm, and its place on a map that keeps distances from the top */
  const seen = (q: V3) => {
    const [x, y, z] = sub(q, middle), far = Math.hypot(x, y, z), turn = Math.acos(y / far) / PLACE / (Math.hypot(x, z) || 1)
    return { far, u: PLACES / 2 + x * turn, v: PLACES / 2 + z * turn }
  }
  const around = (u: number, v: number, visit: (at: number, share: number) => void) => {
    const i = Math.floor(u - 0.5), j = Math.floor(v - 0.5)
    // Three places wide and smooth, so that nothing jumps when a slider moves a lock from one to the next.
    for (let b = j; b < j + 3; b++) for (let a = i; a < i + 3; a++) if (a >= 0 && b >= 0 && a < PLACES && b < PLACES) visit(a + PLACES * b, soft(u - a) * soft(v - b))
  }
  const points = (s: Strand) => Array.from({ length: s.points.length / 3 }, (_, i) => scalp.local([s.points[i * 3], s.points[i * 3 + 1], s.points[i * 3 + 2]]))
  const high = strands.flatMap((s) => { const at = points(s); return at.some((q) => q[1] > LOW) ? [{ s, at }] : [] })
  for (const { s, at } of high) if (s.column < Column.hair) for (let i = 1; i < at.length; i++) for (const t of [0.25, 0.5, 0.75, 1]) {
    const q = lerpTo(at[i - 1], at[i], t)
    if (q[1] < LOW - 45) continue
    // What lies on top counts most: it is the layer that one sees. The short ones at the parting lie on it and hardly make it.
    const { far, u, v } = seen(q), counts = Math.exp((far - 100) / softly) * (at.length > 8 ? 1 : 0.1)
    around(u, v, (k, share) => { sum[k] += share * counts * far; weight[k] += share * counts })
  }
  const layer = sum.map((v, k) => (weight[k] > 1e-9 ? v / weight[k] : 0)), round = rounded(layer, 20)
  for (const { s, at } of high) at.forEach((q, i) => {
    const p = s.points.slice(i * 3, i * 3 + 3) as V3, hold = !i || q[1] < LOW ? 0 : Math.min(1, 2 * much) * smoothstep(LOW, LOW + 35, q[1])
    if (!hold) return
    const { far, u, v } = seen(q)
    let here = 0, goal = 0, counts = 0
    around(u, v, (k, share) => { if (layer[k]) (here += share * layer[k]), (goal += share * round[k]), (counts += share) })
    if (!counts) return
    here /= counts, goal /= counts
    // Every lock goes up or down by as much of it as it stands off the skin, or the layer would come off what lies under it and one would look in between.
    const off = Math.max(0, 1000 * field.distance(...p)), part = Math.min(1, off / Math.max(1, off + here - far))
    const over = far - here, lay = 0.75 * over * smoothstep(-10, 0, over) * smoothstep(2, 6, off)
    const by = hold * ((goal + OUT - here) * part * smoothstep(1, 4, off) - lay)
    const way = scale(sub(q, middle), (by * 0.001) / far)
    for (let k = 0; k < 3; k++) s.points[i * 3 + k] = p[k] + way[k]
  })
  return strands
}
/** The same map with every place the mean of those around it, `times` over: 20 is about 2.5 cm of the head. Empty places take no part. */
function rounded(map: Float64Array, times: number): Float64Array {
  let now = map
  for (let n = 0; n < times; n++) {
    const next = new Float64Array(map.length)
    for (let b = 1; b < PLACES - 1; b++) for (let a = 1; a < PLACES - 1; a++) {
      const k = a + PLACES * b
      if (!map[k]) continue
      let sum = 0, all = 0
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const v = now[k + i + PLACES * j], w = (2 - Math.abs(i)) * (2 - Math.abs(j)); if (v) (sum += w * v), (all += w) }
      next[k] = sum / all
    }
    now = next
  }
  return now
}
/** how much a place counts that is so many places away: smooth, and nothing from 1.5 on */
const soft = (d: number) => (Math.abs(d) < 0.5 ? 0.75 - d * d : Math.max(0, 1.5 - Math.abs(d)) ** 2 / 2)

export const growHead = (g: Growth): Strand[] => { const grown = { ...g, tufts: tuftsOf(g) }; return firstWhites(grown, settle(grown, growAll(grown))) }

function growAll(g: Growth): Strand[] {
  const { spec } = g
  if (spec.style === 'cornrows') return growRows(g)
  if (spec.cut === 'braids' || spec.cut === 'locs') return growRopes(g)
  if (spec.cut === 'shaved' || spec.cut === 'bald') return growClipped(g)
  if (spec.cut === 'tied') return growTied(g)
  if (spec.curl === 'coily') return growCoils(g)
  return closes(spec) ? growLong(g) : growShort(g)
}

/** A draw that can begin anew for each of the things that take from it. */
interface Deals extends Rng { deal(to: number): void }
/** In steady hair every lock takes its chance from a draw of its own: one that is left out deals nothing anew to those after it, or under a slider all of them would jump at every step. */
function dealt({ seed, spec }: Growth, stream: string): Deals {
  let now = createRng(seed, stream)
  return { next: () => now.next(), normal: () => now.normal(), range: (from, to) => now.range(from, to), deal: (to) => { if (spec.steady) now = createRng((seed + Math.imul(to + 1, 0x9e3779b1)) >>> 0, stream) } }
}

function collector(g: Growth, stream: string) {
  const random = dealt(g, stream)
  const out: Strand[] = []
  const push = (points: V3[], width: number, column: number, from = 0, tip = 0.6, shade = random.next(), normal?: V3, ends?: number) => {
    out.push({ points: points.flat(), width: width / 2000, tip, column, from, random: Math.min(1, Math.max(0, shade)), normal, ends: ends && column < Column.hair ? ends / 1000 : undefined })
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

/** Winds the path into a curl of its own; `radius` and `pitch` in mm. It opens at the root and closes to the full curl within one turn. */
function coiled(points: V3[], radius: number, pitch: number, phase: number, hand: number, corners = 5.5): V3[] {
  const gone = [0]
  for (let i = 1; i < points.length; i++) gone.push(gone[i - 1] + 1000 * Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]))
  const long = gone[points.length - 1], steps = Math.max(3, Math.round((long / pitch) * corners)), out: V3[] = [points[0]]
  for (let k = 1, i = 1; k <= steps; k++) {
    const s = (long * k) / steps
    while (i < points.length - 1 && gone[i] < s) i++
    const a = points[i - 1], b = points[i], f = (s - gone[i - 1]) / Math.max(1e-6, gone[i] - gone[i - 1])
    const t = normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = normalize(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), up = cross(t, side)
    const turn = hand * ((2 * Math.PI * s) / pitch) + phase, r = (radius * smoothstep(0, pitch, s)) / 1000
    out.push(add(add(a, scale([b[0] - a[0], b[1] - a[1], b[2] - a[2]], f)), add(scale(side, r * Math.sin(turn)), scale(up, r * Math.cos(turn)))))
  }
  return out
}

/** Hair that hangs: what grows high on the head lies over what grows below it. */
/** mm to either side of the parting where only fine hairs start */
const LINE = 3.5
/** mm that each side of the parting draws back where it meets the forehead */
const FLARE = 1.8

function growLong(g: Growth): Strand[] {
  const { spec, scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.long')
  const noise = g.seed % 97
  const centre = add(at.origin, [0, 0.03, -0.01])
  const curly = spec.curl === 'curly'
  // Behind the head hair comes to lie on back and shirt and goes on down; in front it would lie across the collarbone.
  const full = !curly && spec.cut === 'long'
  const rests = (p: V3) => (full || p[2] < at.origin[2]) && field.distance(p[0], p[1], p[2]) < (full ? 0.024 : 0.012)
  const radius = spec.curl === 'straight' ? 1.2 : curly ? 6.5 * spec.waves.size : spec.radius * 1.9
  const pitch = spec.curl === 'straight' ? 160 : curly ? 45 * spec.waves.turn : spec.pitch * 1.7
  const { own, owned, steady } = spec, uneven = dealt(g, 'traits.ends'), wide = curly ? spec.waves.size ** 0.4 : 1
  const shrink = curly ? 0.62 : 1
  // Long curls hang as springs that one can count, over a dark mass of others.
  const springs = curly && spec.cut === 'long'
  // Hair of the whole crown passes over the sides: its solid section spread round the head, loosely packed.
  const mass = thickness(spec, 130) * (curly ? (spec.cut === 'medium' ? 2.3 : 2.1) : spec.curl === 'wavy' ? 1.1 : 0.7)
  // How far back the hair that hangs in front of the shoulders starts.
  const reach = spec.way === 'back' ? -99 : random.range(-25, 35) * (full ? 0.3 : 1) - (full ? 48 : 0)
  const chin = at.chin[1], brow = at.brow[2][1]
  /** where the ends are cut: along a line round the head, or over the eyes */
  const cutLine = (q: V3): number => {
    if (scalp.bangs(q)) return spec.bangs === 'full' ? brow + 0.003 * random.normal() - 0.0012 * Math.max(0, Math.abs(q[0]) - 42) : brow - 0.004 - 0.0016 * Math.abs(q[0]) + 0.009 * random.normal()
    return spec.level === null ? -Infinity : chin + (spec.level + 1.5 * random.normal() - 0.07 * Math.min(0, q[2])) / 1000
  }
  // Over a deep parting the way down is longer, and what hangs beside the face has to reach the line of the cut as well.
  const lined = steady && !curly && spec.level !== null
  const lockOf = ({ root, q }: { root: Root; q: V3 }, loose: number): Lock => {
    const front = scalp.bangs(q), line = cutLine(q)
    const tuft = g.tufts!(q), ragged = uneven.normal()
    // Cut along a line, hair is layered from that line up. Shorter all the way, a whole tuft would end above it and leave a step.
    const layered = front ? 1 : (1 - (lined ? 0 : 0.18 * own.layering * tuft.short)) * (1 + 0.05 * own.tips * ragged)
    const length = layered * (front ? 170 : scalp.length(q) * (curly ? 0.86 + 0.14 * random.next() : (full ? 0.88 : lined ? 0.94 : 0.8) - 0.25 * spec.chop + ((full ? 0.14 : 0.22) + 0.25 * spec.chop) * Math.sqrt(random.next())) * (1 - (full || lined ? 0 : 0.12) * smoothstep(20, 80, q[2]))) * shrink
    const rank = Math.min(1, Math.max(0, scalp.inside(q) / 105 + 0.25 * (random.next() - 0.5)))
    const height = (front ? 3 + 7 * random.next() : mass * (0.12 + 0.88 * rank)) * (1 + 0.25 * drift(noise, q, 25)) + loose
    const segments = Math.max(6, Math.round(length / (curly ? (rank < 0.35 ? 26 : 11.5) : spec.curl === 'wavy' ? ((rank < 0.35 ? 17 : 12.5) * Math.min(1, spec.waves.turn)) : rank < 0.35 ? 24 : 15)))
    // The upper layer goes down the back; before the shoulder comes what grows in front, and under it what grows at the side.
    const over = full ? 55 * smoothstep(0.35, 0.8, rank) : 0
    const points = hang(g, root, length, height, segments, 0.12 * drift(noise + 3, q, 30) + 0.06 * random.normal(), q[2] + 22 * drift(noise + 7, q, 28) + 10 * random.normal() > reach + over)
    // What lies under ends a little before what lies over it, and no two locks at the same height: cut off along one line they would be a row of blocks.
    const left = cutBelow(points, line + (own.tips * (front ? 2 : steady ? 6 : 4.5) * ragged + (front ? 0 : own.layering * ((steady ? 11 + 17 * smoothstep(20, -25, q[2]) : 11) * (1 - rank) + 7 * tuft.short * (steady ? Math.min(1, 1.6 * tuft.near) : 1)))) * mm)
    return { root, q, length: length * left, rank, points, width: 0, column: 0 }
  }
  let locks = spread(g, curly ? (springs ? 1000 : 1300) : spec.cut === 'long' ? 450 : 530, 'hair.locks', (q) => scalp.density(q) * (1 - (spec.way === 'back' ? 1 : 0.92) * whisker(spec, q)) * smoothstep(2, 12, scalp.inside(q))).map((r) => lockOf(r, 0))
  if (spec.bangs !== 'none') for (const r of spread(g, 3400, 'hair.bangs', (q) => (scalp.bangs(q) ? smoothstep(-1, 6, scalp.inside(q)) : 0))) locks.push(lockOf(r, 0))
  // It runs away from the whorl on every side, so more of it starts there.
  if (spec.way !== 'back' && !curly) for (const r of spread(g, 1500, 'hair.whorl', (q) => 0.9 * smoothstep(48, 26, Math.hypot(q[0] - scalp.whorl[0], q[1] - scalp.whorl[1], q[2] - scalp.whorl[2])))) locks.push(lockOf(r, 0))
  locks.forEach((l, i) => (l.id = i))
  const astray = (points: V3[], q: V3) => !scalp.bangs(q) && overFace(g, points)
  // What is combed back past the ear must not lie across it.
  if (spec.way === 'back') locks = locks.filter((l) => !l.points.some((p, k) => { const q = scalp.local(p); return k > 1 && q[1] > -5 && q[2] > -35 && scalp.inside(q) < -2 }))
  // A few large locks, and finer ones inside them; what lies on top stays looser.
  // Beside the ear they stay one mass, or skin and ear would show between ribbons; it opens slowly further down.
  const opened = (_: Lock, p: V3) => { const q = scalp.local(p); return curly || (!owned && q[2] < -45) ? 1 : 1 - smoothstep(45, 60, Math.abs(q[0])) * smoothstep(-110, -45, q[1]) * (owned ? smoothstep(-100, -60, q[2]) : 1) }
  gather(locks, curly ? 40 : 26 + 30 * spec.chop, bound(spec, full ? 0.25 : 0.45), 62, random, opened)
  gather(locks.filter((l) => l.rank < 0.8), 150, bound(spec, (full ? 0.2 : 0.4) + 0.25 * spec.chop), 24, random, opened)
  for (const l of locks) smooth(l.points)
  // On the outline a lock shows half its width above its path, so beside the parting they are narrow.
  const beside = (q: V3) => lerp(0.4, 1, Math.max(smoothstep(5, 55, Math.abs(scalp.parting(q))), smoothstep(-20, -50, q[2])))
  for (const l of locks) {
    random.deal(l.id!)
    uneven.deal(l.id!)
    const roll = random.next()
    const edge = smoothstep(0, 16, scalp.inside(l.q)) * smoothstep(1, 10, Math.abs(scalp.parting(l.q)))
    if (!curly && Math.abs(scalp.parting(l.q)) < LINE * random.next()) continue
    if (springs) {
      // One by itself at the edge would lie on the skin like a string.
      if (edge < 0.7 || (l.q[2] > 10 && l.rank <= 0.3)) continue
      const points = wave(l.points, l.length, (2 + 2 * random.next()) * spec.waves.size, (90 + 60 * random.next()) * spec.waves.turn, 6.28 * random.next(), centre)
      const clear = () => { for (let i = 1; i < points.length; i++) field.clear(points[i], 0.003) }
      clear()
      // Turned aside by neck and shoulder it bends slowly.
      smooth(points), smooth(points)
      clear()
      if (astray(points, l.q)) continue
      const shade = 0.5 + 0.2 * drift(noise + 9, l.q, 16) + 0.3 * (random.next() - 0.5)
      // Its own weight draws it straight over the head; from the eyes down it springs back.
      const level = brow + random.range(-0.03, 0.045), from = Math.max(0, points.findIndex((p) => p[1] < level) - 1)
      if (from > 1) push(round(points.slice(0, from + 4)), 9 * (0.35 + 0.9 * random.next()), random.next() < 0.5 ? Column.full : Column.lock, 0, 0.4, shade, undefined, random.range(25, 45))
      const loose = points.slice(from).filter((_, i, all) => i % 2 === 0 || i === all.length - 1)
      if (loose.length < 3 || (l.rank < 0.3 && overEar(g, loose))) continue
      // What the shoulder turns aside would lie on it like a string.
      const last = loose[loose.length - 1], bend = loose[Math.floor(loose.length * 0.6)]
      if (Math.hypot(last[0] - bend[0], last[2] - bend[2]) > 0.8 * (bend[1] - last[1])) continue
      // Springs keep each other apart.
      loose.forEach((p, i) => {
        const x = p[0] - centre[0], z = p[2] - centre[2], far = Math.hypot(x, z) || 1, by = (0.013 * l.rank * smoothstep(0, 0.7, i / (loose.length - 1))) / far
        p[0] += x * by
        p[2] += z * by
      })
      // With so few points it could cut through the ear.
      if (loose.some((p, i) => i > 1 && [0.25, 0.5, 0.75].some((t) => { const o = loose[i - 1]; return field.distance(lerp(o[0], p[0], t), lerp(o[1], p[1], t), lerp(o[2], p[2], t)) < 0.001 }))) continue
      push(loose, (9 + 8 * random.next()) * wide, drift(noise + 15, l.q, 40) > 0 ? Column.ringlet : Column.mirrored, 0, 0.12, shade)
      // Neighbours wind together, or each would hide the turns of the next and leave only leaves of hair.
      out[out.length - 1].phase = (-1000 * points[points.length - 1][1]) / 70 + 1.2 * drift(noise + 5, l.q, 30) + 0.08 * random.normal()
      continue
    }
    const column = curly && edge > 0.35 ? (roll < 0.82 ? Column.curl : roll < 0.94 ? Column.coil : Column.frizz) : edge < 0.6 ? (roll < 0.4 ? Column.thin : Column.wisp) : l.rank < 0.45 ? Column.full : roll < 0.45 ? Column.full : roll < 0.8 ? Column.lock : Column.thin
    // Two wide locks that pass through each other meet along a square line.
    const width = wide * Math.min(curly ? 13 : 9.5, (curly ? 9 : l.rank < 0.45 ? 12 : 9) * (0.35 + 1.1 * random.next())) * (spec.way === 'back' ? 0.12 + 0.88 * edge : 0.25 + 0.75 * edge) * (curly ? 1 : beside(l.q))
    // On back and chest the locks lie in layers, clear of the folds of a shirt.
    // The field has cells of 8 mm and sees the narrow rim of the ear nearly 2 mm too low.
    const byEar = (p: V3) => { const q = scalp.local(p); return smoothstep(56, 64, Math.abs(q[0])) * smoothstep(-50, -30, q[1]) * smoothstep(50, 34, q[1]) * smoothstep(-50, -35, q[2]) * smoothstep(30, 15, q[2]) }
    const clear = () => {
      for (let i = 1; i < points.length; i++) {
        const p = points[i], ear = curly && !owned ? 0 : byEar(p), want = above(spec, 0.0008) + 0.006 * ear + (full ? (0.0015 + 0.004 * l.rank) * smoothstep(chin, chin - 0.06, p[1]) : 0)
        // Over the ear it is lifted straight out: the slope of the rim would send one lock before it and the next behind it, and the ear would look out between them.
        if (ear > 0) for (let k = 0; k < 4; k++) p[0] += Math.sign(p[0]) * ear * Math.max(0, want - field.distance(...p))
        field.clear(p, want)
      }
    }
    const points = wave(l.points, l.length, radius * (0.4 + 0.5 * drift(noise + 11, l.q, 33) + 1.0 * random.next()), pitch * (1 + 0.18 * drift(noise + 13, l.q, 45) + 0.06 * random.normal()), 2.4 * drift(noise + 5, l.q, 55) + 0.35 * random.normal(), centre)
    clear()
    if (!curly) {
      smooth(points)
      clear()
      relax(points, field, 0.0008)
      // Hair that hangs is drawn straight by its weight: turned aside by neck and shoulder it would lie across the rest.
      for (let i = 2; i < points.length; i++) {
        const p = points[i], o = points[i - 1], down = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]), aside = Math.hypot(p[0] - o[0], p[2] - o[2]), most = down * lerp(1, 0.45, smoothstep(at.ear.top, at.ear.bottom, p[1]))
        if (aside > most && !rests(p)) for (let k = points.length - 1; k >= i; k--) (points[k][0] -= (p[0] - o[0]) * (1 - most / aside)), (points[k][2] -= (p[2] - o[2]) * (1 - most / aside))
      }
      smooth(points)
      clear()
    }
    // Turned aside by shoulder or collar a cut lock would stand out there as a ribbon, so it ends above it. Behind, what is long enough comes to rest on the collar.
    if (owned && !curly && !full && spec.level !== null) {
      const long = smoothstep(-15, -30, spec.level)
      const turned = points.findIndex((p, i) => i > 3 && p[1] < chin + 0.01 && Math.hypot(p[0] - points[i - 1][0], p[2] - points[i - 1][2]) > lerp(0.75, 2.5, long * smoothstep(-25, -60, scalp.local(p)[2])) * (points[i - 1][1] - p[1]))
      if (turned > 0) {
        points.length = turned
        // A step of a lock is long: cut off a whole one, some would end a finger's breadth above those beside them. It hangs on down to where it would touch.
        const from = points[turned - 1], way = scale(normalize(sub(from, points[turned - 2])), 2 * mm), down: V3 = [0.5 * way[0], Math.min(way[1], -1.6 * mm), 0.5 * way[2]]
        let end = from, left = steady ? Math.min(Math.round(l.length / 15), 14) : 0
        while (left-- > 0 && end[1] > chin + spec.level * mm) { const next = add(end, down); if (field.distance(...next) < above(spec, 0.0008)) break; end = next }
        if (from[1] - end[1] > 3 * mm) points.push(end)
      }
    }
    if (full) {
      // On the back the outermost locks lie against the next ones, ever closer to the middle on the way down.
      if (scalp.local(points[points.length - 1])[2] < -30) for (const p of points) {
        const [x, y, z] = scalp.local(p), half = lerp(104, 46, smoothstep(-90, -300, y)), free = 0.65 * half, out = Math.abs(x) - free
        if (z < 0 && out > 0) p[0] -= Math.sign(x) * (out - (half - free) * (1 - Math.exp(-out / (half - free)))) * 0.001 * smoothstep(-60, -120, y)
      }
      clear()
      // What the shoulder turns aside would lie on it, and seen along its length look sawn off.
      const turned = points.findIndex((p, i) => i > 2 && !rests(p) && p[1] < chin && Math.hypot(p[0] - points[i - 1][0], p[2] - points[i - 1][2]) > 0.8 * (points[i - 1][1] - p[1]))
      // Before the shoulder the cut end itself would be seen.
      if (turned > 0 && points[turned][2] > at.origin[2]) continue
      if (turned > 0) points.length = turned
      if (kinks(points, chin)) continue
    }
    if (full) {
      const end = points[points.length - 1], [x, y, z] = scalp.local(end), up = field.distance(...end) < 0.024 ? field.normal(end, [0, 0, 1])[1] : 0
      // An end on top of the shoulder stands up from it, and one beside the neck lies there by itself like a cut ribbon.
      if (end[1] < chin && (up > 0.78 || (Math.abs(x) > 40 && (z < -50 ? z > -195 && y > -180 : up > 0.35 && y > -215 && z < 25)))) continue
    }
    // Fallen in between neck and collar it would look cut off along the edge of the shirt.
    if (full && points.slice(-3).some(([x, y, z]) => y < chin - 0.05 && z > at.origin[2] && Array.from({ length: 18 }, (_, i) => field.distance(x, y, z + 0.004 * (i + 1))).some((d) => d < -0.001))) continue
    if (astray(points, l.q) || ((column === Column.thin || column === Column.wisp) && overEar(g, points))) continue
    // A thin lock that runs along the hairline is a straw across the forehead: its points are too far apart for the bend.
    if (steady && curly && column >= Column.thin && !scalp.bangs(l.q) && points.filter((p) => { const q = scalp.local(p); return q[2] > 45 && q[1] > 0 && scalp.inside(q) < 3 }).length > 3) continue
    // What does not reach the line where the hair is cut runs out thin, or its end would show as a square.
    const cut = spec.level !== null && points[points.length - 1][1] < chin + (spec.level + 7) / 1000
    const shade = (width > 6 ? 0.3 : 0.55) * (random.next() - 0.5), ends = scalp.bangs(l.q) ? random.range(6, 16) : cut ? random.range(10, 32) : Math.min(0.4 * l.length, random.range(45, 90))
    // The few that start at the low corner of the hairline stand off by themselves and leave a step at the temple.
    if (full && whisker(spec, l.q) > 0.3) continue
    push(column >= Column.coil ? points : round(points), width, column, column === Column.curl ? 1 - l.length / (width * 5 * spec.waves.turn) : curly ? Math.max(0, 1 - l.length / (width * 6.6)) : 0, curly ? 0.8 : tipOf(spec, full ? 0.25 : cut || scalp.bangs(l.q) ? 0.5 : 0.3), 0.5 + 0.2 * drift(noise + 9, l.q, 16) + shade, undefined, endsOf(spec, ends) * (1 + 0.6 * own.tips * smoothstep(-1, 1, uneven.normal())))
    // Bends show on the outside and beside the face; what lies under at the back needs fewer points.
    if (!curly) out[out.length - 1].slack = l.rank > 0.55 || l.q[2] > 10 ? 0.45 : l.rank < 0.35 ? 2 : 1
    if (own.tips && cut && !curly) halved(out, own.tips, uneven, centre)
  }
  if (full) evenEnds(g, out, random, uneven)
  random.deal(-1)
  if (spec.cut !== 'long') for (const r of spread(g, 90, 'hair.stray', (q) => (scalp.inside(q) > 25 && scalp.inside(q) < 70 ? scalp.density(q) : 0))) {
    const l = lockOf(r, 1 + 2 * random.next())
    if (astray(l.points, r.q)) continue
    push(round(wave(l.points, l.length, radius * 1.3, pitch, 6.28 * random.next(), centre)), 0.11, Column.hair, 0, 0.3)
    // By itself before the face, every bend of it is seen.
    out[out.length - 1].slack = 0.2
  }
  /** Does it end on the skin before the ear? There it would lie across the cheek by itself. */
  const strays = (points: V3[], room: number) => { const e = scalp.local(points[points.length - 1]); return e[1] < 48 && e[2] > 3 && Math.abs(e[0]) > 45 && scalp.inside(e) < room }
  /** Does it cross the bare skin of the temple, or end on the fine hair before the ear? By itself it would be a scratch there. */
  const crosses = (points: V3[]) => points.some((p, i) => { const q = scalp.local(p); return i > 0 && q[1] < 85 && q[2] > 0 && Math.abs(q[0]) > 40 && (scalp.inside(q) < -0.5 || (i === points.length - 1 && q[1] < 60 && before(scalp, q) < 24)) })
  // The first centimetres of single hairs open the hairline and the parting.
  const single = (count: number, stream: string, share: (q: V3) => number, patch?: Patch) => {
    for (const { root, q } of spread(g, count, stream, share, patch)) {
      const length = 25 + 75 * random.next() ** 2
      const points = hang(g, root, length, 1.5 + mass * 0.5 * random.next(), 4, 0.35 * random.normal(), q[2] > reach)
      cutBelow(points, cutLine(q))
      if (astray(points, q) || overEar(g, points) || strays(points, 6)) continue
      const shade = random.next()
      if (!crosses(points)) push(round(points), 0.1, Column.hair, 0, 0.25, shade)
    }
  }
  // Towards the forehead the parting opens a little, or it would end there in two square corners.
  const aside = (q: V3) => Math.max(0, Math.abs(scalp.parting(q)) - FLARE * smoothstep(16, 1, scalp.inside(q)))
  // Beside it every patch starts where its picture starts, with the roots scattered: cut off inside the picture each began as a straight edge, and together they were steps.
  // The hair runs apart from the parting, so more of it starts there.
  for (const { root, q } of spread(g, curly ? 5200 : 8000, 'hair.parted', (q) => (scalp.inside(q) < 8 ? 0 : 0.8 * scalp.density(q) * Math.max(smoothstep(16, 5, Math.abs(scalp.parting(q))) * (curly ? 1 : smoothstep(0.8, LINE, Math.abs(scalp.parting(q)))), spec.bangs !== 'none' && q[2] > 20 ? smoothstep(20, 34, scalp.inside(q)) * smoothstep(60, 45, scalp.inside(q)) : 0)))) {
    const length = 45 + 40 * random.next(), width = (curly ? 7 : 3) * (0.6 + 0.8 * random.next())
    const points = hang(g, root, length, mass * 0.3 * random.next(), 4, 0.3 * random.normal(), false)
    cutBelow(points, cutLine(q))
    if (astray(points, q)) continue
    const fine = !curly && random.next() < smoothstep(12, 6, Math.abs(scalp.parting(q)))
    push(springs ? wave(points, length, 5, 38, 6.28 * random.next(), centre) : points, fine ? width * 1.3 : width, curly && !springs ? Column.coil : fine ? Column.fringe : random.next() < 0.5 ? Column.full : Column.lock, fine ? random.range(0.15, 0.45) * smoothstep(4, 10, aside(q)) : 0, 0.4, 0.5 + 0.2 * drift(noise + 9, q, 16) + 0.4 * (random.next() - 0.5), undefined, curly ? undefined : 24)
    if (fine) out[out.length - 1].narrow = aside(q) < 5
  }
  // Whole locks would begin as thick teeth there, so the line itself is made of fine hairs whose roots lie scattered, 2 to 4 mm apart across it, and towards its end they close over it.
  if (!curly) {
    const fine = createRng(g.seed, 'hair.line.fine')
    for (const { root, q } of spread(g, 34000, 'hair.line', (q) => { const d = aside(q); return smoothstep(8, 4, d) * Math.max(smoothstep(0.2, 0.8, d), smoothstep(-5, -30, q[2])) * smoothstep(1, 9, scalp.inside(q)) })) {
      const points = hang(g, root, 16 + 10 * fine.next(), 1, 2, 0.35 * fine.normal(), false)
      if (points.every((p) => scalp.inside(scalp.local(p)) > 0.5)) push(points, 4.4 + 1.8 * fine.next(), Column.clipped, 0.35 * fine.next() * smoothstep(5, 8, aside(q)), 0.8, 0.5 + 0.2 * drift(noise + 9, q, 16) + 0.4 * (fine.next() - 0.5)), (out[out.length - 1].narrow = aside(q) < 5)
    }
    // A few begin on the other side and cross it.
    for (const { root, q } of spread(g, 30000, 'hair.line.across', (q) => { const d = Math.abs(scalp.parting(q)); return d < 3 ? 0.12 * smoothstep(12, 20, scalp.inside(q)) : 0 })) {
      const points = hang(g, root, 20 + 15 * fine.next(), 1, 3, 0.8 * fine.normal(), false), from = scalp.world([q[0] - 2 * scalp.parting(q) - Math.sign(scalp.parting(q)) * 1.5 * fine.next(), q[1], q[2] + 3 * fine.normal()])
      field.clear(from, 0.0003)
      push([from, ...points], 0.1, Column.hair, 0, 0.4)
    }
  }
  // The first of them rise off the head and part in places; one looks in between them from the side.
  for (const { root, q } of spread(g, curly ? 2200 : 6600, 'hair.lining', (q) => { const d = Math.abs(scalp.parting(q)); return d < 95 ? (curly ? smoothstep(8, 14, d) : lerp(1, 0.6, smoothstep(40, 60, d)) * smoothstep(6, 12, d)) * smoothstep(95, 75, d) * smoothstep(6, 16, scalp.inside(q)) * smoothstep(30, 45, q[1]) : 0 })) {
    const points = hang(g, root, 34, 0.8, 2, 0.1 * random.normal(), false)
    // As under short hair: at the edge its end is seen.
    const seen = q[2] > 0 && scalp.inside(scalp.local(points[points.length - 1])) < 12
    // Narrow up there, where it would stand on the outline by half its width.
    push(points, seen ? 4 : curly ? 13 : lerp(4.5, 8, smoothstep(40, 60, Math.abs(scalp.parting(q)))) * (0.7 + 0.6 * random.next()), seen ? Column.wisp : curly || random.next() < 0.6 ? Column.full : Column.lock, 0, 0.8, curly ? 0.4 + 0.2 * drift(noise + 9, q, 16) + 0.2 * (random.next() - 0.5) : 0.55 + 0.2 * drift(noise + 9, q, 16) + 0.5 * (random.next() - 0.5), undefined, curly ? undefined : 16)
    if (!curly) out[out.length - 1].lining = true
  }
  // Combed away from the edge it would leave a strip of skin between the first hairs and the locks.
  const ends = createRng(g.seed, 'hair.edge.ends')
  if (!curly) for (const { root, q } of spread(g, 9000, 'hair.edge', (q) => { const d = scalp.inside(q); return q[2] > 5 && !scalp.bangs(q) ? smoothstep(3, 7, d) * smoothstep(26, 16, d) * (1 - whisker(spec, q)) * smoothstep(0.8, LINE, Math.abs(scalp.parting(q))) : 0 }, g.edge)) {
    const points = hang(g, root, (45 + 40 * random.next()) * (owned ? 1.45 : 1), 0.6 + 1.6 * random.next(), owned ? 7 : 5, 0.15 * random.normal(), q[2] > reach)
    cutBelow(points, cutLine(q))
    // The first of them start fine, or each would stand on the line as a tooth.
    const width = (2 + 2 * random.next()) * lerp(0.4, 1, smoothstep(3, 13, scalp.inside(q))), column = random.next() < 0.5 ? Column.lock : Column.thin, shade = 0.5 + 0.2 * drift(noise + 9, q, 16) + 0.25 * (random.next() - 0.5)
    // Along the hairline and out over the temple it would lie by itself on bare skin.
    const alone = points.some((p, i) => { const b = scalp.local(p); return i > 1 && b[1] > 40 && b[2] > 15 && scalp.inside(b) < 2 })
    if (alone || astray(points, q) || overEar(g, points) || strays(points, 4)) continue
    // A lock starts with all its hairs side by side, which next to the bare line is the end of a cut ribbon.
    if (aside(q) < 5 + 4 * ends.next()) push(round(points), 1.6 * width, Column.fringe, 0, 0.4, shade), (out[out.length - 1].narrow = true)
    // Ending all at once they would leave steps down the side of the face.
    else push(round(points), width, column, 0, owned ? 0.12 : 0.3, shade, undefined, owned ? 75 : 34)
    out[out.length - 1].lines = true
  }
  // Combed off the face the hairline is all one sees of the front, so it is made of hairs, not of locks.
  const bared = spec.way === 'back' ? 1 : 0.8
  single(10100 + 7000 * bared, 'hair.front', (q) => { const d = scalp.inside(q); return d > -1 && d < 14 ? bared * smoothstep(-1, 7, d) * (1 - whisker(spec, q)) : 0 }, g.edge)
  if (spec.way === 'back') sideburns(g, push, random)
  fineHairs(g, push, random)
  return [...(curly ? (owned && !springs ? mended(g, out) : out) : tucked(g, mended(g, spec.bangs !== 'none' ? out : closed(g, out)))), ...shutting(g, mass, reach)]
}

/** The hair that closes the parting towards the forehead or the bangs: ever more of it where the others leave the line open. It has a draw of its own, or every lock at the side of the face would hang another way. */
function shutting(g: Growth, mass: number, reach: number, most = Infinity): Strand[] {
  const { spec, scalp } = g, { random, out, push } = collector(g, 'hair.shut'), noise = g.seed % 97, curly = spec.curl === 'curly'
  // Into the bangs as well: their hair runs forwards and that beside the line to the sides, and a hole stays between them.
  const aside = (q: V3) => (q[1] < 60 || q[2] > scalp.runs[0] + 9 ? Infinity : Math.abs(scalp.across(q))), into = (q: V3) => (spec.bangs === 'full' ? smoothstep(8, 0, q[2] - scalp.runs[0]) * smoothstep(-9, -3, q[2] - scalp.runs[0]) : 0)
  const shut = (q: V3, from: number, to: number) => smoothstep(from, to, aside(q) + 5 * scalp.shut(q)) * (1 - (1 - into(q)) * smoothstep(from, to, aside(q)))
  const tone = (q: V3) => 0.5 + 0.2 * drift(noise + 9, q, 16) + 0.4 * (random.next() - 0.5)
  // Between curls the skin of the line shows from lock to lock, and fine hair beside them would be a patch of another kind.
  if (!curly) for (const { root, q } of spread(g, 34000, 'hair.shut.line', (q) => (scalp.shut(q) > 0 && aside(q) < 5 ? shut(q, 0.2, 2.2) * smoothstep(1, 9, scalp.inside(q)) : 0))) {
    const points = hang(g, root, 16 + 10 * random.next(), 1, 2, 0.35 * random.normal(), false)
    if (points.every((p) => scalp.inside(scalp.local(p)) > 0.5)) push(points, 4 + 1.8 * random.next(), Column.clipped, 0.35 * random.next() * scalp.shut(q), 0.8, tone(q)), Object.assign(out[out.length - 1], { narrow: scalp.shut(q) < 0.6, lining: true })
  }
  for (const { root, q } of spread(g, 8000, 'hair.shut.locks', (q) => (scalp.shut(q) > 0 && aside(q) < 6 + 6 * into(q) ? 0.8 * scalp.density(q) * shut(q, 0.8, LINE) * smoothstep(3, 9, scalp.inside(q)) : 0))) {
    const points = hang(g, root, Math.min(most, 45 + 40 * random.next()), mass * 0.3 * random.next(), 4, 0.3 * random.normal(), q[2] > reach && scalp.inside(q) < 26)
    if (overFace(g, points)) continue
    // Some begin on the other side: all would run away from the end of the line and leave it bare.
    if (random.next() < 0.6 * smoothstep(0.6, 1, scalp.shut(q))) {
      const from = scalp.world([q[0] - Math.sign(scalp.across(q)) * (aside(q) + 1 + 4 * random.next()), q[1], q[2] + 2 * random.normal()])
      g.field.clear(from, 0.0004)
      points.unshift(from)
    }
    if (curly) push(points, 7 * (0.6 + 0.8 * random.next()), random.next() < 0.5 ? Column.full : Column.lock, 0, 0.4, tone(q))
    else push(points, 3 + 2.4 * random.next(), Column.fringe, random.range(0.1, 0.4) * scalp.shut(q), 0.4, tone(q), undefined, 24)
    Object.assign(out[out.length - 1], { narrow: !curly, lining: true })
  }
  return out
}

/** With hair of its own down to the ear on a side where all that hangs has gone behind it, and the skin over it would look shaved. */
function tucked(g: Growth, strands: Strand[]): Strand[] {
  const { at, scalp, field } = g, { random, out, push } = collector(g, 'hair.tucked'), noise = g.seed % 97
  const high = scalp.local([at.origin[0], at.ear.top, at.ear.front]), low = scalp.local([at.origin[0], at.ear.bottom, at.ear.back])
  const middle = (high[2] + low[2]) / 2, half = (high[2] - low[2]) / 2, level = high[1] - 12
  /** Which of a few places across the ear a lock passes over */
  const hidden = [-1, 1].map((side) => {
    const met = new Set<number>()
    for (const { points: P, width, column } of strands) if (column < Column.hair) for (let i = 3; i < P.length; i += 3) {
      const a = scalp.local([P[i - 3], P[i - 2], P[i - 1]]), b = scalp.local([P[i], P[i + 1], P[i + 2]])
      if (b[0] * side < 45 || a[1] < level || b[1] >= level) continue
      const z = lerp(a[2], b[2], (a[1] - level) / (a[1] - b[1]))
      for (let k = 0; k < 9; k++) if (Math.abs(z - middle - ((k - 4) / 5) * half) < width * 1000 + 0.5) met.add(k)
    }
    return met.size / 9
  })
  /** mm from the ear, 0 where its root meets the head */
  const gap = (q: V3) => (Math.hypot((q[2] - middle) / half, (q[1] - high[1] + 28) / 28) - 1) * half
  /** mm inside the line of this side: down to the ear over it, and as before in front of it */
  const inside = (q: V3) => Math.min(Math.max(scalp.inside(q), Math.min(gap(q) - 1, 0.8 * (middle + half + 14 - q[2]))), 1.2 * (q[1] - high[1] - 0.15 * Math.max(0, q[2] - middle - 4)))
  const share = (q: V3) => (hidden[q[0] < 0 ? 0 : 1] > 0.8 ? 0 : smoothstep(24, 14, scalp.inside(q)) * smoothstep(66, 56, q[2] - middle) * smoothstep(high[1] - 6, high[1] + 1, q[1]))
  /** Back and down as the hair above it is combed, over the ear and on until what hangs behind it takes it in. */
  const over = (root: Root, length: number, height: number, steps: number, lean: number) => {
    const points: V3[] = [add(root.p, scale(root.n, -0.0003))]
    const start = scalp.local(root.p)[1], crest = high[1] + 2.5 + 0.3 * Math.max(0, start - high[1] - 3)
    let p = root.p
    for (let i = 1; i <= steps; i++) {
      const q = scalp.local(p), n = field.normal(p, root.n), away = normalize([0, (q[1] - high[1] + 28) / 28 ** 2, (q[2] - middle) / half ** 2])
      // From the temple each heads for its own height over the ear, and falls only behind that.
      const ahead = q[2] - middle, down = lerp(-1, clamp((crest - q[1]) / Math.max(6, ahead), -1.3, 0), smoothstep(-6, 8, ahead))
      let d: V3 = normalize([0, down + lean, -1])
      const into = dot(d, away) * smoothstep(9, 3, gap(q))
      if (into < 0) d = normalize(sub(d, scale(away, into)))
      p = add(p, scale(normalize(sub(d, scale(n, dot(d, n)))), (length / steps) * mm))
      field.clear(p, (height * Math.min(1, i / 2)) * mm)
      points.push(p)
    }
    return points
  }
  /** mm to where the hair that hangs begins, behind the ear */
  const behind = (q: V3) => Math.max(0, q[2] - middle + half) * 1.15
  // The nearer to the line a lock starts the finer it is, or its end would stand there as a tooth.
  for (const { root, q } of spread(g, 9500, 'hair.tucked.locks', (q) => share(q) * smoothstep(1.5, 6, inside(q)), g.ear)) {
    const deep = smoothstep(3, 14, inside(q)), roll = random.next()
    push(over(root, behind(q) + 8 + 10 * random.next(), 0.6 + (0.6 + random.next()) * deep, 5, 0.15 * drift(noise, q, 14) + 0.1 * random.normal()), 0.9 + (1.6 + 2.4 * random.next()) * deep, roll < 0.7 * deep ? Column.full : roll < 0.85 ? Column.lock : Column.thin, 0, 0.4, 0.3 + 0.2 * drift(noise + 9, q, 16) + 0.4 * (random.next() - 0.5), undefined, 14)
  }
  // The line itself is fine hairs of unequal length.
  for (const { root, q } of spread(g, 9000, 'hair.tucked.line', (q) => share(q) * smoothstep(0, 5, inside(q)) * smoothstep(20, 13, inside(q)), g.ear))
    push(over(root, 14 + 12 * random.next(), 0.5 + 0.5 * random.next(), 2, 0.15 * drift(noise, q, 14) + 0.12 * random.normal()), 4 + 3 * random.next(), Column.fringe, 0, 0.8, 0.3 + 0.2 * drift(noise + 9, q, 16) + 0.4 * (random.next() - 0.5))
  for (const { root, q } of spread(g, 30000, 'hair.tucked.first', (q) => share(q) * smoothstep(-2, 3, inside(q)) * smoothstep(16, 9, inside(q)), g.ear))
    push(over(root, 12 + 16 * random.next(), 0.3 + 0.5 * random.next(), 2, 0.15 * drift(noise, q, 14) + 0.2 * random.normal()), 0.09, Column.hair, 0, 0.3)
  return [...strands, ...out]
}

/** Long hair before the shoulders, cut to one length: every lock ends where most of them do, and stays full nearly to its end. */
function evenEnds(g: Growth, strands: Strand[], random: Deals, uneven: Deals) {
  const { own } = g.spec
  const chest = g.at.chin[1] - 0.09
  const before = [-1, 1].map((side) => strands.filter((s) => { const [x, y, z] = s.points.slice(-3); return s.column < Column.hair && x * side > 0 && y < chest && z > g.at.origin[2] }))
  const lines = before.filter((l) => l.length > 3).map((l) => l.map((s) => s.points[s.points.length - 2]).sort((a, b) => b - a)[Math.floor(l.length * 0.55)])
  if (!lines.length) return
  // The same on both sides, so the side where it is shorter says how long.
  const line = Math.max(...lines)
  for (const s of before.flat()) {
    random.deal(s.random * 1e6)
    uneven.deal(s.random * 1e6)
    const y = s.points[s.points.length - 2], points: V3[] = Array.from({ length: s.points.length / 3 }, (_, i) => [s.points[i * 3], s.points[i * 3 + 1], s.points[i * 3 + 2]])
    cutBelow(points, line + 0.005 * random.normal() + 0.022 * own.layering * g.tufts!(g.scalp.local(points[0])).short + 0.008 * own.tips * uneven.normal())
    s.points = points.flat()
    if (y < line + 0.03) (s.tip = tipOf(g.spec, 0.6)), (s.ends = endsOf(g.spec, random.range(12, 30)) / 1000)
  }
}

/** With a lock laid between any two that part beside the ear, where skin and ear would show in the slit. */
function mended(g: Growth, strands: Strand[]): Strand[] {
  const { scalp, field } = g, random = createRng(g.seed, 'hair.mended'), curly = g.spec.curl === 'curly'
  const whole = ({ column }: Strand) => column < Column.hair || (curly && (column === Column.curl || column === Column.coil))
  const pathOf = (s: Strand) => Array.from({ length: s.points.length / 3 }, (_, i): V3 => [s.points[i * 3], s.points[i * 3 + 1], s.points[i * 3 + 2]])
  // One that folds over the side of the shoulder on its way to the back stands off from all others there, a cut ribbon with a hole beside it.
  if (g.spec.cut === 'long') strands = strands.filter((s) => {
    if (s.column >= Column.hair || scalp.local([s.points[s.points.length - 3], s.points[s.points.length - 2], s.points[s.points.length - 1]])[2] > -100) return true
    return !kinks(pathOf(s), g.at.chin[1], 0.92, (p) => { const q = scalp.local(p); return Math.abs(q[0]) > 60 && q[1] > -150 })
  })
  const hung = (s: Strand, path = pathOf(s)) => ({ s, path, local: path.map((p) => scalp.local(p)) }), all = strands.filter((s) => whole(s) && s.width > 0.001).map((s) => hung(s)), added: Strand[] = []
  type Hung = (typeof all)[number]
  /** where along a lock, 0..1, it passes a level on its way down */
  const passes = ({ local }: Hung, level: number) => { const i = local.findIndex((b, k) => k > 0 && b[1] <= level && local[k - 1][1] > level); return i < 1 ? undefined : { i, f: (local[i - 1][1] - level) / (local[i - 1][1] - local[i][1]) } }
  const along = (path: V3[], t: number) => { const j = Math.min(path.length - 1.001, t * (path.length - 1)), a = Math.floor(j); return lerpTo(path[a], path[a + 1], j - a) }
  for (const side of [-1, 1]) {
    const here = all.filter(({ local }) => local.some((b) => b[0] * side > 40))
    for (const level of [70, 55, 40, 25, 10, -5, -20, -35]) {
      const row = here.flatMap((l) => { const at = passes(l, level); if (!at) return []; const b = lerpTo(l.local[at.i - 1], l.local[at.i], at.f); return b[0] * side > 40 && b[2] > -40 ? [{ l, z: b[2], half: l.s.width * 1000 * (curly ? 0.5 : 0.8) }] : [] }).sort((a, b) => b.z + b.half - a.z - a.half)
      let last = row[0]
      for (const next of row.slice(1)) {
        const gap = last.z - last.half - next.z - next.half
        if (gap > 0.3 && gap < 30) {
          const count = Math.ceil(gap / 9)
          for (let k = 1; k <= count; k++) {
            const points = Array.from({ length: 16 }, (_, i) => lerpTo(along(last.l.path, i / 15), along(next.l.path, i / 15), k / (count + 1)))
            for (const p of points.slice(1)) field.clear(p, 0.002)
            smooth(points)
            const s: Strand = { ...last.l.s, points: points.flat(), width: (gap / count + 5) / 2000, column: curly ? last.l.s.column : Column.full, random: lerp(last.l.s.random, next.l.s.random, k / (count + 1)) + 0.1 * (random.next() - 0.5), slack: 0.45 }
            added.push(s)
            const lock = hung(s, points)
            here.push(lock)
            all.push(lock)
          }
        }
        if (next.z - next.half < last.z - last.half) last = next
      }
    }
  }
  // What slides off the shoulder to the back comes nearly straight at someone who stands behind, turns its edge there and opens a slit onto the dark side of the hair in front.
  if (g.spec.cut === 'long') for (const side of [-1, 1]) {
    const row = all.flatMap((l) => { const at = passes(l, SLIDES); if (!at || l.local[l.local.length - 1][2] > -100) return []; const b = lerpTo(l.local[at.i - 1], l.local[at.i], at.f); return b[0] * side > 38 ? [{ l, x: b[0] * side }] : [] }).sort((a, b) => b.x - a.x)
    for (let k = 0; k + 1 < Math.min(row.length, 9); k++) {
      const [a, b] = [row[k], row[k + 1]], from = Math.max(0, a.l.path.findIndex((p) => scalp.local(p)[1] < SLIDES + 45) - 1) / (a.l.path.length - 1)
      for (const t of [0.35, 0.7]) {
        const points = Array.from({ length: 16 }, (_, i) => lerpTo(along(a.l.path, lerp(from, 1, i / 15)), along(b.l.path, lerp(from, 1, i / 15)), t))
        added.push({ ...b.l.s, points: points.flat(), width: 0.0035, column: Column.full, random: lerp(a.l.s.random, b.l.s.random, t), slack: 0.45 })
      }
    }
  }
  return [...strands, ...added]
}

/** mm below the ears where long hair leaves the shoulder for the back */
const SLIDES = -108

/** Without the few locks that hang by themselves before all others, with a slit of skin behind them wider than `mended` fills. */
function closed(g: Growth, strands: Strand[], room = 25, most = 12, levels = [45, 30, 15, 0], whole = (s: Strand) => s.column < Column.hair): Strand[] {
  const paths = strands.map((s) => (whole(s) ? Array.from({ length: s.points.length / 3 }, (_, i) => g.scalp.local([s.points[i * 3], s.points[i * 3 + 1], s.points[i * 3 + 2]])) : []))
  const alone = new Set<number>()
  for (const side of [-1, 1]) for (const level of levels) {
    const cross: { which: number; z: number; half: number }[] = []
    paths.forEach((path, which) => {
      const i = path.findIndex((b, k) => k > 0 && b[1] <= level && path[k - 1][1] > level && b[0] * side > 40)
      if (i > 0 && !alone.has(which)) cross.push({ which, z: lerp(path[i - 1][2], path[i][2], (path[i - 1][1] - level) / (path[i - 1][1] - path[i][1])), half: strands[which].width * 1000 })
    })
    cross.sort((a, b) => b.z - a.z)
    let ahead = 0
    for (let k = 0; k < Math.min(most, cross.length - 1) && ahead < 30; k++) {
      ahead += 2 * cross[k].half
      if (cross[k].z - cross[k].half - cross[k + 1].z - cross[k + 1].half > room) for (let m = 0; m <= k; m++) alone.add(cross[m].which)
    }
  }
  return strands.filter((_, i) => !alone.has(i))
}

/** Has it strayed over the bare skin of forehead, temple or cheek? */
const overFace = (g: Growth, points: V3[]) => points.some((p, i) => {
  const q = g.scalp.local(p)
  return i > 0 && q[2] > 30 && (q[1] > 0 ? g.scalp.inside(q) < -3 : Math.abs(q[0]) < 56 && q[2] > 55)
})

/** Does it hang across the ear? A few hairs there show as dotted lines on it. */
const overEar = (g: Growth, points: V3[]) => points.some((p, i) => {
  const q = g.scalp.local(p)
  return i > 0 && Math.abs(q[0]) > 58 && q[1] > -45 && q[1] < 32 && g.scalp.inside(q) < -2 && q[2] > -30
})

/** Cuts a path off where it first passes below `line`; gives back how much of it is left. */
function cutBelow(points: V3[], line: number): number {
  const i = points.findIndex((p, k) => k > 1 && p[1] < line)
  if (i < 0) return 1
  const a = points[i - 1], b = points[i], t = Math.min(1, Math.max(0.05, (a[1] - line) / Math.max(1e-6, a[1] - b[1])))
  const whole = points.length - 1
  points.length = i + 1
  points[i] = add(a, scale([b[0] - a[0], b[1] - a[1], b[2] - a[2]], t))
  return (i - 1 + t) / whole
}

/** A few locks that reach far out over the bare temple with no others round them are a tuft that belongs to nothing: they are cut where they leave the hair. */
function trimStrays({ scalp }: Growth, locks: Lock[]) {
  const ways = locks.map((l) => l.points.map(scalp.local)), OUT = -10, LEFT = -5, NEAR = 8
  const strays = ways.flatMap((way, i) => {
    const end = way[way.length - 1]
    if (Math.abs(end[0]) < 35 || end[2] < -10 || scalp.inside(end) > OUT) return []
    return ways.reduce((n, other, k) => n + +(k !== i && other.some((q) => distance(q, end) < NEAR)), 0) < 7 ? [i] : []
  })
  for (const i of strays) {
    const { points } = locks[i], far = ways[i].map(scalp.inside), at = far.findIndex((d, k) => k > 0 && d < LEFT)
    if (at < 1) continue
    points[at] = lerpTo(points[at - 1], points[at], clamp((far[at - 1] - LEFT) / (far[at - 1] - far[at]), 0.2, 1))
    points.length = at + 1
  }
}

/** Cuts the corners off a path where it still turns sharply. */
function round(points: V3[]): V3[] {
  for (let pass = 0; pass < 2; pass++) {
    points = points.flatMap((b, i) => {
      if (i === 0 || i === points.length - 1) return [b]
      const a = points[i - 1], c = points[i + 1]
      const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
      if (dot(u, v) > 0.98 * Math.hypot(...u) * Math.hypot(...v)) return [b]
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

/** metres that the middle of a rope lies over skin and cloth, and from one place to the next where it is laid on them */
const LIES = 0.0025, STEP = 0.005

/** A rope laid on collar and shoulder as they really are. The grid does not know the gap between neck and collar, and from one point to the next a rope runs straight: it went through the edge and came out of the cloth further on. One that has fallen in behind the collar ends there. */
function draped(points: V3[], field: Field, close: Close, below: number): V3[] {
  const out = points.slice(0, 3)
  // What is lifted carries the rest along, so that it slides on over the cloth and does not head into it again.
  let by: V3 = [0, 0, 0], last = out[2], high = 0
  for (let i = 3; i < points.length; i++) {
    const a = points[i - 1], b = points[i], steps = Math.max(1, Math.ceil(distance(a, b) / STEP))
    for (let k = 1; k <= steps; k++) {
      let p = add(lerpTo(a, b, k / steps), by), lies = false
      if (p[1] < below && field.distance(p[0], p[1], p[2]) < 0.012) {
        const met = close.over(p), way = high > 0 && (met?.height ?? STEP) > 0 && high + (met?.height ?? STEP) > distance(last, p) ? 0 : close.through(last, p)
        high = met?.height ?? STEP
        if (way > 0) return out
        // Lifted off what it went into, however deep; beside the skin behind the collar it stays where it is.
        lies = met !== undefined && (way < 0 || met.height >= 0) && met.height < LIES
        if (lies && last !== out[out.length - 1]) out.push(last)
        // Out of the shoulder it may come up into the collar that stands on it, and the other way round.
        for (let more = lies ? met : undefined, tries = 0; more && more.height < LIES - 1e-4; more = close.over(p), tries++) {
          // Wedged between the two it would go through one of them, and ends there.
          if (tries === 6) return out
          const lift = scale(more.out, LIES - more.height)
          p = add(p, lift)
          by = add(by, lift)
          high = LIES
        }
        if (lies && close.through(last, p)) return out
      } else high = 0
      if (lies || k === steps) out.push(p)
      last = p
    }
  }
  return out
}

/** The cosine of the sharpest turn a rope takes on neck and shoulder, from so many metres before a place to as many after it. */
const TURNS = Math.cos((40 * Math.PI) / 180), WITHIN = 0.008

/** A rope that slid sideways over a shoulder lay there like a hook: it ends where it would turn too sharply. */
function unhooked(points: V3[], below: number): V3[] {
  const along = (i: number, step: number): V3 => {
    let left = WITHIN
    for (; points[i + step]; i += step) { const far = distance(points[i], points[i + step]); if (far >= left) return lerpTo(points[i], points[i + step], left / far); left -= far }
    return points[i]
  }
  for (let i = 3; i < points.length - 1; i++) {
    if (points[i][1] > below) continue
    if (dot(normalize(sub(points[i], along(i, -1))), normalize(sub(along(i, 1), points[i]))) < TURNS) return points.slice(0, i + 1)
  }
  return points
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
  const shaved = g.spec.cut === 'shaved'
  stubs(g, push, shaved ? (q) => Math.max(0, g.scalp.density(q) * 2 - 1) ** 2 : () => 1)
  // Where it thins out the patches are small and hold few hairs, fewer and fewer of them, or their outline would show.
  if (shaved) for (const { root, q } of spread(g, 24000, 'hair.dots', (q) => { const v = g.scalp.density(q); return shavedShare(v) * (1 - 0.9 * smoothstep(0.7, 1, v)) })) {
    const u = normalize(cross(root.n, [random.normal(), random.normal(), random.normal()])), comb = g.scalp.comb(q, root.n), size = 6 * (0.8 + 0.4 * random.next())
    const along = normalize(add(comb, scale(u, 0.4))), at = (s: number): V3 => add(root.p, add(scale(along, s * size * mm), scale(root.n, 0.0004)))
    push([at(-0.5), at(0.5)], size, Column.sparse, 0, 1, undefined, root.n)
  }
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

/** Braids, locs and twists: each rope hangs from its own square of skin, with the skin showing between them. */
function growRopes(g: Growth): Strand[] {
  const { spec, scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.ropes')
  const noise = g.seed % 97, locs = spec.cut === 'locs', short = spec.fade > 0, reach = random.range(-25, 35)
  const roots = spread(g, short ? 520 : locs ? 190 : 230, 'hair.locks', (q) => scalp.density(q) * (short ? smoothstep(10, 16, scalp.length(q)) : smoothstep(20, 32, scalp.length(q))) * (short ? 1 : 1 - smoothstep(-4, 6, q[2]) * smoothstep(66, 56, q[1])))
  // Where they run apart, at the whorl and over the temple, more fill the scalp left bare.
  const first = roots.length
  const fromWhorl = (q: V3) => Math.hypot(q[0] - scalp.whorl[0], q[1] - scalp.whorl[1], q[2] - scalp.whorl[2])
  const crown = (q: V3) => Math.max(smoothstep(60, 45, fromWhorl(q)), locs ? 0 : smoothstep(75, 85, q[1]) * smoothstep(5, 8, scalp.inside(q))) * smoothstep(2, 4, Math.abs(scalp.parting(q)))
  const bare = spread(g, 2600, 'hair.bare', (q) => scalp.density(q) * (short ? smoothstep(14, 20, scalp.length(q)) : crown(q)))
  if (short) roots.push(...bare)
  // Each stretch of the ropes so far, in the cells it can cover anything in.
  const laid = new Map<number, V3[][]>(), COVERS = short ? 0.0028 : locs ? 0.0045 : 0.0036, cell = (x: number, k: number) => Math.floor((x - at.origin[k]) / 0.01) + 512
  const lay = (points: V3[]) => {
    for (let i = 1; i < points.length; i++) {
      const line = [points[i - 1], points[i]], [x, y, z] = [0, 1, 2].map((k) => [cell(Math.min(line[0][k], line[1][k]) - COVERS, k), cell(Math.max(line[0][k], line[1][k]) + COVERS, k)])
      for (let a = x[0]; a <= x[1]; a++) for (let b = y[0]; b <= y[1]; b++) for (let c = z[0]; c <= z[1]; c++) {
        const key = (a * 1024 + b) * 1024 + c, held = laid.get(key)
        if (held) held.push(line)
        else laid.set(key, [line])
      }
    }
  }
  const covered = (p: V3, by = COVERS) => laid.get((cell(p[0], 0) * 1024 + cell(p[1], 1)) * 1024 + cell(p[2], 2))?.some((line) => distance(p, nearest(p, line)) < by)
  // One row stands on the hairline itself, or the forehead would run up between the first ones.
  if (!short) roots.push(...spread(g, 1100, 'hair.first', (q) => (q[1] > 60 && q[2] > 10 ? smoothstep(2, 4, scalp.inside(q)) * smoothstep(9, 7, scalp.inside(q)) : 0)))
  // And one on either side of the parting, from where they all run away.
  if (!short) roots.push(...spread(g, 1000, 'hair.parted', (q) => { const d = Math.abs(scalp.parting(q)); return scalp.inside(q) > 9 && scalp.inside(q) < 75 ? smoothstep(2, 4, d) * smoothstep(9, 7, d) : 0 }))
  const rows = roots.length
  if (!short) roots.push(...bare)
  // Last, so that all others hang as they would without them: what fills the gaps beside the parting and closes it towards the forehead.
  const last = roots.length, beside = (q: V3) => Math.abs(scalp.parting(q))
  if (!short) roots.push(...spread(g, 3200, 'hair.shut', (q) => (scalp.inside(q) > 3 && q[2] > -60 ? scalp.density(q) * smoothstep(0, 2, beside(q) + 4 * scalp.shut(q) - (locs ? 1.5 : 2.5)) * smoothstep(13, 8, beside(q)) : 0)))
  /** The first point below the chin from where a rope runs more to the side than down. */
  const lies = (points: V3[]) => {
    const i = points.findIndex(([x, y, z], i) => i > 2 && i < points.length - 1 && scalp.local(points[i])[1] < -60 && !(z < at.origin[2] && field.distance(x, y, z) < 0.012) && Math.hypot(points[i + 1][0] - x, points[i + 1][2] - z) > 0.9 * (y - points[i + 1][1]))
    return i < 0 ? points.length : i
  }
  const front = scalp.local([at.origin[0], at.ear.top, at.ear.front])
  const ahead = (p: V3) => { const q = scalp.local(p); return q[1] < front[1] && q[2] > front[2] - 8 }
  for (const [i, { root, q }] of roots.entries()) {
    if (i >= (short ? first : rows) && covered(root.p, i < last ? COVERS : lerp(COVERS, 0.0024, scalp.shut(q) * smoothstep(5, 2, beside(q))))) continue
    const rank = Math.min(1, Math.max(0, scalp.inside(q) / 105)), length = scalp.length(q) * (0.85 + 0.2 * random.next()) * (locs && !short ? 1 + 0.3 * rank : 1)
    const turn = 0.12 * drift(noise + 3, q, 30) + 0.1 * random.normal(), forward = q[2] + 14 * random.normal() > reach
    const fall = (forward: boolean) => {
      const points = hang(g, root, length, 3 + (locs ? 6 : 11) * rank, Math.max(4, Math.round(length / 15)), turn, forward)
      smooth(points)
      for (let i = 1; i < points.length; i++) field.clear(points[i], LIES)
      return points
    }
    let points = fall(forward)
    if (!short && forward && overFace(g, points)) points = fall(false)
    // One that was only laid to fill the parting goes behind the ear with the others: before it, it would hang there by itself.
    if (i >= last && points.some(ahead)) {
      points = fall(false)
      if (points.some(ahead)) continue
    }
    // On the shoulder a rope slides off to the front or the back; what still lies across the others ends there.
    if (!short && lies(points) < points.length) {
      const other = fall(!forward)
      if (lies(other) > lies(points) && !overFace(g, other)) points = other
      points.length = Math.max(3, lies(points))
    }
    // One alone on the temple belongs to nothing.
    if (short && q[1] < 82 && q[2] > 15 && overFace(g, points)) continue
    if (!short && (overFace(g, points) || (locs && q[1] < 75 && overEar(g, points)))) continue
    if (!short) points = unhooked(draped(points, field, g.close(), at.ear.bottom), at.ear.bottom)
    const width = (short ? 7.5 : locs ? 9 : 7) * (locs && !short ? 0.7 + 0.6 * random.next() : 0.85 + 0.3 * random.next())
    if (locs) {
      // Close points at the tip, to round it, and at the root of a long one.
      const b = points.pop()!, a = points[points.length - 1], long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      for (const left of [0.5, 0.25, 0.08, 0]) points.push(add(b, scale([a[0] - b[0], a[1] - b[1], a[2] - b[2]], Math.min(0.9, (left * width) / 1000 / long))))
      if (!short) {
        // Half sunk into the skin, its round start would show as a spike.
        for (const p of points.slice(0, 4)) field.clear(p, width / 2200)
        const [c, d] = points, far = Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2])
        points.splice(1, 0, ...[0.08, 0.25, 0.5].map((left) => add(c, scale([d[0] - c[0], d[1] - c[1], d[2] - c[2]], Math.min(0.9, (left * width) / 1000 / far)))))
      }
    }
    // A braid starts thin and hides little there.
    lay(locs ? points : [scale(add(points[0], points[1]), 0.5), ...points.slice(1)])
    push(points, width, short ? Column.twist : locs ? Column.loc : Column.braid, 1 - length / (80 * (width / 7)), locs ? 0.85 : 0.45, locs && !short && scalp.inside(q) < 14 ? 0.4 + 0.3 * random.next() : undefined)
  }
  if (short) {
    // Short ones from just before the whorl lie back over its middle, from which all others run away.
    for (const { root } of spread(g, 3600, 'hair.over', (q) => smoothstep(26, 20, fromWhorl(q)) * smoothstep(-6, 0, q[2] - scalp.whorl[2]))) {
      const n = root.n, back = normalize(add([0.25 * random.normal(), 0, -1], scale(n, n[2]))), swirl = normalize(add(back, scale(cross(n, back), 0.3)))
      const length = 20 + 7 * random.next(), height = 3 + 2.5 * random.next()
      const points = [root.p, ...[0.2, 0.4, 0.6, 0.8, 0.92, 1].map((t) => {
        const p = add(root.p, scale(swirl, (length * t) / 1000)), off = field.distance(...p)
        return add(p, scale(field.normal(p, n), (height * Math.sin(Math.PI * Math.min(0.72, t))) / 1000 - off))
      })]
      push(points, 6.5 + 1.5 * random.next(), Column.twist, 1 - length / 85, 0.85, 0.5 + 0.5 * random.next())
    }
    // One whose end lies over the face with no others beside it belongs to nothing.
    const ends = out.map((s) => s.points.slice(-3) as V3)
    const near = (a: V3, s: Strand) => { for (let i = 0; i < s.points.length; i += 3) if (Math.hypot(a[0] - s.points[i], a[1] - s.points[i + 1], a[2] - s.points[i + 2]) < 0.011) return true }
    const alone = out.map((_, i) => { let others = 0; return scalp.local(ends[i])[2] > 35 && !out.some((s, k) => k !== i && near(ends[i], s) && ++others === 5) })
    out.splice(0, out.length, ...out.filter((_, i) => !alone[i]))
  }
  // Few hairs before the first twists would lie on the temple like crumbs.
  if (short) clipped(g, push, random, (q) => smoothstep(28, 20, scalp.length(q)) * (q[2] > 5 && q[1] > 30 ? smoothstep(8, 14, scalp.inside(q)) : 1))
  // Between long ones, stubble would be a grain on dark skin.
  stubs(g, push, (q) => (short ? 0.6 * smoothstep(0, 8, scalp.inside(q)) : 0.3 * smoothstep(5, 13, scalp.inside(q)) * smoothstep(5, 11, Math.abs(scalp.parting(q)))) * (short ? smoothstep(20, 14, scalp.length(q)) : planted(spec, q) * smoothstep(24, 12, scalp.inside(q))))
  // From a parting far to one side the first braids run down before the temple by themselves, with skin between them and all others.
  return spec.owned && !short && !locs ? closed(g, out, 3, 5, [75, 60, 45, 30, 15, 0], (s) => s.column === Column.braid) : out
}

/** mm from the tie to each point of tied hair: it runs straight at first and bends most over the forehead */
const RINGS = [20, 42, 69, 94, 116, 135, 152, 167, 181, 195, 209, 223, 237, 251]

/** metres from the skin to the middle of a tie */
const TIED = 0.008

/** Hair drawn back over the skull to a tie, and what hangs or stands from it. */
function growTied(g: Growth): Strand[] {
  const { spec, scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.tied')
  const noise = g.seed % 97, coily = spec.curl === 'coily', curly = coily || spec.curl === 'curly'
  const tie = scalp.world(scalp.tie)
  const centre = add(at.origin, [0, 0.03, -0.01])
  // Pulled hair lies on the skull right up to its tie; one further out would draw the head to a point.
  for (let i = 0; i < 4; i++) {
    const off = TIED - field.distance(...tie), n = field.normal(tie, [0, 0, -1])
    for (let k = 0; k < 3; k++) tie[k] += n[k] * off
  }
  const ear = scalp.local([at.origin[0], at.ear.top, (at.ear.front + at.ear.back) / 2])
  const axis = normalize([0, 0.35, -1])
  /** where round the tie a lock comes from, in radians */
  const bearing = (p: V3) => { const from = sub(p, tie); return Math.atan2(dot(from, cross(axis, [1, 0, 0])), from[0]) }
  /** The same way with its points at set distances from the tie: neighbours that bend at different places cut through each other. */
  const ringed = (points: V3[]): V3[] => {
    const out = [points[points.length - 1]]
    let gone = 0, k = 0
    for (let i = points.length - 1; i > 0; i--) {
      const long = distance(points[i], points[i - 1]) * 1000
      for (; RINGS[k] <= gone + long; k++) out.push(lerpTo(points[i], points[i - 1], (RINGS[k] - gone) / long))
      gone += long
    }
    if (k && gone - RINGS[k - 1] < 6) out.pop()
    return [...out, points[0]].reverse()
  }
  /** Combed hair: where a lock meets the tie and how high it passes the ear follow from its root alone, so neighbours stay side by side. */
  const drawn = (root: Root, bends = false): V3[] => {
    const points: V3[] = [add(root.p, scale(root.n, -0.0005))]
    const height = 1.3 + 1.1 * random.next()
    const far = Math.hypot(root.p[0] - tie[0], root.p[1] - tie[1], root.p[2] - tie[2])
    const steps = Math.max(3, Math.round(far / 0.02))
    const from = sub(root.p, tie), around = normalize(sub(from, scale(axis, dot(from, axis))))
    const end = add(tie, scale(normalize(add(around, scale(cross(axis, around), 0.05 * random.normal()))), 0.005))
    const above = ear[1] + 7 + 21 * smoothstep(ear[1] - 15, ear[1] + 45, scalp.local(root.p)[1]), first = scalp.comb(scalp.local(root.p), root.n), near = smoothstep(18, 6, scalp.inside(scalp.local(root.p)))
    for (let i = 1; i <= steps; i++) {
      const p = points[i - 1], left = steps - i + 1
      let next: V3 = [p[0] + (end[0] - p[0]) / left, p[1] + (end[1] - p[1]) / left, p[2] + (end[2] - p[2]) / left]
      // It leaves the skin the way the hair of the border does.
      if (bends && i < 3 && near) next = lerpTo(next, add(p, scale(first, far / steps)), near * (i === 1 ? 0.8 : 0.4))
      // From before the ear the way back leads over it.
      const q = scalp.local(next), low = above - q[1]
      if (low > 0 && scalp.local(root.p)[2] > ear[2]) next = scalp.world([q[0], q[1] + low * smoothstep(ear[2] - 45, ear[2] - 10, q[2]) * smoothstep(ear[2] + 48, ear[2] + 22, q[2]), q[2]])
      if (i < steps) field.clear(next, (height * Math.min(1, i / 2) + 1.5) / 1000)
      points.push(next)
    }
    smooth(points)
    for (let i = 1; i < steps; i++) field.clear(points[i], (height * Math.min(1, i / 2) + 0.8) / 1000)
    // Whole strips of hair swing a little to one side and back, together, or the comb would seem to have had a ruler.
    const swing = 0.005 * drift(noise, scalp.local(root.p), 22)
    for (let i = 1; i < steps; i++) points[i] = add(points[i], scale(normalize(cross(sub(points[i + 1], points[i - 1]), root.n)), swing * Math.sin((Math.PI * i) / steps)))
    relax(points, field, 0.001)
    const even = ringed(points), last = even.length - 1
    // Each keeps its own height until it nears the tie, but for the hollow of the nape, which pulled hair spans. Otherwise neighbours would pass through each other along square cuts.
    for (let i = 1; i < last; i++) {
      const p = even[i], off = field.distance(...p) * 1000
      even[i] = add(p, scale(field.normal(p, root.n), Math.max(-1, (1 + height) * Math.min(1, i / 2) - off) * smoothstep(12, 30, distance(p, tie) * 1000) / 1000))
    }
    return even
  }
  /** 1 in front of the ear and above the sideburn, where few whole locks find a way that is clear of the ear */
  const temple = (q: V3) => smoothstep(-4, 6, q[2]) * smoothstep(48, 36, q[2]) * smoothstep(68, 56, q[1])
  /** by the shortest way hair from the temple would cross the bare skin over the ear */
  const bare = (points: V3[]) => points.some((p, i) => i > 1 && i < points.length - 2 && scalp.inside(scalp.local(p)) < 1)
  const pulled = (q: V3) => 1 - whisker(spec, q)
  /** Where the hair of the sideburn and that over the ear part, one between them would have to turn on the spot. */
  const lay: typeof push = (points, ...rest) => {
    if (points.every((p, i) => i === 0 || i === points.length - 1 || dot(normalize(sub(p, points[i - 1])), normalize(sub(points[i + 1], p))) > 0.8)) push(points, ...rest)
  }
  const combed = (root: Root) => {
    Object.assign(out[out.length - 1], { slack: 0, strip: 34 * bearing(root.p) })
  }
  // First the whole locks, behind the line. Near the tie all others already run together, and one more would lie on them like a chip.
  for (const { root, q } of spread(g, 900, 'hair.locks', (q) => smoothstep(35, 60, distance(q, scalp.tie)) * smoothstep(0.5, 0.9, pulled(q)) * scalp.density(q) * smoothstep(6 + 12 * nape(q), 15 + 22 * nape(q), scalp.inside(q)))) {
    const edge = smoothstep(6 + 4 * nape(q), 24 + 10 * nape(q), scalp.inside(q)), points = drawn(root)
    if (bare(points)) continue
    push(points, (6 + 4 * random.next()) * (0.3 + 0.7 * edge), edge < 0.6 ? Column.thin : random.next() < 0.6 ? Column.full : Column.lock, 0, 0.35, 0.5 + 0.25 * drift(noise, q, 13) + 0.2 * (random.next() - 0.5))
    combed(root)
  }
  // Before them ever finer ones, a few hairs at a time. They too run all the way to the tie: pulled hair has no ends on the head.
  for (const { root, q } of spread(g, 5400, 'hair.front', (q) => { const d = scalp.inside(q), n = nape(q) + 1.6 * temple(q); return lerp(0.5, 1, Math.max(temple(q), scalp.fold(q), nape(q))) * smoothstep(0.5, 0.9, pulled(q)) * smoothstep(2 + 2 * nape(q), 12 + 5 * nape(q), d) * smoothstep(26 + 20 * n, 15 + 20 * n, d) })) {
    const points = drawn(root, true), deep = smoothstep(2, 16, scalp.inside(q))
    if (bare(points)) continue
    const before = out.length
    lay(points, (0.7 + 0.7 * random.next()) * (1 + 2.2 * deep), random.next() < 0.8 * deep ? Column.thin : Column.wisp, 0, 0.3, 0.5 + 0.25 * drift(noise, q, 13) + 0.2 * (random.next() - 0.5))
    if (out.length > before) combed(root)
  }
  // And over the border short hairs whose roots are scattered along the way they are combed, so that nothing begins in a row.
  // On the neck and behind the ear they are seen one by one, so there they are finer and more.
  const low = (q: V3) => Math.max(nape(q), scalp.fold(q))
  for (const { root, q } of spread(g, 10800, 'hair.feather', (q) => { const d = scalp.inside(q); return lerp(0.18, 1, low(q)) * smoothstep(0.5, 0.9, pulled(q)) * smoothstep(-5 + 5 * nape(q), 4 + 17 * nape(q), d) * smoothstep(22 + 12 * nape(q), 12 + 12 * nape(q), d) }, g.edge)) {
    const points = walk(g, root, 18 + 14 * random.next(), 0.3 + 0.5 * random.next() + 0.7 * scalp.fold(q), 2, 0.3, 0.16 * random.normal())
    if (points.some((p) => pulled(scalp.local(p)) <= 0.7)) continue
    // The ends of patches would stand along the nape like the teeth of a comb.
    if (random.next() < low(q)) for (let i = 0; i < 2; i++) {
      const aside: V3 = [1.6 * mm * random.normal(), 1.6 * mm * random.normal(), 0], left = 0.5 + 0.7 * random.next()
      lay(points.map((p) => add(add(points[0], scale(sub(p, points[0]), left)), aside)), 0.065, Column.hair, 0, 0.2)
    }
    else lay(points, (2.4 + 1.4 * random.next()) * (1 - 0.5 * low(q)), Column.fringe, 0, 1, 0.5 + 0.25 * drift(noise, q, 13) + 0.4 * (random.next() - 0.5))
  }
  // Round the ear nothing hangs over the border from further up, so its own hair stands close from the first millimetres.
  for (const { root, q } of spread(g, 125000, 'hair.ear', (q) => scalp.fold(q) * smoothstep(-2, 5, scalp.inside(q)) * smoothstep(48, 32, scalp.inside(q)), g.edge)) {
    if (pulled(q) < 0.7) continue
    const kind = random.next(), deep = smoothstep(2, 20, scalp.inside(q)), light = 0.5 + 0.25 * drift(noise, q, 13) + 0.4 * (random.next() - 0.5)
    if (kind < 0.45) lay(walk(g, root, 10 + 12 * random.next(), 0.4 + 0.8 * random.next(), 3, 0.3, 0.2 * random.normal()), 0.065, Column.hair, 0, 0.2)
    else if (kind < 0.7) lay(walk(g, root, 16 + 14 * random.next(), 0.8 + 0.8 * random.next(), 3, 0.3, 0.16 * random.normal()), 1.2 + 0.8 * random.next(), Column.fringe, 0, 0.6, light)
    else lay(walk(g, root, 26 + 20 * random.next(), 1 + 1.5 * random.next(), 4, 0.3, 0.12 * random.normal()), (0.5 + 0.5 * random.next()) * (1 + 1.4 * deep), random.next() < 0.6 * deep ? Column.thin : Column.wisp, 0, 0.08, light)
  }
  // The locks that run up from the nape leave slits where they start; short ones lie in them. White hair shows them on the forehead too.
  const white = 0.7 * paleness(spec.grey)
  for (const { root, q } of spread(g, 5200, 'hair.nape', (q) => Math.max(Math.max(nape(q), 0.8 * scalp.fold(q)) * smoothstep(-8, -18, q[2]), white * smoothstep(5, 20, q[2]) * smoothstep(52, 66, q[1]) * smoothstep(40, 26, scalp.inside(q))) * smoothstep(6, 16, scalp.inside(q)) * smoothstep(58, 44, scalp.inside(q)))) {
    const deep = smoothstep(8, 26, scalp.inside(q))
    lay(walk(g, root, 28 + 16 * random.next(), 0.5 + 0.6 * random.next(), 3, 0.3, 0.1 * random.normal()), 1.4 + (1.6 + 1.6 * random.next()) * deep, random.next() < deep ? Column.lock : Column.thin, 0, 0.3, 0.5 + 0.25 * drift(noise, q, 13) + 0.3 * (random.next() - 0.5))
  }
  // The very first are single hairs, close together where others follow and gone before one would stand alone.
  for (const { root, q } of spread(g, 20000, 'hair.first', (q) => { const d = scalp.inside(q); return pulled(q) * smoothstep(-3.5 + 3 * nape(q), 3 + 8 * nape(q), d) * smoothstep(11 + 6 * nape(q), 5 + 6 * nape(q), d) }, g.edge)) {
    lay(walk(g, root, (9 + 14 * random.next()) * smoothstep(-9, 3, scalp.inside(q)), 0.4 + 0.6 * random.next(), 2, 0.3, 0.22 * random.normal()), 0.065, Column.hair, 0, 0.2)
  }
  sideburns(g, push, random)
  // Between those and the first locks ever more of them, or the hair would begin a second time as an edge. They have a draw of their own, so every other hair stays where it is.
  const between = collector(g, 'hair.between')
  for (const { root, q } of spread(g, 26000, 'hair.between', (q) => { const d = scalp.inside(q); return (1 - low(q)) * pulled(q) * smoothstep(2, 11, d) * smoothstep(26, 15, d) }, g.edge)) {
    const deep = smoothstep(3, 16, scalp.inside(q))
    between.push(walk(g, root, 16 + 16 * between.random.next(), 0.4 + 0.8 * between.random.next(), 2, 0.3, 0.14 * between.random.normal()), lerp(0.07, 0.13, deep), Column.hair, 0, 0.2)
  }
  out.push(...between.out)
  if (spec.bun) {
    growBun(g, tie, push, random)
    fineHairs(g, push, random)
    return out
  }
  if (coily) {
    // A puff: tufts all round the tie.
    const size = Math.min(58, spec.top * 0.4), middle = add(tie, [0, 0.004, -size * 0.0007])
    for (let i = 0; i < 1500; i++) {
      const a = normalize([random.normal(), random.normal(), random.normal()]), side = normalize(cross(a, [random.normal(), random.normal(), random.normal()]))
      const r = (size * (i % 4 === 0 ? 0.2 + 0.35 * random.next() : 0.58 + 0.25 * random.next())) / 1000
      const points = [add(middle, scale(a, r)), add(middle, add(scale(a, r + 0.007), scale(side, 0.003))), add(middle, add(scale(a, r + 0.011), scale(side, 0.01)))]
      for (const p of points) field.clear(p, 0.001)
      push(points, 7 + 3 * random.next(), random.next() < 0.85 ? Column.coil : Column.frizz, 0.55, 1)
    }
    return out
  }
  const length = spec.top * (curly ? 0.6 : 0.85)
  // From high up it falls down along the back of the head, from low down it stands off the neck.
  const back = lerp(26, 14, smoothstep(50, 80, scalp.tie[1]))
  /** Down along what it lies on. On the edge of a collar, which faces up, that way would lead straight out. */
  const slide = (n: V3) => normalize(add([0, -1, 0], scale(n, Math.min(n[1], 0.7))))
  // Out of the tie, over, and down.
  const middleAt = (s: number): V3 => [0, 12 * smoothstep(0, 26, s) - 7 * Math.log((1 + Math.exp((s - 27) / 7)) / (1 + Math.exp(-27 / 7))), -back * smoothstep(0, 50, s)]
  for (let i = 0; i < (curly ? 130 : 174); i++) {
    const a = 2 * Math.PI * random.next(), r = Math.sqrt(random.next()), long = length * (curly ? 0.5 + 0.5 * random.next() ** 0.7 : 0.65 + 0.38 * random.next())
    // It bends over close to the tie and needs its points there.
    const points: V3[] = [], at = [0, 6, 11, 15, 19, 23, 27, 31, 35, 40, 46, 55]
    while (at[at.length - 1] < long) at.push(at[at.length - 1] + (curly ? 5 : 18))
    const steps = at.length - 1
    for (let k = 0; k <= steps; k++) {
      // The bundle bends as one, so that what leaves the tie on top lies outside on the way down; it is widest a hand below the tie.
      const s = at[k], c = middleAt(s), ahead = middleAt(s + 1), way = normalize([0, ahead[1] - c[1], ahead[2] - c[2] - 0.001])
      const wide = (5 + (curly ? 26 : 15) * smoothstep(0, 90, s) * (1 - (curly ? 0.2 : 0.45) * smoothstep(90, length, s))) * r, high = Math.sin(a) * wide
      const p = add(tie, scale([Math.cos(a) * wide, c[1] - way[2] * high, c[2] + way[1] * high], 0.001))
      points.push(p)
      if (field.distance(p[0], p[1], p[2]) > 0.002) continue
      // On the back it goes on from where it came down, as far as it is long.
      const from = points[points.length - 2] ?? tie, n = field.normal(p, [0, 0, -1])
      points[points.length - 1] = add(from, scale(slide(n), (at[k] - at[k - 1]) / 1000))
      field.clear(points[points.length - 1], 0.002 + 0.006 * r * random.next())
      while (points.length <= steps) {
        const last = points[points.length - 1], m = field.normal(last, n), next = add(last, scale(slide(m), (at[points.length] - at[points.length - 1]) / 1000))
        field.clear(next, 0.002 + 0.006 * r * random.next())
        points.push(next)
      }
      break
    }
    smooth(points)
    // The ends of curls are thin and wind most.
    const width = (curly ? 11 : 5.5) * (0.6 + 0.8 * random.next()), path = wave(points, long, curly ? 6.5 * spec.waves.size : spec.curl === 'wavy' ? spec.radius * 0.8 : 1, curly ? (34 + 8 * random.next()) * spec.waves.turn : 80 * spec.waves.turn, a + random.normal() * (curly ? 0.8 : 0.2), centre)
    for (let k = 1; k < path.length; k++) field.clear(path[k], 0.0012)
    push(path, width, curly ? (coily ? Column.coil : Column.curl) : random.next() < 0.5 ? Column.lock : Column.full, curly ? (coily ? Math.max(0, 1 - long / (width * 6.6)) : 1 - long / (width * 5)) : 0, curly ? 0.05 : 0.3, 0.25 + 0.5 * random.next())
    Object.assign(out[out.length - 1], { hangs: true, slack: 0.12 })
    // Towards their ends curls let go of single hairs, or a few locks would hang from the bundle like claws.
    if (curly && !coily && long > 0.7 * length) for (let n = 0; n < 3; n++) {
      const from = Math.floor(steps * (0.6 + 0.2 * random.next())), last = Math.round(from + (steps - from) * (0.6 + 0.4 * random.next())), loose = path.slice(from, last + 1), away: V3 = [5 * mm * random.normal(), 3 * mm * random.normal(), 5 * mm * random.normal()]
      push(loose.map((p, k) => add(p, scale(away, 0.3 + (0.9 * k) / loose.length))), 0.1, Column.hair, 0, 0.3, random.next())
      Object.assign(out[out.length - 1], { hangs: true, slack: 0.4 })
    }
  }
  // A lock of its own hair is wound round the tie and hides it.
  const side: V3 = [1, 0, 0], up = cross(axis, side), middle = add(tie, scale(axis, 0.007))
  for (let i = 0; i < 44; i++) {
    const start = 2 * Math.PI * random.next(), over = Math.PI * (random.next() - 0.5), points: V3[] = []
    for (let k = 0; k <= 12; k++) {
      const a = start + (5 * k) / 12, r = 8 + 2.6 * Math.cos(over), h = 5.5 * Math.sin(over) + 0.12 * (k - 6)
      const p = add(middle, add(scale(axis, h / 1000), add(scale(side, (r * Math.cos(a)) / 1000), scale(up, (r * Math.sin(a)) / 1000))))
      field.clear(p, 0.001)
      points.push(p)
    }
    push(points, 1.2 + 0.8 * random.next(), random.next() < 0.6 ? Column.full : Column.lock, 0, 0.05)
  }
  fineHairs(g, push, random)
  return out
}

/** Hair wound round its own tie: strands run along the ring and slowly round its body. */
function growBun(g: Growth, tie: V3, push: ReturnType<typeof collector>['push'], random: Rng) {
  const out = normalize(add(g.field.normal(tie, [0, 0, -1]), [0, 0.25, 0])), side: V3 = normalize(cross(out, [0, 1, 0])), up = cross(side, out)
  const ring = random.range(17, 22), body = random.range(14, 18), middle = add(tie, scale(out, (body * 0.75) / 1000))
  // A lining of wide locks, the locks one sees, and single hairs that stand off them.
  const inner = 40, locks = inner + 200
  for (let i = 0; i < locks + 60; i++) {
    const lining = i < inner, hair = i >= locks, layer = lining ? 0.8 : hair ? 1.04 + 0.12 * random.next() : 0.9 + 0.1 * random.next()
    // Spread evenly over the ring, or a chance gap would show what is behind it.
    let around = 2 * Math.PI * ((i + random.next()) / (lining ? inner : 200))
    const start = 2 * Math.PI * (i * 0.6180339887 + 0.1 * random.next()), sweep = 1.3 + 1.2 * random.next(), twist = 0.5 + (lining ? 0 : 0.25 * random.normal()), points: V3[] = []
    // What passes round the outside draws the silhouette and needs its bends closer together.
    const steps = Math.cos(around + (twist * sweep) / 2) > 0.2 && !lining ? 10 : 6
    for (let k = 0; k <= steps; k++) {
      const a = start + (sweep * k) / steps
      around += (twist * sweep) / steps
      // Both ends are tucked in under the others.
      const deep = body * layer * (1 - (hair ? 0 : 0.14) * ((2 * k) / steps - 1) ** 4)
      const r = ring + deep * Math.cos(around), h = deep * 0.9 * Math.sin(around)
      const p = add(middle, add(scale(out, h / 1000), add(scale(side, (r * Math.cos(a)) / 1000), scale(up, (r * Math.sin(a)) / 1000))))
      g.field.clear(p, 0.001)
      points.push(p)
    }
    push(points, hair ? 0.12 : lining ? 11 : 3.5 + 3 * random.next(), hair ? Column.hair : lining || random.next() < 0.6 ? Column.full : Column.lock, 0, 0.7, 0.5 + 0.35 * Math.sin(around * 3) + 0.3 * (random.next() - 0.5))
  }
}

/** Braids that lie on the head in rows from the hairline to the nape, and hang free from there. */
function growRows(g: Growth): Strand[] {
  const { spec, scalp, field } = g
  const { random, out, push } = collector(g, 'hair.rows')
  const rows = 14
  for (let i = 0; i < rows; i++) {
    const roll = ((i + 0.5) / rows - 0.5) * 2 * 1.6
    // Over the skull like the meridians of a globe that lies on its side, one pole in the brow and one in the nape.
    const at = (turn: number): V3 => {
      const d: V3 = [Math.sin(roll) * Math.sin(turn), Math.cos(roll) * Math.sin(turn), Math.cos(turn)]
      let r = 0.17
      while (r > 0.04) {
        const p = add(scalp.world([0, 18, -4]), scale(d, r)), off = field.distance(p[0], p[1], p[2])
        if (off < 0.0022) return p
        r -= Math.max(0.0008, (off - 0.0022) * 0.7)
      }
      return scalp.world([0, 18, -4])
    }
    const points: V3[] = []
    for (let turn = 0.5; turn < 2.55; turn += 0.13) {
      const p = at(turn)
      if (scalp.inside(scalp.local(p)) > 3) points.push(p)
      else if (points.length > 3) break
      else points.length = 0
    }
    if (points.length < 4) continue
    // From the pole on it runs down the back of the head to the nape.
    for (let k = 0; k < 14; k++) {
      const from = points[points.length - 1], n = field.normal(from, [0, 0, -1]), p = add(from, scale(scalp.comb(scalp.local(from), n), 0.009))
      field.clear(p, 0.002)
      if (scalp.inside(scalp.local(p)) < 5) break
      points.push(p)
    }
    const lying = points.length
    const tail = spec.top * (0.85 + 0.3 * random.next())
    let p = points[lying - 1], d = normalize([p[0] - points[lying - 2][0], p[1] - points[lying - 2][1], p[2] - points[lying - 2][2]])
    for (let s = 0; s < tail; s += 14) {
      d = normalize(add(scale(d, 0.55), [0, -0.45, 0]))
      p = add(p, scale(d, 0.014))
      field.clear(p, 0.004)
      points.push(p)
    }
    smooth(points)
    for (let k = 1; k < points.length; k++) field.clear(points[k], k < lying ? 0.0018 : 0.0035)
    let long = 0
    for (let k = 1; k < points.length; k++) long += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1], points[k][2] - points[k - 1][2]) * 1000
    const width = 12
    push(points, width, Column.braid, 1 - long / (80 * (width / 7)), 0.6)
  }
  stubs(g, push, (q) => 0.4 * smoothstep(0, 8 + 12 * smoothstep(0, 15, q[2]), scalp.inside(q)))
  fineHairs(g, push, random)
  return out
}

/** Tight coils stand away from the head and hold each other up: tufts of coils on a rounded form. */
function growCoils(g: Growth): Strand[] {
  const { scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.coils'), { own, waves } = g.spec, uneven = createRng(g.seed, 'traits.ends'), wide = waves.size ** 0.5
  const noise = g.seed % 97
  const middle = add(at.origin, [0, 0.03, -0.01])
  // A coil keeps under half of its hair's length, and the outside is an even surface with small lumps.
  const formAt = (q: V3) => scalp.length(q) * 0.42 * (0.12 + 0.88 * smoothstep(0, (18 + scalp.length(q) * 0.25) * (1 + 1.1 * smoothstep(0, 60, q[2])) * (1 - 0.6 * smoothstep(50, 62, Math.abs(q[0])) * smoothstep(12, -4, q[2])), scalp.inside(q)) ** 0.8) * (0.55 + 0.45 * smoothstep(-45, 35, q[1])) * (1 + 0.2 * drift(noise, q, 6) + 0.08 * drift(noise + 2, q, 22))
  const tall = scalp.length([0, 130, 0]) * 0.42
  const count = tall > 26 ? 4500 : 3900
  for (const { root, q } of spread(g, count, 'hair.locks', (q) => scalp.density(q) * smoothstep(3, 9, scalp.inside(q)))) {
    const tuft = g.tufts!(q), whole = formAt(q) * scalp.volume(q), form = whole * (1 - 0.28 * own.layering * tuft.short) * (1 + 0.3 * own.clumps * (tuft.near - 0.35)) * (1 + 0.1 * own.tips * clamp(uneven.normal(), -2, 2))
    const rank = random.next()
    // Where it lies lower than its cut has it the coils are pressed down and not cut off, so they cover as much skin.
    const pressed = Math.min(1, form / formAt(q)), low = 1 / Math.max(0.4, pressed)
    const top = Math.max(1.2, form * low * (rank < 0.35 ? 0.72 : 0.86 + 0.2 * random.next()))
    // Only the outer part of tall hair is seen.
    const start = Math.max(0, top - 26) * smoothstep(12, 40, scalp.inside(q))
    const out3 = normalize(add(root.n, scale(normalize([root.p[0] - middle[0], root.p[1] - middle[1], root.p[2] - middle[2]]), form > 20 ? 1.5 : 0.3)))
    // Hair over the forehead stands up and leans back, so the outline rounds off above it.
    const front = smoothstep(20, 80, q[2]) * smoothstep(0, 40, form)
    out3[1] += 0.35 * front
    out3[2] -= 0.35 * front
    const side = normalize(cross(out3, [random.normal(), random.normal(), random.normal()]))
    // The end of each tuft winds back on itself, so the outside is made of curls and not of points.
    const long = top - start, wind = Math.min(long, (9 + 5 * random.next()) * wide), turn = 1.4 + 1.6 * random.next(), lean = 0.3 * random.normal()
    const steps = rank < 0.35 ? 2 : 3
    const points: V3[] = [add(root.p, scale(out3, start / low / 1000))]
    let up = start, over = 0
    for (let i = 1; i <= steps; i++) {
      const straight = Math.max(0, long - wind)
      if (i === 1 && straight > 0) (up += straight), (over += straight * lean)
      else {
        const a = lean + turn * ((i - 0.5) / steps), ds = (wind * 1.25) / (straight > 0 ? steps - 1 : steps)
        up += ds * Math.cos(a)
        over += ds * Math.sin(a)
      }
      const p = add(root.p, add(scale(out3, up / low / 1000), scale(side, over * (2 - 1 / low) / 1000)))
      field.clear(p, 0.0007)
      points.push(p)
    }
    // As wide where it is wound tighter, or the skin would show there.
    const width = Math.max(1, wide) * (rank < 0.35 ? 10 : 6.6) * (1 + 0.45 * smoothstep(20, 50, form)) * (0.75 + 0.5 * random.next()) * Math.min(1, 0.3 + Math.max(whole, formAt(q)) / 11) * (0.35 + 0.65 * smoothstep(1, 12, scalp.inside(q)))
    const real = long * 1.15
    push(points, width, rank > 0.88 ? Column.frizz : Column.coil, Math.max(0, 1 - (real / 40) * (6 / width) * 1.4), 1, 0.5 + 0.3 * drift(noise + 9, q, 11) + 0.4 * (random.next() - 0.5))
  }
  if (tall < 20) stubs(g, push, (q) => 0.7 * smoothstep(1, 9, scalp.inside(q)))
  for (const { root, q } of spread(g, 26000, 'hair.edge', (q) => { const d = scalp.inside(q); return d > -2.5 && d < 13 ? 0.2 + 0.8 * smoothstep(-2.5, 3, d) - 0.6 * smoothstep(6, 13, d) : 0 }, g.edge)) {
    const long = 1.5 + 3 * random.next() + 0.25 * Math.max(0, scalp.inside(q))
    // A tuft that stands by itself on the skin is a dot.
    if (random.next() < smoothstep(13, 6, scalp.inside(q))) {
      push(walk(g, root, long * 1.8, 0.6 + random.next() * 1.2, 2, 0.3, 1.8 * random.normal()), 0.09, Column.hair, 0, 0.2)
      continue
    }
    push(walk(g, root, long, 0.8 + random.next() + long * 0.2, 1, 0.2, 1.4 * random.normal()), 1.6 + 1.4 * random.next(), Column.frizz, 0.8, 1, 0.5 * random.next() + 0.2 * drift(noise, q, 9))
  }
  return out
}

/** Short fine hairs along the hairline. */
function fineHairs(g: Growth, push: ReturnType<typeof collector>['push'], random: Rng) {
  const { scalp } = g, noise = g.seed % 97, falls = (g.spec.cut === 'long' || g.spec.cut === 'medium') && g.spec.curl !== 'curly' && g.spec.curl !== 'coily'
  for (const { root, q } of spread(g, 20000, 'hair.fine', (q) => { const d = scalp.inside(q) - (g.spec.cut === 'tied' ? 12 * smoothstep(20, -15, q[1]) * smoothstep(-10, -35, q[2]) : 0); const temple = smoothstep(25, 45, Math.abs(q[0])) * smoothstep(5, 25, q[2]); return d > (g.spec.cut === 'tied' ? 3 : falls ? 0 : -2) && d < 7 + 8 * temple && scalp.length(q) > 9 ? (falls ? smoothstep(-1, 6 + 9 * temple, d) : smoothstep(-3, 4, d)) * (0.3 + 0.6 * temple) : 0 }, g.edge)) {
    // Drawn back with the rest, most of them reach the tie.
    const tied = g.spec.cut === 'tied' && random.next() < 0.75 * (1 - whisker(g.spec, q))
    // Before the ear they are down: short, thinner still, and each lies as its neighbours do, or they would be scratches on the cheek.
    const down = g.spec.cut === 'tied' ? 0 : whisker(g.spec, q)
    const length = tied ? 14 + 34 * random.next() : Math.min(scalp.length(q), 8 + 12 * random.next() ** 2) * lerp(1, 0.6, down) * (falls ? 0.5 + 0.5 * smoothstep(0, 12, scalp.inside(q)) : 1)
    // Beside hair that falls those of the temple grow the way of the sideburn, the first of them so fine that they are hardly there.
    const burns = falls && g.spec.way !== 'back' ? smoothstep(32, 46, Math.abs(q[0])) * smoothstep(92, 66, q[1]) * smoothstep(0, 14, q[2]) : 0, faint = falls ? 0.35 + 0.65 * smoothstep(0, 13, scalp.inside(q)) : 1
    // Long hair takes them along: standing up they would be a fringe of bristles on the outline of the forehead.
    const laid = Math.max(down, g.spec.cut === 'long' || g.spec.cut === 'medium' ? (g.spec.curl === 'curly' ? 0 : 1) : 0)
    const points = walk(g, root, length, lerp(1, 0.4, laid) + lerp(2, 0.6, laid) * random.next(), tied ? 3 : 2, 0.4, tied ? 0.12 * random.normal() : lerp(0.4, 0.12, laid) * random.normal() + 0.3 * laid * drift(noise + 17, q, 14), burns)
    // One that ends on bare skin is a dash by itself.
    if ((g.spec.cut !== 'tied' && !falls) || points.every((p, i) => (falls && !i) || scalp.inside(scalp.local(p)) > 0)) push(points, lerp(0.09, 0.055, Math.max(down, burns)) * faint, Column.hair, 0, 0.2)
  }
}

/** How much wider cut hair is drawn where it does not stand as its cut has it. Further off the head the same hair covers less, and pressed down it spreads out. */
const covering = ({ scalp, tufts }: Growth, q: V3) => 1 + 0.6 * Math.abs(scalp.volume(q) * (1 - 0.3 * tufts!(q).fall) - 1)

/** Cut hair: locks that lie over one another where it is long enough, patches of clipped hair where it is not. */
function growShort(g: Growth): Strand[] {
  const { spec, scalp, field, at } = g
  const { random, out, push } = collector(g, 'hair.grow')
  const noise = g.seed % 97
  const CUT = 14 // mm: shorter hair is drawn as clipped patches
  const { own, owned, steady, waves } = spec, uneven = createRng(g.seed, 'traits.ends')
  const LOOSE = 0.97 // rank above which a lock stands out of the others
  const lengthAt = (q: V3) => scalp.length(q)
  /** 0 at the hairline over the forehead, 1 a centimetre and a half behind it */
  const behind = (q: V3) => smoothstep(1, 15, scalp.inside(q))
  /** hair combed forward or stood up is as long and as thick at the front as behind it */
  const full = (q: V3) => ((spec.way === 'forward' || spec.lift > 0.75) && q[2] > 30 && Math.abs(q[0]) < 46 ? smoothstep(-2, 5, scalp.inside(q)) : behind(q))
  const shade = (q: V3) => 0.5 + 0.22 * drift(noise + 9, q, 10)
  // Combed back it is pressed to the head.
  const most = spec.lift < 0.3 && spec.curl !== 'curly' ? 9.5 : Infinity
  const tallAt = (q: V3, length: number) => Math.min(most, thickness(spec, length) * (spec.way === 'back' ? 0.5 : 1) * (1 + spec.lift * smoothstep(spec.way === 'back' ? 0 : 35, spec.way === 'back' ? 60 : 80, q[2]) * smoothstep(40, 70, q[1]) * (spec.way === 'back' ? 3.2 : 1.6)) * (1 + 0.3 * drift(noise, q, 14)))

  const curly = spec.curl === 'curly', centre = add(at.origin, [0, 0.03, -0.01])
  /** The path of a lock: what is long enough falls at the sides and at the back, unless it is combed over the head. */
  const path = (root: Root, length: number, height: number, segments: number, stiff: number, lean: number) =>
    length > 90 && spec.way !== 'back' ? hang(g, root, length, height, segments, lean, false) : walk(g, root, length, height, segments, stiff, lean)

  /** 1 for hair combed across just behind the forehead or beside the parting, which is seen from its ends and edges too */
  const crosses = (q: V3) => (curly || spec.way === 'forward' ? 0 : Math.max(smoothstep(30, 14, scalp.inside(q)) * smoothstep(15, 35, q[2]), smoothstep(14, 6, Math.abs(scalp.parting(q)))))
  /** What stands off the head is drawn against what is behind it, so of its bends nothing is left out. */
  const standing = (points: V3[]) => points.some((p) => field.distance(...p) > 0.0055)
  /** how much closer than usual a single hair of this length follows its bends: a short one has hardly any */
  const fine = (length: number) => lerp(0.4, 0.12, smoothstep(25, 40, length))
  /** How high in the hair a lock lies. Most lie close under the outline, or it would be a veil; a few stand out of it. */
  const layer = (rank: number) => (curly ? 0.15 + 0.95 * rank : rank > LOOSE ? 1 : 0.15 + 0.6 * rank ** 0.45)
  // Curls hide where they start and end, and thinned like this they would stand apart as chips.
  const bald = spec.crown > 0 && !curly
  // White hair shows no lines inside a full lock, and a short one is a flat leaf with a square tip.
  const leaves = bald || (spec.top < (curly ? 25 : 45) && paleness(spec.grey) > 0.5)
  // Long locks have more bends to draw, but also cover more.
  const locks: Lock[] = spread(g, (curly ? 1190 : 2250) * Math.min(1, 45 / spec.top) ** 0.5, 'hair.locks', (q) => scalp.density(q) * smoothstep(CUT * (curly ? 0.7 : 0.55), CUT * (curly ? 1.8 : 2.3), lengthAt(q)) * (0.15 + 0.85 * full(q)) * smoothstep(1, 6, scalp.inside(q)) * (1 - Math.max(whisker(spec, q), burn(g, q))) * (spec.crown > 0 ? smoothstep(0.86, 0.98, scalp.density(q)) : 1)).map(({ root, q }) => {
    const ragged = (1 - 0.25 * own.layering * g.tufts!(q).short) * (1 + 0.12 * own.tips * clamp(uneven.normal(), -2, 2))
    const length = ragged * Math.max(CUT * 0.7, lengthAt(q) * (0.78 - 0.2 * spec.chop + (0.34 + 0.2 * spec.chop) * random.next()) * (0.6 + 0.4 * full(q))) * (curly ? 0.8 : 1)
    // Where few hairs are left they lie singly, not in tufts.
    const rank = random.next(), edge = full(q) * (spec.crown > 0 ? smoothstep(0.84, 1, scalp.density(q)) : smoothstep(0.15, 0.75, scalp.density(q)))
    const lean = (0.35 + 0.35 * spec.chop) * drift(noise + 3, q, 17) + (curly ? 0.7 : 0.2) * random.normal()
    // What the outline shows needs its bends drawn round.
    const seen = !curly && length > 24 && (rank > 0.6 || crosses(q) > 0.3)
    const segments = curly ? 3 : seen ? Math.round(length / 6) : length < 16 ? 2 : length < 32 ? 3 : length < 60 ? 4 : Math.round(length / 14)
    const roll = random.next()
    const column = curly ? (rank < 0.45 && edge > 0.75 && !leaves ? Column.coil : roll < 0.45 ? Column.lock : roll < 0.8 ? Column.thin : Column.wisp) : edge < 0.5 ? (roll < 0.35 ? Column.thin : Column.wisp) : rank < 0.5 && !leaves ? (roll < 0.8 ? Column.full : Column.lock) : roll < 0.4 ? Column.lock : roll < 0.8 ? Column.thin : Column.wisp
    // What is cut shorter in places, runs to a point or stands further off covers less, and gets that back in width.
    const covers = covering(g, q) * lerp(1, 1 / Math.min(1, ragged), 0.8) + 0.15 * Math.max(0, own.taper)
    const width = covers * (curly ? (column === Column.coil ? 10 * Math.max(1, waves.size) ** 0.4 : steady ? 5 * Math.max(1, waves.turn) : 5) : rank < 0.5 && (bald || !leaves) ? 6.5 : 4.2) * Math.min(1, 0.35 + length / Math.min(1, ragged) / 45) * (0.55 + 0.9 * random.next()) * (0.45 + 0.55 * edge)
    const points = path(root, length, tallAt(q, length) * (curly ? 1.7 : 1) * layer(rank) * (0.45 + 0.55 * edge), segments, 0.45, lean)
    return { root, q, length, rank, points, width, column }
  })
  // On a crown that has thinned a lock left by itself is a chip of white on the skin.
  if (spec.crown > 0) for (const l of locks.filter((l) => (bald || scalp.density(l.q) < 0.97) && locks.filter((o) => distance(o.q, l.q) < 9).length < 6)) locks.splice(locks.indexOf(l), 1)
  /** how much hair there is along it: what starts on a bare crown, or is combed out over one, is seen by itself there */
  const joined = (points: V3[]) => (spec.crown > 0 ? smoothstep(0.7, 1, Math.min(...[0, points.length >> 1, points.length - 1].map((i) => scalp.density(scalp.local(points[i]))))) : 1)
  /** How close to the line of the temple below a bare crown, 1 at the line to 0 five centimetres behind it, further here and less there: hair passes there from single hairs to slim locks and to full ones, or all would begin along a line. */
  const early = (q: V3) => (spec.crown > 0 && q[2] > -15 ? smoothstep(0, 0.12, spec.crown) * smoothstep(lerp(34, 52, smoothstep(60, 85, q[1])), 4, before(scalp, q) + 8 * drift(noise + 6, q, 8)) : 0)
  /** A single curl is a bow of its own size: few and short in the middle of a bare crown, more and longer towards the others. */
  const bow = (root: Root, q: V3, near: number) => {
    const length = Math.min(1.6 * lengthAt(q), (13 + 5 * near) * (0.45 + 1.1 * random.next() ** 1.5)), turn = length * (1.3 + 1.2 * random.next())
    push(coiled(walk(g, root, length, 0.8 + 4 * near * random.next(), 2, 0.4, 0.9 * random.normal()), length * (0.3 + 0.35 * random.next()), turn, 6.28 * random.next(), random.next() < 0.5 ? 1 : -1, 11), 0.1 + 0.02 * near, Column.hair, 0, 0.3, shade(q))
    out[out.length - 1].slack = 0.25
  }
  // A fringe ends on the forehead, and needs more hair than starts there.
  const over = at.hairline[1] * 0.45 + at.brow[2][1] * 0.55
  if (spec.way === 'forward' && !curly) for (const { root, q } of spread(g, 9000, 'hair.fringe', (q) => (q[2] > 25 ? smoothstep(-1, 5, scalp.inside(q)) * smoothstep(42, 26, scalp.inside(q)) * smoothstep(48, 36, Math.abs(q[0])) * 0.6 * scalp.density(q) ** 2 : 0))) {
    const length = 34 + 22 * random.next(), rank = random.next(), roll = random.next()
    const points = walk(g, root, length, 3 + 7 * rank, 5, 0.45, 0.45 * drift(noise + 3, q, 15) + 0.15 * random.normal())
    const left = cutBelow(points, over + 0.0035 * random.normal() + 0.004 * drift(noise + 6, q, 7))
    locks.push({ root, q, length: length * left, rank, points, width: 2.2 + 3.4 * random.next(), column: roll < 0.4 ? Column.lock : roll < 0.75 ? Column.thin : Column.wisp })
  }
  // Long hair runs away from the whorl on every side, so more of it starts there.
  if (spec.nape > HANGS) for (const { root, q } of spread(g, 6500, 'hair.whorl', (q) => 0.9 * smoothstep(38, 18, Math.hypot(q[0] - scalp.whorl[0], q[1] - scalp.whorl[1], q[2] - scalp.whorl[2])))) {
    const length = 30 + 25 * random.next(), rank = random.next()
    locks.push({ root, q, length, rank, points: walk(g, root, length, 2 + 5 * rank, 3, 0.4, 0.3 * random.normal()), width: 5 * (0.6 + 0.8 * random.next()), column: random.next() < 0.6 ? Column.full : Column.lock })
  }
  // Tufts of unequal size, large ones first.
  // Not along the hairline, where they would stand as a row of teeth.
  const hold = (l: Lock) => smoothstep(3, spec.way === 'forward' ? 14 : 32, scalp.inside(l.q)) * smoothstep(0.2, 0.8, scalp.density(l.q))
  gather(locks, 70, bound(spec, 0.35), 38, random, hold)
  gather(locks, 260, bound(spec, 0.4 + 0.3 * spec.chop), 15, random, hold)
  if (steady && !curly && spec.way !== 'forward') trimStrays(g, locks)
  for (const [i, l] of locks.entries()) {
    random.deal(i)
    let points = l.points
    if (spec.way !== 'forward' && l.column <= Column.coil && overFace(g, points)) continue
    if (curly && spec.crown > 0 && (joined(points) < 0.97 || Math.max(island(spec, l.q), early(l.q)) > random.next())) {
      for (let k = 0; k < 4; k++) bow(beside(l.root, 2.5, random), l.q, 1)
      continue
    }
    // Curls that lie on the forehead are seen one by one: they are round, and none hangs alone on the bare skin.
    const seen = curly && l.column < Column.coil && l.q[2] > 10 && l.q[1] > 20 && points.some((p) => scalp.inside(scalp.local(p)) < 9)
    if (curly) points = l.column >= Column.coil ? points : coiled(points, spec.radius * (0.5 + 0.35 * random.next()), (15 + 8 * random.next()) * waves.turn, 2.4 * drift(noise + 5, l.q, 25) + 0.8 * random.normal(), drift(noise + 15, l.q, 30) > 0 ? 1 : -1, seen ? 11 : l.rank > 0.6 ? 9 : 5)
    else if (spec.curl === 'wavy' && l.length > 26) points = wave(points, l.length * 1.6, spec.radius * 0.7, spec.pitch * 1.3, 2.4 * drift(noise + 5, l.q, 40) + 0.4 * random.normal(), centre)
    if (l.length > HANGS) relax(points, field, 0.0006)
    for (let i = 1; i < points.length; i++) field.clear(points[i], above(spec, 0.0006))
    if (seen && points.some((p) => scalp.inside(scalp.local(p)) < 1)) continue
    // One that stands off the bare forehead throws a shadow there which seems to belong to nothing.
    if (curly && points.some((p) => { const q = scalp.local(p); return q[2] > 10 && q[1] > 20 && scalp.inside(q) < 4 && field.distance(...p) > 0.005 })) continue
    // Seen from its end a wide lock on the bare forehead is a leaf.
    const bare = spec.way !== 'forward' && !curly && l.q[2] > 0 && scalp.inside(scalp.local(points[points.length - 1])) < 5
    if (bare && l.column < Column.wisp) (l.column = random.next() < 0.4 ? Column.thin : Column.wisp), (l.width *= 0.6)
    if (!curly && spec.way !== 'forward' && l.length < 30 && crossesLine(g, points)) {
      singly(points, random, push)
      continue
    }
    const thick = joined(points)
    // Near a bare crown even a slim lock is a chip, so its hairs lie apart.
    const near = early(l.q)
    if (bald && (thick < 0.97 || Math.max(1.5 * near, 1.35 * island(spec, l.q)) > random.next() + 0.35) && l.column < Column.coil) {
      singly(points, random, push, island(spec, l.q) > 0.4 ? 1 : near > 0.02 ? 9 : 5)
      continue
    }
    if (near > 0.02 && l.column < Column.coil) (l.column = random.next() < 0.5 ? Column.thin : Column.wisp), (l.width *= 1 - 0.6 * near)
    const front = crosses(l.q)
    if (front > 0.3 && l.column <= Column.lock) {
      const by = scale(cross(l.root.n, normalize(sub(points[points.length - 1], points[0]))), (0.3 * l.width) / 1000)
      push(round(points.map((p) => sub(p, by))), 0.6 * l.width, Column.lock, 0, 0.6, shade(l.q) + 0.5 * (random.next() - 0.5), undefined, 0.4 * l.length)
      points = points.map((p) => add(p, by))
      l.width *= 0.6
      l.column = Column.lock
    }
    const stands = !curly && standing(points)
    push(!curly && (l.rank > 0.5 || front > 0.3 || stands) ? round(points) : points, l.width, l.column, l.column >= Column.coil ? Math.max(0, 1 - l.length / (l.width * 6.6)) : 0, tipOf(spec, 0.6), shade(l.q) + 0.5 * (random.next() - 0.5), undefined, Math.min(0.4 * l.length, endsOf(spec, random.range(6, 18))))
    // Fewer points than these would make the outline a row of polygons.
    if (!curly) out[out.length - 1].slack = stands ? 0.4 + fine(l.length) : l.rank < 0.5 && front < 0.1 && scalp.inside(l.q) > 25 ? 4 : 1.7
    if (curly && l.column < Column.coil && (seen || l.rank > 0.6)) out[out.length - 1].slack = seen ? 0.25 : 0.4
  }

  random.deal(-1)
  clipped(g, push, random, (q) => Math.max(whisker(spec, q), smoothstep(CUT * 2, CUT * (curly ? 1 : 1.2), lengthAt(q))) * (curly ? 1 - island(spec, q) : 1))
  sideburns(g, push, random)
  // Combed back every lock runs away from the temple, and what lies under the first of them is hair too, laid flat and thinning out towards the skin.
  const laid = createRng(g.seed, 'hair.temple.laid')
  const under = (q: V3) => {
    // Tens of thousands of places ask, and the way to the line in front is long to walk.
    const high = smoothstep(38, 46, q[1]), much = high && temple(spec, scalp, q)
    return much && much * (0.12 + 0.88 * smoothstep(3, 14, before(scalp, q, 14))) * smoothstep(0, 5, scalp.inside(q)) * high
  }
  for (const { root } of spread(g, 9500, 'hair.temple', under)) {
    push(walk(g, root, 13 + 7 * laid.next(), 0.5 + 0.8 * laid.next(), 2, 0.3, 0.25 * laid.normal()), 4 + 2 * laid.next(), Column.clipped, 0, 0.9, 0.5 + 0.3 * (laid.next() - 0.5), root.n)
  }
  // On the forehead each stub would be a dark dot; single fine hairs make the edge there.
  stubs(g, push, (q) => smoothstep(9, 4, lengthAt(q)) * (q[2] > 5 && q[1] > 30 ? smoothstep(8, 16, scalp.inside(q)) * smoothstep(0.4, 0.9, scalp.density(q)) : 1))

  // Where hair was lost it does not end at a line: single hairs stand on until none are left. Dark ones close up over two or three centimetres, for the skin between them darkens with them.
  const white = paleness(spec.grey) > 0.5
  if (spec.crown > 0) for (const { root, q } of spread(g, curly ? 700 : 44000, 'hair.last', (q) => { const v = scalp.density(q); return curly ? smoothstep(0, 0.75, v) ** 1.3 * smoothstep(1, 0.8, v) : (white ? 0.18 * smoothstep(0, 0.75, v) + 0.27 * smoothstep(0.6, 0.94, v) + 0.55 * scalp.rim(q) : 0.16 * smoothstep(0, 0.75, v) + 0.84 * smoothstep(1 - 0.96 * spec.crown, 0.97, v) ** 1.6) * Math.max(smoothstep(1, 0.97, v), 0.6 * island(spec, q)) }, g.skin)) {
    push(walk(g, root, Math.min(lengthAt(q), curly ? 5 : 16) * (0.4 + 0.9 * random.next()), 0.6 + 1.4 * random.next(), 1, 0.4, 0.4 * random.normal()), 0.05 + 0.04 * scalp.density(q), Column.hair, 0, 0.25)
  }

  // Between that and the full curls stand single ones.
  if (spec.crown > 0 && curly) {
    const barest = 1 - 0.96 * spec.crown, near = (q: V3) => smoothstep(barest, 0.96, scalp.density(q))
    for (const { root, q } of spread(g, 10000, 'hair.sparse', (q) => (white ? 0.13 + 0.2 * near(q) ** 1.6 + 0.67 * scalp.rim(q) : 0.1 + 0.6 * near(q) ** 1.6 + 0.3 * scalp.rim(q)) * Math.max(smoothstep(1, 0.97, scalp.density(q)), island(spec, q), early(q)) * smoothstep(5, 14, scalp.inside(q)), g.skin)) bow(root, q, near(q))
    if (!white) for (const { root, q } of spread(g, 12000, 'hair.sparse.edge', (q) => smoothstep(0.5, 0.97, scalp.rim(q)) * smoothstep(1, 0.985, scalp.density(q)) * (1 - island(spec, q)) * smoothstep(40, 65, q[1]), g.skin)) bow(root, q, 1)
  }

  // What lies under the locks keeps the skin from showing where two tufts part.
  const fromWhorl = (q: V3) => Math.hypot(q[0] - scalp.whorl[0], q[1] - scalp.whorl[1], q[2] - scalp.whorl[2])
  for (const { root, q } of spread(g, 3000, 'hair.under', (q) => (curly ? 1 : 0.35 + 0.65 * smoothstep(48, 32, fromWhorl(q))) * smoothstep(spec.crown > 0 ? 0.88 : 0.7, spec.crown > 0 ? 0.99 : 0.95, scalp.density(q)) * smoothstep(CUT * 0.9, CUT * 1.4, lengthAt(q)) * smoothstep(10, 22, scalp.inside(q)))) {
    const points = walk(g, root, Math.min(24, lengthAt(q) * 1.1), 1.4 + 1.2 * random.next(), fromWhorl(q) < 45 ? 2 : 1, 0.3, 0.3 * random.normal())
    // Beside a bare crown nothing lies over them, and they would show as chips.
    if (spec.crown > 0 && (early(q) > 0.05 || island(spec, q) > 0.3 || points.some((p) => scalp.density(scalp.local(p)) < 0.985))) continue
    // Where it comes out from under the others at the edge its end is seen.
    const out = scalp.inside(scalp.local(points[points.length - 1])) < 14 || joined(points) < 0.6
    // Under white curls a smooth lock is a blade.
    if (curly && !leaves && !out && paleness(spec.grey) > 0.5) push(points, 9, Column.coil, Math.max(0, 1 - Math.min(24, lengthAt(q) * 1.1) / 59), 0.7, shade(q) + 0.3 * (random.next() - 0.5))
    else push(points, out ? 3 : leaves ? 5 : 7, out ? Column.wisp : leaves ? Column.lock : Column.full, 0, out ? 0.3 : 0.7, shade(q) + 0.3 * (random.next() - 0.5))
  }

  // Every lock runs away from the whorl, so the hair just above it lies down over the middle.
  if (scalp.density(scalp.whorl) > 0.6 && spec.way !== 'back') {
    const middle = scalp.world(scalp.whorl), most = lengthAt(scalp.whorl)
    // Where the crown has begun to thin, hair lying over it would be a tuft by itself.
    const lies = Number(spec.crown < (curly ? 1e-6 : 0.02))
    if (!curly) for (const { root, q } of spread(g, 9000, 'hair.middle', (q) => (lies ? smoothstep(CUT * 0.8, CUT * 1.3, most) : 0.4 * scalp.density(q) ** 2) * smoothstep(24, lies ? 18 : 8, fromWhorl(q)))) {
      if (!lies) push(walk(g, root, 7 + 12 * random.next(), 0.6 + 2 * random.next(), 2, 0.4, 0.6 * random.normal()), 0.08, Column.hair, 0, 0.25)
      else push(walk(g, root, Math.min(20, most), 1 + 1.2 * random.next(), 2, 0.3, 0.9 * random.normal()), leaves ? 3.5 : 6, leaves ? Column.lock : Column.full, 0, 0.7, shade(q) + 0.3 * (random.next() - 0.5))
    }
    for (const { root, q } of spread(g, 16000, 'hair.over', (q) => lies * smoothstep(22, 13, fromWhorl(q)) * smoothstep(3, 7, fromWhorl(q)))) {
      const n = root.n, past = add(middle, [0.004 * random.normal(), 0.004 * random.normal(), 0.004 * random.normal()])
      // Half a turn of the spiral: past the middle, not through it.
      const aim: V3 = [past[0] - root.p[0], past[1] - root.p[1], past[2] - root.p[2]], to = normalize(add(aim, scale(n, -dot(aim, n)))), swirl = normalize(add(to, scale(cross(n, to), 0.35)))
      const length = Math.min(30, Math.max(12, most * (0.6 + 0.3 * random.next()))), height = Math.min(4.5, 0.12 * length + 2 * random.next())
      const points: V3[] = [add(root.p, scale(n, -0.0005))]
      for (let i = 1; i <= 4; i++) {
        const t = i / 4, p = add(root.p, scale(swirl, (length * t) / 1000))
        const off = field.distance(...p), m = field.normal(p, n)
        points.push(add(p, scale(m, height * Math.sin(Math.PI * Math.min(0.75, t * 0.9)) / 1000 - off)))
      }
      const over = curly ? coiled(points, spec.radius * 0.6, 14, 6.28 * random.next(), 1) : round(points)
      if (owned) for (const p of over.slice(1)) field.clear(p, 0.0014)
      push(over, curly ? 3 : Math.min(4.5, 1.5 + length * 0.12), length < 16 && !leaves ? Column.clipped : leaves || curly || random.next() < 0.5 ? Column.lock : Column.full, 0, 0.6, shade(q) + 0.4 * (random.next() - 0.5), undefined, 0.4 * length)
    }
  }

  // Single hairs: they cross the locks, stray from the outline and open the hairline.
  if (!curly) for (const { root, q } of spread(g, 600, 'hair.stray', (q) => (lengthAt(q) < CUT ? 0 : scalp.density(q)))) {
    const length = lengthAt(q) * (0.7 + 0.4 * random.next())
    const points = path(root, length, tallAt(q, length) * (curly ? 0.6 + 0.5 * random.next() ** 4 : 0.5 + 0.5 * random.next() ** 8), Math.max(3, Math.round(length / 6)), 0.6, 0.45 * random.normal())
    if (spec.way === 'forward' || !overFace(g, points)) push(round(points), 0.11, Column.hair, 0, 0.3), (out[out.length - 1].slack = standing(points) ? fine(length) : 3)
  }
  for (const { root, q } of spread(g, 10100, 'hair.front', (q) => { const d = scalp.inside(q); return d > -4 && d < 14 && lengthAt(q) > CUT * 0.6 ? 0.7 * smoothstep(-4, 5, d) : 0 }, g.edge)) {
    const length = curly ? 2 + 3.5 * random.next() * smoothstep(-4, 8, scalp.inside(q)) : lengthAt(q) * (0.25 + 0.75 * random.next() * behind(q) + 0.2 * random.next())
    const points = walk(g, root, length, tallAt(q, length) * (0.2 + 0.7 * random.next()), length < 20 ? 2 : Math.round(length / 6), 0.6, 0.3 * drift(noise + 3, q, 17) + 0.35 * random.normal())
    // By itself far down the forehead it would look like a crack in the skin.
    if (scalp.inside(scalp.local(points[points.length - 1])) > (curly ? -5 : -9)) push(curly ? points : round(points), curly ? 0.07 : 0.1, Column.hair, 0, 0.25), (out[out.length - 1].slack = curly ? 1 : standing(points) ? fine(length) : 3)
  }
  return owned && !curly && spec.crown === 0 ? [...out, ...fronted(g, tallAt)] : out
}

/** Short hair that runs aside or back leaves the corner of its parting and the line of the forehead open: fine locks of their own close both, and start as scattered as the hair before them. */
function fronted(g: Growth, tallAt: (q: V3, length: number) => number): Strand[] {
  const { spec, scalp } = g, { random, out, push } = collector(g, 'traits.front'), noise = g.seed % 97
  const tone = (q: V3) => 0.5 + 0.22 * drift(noise + 9, q, 10) + 0.4 * (random.next() - 0.5)
  /** how close to the front end of the parting, where the two sides run apart */
  const fork = (q: V3) => (spec.parting === null ? 0 : smoothstep(24, 6, Math.abs(scalp.across(q))) * smoothstep(58, 24, scalp.inside(q)))
  for (const { root, q } of spread(g, 9900, 'traits.front.locks', (q) => (q[2] > 15 && q[1] > 45 ? (0.45 + 0.55 * fork(q)) * smoothstep(0, 5, scalp.inside(q)) * Math.max(smoothstep(26, 14, scalp.inside(q)), fork(q)) * Math.min(1, scalp.length(q) / 20) : 0))) {
    const near = fork(q), length = Math.min(scalp.length(q), 20 + 26 * random.next()) * (0.7 + 0.3 * smoothstep(1, 9, scalp.inside(q))), side = Math.sign(scalp.across(q)) || 1
    const points = walk(g, root, length, tallAt(q, length) * (0.15 + 0.45 * random.next()), 4, 0.45, 0.35 * drift(noise + 3, q, 17) + 0.18 * random.normal())
    if (overFace(g, points) || points.some((p) => scalp.inside(scalp.local(p)) < -1.5)) continue
    // Some begin beyond the line, or all would run away from its end and leave it bare.
    if (random.next() < 0.75 * near) {
      const from = scalp.world([q[0] - side * (Math.min(9, Math.abs(scalp.across(q))) + 4 * random.next()), q[1] - 1.5 * random.next(), q[2]])
      if (scalp.inside(scalp.local(from)) < 1) continue
      g.field.clear(from, 0.0004)
      points.unshift(from)
    }
    push(round(points), (1.6 + 2 * random.next()) * lerp(0.5, 1, smoothstep(1, 9, scalp.inside(q))), random.next() < 0.6 ? Column.fringe : Column.thin, 0, 0.25, tone(q), undefined, 0.5 * length)
    Object.assign(out[out.length - 1], { narrow: true, lines: true })
  }
  return out
}

/** Two locks for the wide one laid last, side by side and not of one length: its cut end would be seen as a block. */
function halved(out: Strand[], tips: number, random: Rng, centre: V3) {
  const whole = out[out.length - 1], one: V3[] = [], count = whole.points.length / 3
  const uneven = random.next(), lift = random.next()
  if (whole.width < 0.0018 || count < 4) return
  for (let i = 0; i < count; i++) one.push([whole.points[i * 3], whole.points[i * 3 + 1], whole.points[i * 3 + 2]])
  // Square to its way at every point, so that both stay where the whole one lay: moved level round the head one would stand out over the temple.
  const across = one.map((p, i) => scale(normalize(cross(sub(one[Math.min(count - 1, i + 1)], one[Math.max(0, i - 1)]), sub(p, centre))), 0.45 * whole.width * smoothstep(0, 3, i)))
  const shifted = (to: number) => one.map((p, i) => add(p, scale(across[i], to)))
  const other = shifted(1)
  cutBelow(other, other[count - 1][1] + (2 + 9 * uneven) * tips * mm)
  Object.assign(whole, { points: shifted(-1).flat(), width: 0.6 * whole.width })
  out.splice(out.length - 1, 0, { ...whole, points: other.flat(), random: clamp(whole.random + 0.16 * (lift - 0.5), 0, 1) })
}

/** Does short hair end on the bare forehead, before the hairline? A tuft there would belong to nothing. */
const crossesLine = ({ scalp }: Growth, points: V3[]) => { const q = scalp.local(points[points.length - 1]); return q[2] > 20 && q[1] > 45 && scalp.inside(q) < 3 }

/** The hairs of a tuft one by one, each from its own root. */
function singly(points: V3[], random: Rng, push: ReturnType<typeof collector>['push'], count = 5) {
  for (let i = 0; i < count; i++) {
    const aside: V3 = [2 * mm * random.normal(), 2 * mm * random.normal(), 0], left = 0.55 + 0.45 * random.next()
    push(points.map((p) => add(add(points[0], scale(sub(p, points[0]), left)), aside)), 0.07, Column.hair, 0, 0.25)
  }
}

/** Hair of up to two centimetres: patches of cut ends that lie over one another. */
function clipped(g: Growth, push: ReturnType<typeof collector>['push'], random: Rng, share: (q: V3) => number) {
  const { scalp, field } = g, noise = g.seed % 97
  /** 1 on the clipped neck of a man; that of a woman ends in soft wisps */
  const neck = (q: V3) => (g.spec.male ? nape(q) : 0)
  /** Down the neck it lies ever closer to the skin, or the head would end there in a step. */
  const laid = (points: V3[]) => {
    for (const p of points.slice(1)) {
      const q = scalp.local(p), off = field.distance(...p) * 1000, down = neck(q) * smoothstep(48, 10, scalp.inside(q)) * Math.max(0, off - 0.5), n = field.normal(p, [0, 0, -1])
      for (let k = 0; k < 3; k++) p[k] -= (n[k] * 0.9 * down) / 1000
    }
    return points
  }
  const white = paleness(g.spec.grey) > 0.5, edge = createRng(g.seed, 'hair.clipped.edge')
  for (const { root, q } of spread(g, 7500, 'hair.clipped', (q) => scalp.density(q) * share(q) * (1 - burn(g, q)) * smoothstep(0.4, 5, scalp.length(q)))) {
    // Down the neck it gets shorter and rarer, further here and less there, or it would end in a step along a line.
    const low = neck(q), d = scalp.inside(q) + 5 * low * drift(noise + 4, q, 12), near = lerp(1, smoothstep(0, 24, d), low)
    if (random.next() > 0.12 + 0.88 * near ** 0.7) continue
    const hair = Math.min(14, scalp.length(q)) * (0.35 + 0.65 * near)
    // Where it is sparse a patch would float by itself.
    if (random.next() > (g.spec.crown > 0 ? lerp(smoothstep(0.55, 0.95, scalp.density(q)), scalp.rim(q) ** (white ? 5 : 3), smoothstep(40, 65, q[1])) : smoothstep(0.35, 0.8, scalp.density(q))) * Math.max(0, 1 - 2.5 * island(g.spec, q)) * smoothstep(9, 20 + 5 * low, d)) {
      // The last ones are the finest, or they would be dark dots on the forehead.
      const last = smoothstep(0, 9, scalp.inside(q)) * smoothstep(0.1, 0.6, scalp.density(q))
      // Four on one spot would be a little island where the next is far away.
      const apart = lerp(6, 1.4, smoothstep(0, 0.6, scalp.density(q)))
      for (let i = 0; i < 4; i++) push(laid(walk(g, beside(root, apart, random), hair * (g.spec.curl === 'curly' ? 0.45 : 1) * (0.6 + 0.5 * random.next()), 1 + random.next(), 1, 0.2, 0.4 * random.normal())), 0.035 + 0.065 * last, Column.hair, 0, 0.3)
      // Beside a bare crown they close up until the first patches lie among them.
      const close = g.spec.crown > 0 && !white ? 14 * smoothstep(0.35, 0.95, scalp.rim(q)) * smoothstep(40, 65, q[1]) * (1 - island(g.spec, q)) : 0
      for (let i = 0; i < close; i++) push(laid(walk(g, beside(root, 3.5, edge), hair * (0.6 + 0.5 * edge.next()), 1 + edge.next(), 1, 0.2, 0.4 * edge.normal())), 0.1, Column.hair, 0, 0.3)
      continue
    }
    // The shortest are a few hairs at a time, or the first row of patches would draw a line round the head.
    if (random.next() < smoothstep(12, 1.5, hair + 2.5 * drift(noise + 11, q, 16))) {
      for (let i = 0; i < 2; i++) push(laid(walk(g, { ...root, p: add(root.p, [2.5 * mm * random.normal(), 2.5 * mm * random.normal(), 0]) }, hair * (1 + 0.8 * random.next()), 0.3 + hair * 0.25, 1, 0.2, 0.3 * random.normal())), 1 + random.next(), random.next() < 0.5 ? Column.thin : Column.lock, 0, 0.7)
      continue
    }
    const points = laid(walk(g, root, hair * lerp(1.8, 1.2, low) * (0.75 + 0.5 * random.next()), Math.min(2.5, 0.3 + hair * 0.2), low > 0.3 ? 2 : 1, 0.2, 0.3 * random.normal()))
    if (g.spec.curl !== 'curly' && crossesLine(g, points)) singly(points, random, push)
    else push(points, (2.6 + 2.6 * random.next()) * covering(g, q), Column.clipped, 0, 1, 0.5 + 0.22 * drift(noise + 9, q, 10))
  }
}

/** The strip in front of the ear, where a man's hair stays short whatever the rest does, and a woman's when it is cut short. */
const burn = (g: Growth, q: V3) => (g.spec.male ? smoothstep(56, 42, q[1]) * smoothstep(0, 12, q[2]) : g.spec.cut === 'short' ? whisker(g.spec, q) : 0)

/** So narrow a strip shows every patch, so it is made of a few hairs at a time. */
function sideburns(g: Growth, push: ReturnType<typeof collector>['push'], random: Rng) {
  if (g.spec.cut === 'tied') {
    // Beside hair that is drawn back they stand alone on the skin: fine hairs in clusters, which pass above into those that are combed over the ear.
    const { male } = g.spec, noise = g.seed % 97
    const dense = (q: V3) => smoothstep(0, 0.35, whisker(g.spec, q)) * smoothstep(-3, male ? 4 : 6, g.scalp.inside(q)) * (male ? 1 : 0.06 + 0.94 * smoothstep(6, 32, q[1]))
    // Ever shorter, finer and paler on the way down.
    for (const { root, q } of spread(g, 100000, 'hair.burns', dense, g.edge)) {
      const high = male ? 0.6 : smoothstep(2, 34, q[1]), points = walk(g, root, (4 + 11 * high) * (0.7 + 0.6 * random.next()), 0.3 + 0.5 * random.next(), 2, 0.25, 0.13 * random.normal())
      if (g.scalp.inside(g.scalp.local(points[points.length - 1])) > -5) push(points, 0.045 + 0.03 * high, Column.hair, 0, 0.25, 0.6 * random.next() + 0.4 * (1 - high))
    }
    if (male) for (const { root, q } of spread(g, 3600, 'hair.burn', (q) => dense(q) * smoothstep(3, 9, g.scalp.inside(q)))) {
      push(walk(g, root, 9 * (0.8 + 0.6 * random.next()), 0.3 + 0.4 * random.next(), 1, 0.2, 0.2 * random.normal()), 2 + 1.2 * random.next(), Column.fringe, 0, 1, 0.5 + 0.25 * drift(noise, q, 9) + 0.4 * (random.next() - 0.5))
    }
    return
  }
  // A white hair thinner than a pixel takes the colour of the skin. Beside a bare crown few hairs are left to make the sideburn.
  const fine = createRng(g.seed, 'hair.burns.fine'), pale = paleness(g.spec.grey), each = Math.round(lerp(2, 6, smoothstep(0, 0.3, g.spec.crown)))
  for (const { root, q } of spread(g, 60000, 'hair.burns', (q) => g.scalp.density(q) ** (g.spec.crown > 0.3 ? 1.5 : 1) * burn(g, q) * (g.spec.crown > 0 && burn(g, q) ? lerp(1, smoothstep(-4, 32, before(g.scalp, q) + 7 * drift(g.seed % 97 + 6, q, 8)), smoothstep(0, 0.12, g.spec.crown)) : 1))) {
    const hair = Math.min(g.spec.male ? 8 : 11, g.scalp.length(q)) * (0.6 + 0.6 * random.next())
    const points = walk(g, root, hair, 0.5 + 0.8 * random.next(), 1, 0.2, 0.3 * random.normal()), width = 1 + random.next()
    // A lock so short is a flake without a hair in it: patches of cut hair fill the middle, and single hairs lead out of it.
    if (random.next() < lerp(0.45, 0.7, pale) * smoothstep(0.45, 0.95, g.scalp.density(q)) * smoothstep(0.15, 0, g.spec.crown)) push(points, 1.7 * width, Column.clipped, 0, 1, 0.25)
    else for (let k = 0; k < each; k++) {
      const aside = scale([fine.normal(), fine.normal(), fine.normal()], 0.7 * mm), turn = scale([fine.normal(), fine.normal(), fine.normal()], 0.1 * hair * mm)
      push([add(points[0], aside), add(add(points[1], aside), turn)], lerp(0.085, 0.16, pale), Column.hair, 0, 0.25, fine.next())
    }
  }
}

/** Hair of a few millimetres: patches that lie on the skin. */
function stubs(g: Growth, push: ReturnType<typeof collector>['push'], share: (q: V3) => number) {
  const random = createRng(g.seed, 'hair.stubs')
  for (const { root, q } of spread(g, 5200, 'hair.stubble', (q) => g.scalp.density(q) * share(q))) {
    // On a bare crown a patch would be an island of dots.
    if (g.spec.crown > 0 && random.next() > smoothstep(0.3, 0.8, g.scalp.density(q))) {
      for (let i = 0; i < 3; i++) push(walk(g, beside(root, 6, random), 2 + 3 * random.next(), 0.6, 1, 0.3, 0.4 * random.normal()), 0.05 + 0.03 * g.scalp.density(q), Column.hair, 0, 0.3)
      continue
    }
    const n = root.n, comb = g.scalp.comb(q, n), size = 10 * (0.8 + 0.4 * random.next())
    const at = (s: number): V3 => add(root.p, add(scale(comb, (s * size) / 1000), scale(n, 0.0004)))
    push([at(-0.5), at(0.5)], size, random.next() < g.scalp.density(q) * 1.3 - 0.35 ? Column.stubble : Column.sparse, 0, 1, random.next(), n)
  }
}

