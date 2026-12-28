/** What moves one person of a tab, and goes on moving them while their body changes. */
import { forward, type Pose } from '../../body/pose.ts'
import { inverse, mul, type Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { shared } from '../../motion/files.ts'
import type { Command, Frame } from '../../motion/mover.ts'
import { move, type Moving } from '../../motion/moves.ts'
import { createRig } from '../../motion/solver.ts'
import type { Person } from '../../person/person.ts'
import type { Measures } from '../../person/targets.ts'
import type { Vec3 } from '../../person/vec.ts'
import type { Lap } from '../../worker/people.ts'

const FEET = ['foot_l', 'foot_r'].map(bone), LEGS = ['thigh_l', 'calf_l', 'thigh_r', 'calf_r'].map(bone)
/** seconds in which somebody made again goes over from how they stood to how they stand */
const EASE = 0.35
/** A new mover lives this many seconds before anybody sees them move, so that arms and stride have settled. */
const LEAD = 3.5
/** one step of a mover, and how many of them a new one is ahead by in every picture until it has settled */
const STEP = 1 / 60, HURRY = 5
/** pictures in which the new one, a step faster, surely comes by every place of the stride, and after which any place will do */
const STRIDE = 80, ENOUGH = 240
/** legs this near are the same, about 7 degrees */
const SAME = 0.002

/** How far apart two poses hold their legs: 0 the same. */
const apart = (a: Pose, b: Pose) => LEGS.reduce((sum, i) => sum + 1 - Math.abs(a.rotations[i].reduce((s, v, k) => s + v * b.rotations[i][k], 0)), 0)
/** `share` of a turn. */
const part = (q: Quat, share: number): Quat => {
  const side = q[3] < 0 ? -share : share, out: Quat = [q[0] * side, q[1] * side, q[2] * side, 1 - share + q[3] * side], long = Math.hypot(...out)
  return out.map((v) => v / long) as Quat
}

/** How much higher a body on `other` bones has to be put, so that in the same pose its lower foot stands on the floor as the one it was made for does. */
export function liftOf(rest: Vec3[], other: Vec3[], pose: Pose): number {
  const [low, now] = [rest, other].map((bones) => { const { position } = forward(bones, pose); return Math.min(...FEET.map((f) => position[f][1] - bones[f][1])) })
  return low - now
}

/** `failed` is told why an order cannot be obeyed: they stand, and nobody moves in some other way. */
export function createPace(measures: Measures, person: Person, command: Command, failed: (why: string) => void) {
  const from = shared(), tell = (to: Moving, order: Command) => void to.command(order)?.catch((why: Error) => { if (to === mover) failed(why.message) })
  let rig = createRig(measures), mover = move(rig, person, from), frame: Frame, lift = 0, other: Vec3[] | undefined
  /** the mover for the bones they have now, who catches up out of sight */
  let coming: { rig: typeof rig; mover: Moving; behind: number; seen: number; best: number } | undefined, slide = 0
  let worn: Lap | undefined
  let ease: { turns: Quat[]; by: Vec3; left: number } | undefined
  tell(mover, command)

  /** where the hips are over the floor under the person */
  const over = ({ pose: { translation: [x, y, z] }, com }: Frame): Vec3 => [x - com[0], y, z - com[2]]
  const eased = (now: Frame): Frame => {
    if (!ease) return now
    const share = ease.left * ease.left * (3 - 2 * ease.left), { turns, by } = ease, { rotations, translation } = now.pose
    return { ...now, pose: { rotations: rotations.map((q, i) => mul(part(turns[i], share), q)), translation: translation.map((v, k) => v + share * by[k]) as Vec3 } }
  }
  /** Takes the new mover when they are at the same place of the stride, a few steps of it in every picture so that none is late. */
  const catchUp = (delta: number) => {
    if (!coming) return
    const { mover: next } = coming
    next.advance(delta)
    for (let i = 0; i < HURRY && coming.behind > 0; i++, coming.behind -= STEP) next.advance(STEP)
    if (coming.behind > 0) return
    const now = next.advance(0), far = apart(frame.pose, now.pose)
    coming.best = Math.min(coming.best, far)
    if (far > SAME && coming.seen++ < ENOUGH && (coming.seen < STRIDE || far > coming.best * 1.3)) return void next.advance(STEP)
    const from = over(frame), to = over(now)
    ease = { turns: frame.pose.rotations.map((q, i) => mul(q, inverse(now.pose.rotations[i]))), by: [from[0] - to[0], from[1] + lift - to[1], from[2] - to[2]], left: 1 }
    slide += now.com[2] - frame.com[2]
    ;[rig, mover, lift, frame, other, coming] = [coming.rig, next, 0, eased(now), undefined, undefined]
  }
  return {
    get mover() { return mover },
    /** false while the curves of walking are on their way, and everybody stands */
    get ready() { return from.known !== undefined },
    /** how much higher the body stands than the mover thinks, who still moves the one it began with */
    get lift() { return lift },
    /** how far ahead of the first mover the present one walks, so that the floor stays where it is */
    get slide() { return slide },
    command(next: Command) {
      command = next
      tell(mover, next)
      // a flight of stairs belongs to the mover who began it
      if (next.action === 'stairs') coming = undefined
      else if (coming) tell(coming.mover, next)
    },
    /** How high their clothes lie over a thigh, once that is known; somebody made again keeps the last one until then. */
    wear(lap: Lap | undefined) {
      if (!lap || lap === worn) return
      worn = lap
      mover.wear({ lap })
      coming?.mover.wear({ lap })
    },
    advance(delta: number): Frame {
      if (ease && (ease.left -= delta / EASE) <= 0) ease = undefined
      frame = eased(mover.advance(delta))
      lift = other ? liftOf(rig.rest, other, frame.pose) : 0
      catchUp(delta)
      return frame
    },
    /** The same person on other bones, in the middle of what they do. */
    reshape(measures: Measures) {
      other = measures.rest as Vec3[]
      coming = undefined
    },
    /** The same person made again: they go on as they were, and soon in the way of the bones they have now. */
    again(measures: Measures, person: Person) {
      this.reshape(measures)
      if (mover.flights.length) return
      const fresh = createRig(measures), behind = Math.min(LEAD, mover.time)
      // how somebody stands and shifts their weight goes by the clock
      const next = move(fresh, person, from, mover.time - behind)
      if (worn) next.wear({ lap: worn })
      tell(next, command)
      coming = { rig: fresh, mover: next, behind, seen: 0, best: Infinity }
    },
  }
}
export type Pace = ReturnType<typeof createPace>
