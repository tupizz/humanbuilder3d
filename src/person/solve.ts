/**
 * The person's record to the numbers of the learned body. Bones come out in closed form; then a fixed count of
 * Newton steps walks from the seed's own body to the nearest one with the tape sizes, the volume and the stature asked.
 */
import { bone } from '../body/skeleton.ts'
import { female, male, type Measure } from './anthropometry.ts'
import { BODY_TABLE } from './bodyTable.ts'
import { clamp, mix, weightOf, type Person } from './person.ts'
import { patternAdds } from './pattern.ts'
import { bendOf, carried, type Bend } from './posture.ts'
import { createRng } from './rng.ts'
import { targets, usualFat, type Measures } from './targets.ts'
import type { Vec3 } from './vec.ts'
import { byAge, PULL, YEARS, YEARS_SHOW } from './years.ts'

export interface Solution {
  /** 1, then what each column of the data is worth: body, face, sizes */
  numbers: Float64Array
  /** metres per unit of the model */
  scale: number
  height: number
  /** in units of the model, taken off so that the soles stand on the floor and the ankles over the origin */
  floor: number
  ankle: number
  /** height of the line between shirt and shorts, metres */
  waistband: number
  /** how the back is bent, in units of the model; absent when it is as the model has it */
  bend?: Bend
}

const read = (text: string) => new Float32Array(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer)
const T = BODY_TABLE, C = T.columns, BODY = 20, FACE = 21, S = T.sizes
/** places of the sizes among the numbers */
const SPINE = S, NECK = S + 1, SHOULDER = S + 2, UPPER = S + 3, LOWER = S + 4, HIP = S + 5, THIGH = S + 6, CALF = S + 7, FOOT = S + 9, HANDS = S + 10, FINGERS = S + 11

const BONE = { shoulder: bone('upperarm_l'), elbow: bone('lowerarm_l'), wrist: bone('hand_l'), hip: bone('thigh_l'), knee: bone('calf_l'), ankle: bone('foot_l') }
const FORM = T.forms, FIRST = Math.min(...Object.values(FORM))
const bones = read(T.bones), BONE_COLUMNS = FIRST - S + 1
/** What the product of three numbers adds to the volume, each three once, in the order i <= j <= k. */
const cubic = Float64Array.from(read(T.volume))
for (let i = 0, o = 0; i < C; i++) for (let j = i; j < C; j++) for (let k = j; k < C; k++, o++) cubic[o] *= i === k ? 1 : i === j || j === k ? 3 : 6

type Ring = keyof typeof T.rings
type Point = keyof typeof T.points
const RINGS = Object.fromEntries(Object.entries(T.rings).map(([name, text]) => [name, read(text)])) as Record<Ring, Float32Array>
const POINTS = Object.fromEntries(Object.entries(T.points).map(([name, text]) => [name, read(text)])) as Record<Point, Float32Array>
const CROWN = T.crown.map(read), SOLE = T.sole.map(read), SEAT = T.seat.map(read)

const along = (row: Float32Array, axis: number, x: ArrayLike<number>) => {
  let sum = 0
  for (let c = 0; c < C; c++) sum += x[c] * row[c * 3 + axis]
  return sum
}
const most = (rows: Float32Array[], sign: 1 | -1, x: ArrayLike<number>) => rows.reduce((a, b) => (sign * along(b, 1, x) > sign * along(a, 1, x) ? b : a))

export const point = (name: Point, x: ArrayLike<number>): Vec3 => [along(POINTS[name], 0, x), along(POINTS[name], 1, x), along(POINTS[name], 2, x)]

/** Rest place of the bone with this number, in units of the model. */
export function bonePlace(index: number, x: ArrayLike<number>): Vec3 {
  const at = (k: number) => {
    let sum = bones[index * BONE_COLUMNS * 3 + k]
    for (let c = 1; c < BONE_COLUMNS; c++) sum += x[S + c - 1] * bones[(index * BONE_COLUMNS + c) * 3 + k]
    return sum
  }
  return [at(0), at(1), at(2)]
}

/** The volume, and how it changes with every number. */
export function volume(x: Float64Array, slope: Float64Array): number {
  slope.fill(0)
  let sum = 0
  for (let i = 0, o = 0; i < C; i++) for (let j = i; j < C; j++) {
    const both = x[i] * x[j]
    let inner = 0
    for (let k = j; k < C; k++, o++) {
      inner += cubic[o] * x[k]
      slope[k] += cubic[o] * both
    }
    slope[i] += inner * x[j]
    slope[j] += inner * x[i]
    sum += inner * both
  }
  return sum
}

const px = new Float64Array(400), py = new Float64Array(400), hull = new Uint16Array(400)
/** the points of each ring from left to right, as the last person had them: the next one is almost in order */
const ORDER = Object.fromEntries(Object.entries(RINGS).map(([name, u]) => [name, Uint16Array.from({ length: u.length / (C * 2) }, (_, i) => i)])) as Record<Ring, Uint16Array>
/** Tape around a ring, how wide the ring is along both its axes and, if asked, how the tape and the width change with every number. */
export function tape(name: Ring, x: Float64Array, slope?: Float64Array, widening?: Float64Array, deepening?: Float64Array): { girth: number; wide: number; deep: number } {
  const u = RINGS[name], count = u.length / (C * 2)
  for (let i = 0, o = 0; i < count; i++) {
    let a = 0, b = 0
    for (let c = 0; c < C; c++, o += 2) (a += x[c] * u[o]), (b += x[c] * u[o + 1])
    px[i] = a
    py[i] = b
  }
  const order = ORDER[name]
  for (let n = 1; n < count; n++) {
    const i = order[n]
    let at = n
    for (; at && (px[order[at - 1]] > px[i] || (px[order[at - 1]] === px[i] && (py[order[at - 1]] > py[i] || (py[order[at - 1]] === py[i] && order[at - 1] > i)))); at--) order[at] = order[at - 1]
    order[at] = i
  }
  let long = 0
  for (const way of [1, -1]) {
    const from = long
    for (let n = 0; n < count; n++) {
      const i = order[way > 0 ? n : count - 1 - n]
      while (long > from + 1) {
        const a = hull[long - 2], b = hull[long - 1]
        if ((px[b] - px[a]) * (py[i] - py[a]) - (py[b] - py[a]) * (px[i] - px[a]) > 0) break
        long--
      }
      hull[long++] = i
    }
    long--
  }
  let girth = 0, low = 0, high = 0
  for (let q = 0; q < long; q++) {
    const i = hull[q], j = hull[(q + 1) % long], dx = px[j] - px[i], dy = py[j] - py[i], length = Math.hypot(dx, dy)
    girth += length
    if (q === 0 || py[i] < py[low]) low = i
    if (q === 0 || py[i] > py[high]) high = i
    if (slope && length > 1e-12) for (let c = 0, a = i * C * 2, b = j * C * 2; c < C; c++, a += 2, b += 2) slope[c] += (dx * (u[b] - u[a]) + dy * (u[b + 1] - u[a + 1])) / length
  }
  const first = order[0], last = order[count - 1]
  if (widening) for (let c = 0; c < C; c++) widening[c] = u[(last * C + c) * 2] - u[(first * C + c) * 2]
  if (deepening) for (let c = 0; c < C; c++) deepening[c] = u[(high * C + c) * 2 + 1] - u[(low * C + c) * 2 + 1]
  return { girth, wide: px[last] - px[first], deep: py[high] - py[low] }
}

/**
 * What the tape should say: ring, the survey's name for it, what the flexed or lower tape of the survey adds, and how
 * tightly it holds, 1 being the spread that real people of one height and weight have.
 */
const ASK: [Exclude<Ring, 'neck' | 'flank' | 'palm'>, 'chestcircumference' | 'waistcircumference' | 'buttockcircumference' | 'thighcircumference' | 'lowerthighcircumference' | 'calfcircumference' | 'bicepscircumferenceflexed' | 'forearmcircumferenceflexed' | 'wristcircumference' | 'anklecircumference', number, number][] = [
  ['chest', 'chestcircumference', 1, 0.52],
  ['waist', 'waistcircumference', 1, 0.26],
  ['seat', 'buttockcircumference', 1, 0.45],
  ['thigh', 'thighcircumference', 0.965, 0.85],
  ['lowerThigh', 'lowerthighcircumference', 1, 1],
  ['calf', 'calfcircumference', 0.97, 1],
  ['upperArm', 'bicepscircumferenceflexed', 0.95, 0.4],
  ['forearm', 'forearmcircumferenceflexed', 0.92, 0.5],
  ['wrist', 'wristcircumference', 1, 1.5],
  ['ankle', 'anklecircumference', 1, 1.5],
]
/** how tightly breadths, depths, heights and the line of the front hold, metres */
const GIVE = { breadth: 0.006, depth: 0.004, seat: 0.006, front: 0.008, ribs: 0.008, shoulder: 0.008 }
/** the arm hangs 7 degrees out, so the deltoid stands this much further out than the joint and the flesh beside it; and the least flesh there */
const HANG = 0.01, LEAN = 0.036
/** the survey measures the hand from the crease of the wrist, this far above the joint, metres */
const CREASE = 0.009
/** half the distance between the thighs under which they close up, metres */
const TOUCH = 0.012
/** how far under the navel the waistband lies, a share of the stature */
const BAND = 0.015
/** how much wider and deeper the body is close by than at its tapes, metres */
const HIP_BELOW = 0.016, WAIST_BELOW = 0.005, FURROW = 0.006
/** the waist leaves what this height and weight usually carry by no more than this, metres */
const SOFT = 0.16

/** what a kilo of muscle in the place of a kilo of fat adds to the tape, metres */
const PER_KILO: Partial<Record<Ring, number>> = { chest: 0.0035, upperArm: 0.002, forearm: 0.001, calf: 0.001 }

/** the years on each ring; low on the thigh there is less to lose */
const AGED: Partial<Record<Ring, (p: Person) => number>> = { chest: YEARS.chest, waist: YEARS.waist, seat: YEARS.seat, thigh: YEARS.thigh, lowerThigh: (p) => YEARS.thigh(p) * 0.6, calf: YEARS.calf, upperArm: YEARS.upperArm }

/** how far past its size each ring is pulled */
const PULLED: typeof AGED = { waist: PULL.waist, seat: PULL.seat, thigh: PULL.thigh, lowerThigh: (p) => PULL.thigh(p) * 0.6 }

export function askedSizes(p: Person): { ring: Ring; want: number; give: number }[] {
  const weight = weightOf(p), root = Math.sqrt(weight / p.height), extraKg = (p.fat - usualFat(weight / p.height ** 2, p.sex)) * weight, pattern = 0.5 - mix(0.25, 0.75, p.sex)
  return ASK.map(([ring, name, factor, tight]) => {
    const size = (m: Measure) => m.fit[0] + m.fit[1] * p.height + (m.fit[2] ?? 0) * root
    let want = mix(size(female[name]), size(male[name]), p.sex) * factor
    // a kilo of muscle that becomes fat at the same weight adds 1.4 cm there
    // and the leanest of the survey are never slimmer than the share of their height
    if (ring === 'waist') want = Math.max(want + SOFT * Math.tanh((extraKg * 0.014 + pattern * 0.14) / SOFT) + patternAdds(p, 'waist'), p.height * mix(0.411, 0.4, p.sex))
    if (ring === 'seat') want -= pattern * 0.08
    if (ring !== 'waist') want += patternAdds(p, ring)
    want += Math.max(0, -extraKg) * (PER_KILO[ring] ?? 0)
    want += AGED[ring]?.(p) ?? 0
    return { ring, want, give: mix(female[name].res, male[name].res, p.sex) * tight }
  })
}
const chestDepth = (p: Person) => {
  const root = Math.sqrt(weightOf(p) / p.height), size = (m: Measure) => m.fit[0] + m.fit[1] * p.height + (m.fit[2] ?? 0) * root
  return mix(size(female.chestdepth), size(male.chestdepth), p.sex) + YEARS.chestDepth(p) + patternAdds(p, 'chestDeep')
}

/** The second number is what most tells a woman's body from a man's: the seed leaves its middle only a little. */
const SEX = 2, SEX_SPREAD = 0.2, WOMAN = 1.2, MAN = -1
/** What the tapes may change: the body of the model, then the shapes of our own with how far each may go. */
const LOOSE: Record<keyof typeof FORM, number> = { seat: 0.5, waist: 0.2, ribs: 0.015, belly: 0.02, bust: 0.012, arm: 0.01, shoulder: 0.01, flank: 0.018, hip: 0.008, back: 0.005, square: 0.012, droop: 0, knee: 0, thigh: 0, hand: 0, handTaper: 0, handHeel: 0, knuckles: 0, flesh: 0, relief: 0, throat: 0, muscle: 0, chest: 0, cut: 0, hang: 0, bow: 0, calfUp: 0, calfBack: 0, thighFront: 0, kneeFore: 0, soft: 0, years: 0, fall: 0 }
const FREE = [...Array.from({ length: BODY }, (_, i) => i + 1), ...Object.values(FORM).filter((_, i) => Object.values(LOOSE)[i])]
const freedom = (c: number) => (c >= FIRST ? Object.values(LOOSE)[c - FIRST] : c === SEX ? SEX_SPREAD : c > 3 ? 0.5 : 1)

/** How far the soft weighted middle of the places furthest back is under the height asked, and how that height changes. */
function seatHeight(x: Float64Array, slope: Float64Array, want: number): number {
  const back = SEAT.map((row) => along(row, 2, x)), far = Math.min(...back), w = back.map((z) => Math.exp((far - z) / 0.002)), all = w.reduce((a, b) => a + b, 0)
  const y = SEAT.map((row) => along(row, 1, x)), middle = y.reduce((sum, v, i) => sum + v * w[i], 0) / all, sole = most(SOLE, -1, x)
  for (let c = 0; c < C; c++) slope[c] = SEAT.reduce((sum, row, i) => sum + w[i] * (row[c * 3 + 1] - ((y[i] - middle) / 0.002) * row[c * 3 + 2]), 0) / all - sole[c * 3 + 1]
  return want - (middle - along(sole, 1, x))
}

/** How far the front between ribs and navel leaves the straight line, metres: hollow in lean people, never a ball. */
const tummy = (asked: Measures) => clamp((asked.bmi - 25) * 0.001, -0.002, 0.006)

function bodyOfSeed(p: Person, x: Float64Array): void {
  const rng = createRng(p.seed, 'body-shape')
  for (let c = 1; c <= BODY; c++) x[c] = clamp(rng.normal(), -2.5, 2.5) * (c === SEX ? SEX_SPREAD : 1)
  // the first is plain size, which the weight decides
  x[1] = 0
  x[3] *= 0.5
  x[SEX] += mix(WOMAN, MAN, p.sex)
  x[FORM.droop] = (1 - p.sex) * clamp(0.012 * rng.normal() + 0.04 * (p.fat - 0.3), -0.02, 0.025)
  const lean = mix(0.3, 0.2, p.sex) - p.fat
  // fat softens the cap of the knee
  x[FORM.knee] = clamp(lean, -0.12, 0.08) * 5 + 0.12 * rng.normal()
  // a lean hand shows its knuckles and cords, a heavy one thick fingers
  x[FORM.knuckles] = clamp(lean * 6 - 0.15 * (1 - p.sex) + 0.15 * rng.normal(), -0.9, 0.5)
  x[FORM.flesh] = clamp(-lean * 0.012 + mix(-0.0002, 0.0002, p.sex) + 0.0002 * rng.normal(), -0.0009, 0.0022)
  // bones and cords under thin skin: elbow, wrist, ankle and throat
  x[FORM.relief] = clamp(lean * 5 - 0.1, -0.85, 0.35)
  x[FORM.throat] = clamp(lean * 7 - 0.2, -0.95, 0.5)
  // standard deviations of muscle over the usual, half hidden under the fat of heavy people
  const strong = (p.muscle - mix(16.2, 19.8, p.sex)) / mix(1.3, 1.8, p.sex), bare = clamp((mix(0.36, 0.26, p.sex) - p.fat) / 0.14, 0, 1)
  x[FORM.muscle] = clamp(strong * 0.5, -0.6, 1.4) * mix(0.5, 1, bare)
  x[FORM.chest] = clamp(strong * 0.5, -0.4, 1.4) * mix(0.35, 1, p.sex) * mix(0.4, 1, bare)
  x[FORM.cut] = clamp(0.35 + strong * 0.45, 0, 1.4) * bare
  // heavy flesh hangs, more with the years
  x[FORM.hang] = clamp((p.fat - mix(0.345, 0.235, p.sex)) / 0.12, 0, 1.2) * clamp(0.85 + (p.age - 35) * 0.008 + 0.12 * rng.normal(), 0.5, 1.3)
  x[FORM.handTaper] = clamp(rng.normal(), -2, 2)
  x[FORM.handHeel] = clamp(rng.normal(), -2, 2)
  // no two pairs of legs alike: a degree at the knee is 3.7 mm, and people spread by 2.3 degrees, men bowed a degree more than women
  const legs = createRng(p.seed, 'legs'), spread = () => clamp(legs.normal(), -2, 2)
  x[FORM.bow] = mix(-0.002, 0.002, p.sex) + 0.0085 * spread()
  x[FORM.calfUp] = 0.012 * spread() - (1 - p.sex) * 0.02
  x[FORM.calfBack] = 0.0045 * spread()
  x[FORM.thighFront] = 0.006 * spread()
  x[FORM.kneeFore] = mix(0.03, 0.01, p.sex)
  // a woman's shoulder falls to the arm without a ball at its end, until training gives her one
  x[FORM.soft] = (1 - p.sex) * clamp(1 - strong * 0.35, 0.2, 1.3)
  // what the years do to the shape; the tapes, the depths and the volume are put back over it
  x[FORM.years] = byAge(p, YEARS_SHOW)
  x[FORM.fall] = byAge(p, YEARS_SHOW) * mix(1, 0.6, p.sex) * clamp(0.4 + (p.fat - mix(0.24, 0.14, p.sex)) * 5, 0.4, 1.3)
  x[FINGERS] = 0.025 * clamp(rng.normal(), -2, 2)
}

/** Height of the notch over the breastbone that this person is asked to have; the neck above it is longer when it is lower. */
export const askedNotch = (p: Person, m: Measures) => m.heights.suprasternale + 0.012 - 0.008 * p.proportions.neck

export function solve(p: Person, asked: Measures = targets(p)): Solution {
  const scale = (p.height / 1.725) ** 0.9, x = new Float64Array(C), j = asked.joints, span = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / scale
  x[0] = 1
  x[FACE] = p.sex
  // the model's bones grow by 10 cm for each unit, its shoulders by what the table says; its hips stay where the model has them
  const place = (name: keyof typeof BONE) => bonePlace(BONE[name], x)
  // the survey's own spread by weight: a point of BMI more, 1.4 mm more between the shoulders of women and 2.6 of men
  // in the very lean the flesh over the joint is never thinner than this, so the bones give way
  const wide = Math.min(j.shoulder[0] + (asked.bmi - mix(25.5, 27.8, p.sex)) * mix(0.0007, 0.0013, p.sex), asked.breadth.bideltoid / 2 - (HANG + LEAN) * scale)
  x[SHOULDER] = (wide / scale - place('shoulder')[0]) / bones[(BONE.shoulder * BONE_COLUMNS + SHOULDER - S + 1) * 3]
  x[HIP] = (place('hip')[0] * 0.035 * p.proportions.hips) / bones[(BONE.hip * BONE_COLUMNS + HIP - S + 1) * 3]
  for (const [size, from, to] of [[UPPER, 'shoulder', 'elbow'], [LOWER, 'elbow', 'wrist'], [THIGH, 'hip', 'knee'], [CALF, 'knee', 'ankle']] as const) {
    const a = place(from), b = place(to)
    x[size] = (span(j[from], j[to]) - Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])) / 0.1
  }

  const foot = () => {
    const long = (c: number) => POINTS.toe[c * 3 + 2] - POINTS.heel[c * 3 + 2]
    let now = 0
    for (let c = 0; c < C; c++) now += x[c] * long(c)
    x[FOOT] += (asked.length.foot / scale - now) / long(FOOT)
  }
  const bend = () => bendOf(p, (name) => bonePlace(bone(name), x), 1 / scale)
  // what the round of the back takes off the stature and off the height of the notch, neck and trunk are longer
  let sinks = 0, dips = 0
  // neck and trunk together close the stature and the height of the notch
  const upright = () => {
    x[SPINE] = x[NECK] = 0
    const top = most(CROWN, 1, x), sole = most(SOLE, -1, x), notch = POINTS.notch, y = (row: Float32Array, c: number) => row[c * 3 + 1] - sole[c * 3 + 1]
    const tall = p.height / scale + sinks - (along(top, 1, x) - along(sole, 1, x)), low = askedNotch(p, asked) / scale + dips - (along(notch, 1, x) - along(sole, 1, x))
    const [ts, tn, ns, nn] = [y(top, SPINE), y(top, NECK), y(notch, SPINE), y(notch, NECK)]
    x[NECK] = clamp((ts * low - ns * tall) / (ts * nn - tn * ns), 0, 0.9)
    x[SPINE] = (tall - tn * x[NECK]) / ts
    const by = bend()
    if (!by) return
    sinks = -by.head[1]
    dips = along(notch, 1, x) - carried(by, bone('spine_03'), point('notch', x))[1]
  }
  foot()
  upright()
  bodyOfSeed(p, x)

  const grip = 1 + 0.02 * clamp(createRng(p.seed, 'hand').normal(), -2, 2)
  const FINGER = ['hand_l', 'middle_01_l', 'middle_02_l', 'middle_03_l'].map(bone)
  const hands = () => {
    const at = [...FINGER.map((b) => bonePlace(b, x)), point('fingertip', x)], long = [0, 1, 2, 3].reduce((sum, k) => sum + Math.hypot(...[0, 1, 2].map((c) => at[k + 1][c] - at[k][c])), 0)
    x[HANDS] = (1 + x[HANDS]) * ((asked.length.hand - CREASE) / scale / long) - 1
    const { girth } = tape('palm', x, slope.fill(0)), size = (m: Measure) => m.fit[0] + m.fit[1] * p.height + (m.fit[2] ?? 0) * Math.sqrt(asked.weight / p.height)
    const want = mix(size(female.handcircumference), size(male.handcircumference), p.sex) * grip
    x[FORM.hand] = clamp(x[FORM.hand] + (want / scale - girth) / slope[FORM.hand], -4, 4)
  }
  const seed = x.slice(), goals = askedSizes(p), wanted = asked.volume / scale ** 3, slope = new Float64Array(C), widening = new Float64Array(C), deepening = new Float64Array(C)
  const N = FREE.length, A = new Float64Array(N * N), r = new Float64Array(N)
  const pull = (error: number, give: number, slope: ArrayLike<number>) => {
    for (let a = 0; a < N; a++) {
      const s = slope[FREE[a]] / give
      r[a] += (s * error) / give
      for (let b = 0; b <= a; b++) A[a * N + b] += (s * slope[FREE[b]]) / give
    }
  }
  /** a sum of single places along x, y and z, asked to be `want` metres */
  const hold = (parts: [name: Point, x: number, y: number, z: number][], want: number, give: number) => {
    let now = 0
    for (let c = 0; c < C; c++) now += x[c] * (slope[c] = parts.reduce((sum, [name, ...w]) => sum + w[0] * POINTS[name][c * 3] + w[1] * POINTS[name][c * 3 + 1] + w[2] * POINTS[name][c * 3 + 2], 0))
    pull(want / scale - now, give / scale, slope)
  }
  const woman = 1 - p.sex, size = woman * clamp(createRng(p.seed, 'bust').normal(), -1.6, 1.6)
  // the cap of a trained shoulder stands out by its own thickness over the survey's man of this weight
  const joint = place('shoulder'), beside = asked.breadth.bideltoid / 2 + 0.009 * Math.max(0, x[FORM.muscle]) - (joint[0] + HANG) * scale
  const leaves = tummy(asked)
  // the front folds in where the back rounds: the body is asked to be fuller there by as much, so its line stays straight
  const folds = () => {
    const by = bend()
    if (!by) return 0
    const back = (name: Point) => point(name, x)[2] - carried(by, bone('spine_03'), point(name, x))[2]
    return (back('ribsFront') - (back('chestFront') + back('navelFront')) / 2) * scale
  }
  // the leanest people of the survey are never narrower or flatter at the navel than this
  const waist = { wide: Math.max(asked.breadth.waist + patternAdds(p, 'waistWide'), p.height * mix(0.1455, 0.1475, p.sex)), deep: Math.max(asked.depth.waist + patternAdds(p, 'waistDeep'), p.height * mix(0.103, 0.097, p.sex)) }
  // the further the pattern is from its middle, the harder the tapes pull and the closer the shape stays to the seed's
  const far = Math.abs(2 * p.fatPattern - 1), firm = 1 + far / 2
  for (let round = 0; round < 4; round++) {
    hands()
    A.fill(0)
    for (let a = 0; a < N; a++) {
      const w = (FREE[a] <= BODY ? 1 + far : 1) / freedom(FREE[a]) ** 2
      A[a * N + a] = w
      r[a] = w * (seed[FREE[a]] - x[FREE[a]])
    }
    for (const goal of goals) {
      slope.fill(0)
      const { girth, wide, deep } = tape(goal.ring, x, slope, widening, deepening)
      pull((goal.want + (PULLED[goal.ring]?.(p) ?? 0)) / scale - girth, goal.give / firm / scale, slope)
      if (goal.ring === 'seat') {
        pull((asked.breadth.hip + patternAdds(p, 'seatWide') - HIP_BELOW) / scale - wide, GIVE.breadth / scale, widening)
        pull(asked.depth.buttock / scale - deep, GIVE.depth / scale, deepening)
      }
      if (goal.ring === 'waist') {
        pull((waist.wide - WAIST_BELOW) / scale - wide, GIVE.breadth / scale, widening)
        pull((waist.deep + FURROW) / scale - deep, GIVE.depth / scale, deepening)
      }
    }
    // the ribs are bone: they never draw in to a point over the waist, and follow three quarters of what the pattern does there
    const { wide } = tape('flank', x, undefined, widening)
    pull(((waist.wide - patternAdds(p, 'waistWide') / 4) * mix(0.89, 1.02, p.sex)) / scale - wide, GIVE.ribs / scale, widening)
    hold([['bust', 0, 0, 1], ['back', 0, 0, -1]], chestDepth(p) + 0.01 * size, mix(0.007, 0.012, p.sex))
    if (woman) hold([['bust', 0, 0, 1], ['chestFront', 0, 0, -1]], 0.019 + 0.004 * size, 0.003 / woman)
    // the line of the front: straight from the ribs to the navel, or hanging out below them
    hold([['ribsFront', 0, 0, 1], ['chestFront', 0, 0, -0.5], ['navelFront', 0, 0, -0.5]], leaves + folds(), GIVE.front)
    // under the navel it falls back, and a slim woman's bust stands ahead of all of it
    hold([['navelFront', 0, 0, 1], ['groinFront', 0, 0, -1]], 0.004 + clamp((asked.bmi - 22) * 0.001, 0, 0.01), GIVE.front)
    if (woman) hold([['bust', 0, 0, 1], ['groinFront', 0, 0, -1]], 0.02 + clamp((25 - asked.bmi) * 0.002, -0.03, 0.01), GIVE.front / woman)
    if (p.sex) hold([['chestFront', 0, 0, 1], ['navelFront', 0, 0, -1]], clamp((19 - asked.bmi) * 0.004, -0.05, 0.006), GIVE.front / p.sex)
    hold([['deltoid', Math.SQRT1_2, Math.SQRT1_2, 0]], beside + (joint[0] + joint[1]) * Math.SQRT1_2 * scale, GIVE.shoulder)
    pull(seatHeight(x, slope, asked.heights.buttock / scale), GIVE.seat / scale, slope)
    pull(wanted - volume(x, slope), wanted * 0.003, slope)
    solveInPlace(A, r)
    for (let a = 0; a < N; a++) x[FREE[a]] += r[a]
  }
  // knees that lean in stop where they touch
  const between = place('knee')[0] - tape('lowerThigh', x).wide / 2
  x[FORM.bow] = Math.max(x[FORM.bow], -Math.max(0, between))
  // thighs a finger apart or less lie against each other, and never leave a thread of light
  const gap = along(POINTS.innerThigh, 0, x) * scale
  x[FORM.thigh] = clamp((TOUCH - gap) * 1.2, 0, 0.02) / scale
  // the last thousandths go to the foot, the neck, the trunk and plain size, in turn
  for (let round = 0; round < 5; round++) {
    foot()
    upright()
    const now = volume(x, slope)
    x[1] += (wanted - now) / slope[1]
  }
  upright()
  upright()
  return { bend: bend(), numbers: x, scale, height: p.height, floor: along(most(SOLE, -1, x), 1, x), ankle: bonePlace(BONE.ankle, x)[2], waistband: asked.heights.waist - BAND * p.height }
}

/** Cholesky; `A` holds the lower half and is used up, `r` becomes the answer. */
function solveInPlace(A: Float64Array, r: Float64Array): void {
  const n = r.length
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let v = A[i * n + j]
    for (let q = 0; q < j; q++) v -= A[i * n + q] * A[j * n + q]
    A[i * n + j] = i === j ? Math.sqrt(v) : v / A[j * n + j]
  }
  for (let i = 0; i < n; i++) {
    for (let q = 0; q < i; q++) r[i] -= A[i * n + q] * r[q]
    r[i] /= A[i * n + i]
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let q = i + 1; q < n; q++) r[i] -= A[q * n + i] * r[q]
    r[i] /= A[i * n + i]
  }
}
