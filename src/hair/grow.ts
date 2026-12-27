// Head hair: guides walk over the skin from their roots, combed, pulled down and kept clear of head,
// ears, neck and shoulders; strands gather round them and take the curl of the person.
import { add, clamp, cross, dot, normalize, scale, smoothstep, sub, type V3 } from '../head/math.ts'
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
  seed: number
  /** how many ribbons to spend, 1 is the close view */
  detail: number
}

type Guide = { root: V3; n: V3; points: V3[]; step: number; length: number; phase: number; lift: number }

/** Roots over the hair bearing skin, thinned where the scalp is thin. */
export function roots(g: Growth, count: number, stream: string, accept: (q: V3, inside: number, density: number) => boolean = () => true): Root[] {
  const random = createRng(g.seed, stream)
  const out: Root[] = []
  for (let tries = 0; out.length < count && tries < count * 30; tries++) {
    const root = g.draw(random)
    const q = g.scalp.local(root.p)
    const d = g.scalp.density(q)
    if (random.next() >= d) continue
    if (Math.abs(g.scalp.parting(q)) < 0.9) continue
    if (!accept(q, g.scalp.inside(q), d)) continue
    out.push(root)
  }
  return out
}

const at = (points: V3[], i: number): V3 => {
  const k = Math.max(0, Math.min(points.length - 2, Math.floor(i))), f = i - k
  const a = points[k], b = points[k + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/** One guide: follow the leader with comb, weight and the skin underneath. Lengths in mm, points in metres. */
function walk(g: Growth, root: Root, length: number, step: number, lay: number, random: Rng): V3[] {
  const { scalp, field, spec, head } = g
  const q0 = scalp.local(root.p)
  const n = root.n
  const tied = spec.cut === 'tied'
  const coily = spec.curl === 'coily'
  const hanging = spec.cut === 'braids' || spec.cut === 'locs'
  const short = !hanging && !tied && length < 75
  // How far it leaves the skin at the start.
  let lift = 0.3
  if (coily && !hanging && !tied) lift = 1.35
  else if (short) lift = q0[1] > 60 ? 0.35 + spec.lift * smoothstep(40, 90, q0[2]) * 0.9 : 0.18
  else if (spec.fringe && q0[2] > 50) lift = 0.5
  lift = clamp(lift + (random.next() - 0.5) * 0.2, 0.05, 1.5)
  const comb = scalp.comb(q0, n)
  let d = normalize(add(scale(comb, Math.cos(lift)), scale(n, Math.sin(lift))))
  let p: V3 = [root.p[0] - n[0] * 0.0004, root.p[1] - n[1] * 0.0004, root.p[2] - n[2] * 0.0004]
  const out: V3[] = [p]
  const tie: V3 = [head.origin[0], head.origin[1] + 0.035, head.origin[2] - 0.128]
  let tail = false
  const count = Math.max(2, Math.ceil(length / step))
  const ds = length / count
  // Stiff hair holds its direction; weight wins with length. Coils hardly fall.
  const weight = coily && !hanging ? 0.012 : short ? (spec.male ? 0.035 : 0.09) : spec.curl === 'curly' ? 0.1 : 0.17
  for (let i = 1; i <= count; i++) {
    const s = i * ds
    const q = scalp.local(p)
    if (tied && !tail) {
      const to = sub(tie, p)
      if (Math.hypot(...to) < 0.02) tail = true
      else d = normalize(add(scale(d, 0.45), scale(normalize(to), 0.55)))
    } else if (tail) {
      d = normalize(add(d, [0, -0.45, -0.04]))
    } else {
      const combing = short ? 0.25 : smoothstep(130, 20, s)
      if (combing > 0 && q[1] > 0 && !coily) {
        const flow = scalp.comb(q, normalize(sub(p, add(head.origin, [0, 0.035, -0.005]))))
        d = normalize(add(scale(d, 1 - combing * 0.25), scale(flow, combing * 0.25)))
      }
      d = normalize(add(d, [0, -weight * (ds / 8) * smoothstep(0, 40, s), 0]))
    }
    const next = add(p, scale(d, ds / 1000))
    field.clear(next, (0.5 + lay * smoothstep(0, short ? 12 : 45, s)) / 1000)
    // Loose hair parts round the face instead of hanging in front of it.
    if (!short && !coily) {
      const f = scalp.local(next)
      const front = smoothstep(20, 55, f[2]) * smoothstep(75, 40, f[1]) * smoothstep(-230, -120, f[1])
      const want = 66 + 14 * smoothstep(0, -110, f[1])
      if (front > 0 && Math.abs(f[0]) < want && !(spec.fringe && q0[2] > 55 && f[1] > 30)) {
        const sign = f[0] === 0 ? (random.next() < 0.5 ? -1 : 1) : Math.sign(f[0])
        next[0] += (sign * (want - Math.abs(f[0])) * front * 0.45) / 1000
      }
    }
    d = normalize(sub(next, p))
    p = add(p, scale(d, ds / 1000))
    field.clear(p, 0.0004 + (lay * smoothstep(0, short ? 12 : 45, s) * 0.8) / 1000)
    out.push(p)
  }
  return out
}

/** Nearest guide of a root, by a coarse grid. */
function nearest(guides: Guide[]) {
  const size = 0.02
  const key = (p: V3) => `${Math.floor(p[0] / size)},${Math.floor(p[1] / size)},${Math.floor(p[2] / size)}`
  const cells = new Map<string, Guide[]>()
  for (const g of guides) {
    const k = key(g.root)
    const list = cells.get(k)
    if (list) list.push(g)
    else cells.set(k, [g])
  }
  return (p: V3): Guide => {
    let best: Guide | undefined, least = Infinity
    const consider = (g: Guide) => {
      const d = (g.root[0] - p[0]) ** 2 + (g.root[1] - p[1]) ** 2 + (g.root[2] - p[2]) ** 2
      if (d < least) (least = d), (best = g)
    }
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      cells.get(key([p[0] + i * size, p[1] + j * size, p[2] + k * size]))?.forEach(consider)
    }
    if (!best) guides.forEach(consider)
    return best!
  }
}

export interface Recipe {
  guides: number
  strands: number
  /** mm between points */
  step: number
  /** ribbon width, mm */
  width: number
  columns: number[]
  /** how far strands close on their guide at the tip, 0..1 */
  clump: number
  /** thickness of the whole mass over the skin, mm */
  volume: number
  /** single hairs that stray from it */
  stray: number
  baby: number
}

export function recipeOf(spec: HairSpec): Recipe {
  const coily = spec.curl === 'coily', curly = spec.curl === 'curly', wavy = spec.curl === 'wavy'
  const long = spec.top > 120
  if (spec.cut === 'shaved' || spec.cut === 'bald') return { guides: 500, strands: spec.cut === 'bald' ? 900 : 3800, step: 2, width: 0.45, columns: [Column.hair], clump: 0, volume: 0, stray: 0, baby: 0 }
  if (coily) {
    const afro = spec.top > 45
    return { guides: afro ? 500 : 800, strands: afro ? 5200 : 4600, step: afro ? 7 : 4, width: afro ? 4.6 : 2.6, columns: [Column.coil, Column.coil, Column.frizz], clump: afro ? 0.35 : 0.5, volume: 2, stray: 500, baby: 260 }
  }
  if (!long) return { guides: 420, strands: 2600, step: curly ? 4 : wavy ? 7 : 9, width: curly ? 3.6 : 3.2, columns: [Column.lock, Column.thin, Column.thin, Column.wisp], clump: curly ? 0.75 : 0.45, volume: curly ? 14 : 4, stray: 250, baby: 320 }
  return { guides: curly ? 190 : 230, strands: curly ? 800 : 1500, step: curly ? 4.5 : wavy ? 11 : 17, width: curly ? 6.5 : 6.5, columns: [Column.full, Column.lock, Column.lock, Column.thin, Column.thin, Column.wisp], clump: curly ? 0.85 : wavy ? 0.6 : 0.4, volume: curly ? 34 : wavy ? 17 : 9, stray: curly ? 450 : 320, baby: 300 }
}

/** Wave or helix laid on the path of a strand. Distances in mm along the strand. */
function curl(spec: HairSpec, path: V3[], step: number, phase: number, size: number, centre: V3): V3[] {
  if (spec.radius === 0 && spec.curl !== 'wavy') return path
  const helix = spec.curl !== 'wavy'
  let side: V3 = [1, 0, 0]
  return path.map((p, i) => {
    if (i === 0) return p
    const t = normalize(sub(path[Math.min(i + 1, path.length - 1)], path[i - 1]))
    // A frame carried along the path, so the turns never flip.
    let n = sub(side, scale(t, dot(side, t)))
    if (Math.hypot(...n) < 1e-3) n = cross(t, sub(p, centre))
    side = normalize(n)
    const b = cross(t, side)
    const s = i * step
    const a = (2 * Math.PI * s) / spec.pitch + phase
    const r = (spec.radius * size * smoothstep(0, spec.pitch * 0.7, s)) / 1000
    if (helix) return add(p, add(scale(side, r * Math.cos(a)), scale(b, r * Math.sin(a))))
    // A wave lies mostly in one plane, along the skull.
    const out = normalize(sub(p, centre))
    const flat = normalize(cross(t, out))
    return add(p, add(scale(flat, r * Math.sin(a)), scale(out, r * 0.35 * Math.sin(a * 0.5 + 1))))
  })
}

/** Share of a hair's length that its path keeps once it winds. */
export function shrinkage(spec: Pick<HairSpec, 'radius' | 'pitch' | 'curl'>): number {
  const turn = (2 * Math.PI * spec.radius) / spec.pitch
  return 1 / Math.sqrt(1 + turn * turn * (spec.curl === 'wavy' ? 0.5 : 1))
}

export function growHead(g: Growth): Strand[] {
  const { spec, scalp, field, head, detail } = g
  if (spec.cut === 'braids' || spec.cut === 'locs') return ropes(g)
  const recipe = recipeOf(spec)
  const random = createRng(g.seed, 'hair.grow')
  const centre = add(head.origin, [0, 0.035, -0.005])
  const coily = spec.curl === 'coily'
  const shrink = coily ? 0.45 : shrinkage(spec)
  const tied = spec.cut === 'tied'
  const lengthAt = (q: V3) => {
    let L = scalp.length(q) * shrink
    // A hair that is tied first has to reach the tie.
    if (tied) L = Math.hypot(q[0], q[1] - 30, q[2] + 130) * 1.15 + spec.top * 0.55
    return L
  }
  const layer = (q: V3) => recipe.volume * (0.12 + 0.88 * random.next() ** 1.3) * (0.45 + 0.55 * smoothstep(20, 100, q[1])) * (tied ? 0.3 : 1)

  const guides: Guide[] = roots(g, Math.round(recipe.guides * Math.max(0.4, detail)), 'hair.guides').map((root) => {
    const q = scalp.local(root.p)
    const length = Math.max(1, lengthAt(q) * (0.92 + random.next() * 0.16))
    const step = Math.min(recipe.step, length / 2)
    const points = walk(g, root, length, step, layer(q), random)
    return { root: root.p, n: root.n, points, step: length / (points.length - 1), length, phase: random.range(0, 6.283), lift: random.next() }
  })
  const guideOf = nearest(guides)

  const out: Strand[] = []
  const white = () => random.next() < spec.grey
  const child = (root: Root, spread: number, widthMm: number, column: number, stray = 0, tipScale = 1) => {
    const guide = guideOf(root.p)
    const q = scalp.local(root.p)
    const length = Math.max(0.8, lengthAt(q) * (0.8 + random.next() * 0.28) * tipScale)
    const count = Math.max(2, Math.round(length / recipe.step) + 1)
    const step = length / (count - 1)
    const off = sub(root.p, guide.root)
    // Stragglers leave their lock; the rest close on it towards the tip.
    const close = recipe.clump * (0.6 + random.next() * 0.55)
    const jitter: V3 = [random.normal(), random.normal(), random.normal()]
    const path: V3[] = []
    for (let i = 0; i < count; i++) {
      const s = i * step, t = i / (count - 1)
      const base = at(guide.points, Math.min(s / guide.step, guide.points.length - 1))
      const keep = 1 - close * smoothstep(0, Math.min(1, 60 / length), t)
      const fan = (spread * smoothstep(0, 40, s) + stray * t) / 1000
      const p: V3 = [base[0] + off[0] * keep + jitter[0] * fan, base[1] + off[1] * keep + jitter[1] * fan, base[2] + off[2] * keep + jitter[2] * fan]
      if (i === 0) path.push(root.p)
      else {
        field.clear(p, 0.0005)
        path.push(p)
      }
    }
    const wound = coily && column !== Column.hair ? path : curl(spec, path, step, guide.phase + random.normal() * (spec.curl === 'curly' ? 0.35 : 0.7) + stray, 0.8 + guide.lift * 0.4, centre)
    if (spec.radius > 0) for (let i = 1; i < wound.length; i++) field.clear(wound[i], 0.0005)
    out.push({
      points: wound.flat(), width: widthMm / 2000, tip: column === Column.hair ? 0.15 : 0.55,
      column, random: clamp(guide.lift * 0.5 + random.next() * 0.5, 0, 1), white: white(),
    })
  }

  const bare = spec.cut === 'shaved' || spec.cut === 'bald'
  if (bare) {
    for (const root of roots(g, Math.round(recipe.strands * detail), 'hair.strands')) child(root, 0, recipe.width, Column.hair)
    return out
  }
  for (const root of roots(g, Math.round(recipe.strands * detail), 'hair.strands')) {
    const q = scalp.local(root.p)
    const edge = smoothstep(2, 14, scalp.inside(q))
    const part = Math.abs(scalp.parting(q))
    // At the edge of the hair and along the parting the locks are thin, so skin shows between them.
    const slim = (0.4 + 0.6 * edge) * (0.5 + 0.5 * smoothstep(1, 9, part))
    const short = lengthAt(q) < 7
    const column = short ? Column.hair : slim < 0.75 ? Column.wisp : recipe.columns[Math.floor(random.next() * recipe.columns.length)]
    child(root, 0.25, short ? 0.35 : recipe.width * slim * (0.7 + random.next() * 0.6), column)
  }
  // Flyaway hairs break the outline.
  for (const root of roots(g, Math.round(recipe.stray * detail), 'hair.stray')) child(root, 1.2, 0.22, Column.hair, spec.curl === 'straight' ? 3.5 : 6, 0.95)
  // Short fine hairs along the hairline and the nape.
  for (const root of roots(g, Math.round(recipe.baby * detail), 'hair.baby', (q, inside) => inside < 7 && lengthAt(q) > 4)) {
    const q = scalp.local(root.p)
    const length = Math.min(lengthAt(q), 6 + random.next() * random.next() * 26)
    const path = walk(g, root, length, Math.max(2.5, length / 4), 0.4 + random.next(), random)
    const wound = coily ? path : curl(spec, path, length / (path.length - 1), random.range(0, 6.283), 0.7, centre)
    out.push({ points: wound.flat(), width: (coily ? 1.4 : 0.14) / 2000 * (coily ? 1 : 1), tip: 0.2, column: coily ? Column.frizz : Column.hair, random: random.next(), white: white() })
  }
  return out
}

/** Box braids and locs: each grows from its own square of scalp and hangs as one thick rope. */
function ropes(g: Growth): Strand[] {
  const { spec, scalp, field, head, detail } = g
  const random = createRng(g.seed, 'hair.ropes')
  const locs = spec.cut === 'locs'
  const out: Strand[] = []
  const bases = roots(g, Math.round((locs ? 120 : 150) * Math.max(0.6, detail)), 'hair.guides')
  const centre = add(head.origin, [0, 0.035, -0.005])
  for (const root of bases) {
    const q = scalp.local(root.p)
    const length = Math.max(20, scalp.length(q) * (0.85 + random.next() * 0.25))
    const step = locs ? 6 : 3.2
    const path = walk(g, root, length, step, 2 + random.next() * (locs ? 14 : 9), random)
    const phase = random.range(0, 6.283), shade = random.next(), white = random.next() < spec.grey
    const strands = locs ? 1 : 3
    let side: V3 = [1, 0, 0]
    const frames = path.map((p, i) => {
      const t = normalize(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]))
      let n = sub(side, scale(t, dot(side, t)))
      if (Math.hypot(...n) < 1e-3) n = cross(t, sub(p, centre))
      side = normalize(n)
      return { side, other: cross(t, side) }
    })
    for (let k = 0; k < strands; k++) {
      const points: number[] = []
      path.forEach((p, i) => {
        const a = (i * step * 2 * Math.PI) / (locs ? 90 : 21) + phase + (k * 2 * Math.PI) / 3
        const r = locs ? 0.0009 : 0.0019
        const x = r * Math.sin(a), y = locs ? r * Math.cos(a * 1.7) : r * 0.55 * Math.sin(2 * a)
        const w = add(p, add(scale(frames[i].side, x), scale(frames[i].other, y)))
        if (i > 0) field.clear(w, 0.0012)
        points.push(...w)
      })
      out.push({ points, width: (locs ? 6.2 : 3.4) / 2000, tip: locs ? 0.75 : 0.5, column: Column.rope, random: clamp(shade + random.next() * 0.15, 0, 1), white })
    }
    for (let k = 0; k < 2; k++) {
      const points = path.slice(0, Math.max(2, Math.floor(path.length * (0.2 + 0.7 * random.next())))).map((p, i) => add(p, [random.normal() * 0.0012 * Math.min(1, i), random.normal() * 0.0012 * Math.min(1, i), random.normal() * 0.0012 * Math.min(1, i)]))
      out.push({ points: points.flat(), width: 0.1 / 1000, tip: 0.2, column: Column.hair, random: random.next(), white })
    }
  }
  return out
}
