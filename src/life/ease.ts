/**
 * One still pose of somebody at ease, for pages and sheets that show a person who does nothing. It is a rest of
 * their wait, frozen: solved once for this body, with no engine running.
 */
import type { Angles, Leg } from '../body/joints.ts'
import { bone } from '../body/skeleton.ts'
import { restAngles } from '../motion/arms.ts'
import { footShape, planted } from '../motion/feet.ts'
import { createRig, solve, type ArmGoal } from '../motion/solver.ts'
import { STANDS, traits } from '../motion/traits.ts'
import { measure } from '../person/measure.ts'
import { clamp, mix, type Person } from '../person/person.ts'
import { createChance, deg } from './chance.ts'
import { mannerOf } from './manner.ts'

/** The angles of one rest on one leg, the same for the same person. The head looks ahead. */
export function atEase(person: Person): Angles {
  const m = measure(person), rig = createRig(m), t = traits(person, m), foot = footShape(m)
  const draw = createChance(person.seed, 'ease')
  const { hands } = mannerOf(person, m, 'ease', 0.65)

  // the loaded foot under them, the other a little out, mostly ahead, and turned out
  const loaded = draw.chance(0.5) ? 'l' : 'r', free = loaded === 'l' ? 'r' : 'l'
  const s = loaded === 'l' ? 1 : -1
  const half = Math.max(t.halfWidth * 1.5, m.joints.hip[0])
  const at = { x: -s * (half + draw.range(0, 0.04)), z: draw.range(-0.03, 0.09) }
  const feet = {
    [loaded]: planted(foot, s * half, 0, 0, s * t.toeOut, 0),
    [free]: planted(foot, at.x, 0, at.z, -s * draw.range(8, 20) * deg, 0),
  } as Record<'l' | 'r', ReturnType<typeof planted>>
  // most people have not much more than half their weight on one leg, few have nearly all of it
  const share = 0.55 + 0.22 * createChance(person.seed, 'ease/load').next() ** 1.4

  // the hip of the free leg hangs with the weight that is gone, the spine curves back past level and the chest turns away
  const hang = s * 12 * (share - 0.5) * deg * (person.age > 65 ? 0.7 : 1)
  const spine = { side: hang * 1.95, twist: -hang * 0.6, flex: (t.stoop * 0.55 - STANDS.back) * deg }
  const roll = hang - spine.side

  const wide = Math.max(m.breadth.hip / 2, m.breadth.waist / 2) + 0.035 - m.joints.shoulder[0]
  const clear = Math.max(7 * deg, Math.asin(clamp(wide / (m.length.upperArm + m.length.forearm), 0, 0.6)) + 3 * deg)
  const loose = draw.next(), front = draw.chance(0.4) ? draw.next() : 1
  const arm = (side: 'l' | 'r', leg: Leg = {}): ArmGoal => {
    const kind = front < 0.5 === (side === 'l') && front < 1 ? 'front' : 'side'
    const a = restAngles({ kind, loose: side === 'l' ? loose : (loose + 0.5) % 1, hand: hands[side === 'l' ? 0 : 1] }, clear)
    // arms hang plumb whatever the trunk does, and a hand goes with the thigh beside it
    a.flex += spine.flex + (kind === 'front' ? 0.8 * clamp(leg.flex ?? 0, 0, 30 * deg) : 0)
    a.abd += (side === 'l' ? -1 : 1) * roll + 0.35 * clamp((leg.abd ?? 0) - 6 * deg, 0, 15 * deg)
    return a
  }

  const over: [number, number] = [mix(at.x, s * half, share), mix(at.z, 0, share) + foot.ball * STANDS.over]
  const leg = (knee: number) => {
    const j = m.joints
    const thigh = Math.hypot(j.knee[0] - j.hip[0], j.knee[1] - j.hip[1], j.knee[2] - j.hip[2]), shin = Math.hypot(j.ankle[0] - j.knee[0], j.ankle[1] - j.knee[1], j.ankle[2] - j.knee[2])
    return Math.sqrt(thigh * thigh + shin * shin + 2 * thigh * shin * Math.cos(knee))
  }
  const long = leg(t.standKnee * deg)
  let height = rig.rest[bone('pelvis')][1] - 0.01
  const pose = (before?: Angles) => solve(rig, {
    pelvis: { position: [over[0], height, over[1]], list: hang },
    spine: { ...spine },
    feet,
    hands: { l: arm('l', before?.l?.leg), r: arm('r', before?.r?.leg) },
    gaze: { yaw: 0, pitch: 0, forward: t.neck * deg },
    balance: { over },
  }, before)
  let solved = pose()
  // the loaded leg nearly straight says how high the hips are
  for (let i = 0; i < 4; i++) {
    const hip = solved.world.position[bone(`thigh_${loaded}`)], ankle = feet[loaded].ankle
    height += ankle[1] + Math.sqrt(long * long - (hip[0] - ankle[0]) ** 2 - (hip[2] - ankle[2]) ** 2) - hip[1]
    solved = pose(solved.angles)
  }
  return solved.angles
}
