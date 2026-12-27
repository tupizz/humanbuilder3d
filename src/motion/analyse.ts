/** Measures a generated walk over one stride, the same way for tests and reports. */
import { bone } from '../body/skeleton.ts'
import { rotate } from '../body/quat.ts'
import type { Person } from '../person/person.ts'
import { length, sub, type Vec3 } from '../person/vec.ts'
import { ANKLE, ANKLE_SD, curve, HIP, HIP_SD, KNEE, KNEE_SD, PELVIS_TILT } from './gaitData.ts'
import type { Rig } from './solver.ts'
import { gait, walk, type Frame } from './walk.ts'

const deg = Math.PI / 180

/** Heel, ball and toe of a posed foot, on the sole. */
export function sole(rig: Rig, frame: Frame, side: 'l' | 'r'): { heel: Vec3; ball: Vec3; toe: Vec3 } {
  const j = rig.measures.joints
  const at = (name: string, from: Vec3): Vec3 => {
    const k = bone(`${name}_${side}`)
    // contact points are given in the rest frame of the left foot
    const rest = rig.rest[k]
    const d: Vec3 = [0, from[1] - rest[1], from[2] - rest[2]]
    const turned = rotate(frame.world.rotation[k], d)
    const p = frame.world.position[k]
    return [p[0] + turned[0], p[1] + turned[1], p[2] + turned[2]]
  }
  const ankle = j.ankle
  return {
    heel: at('foot', [ankle[0], 0, j.heel[2] + 0.018]),
    ball: at('foot', [ankle[0], 0, j.ball[2]]),
    toe: at('ball', [ankle[0], 0, j.toe[2]]),
  }
}

export function sample(rig: Rig, person: Person, speed: number, count: number) {
  const g = gait(person, rig, speed)
  const hip: number[] = [], knee: number[] = [], ankle: number[] = []
  let slide = 0, lowest = Infinity, miss = 0, previous: Frame | undefined, low = Infinity, high = -Infinity
  const anchors: Partial<Record<string, Vec3>> = {}
  for (let i = -5; i <= count; i++) {
    const frame = walk(rig, person, speed, (i / count) * g.period, previous?.angles)
    previous = frame
    if (i < 0) continue
    const leg = frame.angles.l!.leg!
    // the knee as a laboratory sees it: the angle between thigh and shin, seen from the side
    const [h, k, a] = ['thigh_l', 'calf_l', 'foot_l'].map((n) => frame.world.position[bone(n)])
    const forward = (from: Vec3, to: Vec3) => Math.atan2(to[2] - from[2], from[1] - to[1])
    // the thigh against the vertical, then counted from the laboratory's pelvis as the data are
    hip.push((leg.flex! - frame.angles.pelvis!.tilt!) / deg + PELVIS_TILT)
    knee.push((forward(h, k) - forward(k, a)) / deg)
    ankle.push(leg.dorsi! / deg)
    const y = frame.world.position[bone('pelvis')][1]
    low = Math.min(low, y)
    high = Math.max(high, y)
    for (const side of ['l', 'r'] as const) {
      const s = sole(rig, frame, side)
      lowest = Math.min(lowest, s.heel[1], s.ball[1], s.toe[1])
      miss = Math.max(miss, length(sub(frame.world.position[bone(`foot_${side}`)], frame.feet[side].ankle)))
      // a point of the sole that touches the floor must stay where it touched
      for (const part of ['heel', 'ball'] as const) {
        const key = side + part
        const p = s[part]
        const down = frame.contact[side] && p[1] < 0.003
        if (!down) delete anchors[key]
        else if (!anchors[key]) anchors[key] = p
        else slide = Math.max(slide, Math.hypot(p[0] - anchors[key]![0], p[2] - anchors[key]![2]))
      }
    }
  }
  const rms = (values: number[], table: number[][]) => Math.sqrt(values.reduce((a, v, i) => a + (v - curve(table, speed, i / count)) ** 2, 0) / values.length)
  // how far from the mean, in standard deviations between people, at the worst sampled moment
  const worst = (values: number[], table: number[][], sd: number[][]) => Math.max(...values.map((v, i) => Math.abs(v - curve(table, speed, i / count)) / curve(sd, speed, i / count)))
  return {
    hip, knee, ankle, slide, lowest, miss,
    pelvisRange: [high - low],
    rmsd: { hip: rms(hip, HIP), knee: rms(knee, KNEE), ankle: rms(ankle, ANKLE) },
    worst: { hip: worst(hip, HIP, HIP_SD), knee: worst(knee, KNEE, KNEE_SD), ankle: worst(ankle, ANKLE, ANKLE_SD) },
  }
}
