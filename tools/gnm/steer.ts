// Moves of the whole head that make measured distances come out right. Each distance is linear in the modes near the
// average, so the smallest move of the modes that changes them by given millimetres is the one most people would show.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readSampler, VERTICES, type Model } from './model.ts'

type P = number[]
type Point = { at: P; moves: Float32Array[] } // place on the average head, metres, and what each mode does to x, y, z
type Measure = { value: number; slope: Float64Array } // millimetres, and per unit of each mode

export const MODES = 170
const size = VERTICES * 3

export function readMarks(): number[][] {
  return readFileSync(join(process.env.GNM_DIR ?? '', 'repo/gnm/shape/data/landmarks/head_sparse_68.txt'), 'utf8').trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number))
}

function ruler(model: Model) {
  const marks = readMarks(), t = model.template, ears = model.group('ears'), skin = model.group('skin_exterior')
  const point = (parts: number[][]): Point => ({
    at: [0, 1, 2].map((k) => parts.reduce((s, [v, w]) => s + w * t[v * 3 + k], 0)),
    moves: [0, 1, 2].map((k) => Float32Array.from({ length: MODES }, (_, m) => parts.reduce((s, [v, w]) => s + w * model.identity[m * size + v * 3 + k], 0))),
  })
  const mark = (m: number) => point([0, 2, 4].map((j) => [marks[m][j], marks[m][j + 1]]))
  const most = (ok: (x: number, y: number, z: number, ear: boolean) => boolean, by: (x: number, y: number, z: number) => number) => {
    let best = 0, top = -Infinity
    for (let v = 0; v < VERTICES; v++) {
      const x = t[v * 3], y = t[v * 3 + 1], z = t[v * 3 + 2]
      if (skin[v] > 0.5 && ok(x, y, z, ears[v] > 0.5) && by(x, y, z) > top) (top = by(x, y, z)), (best = v)
    }
    return point([[best, 1]])
  }
  const distance = (a: Point, b: Point, axes = [0, 1, 2]): Measure => {
    const d = axes.map((k) => a.at[k] - b.at[k]), long = Math.hypot(...d)
    return { value: long * 1000, slope: Float64Array.from({ length: MODES }, (_, m) => axes.reduce((s, k, i) => s + (d[i] / long) * (a.moves[k][m] - b.moves[k][m]), 0) * 1000) }
  }
  const chain = (points: Point[]): Measure => points.slice(1).map((p, i) => distance(points[i], p)).reduce((a, b) => ({ value: a.value + b.value, slope: a.slope.map((v, i) => v + b.slope[i]) }))
  const sides = (ok: Parameters<typeof most>[0], by: Parameters<typeof most>[1]) => [1, -1].map((s) => most((x, y, z, e) => x * s > 0 && ok(x * s, y, z, e), (x, y, z) => by(x * s, y, z)))
  const across = ([a, b]: Point[]) => distance(a, b, [0])

  const front = sides((_, y, z, ear) => !ear && y > 0.262 && y < 0.278 && z > 0.036 && z < 0.046, (x) => x) // the skin just before the ear canal
  const chin = most((x) => Math.abs(x) < 0.003, (_, y, z) => (y < 0.215 && y > 0.185 ? z : -1))
  const throat = most((x, y, z) => Math.abs(x) < 0.003 && y > 0.13 && y < 0.2 && z > 0.02, (_, y, z) => y - z)
  // The tape lies on whatever stands out furthest between the ears and the middle.
  const tape = (middle: Point) => {
    const [l, r] = front, axis = [0, 1, 2].map((k) => (l.at[k] + r.at[k]) / 2), to = [1, 2].map((k) => middle.at[k] - axis[k]), long = Math.hypot(...to)
    const [uy, uz] = to.map((v) => v / long)
    const stops = [-60, -45, -30, -15].flatMap((a) => [a, -a]).sort((a, b) => a - b).map((angle) => {
      const [s, c] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)]
      return most((x, y, z, ear) => !ear && Math.abs((y - axis[1]) * uz - (z - axis[2]) * uy) < 0.004 && Math.abs(Math.atan2(x, (y - axis[1]) * uy + (z - axis[2]) * uz) - (angle * Math.PI) / 180) < 0.06, (x, y, z) => x * s + ((y - axis[1]) * uy + (z - axis[2]) * uz) * c)
    })
    return chain([r, ...stops.slice(0, 4), middle, ...stops.slice(4), l])
  }
  const eye = (side: number): Point => ({ at: [0, 1, 2].map((k) => model.joints[6 + side * 3 + k]), moves: [0, 1, 2].map((k) => Float32Array.from({ length: MODES }, (_, m) => model.jointIdentity[m * 12 + 6 + side * 3 + k])) })
  const seam = point([...[0, 2, 4].map((j) => [marks[62][j], marks[62][j + 1] / 2]), ...[0, 2, 4].map((j) => [marks[66][j], marks[66][j + 1] / 2])])
  const tragion = point([[0, 0]])
  for (const k of [0, 1, 2]) (tragion.at[k] = k ? (front[0].at[k] + front[1].at[k]) / 2 : 0), (tragion.moves[k] = front[0].moves[k].map((v, m) => (k ? (v + front[1].moves[k][m]) / 2 : 0)))
  return {
    headLength: distance(most((x, y) => Math.abs(x) < 0.003 && y > 0.31 && y < 0.33, (_x, _y, z) => z), most((x, y) => Math.abs(x) < 0.003 && y > 0.26, (_x, _y, z) => -z), [2]),
    headBreadth: across(sides((_x, y, _z, ear) => !ear && y > 0.32, (x) => x)),
    faceBreadth: across(sides((_, y, z, ear) => !ear && y > 0.262 && y < 0.285 && z > 0.05, (x) => x)),
    earLength: chain([most((x, _y, _z, ear) => ear && x > 0, (_, y) => y), most((x, _y, _z, ear) => ear && x > 0, (_, y) => -y)]),
    pupils: distance(eye(0), eye(1), [0]),
    intercanthal: distance(mark(42), mark(39)), biocular: distance(mark(45), mark(36)),
    noseWidth: distance(mark(35), mark(31)), noseHeight: distance(mark(27), mark(33)),
    noseReach: distance(tragion, mark(30), [1, 2]), nasionReach: distance(tragion, mark(27), [1, 2]),
    lowerFace: distance(mark(33), mark(8)), upperLip: distance(mark(33), seam), philtrum: distance(mark(33), mark(51)),
    upperVermilion: distance(mark(51), seam), lowerVermilion: distance(seam, mark(57)), mouthWidth: distance(mark(54), mark(48)),
    chinArc: tape(chin), throatArc: tape(throat),
  }
}
type Name = keyof ReturnType<typeof ruler>

/** The smallest move of the modes that changes each measure by `millimetres`, within `slack`. */
function solve(rows: { slope: Float64Array; millimetres: number; slack: number }[]): Float32Array {
  const n = rows.length
  const a = rows.map((r, i) => [...rows.map((q, j) => r.slope.reduce((s, v, m) => s + v * q.slope[m], 0) + (i === j ? r.slack ** 2 : 0)), r.millimetres])
  for (let i = 0; i < n; i++) for (let r = 0; r < n; r++) {
    if (r === i) continue
    const f = a[r][i] / a[i][i]
    for (let c = i; c <= n; c++) a[r][c] -= f * a[i][c]
  }
  return Float32Array.from({ length: MODES }, (_, m) => rows.reduce((s, r, i) => s + (a[i][n] / a[i][i]) * r.slope[m], 0))
}

// [women, men, slack], mm. Head, ear, face breadth and pupils: ANSUR II; the rest: Brazilian adults of 18 to 40. docs/SOURCES.md
const young: Partial<Record<Name, [number, number, number]>> = {
  headLength: [189.8, 199.5, 1], headBreadth: [147.8, 154.3, 1], faceBreadth: [135.4, 143.5, 1], earLength: [59.4, 64.2, 1], pupils: [61.7, 64, 0.5],
  intercanthal: [32.3, 32.9, 1], biocular: [87, 89.5, 1], noseWidth: [32, 37, 1], noseHeight: [50.5, 52.7, 1], lowerFace: [62.5, 68.5, 1.5],
  upperLip: [21.7, 23.6, 0.7], upperVermilion: [7.7, 8.2, 1], lowerVermilion: [10, 10.4, 1.2], mouthWidth: [49.1, 51.8, 1],
}
// Millimetres for each kg/m2 of body mass index at the same stature and age: our own regression over ANSUR II, 1986 women and 4082 men.
const perBmi: Partial<Record<Name, [number, number, number]>> = {
  faceBreadth: [0.618, 0.82, 0.05], chinArc: [1.604, 1.83, 0.1], throatArc: [1.957, 2.472, 0.1], headBreadth: [0.279, 0.497, 0.1], headLength: [0.454, 0.445, 0.1],
  earLength: [0.14, 0.214, 0.05], pupils: [0.15, 0.16, 0.05], noseHeight: [0, 0, 0.1], lowerFace: [0.2, 0.2, 0.2], mouthWidth: [0, 0, 0.1],
}
// Millimetres for each year after 30. Ear and arcs: the same regression. The others: 84 Brazilian women, 20 to 40 against 41 to 65, 23 years apart.
const perYear: Partial<Record<Name, [number, number, number]>> = {
  earLength: [0.094, 0.14, 0.01], noseWidth: [0.078, 0.078, 0.01], noseReach: [0.144, 0.144, 0.02], nasionReach: [0.11, 0.11, 0.02], philtrum: [0.08, 0.08, 0.01],
  upperVermilion: [-0.0565, -0.0565, 0.01], lowerVermilion: [-0.087, -0.087, 0.01], mouthWidth: [0.06, 0.06, 0.01], intercanthal: [0.043, 0.043, 0.01], biocular: [0, 0, 0.01],
  lowerFace: [0.009, 0.009, 0.01], faceBreadth: [-0.039, -0.006, 0.01], headBreadth: [-0.024, -0.048, 0.02], headLength: [-0.079, -0.026, 0.02], pupils: [0.026, 0.046, 0.01], chinArc: [0.045, 0.144, 0.03], throatArc: [0.172, 0.258, 0.03],
}

/** How much of the step between the sexes is added to each side: the share at which strangers tell the sex of capped heads; the step alone is about 0.6 mm. */
const APART = 1.5

/** From the mean woman to the mean man, with every size that is measured for each sex held still: brow ridge, angle of the jaw, cheeks and chin. */
function apart(measures: ReturnType<typeof ruler>, [women, men]: Float64Array[]): Float32Array {
  const step = men.map((v, m) => v - women[m])
  const back = solve((Object.keys(young) as Name[]).map((name) => ({ slope: measures[name].slope, millimetres: -measures[name].slope.reduce((s, v, m) => s + v * step[m], 0), slack: 0.05 })))
  return Float32Array.from(step, (v, m) => v + back[m])
}

/** Rows of modes: the average woman and man as measured, one more point of body mass index for each, one more year for each; then the spread the net gives by itself. */
export function steering(model: Model, log = false): Float32Array {
  const measures = ruler(model), sample = readSampler(), people = 300
  const out = new Float32Array(MODES * 7), spread = new Float64Array(MODES)
  const add = (row: number, move: Float32Array) => out.set(move, row * MODES)
  const pull = (goal: typeof young, sex: 0 | 1, from?: Float64Array) => solve((Object.keys(goal) as Name[]).map((name) => {
    const { value, slope } = measures[name], now = from ? value + slope.reduce((s, v, m) => s + v * from[m], 0) : 0
    return { slope, millimetres: goal[name]![sex] - now, slack: goal[name]![2] }
  }))
  const means: Float64Array[] = []
  for (const sex of [0, 1] as const) {
    const mean = (means[sex] = new Float64Array(MODES)), square = new Float64Array(MODES)
    for (let i = 0; i < people; i++) {
      const identity = sample({ seed: i, sex, age: 30, blend: [0.1, 0.1 * (i % 3), 1, 0.35 * (i % 5)] })
      for (let m = 0; m < MODES; m++) (mean[m] += identity[m] / people), (square[m] += identity[m] ** 2 / people)
    }
    for (let m = 0; m < MODES; m++) spread[m] += Math.sqrt(square[m] - mean[m] ** 2) / 2
    const moves = [pull(young, sex, mean), pull(perBmi, sex), pull(perYear, sex)]
    moves.forEach((move, i) => add(i * 2 + sex, move))
    if (log) for (const name of Object.keys(measures) as Name[]) {
      const { value, slope } = measures[name], through = (w: ArrayLike<number>) => slope.reduce((s, v, m) => s + v * w[m], 0)
      console.log(sex ? 'M' : 'F', name.padEnd(15), 'net', (value + through(mean)).toFixed(1), '->', (value + through(mean) + through(moves[0])).toFixed(1), 'want', young[name]?.[sex] ?? '-', '| bmi', through(moves[1]).toFixed(2), perBmi[name]?.[sex] ?? '-', '| year', through(moves[2]).toFixed(3), perYear[name]?.[sex] ?? '-', '| sd at 1.0', Math.hypot(...slope).toFixed(1))
    }
    if (log) console.log('size of the moves', moves.map((v) => Math.hypot(...v).toFixed(3)).join(' '))
  }
  add(6, Float32Array.from(spread))
  const step = apart(measures, means)
  for (const sex of [0, 1]) for (let m = 0; m < MODES; m++) out[sex * MODES + m] += (sex ? APART : -APART) * step[m]
  if (log) console.log('step from the mean woman to the mean man', Math.hypot(...means[1].map((v, m) => v - means[0][m])).toFixed(3), 'without what is measured', Math.hypot(...step).toFixed(3))
  return out
}

if (process.argv[1].endsWith('steer.ts')) steering((await import('./model.ts')).readModel(), true)
