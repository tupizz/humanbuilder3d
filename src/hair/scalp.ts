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
  /** mm of hair here */
  length(q: V3): number
  /** unit direction along the surface; `fore` for hair of the bangs */
  comb(q: V3, n: V3, fore?: boolean): V3
  /** distance from the parting line, mm, Infinity without one */
  parting(q: V3): number
  whorl: V3
  /** where it is tied */
  tie: V3
  /** hair from here belongs to the bangs */
  bangs(q: V3): boolean
}

/** In front of the ear only fine hair grows: a whole lock from there would hang by itself over the cheek, or cross the ear when it is combed back. */
export const whisker = (spec: HairSpec, q: V3) => (spec.way === 'back' || spec.cut === 'tied' ? smoothstep(-6, 2, q[2]) * smoothstep(44, 34, q[1]) : smoothstep(8, 25, q[2]) * smoothstep(spec.curl === 'curly' ? 65 : 50, 25, q[1]))

/** Where long braids and locs grow, 0 over the temple in front of the ear. Cornrows run back over it. */
export const planted = (spec: HairSpec, q: V3) => (spec.way === 'parted' ? 1 - smoothstep(-4, 6, q[2]) * smoothstep(66, 56, q[1]) : 1)

/** Share of the stubs that stand where the density of a shaved head is `v`: what is drawn and what tints the skin. */
export const shavedShare = (v: number) => v ** 1.3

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
  // Pulled away it shows where it really grows, a centimetre from the ear.
  else if (spec.cut === 'tied') (ear.ry -= 7), (ear.rz -= 7)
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
    ...(spec.cut === 'tied' ? [[104, 8], [116, -20]] : [[105, 34], [125, -8]]) as [number, number][],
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
  const inside = kept((q) => {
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
    if (d <= 0) return 0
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
    const low = spec.fade > 0 ? smoothstep(20, -5, q[1]) : 0
    // At the temples the hair gets sparse over a finger's breadth, and where the hairline has gone back it left single hairs behind.
    const ahead = smoothstep(5, 45, q[2]) * smoothstep(10, 45, q[1])
    const ramp = 11 + 11 * low + ahead * (8 * smoothstep(20, 50, Math.abs(q[0])) + 34 * back)
    let v = 0.12 * (1 - low) + (0.88 + 0.12 * low) * smoothstep(0, ramp, d)
    if (spec.crown > 0) {
      const crown = Math.hypot(q[0] / 62, (q[1] - crownCentre[1]) / 62, (q[2] - crownCentre[2]) / 75)
      v *= 1 - spec.crown * 0.96 * smoothstep(1.35, 0.65, crown)
      // With heavy loss the whole top goes and only the horseshoe stays.
      if (spec.crown > 0.55) v *= 1 - smoothstep(0.55, 0.95, spec.crown) * 0.97 * smoothstep(62, 92, q[1] + wobble(seed, q[0] / 14) * 6 + q[2] * 0.12)
    }
    if (spec.thinning > 0) v *= 1 - Math.min(0.35, spec.thinning) * 0.55 * smoothstep(3, 14, Math.abs(parting(q))) * smoothstep(55, 100, q[1]) * smoothstep(60, 15, Math.abs(q[0]))
    if (spec.cut === 'bald') v *= 0.9 * smoothstep(78, 38, q[1] + q[2] * 0.12 + 5 * wobble(seed + 7, q[0] / 12 + q[2] / 17))
    return v
  })

  /** The front of the crown, a finger or two behind the hairline, in a blunt wedge. */
  const bangs = (q: V3) => {
    if (spec.bangs === 'none' || q[2] < 20) return false
    const wide = spec.bangs === 'full' ? 58 : 44, deep = spec.bangs === 'full' ? 46 : 34
    const x = Math.abs(q[0]) + 3 * wobble(seed + 4, q[2] / 9)
    return x < wide && inside(q) + (8 * x) / wide < deep
  }

  /** mm to the side of the parting, or of the middle of the back where it has ended */
  const across = (q: V3) => {
    // The line runs back from the front towards the whorl, and is never ruled straight.
    const t = smoothstep(60, -55, q[2])
    const x = (spec.parting ?? 0) * (1 - t * 0.8) + whorl[0] * t * t * 0.5 + wobble(seed + 2, q[2] / 16) * 1.8
    return q[0] - x
  }
  const parting = (q: V3) => (spec.parting === null || q[1] < 60 || q[2] < -45 || (spec.bangs === 'full' && bangs(q)) ? Infinity : across(q))

  const length = kept((q) => {
    if (spec.cut === 'bald') return 6 + 6 * wobble(seed, q[2] / 30)
    const up = smoothstep(40, 95, q[1] + q[2] * 0.12)
    const low = spec.side + (spec.nape - spec.side) * smoothstep(-25, -60, q[2])
    let L = low + (spec.top - low) * up
    L *= 1 - spec.layers * 0.55 * smoothstep(15, 95, inside(q)) - spec.frame * 0.5 * smoothstep(10, 50, q[2])
    if (spec.fade > 0) {
      const edge = -35 + spec.fade * 75
      L *= 0.04 + 0.96 * smoothstep(edge - 25, edge + 30, q[1] + wobble(seed + 3, q[2] / 25) * 3)
    }
    // Without a fade the hair of a man still gets shorter towards the neck, or it would end there in a step.
    if (spec.male && spec.cut === 'short' && !spec.fade) L *= lerp(1, 0.12 + 0.88 * smoothstep(2, 48, inside(q)), smoothstep(10, -15, q[2]) * smoothstep(45, 15, q[1]))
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
    if (spec.cut === 'tied') d = normalize(add(normalize(sub(tie, q)), scale([0, -2, 0.6], whisker(spec, q))))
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
      if (fore) d = spec.bangs === 'full' ? [0.017 * q[0], -0.6, 1] : [side * 0.95, -0.4, 0.5]
    } else {
      // Out of the whorl in a spiral; forward on top, down at the sides and back.
      const ahead = spec.way === 'forward', away = sub(q, whorl)
      const spin = normalize(cross([0, 1, -0.6], away))
      // Brushed forward, or over to one side at the front.
      const over = ahead ? 0.2 : 0.2 + 1.1 * smoothstep(0, 75, q[2])
      const forward: V3 = [whorl[0] > 0 ? -over : over, ahead ? -0.15 : 0.35, ahead ? 1 : 0.8]
      const flank = smoothstep(95, 55, q[1])
      d = normalize(add(add(normalize(away), scale(spin, 0.45 * smoothstep(70, 20, Math.hypot(...away)))), add(scale(forward, (1 - flank) * 0.8), [0, -1.3 * flank, -0.15 * flank])))
    }
    const t = sub(d, scale(n, dot(d, n)))
    return Math.hypot(...t) < 1e-4 ? normalize(cross(n, [1, 0, 0])) : normalize(t)
  }

  return { local, world, inside, density, length, comb, parting, whorl, tie, bangs }
}
