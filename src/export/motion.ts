import { copied, forward, type Pose } from '../body/pose.ts'
import type { Selection } from './licences.ts'
import { cc0Walk, type CurveFile } from '../motion/moves.ts'
import type { Curves } from '../motion/real/gait.ts'
import { sole } from '../motion/feet.ts'
import { createRig, type Rig } from '../motion/solver.ts'
import type { Measures } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { inverse, mul, type Quat } from '../body/quat.ts'
import { add, scale, sub } from '../person/vec.ts'

export const RATE = 60
export interface Clip { name: string; poses: Pose[]; metres: number; sources: CurveFile[] }

/** Correct only the mismatch over the seam. Blending whole poses would slow the stride as the planted foot rolls. */
function closeLoop(poses: Pose[], support?: Rig) {
  const last = poses.length - 1, start = Math.max(0, last - 20)
  const offset = sub(poses[0].translation, poses[last].translation)
  const turns = poses[0].rotations.map((q, b) => mul(q, inverse(poses[last].rotations[b])))
  for (let i = start + 1; i < last; i++) {
    const p = poses[i], u = (i - start) / (last - start), t = u * u * (3 - 2 * u)
    p.translation = add(p.translation, scale(offset, t))
    p.rotations = p.rotations.map((q, b) => {
      const [x, y, z, w] = turns[b], a = w < 0 ? -t : t
      const partial: Quat = [x * a, y * a, z * a, 1 - t + w * a]
      const length = Math.hypot(...partial)
      for (let k = 0; k < 4; k++) partial[k] /= length
      return mul(partial, q)
    })
    // At the walking limit a change of ankle angle can lift the support foot by
    // several millimeters. Restore its height without changing forward speed.
    if (support) {
      const world = forward(support.rest, p)
      const low = (side: 'l' | 'r') => {
        const { heel, ball, toe } = sole(support, world, side)
        return Math.min(heel[1], ball[1], toe[1])
      }
      p.translation[1] -= Math.min(low('l'), low('r'))
    }
  }
  poses[last] = copied(poses[0])
}

type Read = (file: CurveFile) => Promise<Curves>

export async function motions(person: Person, m: Measures, moves: Selection[], read: Read) {
  const clips: (Clip & { speed: number })[] = []
  for (const { move, files } of moves) {
    if (move.name !== 'walk') throw new RangeError(`The exporter does not know the move "${move.name}" yet.`)
    if (files.length !== 1 || files[0] !== 'gait.json') throw new Error('The sources of the walk have changed.')
    const { name, speed } = move
    const rig = createRig(m), walking = cc0Walk(rig, person, await read(files[0]), speed)
    const poses: Pose[] = []
    let contact = false
    for (let i = 0; i < 14 * RATE; i++) {
      const f = walking.advance(1 / RATE)
      const lands = f.contact.l && !contact
      contact = f.contact.l
      if (i < 4 * RATE || (!poses.length && !lands)) continue
      poses.push(copied(f.pose))
      if (lands && poses.length > 1) break
    }
    if (poses.length < 3) throw new Error(`No complete stride for ${name}.`)
    const from = poses[0].translation[2], metres = poses.at(-1)!.translation[2] - from
    poses.forEach((p, i) => { p.translation[2] -= from + metres * i / (poses.length - 1) })
    closeLoop(poses, walking.atLimit ? rig : undefined)
    clips.push({ name, poses, metres, sources: files, speed: walking.speed })
  }
  return clips
}
