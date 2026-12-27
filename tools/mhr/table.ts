/**
 * What can be known of a person without drawing the skin: every place on it moves linearly with the person's numbers,
 * so bones, tape rings and single points are a few numbers each, and the volume is one cubic polynomial.
 */
import { BONES } from '../../src/body/skeleton.ts'
import { add, cross, frame, mulM, sub, toQuat, transpose, type M3, type V3 } from './algebra.ts'
import type { Baked } from './bake.ts'
import { NOTCH } from './bake.ts'
import { MARK } from '../../src/body/skin.ts'
import { FORMS, type Form } from './forms.ts'
import type { Mhr } from './mhr.ts'
import { boneOf, HAND } from './rest.ts'

const DIGITS = ['thumb', 'index', 'middle', 'ring', 'pinky']
const base64 = (data: Float32Array) => Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64')

/** `columns` as the file gives them back, so people are solved on what is shipped. */
export function table(m: Mhr, baked: Baked, columns: Float32Array[], indices: Uint32Array) {
  const C = columns.length, average = columns[0], count = average.length / 3, FORM = C - baked.forms.length, SIZE = FORM - baked.sizes.length
  const at = (name: string) => baked.joints[m.joints.indexOf(name)]
  const row = (v: number) => columns.flatMap((c) => [c[v * 3], c[v * 3 + 1], c[v * 3 + 2]])
  const people = samples(C, SIZE, FORM)
  const place = (x: Float64Array, v: number, k: number) => columns.reduce((s, c, i) => s + x[i] * c[v * 3 + k], 0)

  // ---- bones: where each stands on the average body, then what each size adds
  const own: Record<string, string> = { pelvis: 'root', neck_01: 'c_neck', neck_02: 'c_neck', head: 'c_head', jaw: 'c_jaw', eye_l: 'l_eye', eye_r: 'r_eye' }
  const joint = (name: string): number => {
    const side = name.slice(-1), limb = name.slice(0, -2)
    const same: Record<string, string> = { scapula: 'clavicle', shoulder_half: 'uparm', hip_half: 'upleg', calf_twist_01: 'lowleg_twist2_proc', index_metacarpal: 'wrist', middle_metacarpal: 'wrist', ring_metacarpal: 'wrist', pinky_metacarpal: 'pinky0', hand: 'wrist', foot: 'foot', calf: 'lowleg', lowerarm: 'lowarm', upperarm: 'uparm', thigh: 'upleg' }
    if (name === 'root') return -1
    const theirs = own[name] ?? (same[limb] ? `${side}_${same[limb]}` : m.joints.find((j) => boneOf(j) === name))
    const j = m.joints.indexOf(theirs!)
    if (j < 0) throw new Error(`no joint for ${name}`)
    return j
  }
  const bones = new Float32Array(BONES.length * (baked.sizes.length + 1) * 3)
  BONES.forEach((name, b) => {
    const j = joint(name)
    if (j >= 0) [baked.joints, ...baked.jointSizes].forEach((list, c) => bones.set(list[j], (b * (baked.sizes.length + 1) + c) * 3))
  })

  // ---- volume, one number for every set of three columns
  const T = new Float64Array(C ** 3)
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3]
    for (let q = 0; q < C; q++) {
      const B = columns[q], bx = B[b], by = B[b + 1], bz = B[b + 2]
      if (!bx && !by && !bz) continue
      for (let r = 0; r < C; r++) {
        const D = columns[r], x = (by * D[c + 2] - bz * D[c + 1]) / 6, y = (bz * D[c] - bx * D[c + 2]) / 6, z = (bx * D[c + 1] - by * D[c]) / 6
        if (x || y || z) for (let p = 0, o = q * C + r; p < C; p++) T[p * C * C + o] += columns[p][a] * x + columns[p][a + 1] * y + columns[p][a + 2] * z
      }
    }
  }
  const volume: number[] = [], V = (i: number, j: number, k: number) => T[(i * C + j) * C + k]
  for (let i = 0; i < C; i++) for (let j = i; j < C; j++) for (let k = j; k < C; k++) volume.push((V(i, j, k) + V(i, k, j) + V(j, i, k) + V(j, k, i) + V(k, i, j) + V(k, j, i)) / 6)

  // ---- tape rings: cut once on the average body, afterwards the points ride on the skin
  const limbOf = m.joints.map((_, j) => {
    for (let q = j; q >= 0; q = m.parents[q]) if (m.joints[q] === 'l_uparm') return 1
    else if (m.joints[q] === 'r_uparm') return 2
    else if (m.joints[q] === 'l_upleg') return 3
    else if (m.joints[q] === 'r_upleg') return 4
    return 0
  })
  const limb = Uint8Array.from({ length: count }, (_, v) => {
    const sum = [0, 0, 0, 0, 0]
    for (let k = v * 4; k < v * 4 + 4; k++) sum[limbOf[m.skinIndex[k]]] += m.skinWeight[k]
    return sum.indexOf(Math.max(...sum))
  })
  const ring = (parts: number[], from: V3, normal: V3, skip?: Set<number>) => {
    const z = frame(normal, Math.abs(normal[1]) > 0.8 * Math.hypot(...normal) ? [1, 0, 0] : [0, 1, 0]), n: V3 = [z[2], z[5], z[8]], X: V3 = [z[0], z[3], z[6]], Y: V3 = [z[1], z[4], z[7]]
    const off = (v: number) => average[v * 3] * n[0] + average[v * 3 + 1] * n[1] + average[v * 3 + 2] * n[2] - (from[0] * n[0] + from[1] * n[1] + from[2] * n[2])
    const points: Float64Array[] = []
    for (let t = 0; t < indices.length; t++) {
      const a = indices[t], b = indices[t % 3 === 2 ? t - 2 : t + 1]
      if (a > b || !parts.includes(limb[indices[t - (t % 3)]]) || skip?.has(a) || skip?.has(b)) continue
      const da = off(a), db = off(b)
      if (da > 0 === db > 0) continue
      const s = da / (da - db), point = new Float64Array(C * 2)
      columns.forEach((c, i) => {
        const q = [0, 1, 2].map((k) => c[a * 3 + k] + (c[b * 3 + k] - c[a * 3 + k]) * s)
        point[i * 2] = q[0] * X[0] + q[1] * X[1] + q[2] * X[2]
        point[i * 2 + 1] = q[0] * Y[0] + q[1] * Y[1] + q[2] * Y[2]
      })
      points.push(point)
    }
    // only the points that some person has on the outside of the ring are ever touched by the tape
    const touched = new Set<number>()
    for (const x of people) for (const i of outside(points.map((p) => [0, 1].map((k) => x.reduce((sum, w, c) => sum + w * p[c * 2 + k], 0)) as [number, number]))) touched.add(i)
    return points.filter((_, i) => touched.has(i))
  }
  const hip = at('l_upleg'), knee = at('l_lowleg'), ankle = at('l_foot'), shoulder = at('l_uparm'), elbow = at('l_lowarm'), wrist = at('l_wrist'), neck = at('c_neck'), head = at('c_head')
  const trunk = (s: number): V3 => [0, hip[1] + (shoulder[1] - hip[1]) * s, 0], up: V3 = [0, 1, 0]
  const between = (a: V3, b: V3, s: number) => add(a, sub(b, a).map((v) => v * s))
  const thumb = new Set(Array.from(limb.keys()).filter((v) => [0, 1, 2, 3].some((k) => /_thumb[123_]/.test(m.joints[m.skinIndex[v * 4 + k]]) && m.skinWeight[v * 4 + k] > 0.3)))
  const rings: Record<string, Float64Array[]> = {
    neck: ring([0], between(neck, head, 0.7), sub(head, neck)),
    chest: ring([0], trunk(0.74), up),
    flank: ring([0], trunk(0.39), up),
    waist: ring([0, 3, 4], trunk(0.262), up),
    seat: ring([0, 3, 4], trunk(-0.045), up),
    thigh: ring([3], between(hip, knee, 0.24), sub(knee, hip)),
    lowerThigh: ring([3], between(hip, knee, 0.88), sub(knee, hip)),
    calf: ring([3], between(knee, ankle, 0.3), sub(ankle, knee)),
    upperArm: ring([1], between(shoulder, elbow, 0.5), sub(elbow, shoulder)),
    forearm: ring([1], between(elbow, wrist, 0.18), sub(wrist, elbow)),
    wrist: ring([1], between(elbow, wrist, 0.9), sub(wrist, elbow)),
    ankle: ring([3], between(knee, ankle, 0.88), sub(ankle, knee)),
    palm: ring([1], between(wrist, at('l_middle1'), 0.88), sub(at('l_middle1'), wrist), thumb),
  }

  // ---- single places
  const all = Array.from({ length: count }, (_, v) => v), p = (v: number, k: number) => average[v * 3 + k]
  const best = (list: number[], score: (v: number) => number) => list.reduce((a, b) => (score(b) > score(a) ? b : a))
  const extremes = (sign: 1 | -1) => {
    const near = all.filter((v) => (sign > 0 ? p(v, 1) > p(best(all, (q) => p(q, 1)), 1) - 0.03 : p(v, 1) < 0.02))
    return [...new Set(people.map((x) => best(near, (v) => sign * place(x, v, 1))))]
  }
  const foot = all.filter((v) => limb[v] === 3 && p(v, 1) < 0.05), heel = foot.filter((v) => p(v, 2) < ankle[2] - 0.01 && p(v, 1) < 0.035)
  const hand = all.filter((v) => limb[v] === 1 && [0, 1, 2, 3].reduce((s, k) => s + (/wrist$|index|pinky|middle|ring/.test(m.joints[m.skinIndex[v * 4 + k]]) ? m.skinWeight[v * 4 + k] : 0), 0) > 0.9)
  const index = at('l_index1'), little = at('l_pinky1'), middle = at('l_middle1'), along = frame(sub(index, little), sub(middle, wrist))
  const across = (v: number) => p(v, 0) * along[2] + p(v, 1) * along[5] + p(v, 2) * along[8]
  const reach = (v: number) => (p(v, 0) - wrist[0]) * along[0] + (p(v, 1) - wrist[1]) * along[3] + (p(v, 2) - wrist[2]) * along[6]
  const knuckles = hand.filter((v) => Math.abs(reach(v) / Math.hypot(...sub(middle, wrist)) - 0.88) < 0.12)
  const level = (s: number) => hip[1] + (shoulder[1] - hip[1]) * s
  // chest depth of a woman: the tip of the bust and the back at the same height
  const womanly = (v: number, k: number) => average[v * 3 + k] + 1.4 * columns[2][v * 3 + k] + 0.03 * columns[FORM + FORMS.indexOf('bust')][v * 3 + k]
  const bust = best(all.filter((v) => womanly(v, 0) > 0.04 && womanly(v, 0) < 0.13 && womanly(v, 1) > level(0.62) && womanly(v, 1) < level(0.8)), (v) => womanly(v, 2))
  const back = best(all.filter((v) => womanly(v, 0) > 0 && womanly(v, 0) < 0.13 && Math.abs(womanly(v, 1) - womanly(bust, 1)) < 0.012), (v) => -womanly(v, 2))
  // the front of the trunk on the midline, and the end of the shoulder outside its joint
  const midline = (y: number) => best(all.filter((v) => limb[v] !== 1 && limb[v] !== 2 && p(v, 2) > 0.03 && p(v, 1) > 0.6), (v) => -Math.hypot(p(v, 0) * 3, p(v, 1) - hip[1] - y))
  const outward = (v: number) => p(v, 0) + p(v, 1)
  const points: Record<string, number> = {
    notch: NOTCH, bust, back, chestFront: midline(0.36), ribsFront: midline(0.235), navelFront: midline(0.13), groinFront: midline(0.07),
    innerThigh: best(all.filter((v) => limb[v] === 3 && Math.abs(p(v, 1) - hip[1] + 0.16) < 0.015), (v) => -p(v, 0)),
    deltoid: best(all.filter((v) => limb[v] === 1 && Math.abs(p(v, 2) - shoulder[2]) < 0.02 && Math.abs(p(v, 0) - p(v, 1) - shoulder[0] + shoulder[1] - 0.12) < 0.03), outward),
    heel: best(foot, (v) => -p(v, 2)), toe: best(foot, (v) => p(v, 2)), footIn: best(foot, (v) => -p(v, 0)), footOut: best(foot, (v) => p(v, 0)), heelIn: best(heel, (v) => -p(v, 0)), heelOut: best(heel, (v) => p(v, 0)),
    handIn: best(knuckles, (v) => -across(v)), handOut: best(knuckles, across), fingertip: best(all.filter((v) => limb[v] === 1), reach),
  }

  // the hem over the waist, its front and its back
  const wears = (kind: number) => new Set([...indices].filter((_, i) => baked.mark[(i / 3) | 0] === kind))
  const shorts = wears(MARK.shorts), hem = [...wears(MARK.shirt)].filter((v) => shorts.has(v)), half = (list: number[]) => list.map(row).reduce((sum, r) => sum.map((v, i) => v + r[i])).map((v) => v / list.length)
  const belt = { hemFront: half(hem.filter((v) => p(v, 2) > 0.03)), hemBack: half(hem.filter((v) => p(v, 2) < -0.03)) }

  // every place of one side that may be the furthest back
  const seat = all.filter((v) => p(v, 0) > 0.02 && p(v, 0) < 0.13 && p(v, 1) - hip[1] > -0.1 && p(v, 1) - hip[1] < 0.07 && p(v, 2) < -0.06)

  // ---- how the bones lie at rest, for joints.ts
  const R = (name: string) => baked.rest.rotation[m.joints.indexOf(name)], pre = (name: string) => m.pre[m.joints.indexOf(name)], parent = (name: string) => m.joints[m.parents[m.joints.indexOf(name)]]
  const round = (list: number[]) => list.map((v) => Number(v.toFixed(9)))
  const limbs = Object.fromEntries((['l', 'r'] as const).map((s) => {
    const j = (name: string) => at(`${s}_${name}`), out = s === 'l' ? 1 : -1, upper = sub(j('lowarm'), j('uparm')), fore = sub(j('wrist'), j('lowarm')), hinge = cross(upper, fore)
    const lies = (long: V3, second: V3, neutral: V3) => mulM(frame([0, -1, 0], neutral), transpose(frame(long, second)))
    const outward = cross(sub(j('index1'), j('wrist')), sub(j('pinky1'), j('wrist'))).map((v) => v * out) as V3
    const twist = (name: string) => ({ parent: round(toQuat(mulM(R(parent(name)), pre(name)))), rest: round(toQuat(R(name))), axis: round(column(R(name), 0)) })
    return [s, {
      upperarm: round(toQuat(lies(upper, hinge, [-1, 0, 0]))), lowerarm: round(toQuat(lies(fore, hinge, [-1, 0, 0]))), hand: round(toQuat(lies(sub(j('middle1'), j('wrist')), outward, [out, 0, 0]))),
      fore: round(column(frame(fore, hinge), 2)),
      turns: { upperarm: twist(`${s}_uparm`), thigh: twist(`${s}_upleg`) },
      fingers: Object.fromEntries(DIGITS.map((d) => [d, [1, 2, 3].map((k) => ({ axis: round(column(R(`${s}_${d}${k}`), 2)), bend: HAND[`${d}${k}_rz`] }))])),
    }]
  }))

  const flat = (rows: ArrayLike<number>[]) => base64(Float32Array.from(rows.flatMap((r) => Array.from(r))))
  return {
    data: {
      columns: C, sizes: SIZE, forms: Object.fromEntries(FORMS.map((name, i) => [name, FORM + i])) as Record<Form, number>,
      bones: base64(bones), volume: base64(Float32Array.from(volume)),
      rings: Object.fromEntries(Object.entries(rings).map(([name, r]) => [name, flat(r)])),
      points: { ...Object.fromEntries(Object.entries(points).map(([name, v]) => [name, flat([row(v)])])), hemFront: flat([belt.hemFront]), hemBack: flat([belt.hemBack]) },
      seat: seat.map((v) => flat([row(v)])), crown: extremes(1).map((v) => flat([row(v)])), sole: extremes(-1).map((v) => flat([row(v)])),
      neckAxis: round(column(R('c_neck'), 0)), limbs,
    },
    report: { seat: seat.length, rings: Object.fromEntries(Object.entries(rings).map(([k, r]) => [k, r.length])), points },
  }
}

const column = (r: M3, k: number): V3 => [r[k], r[k + 3], r[k + 6]]

/** People far wider than any the solver may give, always the same ones. */
function samples(columns: number, sizes: number, forms: number): Float64Array[] {
  let q = 11
  const next = () => (q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff
  return Array.from({ length: 1500 }, () => Float64Array.from({ length: columns }, (_, c) => (c === 0 ? 1 : c === sizes - 1 ? next() : c < sizes ? (next() + next() + next() - 1.5) * 4 : c >= forms ? (next() - 0.5) * (FORMS[c - forms] === 'seat' || FORMS[c - forms] === 'waist' || FORMS[c - forms] === 'knee' ? 1 : 0.06) : c === sizes + 9 ? next() * 0.4 - 0.1 : c > sizes + 9 ? next() * 0.2 - 0.1 : next() * 1.6 - 0.8)))
}

function outside(points: [number, number][]): number[] {
  const order = points.map((_, i) => i).sort((a, b) => points[a][0] - points[b][0] || points[a][1] - points[b][1]), out: number[] = []
  for (const list of [order, order.slice().reverse()]) {
    const half: number[] = []
    for (const i of list) {
      while (half.length > 1) {
        const [o, a] = [points[half[half.length - 2]], points[half[half.length - 1]]]
        if ((a[0] - o[0]) * (points[i][1] - o[1]) - (a[1] - o[1]) * (points[i][0] - o[0]) > 0) break
        half.pop()
      }
      half.push(i)
    }
    half.pop()
    out.push(...half)
  }
  return out
}
