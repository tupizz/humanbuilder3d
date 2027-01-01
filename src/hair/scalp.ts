// The maps of one scalp, in the head frame (mm, origin between the ear canals): hairline, density,
// length, parting, whorl and the direction the hair is combed or grows.
import { cross, dot, lerp, normalize, smoothstep, sub, scale, add, type V3 } from '../head/math.ts'
import type { Places } from './places.ts'
import { createRng } from '../person/rng.ts'
import type { HairSpec } from './spec.ts'

/** Smooth value noise in one variable, for edges that are never straight. */
export function wobble(seed: number, x: number): number {
  const at = (i: number) => {
    let h = Math.imul(i + Math.imul(seed, 374761393), 668265263)
    h = Math.imul(h ^ (h >>> 15), 1274126177)
    return (h ^ (h >>> 13)) / 2 ** 31
  }
  const i = Math.floor(x), f = x - i
  return at(i) + (at(i + 1) - at(i)) * f * f * (3 - 2 * f)
}

function curve(points: [number, number][], v: number): number {
  if (v <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    if (v <= b[0]) return a[1] + (b[1] - a[1]) * smoothstep(0, 1, (v - a[0]) / (b[0] - a[0]))
  }
  return points[points.length - 1][1]
}

/** The maps ask each other about one point many times over, so the last answer is kept. */
function kept(f: (q: V3) => number) {
  let x = NaN, y = NaN, z = NaN, last = 0
  return (q: V3) => {
    if (q[0] !== x || q[1] !== y || q[2] !== z) (last = f(q)), ([x, y, z] = q)
    return last
  }
}

/** The skull these maps are drawn for, mm: half breadth, top, front, back. Every other head is measured in its shares. */
const SKULL = { half: 77, top: 128, front: 97, back: 103 }

export interface Scalp {
  /** a point of the head as it would lie on that skull */
  local(p: V3): V3
  /** and back */
  world(q: V3): V3
  /** mm above the hairline; negative is bare skin */
  inside(q: V3): number
  /** 0..1 share of the full density here */
  density(q: V3): number
  /** Beside a bare crown, how close the hair here is to standing full: from 0 where only a few single hairs are left to 1, over one to three centimetres, more here and less there. 1 on every other head. */
  rim(q: V3): number
  /** mm of hair here */
  length(q: V3): number
  /** unit direction along the surface; `fore` for hair of the bangs */
  comb(q: V3, n: V3, fore?: boolean): V3
  /** distance from the parting line, mm, Infinity without one */
  parting(q: V3): number
  /** the same with a sign, and also beyond both ends of the line */
  across(q: V3): number
  /** 0 where the parting lies open to 1 at its front end, up to which it closes */
  shut(q: V3): number
  /** z on the skull where the parting ends, first in front: at the bangs or a centimetre behind the hairline */
  runs: [number, number]
  whorl: V3
  /** where it is tied */
  tie: V3
  /** 1 where tied hair starts behind the fold of the ear, 0 everywhere else */
  fold(q: V3): number
  /** how much higher the hair lies over this place than its cut has it: 1 the same */
  volume(q: V3): number
  /** the part of that at the sides and behind, -1 to 1 */
  bulge(q: V3): number
  /** hair from here belongs to the bangs */
  bangs(q: V3): boolean
}

/** 1 low at the back of tied hair, where it starts sparse and fine over a longer way than elsewhere */
export const nape = (q: V3) => smoothstep(28, 0, q[1]) * smoothstep(-10, -35, q[2])

/** In front of the ear only fine hair grows: a whole lock from there would hang by itself over the cheek, or cross the ear when it is combed back. */
export const whisker = (spec: HairSpec, q: V3) => (spec.cut === 'tied' ? smoothstep(-2, 8, q[2]) * smoothstep(42, 22, q[1]) : spec.way === 'back' ? smoothstep(-6, 2, q[2]) * smoothstep(44, 34, q[1]) : smoothstep(8, 25, q[2]) * smoothstep(spec.curl === 'curly' ? 65 : 50, 25, q[1]))

/** 1 where the hair over the forehead is left as an island before a bare crown: single hairs, no locks and no shade. */
export function island({ crown, curl }: HairSpec, q: V3): number {
  const wide = curl === 'curly' ? lerp(60, 72, smoothstep(86, 98, q[1])) : lerp(60, 76, smoothstep(65, 90, q[1]))
  return smoothstep(0, 0.15, crown) * (curl === 'curly' ? smoothstep(5, 27, q[2]) : smoothstep(-12, 10, q[2])) * smoothstep(wide, wide - 14, Math.abs(q[0]))
}

/** How far the hair of the temple goes on in front of a point, mm, at most `most`. The line runs nearly straight down there, so `inside` grows far too fast behind it. */
export function before({ inside }: Pick<Scalp, 'inside'>, q: V3, most = 60): number {
  let t = 0
  while (t < most && inside([q[0], q[1], q[2] + t]) > 0) t += 2
  return t
}

/** 1 at the edge of the temple to 0 three centimetres behind it, in short hair that is combed back: every lock runs away from there, so only cut hair covers it. */
export const temple = (spec: HairSpec, scalp: Pick<Scalp, 'inside'>, q: V3): number => (spec.cut === 'short' && spec.way === 'back' && spec.crown === 0 && Math.abs(q[0]) > 35 && q[2] > -10 ? smoothstep(35, 48, Math.abs(q[0])) * smoothstep(32, 14, before(scalp, q, 32)) : 0)

/** Where long braids and locs grow, 0 over the temple in front of the ear. Cornrows run back over it. */
export const planted = (spec: HairSpec, q: V3) => (spec.way === 'parted' ? 1 - smoothstep(-4, 6, q[2]) * smoothstep(66, 56, q[1]) : 1)

/** Share of the stubs that stand where the density of a shaved head is `v`: what is drawn and what tints the skin. */
export const shavedShare = (v: number) => v ** 1.3

/** mm along the skin for a degree round the head */
const DEGREE = 1.31
/** mm to either side of the edge of full bangs over which the hair turns from one way to the other */
const SEAM = 16

/** The whole hairline as it shows when the hair is tied back, round the ear and all, in mm above it: docs/hair-tied.md has its measures. */
function baredLine(places: Places, local: (p: V3) => V3, front: number, male: boolean, spec: HairSpec, seed: number) {
  const high = local([places.origin[0], places.ear.top, places.ear.front]), low = local([places.origin[0], places.ear.bottom, places.ear.back])
  // The root of the ear reaches a little further than the ear stands out.
  const ear = { top: high[1] + 5, front: high[2] + 5, back: low[2] + 1 }
  const side = (z: number, y: number): [number, number] => [((Math.atan2(71, z + 5) * 180) / Math.PI) * DEGREE, y]
  const foot = male ? (spec.beard === 'none' ? -8 : -30) : 2, wide = male ? 20 : 15, gone = male ? spec.recession : 0, corner = front - (male ? 2 : 9)
  const marks: [number, number][] = [
    [-20 * DEGREE, front], [0, front + 34 * gone * gone], [20 * DEGREE, front - 1 + 30 * gone * gone], [36 * DEGREE, corner + 26 * gone],
    [43 * DEGREE, 66 + 8 * gone],
    side(ear.front + wide + 20 - 8 * gone, 46), side(ear.front + wide + 4, 29), side(ear.front + wide + (male ? 2 : 0), 14), side(ear.front + (male ? wide : 9), foot),
    side(ear.front + 2, foot), side(ear.front + 2, 14), side(ear.front - 2, ear.top - 11), side((ear.front + ear.back) / 2, ear.top - 4), side(ear.back + 1, ear.top - 12), side(ear.back - 3, 5),
    [115 * DEGREE, -13], [124 * DEGREE, -29], [136 * DEGREE, -42], [151 * DEGREE, -51], [167 * DEGREE, -54], [180 * DEGREE, -53], [193 * DEGREE, -54],
  ]
  const line: [number, number][] = [], steps = 6
  for (let i = 1; i < marks.length - 2; i++) for (let k = 0; k < steps; k++) {
    const t = k / steps, [a, b, c, d] = [marks[i - 1], marks[i], marks[i + 1], marks[i + 2]]
    line.push([0, 1].map((j) => b[j] + (t / 2) * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])))) as [number, number])
  }
  line.push(marks[marks.length - 2])
  // Looked up for every root that is tried, so it is worked out once on a grid for each half of the head.
  const cell = 1.5, across = 160, rows = 150, bottom = -90
  const maps = [0, 57].map((hand) => Float32Array.from({ length: across * rows }, (_, n) => {
    const x = (n % across) * cell, y = bottom + Math.floor(n / across) * cell
    let near = Infinity, at = 0, over = 0, long = 0
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, l = Math.hypot(dx, dy)
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l))), far = (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2
      if (far < near) (near = far), (at = long + t * l)
      if (ax > x !== line[i][0] > x && ay + ((x - ax) / dx) * dy > y) over++
      long += l
    }
    near = Math.sqrt(near)
    // Small clusters with gaps between them, on one to three gentle bays; close to the ear there is no room for either.
    const uneven = (wobble(seed, at / 26 + hand) * 2.4 + wobble(seed + 1, at / 6.5 + hand) * 2.2) * (1 - 0.7 * smoothstep(12, 2, y - 4) * smoothstep(60, 75, x)) * smoothstep(40, 15, near)
    return (over % 2 ? -near : near) - uneven
  }))
  const fold = (q: V3) => smoothstep(ear.back - 14, ear.back, q[2]) * smoothstep(ear.front + 8, ear.front - 4, q[2]) * smoothstep(-10, 12, q[1]) * smoothstep(ear.top + 24, ear.top + 14, q[1]) * smoothstep(50, 62, Math.abs(q[0]))
  const inside = (q: V3) => {
    const x = ((Math.atan2(Math.abs(q[0]), q[2] + 5) * 180) / Math.PI) * DEGREE, map = maps[q[0] < 0 ? 1 : 0]
    const u = Math.min(across - 1.001, x / cell), v = Math.max(0, Math.min(rows - 1.001, (q[1] - bottom) / cell)), i = Math.floor(u), j = Math.floor(v), n = j * across + i
    const far = lerp(lerp(map[n], map[n + 1], u - i), lerp(map[n + across], map[n + across + 1], u - i), v - j)
    // Behind the fold of the ear the hair starts all at once.
    const d = far > 0 ? far * (1 + 1.5 * fold(q) * smoothstep(30, 12, far)) : far
    // Over the forehead the skull turns away, and most of the way from the hairline is backwards.
    const turn = x / DEGREE * (Math.PI / 180), edge = 1 / Math.hypot(Math.sin(turn) / SKULL.half, Math.cos(turn) / (SKULL.front - 5))
    return d > 0 ? Math.hypot(d, Math.max(0, edge - Math.hypot(q[0], q[2] + 5)) * smoothstep(0, 25, d) * smoothstep(-10, 30, q[2])) : d
  }
  return { ear, inside, fold }
}

export function scalpOf(places: Places, spec: HairSpec, seed: number): Scalp {
  const random = createRng(seed, 'hair.scalp')
  const [ox, oy, oz] = places.origin
  const { half, top, front: ahead, back: behind } = places.skull
  const local = (p: V3): V3 => [((p[0] - ox) * SKULL.half) / half, ((p[1] - oy) * SKULL.top) / top, p[2] > oz ? ((p[2] - oz) * SKULL.front) / ahead : ((p[2] - oz) * SKULL.back) / behind]
  const world = (q: V3): V3 => [ox + (q[0] * half) / SKULL.half, oy + (q[1] * top) / SKULL.top, oz + (q[2] > 0 ? (q[2] * ahead) / SKULL.front : (q[2] * behind) / SKULL.back)]
  const tr = local(places.hairline)[1]
  const high = local([ox, places.ear.top, places.ear.front]), low = local([ox, places.ear.bottom, places.ear.back])
  const ear = { y: (high[1] + low[1]) / 2, z: (high[2] + low[2]) / 2, ry: (high[1] - low[1]) / 2 + 9, rz: (high[2] - low[2]) / 2 + 10 }
  // The short hair of a woman closes round the ear, that of a man is cut free of it.
  if (!spec.male && spec.cut === 'short') (ear.ry -= 6), (ear.rz -= 5)
  // Nothing hangs over the edge of clipped hair, so it comes closer.
  else if (spec.cut === 'shaved') (ear.ry -= 6), (ear.rz -= 6)
  else if (spec.male && spec.cut === 'short') (ear.ry -= 3), (ear.rz -= 3)
  // Coils stand out over the ear and hide where they start.
  else if (spec.curl === 'coily' && spec.cut !== 'braids' && spec.cut !== 'locs') (ear.ry -= 7), (ear.rz -= 6)

  // A shaved head hides how far the hair went back.
  const shaved = spec.cut === 'shaved', back = spec.recession * (shaved ? 0.4 : 1)
  const male = spec.male && spec.adult > 0.5
  // Height of the hairline by the angle round the head: 0 front, 180 nape.
  const front = tr - 5 + (male ? 0 : -4) + random.normal() * 3
  const temple = male ? 4 + 26 * back : -5
  // With no hair to hang over it the whole line of the skin shows: back over the corners, forward again at the temple, down in front of the ear.
  const line: [number, number][] = shaved ? [
    [0, front + back * back * 34],
    [16, front - 2 + back * back * 34],
    [32, front - 6 + 30 * back],
    [43, front - 30 + 14 * back],
    [52, 44],
    [60, 28],
    [70, 6],
    [77, 0],
    [84, 24],
    [105, 24],
    [125, -20],
    [145, -34],
    [180, -40 + random.normal() * 4],
  ] : [
    [0, front + back * back * 34],
    [20, front - 1 + back * back * 26],
    [38, front + (male ? temple : -9)],
    // Between braids the skin shows the line itself, and it slopes down to the ear without a corner.
    ...(spec.cut === 'braids' && spec.way === 'back' ? [[50, front - 28], [60, 44], [68, 18], [76, 2]] : [[52, front - (male ? 24 - 8 * back : 31)], [63, male ? 22 : 24], [70, male ? -8 : 8], [76, male ? -12 : 0]]) as [number, number][],
    [82, 24],
    [105, 34],
    [125, -8],
    [145, -34],
    [180, -40 + random.normal() * 4],
  ]
  // Looked up for every root that is tried, so once for each half degree.
  const height = Float32Array.from({ length: 367 }, (_, i) => curve(line, i / 2))
  /** the same line as points on the skull */
  const border = Array.from({ length: 61 }, (_, i): V3 => {
    const turn = (i * Math.PI) / 60, y = height[i * 6], r = y > 0 ? Math.sqrt(Math.max(0, 1 - (y / SKULL.top) ** 2)) : 1
    return [Math.sin(turn) * SKULL.half * r, y, Math.cos(turn) * (i < 30 ? SKULL.front : SKULL.back) * r]
  })
  const phase = random.range(0, 100)
  /** mm from the bare skin round the ear */
  const earGap = (q: V3) => (Math.abs(q[0]) > 55 ? (Math.hypot((q[2] - ear.z) / ear.rz, (q[1] - ear.y) / ear.ry) - 1) * Math.min(ear.rz, ear.ry) : Infinity)
  const bared = spec.cut === 'tied' ? baredLine(places, local, front, male, spec, seed) : undefined
  const inside = kept((q) => {
    if (bared) return bared.inside(q)
    const angle = (Math.atan2(Math.abs(q[0]), q[2] + 5) * 180) / Math.PI
    const side = q[0] < 0 ? 57 : 0
    const ragged = (wobble(seed, angle / 9 + side + phase) * 3.6 + wobble(seed + 1, angle / 2.6 + side) * 1.8 + wobble(seed + 2, angle / 0.9 + side) * 0.9) * (spec.cut === 'shaved' ? 0.4 : 1)
    // The line climbs steeply at the temples, where the way straight down to it is far longer than the way across.
    const mm = (Math.hypot(q[0], q[2] + 5) * Math.PI) / 180, at = Math.round(angle * 2), slope = (height[Math.min(366, at + 6)] - height[Math.max(0, at - 6)]) / 6 / Math.max(mm, 1) * smoothstep(-5, 20, q[1]) * smoothstep(0, 15, q[2])
    // Only near the line, though: higher up it would leave a bare stripe from the temple to the crown.
    const high = q[1] - height[at], near = 1 / Math.sqrt(1 + slope * slope)
    const d = high * (near + (1 - near) * smoothstep(12, 45, high)) - ragged
    // Over the forehead the skull turns away, and most of the way from the hairline is backwards.
    const turn = (angle * Math.PI) / 180, edge = 1 / Math.hypot(Math.sin(turn) / SKULL.half, Math.cos(turn) / (SKULL.front - 5))
    const back = d > 0 ? Math.max(0, edge - Math.hypot(q[0], q[2] + 5)) * smoothstep(0, 25, d) * smoothstep(-10, 30, q[2]) : 0
    return Math.min(back ? Math.hypot(d, back) : d, earGap(q))
  })

  const whorl: V3 = [(random.next() < 0.5 ? -1 : 1) * random.range(5, 25), random.range(105, 120), random.range(-75, -60)]
  const crownCentre: V3 = [0, 125, -55]
  const density = kept((q) => {
    const d = inside(q)
    if (d <= (bared ? -2 : 0)) return 0
    if (spec.cut === 'shaved') {
      // Nothing hides the skin here, so it thins out evenly over two centimetres and a half, by the true way to the line.
      let near = Infinity
      for (const l of border) near = Math.min(near, (Math.abs(q[0]) - l[0]) ** 2 + (q[1] - l[1]) ** 2 + (q[2] - l[2]) ** 2)
      // In front of the ear there is no room for that.
      const wide = 26 - 13 * smoothstep(45, 25, q[1]) * smoothstep(0, 15, q[2])
      const uneven = 4 * wobble(seed + 5, (q[0] + q[1] + q[2]) / 9) + 1.6 * wobble(seed + 6, (q[0] - q[1] + q[2]) / 3.5)
      return Math.min(1, Math.max(0, Math.min(Math.sqrt(near) + (uneven * wide) / 26 * smoothstep(0, 6, near), 2 * d, 4 * earGap(q)) / wide))
    }
    // Clipped hair has no edge: it thins out over two centimetres of nape and sideburn.
    if (bared) return smoothstep(-2, 9 + 6 * smoothstep(10, -20, q[1]) + 30 * back * smoothstep(5, 45, q[2]) * smoothstep(10, 45, q[1]), d) * (spec.crown > 0 ? 1 - spec.crown * 0.96 * smoothstep(1.35, 0.65, Math.hypot(q[0] / 62, (q[1] - crownCentre[1]) / 62, (q[2] - crownCentre[2]) / 75)) : 1)
    const low = spec.fade > 0 ? smoothstep(20, -5, q[1]) : 0
    // At the temples the hair gets sparse over a finger's breadth, and where the hairline has gone back it left single hairs behind.
    const ahead = smoothstep(5, 45, q[2]) * smoothstep(10, 45, q[1])
    const ramp = 11 + 11 * low + ahead * (8 * smoothstep(20, 50, Math.abs(q[0])) + 34 * back)
    let v = 0.12 * (1 - low) + (0.88 + 0.12 * low) * smoothstep(0, ramp, d)
    if (spec.crown > 0) {
      // Its edge runs in and out by a finger or two, and nowhere at the same pace.
      const uneven = 0.13 * wobble(seed + 8, (q[0] + 0.6 * q[1]) / 21) + 0.07 * wobble(seed + 9, (q[2] - q[1]) / 8 + q[0] / 11)
      const crown = Math.hypot(q[0] / 62, (q[1] - crownCentre[1]) / 62, (q[2] - crownCentre[2]) / 75) + uneven
      v *= 1 - spec.crown * 0.96 * smoothstep(1.5, 0.6, crown)
      // With heavy loss the whole top goes and only the horseshoe stays.
      if (spec.crown > 0.55) v *= 1 - smoothstep(0.55, 0.95, spec.crown) * 0.97 * smoothstep(48, 96, q[1] + wobble(seed, q[0] / 14) * 7 - uneven * 40 + q[2] * 0.12)
    }
    if (spec.thinning > 0) v *= 1 - Math.min(0.35, spec.thinning) * 0.55 * smoothstep(3, 14, Math.abs(parting(q))) * smoothstep(55, 100, q[1]) * smoothstep(60, 15, Math.abs(q[0]))
    if (spec.cut === 'bald') v *= 0.9 * smoothstep(78, 38, q[1] + q[2] * 0.12 + 5 * wobble(seed + 7, q[0] / 12 + q[2] / 17))
    return v
  })

  const rim = kept((q) => (spec.crown > 0 ? smoothstep(1 - 0.96 * spec.crown * (0.62 - 0.26 * wobble(seed + 10, (q[2] - 0.8 * q[0]) / 17) - 0.1 * wobble(seed + 11, (q[0] + q[1] + q[2]) / 7)), 1, density(q)) : 1))

  /** The front of the crown, a finger or two behind the hairline, in a blunt wedge. */
  const bangs = (q: V3) => spec.bangs !== 'none' && q[2] >= 20 && within(q) > 0
  /** mm from the edge of the bangs, inwards */
  const within = (q: V3) => {
    const wide = spec.bangs === 'full' ? 58 : 44, deep = spec.bangs === 'full' ? 46 : 34
    const x = Math.abs(q[0]) + 3 * wobble(seed + 4, q[2] / 9)
    return Math.min(wide - x, deep - inside(q) - (8 * x) / wide)
  }

  /** mm to the side of the parting, or of the middle of the back where it has ended */
  const across = (q: V3) => {
    // The line runs back from the front towards the whorl, and is never ruled straight.
    const t = smoothstep(60, -55, q[2])
    const x = (spec.parting ?? 0) * (1 - t * 0.8) + whorl[0] * t * t * 0.5 + wobble(seed + 2, q[2] / 16) * 1.8
    return q[0] - x - spec.slant * t
  }
  const parting = (q: V3) => (spec.parting === null || q[1] < 60 || q[2] < -45 || (spec.bangs === 'full' && bangs(q)) ? Infinity : across(q))
  const runs: [number, number] = [SKULL.front, -45]
  if (spec.parting !== null) for (; runs[0] > 0; runs[0]--) {
    const z = runs[0], x = -across([0, 0, z]), q: V3 = [x, SKULL.top * Math.sqrt(Math.max(0, 1 - (x / SKULL.half) ** 2 - (z / SKULL.front) ** 2)), z]
    if (spec.bangs === 'full' ? inside(q) > 0 && !bangs(q) : inside(q) > 12) break
  }
  // Three centimetres to close in: a line that keeps its width to the end leaves a spot of skin the size of a nail there. Counted along the line, for on top of the head `inside` falls once more.
  const shut = (q: V3) => (spec.parting === null ? 0 : smoothstep(27, 1, runs[0] - q[2]))

  const { volumeTop, volumeSides, volumeBack } = spec.own
  // Hair of the crown goes on over the sides, and what was added to it up there is taken off again on the way.
  const TOP_ONLY = 0.1
  const bulge = (q: V3) => {
    if (!volumeTop && !volumeSides && !volumeBack) return 0
    const rear = smoothstep(-15, -60, q[2])
    return (1 - smoothstep(62, 98, q[1])) * (volumeBack * rear + volumeSides * (1 - rear) - TOP_ONLY * volumeTop)
  }
  const volume = (q: V3) => {
    if (!volumeTop && !volumeSides && !volumeBack) return 1
    return 1 + 0.55 * (volumeTop * smoothstep(62, 98, q[1]) + bulge(q))
  }

  const length = kept((q) => {
    if (spec.cut === 'bald') return 6 + 6 * wobble(seed, q[2] / 30)
    // Were short hair to get shorter as fast as the head goes down, locks from every height would end on one line, like a lid.
    const slow = spec.cut === 'short' && spec.top > spec.side, high = q[1] + q[2] * 0.12
    const up = slow ? smoothstep(20, 108, high + 7 * wobble(seed + 5, q[0] / 13 + q[2] / 17)) : smoothstep(40, 95, high)
    const low = spec.side + (spec.nape - spec.side) * smoothstep(-25, -60, q[2])
    let L = low + (spec.top - low) * up
    L *= 1 - spec.layers * 0.55 * smoothstep(15, 95, inside(q)) - spec.frame * 0.5 * smoothstep(10, 50, q[2])
    if (spec.fade > 0) {
      const edge = -35 + spec.fade * 75
      // No clipper leaves a line round the head: it goes up a little further here than there.
      L *= 0.1 + 0.9 * smoothstep(edge - 58, edge + 36, q[1] + wobble(seed + 3, q[2] / 25 + q[0] / 19) * 4)
    }
    // Without a fade the hair of a man still gets shorter towards the neck, or it would end there in a step.
    if (spec.male && spec.cut === 'short' && !spec.fade) L *= lerp(1, 0.12 + 0.88 * smoothstep(2, 48, inside(q)), smoothstep(10, -15, q[2]) * smoothstep(45, 15, q[1]))
    // What is left on a bare crown stays finer and shorter the further in it stands.
    if (spec.crown > 0) L *= lerp(1, 0.3 + 0.7 * smoothstep(0.05, 0.8, density(q)), smoothstep(40, 70, q[1]))
    // Sideburns and nape of a short cut are shorter still.
    if (spec.side < 60 && spec.cut !== 'shaved') {
      if (spec.nape === spec.side) L *= 0.55 + 0.45 * smoothstep(-30, 25, q[1])
      if (spec.male) L *= 0.35 + 0.65 * smoothstep(0, 16, earGap(q))
      else L *= 1 - 0.5 * whisker(spec, q)
    }
    const burns = spec.cut === 'tied' || (spec.way === 'back' && spec.side > 40) ? smoothstep(0, 0.3, whisker(spec, q)) : 0
    return burns ? L + (Math.min(L, 7) - L) * burns : L
  })

  const tie: V3 = spec.tie ? [0, ...spec.tie] : [0, 40, -122]
  const comb = (q: V3, n: V3, fore = false): V3 => {
    let d: V3
    if (spec.cut === 'tied') {
      const burns = whisker(spec, q), back = normalize(sub(tie, q)), ear = bared!.ear
      d = add(scale(back, 1 - burns), scale([0, -1, -0.3], burns))
      // Over the ear the hair stands across its edge, away from the ear, and turns back from there.
      const away: V3 = [0, q[1] - ear.top + 26, q[2] - (ear.front + ear.back) / 2], round = smoothstep(16, 2, inside(q)) * smoothstep(ear.back - 14, ear.back + 4, q[2]) * smoothstep(-5, 15, q[1]) * smoothstep(50, 62, Math.abs(q[0])) * smoothstep(ear.front + 8, ear.front - 6, q[2])
      d = add(d, scale(normalize(away), 1.3 * round))
    }
    else if (spec.way === 'back') {
      // Up from the forehead, over the head and down behind it; at the sides past the top of the ear.
      d = [0.004 * q[0], -0.12 - 1.1 * smoothstep(-20, -75, q[2]) - 0.35 * smoothstep(70, 20, q[1]), -1]
      // Sideburns grow down in front of the ear.
      const burns = spec.side > 40 ? whisker(spec, q) : 0
      d = [d[0], d[1] - 2 * burns, d[2] + 0.9 * burns]
    } else if (spec.way === 'parted') {
      // Sharp along the parting; behind its end the two sides flow back together.
      const soft = 0.5 + 45 * smoothstep(-5, -50, q[2])
      const side = smoothstep(-soft, soft, across(q)) * 2 - 1
      const sweep = smoothstep(-30, 50, q[2])
      d = [side * (0.18 + 1.0 * sweep), -0.55, -0.35 - 0.55 * sweep]
      // Beside bangs the hair of the temple falls straight down and closes the gap to them.
      const down = spec.bangs === 'none' ? 0 : 0.85 * smoothstep(5, 30, q[2]) * smoothstep(38, 52, Math.abs(q[0])) * smoothstep(100, 80, q[1])
      if (down) d = [d[0] * (1 - down) + side * 0.15 * down, d[1] - down, d[2] * (1 - down) + (spec.bangs === 'full' ? 0.5 : 0.12) * down]
      // Full bangs and the hair beside them turn into each other, or they would shine apart along a line.
      if (spec.bangs === 'full') {
        const turn = smoothstep(-SEAM, SEAM, within(q)) * smoothstep(0, 20, q[2]), ahead = fore ? Math.max(0.5, turn) : Math.min(0.5, turn)
        d = add(scale(normalize(d), 1 - ahead), scale(normalize([0.017 * q[0], -0.6, 1]), ahead))
      } else if (fore) d = [side * 0.95, -0.4, 0.5]
    } else {
      // Out of the whorl in a spiral; forward on top, down at the sides and back.
      const ahead = spec.way === 'forward', away = sub(q, whorl)
      const spin = normalize(cross([0, 1, -0.6], away))
      // Brushed forward, or over to one side at the front.
      const over = ahead ? 0.2 : 0.2 + 1.1 * smoothstep(0, 75, q[2])
      const forward: V3 = [whorl[0] > 0 ? -over : over, ahead ? -0.15 : 0.35, ahead ? 1 : 0.8]
      const front = smoothstep(0, 30, q[2]), flank = smoothstep(95 + 10 * front, 55 - 25 * front, q[1])
      d = normalize(add(add(normalize(away), scale(spin, 0.45 * smoothstep(70, 20, Math.hypot(...away)))), add(scale(forward, (1 - flank) * 0.8), [0, -1.3 * flank, -0.15 * flank])))
    }
    const t = sub(d, scale(n, dot(d, n)))
    return Math.hypot(...t) < 1e-4 ? normalize(cross(n, [1, 0, 0])) : normalize(t)
  }

  return { local, world, inside, density, rim, length, volume, bulge, comb, parting, across, shut, runs, whorl, tie, bangs, fold: bared ? bared.fold : () => 0 }
}
