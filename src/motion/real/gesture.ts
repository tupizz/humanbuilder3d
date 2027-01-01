/** Source-independent upper body player. Capture is unconfirmed for the Rocketbox takes.
 * The stride and the supporting feet remain those of the engine. All angles go through joints.ts. */
import { localRotations, LIMITS, type Arm, type Trunk } from '../../body/joints.ts'
import { forward, type World } from '../../body/pose.ts'
import { axisAngle, between, inverse, mul, rotate, ry, type Quat } from '../../body/quat.ts'
import { bone, BONES } from '../../body/skeleton.ts'
import { BODY_TABLE } from '../../person/bodyTable.ts'
import { clamp, mix } from '../../person/person.ts'
import { createRng } from '../../person/rng.ts'
import { add, distance, dot, lerp, normalize, scale, sub, type Vec3 } from '../../person/vec.ts'
import type { Frame } from '../mover.ts'
import { centreOfMass, type Rig } from '../solver.ts'
import { planPoint, type PointMeasures, type PointPlan } from './point.ts'
import { wristAngles } from './hand.ts'
import { deg, gentle, SIDES, smooth, wrap, type Side } from './legs.ts'

export { readGesture } from './gestureFile.ts'

/** Tenths of a degree, left then right. */
export const channels = ['flex', 'abd', 'rot', 'elbow', 'pronation', 'wrist', 'deviation'] as const
export interface Take {
  id: string; kind: 'wave' | 'point' | 'talk' | 'listen'; side: Side; fps: number
  rows: number[][]
  /** Chest and head in pelvis axes (flex, side, twist), shoulder advance, then left and
   * right wrist rise in thousandths of arm length. Zero columns mean inactive arms. */
  body: number[][]
}
export type Request =
  | { action: 'wave'; width?: number; side?: Side; speed?: number }
  | { action: 'talk'; turn?: number }
  | { action: 'point'; to: () => Vec3 }

const bones = BONES.flatMap((n, i) => /^(clavicle|scapula|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|shoulder_half)_/.test(n) ? [i] : [])
const fingers = new Set(bones.filter(i => /^(thumb|index|middle|ring|pinky)_/.test(BONES[i])))
const link = (k: keyof Arm) => k === 'elbow' ? 0.05 : k === 'flex' || k === 'abd' || k === 'rot' ? 0 : 0.1
const bound = (k: keyof typeof LIMITS.arm, x: number) => {
  const [lo, hi] = LIMITS.arm[k], unit = k === 'fist' ? 1 : deg
  // Use the smaller adult reference range where the rig also allows extreme poses.
  if (k === 'pronation') return clamp(x, lo * deg, Math.min(hi, 82) * deg)
  if (k === 'wrist') return clamp(x, Math.max(lo, -60) * deg, Math.min(hi, 60) * deg)
  return clamp(x, lo * unit, hi * unit)
}
function sample(take: Take, side: Side, t: number) {
  const arm: Arm = {}, { rows } = take, x = clamp(t * (rows.length - 1), 0, rows.length - 1)
  const a = Math.min(rows.length - 2, Math.floor(x)), first = side === 'l' ? 0 : channels.length
  channels.forEach((k, j) => { arm[k] = bound(k, mix(rows[a][first + j], rows[a + 1][first + j], x - a) * deg / 10) })
  return arm
}

const spine = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'neck_02', 'head'].map(n => bone(n))

function bodyAt(take: Take, t: number) {
  const x = clamp(t, 0, 1) * (take.body.length - 1), a = Math.min(take.body.length - 2, Math.floor(x))
  return take.body[a].map((v, j) => mix(v, take.body[a + 1][j], x - a))
}

/** Both samples are relative to the pelvis. Subtract the chest contribution before
 * distributing the remainder over neck and head. The eye controller sees this pose. */
function follow(rig: Rig, base: Frame, values: number[], weight: number, mirror: number, action: Request['action'],
  point?: PointPlan, headTurn = 0, azimuth = 0): Frame {
  // Side bending pivots a hanging hand in towards the thigh. Keep that displacement
  // near 2 mm for a 40 cm lever, and allow the full lean once both wrists rise.
  const sideLimit = action === 'talk' ? 0.3 + smooth((Math.min(values[7], values[8]) - 100) / 200) : 1.3
  const angles = { ...base.angles }
  const add = (part: 'spine' | 'neck' | 'head', axis: keyof Trunk, delta: number) => {
    const [low, high] = LIMITS[part][axis], before = base.angles[part]?.[axis] ?? 0
    const after = clamp(before + delta, low * deg, high * deg)
    angles[part] = { ...angles[part], [axis]: after }
    return after - before
  }
  for (const [j, axis] of (['flex', 'side', 'twist'] as const).entries()) {
    const w = weight * deg * (j === 0 ? 1 : mirror)
    // Leave room for the pelvis to balance a step and for the eyes to track a target.
    const scale = (x: number, gain: number, cap: number) => w * cap * Math.tanh(gain * x / (10 * cap))
    const turn = point && axis === 'twist' ? w * point.chest(values[j], azimuth) :
      scale(values[j] ?? 0, [0.6, 0.2, 0.65][j], [3.5, sideLimit, 4][j])
    const chest = add('spine', axis, turn)
    const head = point && !point.guide ? (axis === 'twist' ? headTurn : 0) :
      scale(values[j + 3], point?.headShare ?? [0.65, 0.4, 0.5][j], point?.guide?.headLimit ?? [9, 6, 10][j])
    for (const part of ['neck', 'head'] as const) add(part, axis, (head - chest) / 2)
  }
  const changed = localRotations(rig.measures, angles), rotations = base.pose.rotations.slice()
  for (const i of spine) rotations[i] = changed[i]
  const pose = { ...base.pose, rotations }, world = forward(rig.rest, pose)
  return { ...base, angles, pose, world, com: centreOfMass(rig, world) }
}

// The fingers in the rendered pose can already be holding a grip or pointing.
// Blend those local rotations before uncurling the index for the next reach.
function blend(a: Quat, b: Quat, weight: number): Quat {
  const sign = a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1
  const q = a.map((v, i) => mix(v, sign * b[i], weight))
  const size = Math.hypot(...q)
  return q.map(v => v / size) as Quat
}

function put(rig: Rig, base: Frame, arms: Partial<Record<Side, Arm>>, index = 0, reach = 0, grip?: Record<Side, number>): Frame {
  const angles = { ...base.angles }
  for (const side of SIDES) if (arms[side]) angles[side] = { ...angles[side], arm: arms[side] }
  const changed = localRotations(rig.measures, angles), rotations = base.pose.rotations.slice()
  for (const i of bones) {
    const side = BONES[i].endsWith('_l') ? 'l' : 'r'
    if (!arms[side]) continue
    const weight = grip?.[side] ?? 1
    rotations[i] = weight < 1 && fingers.has(i) ? blend(rotations[i], changed[i], weight) : changed[i]
  }
  if (index > 0) {
    const s = arms.l ? 'l' : 'r'
    // Swing the collarbone forwards without changing the solved upper arm direction.
    const c = bone('clavicle_' + s), u = bone('upperarm_' + s), before = rotations[c]
    rotations[c] = mul(ry(s === 'l' ? -reach : reach), before)
    rotations[u] = mul(inverse(rotations[c]), before, rotations[u])
    BODY_TABLE.limbs[s].fingers.index.forEach(({ axis, bend }, j) => {
      const k = bone('index_0' + (j + 1) + '_' + s)
      // The other fingers close. Uncurl the index by the bend it already has at rest.
      const a = axis as unknown as Vec3
      const q = rotations[k], held = 2 * Math.atan2(q[0] * a[0] + q[1] * a[1] + q[2] * a[2], q[3])
      rotations[k] = axisAngle(a, mix(held, -bend, index))
    })
  }
  const pose = { rotations, translation: base.pose.translation }, world = forward(rig.rest, pose)
  return { ...base, angles, pose, world, com: centreOfMass(rig, world) }
}

// The knuckle moves as the wrist turns. Rotate the point on the finger ray
// at the same radius as the target, so both coincide after the rotation.
function alongFinger(wrist: Vec3, knuckle: Vec3, forward: Vec3, target: Vec3) {
  const offset = sub(knuckle, wrist)
  const across = sub(offset, scale(forward, dot(offset, forward)))
  const along = Math.sqrt(Math.max(0, dot(target, target) - dot(across, across)))
  return between(normalize(add(across, scale(forward, along))), normalize(target))
}

function turnWrist(s: Side, arm: Arm, world: World, correction: ReturnType<typeof between>) {
  const wrist = wristAngles(s, world.rotation[bone('lowerarm_' + s)], mul(correction, world.rotation[bone('hand_' + s)]))
  for (const k of ['wrist', 'deviation', 'pronation'] as const) arm[k] = bound(k, wrist[k])
}

/** Intersect the line of sight with the sphere swept out by the fingertip.
 * The distance is set by the person's elbow bend, not by the distant target. */
function sight(rig: Rig, base: Frame, s: Side, to: Vec3, arm: Arm, reach: number, first: World,
  { miss, up, out }: NonNullable<PointPlan['sight']>) {
  const sign = s === 'l' ? 1 : -1
  const eye = base.world.position[bone('eye_' + s)]
  const [x, y, z] = sub(to, eye), yaw = Math.atan2(x, z), pitch = Math.atan2(y, Math.hypot(x, z))
  const direction = (a: number, b: number): Vec3 => [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
  // Bath reports the magnitude of the miss. Keep the target visible above the fingertip.
  // When looking up the gaze overlay lifts the eyes. Fade that margin from the
  // typical onset of head pitch (8 degrees) to the upward eye limit (24).
  const line = direction(yaw, pitch - miss * deg * (1 - smooth((pitch / deg - 8) / 16)))
  // Median index orientation relative to the target in the straight reaches.
  const finger = direction(yaw + sign * out * deg, pitch + up * deg)
  const chest = inverse(base.world.rotation[bone('spine_03')])
  const elevation = (v: Vec3) => Math.atan2(v[2], -v[1])
  const opening = (v: Vec3) => Math.asin(clamp(sign * v[0], -1, 1))
  arm.wrist = arm.deviation = arm.pronation = 0
  for (let i = 0; i < 4; i++) {
    const world = i ? put(rig, base, { [s]: arm }, 1, reach).world : first
    const at = (k: string) => world.position[bone(k + '_' + s)]
    const shoulder = at('upperarm'), v = sub(shoulder, eye), along = dot(line, v)
    // Same distal length estimate as the hand contact solver.
    const tip = add(at('index_03'), scale(sub(at('index_03'), at('index_02')), 0.8))
    const radius = distance(tip, shoulder)
    const far = along + Math.sqrt(Math.max(0, radius ** 2 - dot(v, v) + along ** 2))
    const want = rotate(chest, normalize(sub(scale(line, far), v)))
    const actual = rotate(chest, normalize(sub(tip, shoulder)))
    arm.flex = bound('flex', arm.flex! + wrap(elevation(want) - elevation(actual)))
    arm.abd = bound('abd', arm.abd! + opening(want) - opening(actual))
    if (i === 1) {
      const correction = between(normalize(sub(at('index_03'), at('index_01'))), finger)
      turnWrist(s, arm, world, correction)
    }
  }
}

/** Close the last few degrees at the wrist using the actual index bones. */
function aim(rig: Rig, base: Frame, s: Side, to: Vec3, arm: Arm, reach: number, point: PointPlan) {
  const sign = s === 'l' ? 1 : -1
  const shoulder = base.world.position[bone('upperarm_' + s)]
  const dir = rotate(inverse(base.world.rotation[bone('spine_03')]), normalize(sub(to, shoulder)))
  arm.elbow = bound('elbow', point.elbow(arm.elbow ?? 0))
  arm.rot = (arm.rot ?? 0) * (point.guide?.rotationGain ?? 0)
  const raise = Math.atan2(dir[2], -dir[1])
  arm.abd = bound('abd', Math.asin(clamp(sign * dir[0], -1, 1)))
  arm.fist = 0.8
  const solve = () => {
    arm.flex = bound('flex', raise - arm.elbow! * 0.65)
    return put(rig, base, { [s]: arm }, 1, reach).world
  }
  let world = solve()
  const at = (k: string) => world.position[bone(k + '_' + s)]
  // The collarbone advances as the arm lifts. Check the resulting wrist
  // against the target, leaving room for the entire hand beyond the wrist.
  if (!point.guide) {
    // Allow a fingertip pad beyond the nominal length when aiming at a near object.
    const room = rig.measures.length.hand * (point.sight ? 1.1 : 1) + point.clearance
    for (let i = 0; i < 3; i++) {
      const a = distance(at('upperarm'), at('lowerarm')), b = distance(at('lowerarm'), at('hand'))
      const chord = Math.max(0, distance(at('upperarm'), to) - room)
      const cosine = (chord * chord - a * a - b * b) / (2 * a * b)
      const elbow = bound('elbow', Math.acos(clamp(cosine, -1, 1)))
      if (elbow <= arm.elbow!) break
      arm.elbow = elbow
      world = solve()
    }
  }
  if (point.sight) return sight(rig, base, s, to, arm, reach, world, point.sight)
  const finger = normalize(sub(at('index_03'), at('index_01')))
  const correction = !point.guide ? alongFinger(at('hand'), at('index_01'), finger, sub(to, at('hand'))) :
    between(finger, normalize(sub(to, at('index_01'))))
  turnWrist(s, arm, world, correction)
}

/** Paired speakers share a turn clock but draw independently from the available gestures.
 * `gaze` is how long the eyes and head take to follow a new target. Measured reaches start there. */
export function gesture(rig: Rig, seed: number, library: Take[], request: Request, data?: PointMeasures, gaze = 0) {
  const listens = library.filter(t => t.kind === 'listen')
  const takes = library.filter(t => t.kind === request.action)
  if (request.action === 'point' && !data) throw new Error('No pointing data')
  if (!takes.length && (request.action !== 'point' || data?.presentation)) throw new Error('No take for ' + request.action)
  const point = request.action === 'point' && data ? planPoint(data, seed, takes[0]) : undefined
  const measured = point && !point.guide
  const turnBeyond = Math.max(1.15, (data?.chestLine?.max ?? 0) * deg)
  // Retiming and redirecting a take can make a joint move faster than any of the inputs.
  // Compare with both arms across the whole action, before mirroring or narrowing a wave.
  const fastest: Arm = {}
  for (const take of takes) for (let i = 1; i < take.rows.length; i++) {
    for (let j = 0; j < 2 * channels.length; j++) {
      const k = channels[j % channels.length]
      const speed = Math.abs(take.rows[i][j] - take.rows[i - 1][j]) * deg * take.fps / 10
      fastest[k] = Math.max(fastest[k] ?? 0, speed)
    }
  }
  let previous: Partial<Record<Side, Arm>> = {}
  const rng = createRng(seed, 'gesture.takes'), clock = createRng(request.action === 'talk' && request.turn === undefined ? seed : 76, 'gesture.turn')
  const bag: Take[] = []
  let last: Take | undefined
  function next() {
    if (!bag.length) bag.push(...takes)
    let i = Math.floor(rng.next() * bag.length)
    if (bag.length > 1 && bag[i] === last) i = (i + 1) % bag.length
    return last = bag.splice(i, 1)[0]
  }
  let take = takes.length ? next() : undefined, turn = 0, elapsed = 0, released = -1, target: Vec3 | undefined, side: Side | undefined
  const length = () => request.action === 'talk' ? clock.range(2.8, 4.25) : point?.duration ?? (take!.rows.length - 1) / take!.fps
  let duration = length()
  const speaking = () => request.action !== 'talk' || request.turn === undefined || turn % 2 === request.turn
  const active = () => speaking() && (request.action === 'point' || elapsed < duration)
  const shoulderTime = 0.24
  const opening = { l: false, r: false }
  let fromKnees = 0, walking = 0, time = 0, settling = 0, direction: number | undefined
  const releaseTime = point?.fall ?? 0.7
  const cue = measured ? gaze : 0, delay = cue + (point?.headLead ?? 0)
  // Directly above or below, a few millimetres of sway can reverse the
  // bearing. Aim ahead at the target's height until it clears the body.
  let close = false
  function focus(frame: Frame) {
    if (request.action !== 'point' || released >= 0) return
    const at = request.to(), [x, , z] = frame.com
    // The planned centre between the feet stays put during a pivot. The
    // centre of mass travels from one foot to the other by several centimetres.
    const { l, r } = frame.step
    const dx = at[0] - (l.cx + r.cx) / 2, dz = at[2] - (l.cz + r.cz) / 2
    const radius = Math.hypot(dx, dz)
    close = radius < (close ? 0.30 : 0.25)
    if (close) {
      const ahead: Vec3 = [x + 0.25 * Math.sin(frame.heading), at[1], z + 0.25 * Math.cos(frame.heading)]
      return { at: ahead, heading: frame.heading }
    }
    const heading = radius < 0.5 ? Math.atan2(dx, dz) : Math.atan2(at[0] - x, at[2] - z)
    return { at, heading }
  }
  return {
    focus, turnBeyond,
    get request() { return request },
    get side() { return side },
    get fresh() { return time === 0 },
    // One link of preparation can be dropped without playing a stroke on the way out.
    get started() { return request.action === 'point' ? !!side : time > link('elbow') },
    update(next: Request) {
      if (next.action !== request.action) return false
      if (next.action === 'wave' && request.action === 'wave' && (next.side ?? 'r') !== (request.side ?? 'r')) return false
      if (next.action === 'talk' && request.action === 'talk' && next.turn !== request.turn) return false
      request = next
      return true
    },
    get take() { return active() ? take?.id ?? 'point' : undefined },
    get done() { return released >= releaseTime },
    get finished() { return released >= releaseTime && (!walking || settling >= 1) },
    stop() { if (released < 0) released = 0 },
    advance(input: Frame, dt: number, spot = focus(input)) {
      // Let a closed hand unfold with the outgoing grip. Pulling it open
      // again at the speed of the incoming stroke doubles the angular speed.
      if (!time && !point) for (const s of SIDES) opening[s] = (input.angles[s]?.arm?.fist ?? 0) > 0.5
      // An open hand can still be curved over the knee. The switch to
      // standing can come halfway through a stroke, so ease out of it too.
      if (request.action === 'talk') fromKnees = input.state === 'crouch' ? 1 : Math.max(0, fromKnees - dt / shoulderTime)
      time += dt
      // A long standing wave can turn into a walking wave on any tick.
      if (request.action === 'wave' && (walking || input.state === 'walk' || request.speed !== undefined)) walking += dt
      if (released >= 0) released += dt
      if (released >= releaseTime && !walking) return input
      let base = input
      if (walking) {
        // Keep the gait's swing and open the shoulders before the first passing step.
        const hands: Partial<Record<Side, Arm>> = {}
        // A braking step can outlast the wave. Protect the fingers through footfall
        // without extending the command or delaying the next gesture.
        // A crouch already guides both hands to the knees. Give it the
        // shoulders during the first 0.4 s of the descent.
        if (released >= 0 && input.state === 'crouch') settling += dt / 0.4
        else if (released >= releaseTime && (settling || (input.state === 'stand' && input.speed < 0.05) || released > 2.4)) settling += dt
        if (settling >= 1 && released >= releaseTime) return input
        const by = gentle(walking / shoulderTime) * gentle(1 - settling)
        for (const s of SIDES) {
          const a = input.angles[s]!.arm!
          hands[s] = { ...a, abd: mix(a.abd!, Math.max(a.abd!, 16 * deg), by), rot: mix(a.rot!, Math.min(a.rot!, 5 * deg), by) }
        }
        // This pass only opens the shoulders. Leave both hands for the weighted stroke below.
        base = put(rig, input, hands, 0, 0, { l: 0, r: 0 })
      }
      if (released >= releaseTime) return base
      if (request.action === 'point' && !side) {
        if (!spot || Math.abs(wrap(spot.heading - base.heading)) > turnBeyond) return base
      }
      elapsed += dt
      const gap = request.action === 'wave' ? 1.25 : 0.15
      if (request.action !== 'point' && elapsed >= duration + gap && released < 0) {
        elapsed -= duration + gap
        turn++
        if (speaking()) take = next()
        duration = length()
      }
      // Selecting a response must not consume random numbers from the speaker's bag.
      const listener = !speaking() && listens.length && elapsed < duration ? listens[Math.floor(turn / 2) % listens.length] : undefined
      if ((!active() && !listener) || elapsed <= (measured ? cue : delay)) {
        previous = {}
        return base
      }
      const t = elapsed - delay
      if (request.action === 'point') {
        if (spot) target = target ? lerp(target, spot.at, 1 - Math.exp(-12 * dt)) : [...spot.at]
        side ??= rotate(inverse(base.world.rotation[bone('spine_03')]), sub(target!, base.com))[0] >= 0 ? 'l' : 'r'
      } else side = request.action === 'wave' ? request.side ?? 'r' : take!.side
      const fade = released < 0 ? 1 : 1 - gentle(released / releaseTime)
      // Moving the chest alone can push a planted hand through a knee.
      // Let the whole stroke in as the last palm comes away.
      const free = request.action === 'talk' ? 1 - smooth(input.kneeSupport ?? 0) : 1
      const weight = (lag: number) => free * fade * (point ? point.progress((t - lag) / point.rise) :
        gentle((t - lag) / 0.4) * gentle((duration - t) / 0.48))
      const source = listener ?? take
      const body = source ? bodyAt(source, t / duration) : []
      const mirror = request.action === 'talk' || side === (take?.side ?? 'l') ? 1 : -1
      // With group measurements the head starts first. Its turn is relative to the
      // pelvis. The eyes track the remaining angle in the resulting head frame.
      let headTurn = 0, azimuth = 0, aimAt = target
      if (measured) {
        const pelvis = base.world.position[bone('pelvis')], heading = base.angles.pelvis?.turn ?? base.heading
        const [x, , z] = sub(target!, pelvis)
        // Use one bounded ray for the whole chain, even while the old reach
        // lowers and the pelvis turns underneath it. Never aim behind the arm.
        const raw = wrap(Math.atan2(x, z) - heading)
        // At arm's length, filtering a position is enough. Within half a
        // metre the same displacement can swing the head by several degrees
        // in a tick as the aim changes between straight ahead and the target.
        const radius = Math.hypot(x, z)
        const limit = radius < 0.5 ? 120 * deg * dt : Math.PI
        direction = direction === undefined ? raw : direction + clamp(wrap(raw - direction), -limit, limit)
        const bearing = mirror * clamp(mirror * direction, -10 * deg, turnBeyond)
        if (Math.abs(raw - bearing) > 1e-10) {
          aimAt = [pelvis[0] + radius * Math.sin(heading + bearing), target![1], pelvis[2] + radius * Math.cos(heading + bearing)]
        }
        azimuth = mirror * bearing / deg
        headTurn = bearing * point.headShare * fade * point.progress((elapsed - cue) / point.rise)
      }
      base = follow(rig, base, body, weight(0), mirror, request.action, point, headTurn, azimuth)
      if (listener || t <= 0) return base
      const reach = point ? point.clavicle(body[6]) * deg * weight(0) : 0
      const arms: Partial<Record<Side, Arm>> = {}
      const grip = { l: 0, r: 0 }
      for (const s of SIDES) {
        if (request.action !== 'talk' && s !== side) continue
        // Return all the way to this person's clothed resting arm between strokes.
        const lift = request.action === 'talk' ? smooth((body[s === 'l' ? 7 : 8] - 100) / 200) : 1
        if (!lift && !previous[s]) continue
        // The fist below already follows lift. Only individual finger bends
        // need a second blend when this arm first joins the stroke.
        const unfold = lift * gentle((time - shoulderTime) / releaseTime)
        grip[s] = weight(0.1) * (opening[s] ? unfold : mix(1, unfold, smooth(fromKnees)))
        const goal: Arm = take ? sample(take, request.action === 'talk' ? s : take.side, t / duration) : {}
        const rest = base.angles[s]!.arm!, arm = { ...rest }
        if (point) aim(rig, base, s, aimAt!, goal, reach, point)
        else {
          const { hip, waist, biacromial, hand } = rig.measures.breadth
          const room = Math.max(0, Math.max(hip, waist) - 0.8 * biacromial) / rig.measures.stature
          const low = 1 - smooth((goal.flex! + goal.elbow! - 40 * deg) / (45 * deg))
          goal.abd = Math.max(goal.abd!, (10 + 8 * low) * deg + room + hand / rig.measures.stature * low)
          goal.rot = Math.min(goal.rot!, mix(65, 3, low) * deg)
          if (request.action === 'talk') {
            // Bring a folded forearm in front of the shirt before turning it in.
            const across = smooth((goal.elbow! - 30 * deg) / (45 * deg))
            goal.flex = Math.max(goal.flex!, (-12 + 31 * across) * deg)
            goal.rot = Math.min(goal.rot!, (4 + 23 * across) * deg)
            goal.abd = Math.max(goal.abd!, 16 * deg + room)
          }
          goal.fist = request.action === 'wave' ? 0 : 0.08
          if (request.action === 'wave') {
            // Narrow the same sweep, folding the elbow as the shoulder drops.
            const small = 1 - (request.width ?? 1)
            const raised = smooth((goal.flex! + goal.abd! - 30 * deg) / (110 * deg))
            goal.flex! -= 67 * deg * small * raised
            goal.elbow! += 52 * deg * small * raised
            goal.abd = Math.max(goal.abd! * (1 - 0.36 * small * raised), small * 20 * deg)
            goal.rot! -= 38 * deg * small * raised
          }
        }
        for (const k of Object.keys(goal) as (keyof typeof LIMITS.arm)[]) {
          const desired = bound(k, mix(rest[k] ?? 0, goal[k]!, lift * weight(link(k))))
          const last = previous[s]?.[k] ?? rest[k] ?? 0
          // A target may teleport. Bound IK corrections to five degrees per 60 Hz tick.
          const by = fastest[k] ? fastest[k] * dt * 1.45 : measured && k !== 'fist' ? 300 * deg * dt : Infinity
          arm[k] = clamp(desired, last - by, last + by)
        }
        if (lift || channels.some(k => Math.abs(arm[k]! - (rest[k] ?? 0)) > 1e-7)) arms[s] = arm
      }
      previous = arms
      return arms.l || arms.r ? put(rig, base, arms, point ? weight(0.1) : 0, reach, grip) : base
    },
  }
}
