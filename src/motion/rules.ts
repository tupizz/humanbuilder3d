/**
 * What every movement must hold, read from a list of finished poses and nothing else: it does not matter whether an
 * engine, a recording or a mix of both made them. `judge` looks at one stretch, `seam` at a steady cycle.
 */
import { LIMITS, type Angles } from '../body/joints.ts'
import { inverse, rotate, type Quat } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { add, dot, normalize, scale, sub, type Vec3 } from '../person/vec.ts'
import { sole } from './feet.ts'
import { centreOfMass, type Rig } from './solver.ts'

const SIDES = ['l', 'r'] as const, PARTS = ['heel', 'ball', 'toe'] as const, deg = Math.PI / 180

/** One moment: every bone in the world. The angles are needed for the limits, the plan for a foot that leaves its place. */
export interface Posed {
  position: Vec3[]
  rotation: Quat[]
  angles?: Angles
  /** where the ankle of each foot that is meant to be on the floor belongs */
  plan?: { l?: Vec3; r?: Vec3 }
}

/** Highest turning speed of each joint in recordings of real people, 95 of 100 strides, degrees a second. */
export const FASTEST = {
  walk: { hip: 261, knee: 432, ankle: 354, shoulder: 152, elbow: 180 },
  // the markers of the ankle glitch in the runs, so its number is only a rough one
  run: { hip: 667, knee: 816, ankle: 960, shoulder: 593, elbow: 498 },
}
type Joint = keyof typeof FASTEST.walk

export interface Stretch {
  /** seconds from the first pose */
  from?: number
  to?: number
  fps?: number
  ground?: (x: number, z: number) => number
  /** the recorded speeds to hold the joints against; without it speed is not judged */
  like?: keyof typeof FASTEST
  /** a foot that turns with the body may move a little more */
  turning?: boolean
  /** the stretch begins or ends in somebody standing still */
  still?: { start?: boolean; end?: boolean }
}

export interface Finding { check: Check; value: number; limit: number; at: string }
export type Check = 'slide mm' | 'sinks mm' | 'leaves its place mm' | 'jolt g' | 'speed x' | 'trembles' | 'knee forwards deg' | 'past a limit deg' | 'same pose twice' | 'not still m/s' | 'hurries in the air %' | 'fall off g' | Stance
/** Somebody standing, places ahead of the middle between the ankles in % of the leg. */
export type Stance = 'stands: knee bent deg' | 'stands: knee ahead %' | 'stands: hip ahead %' | 'stands: mass ahead %' | 'stands: mass behind %'
export const ALLOWED: Record<Check, number> = {
  'slide mm': 5, 'sinks mm': 3, 'leaves its place mm': 15, 'jolt g': 60, 'speed x': 1.5, trembles: 0, 'knee forwards deg': 3, 'past a limit deg': 0.5, 'same pose twice': 0, 'not still m/s': 0.05,
  // seven people running: 1.0 to 2.6 % of their speed, and a fall between 0.7 and 1.1 g
  'hurries in the air %': 5, 'fall off g': 0.3,
  // nine of ten among 114 adults who stood still; the mass of nine of ten was further ahead than the last number
  'stands: knee bent deg': 6.8, 'stands: knee ahead %': 9.2, 'stands: hip ahead %': 15.5, 'stands: mass ahead %': 11, 'stands: mass behind %': -4.9,
}

/** How well a cycle has to meet the next one. Of a run the angle was asked for, place and speed are our own choice. Of a
 *  walk it is what 95 of 100 strides did, 1503 of 137 people (tools/base-movimento/raw.py): nobody walks two strides alike. */
export const JOINS = { walk: { 'place mm': 66, 'speed m/s': 0.55, 'angle deg': 10 }, run: { 'place mm': 5, 'speed m/s': 0.1, 'angle deg': 1 } }

const JOINTS = ['pelvis', 'spine_03', 'head', ...SIDES.flatMap((s) => ['thigh', 'calf', 'foot', 'upperarm', 'lowerarm', 'hand'].map((n) => `${n}_${s}`))]
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(normalize(a), normalize(b))))) / deg

/** Each joint as a direction in the frame of its parent, or a hinge as the angle between its two bones. */
function joints(rig: Rig, p: Posed): Record<string, Vec3 | number> {
  const at = (n: string) => p.position[bone(n)], out: Record<string, Vec3 | number> = {}
  for (const s of SIDES) {
    const thigh = sub(at(`calf_${s}`), at(`thigh_${s}`)), shin = sub(at(`foot_${s}`), at(`calf_${s}`))
    const upper = sub(at(`lowerarm_${s}`), at(`upperarm_${s}`)), fore = sub(at(`hand_${s}`), at(`lowerarm_${s}`))
    const { heel, toe } = sole(rig, p, s)
    out[`hip_${s}`] = normalize(rotate(inverse(p.rotation[bone('pelvis')]), thigh))
    out[`knee_${s}`] = angle(thigh, shin)
    out[`ankle_${s}`] = angle(shin, sub(toe, heel))
    out[`shoulder_${s}`] = normalize(rotate(inverse(p.rotation[bone('spine_03')]), upper))
    out[`elbow_${s}`] = angle(upper, fore)
  }
  return out
}
const apart = (a: Vec3 | number, b: Vec3 | number) => (typeof a === 'number' ? Math.abs(a - (b as number)) : angle(a, b as Vec3))
const change = (a: Vec3 | number, b: Vec3 | number): Vec3 => (typeof a === 'number' ? [a - (b as number), 0, 0] : (sub(a, b as Vec3).map((v) => v / deg) as Vec3))

/** How far a shin points in front of its thigh, degrees: a knee that bends the wrong way. */
function forwards(p: Posed, s: 'l' | 'r') {
  const at = (n: string) => p.position[bone(`${n}_${s}`)]
  const ahead = rotate(p.rotation[bone(`thigh_${s}`)], [0, 0, 1])
  const lean = (v: Vec3) => Math.asin(Math.max(-1, Math.min(1, dot(normalize(v), ahead)))) / deg
  return lean(sub(at('foot'), at('calf'))) - lean(sub(at('calf'), at('thigh')))
}

/** How somebody stands, seen from the side. The straighter knee counts: the other leg may rest. */
export function stance(rig: Rig, p: Posed): Record<Stance, number> {
  const at = (n: string) => p.position[bone(n)], middle = (n: string) => scale(add(at(`${n}_l`), at(`${n}_r`)), 0.5)
  const soles = SIDES.map((s) => sole(rig, p, s)), way = normalize(soles.map((f) => sub(f.toe, f.heel)).map(([x, , z]) => normalize([x, 0, z])).reduce(add))
  const ankle = middle('foot'), leg = Math.hypot(...sub(at('calf_l'), at('thigh_l'))) + Math.hypot(...sub(at('foot_l'), at('calf_l')))
  const ahead = (v: Vec3) => (dot(sub(v, ankle), way) / leg) * 100, mass = ahead(centreOfMass(rig, p))
  return {
    'stands: knee bent deg': Math.min(...SIDES.map((s) => -forwards(p, s))), 'stands: knee ahead %': ahead(middle('calf')), 'stands: hip ahead %': ahead(middle('thigh')),
    'stands: mass ahead %': mass, 'stands: mass behind %': -mass,
  }
}

/** The shortest way out of the floor, up or to a side: a toe against the next step is in it by its tip only. */
function buried(p: Vec3, ground: (x: number, z: number) => number) {
  const up = ground(p[0], p[2]) - p[1]
  for (let d = 0.001; d < Math.min(up, 0.05); d += 0.001) for (let a = 0; a < 8; a++) if (ground(p[0] + d * Math.cos((a * Math.PI) / 4), p[2] + d * Math.sin((a * Math.PI) / 4)) <= p[1] + 0.001) return d
  return up
}

/** Every check with its worst value in the stretch and where that was. */
export function judge(rig: Rig, poses: Posed[], { from = 0, to = Infinity, fps = 60, ground = () => 0, like, turning, still }: Stretch = {}): Finding[] {
  const first = Math.max(3, Math.round(from * fps)), last = Math.min(poses.length, Math.round(to * fps))
  const worst = new Map<Check, { value: number; at: string }>()
  const see = (check: Check, value: number, what: string, i: number) => {
    const had = worst.get(check)
    if (!had || value > had.value) worst.set(check, { value, at: `${what} ${(i / fps).toFixed(2)}` })
  }
  for (const check of ['slide mm', 'sinks mm', 'jolt g', 'trembles', 'knee forwards deg', 'same pose twice'] as const) worst.set(check, { value: 0, at: '' })

  const soles = poses.slice(first, last).map((p) => ({ l: sole(rig, p, 'l'), r: sole(rig, p, 'r') }))
  const near = fps / 60
  for (const s of SIDES) for (const part of PARTS) {
    const height = soles.map(({ [s]: f }) => f[part][1] - ground(f[part][0], f[part][2]))
    soles.forEach((f, k) => height[k] < 0 && see('sinks mm', buried(f[s][part], ground) * 1000, `${part}_${s}`, first + k))
    for (let k = 0; k < soles.length; ) {
      // a foot that turns on its ball sweeps the toe over the floor
      const on = (j: number) => j < soles.length && height[j] < 0.004 && !(part === 'toe' && soles[j][s].ball[1] - ground(soles[j][s].ball[0], soles[j][s].ball[2]) < 0.004)
      let end = k
      while (on(end)) end++
      // the ticks of landing and leaving are not rest yet
      const a = k + near, b = end - near
      if (b - a >= 2 * near) for (let j = a; j < b; j++) see('slide mm', Math.hypot(soles[j][s][part][0] - soles[a][s][part][0], soles[j][s][part][2] - soles[a][s][part][2]) * 1000, `${part}_${s}`, first + j)
      k = end + 1
    }
  }

  // with both feet off the floor nothing pushes: the body keeps its speed and falls as anything does
  const clear = soles.map((f) => SIDES.every((s) => PARTS.every((part) => f[s][part][1] - ground(f[s][part][0], f[s][part][2]) >= 0.004)))
  for (let k = 0; k < clear.length; ) {
    let end = k
    while (clear[end]) end++
    // the ticks of leaving and landing belong to neither
    const flight = poses.slice(first + k + near, first + end - near).map((p) => centreOfMass(rig, p)), n = flight.length - 1
    if (n >= 3 * near) {
      const speed = flight.slice(1).map((c, i) => sub(c, flight[i]).map((v) => v * fps) as Vec3), mean = Math.hypot(flight[n][0] - flight[0][0], flight[n][2] - flight[0][2]) / n * fps
      const way = [flight[n][0] - flight[0][0], flight[n][2] - flight[0][2]].map((v) => (v * fps) / n / mean), along = speed.map((v) => v[0] * way[0] + v[2] * way[1])
      if (mean > 0.5) see('hurries in the air %', ((Math.max(...along) - Math.min(...along)) / mean) * 100, 'body', first + k)
      see('fall off g', Math.abs(((speed[0][1] - speed[n - 1][1]) * fps) / (n - 1) / 9.81 - 1), 'body', first + k)
    }
    k = end + 1
  }

  const turned = poses.slice(first - 3, last).map((p) => joints(rig, p))
  let trembles = 0, twice = 0
  for (let i = first; i < last; i++) {
    const p = poses[i], before = [1, 2, 3].map((d) => poses[i - d])
    let moved = 0
    for (const name of JOINTS) {
      const k = bone(name), [a, b, c, d] = [p, ...before].map((q) => q.position[k])
      moved = Math.max(moved, Math.hypot(...sub(a, b)))
      see('jolt g', (Math.hypot(...[0, 1, 2].map((x) => a[x] - 3 * b[x] + 3 * c[x] - d[x])) * fps * fps) / 9.81, name, i)
    }
    const travelled = Math.hypot(...sub(before[0].position[1], before[1].position[1]))
    if (moved < 1e-5 && travelled > 0.3 / fps) see('same pose twice', ++twice, '', i)
    const now = turned[i - first + 3], was = [1, 2, 3].map((d) => turned[i - first + 3 - d])
    for (const name of Object.keys(now)) {
      if (like) see('speed x', (apart(now[name], was[0][name]) * fps) / FASTEST[like][name.split('_')[0] as Joint], name, i)
      const v = [change(now[name], was[0][name]), change(was[0][name], was[1][name]), change(was[1][name], was[2][name])]
      // one tick against the ticks before and after it, all faster than 60 degrees a second
      if (Math.min(...v.map((x) => Math.hypot(...x))) > 60 / fps && dot(v[0], v[1]) < 0 && dot(v[1], v[2]) < 0) see('trembles', ++trembles, name, i)
    }
    for (const s of SIDES) {
      see('knee forwards deg', forwards(p, s), `knee_${s}`, i)
      const plan = p.plan?.[s]
      if (plan) see('leaves its place mm', Math.hypot(...sub(p.position[bone(`foot_${s}`)], plan)) * 1000, `foot_${s}`, i)
    }
    if (p.angles) for (const [where, name, value, [low, high]] of within(p.angles)) see('past a limit deg', Math.max(low - value, value - high, 0), `${where}.${name}`, i)
  }
  const pace = (i: number) => Math.max(...JOINTS.map((n) => Math.hypot(...sub(poses[i].position[bone(n)], poses[i - 1].position[bone(n)])))) * fps
  if (still?.start) see('not still m/s', pace(first - 1), 'start', first)
  if (still?.end) see('not still m/s', pace(last - 1), 'end', last - 1)
  for (const [end, i] of [['start', first], ['end', last - 1]] as const) if (still?.[end]) for (const [check, value] of Object.entries(stance(rig, poses[i]))) see(check as Stance, value, end, i)
  return [...worst].map(([check, w]) => ({ check, ...w, limit: turning && check === 'slide mm' ? 8 : ALLOWED[check] }))
}

/** Every angle that has a limit, in degrees. */
function* within(a: Angles): Generator<[where: string, name: string, value: number, limit: readonly [number, number]]> {
  const parts: [string, object | undefined, Record<string, readonly [number, number]>][] = [['spine', a.spine, LIMITS.spine], ['neck', a.neck, LIMITS.neck], ['head', a.head, LIMITS.head]]
  for (const s of SIDES) parts.push([`arm_${s}`, a[s]?.arm, LIMITS.arm], [`leg_${s}`, a[s]?.leg, LIMITS.leg])
  for (const [where, values, limits] of parts) for (const [name, value] of Object.entries(values ?? {})) if (limits[name]) yield [where, name, name === 'fist' ? value : value / deg, limits[name]]
}

export const failed = (findings: Finding[]) => findings.filter((f) => f.value > f.limit)

/**
 * A steady cycle against the next one, in place, speed and angle of the worst joint. The length of a cycle falls
 * between two poses, so give at least 240 a second.
 */
export function seam(rig: Rig, poses: Posed[], fps = 240) {
  const low = poses.map((p) => { const f = sole(rig, p, 'l'); return Math.min(f.heel[1], f.ball[1], f.toe[1]) < 0.004 })
  const strikes = low.flatMap((on, i) => (i > fps / 20 && on && !low.slice(i - fps / 20, i).some(Boolean) ? [i] : []))
  const between = (x: number): Posed => {
    const i = Math.floor(x), w = x - i, a = poses[i], b = poses[i + 1]
    return { position: a.position.map((v, k) => v.map((c, d) => c + (b.position[k][d] - c) * w) as Vec3), rotation: w < 0.5 ? a.rotation : b.rotation }
  }
  // the way ahead does not repeat, the height does
  const local = (p: Posed) => JOINTS.map((n) => (n === 'pelvis' ? ([0, p.position[bone(n)][1], 0] as Vec3) : sub(p.position[bone(n)], p.position[bone('pelvis')])))
  const speeds = (x: number) => { const a = between(x - 1), b = between(x + 1); return JOINTS.map((n) => sub(b.position[bone(n)], a.position[bone(n)]).map((v) => (v * fps) / 2) as Vec3) }
  const out = { 'place mm': 0, 'speed m/s': 0, 'angle deg': 0, seconds: 0, cycles: 0 }
  const after = Math.round(fps / 12), search = fps / 40
  for (let k = 0; k + 1 < strikes.length && strikes[k + 1] + after + search + 3 < poses.length; k++) {
    const x = strikes[k] + after, here = local(between(x))
    let best = Infinity, y = 0
    for (let d = -search; d <= search; d += 0.05) {
      const there = local(between(strikes[k + 1] + after + d)), off = there.reduce((sum, v, j) => sum + Math.hypot(...sub(v, here[j])) ** 2, 0)
      if (off < best) (best = off), (y = strikes[k + 1] + after + d)
    }
    const there = local(between(y)), [s0, s1] = [speeds(x), speeds(y)], [j0, j1] = [joints(rig, between(x)), joints(rig, between(y))]
    out['place mm'] = Math.max(out['place mm'], ...there.map((v, j) => Math.hypot(...sub(v, here[j])) * 1000))
    out['speed m/s'] = Math.max(out['speed m/s'], ...s0.map((v, j) => Math.hypot(...sub(v, s1[j]))))
    out['angle deg'] = Math.max(out['angle deg'], ...Object.keys(j0).map((n) => apart(j0[n], j1[n])))
    out.seconds += (y - x) / fps
    out.cycles++
  }
  out.seconds /= out.cycles
  return out
}

/** Seventh vertebra and front of the ear on the learned body at rest, metres up and ahead of the joints beside them. */
const NAPE: Vec3 = [0, 0.08, -0.048], EAR: Vec3 = [0, 0.054, 0.01]

/** Degrees between level and the line from the seventh vertebra to the ear: the smaller, the further the head is carried ahead. */
export function neckAngle({ position, rotation }: Pick<Posed, 'position' | 'rotation'>): number {
  const at = (name: string, p: Vec3) => add(position[bone(name)], rotate(rotation[bone(name)], p))
  const nape = at('neck_01', NAPE), ear = at('head', EAR), ahead = rotate(rotation[bone('spine_03')], [0, 0, 1])
  return Math.atan2(ear[1] - nape[1], ((ear[0] - nape[0]) * ahead[0] + (ear[2] - nape[2]) * ahead[2]) / Math.hypot(ahead[0], ahead[2])) * 180 / Math.PI
}
