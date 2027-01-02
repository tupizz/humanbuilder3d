/**
 * node tools/gnm/traits.ts [--write] : how far each control of a face moves every point of the head, at one standard deviation.
 * The marks of the face that a control is about get a place to go to and all the others stay. Of all shapes the model knows the likeliest one that does this is taken, kept to the region of the control,
 * and what the region cut off is put back around the marks. The result goes into src/head/data/head-2.bin beside the modes; run it again after tools/gnm/reduce.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pack, unpack } from '../../src/head/base/file.ts'
import { Region } from '../../src/head/cage.ts'
import { smoothstep, type V3 } from '../../src/head/math.ts'
import { FACE_TRAITS, type FaceTrait } from '../../src/person/traits.ts'

const FILE = new URL('../../src/head/data/head-2.bin', import.meta.url), tables = await unpack(readFileSync(FILE))
const { template, identity, zone, marks, markWeights } = tables, count = zone.data.length, modes = identity.shape[0]
/** millimetres of the average head; the left side has x > 0 */
const P = Float32Array.from(template.data, (v) => v * template.scale![0] * 1000)
const place = (v: number): V3 => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]
const unit = identity.scale!.map((s) => s * 1000)

/** 1 between the two inner heights, 0 outside the two outer ones */
const band = (v: number, a: number, b: number, c: number, d: number) => smoothstep(a, b, v) * smoothstep(d, c, v)
/** 1 at the middle of an egg on both sides of the face to 0 on its shell */
const egg = ([x, y, z]: V3, c: V3, r: V3) => smoothstep(1, 0.25, Math.hypot((Math.abs(x) - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]))

interface Control { /** mark of the left side or the middle: where it goes, mm */ to: Record<number, V3>; /** the same for the point of the skin nearest to a place */ at?: [V3, V3][]; region: (p: V3) => number; /** mm over which what it moves runs out into the skin round it: a shorter way is seen as a crease. Not for marks beside the ear: what it takes from them there would be got back from the skin next to them, as a bump */ soft?: number; /** how much of it is left at a place, after that */ stops?: (p: V3) => number }
const middle = (p: V3, inner: number, outer: number) => smoothstep(outer, inner, Math.abs(p[0]))
const CONTROLS: Record<Exclude<FaceTrait, 'eyes' | 'eyeSpacing'>, Control> = {
  width: { to: { 13: [2.6, 0, 0], 14: [2.6, 0, 0], 12: [1.3, 0, 0] }, at: [[[63, 290, 78], [2.2, 0, 0]], [[60, 318, 80], [1.4, 0, 0]]], region: (p) => smoothstep(43, 62, Math.abs(p[0])) * band(p[1], 200, 232, 315, 345) },
  forehead: { soft: 5, to: { 23: [0, 0, 1.5], 24: [0, 0, 1.5], 25: [0, 0, 0.9], 22: [0, 0, 1.2] }, at: [[[0, 320, 130], [0, 0, 1.7]], [[22, 332, 125], [0, 0, 1]], [[0, 346, 125], [0, 0, -0.5]]], region: (p) => band(p[1], 305, 318, 345, 364) * middle(p, 42, 62) * smoothstep(60, 85, p[2]), stops: (p) => smoothstep(360, 340, p[1]) },
  brows: { soft: 5, to: { 22: [0, 1.5, 0], 23: [0, 2, 0], 24: [0, 2, 0], 25: [0, 2, 0], 26: [0, 1.8, 0] }, at: [[[0, 320, 130], [0, 0.8, 0]]], region: (p) => band(p[1], 303, 316, 326, 350) * middle(p, 56, 68) * smoothstep(70, 92, p[2]) },
  browArch: { soft: 6, to: { 22: [0, -0.5, 0], 23: [0, 0.4, 0], 24: [0, 1.5, 0], 25: [0, 1.8, 0], 26: [0, 0.3, 0] }, region: (p) => band(p[1], 307, 313, 326, 346) * middle(p, 56, 68) * smoothstep(70, 92, p[2]) },
  cheeks: { soft: 8, to: {}, at: [[[46, 268, 104], [1.3, 0, 1.6]], [[56, 271, 90], [1.4, 0, 1.1]]], region: (p) => egg(p, [48, 264, 98], [32, 31, 48]) * smoothstep(293, 276, p[1]), stops: (p) => smoothstep(290, 274, p[1]) },
  noseBridge: { to: { 27: [0, 0, 0.9], 28: [0, 0, 2.1], 29: [0, 0, 1.3] }, region: (p) => middle(p, 5, 17) * band(p[1], 266, 280, 300, 316) * smoothstep(100, 112, p[2]) },
  noseTip: { to: { 30: [0, 2.1, 0.3], 32: [0, 0.5, 0], 33: [0, 0.9, 0.2], 34: [0, 0.5, 0] }, region: (p) => middle(p, 8, 20) * band(p[1], 244, 256, 272, 290) * smoothstep(112, 126, p[2]) },
  noseWidth: { to: { 34: [0.7, 0, 0], 35: [1.5, 0, 0] }, at: [[[17, 263, 126], [1.3, 0, 0]]], region: (p) => middle(p, 20, 30) * band(p[1], 244, 254, 268, 284) * smoothstep(104, 116, p[2]) },
  noseProfile: { to: { 27: [0, 0, 0.3], 28: [0, 0, 1], 29: [0, 0, 1.7], 30: [0, 0, 2.2], 32: [0, 0, 1], 33: [0, 0, 1.2], 34: [0, 0, 1], 35: [0, 0, 0.5] }, region: (p) => middle(p, 13, 27) * band(p[1], 245, 255, 285, 314) * smoothstep(104, 118, p[2]) },
  mouth: { to: { 52: [0.4, 0, 0], 53: [1, 0, 0], 54: [1.8, 0, -0.2], 55: [1.1, 0, 0], 56: [0.5, 0, 0], 63: [0.8, 0, 0], 64: [1.7, 0, -0.2], 65: [0.8, 0, 0] }, region: (p) => middle(p, 30, 46) * band(p[1], 207, 222, 240, 252) * smoothstep(60, 100, p[2]) },
  lips: { to: { 51: [0, 0.7, 1], 52: [0, 0.8, 1], 53: [0, 0.5, 0.5], 55: [0, -0.4, 0.4], 56: [0, -0.8, 0.9], 57: [0, -0.9, 1.1], 61: [0, 0, 0.5], 62: [0, 0, 0.6], 63: [0, 0, 0.5], 65: [0, 0, 0.5], 66: [0, 0, 0.6] }, region: (p) => middle(p, 22, 36) * band(p[1], 210, 222, 241, 252) * smoothstep(90, 112, p[2]) },
  jaw: { to: { 10: [0.6, 0, 0], 11: [1.9, -0.5, 0], 12: [2.6, -0.6, 0], 13: [1.3, 0, 0] }, region: (p) => smoothstep(24, 44, Math.abs(p[0])) * band(p[1], 172, 192, 225, 262) },
  chin: { to: { 8: [0, -1.3, 2.1], 9: [0.4, -1.1, 1.7], 10: [0.3, -0.5, 0.6] }, at: [[[0, 205, 128], [0, 0, 2.2]], [[13, 203, 124], [0.3, 0, 1.6]]], region: (p) => middle(p, 22, 44) * band(p[1], 170, 188, 205, 221) * smoothstep(78, 104, p[2]) },
}

// the point of the other side for each point
const grid = new Map<string, number[]>(), cell = (p: readonly number[]) => p.map((v) => Math.floor(v / 4)).join()
for (let v = 0; v < count; v++) { const key = cell(place(v)); grid.get(key)?.push(v) ?? grid.set(key, [v]) }
const like = (p: V3, kind: (v: number) => boolean) => {
  let best = -1, least = Infinity
  const c = p.map((v) => Math.floor(v / 4))
  for (let reach = 1; best < 0 && reach < 6; reach++) for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) for (const v of grid.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? []) {
    const d = Math.hypot(P[v * 3] - p[0], P[v * 3 + 1] - p[1], P[v * 3 + 2] - p[2])
    if (d < least && kind(v)) (least = d), (best = v)
  }
  return best
}
const mirror = Int32Array.from({ length: count }, (_, v) => like([-P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], (u) => zone.data[u] === zone.data[v]))
const ears = Array.from({ length: count }, (_, v) => v).filter((v) => zone.data[v] === Region.ear)
const earGap = Float32Array.from({ length: count }, (_, v) => { let least = Infinity; for (const e of ears) least = Math.min(least, (P[e * 3] - P[v * 3]) ** 2 + (P[e * 3 + 1] - P[v * 3 + 1]) ** 2 + (P[e * 3 + 2] - P[v * 3 + 2]) ** 2); return Math.sqrt(least) })

/** the other mark of each pair */
const twin = (m: number) => m < 17 ? 16 - m : m < 27 ? 43 - m : m < 31 ? m : m < 36 ? 66 - m : m < 48 ? ({ 42: 39, 43: 38, 44: 37, 45: 36, 46: 41, 47: 40 } as Record<number, number>)[m] ?? m : m < 55 ? 102 - m : m < 60 ? 114 - m : m < 65 ? 124 - m : 132 - m
type Spot = { on: [v: number, w: number][]; to: V3; weight: number }
const ofMark = (m: number): [number, number][] => [0, 1, 2].map((j) => [marks.data[m * 3 + j], markWeights.data[m * 3 + j]])
const spotsOf = ({ to, at = [] }: Control): Spot[] => {
  const goes = new Map<number, V3>()
  for (const [m, t] of Object.entries(to)) goes.set(+m, t), twin(+m) !== +m && goes.set(twin(+m), [-t[0], t[1], t[2]])
  const points = at.flatMap(([p, t]) => (p[0] === 0 ? [[p, t]] : [[p, t], [[-p[0], p[1], p[2]], [-t[0], t[1], t[2]]]]) as [V3, V3][])
  return [
    ...Array.from({ length: 68 }, (_, m): Spot => ({ on: ofMark(m), to: goes.get(m) ?? [0, 0, 0], weight: goes.has(m) ? 2 : 1 })),
    ...points.map(([p, t]): Spot => ({ on: [[like(p, (v) => zone.data[v] === Region.skin), 1]], to: t, weight: 2 })),
  ]
}

/** Solves A x = b for a symmetric matrix that is a little larger than zero. */
function solve(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length, x = b.slice()
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let sum = A[i][j]
    for (let k = 0; k < j; k++) sum -= A[i][k] * A[j][k]
    A[i][j] = i === j ? Math.sqrt(sum) : sum / A[j][j]
  }
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= A[i][k] * x[k]; x[i] /= A[i][i] }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= A[k][i] * x[k]; x[i] /= A[i][i] }
  return x
}

/** The field made smooth over `soft` mm. What does not move counts as well, so that it runs out towards the ear and behind the edge of its region. */
function softened(field: Float32Array, soft: number, size = 3): Float32Array<ArrayBuffer> {
  const moves = Array.from({ length: count }, (_, v) => v).filter((v) => zone.data[v] <= Region.mouth || zone.data[v] === Region.ear), by = 2 * soft, cells = new Map<string, number[]>()
  const key = (p: readonly number[]) => p.map((n) => Math.floor(n / by)).join()
  for (const v of moves) { const k = key(place(v)); cells.get(k)?.push(v) ?? cells.set(k, [v]) }
  const out = field.slice()
  for (const v of moves) {
    if (zone.data[v] === Region.ear) continue
    const p = place(v), c = p.map((n) => Math.floor(n / by)), sum = [0, 0, 0].slice(0, size)
    let all = 0
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const u of cells.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? []) {
      const d = ((P[u * 3] - p[0]) ** 2 + (P[u * 3 + 1] - p[1]) ** 2 + (P[u * 3 + 2] - p[2]) ** 2) / soft ** 2
      if (d > 4) continue
      const w = (1 - d / 4) ** 3
      all += w
      for (let n = 0; n < size; n++) sum[n] += w * field[u * size + n]
    }
    for (let n = 0; n < size; n++) out[v * size + n] = (sum[n] / all) * smoothstep(1, 14, earGap[v])
  }
  return out
}

/** how much of a likely face is given up for a mark that is a millimetre off */
const LIKELY = 0.12, AROUND = 11
function fieldOf(control: Control): Float32Array {
  const spots = spotsOf(control)
  const rows = spots.flatMap(({ on, to, weight }) => [0, 1, 2].map((k) => ({ by: Float64Array.from({ length: modes }, (_, m) => weight * unit[m] * on.reduce((sum, [v, w]) => sum + w * identity.data[(m * count + v) * 3 + k], 0)), to: weight * to[k] })))
  const A = Array.from({ length: modes }, (_, i) => Float64Array.from({ length: modes }, (_, j) => rows.reduce((sum, r) => sum + r.by[i] * r.by[j], i === j ? LIKELY : 0)))
  const x = solve(A, Float64Array.from({ length: modes }, (_, i) => rows.reduce((sum, r) => sum + r.by[i] * r.to, 0)))
  const raw = new Float32Array(count * 3)
  for (let m = 0; m < modes; m++) for (let i = 0, w = x[m] * unit[m]; i < raw.length; i++) raw[i] += w * identity.data[m * count * 3 + i]
  const cut = Float32Array.from({ length: count }, (_, v) => (zone.data[v] > Region.mouth || zone.data[v] === Region.ear ? 0 : control.region(place(v)) * smoothstep(1, 14, earGap[v])))
  const { soft, stops } = control, region = soft ? softened(cut, soft, 1) : cut, stop = (of: Float32Array, size: number) => stops && of.forEach((_, i) => (of[i] *= stops(place(Math.floor(i / size)))))
  stop(region, 1)
  let field = new Float32Array(count * 3)
  for (let v = 0; v < count; v++) for (let k = 0; k < 3; k++) field[v * 3 + k] = (region[v] * (raw[v * 3 + k] + (k ? 1 : -1) * raw[mirror[v] * 3 + k])) / 2
  // what the region took away from the marks comes back around each of them
  const share = (on: Spot['on'], of: ArrayLike<number>, step = 1, k = 0) => on.reduce((sum, [v, w]) => sum + w * of[v * step + k], 0)
  const held = spots.map((spot) => ({ ...spot, within: share(spot.on, region), p: [0, 1, 2].map((k) => share(spot.on, P, 3, k)) as V3 })).filter(({ within }) => within > (soft ? 0.02 : 0.12)), near = (a: V3, b: V3) => Math.exp(-((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) / (2 * (AROUND + (soft ?? 0) / 2) ** 2))
  for (let pass = 0; pass < (soft ? 6 : 3); pass++) for (let k = 0; k < 3; k++) {
    if (soft && !k) stop((field = softened(field, soft)), 3)
    const c = solve(held.map((a, i) => Float64Array.from(held, (b, j) => near(a.p, b.p) + (i === j ? 0.05 : 0))), Float64Array.from(held, ({ on, to, within }) => (to[k] - share(on, field, 3, k)) / within))
    for (let v = 0; v < count; v++) if (region[v]) { const p = place(v); field[v * 3 + k] += region[v] * held.reduce((sum, a, i) => sum + c[i] * near(p, a.p), 0) }
  }
  return field
}

/** Lids, eyeball and all that lies on it go aside together and keep their form; the skin between the eyes and beside them gives way. */
const APART = 1.15
function apart(): Float32Array {
  const field = new Float32Array(count * 3)
  for (let v = 0; v < count; v++) {
    const [x, y, z] = place(v), ax = Math.abs(x), eye = Math.hypot((ax - 31) / 1.15, y - 302)
    if (z < 60 || zone.data[v] === Region.ear || (zone.data[v] > Region.mouth && zone.data[v] > 8)) continue
    const held = zone.data[v] === 7 || zone.data[v] === 8 || zone.data[v] === Region.lid
    field[v * 3] = Math.sign(x) * APART * (held ? 1 : smoothstep(7, 15.5, ax) * smoothstep(42, 15, eye) * smoothstep(1, 14, earGap[v]))
  }
  return field
}

const fields = FACE_TRAITS.map((name) => (name === 'eyes' ? new Float32Array(count * 3) : name === 'eyeSpacing' ? apart() : fieldOf(CONTROLS[name])))
const LEAST = 0.02, at: number[] = [], start = [0], rows: number[][] = []
FACE_TRAITS.forEach((name, t) => {
  const field = fields[t], by: number[] = []
  for (let v = 0; v < count; v++) { const p = field.subarray(v * 3, v * 3 + 3); if (Math.hypot(...p) > LEAST) at.push(v), by.push(...p) }
  rows.push(by)
  start.push(at.length)
  const moved = Array.from({ length: 68 }, (_, m) => ofMark(m).reduce((s, [v, w]) => s.map((a, k) => a + w * field[v * 3 + k]), [0, 0, 0])), asked = name in CONTROLS ? spotsOf(CONTROLS[name as keyof typeof CONTROLS]).slice(0, 68).map((s) => s.to) : undefined
  let most = 0
  for (let v = 0; v < count; v++) most = Math.max(most, Math.hypot(...field.subarray(v * 3, v * 3 + 3)))
  console.log(name.padEnd(12), `${by.length / 3} points, at most ${most.toFixed(2)} mm`, asked ? `marks off by at most ${Math.max(...moved.map((p, m) => Math.hypot(...p.map((v, k) => v - asked[m][k])))).toFixed(2)}; held ones move ${Math.max(...moved.map((p, m) => (Math.hypot(...asked[m]) ? 0 : Math.hypot(...p)))).toFixed(2)}` : '')
})
const scale = rows.map((by) => Math.max(1e-9, ...by.map(Math.abs)) / 127)
if (process.argv.includes('--write')) {
  const own = {
    ...tables,
    /** metres for one standard deviation, x y z of the points in `traitAt`, those of one control after the other from `traitStart` on */
    traitStart: { data: Uint16Array.from(start), shape: [start.length] }, traitAt: { data: Uint16Array.from(at), shape: [at.length] },
    traitBy: { data: Int8Array.from(rows.flatMap((by, t) => by.map((v) => Math.round(v / scale[t])))), shape: [at.length * 3], scale: scale.map((s) => s / 1000) },
    /** the same for the middle of both eyeballs */
    traitEyes: { data: Float32Array.from(FACE_TRAITS.flatMap((name) => (name === 'eyeSpacing' ? [APART / 1000, 0, 0, -APART / 1000, 0, 0] : [0, 0, 0, 0, 0, 0]))), shape: [FACE_TRAITS.length, 6] },
  }
  const bytes = gzipSync(pack(own), { level: 9 })
  writeFileSync(FILE, bytes)
  console.log(`${bytes.length} bytes`)
}
