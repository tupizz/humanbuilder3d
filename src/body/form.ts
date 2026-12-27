/**
 * The named curves of the standing form. Each is a chain of cage edges that asks to be somewhere else than
 * the drawn section; fair.ts spreads what they ask over the skin between them. The same vertices are asked
 * for every person, so that solve is prepared once.
 */
import { measure, type Measures } from '../person/measure.ts'
import { clamp, createPerson, type Person } from '../person/person.ts'
import { add, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { ARM_ROWS, armAngle, buildCage, LOOPS, type Cage, type Drawn } from './cage.ts'
import { fair, type Fair } from './fair.ts'
import { composition } from './sections.ts'
import { neighbours } from './smooth.ts'
import { mirrorX } from './frames.ts'

const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** where the curves ask their vertices to be, by cage vertex */
type Asked = Map<number, Vec3>

interface Solver { fair: Fair; curves: number[] }
let solver: Solver | undefined

function curvesOf(drawn: Drawn, person: Person, m: Measures): Asked {
  const asked: Asked = new Map()
  hip(drawn, person, m, asked)
  shoulder(drawn, person, m, asked)
  // left is drawn, right is its mirror
  const twin = mirrored(drawn)
  for (const [v, to] of [...asked]) {
    const other = twin.get(v)!
    if (other !== v) asked.set(other, mirrorX(to))
    else to[0] = 0
  }
  return asked
}

const flatten = (cage: Cage) => {
  const out = new Float32Array(cage.vertices.length * 3)
  cage.vertices.forEach((v, i) => out.set(v.p, i * 3))
  return out
}

/** Connectivity, curve list and edge lengths come from one average body, whoever is built first. */
function prepare(): Solver {
  const person = createPerson(1, { sex: 0.5, age: 30, height: 1.7, fat: 0.24, muscle: 19, proportions: { legs: 0, arms: 0, shoulders: 0, hips: 0, neck: 0, hands: 0, feet: 0, head: 0 } })
  const m = measure(person)
  const drawn = buildCage(person, m)
  const { cage, layout } = drawn
  const curves = [...curvesOf(drawn, person, m).keys()].sort((a, b) => a - b)
  const patch = new Set<number>()
  const take = (ids: number[]) => ids.forEach((v) => v >= 0 && patch.add(v))
  layout.trunk.forEach(take)
  layout.strip.forEach(take)
  layout.girdle.forEach(take)
  layout.neck.slice(1, -1).forEach(take)
  for (const side of layout.leg) side.slice(0, LOOPS + 7).forEach(take)
  for (const side of layout.arm) side.slice(0, 11).forEach(take)
  const order = [...patch].sort((a, b) => a - b)
  return { fair: fair(neighbours(cage.faces, cage.vertices.length), flatten(cage), order, curves, () => REST), curves }
}

export function formCage(drawn: Drawn, person: Person, m: Measures): void {
  solver ??= prepare()
  const { cage } = drawn
  const asked = curvesOf(drawn, person, m)
  const targets = new Float64Array(solver.curves.length * 3)
  solver.curves.forEach((v, i) => targets.set(asked.get(v) ?? cage.vertices[v].p, i * 3))
  const flat = flatten(cage)
  solver.fair.apply(flat, targets)
  cage.vertices.forEach((v, i) => (v.p = [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]]))
}
const REST = 0.08

/** Each vertex of the regions with its twin across the middle. */
function mirrored({ layout }: Drawn): Map<number, number> {
  const out = new Map<number, number>()
  const rows = (list: number[][]) => list.forEach((r) => r.forEach((v, c) => v >= 0 && out.set(v, r[(r.length - c) % r.length])))
  rows(layout.trunk)
  rows(layout.girdle)
  rows(layout.neck)
  layout.strip.forEach((r) => r.forEach((v, i) => out.has(v) || out.set(v, r[8 - i])))
  for (const part of [layout.leg, layout.arm]) part[0].forEach((r, k) => r.forEach((v, c) => (out.has(v) || out.set(v, part[1][k][c]))))
  return out
}

function hip(drawn: Drawn, person: Person, m: Measures, asked: Asked) {
  const { cage, layout } = drawn
  const s = m.stature / 1.7
  const c = composition(person)
  const L = layout.leg[0], T = layout.trunk, S = layout.strip
  const P = (v: number): Vec3 => cage.vertices[v].p
  /** holds a vertex where it is drawn, or `amount` metres outwards from there */
  const hold = (v: number, amount = 0, d: Vec3 = [0, 0, 1]) => asked.set(v, add(P(v), scale(d, amount * s)))
  const out = (v: number): Vec3 => normalize([P(v)[0] - 0.03 * s, 0, P(v)[2] - 0.01 * s])

  // the seat: cleft, its two masses, the roll and the three loops of the fold
  for (const r of [9, 10, 11, 12, 13]) for (const i of [4, 5, 6, 7, 8]) hold(S[r][i])
  for (const k of [11, 12, 13, 14, 15]) for (const loop of [1, 2, 3, 4, 5]) hold(L[loop][k])
  for (const k of [16, 17, 18]) for (const loop of [0, 1, 2, 3, 4]) hold(L[loop][k])

  // the groin: a line from the hip bone to the pubis, deeper towards the middle, and the mound in the bottom of the V
  const crease = 0.004 + 0.012 * clamp(c.fat, 0, 0.25)
  for (const [k, share] of [[19, 0.8], [20, 1], [21, 1], [22, 0.8], [23, 0.5]] as const) hold(L[0][k], -crease * share, out(L[0][k]))
  for (const [r, z] of [[3, 0.002], [4, 0.005], [5, 0.005]] as const) for (const [i, share] of [[4, 1], [5, 0.9], [6, 0.5]] as const) hold(S[r][i], z * share)

  // the front point of the hip bone and the hollow behind the joint, both filled in by fat
  const bony = 1 - clamp(c.fat * 6 + 0.35, 0, 1)
  hold(T[0][4], 0.004 * bony - 0.001, out(T[0][4]))
  hold(T[0][14], -0.004, out(T[0][14]))
}

function shoulder(drawn: Drawn, person: Person, m: Measures, asked: Asked) {
  const { cage, layout, arm } = drawn
  const s = m.stature / 1.7
  const h = m.heights
  const c = composition(person)
  const P = (v: number): Vec3 => cage.vertices[v].p
  const push = (v: number, d: Vec3) => {
    if (v >= 0) asked.set(v, add(asked.get(v) ?? P(v), scale(d, s)))
  }
  const T = layout.trunk, G = layout.girdle, A = layout.arm[0]
  const female = 1 - person.sex
  const bony = 1 - clamp(c.fat * 5, 0, 0.85)
  const mu = c.muscle * (0.4 + 0.6 * c.defined)

  // collarbone: a bar from the breastbone to the tip of the shoulder, a hollow above and under its outer half
  for (const [col, d] of [[1, 0.004], [2, 0.005], [3, 0.006], [4, 0.006], [5, 0.004]] as const) {
    push(G[3][col], [0, 0, d * bony])
    push(G[2][col], [0, 0, -0.0025 * bony])
  }
  for (const i of [2, 3, 4]) push(layout.neck[1][i], [0, -0.006 * bony, -0.003 * bony])
  push(G[3][0], [0, -0.004, -0.007 * bony])

  // breastbone groove, pectorals, breasts
  for (const row of [8, 9, 10, 11, 12]) push(T[row][0], [0, 0, -0.004 - 0.004 * Math.max(0, mu) * (1 - female)])
  const bust = female * clamp(0.55 + 2.6 * (c.fat + 0.02), 0.3, 1.5)
  const pec = (1 - female) * (0.004 + 0.005 * Math.max(0, mu) + 0.03 * Math.max(0, c.fat))
  for (const row of [6, 7, 8, 9, 10, 11, 12, 13]) {
    for (const col of [1, 2, 3, 4, 5]) {
      const v = T[row][col], p = P(v)
      // the breast is a dome round its own middle, heavier below
      const dx = (col - 3) / 2.4, dy = (p[1] - (h.chest - 0.004 * s)) / (0.066 * s)
      const dome = Math.max(0, 1 - dx * dx - dy * dy * (dy < 0 ? 1.4 : 0.8))
      const d = 0.042 * bust * dome ** 0.8
      // the lower edge of the muscle runs from the fifth rib to the front of the armpit
      const edge = h.chest - 0.035 * s + 0.011 * s * (col - 1)
      const flat = pec * smooth(edge - 0.012 * s, edge + 0.018 * s, p[1]) * (1 - smooth(h.chest + 0.05 * s, h.chest + 0.12 * s, p[1])) * [0.5, 0.85, 1, 1, 0.9][col - 1]
      const forward = normalize([0.25 * (col - 1) / 3, -0.1 * bust, 1])
      if (d + flat) push(v, scale(forward, (d + flat) / s))
    }
  }

  // the two walls of the armpit and the hollow between them
  const wall = 1 + 0.5 * Math.max(0, mu)
  for (const [row, d] of [[11, 0.004], [12, 0.008], [13, 0.011], [14, 0.012]] as const) {
    push(T[row][5], [0, 0, d * wall])
    push(T[row][12], [0.003, 0, -d * wall])
    for (const [col, share] of [[7, 0.6], [8, 1], [9, 1], [10, 0.6]] as const) push(T[row][col], [-0.009 * share * (row - 10) / 4, 0, 0])
  }
  // latissimus draws a slanting line down to the waist
  for (const [row, col] of [[10, 12], [9, 12], [8, 11], [7, 11]] as const) push(T[row][col], [0.005 * Math.max(0, mu), 0, -0.003 * wall])

  // back: the furrow of the spine, the spine of the shoulder blade and its inner border
  for (const row of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    push(T[row][18], [0, 0, 0.006 - 0.003 * clamp(c.fat * 5, 0, 1)])
    push(T[row][17], [0, 0, -0.002 - 0.002 * Math.max(0, mu)])
  }
  for (const [row, col] of [[1, 16], [2, 15], [2, 14], [3, 13], [3, 12]] as const) push(G[row][col], [0, 0, -0.006 * bony])
  for (const [v, d] of [[T[11][15], 0.003], [T[12][15], 0.005], [T[13][15], 0.005], [T[14][15], 0.004], [G[1][15], 0.003]] as const) push(v, [0, 0, -d * bony])
  for (const v of [T[12][16], T[13][16], T[14][16]]) push(v, [0, 0, 0.004 * bony])

  // deltoid: from the tip of the shoulder it swells past the bone, fullest below it, and ends almost half way down the arm
  const swell: [number, number][] = [[0.04, 0.002], [0.09, 0.007], [0.14, 0.01], [0.2, 0.01], [0.27, 0.007], [0.34, 0.003], [0.4, 0], [0.46, -0.003], [0.52, -0.001]]
  swell.forEach(([row, amount], index) => {
    const ring = A[1 + ARM_ROWS.indexOf(row)]
    const width = [150, 140, 125, 110, 90, 70, 45, 35, 40][index]
    ring.forEach((v, k) => {
      const phi = ((((armAngle(k) + 180) % 360) + 360) % 360) - 180
      const fall = amount > 0 ? Math.max(0, Math.cos(clamp(phi / width, -1, 1) * (Math.PI / 2))) : Math.max(0, Math.cos(clamp(phi / 80, -1, 1) * (Math.PI / 2)))
      const centre = arm.centre(row)
      const n = normalize(sub(P(v), centre))
      push(v, scale(n, amount * (1 + 0.5 * Math.max(-0.4, c.muscle)) * fall))
    })
  })
  // trapezius: the slope from the neck to the tip of the shoulder
  for (const i of [5, 6, 7]) {
    push(layout.neck[1][i], [0, 0.004 * Math.max(-0.5, mu), 0])
    push(layout.neck[2][i], [0, 0.004 * Math.max(-0.5, mu), 0])
  }
}
