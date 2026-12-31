// Brows, lashes and beard: the same strands, short, laid on the places of the face.
import { add, clamp, cross, dot, lerp, mix, normalize, scale, smoothstep, sub, type V3 } from '../head/math.ts'
import { createRng } from '../person/rng.ts'
import type { Places } from './places.ts'
import { blackness } from './color.ts'
import { wobble } from './scalp.ts'
import { scatter, type Field, type Root, type Surface } from './surface.ts'
import { Column, type Strand } from './strand.ts'
import type { HairSpec } from './spec.ts'

const mm = 0.001

/** Depth of the face at (x, y) seen from the front, and the normal there. */
function faceFront(at: Places, normals: Float32Array, low: number, high: number) {
  const { positions: P, indices: I } = at
  // Triangles by the square of the front view they touch.
  const cell = 0.004, cells = new Map<number, number[]>()
  const place = (v: number) => Math.floor(v / cell) + 1024
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    if (!(P[a + 1] > low && P[a + 1] < high && P[a + 2] > at.origin[2])) continue
    const x1 = place(Math.max(P[a], P[b], P[c])), y1 = place(Math.max(P[a + 1], P[b + 1], P[c + 1]))
    for (let i = place(Math.min(P[a], P[b], P[c])); i <= x1; i++) for (let j = place(Math.min(P[a + 1], P[b + 1], P[c + 1])); j <= y1; j++) {
      const list = cells.get(i * 4096 + j)
      if (list) list.push(t)
      else cells.set(i * 4096 + j, [t])
    }
  }
  return (x: number, y: number): { p: V3; n: V3 } | undefined => {
    let best = -Infinity, normal: V3 = [0, 0, 1]
    for (const t of cells.get(place(x) * 4096 + place(y)) ?? []) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
      const ax = P[a] - x, ay = P[a + 1] - y, bx = P[b] - x, by = P[b + 1] - y, cx = P[c] - x, cy = P[c + 1] - y
      const wa = bx * cy - by * cx, wb = cx * ay - cy * ax, wc = ax * by - ay * bx
      if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue
      const sum = wa + wb + wc
      if (sum === 0) continue
      const z = (wa * P[a + 2] + wb * P[b + 2] + wc * P[c + 2]) / sum
      if (z <= best) continue
      best = z
      normal = normalize([0, 1, 2].map((k) => wa * normals[a + k] / sum + wb * normals[b + k] / sum + wc * normals[c + k] / sum) as V3)
    }
    return best === -Infinity ? undefined : { p: [x, y, best], n: normal }
  }
}

/** One brow as a band along its spine: where it runs, how thick it is and how closely it grows. */
interface Brow {
  /** x away from the nose and y, by the way along from the nose to the tail, 0..1 */
  spine(t: number): [number, number]
  /** half its height there, metres */
  half(t: number): number
  /** share of the full growth at t, and `where` from -1 at the lower edge to 1 at the upper */
  share(t: number, where: number): number
}

/** Each person's own brows. The two sides are close, never the same. */
function browOf(at: Places, spec: HairSpec, seed: number, side: number): Brow {
  const own = createRng(seed, 'hair.brows'), apart = createRng(seed, `hair.brow.${side}`)
  const male = spec.male ? 1 : 0, old = smoothstep(45, 80, spec.age)
  const start = own.range(-0.13, 0.03) - 0.04 * male, end = own.range(0.9, 1.05) - 0.1 * old
  const peak = own.range(0.5, 0.7), arch = (own.range(0.9, 2) + (male ? 0 : 0.5)) * mm
  const thick = ((male ? 5 : 4.6) * spec.brow ** 0.6 + own.range(-0.4, 0.4)) * spec.adult ** 0.3 * mm
  const blunt = own.range(0.82, 1), taper = own.range(0.5, 0.66), soft = own.range(0.24, 0.34), sparse = own.range(0, 0.35) + 0.35 * old
  const shift = apart.normal() * 0.35 * mm, phase = apart.range(0, 100)
  const along = (t: number): [number, number] => {
    const f = clamp(t, 0, 1) * 4, k = Math.min(3, Math.floor(f)), u = f - k
    const [a, b, c, d] = [Math.max(0, k - 1), k, k + 1, Math.min(4, k + 2)].map((i) => at.brow[i])
    const curve = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * u + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * u * u + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * u ** 3)
    // Past either end it runs straight on.
    const over = t < 0 ? t * 4 : Math.max(0, t - 1) * 4, [e, g] = t < 0 ? [at.brow[0], at.brow[1]] : [at.brow[3], at.brow[4]]
    return [curve(0) + (g[0] - e[0]) * over, curve(1) + (g[1] - e[1]) * over]
  }
  const line = (t: number): [number, number] => {
    const [x, y] = along(lerp(start, end, t))
    return [x, y + shift + arch * Math.max(0, 1 - ((t - peak) / (t < peak ? peak : 1 - peak)) ** 2)]
  }
  // The bone turns down into the nose; the hair hardly follows it, or the brow would end in a hook.
  const knee = 0.32, [kneeX, kneeY] = line(knee)
  return {
    spine(t) {
      const [x, y] = line(t)
      return t < knee ? [x, Math.max(y, kneeY - 0.16 * (kneeX - x))] : [x, y]
    },
    half: (t) => thick * lerp(blunt, 1, smoothstep(0, 0.3, t)) * (1 - taper * smoothstep(0.35, 1.05, t)),
    share(t, where) {
      const ends = smoothstep(-0.02, soft, t + 0.07 * wobble(seed + side, where * 5 + phase)) * (1 - sparse * smoothstep(0.6, 0.95, t)) * smoothstep(0.98, 0.7, t + 0.05 * wobble(seed + side, where * 4 + phase))
      return ends * (1 - smoothstep(0.6, 1.2, Math.abs(where) + 0.16 * wobble(seed + side, t * 17 + phase)))
    },
  }
}

/** How much of the skin at p a brow covers, for the shade under it. */
export function browShade(at: Places, spec: HairSpec, seed: number): (p: V3) => number {
  const sides = [1, -1].map((side) => {
    const brow = browOf(at, spec, seed, side)
    return Array.from({ length: 41 }, (_, i) => ({ at: brow.spine(i / 40), half: brow.half(i / 40), full: brow.share(i / 40, 0) }))
  })
  return (p) => {
    if (p[2] < at.origin[2] + 0.03) return 0
    let most = 0
    for (const { at: [x, y], half, full } of sides[p[0] > 0 ? 0 : 1]) {
      const d = Math.hypot(Math.abs(p[0]) - x, p[1] - y)
      if (d < half) most = Math.max(most, full * smoothstep(1, 0.2, d / half))
    }
    return most * Math.min(1, spec.brow) * spec.adult ** 0.3
  }
}

export function brows(at: Places, spec: HairSpec, seed: number, normals: Float32Array): Strand[] {
  const random = createRng(seed, 'hair.brow.hairs')
  const heights = at.brow.map((b) => b[1])
  const front = faceFront(at, normals, Math.min(...heights) - 0.02, Math.max(...heights) + 0.025)
  const male = spec.male ? 1 : 0, old = smoothstep(45, 80, spec.age)
  const order = random.range(0.6, 1.2), long = random.range(0.85, 1.15)
  const count = Math.round((male ? 1050 : 900) * spec.brow ** 0.7 * (0.5 + 0.5 * spec.adult) * (1 - 0.3 * old))
  const out: Strand[] = []
  for (const side of [1, -1]) {
    const brow = browOf(at, spec, seed, side)
    for (let made = 0, tries = 0; made < count && tries < count * 8; tries++) {
      const t = random.next(), where = random.range(-1.3, 1.3)
      const share = brow.share(t, where) * (brow.half(t) / brow.half(0.35))
      // A hair by itself outside the brow reads as a speck.
      if (random.next() > share || share < 0.1) continue
      made++
      const [x, y] = brow.spine(t), [x1, y1] = brow.spine(t + 0.04), [x0, y0] = brow.spine(t - 0.04)
      const root = front(side * x, y + where * brow.half(t))
      if (!root) continue
      const lean = Math.atan2(y1 - y0, x1 - x0)
      // The head of a brow stands up and fans out; further on the lower hairs rise and the upper ones fall to one ridge.
      const upright = 1.3 - 0.25 * where + random.normal() * 0.14
      // The tail already falls: there they all follow its line.
      const meet = 0.4 * (1 - 0.75 * smoothstep(0.45, 0.85, t))
      const angle = lerp(upright, lean + 0.1 - meet * where, smoothstep(0, 0.32, t + 0.05 * where)) + random.normal() * 0.08 * order
      const edge = smoothstep(0.35, 1, Math.abs(where))
      const wild = male && random.next() < 0.07 * old ? 1.7 : 1
      const length = lerp(4.6, 7, smoothstep(0, 0.4, t)) * (1 - 0.6 * smoothstep(0.6, 1, t)) * (1 - 0.35 * edge) * long * wild * (0.55 + 0.65 * random.next()) * (0.7 + 0.3 * spec.adult)
      const bow = -0.6 * meet * where - 0.12 + 0.08 * random.normal()
      const height = (0.12 + 0.4 * random.next()) * mm * wild
      const points: number[] = [...add(root.p, scale(root.n, -0.1 * mm))]
      let p = root.p, a = angle
      for (let k = 1; k <= 3; k++) {
        a += bow / 3
        const q: V3 = [p[0] + side * Math.cos(a) * (length / 3) * mm, p[1] + Math.sin(a) * (length / 3) * mm, p[2]]
        const under = front(q[0], q[1])
        p = under?.p ?? q
        // Out of the skin at the root, then down along it to the tip.
        points.push(...add(p, scale(under?.n ?? root.n, height * [1, 0.95, 0.45][k - 1])))
      }
      out.push({ points, width: (0.032 + 0.018 * random.next()) * mm * (1 - 0.35 * edge) * (male ? 1.1 : 1), tip: 0.15, column: Column.hair, from: 0, random: random.next() })
    }
  }
  return out
}

export function lashes(at: Places, spec: HairSpec, seed: number, normals: Float32Array): Strand[] {
  const random = createRng(seed, 'hair.lashes')
  const eyeY = at.eye.centres[0][1], front = faceFront(at, normals, eyeY - 0.015, eyeY + 0.02)
  const out: Strand[] = []
  // Lengths of Japanese adults (docs/SOURCES.md); how many there are is by eye.
  const long = random.range(0.85, 1.12), curl = random.range(0.75, 1.3), thick = random.range(0.85, 1.15) * (1 - 0.25 * smoothstep(50, 80, spec.age))
  at.lids.forEach((line, index) => {
    const upper = index % 2 === 0
    const eye = at.eye.centres[index < 2 ? 0 : 1], side = Math.sign(eye[0])
    const middle = (l: V3[]) => l[l.length >> 1]
    // The lids say themselves how far they are shut.
    const shut = smoothstep(5, 1, (middle(at.lids[index & ~1])[1] - middle(at.lids[index | 1])[1]) * 1000)
    const onLine = (t: number) => {
      const at = clamp(t, 0, 1) * (line.length - 1), k = Math.min(line.length - 2, Math.floor(at))
      return mix(line[k], line[k + 1], at - k)
    }
    const full = (upper ? (spec.male ? 7.3 : 8) : spec.male ? 4.4 : 5) * long
    const count = Math.round((upper ? 125 : 62) * thick)
    // Neighbours lean together in loose bundles of a few, with gaps between them.
    let bundle = 0, tip = 0, reach = 1, turn = 0
    for (let i = 0; i < count; i++) {
      if (bundle-- <= 0) {
        bundle = Math.floor(random.next() * 3)
        tip = 0.04 + 0.94 * (i / count) ** 0.9 + 0.025 * random.normal()
        reach = random.range(0.86, 1.06)
        turn = random.normal() * 0.06
      }
      const t = clamp(tip + random.normal() * 0.017, 0.045, 0.985)
      const inner = smoothstep(0, 0.4, t), outer = 1 - 0.3 * smoothstep(0.88, 1, t)
      const length = full * (0.42 + 0.58 * inner) * outer * reach * (0.68 + 0.4 * random.next()) * (0.75 + 0.25 * spec.adult)
      // They stand in two or three rows on the outer edge of the lid.
      const row = random.next() * (upper ? 0.7 : 0.45) * mm
      const root = add(onLine(t), [0, (upper ? 1 : -1) * row * 0.7, row * 0.35])
      const fan = side * (lerp(-0.42, 0.85, t) + turn + random.normal() * 0.06)
      // Up from level: an open upper lid sends them out and up, a shut one lets them rest downwards on the cheek side.
      const from = (upper ? lerp(-0.12, -1.3, shut) : lerp(-0.72, -1.05, shut)) + random.normal() * 0.09
      const bend = (upper ? lerp(1.25, 0.8, shut) * curl : lerp(0.45, 0.3, shut)) * random.range(0.8, 1.2)
      const gather = (tip - t) * 0.5 * Math.abs(line[line.length - 1][0] - line[0][0])
      const steps = upper ? 5 : 3, step = (length / steps) * mm
      // A fold of skin that hangs over an open lid pushes them down until they come out from under it;
      // on a shut one they lie over the lower lid and the cheek.
      let points: number[] = []
      for (let low = 0; low < 6; low++) {
        points = [...add(root, [0, 0, -0.15 * mm])]
        let p = root, hidden = false
        for (let k = 1; k <= steps; k++) {
          const a = from - 0.22 * low + bend * ((k - 0.5) / steps) ** 1.3
          p = add(p, [Math.sin(fan) * Math.cos(a) * step + (side * gather) / steps, Math.sin(a) * step, Math.cos(fan) * Math.cos(a) * step])
          if (upper && shut > 0.5) p[2] = Math.max(p[2], (front(p[0], p[1])?.p[2] ?? -1) + (0.15 + (0.9 * k) / steps) * mm)
          points.push(...p)
          hidden ||= upper && shut <= 0.5 && k > 1 && p[2] < (front(p[0], p[1])?.p[2] ?? -1) + 0.2 * mm
        }
        if (!hidden) break
      }
      out.push({ points, width: (upper ? 0.042 : 0.032) * mm * random.range(0.8, 1.2), tip: 0.3, column: Column.hair, from: 0, random: random.next(), edge: [index, t] })
    }
    // The roots stand so close that together they are a dark line along the edge of the upper lid.
    const across = Math.abs(line[line.length - 1][0] - line[0][0]) || 1
    if (upper) for (let i = 0; i < 90; i++) {
      const t = 0.04 + (0.94 * (i + random.next())) / 90, lift: V3 = [0, 0.1 * mm * random.next(), 0.12 * mm]
      const ends = [-1, 0, 1].map((s) => add(onLine(t + (s * 0.8 * mm) / across), lift))
      out.push({ points: ends.flat(), width: 0.06 * mm, tip: 0.7, column: Column.hair, from: 0, random: random.next(), edge: [index, t] })
    }
  })
  return out
}

/** Smooth noise over the face, -1..1, by place and `which`: hairs beside each other grow the same way, in the same light. */
const drift = (seed: number, p: V3, size: number, which: number) => wobble(seed + which, (p[0] + 0.6 * p[2]) / size) * 0.5 + wobble(seed + which + 11, (p[1] - 0.5 * p[2]) / size) * 0.5

interface BeardPlace { share: number; /** how often a root is taken here, against the rest */ close: number; flow: V3; length: number; moustache: boolean; /** 1 under the jaw */ below: number }

/** Where a beard grows: how dense, which way and how long at this point of the face. */
function beardAt(at: Places, spec: HairSpec, p: V3, vertex: number, seed: number): BeardPlace | undefined {
  if (!at.isFace(vertex)) return
  const x = p[0], ax = Math.abs(x), y = p[1], z = p[2] - at.origin[2]
  const mouth = at.mouth[1], half = Math.abs(at.mouthCorner[0])
  const ragged = wobble(seed, x * 260) * 0.0022 + wobble(seed + 5, y * 240) * 0.0018
  // Cheek line: from the sideburn down to the corner of the mouth, then the moustache under the nose.
  const cheek = ax < half ? at.noseBase[1] + 0.001 : Math.max(at.noseBase[1] + 0.001 - 1.3 * (ax - half), mouth + 0.002 + smoothstep(half + 0.006, 0.066, ax) * 0.036 + smoothstep(0.05, 0.018, z) * 0.022)
  // The throat hangs lower in the middle than beside it, and the lower edge with it.
  const low = at.chin[1] - 0.009 * smoothstep(0.034, 0.008, ax), under = low - 0.026
  const short = spec.beard === 'short' || spec.beard === 'full'
  // Up the cheek it runs out over two centimetres, or it would end there in a line.
  const wide = short ? smoothstep(half + 0.002, half + 0.014, ax) : 0
  let share = smoothstep(0.005, lerp(-0.006, -0.014, wide), y - cheek - ragged * lerp(1, 1.6, wide)) * smoothstep(-0.008, 0.02, y - under - ragged) * smoothstep(-0.004, 0.024, z + ragged * 2)
  // Nothing grows on the nose or beside the nostrils.
  if (ax < half) share *= smoothstep(0, -0.002, y - at.noseBase[1])
  if (share <= 0) return
  const moustache = y > mouth && ax < half + 0.006 && z > 0.06
  // By itself it ends in fine hairs; in a beard it goes over into the rest.
  if (moustache && spec.beard === 'moustache') share *= smoothstep(half + 0.007, half - 0.001, ax + ragged)
  const chin = !moustache && ax < half * 0.95 && y < mouth - 0.01 && y > at.chin[1] - 0.02 && z > 0.05
  if (spec.beard === 'moustache' && !moustache) return
  // Under the jaw it comes to its end before the throat, or from the side a wedge of it would point at the ear.
  if (spec.beard === 'goatee' && chin) share *= smoothstep(0.05, 0.068, z + ragged)
  if (spec.beard === 'goatee' && !moustache && !chin && !(Math.abs(ax - half) < 0.008 && y > at.chin[1] && z > 0.05)) return
  // The patch under the lower lip stays thinner, as do the cheeks high up.
  if (!moustache) share *= 1 - 0.65 * smoothstep(half + 0.004, half - 0.006, ax + ragged) * smoothstep(mouth - 0.02, mouth - 0.011, y + ragged) * smoothstep(0.003, 0.009, ax)
  if (!moustache && !chin) share *= 0.75 + 0.25 * smoothstep(cheek - 0.004, cheek - 0.022, y)
  const sign = Math.sign(x) || 1
  // From the bone of the jaw it runs down and in to the throat, a little forward, all of it alike.
  const below = moustache ? 0 : smoothstep(0.006, -0.012, y - at.chin[1])
  const flow: V3 = moustache
    // Under the nose it grows straight down and turns aside only little by little: parted along the middle it would leave the skin bare there.
    // At the corner of the mouth it bends down into the rest, or its ends would stand off from the cheek.
    ? [sign * (0.3 + ax / half) * smoothstep(0, 0.012, ax) * (1 - 0.75 * smoothstep(half * 0.6, half * 1.1, ax)), -0.85, 0.05]
    : mix([sign * 0.12, -1, 0.1 + 0.7 * smoothstep(half * 1.3, half * 0.4, ax) * smoothstep(mouth - 0.012, at.chin[1], y)], [-sign * 0.7 * smoothstep(0, 0.03, ax), -1, 0.45], below)
  const length = spec.beardLength * (moustache ? (spec.beard === 'full' ? 0.6 : 0.9) : chin ? 1.2 : 0.8) * (1 - 0.7 * smoothstep(low - 0.004, low - 0.026, y))
  return { share: share * spec.adult, close: moustache ? 1 + smoothstep(0.009, 0.003, ax) : 0.4, flow, length, moustache, below }
}

export function beardShare(at: Places, spec: HairSpec, p: V3, vertex: number, seed: number): number {
  return beardAt(at, spec, p, vertex, seed)?.share ?? 0
}

/** `shown` is where the points of the skin lie on the face that is seen: every hair goes there with the skin it stands on, and the moustache with the lip. */
export function beard(at: Places, spec: HairSpec, seed: number, skin: Surface, field: Field, shown: Float32Array): Strand[] {
  if (spec.beard === 'none') return []
  const random = createRng(seed, 'hair.beard')
  const mesh = scatter(skin, (c) => c[1] < at.noseBase[1] + 0.05 && c[1] > at.chin[1] - 0.05 && c[2] > at.origin[2])
  const stubble = spec.beard === 'stubble'
  const coiled = spec.curl === 'coily' || spec.curl === 'curly', black = blackness(spec.color)
  // Stubble is single hairs. Longer beards are patches of cut hair, then locks.
  const count = { none: 0, stubble: 4200, short: 7600, full: 4600, moustache: 900, goatee: 2300 }[spec.beard]
  const out: Strand[] = [], shares: number[] = [], stands = new Map<Strand, Root>()
  for (let tries = 0, made = 0; made < count && tries < count * (spec.beard === 'moustache' ? 34 : 20); tries++) {
    const root = mesh.draw(random)
    const place = beardAt(at, spec, root.p, at.indices[root.triangle * 3], seed)
    if (!place || random.next() > place.share * place.close) continue
    made++
    const long = place.length > 8
    // Single hairs carry the edge, the moustache and the thin places, and cross the locks everywhere else.
    const alone = stubble || random.next() > (place.moustache ? 0.45 : spec.beard === 'short' ? 0.5 : 0.62) * smoothstep(place.moustache ? 0.5 : spec.beard === 'short' ? 0.8 : 0.6, 0.97, place.share)
    // The edge stays short and thin, so the beard has no border.
    // On the neck one of a millimetre is a dot and no hair: those that are left there are few, and long enough to be seen lying.
    const length = Math.max(stubble ? 0.4 : lerp(0.4, 2.8, place.below), place.length * (stubble ? 0.7 + random.next() * 0.6 : 0.5 + random.next() ** 1.4) * (stubble ? 1 : 0.2 + 0.8 * place.share)) * (coiled && long ? 0.8 : 1)
    const reach = alone || long ? length : Math.max(5, length * 1.7)
    const along = sub(place.flow, scale(root.n, dot(place.flow, root.n)))
    // Neighbours turn aside together, and each by itself only a little: every which way they would be a heap of leaves.
    const own: V3 = [random.normal(), random.normal(), random.normal()], turn = stubble ? 0 : 0.3 * drift(seed, root.p, 0.009, 21)
    const flow = normalize(add(add(normalize(along), scale(own, stubble ? 0.2 : alone ? 0.14 : 0.08)), scale(cross(root.n, normalize(along)), turn)))
    // Down the neck and along its other borders it runs out in ever finer hairs that lie on the skin.
    const inner = stubble ? 1 : smoothstep(0.05, 0.9, place.share)
    const lift = stubble ? 0.8 : (0.25 + random.next() * 0.45) * (0.2 + 0.8 * inner)
    let d = normalize(add(scale(flow, Math.cos(lift)), scale(root.n, Math.sin(lift))))
    const steps = long ? (alone ? 3 : 4) : alone ? 1 : 2, bend = stubble ? [0, 0, 0] : scale(cross(root.n, flow), lerp(alone ? 0.3 : 0.15, 0.12, place.below) * random.normal())
    let p: V3 = add(root.p, scale(root.n, -0.1 * mm))
    const points: number[] = [...p]
    // A moustache is trimmed at the red of the lip.
    const trim = root.p[1] > at.mouth[1] && Math.abs(root.p[0]) < Math.abs(at.mouthCorner[0]) ? at.mouth[1] + (6.5 + random.normal() * 0.8) * mm : -Infinity
    for (let k = 1; k <= steps; k++) {
      const last = p
      d = normalize(add(add(d, bend as V3), [0, -0.1 * (reach / steps / 3), 0.03]))
      p = add(p, scale(d, (reach / steps) * mm))
      field.clear(p, 0.0004)
      if (p[1] < trim && Math.abs(p[0]) < Math.abs(at.mouthCorner[0]) * 1.05) {
        points.push(...mix(last, p, clamp((last[1] - trim) / (last[1] - p[1]), 0.05, 1)))
        break
      }
      points.push(...p)
    }
    shares.push(place.share)
    const [column, width] = alone ? [Column.hair, stubble ? 0.13 : place.moustache ? 0.12 : lerp(0.085, 0.12, black)] : long ? [Column.whisker, 4.2 * Math.min(1, Math.sqrt(reach / 14))] : [Column.clipped, place.moustache ? 3 : 4.4]
    const hair: Strand = {
      points, width: (width / 2) * mm * (0.75 + random.next() * 0.5) * (alone ? 0.35 + 0.65 * (place.moustache || place.below > 0.5 ? inner : smoothstep(0.05, 0.5, place.share)) : 0.5 + 0.5 * place.share), tip: stubble ? 0.8 : alone ? 0.2 : 1,
      // A patch as bright or dark as it likes would stand out among the others by its outline.
      column, from: column === Column.clipped ? Math.max(0, 1 - (length / 40) * 1.2) : 0, random: alone ? random.next() : clamp(0.5 + 0.25 * drift(seed, root.p, 0.012, 33) + 0.3 * (random.next() - 0.5), 0, 1),
    }
    out.push(hair)
    stands.set(hair, root)
  }
  const kept = stubble ? out : together(out, shares, at.chin[1] - 0.012)
  for (const s of kept) {
    const { triangle, shares } = stands.get(s)!, way = [0, 1, 2].map((k) => shares.reduce((sum, share, c) => { const v = at.indices[triangle * 3 + c] * 3 + k; return sum + share * (shown[v] - at.positions[v]) }, 0))
    for (let i = 0; i < s.points.length; i++) s.points[i] += way[i % 3]
  }
  return kept
}

/** From this share on a place is beard and no border of it. */
const FULL = 0.7

/** Without the hairs that stand by themselves past the edge: a pen stroke on the neck, where from `low` down they need more company than on the cheek. Only where the beard runs out, by `shares`: under the chin hairs stand further apart, and asked for that much company they would leave a bare patch. */
function together(strands: Strand[], shares: number[], low: number): Strand[] {
  let left = accompanied(strands, (s, i) => (s.points[1] < low && shares[i] < FULL ? 20 : 3))
  // Down there some had only those that have gone now, and so on.
  for (let before = Infinity; left.length < before;) (before = left.length), (left = accompanied(left, (s) => (s.points[1] < low ? 3 : 0)))
  return left
}

/** Those with more than `least` within five millimetres, themselves included. */
function accompanied(strands: Strand[], least: (s: Strand, i: number) => number): Strand[] {
  const near = 5 * mm, cells = new Map<number, Strand[]>(), side = 1024
  const cell = ({ points: [x, y, z] }: Strand) => (Math.floor(x / near) * side + Math.floor(y / near)) * side + Math.floor(z / near)
  for (const s of strands) {
    const at = cell(s), here = cells.get(at)
    if (here) here.push(s)
    else cells.set(at, [s])
  }
  const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => (x * side + y) * side + z)))
  return strands.filter((s, i) => {
    const most = least(s, i), at = cell(s)
    let found = 0
    for (const by of around) for (const o of cells.get(at + by) ?? []) if (Math.hypot(o.points[0] - s.points[0], o.points[1] - s.points[1], o.points[2] - s.points[2]) < near && ++found > most) return true
    return false
  })
}
