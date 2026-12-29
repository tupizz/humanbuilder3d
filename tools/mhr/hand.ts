/**
 * The hand: how long it and its fingers are, and what the makers' own hand numbers leave out: knuckles and cords on the
 * back, flesh around the fingers, nails. The relief is drawn by eye on the average hand, metres.
 */
import { vertexNormals } from '../../src/person/part.ts'
import { add, cross, dot, sub, unit, type M3, type V3 } from './algebra.ts'
import { line } from './forms.ts'

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
const times = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s]
const bell = (v: number, wide: number) => Math.exp(-((v / wide) ** 2))

/**
 * The makers' net has a lump at the root of the index finger, beside the fold of the thumb, and a hollow under it: vertices of the left hand
 * and how far each goes out along the skin, millimetres. The same vertices of the right hand come RIGHT later.
 */
const LUMP = [[4715, -0.26], [4716, 0.1], [4717, -0.23], [4718, -0.48], [4719, -0.52], [4765, 0.41], [4766, 0.48], [4771, 0.31], [4809, 0.42], [4810, 0.52]], RIGHT = 3331

interface Finger { side: string; name: string; joints: V3[]; along: V3[]; back: V3[]; across: V3[] }

export function hand(skin: Float32Array, triangles: Uint32Array, at: (joint: string) => V3, turn: (joint: string) => M3, share: (names: RegExp) => Float32Array) {
  const n = skin.length, count = n / 3, p = (v: number): V3 => [skin[v * 3], skin[v * 3 + 1], skin[v * 3 + 2]]
  const put = (out: Float32Array, v: number, d: V3, w: number) => d.forEach((c, k) => (out[v * 3 + k] += c * w))
  const fingers: Finger[] = ['l', 'r'].flatMap((side) => FINGERS.map((name) => {
    const names = [1, 2, 3, '_null'].map((k) => `${side}_${name}${k}`), joints = names.map(at), along = [0, 1, 2].map((k) => unit(sub(joints[k + 1], joints[k])))
    const back = along.map((d, k) => { const r = turn(names[k]), axis: V3 = [r[2], r[5], r[8]]; return unit(times(cross(axis, d), -1)) })
    return { side, name, joints, along, back, across: along.map((d, k) => unit(cross(d, back[k]))) }
  }))
  const parts = fingers.map((f) => [1, 2, 3].map((k) => share(new RegExp(`^${f.side}_${f.name}${k === 3 ? '(3|_null)' : k}$`))))

  // ---- lengths: the whole hand from the wrist, and the fingers from their knuckles
  const whole = new Float32Array(n), long = new Float32Array(n), wholeJoint = new Map<string, V3>(), longJoint = new Map<string, V3>()
  for (const side of ['l', 'r']) {
    const wrist = at(`${side}_wrist`), of = share(new RegExp(`^${side}_(wrist|thumb|index|middle|ring|pinky)(\\d|_null)?$`))
    for (let v = 0; v < count; v++) if (of[v]) put(whole, v, sub(p(v), wrist), of[v])
    for (const name of ['pinky0', 'thumb0', ...FINGERS.flatMap((f) => [1, 2, 3, '_null'].map((k) => f + k))]) wholeJoint.set(`${side}_${name}`, sub(at(`${side}_${name}`), wrist))
  }
  fingers.forEach((f, i) => {
    let start: V3 = [0, 0, 0]
    const starts = [0, 1, 2].map((k) => { const s = start; start = add(start, sub(f.joints[k + 1], f.joints[k])); longJoint.set(`${f.side}_${f.name}${k < 2 ? k + 2 : '_null'}`, start); return s })
    for (let k = 0; k < 3; k++) for (let v = 0; v < count; v++) if (parts[i][k][v]) put(long, v, add(starts[k], times(f.along[k], dot(sub(p(v), f.joints[k]), f.along[k]))), parts[i][k][v])
  })

  // ---- relief
  const knuckles = new Float32Array(n), flesh = new Float32Array(n)
  for (const side of ['l', 'r']) {
    const own = fingers.filter((f) => f.side === side), wrist = at(`${side}_wrist`), four = own.slice(1), palm = share(new RegExp(`^${side}_(wrist|thumb0|pinky0|index1|middle1|ring1|pinky1)$`))
    const forward = unit(sub(four[1].joints[0], wrist)), back = unit(four.map((f) => f.back[0]).reduce((a, b) => add(a, b))), across = unit(cross(forward, back))
    for (let v = 0; v < count; v++) {
      if (!palm[v]) continue
      const heads = four.map((f) => sub(p(v), f.joints[0])), up = dot(sub(p(v), four[1].joints[0]), back), top = line([-0.004, 0], [0.006, 1])(up) * palm[v]
      if (!top) continue
      let d = 0
      four.forEach((f, i) => {
        const a = dot(heads[i], forward), c = dot(heads[i], across)
        d += 0.0019 * bell(a, 0.009) * bell(c, 0.0065)
        // the cord runs from the knuckle to the middle of the wrist
        const way = sub(wrist, f.joints[0]), t = dot(heads[i], way) / dot(way, way), beside = dot(sub(heads[i], times(way, t)), across)
        d += 0.0009 * line([0, 0], [0.12, 1], [0.5, 0.6], [0.8, 0])(t) * (bell(beside, 0.0035) - 0.35)
        if (i) {
          const middle = times(add(four[i - 1].joints[0], f.joints[0]), 0.5), q = sub(p(v), middle)
          d -= 0.0016 * bell(dot(q, forward) + 0.001, 0.009) * bell(dot(q, across), 0.005)
        }
      })
      put(knuckles, v, back, d * top)
    }
  }
  fingers.forEach((f, i) => {
    const thumb = f.name === 'thumb', size = thumb ? 1.2 : f.name === 'pinky' ? 0.82 : 1
    for (let v = 0; v < count; v++) for (let k = 0; k < 3; k++) {
      const w = parts[i][k][v]
      if (!w) continue
      const q = sub(p(v), f.joints[k]), a = dot(q, f.along[k]), b = dot(q, f.back[k]), c = dot(q, f.across[k]), length = Math.hypot(...sub(f.joints[k + 1], f.joints[k])), r = Math.hypot(b, c) || 1
      // the bones stand out at the two joints inside the finger, most to the sides and over the back
      const near = (k ? bell(a, 0.0055) * (k === 1 ? 1 : 0.6) : 0) + (k < 2 ? bell(a - length, 0.0055) * (k ? 0.6 : 1) : 0), shaft = line([0.15, 0], [0.5, 1], [0.85, 0])(a / length) * (k < 2 ? 1 : 0)
      const out = add(times(f.back[k], b / r), times(f.across[k], c / r)), over = line([-0.5, 0], [0.3, 1])(b / r)
      put(knuckles, v, out, w * size * over * (0.0006 * near - 0.0003 * shaft))
      // flesh lies thickest at the root and leaves the tip slim
      const root = k === 0 ? line([-0.1, 0], [0.35, 1], [1, 0.75])(a / length) : k === 1 ? line([0, 0.75], [0.5, 0.8], [1, 0.5])(a / length) : line([0, 0.5], [0.8, 0.3])(a / length)
      put(flesh, v, out, w * root)
    }
  })

  const even = new Float32Array(n), normals = vertexNormals(skin, triangles)
  for (const [left, h] of LUMP) for (const v of [left, left + RIGHT]) put(even, v, [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]], h / 1000)

  // ---- nails: a plate over the last bone, its rim drawn onto a round outline
  const nail = new Uint8Array(count), plate = new Float32Array(n)
  fingers.forEach((f, i) => {
    const width = { thumb: 0.0072, index: 0.0055, middle: 0.0058, ring: 0.0055, pinky: 0.0046 }[f.name]!, last = parts[i][2]
    const local = Array.from({ length: count }, (_, v) => v).filter((v) => last[v] > 0.7).map((v) => { const q = sub(p(v), f.joints[2]); return { v, a: dot(q, f.along[2]), b: dot(q, f.back[2]), c: dot(q, f.across[2]) } })
    const tip = Math.max(...local.map((q) => q.a)), half = width * 1.2, middle = tip - 0.0012 - half, top = Math.max(...local.filter((q) => Math.abs(q.a - middle) < 0.004).map((q) => q.b))
    // a rounded square: 1 on the rim
    const rim = (a: number, c: number) => (Math.abs((a - middle) / half) ** 3 + Math.abs(c / width) ** 3) ** (1 / 3)
    for (const { v, a, b, c } of local) {
      const r = rim(a, c)
      if (b < 0 || r > 1.3) continue
      if (r < 1.12) nail[v] = 1
      const s = r > 0.72 && r < 1.12 ? 1 / r : 1, na = middle + (a - middle) * s, nc = c * s
      const curve = top + 0.0003 - (nc * nc) / (2 * width * 1.5) - 0.0009 * line([-1, 1], [0.2, 0])((na - middle) / half) - 0.0008 * line([0.3, 0], [1, 1])((na - middle) / half)
      const held = r < 1.12 ? 0.75 : 0
      put(plate, v, add(add(times(f.along[2], na - a), times(f.across[2], nc - c)), times(f.back[2], (curve - b) * held - (r >= 1.12 ? 0.0003 : 0))), 1)
    }
  })
  return { sizes: [whole, long], joints: [wholeJoint, longJoint], knuckles, flesh, even, plate, nail }
}
