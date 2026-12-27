/**
 * Joint correctives, computed for each person from their own shape. A driver pose is skinned twice: the plain
 * linear way the GPU does it, and a better way that keeps volume, flattens what would cross at a fold and
 * relaxes pinches. The difference, taken back to the rest pose, is the morph target.
 */
import type { Measures } from '../person/measure.ts'
import { cross, dot, length, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import type { Body } from './build.ts'
import { localRotations, type Angles } from './joints.ts'
import { forward, skin, skinMatrices, type World } from './pose.ts'
import { restJoints } from './rig.ts'
import { bone, BONES, PARENTS } from './skeleton.ts'

const deg = Math.PI / 180

interface Hinge {
  joint: string
  /** bones at whose far ends the two sides of the fold point */
  above: string
  below: string
  /** everything hanging from this bone counts as the far side */
  far: string
  /** gap kept at the joint, as a share of the limb radius */
  soft: number
}

interface Corrective {
  name: string
  /** full strength pose */
  pose: Angles
  weight(a: Angles): number
  /** bones whose vertices may move */
  bones: string[]
  hinge?: Hinge
  relax: number
  /** how much of the volume-keeping blend to take, 1 if absent */
  volume?: number
  /** side whose armpit opens between its two walls */
  armpit?: 'l' | 'r'
  /** muscle that swells when the joint closes: along `from`-`to`, on the side facing the fold */
  bulge?: { from: string; to: string; amount: number }
}

const ramp = (v: number, from: number, to: number) => Math.max(0, Math.min(1.1, (v - from) / (to - from)))
// A fold computed for a fully closed joint dents the skin when a part of it is applied half way, so hinge
// correctives wait until the joint is well bent and then ease in.
const fold = (v: number, from: number, to: number) => ramp(v, from, to) ** 1.5

function list(): Corrective[] {
  const out: Corrective[] = []
  for (const s of ['l', 'r'] as const) {
    const girdle = [`clavicle_${s}`, `scapula_${s}`, `upperarm_${s}`, `upperarm_twist_01_${s}`, 'spine_03']
    out.push(
      {
        name: `shoulder_flexion_${s}`,
        pose: { [s]: { arm: { flex: 170 * deg, rot: 55 * deg } } },
        weight: (a) => ramp(a[s]?.arm?.flex ?? 0, 30 * deg, 170 * deg),
        bones: girdle,
        // blending rotations bloats a shoulder, so this one only relaxes the pinch
        volume: 0.2,
        relax: 16,
        armpit: s,
      },
      {
        name: `shoulder_abduction_${s}`,
        pose: { [s]: { arm: { abd: 165 * deg } } },
        weight: (a) => ramp(a[s]?.arm?.abd ?? 0, 50 * deg, 165 * deg) * (1 - ramp(a[s]?.arm?.flex ?? 0, 20 * deg, 110 * deg)),
        bones: girdle,
        // blending rotations bloats a shoulder, so this one only relaxes the pinch
        volume: 0.2,
        relax: 16,
        armpit: s,
      },
      {
        name: `elbow_flexion_${s}`,
        pose: { [s]: { arm: { elbow: 140 * deg } } },
        weight: (a) => fold(a[s]?.arm?.elbow ?? 0, 60 * deg, 140 * deg),
        bones: [`upperarm_${s}`, `lowerarm_${s}`, `lowerarm_twist_01_${s}`],
        hinge: { joint: `lowerarm_${s}`, above: `upperarm_${s}`, below: `hand_${s}`, far: `lowerarm_${s}`, soft: 0.1 },
        relax: 3,
        bulge: { from: `upperarm_${s}`, to: `lowerarm_${s}`, amount: 0.011 },
      },
      {
        name: `hip_flexion_${s}`,
        pose: { [s]: { leg: { flex: 115 * deg } } },
        weight: (a) => fold(a[s]?.leg?.flex ?? 0, 45 * deg, 115 * deg),
        bones: [`thigh_${s}`, `thigh_twist_01_${s}`, 'pelvis', 'spine_01'],
        hinge: { joint: `thigh_${s}`, above: 'spine_02', below: `calf_${s}`, far: `thigh_${s}`, soft: 0.16 },
        // blended as rotations the buttock swells into a ball; a bent hip stretches it flat
        volume: 0.15,
        relax: 22,
      },
      {
        name: `knee_flexion_${s}`,
        pose: { [s]: { leg: { knee: 145 * deg } } },
        weight: (a) => fold(a[s]?.leg?.knee ?? 0, 70 * deg, 145 * deg),
        bones: [`thigh_${s}`, `thigh_twist_01_${s}`, `calf_${s}`, `calf_twist_01_${s}`],
        hinge: { joint: `calf_${s}`, above: `thigh_${s}`, below: `foot_${s}`, far: `calf_${s}`, soft: 0.06 },
        relax: 4,
      },
    )
  }
  out.push({
    name: 'spine_flexion',
    pose: { spine: { flex: 60 * deg } },
    weight: (a) => ramp(a.spine?.flex ?? 0, 5 * deg, 60 * deg),
    bones: ['pelvis', 'spine_01', 'spine_02', 'spine_03'],
    relax: 8,
  })
  return out
}

export const CORRECTIVES = list()

export function correctiveWeights(a: Angles): Record<string, number> {
  return Object.fromEntries(CORRECTIVES.map((c) => [c.name, c.weight(a)]))
}

/** Dual quaternion skinning of some vertices: rotations blend as rotations, so twists keep their volume. */
function dualQuaternion(body: Body, rest: Vec3[], world: World, ids: number[], out: Float32Array) {
  const real = world.rotation
  const dual = real.map((q, i) => {
    const [x, y, z, w] = q
    const r = rest[i]
    // translation that takes a rest point through this bone: p - R rest
    const tx = 2 * (y * r[2] - z * r[1]), ty = 2 * (z * r[0] - x * r[2]), tz = 2 * (x * r[1] - y * r[0])
    const t: Vec3 = [
      world.position[i][0] - (r[0] + w * tx + (y * tz - z * ty)),
      world.position[i][1] - (r[1] + w * ty + (z * tx - x * tz)),
      world.position[i][2] - (r[2] + w * tz + (x * ty - y * tx)),
    ]
    return [0.5 * (t[0] * w + t[1] * z - t[2] * y), 0.5 * (-t[0] * z + t[1] * w + t[2] * x), 0.5 * (t[0] * y - t[1] * x + t[2] * w), -0.5 * (t[0] * x + t[1] * y + t[2] * z)]
  })
  for (const v of ids) {
    const q = [0, 0, 0, 0], d = [0, 0, 0, 0]
    const first = real[body.skinIndex[v * 4]]
    for (let k = 0; k < 4; k++) {
      const w = body.skinWeight[v * 4 + k]
      if (!w) continue
      const b = body.skinIndex[v * 4 + k]
      const sign = real[b][0] * first[0] + real[b][1] * first[1] + real[b][2] * first[2] + real[b][3] * first[3] < 0 ? -w : w
      for (let c = 0; c < 4; c++) (q[c] += sign * real[b][c]), (d[c] += sign * dual[b][c])
    }
    const l = Math.hypot(q[0], q[1], q[2], q[3])
    const [x, y, z, w] = q.map((n) => n / l)
    const [dx, dy, dz, dw] = d.map((n) => n / l)
    const p = [body.positions[v * 3], body.positions[v * 3 + 1], body.positions[v * 3 + 2]]
    const cx = y * p[2] - z * p[1] + w * p[0], cy = z * p[0] - x * p[2] + w * p[1], cz = x * p[1] - y * p[0] + w * p[2]
    out[v * 3] = p[0] + 2 * (y * cz - z * cy) + 2 * (w * dx - dw * x + y * dz - z * dy)
    out[v * 3 + 1] = p[1] + 2 * (z * cx - x * cz) + 2 * (w * dy - dw * y + z * dx - x * dz)
    out[v * 3 + 2] = p[2] + 2 * (x * cy - y * cx) + 2 * (w * dz - dw * z + x * dy - y * dx)
  }
}

const isUnder = (b: number, root: number): boolean => (b < 0 ? false : b === root || isUnder(PARENTS[b], root))

/** Where the two sides of a fold would pass through each other, press both onto the plane between them. */
function contact(body: Body, world: World, ids: number[], hinge: Hinge, target: Float32Array) {
  const joint = world.position[bone(hinge.joint)]
  const up = normalize(sub(world.position[bone(hinge.above)], joint))
  const down = normalize(sub(world.position[bone(hinge.below)], joint))
  const open = length(cross(up, down))
  if (open < 0.05) return
  const normal = normalize(sub(up, down))
  const inner = normalize([up[0] + down[0], up[1] + down[1], up[2] + down[2]])
  const far = bone(hinge.far)
  const farBones = BONES.map((_, i) => isUnder(i, far))
  for (const v of ids) {
    const p: Vec3 = [target[v * 3] - joint[0], target[v * 3 + 1] - joint[1], target[v * 3 + 2] - joint[2]]
    const depth = dot(p, inner)
    if (depth <= 0 || length(p) > 0.3) continue
    let share = 0
    for (let k = 0; k < 4; k++) if (farBones[body.skinIndex[v * 4 + k]]) share += body.skinWeight[v * 4 + k]
    // +1 belongs above the plane, -1 below, in between is skin that folds onto it
    const belongs = Math.max(-1, Math.min(1, (0.5 - share) * 3))
    const side = dot(p, normal)
    const gap = 0.012 * hinge.soft * belongs
    const past = belongs >= 0 ? Math.min(0, side - gap) : Math.max(0, side - gap)
    const push = -past * Math.min(1, depth / 0.025) * Math.min(1, Math.abs(belongs) + 0.35)
    // flesh that is pressed spreads sideways
    const spread = Math.min(0.012, Math.abs(push) * 0.18)
    const across = normalize(cross(normal, inner))
    const lateral = Math.sign(dot(p, across))
    for (let c = 0; c < 3; c++) target[v * 3 + c] += normal[c] * push + across[c] * lateral * spread
  }
}

/**
 * Pectoral in front, latissimus with teres behind: two strings from the ribs to the upper arm. A raised arm
 * pulls them taut, so the skin stands up along both and sinks in between.
 */
function armpit(m: Measures, side: 'l' | 'r', matrices: Float64Array, ids: number[], reached: Float32Array, target: Float32Array) {
  const s = m.stature / 1.7
  const { shoulder, elbow } = m.joints
  const half = m.breadth.chest / 2, front = m.depth.chest / 2
  const through = (name: string, [x, y, z]: Vec3): Vec3 => {
    const b = bone(name) * 12, px = side === 'l' ? x : -x
    return [0, 1, 2].map((r) => matrices[b + r * 4] * px + matrices[b + r * 4 + 1] * y + matrices[b + r * 4 + 2] * z + matrices[b + r * 4 + 3]) as Vec3
  }
  const arm = (z: number): Vec3 => [shoulder[0] + (elbow[0] - shoulder[0]) * 0.3, shoulder[1] + (elbow[1] - shoulder[1]) * 0.3, shoulder[2] + z]
  const ribs = (z: number, y: number) => through('spine_03', [half * 0.86, y, z])
  const f0 = ribs(front * 0.62, m.heights.chest - 0.01 * s), f1 = through(`upperarm_${side}`, arm(0.035 * s))
  const b0 = ribs(-front * 0.62, m.heights.chest - 0.05 * s), b1 = through(`upperarm_${side}`, arm(-0.035 * s))
  const start = scale([f0[0] + b0[0], f0[1] + b0[1], f0[2] + b0[2]], 0.5), end = scale([f1[0] + b1[0], f1[1] + b1[1], f1[2] + b1[2]], 0.5)
  const along = sub(end, start), size = dot(along, along)
  const outward: Vec3 = [side === 'l' ? 1 : -1, 0, 0]
  const hill = (v: number) => Math.max(0, 1 - v * v) ** 2
  for (const v of ids) {
    const p: Vec3 = [target[v * 3], target[v * 3 + 1], target[v * 3 + 2]]
    const t = dot(sub(p, start), along) / size
    if (t < -0.2 || t > 1.2) continue
    const a = Math.max(0, Math.min(1, t))
    const at = (q0: Vec3, q1: Vec3, c: number) => q0[c] + (q1[c] - q0[c]) * a
    const back = at(b0, b1, 2), ahead = at(f0, f1, 2)
    const middle = (ahead + back) / 2, reach = Math.max(0.03 * s, (ahead - back) / 2)
    // only the skin that looks outwards
    const out = ((p[0] - (at(f0, f1, 0) + at(b0, b1, 0)) / 2) * outward[0]) / s
    const facing = Math.max(0, Math.min(1, (out + 0.05) / 0.04))
    const u = (p[2] - middle) / reach
    const push = (0.007 * (hill((u - 0.95) / 0.55) + hill((u + 0.95) / 0.55)) - 0.02 * hill(u / 0.85)) * s * hill((t - 0.5) / 0.7) * facing * Math.min(1, reached[v] * 2)
    target[v * 3] += outward[0] * push
  }
}

export interface Topology { near: Uint32Array[] }

export function computeCorrectives(body: Body, m: Measures, near: Uint32Array[], names?: string[]): Record<string, Float32Array> {
  const rest = restJoints(m)
  const count = body.positions.length / 3
  const out: Record<string, Float32Array> = {}
  for (const corrective of CORRECTIVES) {
    if (names && !names.includes(corrective.name)) continue
    const world = forward(rest, { rotations: localRotations(m, corrective.pose), translation: [0, 0, 0] })
    const matrices = skinMatrices(rest, world)
    const linear = skin(body.positions, body.skinIndex, body.skinWeight, matrices)
    const movers = new Set(corrective.bones.map(bone))
    const reach = new Float32Array(count)
    const ids: number[] = []
    for (let v = 0; v < count; v++) {
      let w = 0
      for (let k = 0; k < 4; k++) if (movers.has(body.skinIndex[v * 4 + k])) w += body.skinWeight[v * 4 + k]
      // a blend of two bones or more is what a joint is
      const mixed = 1 - Math.max(body.skinWeight[v * 4], body.skinWeight[v * 4 + 1])
      reach[v] = Math.min(1, w * 3) * Math.min(1, mixed * 5 + 0.15)
      if (reach[v] > 0.02) ids.push(v)
    }
    const target = linear.slice()
    const volume = target.slice()
    dualQuaternion(body, rest, world, ids, volume)
    for (const v of ids) for (let c = 0; c < 3; c++) target[v * 3 + c] += (volume[v * 3 + c] - linear[v * 3 + c]) * reach[v] * (corrective.volume ?? 1)

    if (corrective.bulge) {
      const a = world.position[bone(corrective.bulge.from)], b = world.position[bone(corrective.bulge.to)]
      const axis = sub(b, a)
      const front = normalize(rest[bone('head')] && [0, 0, 1])
      const size = corrective.bulge.amount * (m.girth.biceps / 0.32)
      for (const v of ids) {
        const p: Vec3 = [target[v * 3] - a[0], target[v * 3 + 1] - a[1], target[v * 3 + 2] - a[2]]
        const t = dot(p, axis) / dot(axis, axis)
        if (t < 0.25 || t > 0.95) continue
        const radial = sub(p, scale(axis, t))
        const facing = dot(normalize(radial), front)
        if (facing <= 0) continue
        const swell = size * Math.sin((Math.PI * (t - 0.25)) / 0.7) * facing ** 2
        for (let c = 0; c < 3; c++) target[v * 3 + c] += front[c] * swell
      }
    }

    const next = new Float32Array(ids.length * 3)
    const relax = (rounds: number) => {
      for (let round = 0; round < rounds; round++) {
        ids.forEach((v, i) => {
          for (let c = 0; c < 3; c++) {
            let sum = 0
            for (const j of near[v]) sum += target[j * 3 + c]
            next[i * 3 + c] = target[v * 3 + c] + (round % 2 ? -0.55 : 0.6) * reach[v] * (sum / near[v].length - target[v * 3 + c])
          }
        })
        ids.forEach((v, i) => target.set(next.subarray(i * 3, i * 3 + 3), v * 3))
      }
    }
    relax(corrective.relax)
    if (corrective.armpit) {
      armpit(m, corrective.armpit, matrices, ids, reach, target)
      relax(8)
    }
    if (corrective.hinge) {
      contact(body, world, ids, corrective.hinge, target)
      relax(2)
      contact(body, world, ids, corrective.hinge, target)
    }

    // back to the rest pose through the inverse of each vertex's blended matrix
    const delta = new Float32Array(count * 3)
    for (const v of ids) {
      const a = [0, 0, 0, 0, 0, 0, 0, 0, 0]
      for (let k = 0; k < 4; k++) {
        const w = body.skinWeight[v * 4 + k]
        const b = body.skinIndex[v * 4 + k] * 12
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) a[r * 3 + c] += w * matrices[b + r * 4 + c]
      }
      const d = [target[v * 3] - linear[v * 3], target[v * 3 + 1] - linear[v * 3 + 1], target[v * 3 + 2] - linear[v * 3 + 2]]
      const inv = [a[4] * a[8] - a[5] * a[7], a[2] * a[7] - a[1] * a[8], a[1] * a[5] - a[2] * a[4], a[5] * a[6] - a[3] * a[8], a[0] * a[8] - a[2] * a[6], a[2] * a[3] - a[0] * a[5], a[3] * a[7] - a[4] * a[6], a[1] * a[6] - a[0] * a[7], a[0] * a[4] - a[1] * a[3]]
      let det = a[0] * inv[0] + a[1] * inv[3] + a[2] * inv[6]
      // a matrix blended across a very large turn collapses; then the correction is taken as it is
      if (det < 0.25) {
        delta.set(d, v * 3)
        continue
      }
      for (let r = 0; r < 3; r++) delta[v * 3 + r] = (inv[r * 3] * d[0] + inv[r * 3 + 1] * d[1] + inv[r * 3 + 2] * d[2]) / det
    }
    out[corrective.name] = delta
  }
  return out
}
