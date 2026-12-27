/** The solver looks at one limb alone, many times a tick. Here the limb alone has to end where the whole body puts it. */
import { expect, test } from 'vitest'
import { localRotations, type Angles } from '../body/joints.ts'
import { forward } from '../body/pose.ts'
import { bone } from '../body/skeleton.ts'
import { measure } from '../person/measure.ts'
import { createPerson } from '../person/person.ts'
import { createRng } from '../person/rng.ts'
import { sub, length } from '../person/vec.ts'
import { armChain, createRig, legChain } from './solver.ts'

test.each([1, 2, 3, 4, 5, 6])('arm and leg alone agree with the whole body, person %i', (seed) => {
  const rig = createRig(measure(createPerson(seed))), rng = createRng(seed, 'limbs'), any = (low: number, high: number) => rng.range(low, high)
  for (let i = 0; i < 40; i++) {
    const limb = () => ({ arm: { flex: any(-1, 3.1), abd: any(-0.3, 3.1), rot: any(-1.5, 1.5), elbow: any(0, 2.5), shrug: any(-0.1, 0.5), pronation: any(-1, 1), wrist: any(-1, 1) }, leg: { flex: any(-0.3, 2.2), abd: any(-0.4, 0.7), rot: any(-0.7, 0.7), knee: any(0, 2.6) } })
    const angles: Angles = { pelvis: { tilt: any(-0.3, 0.6), list: any(-0.2, 0.2), turn: any(-3, 3) }, spine: { flex: any(-0.4, 1.3), side: any(-0.5, 0.5), twist: any(-0.7, 0.7) }, l: limb(), r: limb() }
    const world = forward(rig.rest, { rotations: localRotations(rig.measures, angles), translation: [any(-1, 1), any(-0.5, 0.2), any(-1, 1)] })
    for (const side of ['l', 'r'] as const) {
      const { arm, leg } = angles[side]!, pelvis = bone('pelvis')
      expect(length(sub(armChain(rig, world, side, arm!)(arm!.flex!, arm!.abd!, arm!.elbow!), world.position[bone(`hand_${side}`)]))).toBeLessThan(1e-7)
      expect(length(sub(legChain(rig, world.position[pelvis], world.rotation[pelvis], side, leg!).ankle, world.position[bone(`foot_${side}`)]))).toBeLessThan(1e-7)
    }
  }
})
