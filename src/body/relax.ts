/** Evens out the creases that the bones leave around the shoulder: the skin there keeps its own relief and loses the corners. Behind a knee that is far bent it keeps thigh and calf from passing through each other. */
import { dot, normalize, sub, type Vec3 } from '../person/vec.ts'
import { bone, PARENTS } from './skeleton.ts'

/** how far round the joint the skin is evened out, metres, for a shoulder that stands THICK or less from the line of the arm */
const REACH = 0.14, THICK = 0.055, ROUNDS = 12
/** from the joint of the shoulder to the top of the armpit, and how far the pit goes in when the arm is up, metres; the depth is by eye */
const TOP: Vec3 = [0.02, -0.107, 0], DEPTH = 0.02
/** a raised arm keeps no more of the cap of the shoulder than this over the middle of the arm, metres, by eye */
const CAP = 0.015
/** the shoulder takes its raised form while the arm goes from the first to the second, radians from hanging; at rest it hangs at 0.74 */
const RISES = [0.8, 1.4]
/** thigh and calf are kept apart from the first bend of the knee on, and wholly at the second, radians: below it they do not touch. In the last SOFT metres they give way; both by eye */
const MEETS = [1.76, 2.2], SOFT = 0.006

export interface Relax {
  vertex: Uint32Array
  /** 0 at the border, 1 around the joint */
  share: Float32Array
  /** the neighbours of each vertex, as places in `near` */
  start: Uint32Array
  near: Uint32Array
  /** every vertex that is read, the ones that move first */
  read: Uint32Array
  /** what evening out takes away at rest, given back turned with the bones while the arm hangs: folded over a raised one it would cut through itself */
  relief: Float32Array
  /** how the cap of the shoulder spreads when the arm is up */
  spread: Float32Array
  scale: number
  /** left arm, then right: how long it is, which way it hangs at rest, and the top of its armpit */
  arms: { long: number; along: Vec3; top: Vec3; joint: Vec3 }[]
  /** for each vertex that moves: the arm it belongs to, and how much of the pit it has */
  side: Uint8Array
  pit: Float32Array
  knees: Knee[]
}

/** The skin on the inner side of a knee: and how much each vertex has of it. */
export interface Knee { thigh: number; calf: number; foot: number; joints: Vec3[]; vertex: Uint32Array; share: Float32Array }

const ramp = (v: number) => {
  const t = Math.min(1, Math.max(0, v))
  return t * t * (3 - 2 * t)
}

/** Goes on in the two arrays by turns and says which one holds the end. */
function even({ vertex, start, near }: Relax, now: Float64Array, next: Float64Array, rounds = ROUNDS): Float64Array {
  next.set(now)
  for (let round = 0; round < rounds; round++) {
    for (let i = 0, n = 0; i < vertex.length; i++) {
      const to = start[i + 1], half = 0.5 / (to - n)
      let x = 0, y = 0, z = 0
      for (; n < to; n++) {
        const o = near[n] * 3
        x += now[o]
        y += now[o + 1]
        z += now[o + 2]
      }
      next[i * 3] = now[i * 3] * 0.5 + x * half
      next[i * 3 + 1] = now[i * 3 + 1] * 0.5 + y * half
      next[i * 3 + 2] = now[i * 3 + 2] * 0.5 + z * half
    }
    ;[now, next] = [next, now]
  }
  return now
}

/** The vertices that have a share, in the order the triangles name them, the neighbours of each, and all that are read for them. */
function around(indices: Uint32Array, share: Float32Array): Pick<Relax, 'vertex' | 'start' | 'near' | 'read'> {
  const place = new Int32Array(share.length).fill(-1), list = new Uint32Array(share.length), room = new Uint32Array(share.length + 1)
  let n = 0
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]
    if (!share[v]) continue
    if (place[v] < 0) (list[n] = v), (place[v] = n++)
    // a triangle has two neighbours for each corner, most of them known from the triangle beside it
    room[place[v] + 1] += 2
  }
  for (let i = 0; i < n; i++) room[i + 1] += room[i]
  const beside = new Uint32Array(room[n]), end = room.slice(0, n), start = new Uint32Array(n + 1)
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]
    if (!share[v]) continue
    const p = place[v], t = i - (i % 3)
    for (let k = t; k < t + 3; k++) {
      const w = indices[k]
      let at = w === v ? -1 : room[p]
      while (at >= 0 && at < end[p] && beside[at] !== w) at++
      if (at === end[p]) beside[end[p]++] = w
    }
  }
  const vertex = list.slice(0, n), near = new Uint32Array(beside.length)
  let all = n, to = 0
  for (let i = 0; i < n; i++) {
    for (let k = room[i]; k < end[i]; k++) {
      const w = beside[k]
      if (place[w] < 0) (list[all] = w), (place[w] = all++)
      near[to++] = place[w]
    }
    start[i + 1] = to
  }
  return { vertex, start, near: near.slice(0, to), read: list.slice(0, all) }
}

function kneeOf(side: 'l' | 'r', positions: Float32Array, rest: Vec3[], scale: number): Knee {
  const bones = ['thigh', 'calf', 'foot'].map((name) => bone(`${name}_${side}`)), [thigh, calf, foot] = bones, joint = rest[calf], vertex: number[] = [], share: number[] = []
  for (let v = 0; v < positions.length / 3; v++) {
    const x = positions[v * 3], inner = ((joint[0] - x) * Math.sign(joint[0])) / scale, y = Math.abs(positions[v * 3 + 1] - joint[1]) / scale, ahead = (positions[v * 3 + 2] - joint[2]) / scale
    if (inner <= 0 || x * joint[0] < 0 || y >= 0.25 || ahead >= 0.03) continue
    vertex.push(v)
    share.push(ramp(inner / 0.025) * ramp((0.25 - y) / 0.05) * ramp((0.03 - ahead) / 0.02))
  }
  return { thigh, calf, foot, joints: bones.map((b) => rest[b]), vertex: Uint32Array.from(vertex), share: Float32Array.from(share) }
}

/** `scale` is the size of this person against the average one. */
export function relaxed(positions: Float32Array, indices: Uint32Array, rest: Vec3[], scale: number): Relax {
  const count = positions.length / 3, share = new Float32Array(count)
  const arms = ['l', 'r'].map((s) => {
    const joint = rest[bone(`upperarm_${s}`)], elbow = rest[bone(`lowerarm_${s}`)], long = Math.hypot(...sub(elbow, joint)), out = Math.sign(joint[0])
    return { joint, long, along: sub(elbow, joint).map((v) => v / long) as Vec3, top: [joint[0] + out * TOP[0] * scale, joint[1] + TOP[1] * scale, joint[2] + TOP[2] * scale] as Vec3 }
  })
  // how far a vertex stands from the line of the arm, how far along it, and how much it faces away from the trunk
  const about = (v: number, { joint, along }: Relax['arms'][number]) => {
    const from = sub([positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]], joint), down = dot(from, along), off = sub(from, along.map((c) => c * down) as Vec3), far = Math.hypot(...off) || 1
    return { down, off, far, outer: (off[0] * -along[1] * Math.sign(joint[0]) + off[1] * Math.abs(along[0])) / far }
  }
  /** how far the outer side of an arm stands from its line, between two places along it, metres */
  const thick = (arm: Relax['arms'][number], from: number, to: number) => {
    let sum = 0, n = 0
    const [x, y, z] = arm.joint, near = (0.151 * scale) ** 2 + (Math.max(Math.abs(from), Math.abs(to)) * arm.long * 1.001) ** 2
    for (let v = 0; v < count; v++) {
      if ((positions[v * 3] - x) ** 2 + (positions[v * 3 + 1] - y) ** 2 + (positions[v * 3 + 2] - z) ** 2 > near) continue
      const { down, far, outer } = about(v, arm)
      if (outer > 0.7 && far < 0.15 * scale && down > from * arm.long && down < to * arm.long) (sum += far), n++
    }
    return sum / n
  }
  const middle = arms.map((arm) => thick(arm, 0.44, 0.6))
  // the skin of a heavy shoulder lies further out
  const reach = arms.map((arm) => REACH * scale + Math.max(0, thick(arm, 0, 0.2) - THICK * scale))
  for (let v = 0; v < count; v++) {
    const i = +(positions[v * 3] < 0), j = arms[i].joint
    share[v] = ramp((1 - Math.hypot(positions[v * 3] - j[0], positions[v * 3 + 1] - j[1] + 0.05 * scale, positions[v * 3 + 2] - j[2]) / reach[i]) * 2)
  }
  const { vertex, start, near, read } = around(indices, share)
  const n = vertex.length, side = new Uint8Array(n), pit = new Float32Array(n), own = new Float32Array(n), points = new Float64Array(read.length * 3)
  for (let i = 0; i < n; i++) {
    const v = vertex[i] * 3, { top } = arms[(side[i] = +(positions[v] < 0))], x = (positions[v] - top[0]) / scale, y = (positions[v + 1] - top[1]) / scale, z = (positions[v + 2] - top[2]) / scale
    // between the two folds of the armpit
    pit[i] = Math.exp(-((x * x + y * y) / 0.055 ** 2) - (z / 0.036) ** 2)
    own[i] = share[vertex[i]]
  }
  for (let i = 0; i < points.length; i++) points[i] = positions[read[(i / 3) | 0] * 3 + (i % 3)]
  const area: Relax = { vertex, share: own, start, near, read, relief: new Float32Array(n * 3), spread: new Float32Array(n * 3), scale, arms, side, pit, knees: [kneeOf('l', positions, rest, scale), kneeOf('r', positions, rest, scale)] }
  const smooth = even(area, points.slice(), points.slice())
  for (let i = 0; i < area.relief.length; i++) area.relief[i] = points[i] - smooth[i]
  const over = new Float64Array(read.length * 3)
  vertex.forEach((v, i) => {
    const { down, off, far, outer } = about(v, arms[side[i]]), by = Math.max(0, far - middle[side[i]] - CAP * scale) * ramp(outer / 0.7) * ramp((down / scale + 0.09) / 0.06)
    for (let k = 0; k < 3; k++) over[i * 3 + k] = (-off[k] / far) * by
  })
  area.spread.set(even(area, over, over.slice(), 3).subarray(0, area.spread.length))
  return area
}

/**
 * The 3x4 matrix that takes each vertex to its place, 12 numbers per vertex; the bones of a vertex come heaviest first. `only` names the vertices wanted.
 * Most have four bones, and for those a loop over the twelve would take twice as long.
 */
export function blend(m: Float64Array, skinIndex: Uint16Array, skinWeight: Float32Array, only: Uint32Array, out: Float64Array = new Float64Array(skinIndex.length * 3)): Float64Array {
  for (let i = 0; i < only.length; i++) {
    const v = only[i] * 4, t = v * 3, w = skinWeight[v], x = skinWeight[v + 1], y = skinWeight[v + 2], z = skinWeight[v + 3], a = skinIndex[v] * 12
    if (z > 0) {
      const b = skinIndex[v + 1] * 12, c = skinIndex[v + 2] * 12, d = skinIndex[v + 3] * 12
      out[t] = w * m[a] + x * m[b] + y * m[c] + z * m[d]
      out[t + 1] = w * m[a + 1] + x * m[b + 1] + y * m[c + 1] + z * m[d + 1]
      out[t + 2] = w * m[a + 2] + x * m[b + 2] + y * m[c + 2] + z * m[d + 2]
      out[t + 3] = w * m[a + 3] + x * m[b + 3] + y * m[c + 3] + z * m[d + 3]
      out[t + 4] = w * m[a + 4] + x * m[b + 4] + y * m[c + 4] + z * m[d + 4]
      out[t + 5] = w * m[a + 5] + x * m[b + 5] + y * m[c + 5] + z * m[d + 5]
      out[t + 6] = w * m[a + 6] + x * m[b + 6] + y * m[c + 6] + z * m[d + 6]
      out[t + 7] = w * m[a + 7] + x * m[b + 7] + y * m[c + 7] + z * m[d + 7]
      out[t + 8] = w * m[a + 8] + x * m[b + 8] + y * m[c + 8] + z * m[d + 8]
      out[t + 9] = w * m[a + 9] + x * m[b + 9] + y * m[c + 9] + z * m[d + 9]
      out[t + 10] = w * m[a + 10] + x * m[b + 10] + y * m[c + 10] + z * m[d + 10]
      out[t + 11] = w * m[a + 11] + x * m[b + 11] + y * m[c + 11] + z * m[d + 11]
      continue
    }
    for (let c = 0; c < 12; c++) out[t + c] = w * m[a + c]
    for (let k = v + 1; skinWeight[k] > 0; k++) for (let c = 0, by = skinWeight[k], b = skinIndex[k] * 12; c < 12; c++) out[t + c] += by * m[b + c]
  }
  return out
}

const CHEST = bone('spine_03') * 12, UPPER = [bone('upperarm_l') * 12, bone('upperarm_r') * 12], DOWN: Vec3 = [0, -1, 0]
/** how far each arm is up, 0 to 1, and the way from its armpit into the body */
const ups = new Float64Array(2), inward = new Float64Array(6)
/** One row of a bone turns `v`. */
const row = (m: Float64Array, o: number, v: Vec3) => m[o] * v[0] + m[o + 1] * v[1] + m[o + 2] * v[2]
function raise({ arms }: Relax, m: Float64Array): void {
  for (let i = 0; i < 2; i++) {
    const { along, joint, top } = arms[i], o = UPPER[i]
    const angle = Math.acos(Math.max(-1, Math.min(1, row(m, o, along) * row(m, CHEST, DOWN) + row(m, o + 4, along) * row(m, CHEST + 4, DOWN) + row(m, o + 8, along) * row(m, CHEST + 8, DOWN))))
    // from the middle between where the arm and where the chest take the armpit
    const into = (r: number) => row(m, o + r, joint) + m[o + r + 3] - (row(m, o + r, top) + m[o + r + 3] + (row(m, CHEST + r, top) + m[CHEST + r + 3])) / 2
    const x = into(0), y = into(4), z = into(8), long = Math.hypot(x, y, z) || 1
    ups[i] = ramp((angle - RISES[0]) / (RISES[1] - RISES[0]))
    inward[i * 3] = x / long
    inward[i * 3 + 1] = y / long
    inward[i * 3 + 2] = z / long
  }
}

/** Thigh and calf stop at the plane halfway between them. Adds to `offset`; `turns` gets the matrices of these vertices. */
function apart({ thigh, calf, foot, joints, vertex, share }: Knee, scale: number, positions: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, m: Float64Array, offset: Float32Array, turns: Float64Array): void {
  const place = (b: number, p: Vec3): Vec3 => [row(m, b * 12, p) + m[b * 12 + 3], row(m, b * 12 + 4, p) + m[b * 12 + 7], row(m, b * 12 + 8, p) + m[b * 12 + 11]]
  const knee = place(calf, joints[1]), up = normalize(sub(place(thigh, joints[0]), knee)), down = normalize(sub(place(foot, joints[2]), knee))
  const bent = ramp((Math.PI - Math.acos(Math.max(-1, Math.min(1, dot(up, down)))) - MEETS[0]) / (MEETS[1] - MEETS[0]))
  if (!bent) return
  const across = normalize(sub(up, down)), back = normalize([up[0] + down[0], up[1] + down[1], up[2] + down[2]]), soft = SOFT * scale
  blend(m, skinIndex, skinWeight, vertex, turns)
  for (let i = 0; i < vertex.length; i++) {
    const v = vertex[i] * 3, t = v * 4, X = positions[v] + offset[v], Y = positions[v + 1] + offset[v + 1], Z = positions[v + 2] + offset[v + 2]
    const a = turns[t], b = turns[t + 1], c = turns[t + 2], d = turns[t + 4], e = turns[t + 5], f = turns[t + 6], g = turns[t + 8], h = turns[t + 9], j = turns[t + 10]
    const from: Vec3 = [a * X + b * Y + c * Z + turns[t + 3] - knee[0], d * X + e * Y + f * Z + turns[t + 7] - knee[1], g * X + h * Y + j * Z + turns[t + 11] - knee[2]], deep = dot(from, back)
    if (deep <= 0) continue
    let low = 0
    for (let k = vertex[i] * 4, end = k + 4; k < end; k++) if (skinIndex[k] === calf || PARENTS[skinIndex[k]] === calf) low += skinWeight[k]
    // skin that belongs to both halves alike lies in the plane itself
    const own = low > 0.5 ? -1 : 1, high = dot(from, across) * own, kept = high > soft ? high : high < -soft ? 0 : (high + soft) ** 2 / (4 * soft)
    const by = own * (kept * ramp(Math.abs(low - 0.5) / 0.15) - high) * share[i] * bent * ramp(deep / (0.02 * scale))
    // back to before the bones
    const p = e * j - f * h, q = f * g - d * j, r = d * h - e * g, whole = a * p + b * q + c * r, help = (by * Math.min(1, Math.max(0, (whole - 0.02) / 0.03))) / whole
    if (!help) continue
    const x = across[0] * help, y = across[1] * help, z = across[2] * help
    offset[v] += p * x + (c * h - b * j) * y + (b * f - c * e) * z
    offset[v + 1] += q * x + (a * j - c * g) * y + (c * d - a * f) * z
    offset[v + 2] += r * x + (b * g - a * h) * y + (a * e - b * d) * z
  }
}

let points = new Float64Array(0), smoothed = [points, points]

/** Adds to `offset`, which moves the skin before the bones do. `turns` holds the blended matrix of every vertex in `read`. */
export function relax(area: Relax, positions: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, matrices: Float64Array, offset: Float32Array, turns = blend(matrices, skinIndex, skinWeight, area.read)): void {
  const { read, vertex, share, relief, spread, side, pit, scale } = area
  raise(area, matrices)
  if (points.length < read.length * 3) {
    points = new Float64Array(read.length * 3)
    smoothed = [new Float64Array(points.length), new Float64Array(points.length)]
  }
  for (let i = 0, l = 0; i < vertex.length; i++, l += 3) {
    const v = vertex[i] * 3, up = ups[side[i]]
    offset[v] += spread[l] * up
    offset[v + 1] += spread[l + 1] * up
    offset[v + 2] += spread[l + 2] * up
  }
  for (let i = 0, l = 0; i < read.length; i++, l += 3) {
    const v = read[i] * 3, t = v * 4, x = positions[v] + offset[v], y = positions[v + 1] + offset[v + 1], z = positions[v + 2] + offset[v + 2]
    points[l] = turns[t] * x + turns[t + 1] * y + turns[t + 2] * z + turns[t + 3]
    points[l + 1] = turns[t + 4] * x + turns[t + 5] * y + turns[t + 6] * z + turns[t + 7]
    points[l + 2] = turns[t + 8] * x + turns[t + 9] * y + turns[t + 10] * z + turns[t + 11]
  }
  smoothed[0].set(points)
  const smooth = even(area, smoothed[0], smoothed[1])
  for (let i = 0; i < vertex.length; i++) {
    const t = vertex[i] * 12, a = turns[t], b = turns[t + 1], c = turns[t + 2], d = turns[t + 4], e = turns[t + 5], f = turns[t + 6], g = turns[t + 8], h = turns[t + 9], j = turns[t + 10]
    // back to before the bones; where they press the skin flat there is no way back, so the help fades out before that
    const p = e * j - f * h, q = f * g - d * j, r = d * h - e * g, whole = a * p + b * q + c * r
    const help = (share[i] * Math.min(1, Math.max(0, (whole - 0.05) / 0.2))) / whole
    if (!(help > 0)) continue
    const up = ups[side[i]], to = side[i] * 3, keep = 1 - up, deep = up * pit[i] * DEPTH * scale
    const l = i * 3, u = relief[l] * keep, v = relief[l + 1] * keep, w = relief[l + 2] * keep, o = vertex[i] * 3
    const x = (smooth[l] + a * u + b * v + c * w + inward[to] * deep - points[l]) * help, y = (smooth[l + 1] + d * u + e * v + f * w + inward[to + 1] * deep - points[l + 1]) * help, z = (smooth[l + 2] + g * u + h * v + j * w + inward[to + 2] * deep - points[l + 2]) * help
    offset[o] += p * x + (c * h - b * j) * y + (b * f - c * e) * z
    offset[o + 1] += q * x + (a * j - c * g) * y + (c * d - a * f) * z
    offset[o + 2] += r * x + (b * g - a * h) * y + (a * e - b * d) * z
  }
  kneel(area, positions, skinIndex, skinWeight, matrices, offset, turns)
}

/** The part of `relax` behind the knees, where no vertex goes by another. It fills `turns` itself. */
export function kneel({ knees, scale }: Pick<Relax, 'knees' | 'scale'>, positions: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, matrices: Float64Array, offset: Float32Array, turns: Float64Array): void {
  for (const knee of knees) apart(knee, scale, positions, skinIndex, skinWeight, matrices, offset, turns)
}

/** The knees of the vertices that `keep` marks with `as`. */
export const kneesOf = ({ knees }: Relax, keep: Uint8Array, as: 0 | 1): Knee[] => knees.map((knee) => ({ ...knee, vertex: knee.vertex.filter((v) => keep[v] === as), share: knee.share.filter((_, i) => keep[knee.vertex[i]] === as) }))
