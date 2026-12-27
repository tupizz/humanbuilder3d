/**
 * The named curves of the standing form. Each is a chain of cage edges that asks to be somewhere else than
 * the drawn section; fair.ts spreads what they ask over the skin between them. The same vertices are asked
 * for every person, so that solve is prepared once.
 */
import type { Measures } from '../person/measure.ts'
import { clamp, mix, type Person } from '../person/person.ts'
import { add, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { ARM_ROWS, armAngle, legAngle, LOOPS, type Drawn } from './cage.ts'
import { fair, type Fair } from './fair.ts'
import { composition } from './sections.ts'
import { neighbours } from './smooth.ts'
import { mirrorX } from './frames.ts'

const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** the offsets the curves ask for, by cage vertex */
type Asked = Map<number, Vec3>

interface Solver { fair: Fair; curves: number[] }
let solver: Solver | undefined

export function formCage(drawn: Drawn, person: Person, m: Measures): void {
  const { cage, layout } = drawn
  const asked: Asked = new Map()
  hip(drawn, person, m, asked)
  shoulder(drawn, person, m, asked)
  // left is drawn, right is its mirror
  const mirror = mirrored(drawn)
  for (const [v, offset] of [...asked]) {
    const other = mirror.get(v)!
    if (other !== v) asked.set(other, mirrorX(offset))
    else offset[0] = 0
  }
  if (!solver) {
    const near = neighbours(cage.faces, cage.vertices.length)
    const patch = new Set<number>()
    const take = (ids: number[]) => ids.forEach((v) => v >= 0 && patch.add(v))
    layout.trunk.forEach(take)
    layout.strip.forEach(take)
    layout.girdle.forEach(take)
    layout.neck.slice(1, -1).forEach(take)
    for (const side of layout.leg) side.slice(0, LOOPS + 7).forEach(take)
    for (const side of layout.arm) side.slice(0, 11).forEach(take)
    const curves = [...asked.keys()].sort((a, b) => a - b)
    solver = { fair: fair(near, [...patch].sort((a, b) => a - b), curves), curves }
  }
  const offsets = new Float64Array(solver.curves.length * 3)
  solver.curves.forEach((v, i) => offsets.set(asked.get(v) ?? [0, 0, 0], i * 3))
  const flat = new Float32Array(cage.vertices.length * 3)
  cage.vertices.forEach((v, i) => flat.set(v.p, i * 3))
  solver.fair.apply(flat, offsets)
  cage.vertices.forEach((v, i) => (v.p = [flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]]))
}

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
  const { cage, layout, trunk, leg } = drawn
  const s = m.stature / 1.7
  const h = m.heights
  const c = composition(person)
  const P = (v: number): Vec3 => cage.vertices[v].p
  const move = (v: number, to: Vec3, amount: number) => {
    const d = scale(sub(to, P(v)), amount)
    asked.set(v, add(asked.get(v) ?? [0, 0, 0], d))
  }
  const push = (v: number, d: Vec3) => asked.set(v, add(asked.get(v) ?? [0, 0, 0], d))
  /** outwards from the middle of the body, level */
  const out = (v: number): Vec3 => normalize([P(v)[0] - 0.02 * Math.sign(P(v)[0]), 0, P(v)[2] - m.joints.hip[2]])
  const along = (v: number, amount: number) => push(v, scale(out(v), amount * s))
  const L = layout.leg[0]
  const T = layout.trunk
  const strip = layout.strip
  const hipJoint = m.joints.hip
  const sAt = (y: number) => clamp((hipJoint[1] - y) / (hipJoint[1] - m.joints.knee[1]), 0.02, 0.5)

  // how far back the seat reaches, from the surveyed depth of the buttock
  const front = trunk.at(h.buttock, 0)[2]
  const rear = front - m.depth.buttock
  const yFold = h.crotch - (person.sex > 0.5 ? 0.023 : 0.027)

  // the gluteal fold: upper lip, valley and lower lip on three leg loops, deep by the cleft, gone outside
  const foldK: [number, number][] = [[9, 0.05], [10, 0.25], [11, 0.65], [12, 0.95], [13, 1], [14, 1], [15, 0.85], [16, 0.45]]
  for (const [k, w] of foldK) {
    const phi = legAngle(k)
    const y = yFold + 0.022 * clamp((230 - phi) / 70, 0, 1) * s
    for (const [loop, dy, depth] of [[3, 0.012, 0.009], [4, 0, -0.007], [5, -0.011, 0.001]] as const) {
      const v = L[loop][k]
      const base = leg.at(sAt(y + dy * s), phi)
      const centre = leg.centre(sAt(y + dy * s))
      const n = normalize([base[0] - centre[0], 0, base[2] - centre[2]])
      move(v, add(base, scale(n, depth * s * w)), Math.min(1, w * 1.2))
    }
  }

  // two buttocks, fullest low and towards the middle, rolling under to the fold
  const seat = (v: number, y: number, share: number, amount: number) => {
    const p = P(v)
    move(v, [p[0], y, hipJoint[2] + (rear - hipJoint[2]) * share], amount)
  }
  const fatten = 1 + 0.25 * c.low
  for (const [k, share] of [[10, 0.72], [11, 0.84], [12, 0.94], [13, 0.98], [14, 0.93], [15, 0.76]] as const) {
    seat(L[1][k], h.buttock + 0.012 * s, share * 0.96 * fatten, 0.85)
    seat(L[2][k], h.buttock - 0.024 * s, share * 0.9 * fatten, 0.85)
  }
  seat(L[2][9], h.buttock - 0.02 * s, 0.6, 0.5)
  for (const [r, level, amount] of [[10, 0.82, 0.8], [11, 0.98, 1], [12, 0.99, 1], [13, 0.86, 0.9]] as const) {
    for (const [i, share] of [[5, 0.93], [6, 1.02], [7, 1.0]] as const) seat(strip[r][i], P(strip[r][i])[1], level * share * fatten, amount)
    // the cleft between them, deeper towards the crotch
    seat(strip[r][4], P(strip[r][4])[1], level * [0.7, 0.72, 0.8, 0.86][r - 10], 1)
  }
  seat(strip[9][4], P(strip[9][4])[1], 0.45, 0.6)
  // above the cleft, the flat triangle of the sacrum between two dimples
  for (const col of [17, 18]) for (const row of [1, 2]) push(T[row][col], [0, 0, 0.004 * s])
  push(T[1][16], [0, 0, (0.007 - 0.004 * c.low) * s])
  push(T[3][18], [0, 0, 0.006 * s])
  // the hollow behind the trochanter
  const dent = -0.008 * (1 - 0.5 * clamp(c.fat * 4, 0, 1)) * (1 + 0.4 * c.muscle * c.defined)
  along(T[0][14], dent)
  along(L[0][10], dent)
  along(L[1][9], dent * 0.8)
  // the front points of the hip bones and the crest that runs back from them
  const bone = 1 - clamp(c.fat * 5, 0, 0.9)
  along(T[0][4], 0.007 * bone - 0.001)
  along(T[1][4], 0.002 * bone)
  for (const [col, row] of [[6, 2], [8, 3], [10, 3]] as const) along(T[row][col], 0.004 * bone)
  for (const col of [7, 9, 11]) along(T[1][col], -0.003 * bone)
  // fat of the flank rolls over the crest
  const flank = Math.max(0, c.fat)
  for (const [col, share] of [[7, 0.6], [9, 1], [11, 0.9], [13, 0.5]] as const) {
    along(T[3][col], 0.11 * flank * share)
    along(T[1][col], -0.02 * flank * share)
  }

  // the groin: one line from the hip bone to the pubis, and the mound at the bottom of the V
  for (const k of [19, 20, 21, 22, 23]) {
    const dip = (k === 19 ? 0.006 : 0.008) * s
    push(L[0][k], [0, 0, -dip])
    push(L[1][k], [0, 0, -dip * 0.25])
    push(L[2][k], [0, 0, 0.002 * s])
  }
  for (const [r, z] of [[3, 0.006], [4, 0.011], [5, 0.007]] as const) {
    for (const [i, share] of [[4, 1], [3, 0.6], [5, 0.6]] as const) push(strip[r][i], [0, 0, z * share * s])
  }
  // tensor on the outer side and the cord of sartorius crossing the thigh, both from the hip bone down
  const relief = 0.004 * (0.6 + 0.4 * c.muscle) * c.defined * s
  for (const [loop, k] of [[2, 1], [4, 2], [6, 3]] as const) push(L[loop][k], scale(out(L[loop][k]), relief))
  for (const [loop, k] of [[2, 23], [4, 22], [6, 21], [8, 20]] as const) push(L[loop][k], scale(out(L[loop][k]), relief * 0.6))

  // inner thighs touch and flatten against each other unless the person is lean
  const touch = clamp((1 - person.sex) * 0.6 + c.fat * 7 + 0.15, 0, 1)
  for (const [row, amount] of [[7, 0.6], [8, 0.9], [9, 1], [10, 1], [11, 0.85], [12, 0.6]] as const) {
    for (const [k, share] of [[16, 0.9], [17, 1], [18, 0.9]] as const) {
      const v = L[row][k], p = P(v)
      move(v, [0.0012, p[1], p[2]], amount * share * touch)
    }
  }

  // a heavy belly is a dome fullest near the navel that curves under and rests on a crease like a smile
  const heavy = smooth(0.03, 0.14, c.belly)
  const navel = h.waist - 0.015 * s
  const crease = h.crotch + 0.1 * s
  const reach = trunk.at(navel, 0)[2] + 0.035 * c.belly
  const columns = [0, 1, 2, 3, 4]
  for (const col of columns) {
    const round = Math.cos((col / 6) * (Math.PI / 2))
    for (const row of [0, 1, 2, 3, 4]) {
      const v = T[row][col], p = P(v)
      const low = crease + 0.012 * s * col
      const t = clamp((navel - p[1]) / (navel - low), 0, 1)
      // row 0 is the crease itself in front, the rows above curve out to the fullest point
      const dome = row === 0 ? p[2] + 0.004 : p[2] + (reach * mix(0.55, 1, round) - p[2]) * Math.sqrt(1 - t * t * 0.55)
      const lift = row === 0 ? 0.012 * s : row === 1 ? -0.012 * s : 0
      move(v, [p[0], p[1] + lift, Math.max(p[2] - 0.004, dome)], heavy)
    }
  }
  for (const i of [3, 4, 5]) {
    push(strip[1][i], [0, 0, -0.012 * heavy * s])
    push(strip[2][i], [0, 0, -0.006 * heavy * s])
  }
}

function shoulder(drawn: Drawn, person: Person, m: Measures, asked: Asked) {
  const { cage, layout, arm } = drawn
  const s = m.stature / 1.7
  const h = m.heights
  const c = composition(person)
  const P = (v: number): Vec3 => cage.vertices[v].p
  const push = (v: number, d: Vec3) => {
    if (v >= 0) asked.set(v, add(asked.get(v) ?? [0, 0, 0], scale(d, s)))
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
