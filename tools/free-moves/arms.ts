/** Arm angles in chest axes from the places of the joints, for any reader. Lengths cancel, so the unit does not matter. */
import { Vector3 } from 'three'
import type { Arm } from '../../src/body/joints.ts'
import { smooth, wrap } from '../../src/motion/real/legs.ts'
import { clamp } from '../../src/person/person.ts'

export type Measured = Required<Pick<Arm, 'flex' | 'abd' | 'rot' | 'elbow'>> & Pick<Arm, 'pronation' | 'wrist' | 'deviation'>
export interface Limb { shoulder: Vector3; elbow: Vector3; wrist: Vector3; index?: Vector3; little?: Vector3 }

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)
export const unit = (v: Vector3) => {
  if (!(v.length() > 1e-7)) throw new Error('Missing or degenerate bone axis')
  return v.normalize()
}
/** Left, up along the trunk, and ahead. */
export function chestAxes(left: Vector3, right: Vector3, neck: Vector3, hip: Vector3) {
  const x = unit(left.clone().sub(right)), z = unit(x.clone().cross(neck.clone().sub(hip)))
  return { x, y: z.clone().cross(x), z }
}
export function armAngles(sign: number, { shoulder, elbow: joint, wrist, index, little }: Limb, { x, y, z }: ReturnType<typeof chestAxes>, prev?: Measured, straight = 0): Measured {
  const inChest = (a: Vector3, b: Vector3) => {
    const v = unit(b.clone().sub(a))
    return new Vector3(v.dot(x), v.dot(y), v.dot(z))
  }
  const up = inChest(shoulder, joint), lower = inChest(joint, wrist)
  const flex = Math.atan2(up.z, -up.y), abd = Math.asin(clamp(up.x * sign, -1, 1))
  const inUpper = (v: Vector3) => v.applyAxisAngle(X, flex).applyAxisAngle(Z, -sign * abd)
  const fore = inUpper(lower), elbow = Math.acos(clamp(-fore.y, -1, 1))
  // The bending plane is undefined on a straight arm.
  // Below `straight` radians it hardly is: there the turn of the upper arm stays where it was and the forearm takes up the rest.
  const seen = Math.sin(elbow) < 1e-4 ? (prev?.rot ?? 0) : Math.atan2(-sign * fore.x, fore.z)
  const rot = prev && elbow < straight ? prev.rot + wrap(seen - prev.rot) * smooth(elbow / straight) ** 2 : seen
  const a: Measured = { flex, abd, rot, elbow }
  if (index && little) {
    // Unwind the elbow before decomposing the palm in the engine's Y-Z-X order.
    const local = (v: Vector3) => inUpper(v).applyAxisAngle(Y, sign * rot).applyAxisAngle(X, elbow)
    const palm = unit(inChest(wrist, index).add(inChest(wrist, little)))
    const down = local(palm), thumb = local(inChest(little, index))
    const across = unit(thumb.cross(down)), ahead = across.clone().cross(down).negate()
    a.pronation = -sign * Math.atan2(-across.z, across.x)
    a.wrist = -sign * Math.asin(clamp(across.y, -1, 1))
    a.deviation = -Math.atan2(-ahead.y, -down.y)
  }
  return a
}
/** 0 for a hanging arm, 1 for a wrist level with the shoulder. */
export const wristRise = ({ shoulder, elbow, wrist }: Limb, neck: Vector3, hip: Vector3) =>
  1 + wrist.clone().sub(shoulder).dot(unit(neck.clone().sub(hip))) / (shoulder.distanceTo(elbow) + elbow.distanceTo(wrist))
