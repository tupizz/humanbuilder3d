/** The same samples from a recording of somebody. In both skeletons the joints lie in anatomical axes when nothing is turned:
 * left +X, up +Y, ahead +Z, arms out and palms down. */
import { Quaternion, Vector3 } from 'three'
import { rotate } from '../../src/body/quat.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import { wrap } from '../../src/motion/real/legs.ts'
import { armAngles, chestAxes, unit, wristRise, type Limb, type Measured } from './arms.ts'
import { posed, type Recording } from './bvh.ts'
import type { Sample } from './fbx.ts'

/** What each skeleton calls the joints of an arm, after the side, and the trunk they hang from. */
const NAMES = {
  accad: { collar: 'Shoulder', shoulder: 'Arm', elbow: 'ForeArm', wrist: 'Hand', chest: 'Spine1' },
  style: { collar: 'Collar', shoulder: 'Shoulder', elbow: 'Elbow', wrist: 'Wrist', chest: 'Chest4' },
}

/** An arm bent less than this, in radians, does not show which way its elbow faces. */
const STRAIGHT = 0.21

/** Half a turn one way and half a turn the other are the same place. Keep to the side the arm came from, or whoever reads
 * between two samples would spin it all the way around. */
function onward(now: Measured, before?: Measured): Measured {
  if (before) for (const k of ['flex', 'rot', 'pronation', 'deviation'] as const) {
    now[k] = before[k]! + wrap(now[k]! - before[k]!)
  }
  return now
}

export function samples(recording: Recording): Sample[] {
  const names = recording.joints.some(j => j.name === 'LeftForeArm') ? NAMES.accad : NAMES.style
  const out: Sample[] = []
  for (const row of recording.rows) {
    const joints = posed(recording, row)
    const at = (name: string) => new Vector3(...joints.get(name)!.at), turn = (name: string) => new Quaternion(...joints.get(name)!.turn)
    // There are no fingers. The turn of the hand says where two knuckles would be.
    const knuckle = (side: 'Left' | 'Right', ahead: number) => {
      const hand = joints.get(side + names.wrist)!, sign = side === 'Left' ? 1 : -1
      return at(side + names.wrist).add(new Vector3(...rotate(hand.turn, [sign * 0.08, 0, ahead] as Vec3)))
    }
    const limb = (side: 'Left' | 'Right'): Limb => ({ shoulder: at(side + names.shoulder), elbow: at(side + names.elbow), wrist: at(side + names.wrist), index: knuckle(side, 0.03), little: knuckle(side, -0.03) })
    const l = limb('Left'), r = limb('Right'), neck = at('Neck'), hip = at('Hips'), frame = chestAxes(l.shoulder, r.shoulder, neck, hip)
    const chest = turn(names.chest), pelvis = turn('Hips').invert()
    const reach = (side: 'Left' | 'Right') => unit(at(side + names.shoulder).sub(at(side + names.collar))).applyQuaternion(chest.clone().invert())
    const last = out.at(-1)
    out.push({
      l: onward(armAngles(1, l, frame, last?.l, STRAIGHT), last?.l), r: onward(armAngles(-1, r, frame, last?.r, STRAIGHT), last?.r),
      chest: pelvis.clone().multiply(chest), head: pelvis.clone().multiply(turn('Head')),
      rise: { l: wristRise(l, neck, hip), r: wristRise(r, neck, hip) }, reach: { l: reach('Left'), r: reach('Right') },
    })
  }
  return out
}
