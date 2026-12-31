import { copied, type Pose } from '../body/pose.ts'
import type { CharacterMove } from '../character/character.ts'
import { curves, CURVE_FILES, move as createMotion } from '../motion/moves.ts'
import type { Selection } from './licences.ts'
import type { CurveFile } from '../motion/moves.ts'
import { drawOf, type Curves } from '../motion/real/gait.ts'
import { Learned } from '../motion/real/learned.ts'
import { createRig } from '../motion/solver.ts'
import type { Measures } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { inverse, mul, type Quat } from '../body/quat.ts'
import { add, scale, sub } from '../person/vec.ts'

export const RATE = 60
export interface Clip { name: string; poses: Pose[]; metres: number; sources: CurveFile[] }

/** Correct only the mismatch over the seam. Blending whole poses would slow the stride as the planted foot rolls. */
function closeLoop(poses: Pose[]) {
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
  }
  poses[last] = copied(poses[0])
}

type Read = (file: CurveFile) => Promise<Curves>

/** Other actions use the engine's command interface. Even its eager loader only receives approved files. */
async function action(person: Person, m: Measures, move: CharacterMove, files: CurveFile[], read: Read): Promise<Clip> {
  const gait = await read('gait.json')
  const addresses = Object.fromEntries(CURVE_FILES.map(f => [f, f])) as Record<CurveFile, string>
  const from = curves(addresses, async key => {
    if (key === 'gait.json') return gait
    if (key === 'run.json') return { run: gait.walk }
    if (key === 'steps.json') return { names: [], pieces: [] }
    const file = files.find(f => f === key)
    if (!file) throw new Error(`Undeclared curve ${key} in ${move.name}.`)
    return read(file)
  })
  await from.bring('walk')
  const actor = createMotion(createRig(m), person, from)
  const { name, ...how } = move
  await actor.command({ action: name, ...how })
  const poses = Array.from({ length: 4 * RATE + 1 }, () => copied(actor.advance(1 / RATE).pose))
  return { name, poses, metres: 0, sources: files }
}

export async function motions(person: Person, m: Measures, moves: Selection[], read: Read) {
  const clips: Clip[] = []
  for (const { move, files } of moves) {
    if (move.name !== 'walk') {
      clips.push(await action(person, m, move, files, read))
      continue
    }
    if (files.length !== 1 || files[0] !== 'gait.json') throw new Error('The sources of the walk have changed.')
    const gait = await read(files[0])
    // Learned evaluates both slots before mixing them. Fill both with CC0 walking data.
    const walking = new Learned(createRig(m), person, { ...gait, run: gait.walk }, drawOf(person.seed))
    const { name, ...options } = move
    walking.command({ action: name, ...options })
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
    closeLoop(poses)
    clips.push({ name, poses, metres, sources: files })
  }
  return clips
}
