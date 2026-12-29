/**
 * Joint correctives, computed for each person from their own shape. A driver pose is skinned twice: the plain
 * linear way the GPU does it, and a better way that keeps volume, flattens what would cross at a fold and
 * relaxes pinches. The difference, taken back to the rest pose, is the morph target.
 */
import type { Measures } from '../person/measure.ts'
import { cross, dot, length, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { vertexNormals } from '../person/part.ts'
import type { Body } from './build.ts'
import { SIDES } from './frames.ts'
import type { Angles } from './joints.ts'
import { forward as forwardOf, skin, skinMatrices, type World } from './pose.ts'
import { press, relieve, sheet, soften, solve, unfold, type Start } from './raise.ts'
import { localRotations, restJoints } from './formulaRig.ts'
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
    out.push(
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

/** how far the deltoid swells, in metres, on an average arm */
const CAP = 0.007
/** Heights of the arm, in degrees, at which the shoulder is solved. */
const HEIGHTS = [60, 90, 120, 150, 178]
/** Raised in front, at the side, and at the side with the arm turned outwards, as when a hand goes behind the head. */
const WAYS = ['forward', 'side', 'turned'] as const
type Way = (typeof WAYS)[number]
const TURNED = 90

interface Raise {
  name: string
  side: 'l' | 'r'
  way: Way
  height: number
}
const solved = (way: Way) => (way === 'turned' ? [90, 120, 150] : HEIGHTS)
const RAISES: Raise[] = SIDES.flatMap((side) => WAYS.flatMap((way) => solved(way).map((height) => ({ name: `arm_${way}_${height}_${side}`, side, way, height }))))

/** the upper arm turns inwards on its way up in front and outwards on its way up at the side */
const usualTurn = (height: number) => 60 * Math.max(0, (height - 60) / 120)

function raisedPose(way: Way, height: number): Angles {
  const turn = usualTurn(height) * deg, up = height * deg
  // an elbow beside the head also goes back a little
  const back = way === 'turned' ? (25 * deg * (height - 60)) / 90 : 0
  const arm = way === 'forward' ? { flex: up, rot: turn } : { flex: back, abd: Math.acos(Math.cos(up) / Math.cos(back)), rot: -(way === 'turned' && height > 60 ? TURNED * deg : turn) }
  // hand and elbow as at rest, so that only the shoulder can change the volume
  return { l: { arm: { ...arm, elbow: 11 * deg } } }
}

function raiseWeight({ side, way, height }: Raise, a: Angles): number {
  const arm = a[side]?.arm ?? {}
  const flex = Math.max(0, arm.flex ?? 0), abd = Math.max(0, arm.abd ?? 0)
  if (flex + abd === 0) return 0
  const up = Math.acos(Math.max(-1, Math.min(1, Math.cos(flex) * Math.cos(abd)))) / deg
  const ahead = flex ** 2 / (flex ** 2 + abd ** 2)
  const i = HEIGHTS.indexOf(height), below = i ? HEIGHTS[i - 1] : 35, above = HEIGHTS[i + 1] ?? Infinity
  const near = up <= height ? Math.max(0, (up - below) / (height - below)) : above === Infinity ? 1 : Math.max(0, (above - up) / (above - height))
  if (way === 'forward') return near * ahead
  const usual = usualTurn(height)
  const turned = solved('turned').includes(height) ? Math.max(0, Math.min(1, (-(arm.rot ?? 0) / deg - usual) / (TURNED - usual))) : 0
  return near * (1 - ahead) * (way === 'turned' ? turned : 1 - turned)
}

export const CORRECTIVES = list()

export function correctiveWeights(a: Angles): Record<string, number> {
  return Object.fromEntries([...CORRECTIVES.map((c) => [c.name, c.weight(a)]), ...RAISES.map((r) => [r.name, raiseWeight(r, a)])])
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

/** Offsets from plain skinning taken back to the rest pose, through the inverse of each vertex's blended matrix. */
function backToRest(body: Body, matrices: Float64Array, moved: Float32Array): Float32Array {
  const delta = new Float32Array(moved.length)
  for (let v = 0; v < moved.length / 3; v++) {
    const d = [moved[v * 3], moved[v * 3 + 1], moved[v * 3 + 2]]
    if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 1e-5) continue
    const a = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    for (let k = 0; k < 4; k++) {
      const w = body.skinWeight[v * 4 + k]
      const b = body.skinIndex[v * 4 + k] * 12
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) a[r * 3 + c] += w * matrices[b + r * 4 + c]
    }
    const inv = [a[4] * a[8] - a[5] * a[7], a[2] * a[7] - a[1] * a[8], a[1] * a[5] - a[2] * a[4], a[5] * a[6] - a[3] * a[8], a[0] * a[8] - a[2] * a[6], a[2] * a[3] - a[0] * a[5], a[3] * a[7] - a[4] * a[6], a[1] * a[6] - a[0] * a[7], a[0] * a[4] - a[1] * a[3]]
    let det = a[0] * inv[0] + a[1] * inv[3] + a[2] * inv[6]
    // a matrix blended across a very large turn collapses; then the correction is taken as it is
    if (det < 0.25) {
      delta.set(d, v * 3)
      continue
    }
    for (let r = 0; r < 3; r++) delta[v * 3 + r] = (inv[r * 3] * d[0] + inv[r * 3 + 1] * d[1] + inv[r * 3 + 2] * d[2]) / det
  }
  return delta
}

/** The triangles within `reach` of a point at rest, and the pairs of them that share an edge, each by its first corner. */
function around(body: Body, centre: Vec3, reach: number) {
  const triangles: number[] = [], edges: number[] = [], open = new Map<number, number>()
  const count = body.positions.length / 3
  for (let t = 0; t < body.indices.length; t += 3) {
    const f = body.indices.subarray(t, t + 3)
    if (f.some((v) => Math.hypot(...sub([body.positions[v * 3], body.positions[v * 3 + 1], body.positions[v * 3 + 2]], centre)) > reach)) continue
    for (let k = 0; k < 3; k++) {
      const a = f[k], b = f[(k + 1) % 3], key = Math.min(a, b) * count + Math.max(a, b)
      const other = open.get(key)
      if (other === undefined) open.set(key, triangles.length)
      else edges.push(other, triangles.length)
    }
    triangles.push(...f)
  }
  return { triangles: Uint32Array.from(triangles), edges: Uint32Array.from(edges) }
}

/** The solved shoulders of one way up, from the lowest arm up: each height starts from the answer below it. */
function raisedShoulders(body: Body, m: Measures, near: Uint32Array[], way: Way, wanted: (name: string) => boolean, out: Record<string, Float32Array>) {
  const { count, faces, refine } = body.cage, side = 'l'
  const rest = restJoints(m), s = m.stature / 1.7
  const at = (v: number): Vec3 => [body.positions[v * 3], body.positions[v * 3 + 1], body.positions[v * 3 + 2]]
  const shoulder = rest[bone(`upperarm_${side}`)], upper = sub(rest[bone(`lowerarm_${side}`)], shoulder)
  const own = [`clavicle_${side}`, `scapula_${side}`, `shoulder_half_${side}`, `upperarm_${side}`, `upperarm_twist_01_${side}`].map(bone)
  const share = (v: number, bones: number[]) => [0, 1, 2, 3].reduce((sum, k) => sum + (bones.includes(body.skinIndex[v * 4 + k]) ? body.skinWeight[v * 4 + k] : 0), 0)
  const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  const firm = (v: number): number => {
    const p = sub(at(v), shoulder), along = dot(p, upper) / dot(upper, upper)
    const away = length(p) / s
    // the arm holds from the end of the deltoid on, the trunk from a hand's breadth round the joint
    const arm = share(v, own.slice(2))
    if (arm > 0.5 || along > 0.35) return along > 0.66 ? Infinity : 0.002 + 3 * ease(0.4, 0.66, along) ** 2
    // the side of the ribs lets the skin slide a long way up
    const down = Math.max(0, -p[1]) / s, wide = 0.27 + Math.min(0.12, down)
    if (away > wide || Math.sign(at(v)[0]) !== Math.sign(shoulder[0]) || body.seam.includes(v)) return Infinity
    return 0.01 + 3 * ease(0.1, wide, away) ** 2
  }
  const net = sheet(count, at, faces, firm)
  const first = Float64Array.from(body.positions.subarray(0, count * 3))
  const still = faces.filter((f) => f.every((v) => net.index[v] < 0))
  const volume = (p: Float64Array, of: number[][]) => {
    let six = 0
    for (const f of of) for (let k = 1; k + 1 < f.length; k++) {
      const a = f[0] * 3, b = f[k] * 3, c = f[k + 1] * 3
      six += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])
    }
    return six / 6
  }
  // the fine skin round each shoulder, to open what the solve left folded
  const patch = { l: around(body, shoulder, 0.3 * s), r: around(body, rest[bone('upperarm_r')], 0.3 * s) }
  // the two walls that can meet under a low arm
  const walls = (which: 'l' | 'r') => {
    const joint = rest[bone(`upperarm_${which}`)], pick = [`shoulder_half_${which}`, `upperarm_${which}`, `upperarm_twist_01_${which}`].map(bone)
    const under = [...new Set(patch[which].triangles)].filter((v) => at(v)[1] < joint[1] - 0.03 * s)
    return { arm: under.filter((v) => share(v, pick) > 0.5), ribs: under.filter((v) => share(v, pick) <= 0.5) }
  }
  const meet = { l: walls('l'), r: walls('r') }
  // the deltoid bunches into a thick cap as it shortens
  const cap = (which: 'l' | 'r') => {
    const joint = rest[bone(`upperarm_${which}`)], axis = sub(rest[bone(`lowerarm_${which}`)], joint), reach = dot(axis, axis)
    const out = normalize([Math.sign(joint[0]) * -axis[1], Math.abs(axis[0]), 0])
    return [...new Set(patch[which].triangles)].flatMap((v) => {
      const p = sub(at(v), joint), along = dot(p, axis) / reach, round = sub(p, scale(axis, along)), side = dot(round, out) / (length(round) || 1)
      const much = ease(-0.25, 0.05, along) * (1 - ease(0.15, 0.55, along)) * ease(-0.3, 0.6, side)
      return much > 0.01 ? [{ v, much }] : []
    })
  }
  const caps = { l: cap('l'), r: cap('r') }
  const settle = (moved: Float32Array, linear: Float32Array, matrices: Float64Array, which: 'l' | 'r', height: number) => {
    const skinned = refine(moved, 3).map((d, i) => d + linear[i])
    const normals = vertexNormals(skinned, body.indices), swell = CAP * (m.girth.biceps / 0.32) * ease(50, 150, height)
    for (const { v, much } of caps[which]) for (let c = 0; c < 3; c++) skinned[v * 3 + c] += swell * much * normals[v * 3 + c]
    relieve(skinned, body.positions, patch[which].triangles)
    unfold(skinned, patch[which].triangles, patch[which].edges, near)
    if (height <= 90) press(skinned, meet[which].arm, meet[which].ribs, body.indices, near)
    return backToRest(body, matrices, skinned.map((x, i) => x - linear[i]))
  }
  // The armpit is a crease only while the arm hangs. Raised, its floor stretches into a round hollow.
  const floor: Vec3 = [shoulder[0] - 0.01 * s, shoulder[1] - 0.08 * s, shoulder[2]]
  const pit = net.free.map((v) => 0.6 * Math.exp(-((length(sub(at(v), floor)) / (0.06 * s)) ** 2)))
  const whole = volume(first, faces)
  let before = first
  let start: Start = { positions: Float64Array.from(net.free.flatMap(at)), turns: Float64Array.from({ length: net.free.length * 9 }, (_, i) => (i % 9 % 4 ? 0 : 1)) }
  // the right side is the left one in the mirror
  const twin = net.free.map((v) => {
    const [x, y, z] = at(v)
    let best = -1, near = Infinity
    for (let u = 0; u < count; u++) {
      const d = (body.positions[u * 3] + x) ** 2 + (body.positions[u * 3 + 1] - y) ** 2 + (body.positions[u * 3 + 2] - z) ** 2
      if (d < near) (near = d), (best = u)
    }
    return best
  })
  const highest = Math.max(0, ...RAISES.filter((r) => r.way === way && wanted(r.name)).map((r) => r.height))
  for (const height of HEIGHTS.filter((h) => h <= highest)) {
    const pose = raisedPose(way, height)
    const world = forwardOf(rest, { rotations: localRotations(m, pose), translation: [0, 0, 0] })
    const matrices = skinMatrices(rest, world)
    const linear = skin(body.positions, body.skinIndex, body.skinWeight, matrices)
    const posed = Float64Array.from(linear.subarray(0, count * 3))
    // the search begins with the last answer carried on by the bones
    net.free.forEach((v, i) => { for (let c = 0; c < 3; c++) start.positions[i * 3 + c] += posed[v * 3 + c] - before[v * 3 + c] })
    before = posed
    start = solve(net, posed, start, whole - volume(posed, still))
    const [name, other] = SIDES.map((s) => `arm_${way}_${height}_${s}`)
    if (!solved(way).includes(height) || (!wanted(name) && !wanted(other))) continue
    const smooth = soften(net, start.positions, pit, 20 * ((height - 60) / 120) ** 1.5)
    const moved = new Float32Array(count * 3)
    net.free.forEach((v, i) => { for (let c = 0; c < 3; c++) moved[v * 3 + c] = smooth[i * 3 + c] - linear[v * 3 + c] })
    if (wanted(name)) out[name] = settle(moved, linear, matrices, 'l', height)
    if (!wanted(other)) continue
    const mirrored = new Float32Array(count * 3)
    net.free.forEach((v, i) => { for (let c = 0; c < 3; c++) mirrored[twin[i] * 3 + c] = (c ? 1 : -1) * moved[v * 3 + c] })
    const across = skinMatrices(rest, forwardOf(rest, { rotations: localRotations(m, { r: pose.l }), translation: [0, 0, 0] }))
    out[other] = settle(mirrored, skin(body.positions, body.skinIndex, body.skinWeight, across), across, 'r', height)
  }
}

export function computeCorrectives(body: Body, m: Measures, near: Uint32Array[], names?: string[]): Record<string, Float32Array> {
  const rest = restJoints(m)
  const count = body.positions.length / 3
  const out: Record<string, Float32Array> = {}
  for (const corrective of CORRECTIVES) {
    if (names && !names.includes(corrective.name)) continue
    const world = forwardOf(rest, { rotations: localRotations(m, corrective.pose), translation: [0, 0, 0] })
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
    if (corrective.hinge) {
      contact(body, world, ids, corrective.hinge, target)
      relax(2)
      contact(body, world, ids, corrective.hinge, target)
    }

    out[corrective.name] = backToRest(body, matrices, target.map((t, i) => t - linear[i]))
  }
  const wanted = (name: string) => !names || names.includes(name)
  for (const way of WAYS) if (RAISES.some((r) => r.way === way && wanted(r.name))) raisedShoulders(body, m, near, way, wanted, out)
  return out
}
