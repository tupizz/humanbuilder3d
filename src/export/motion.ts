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
import { lerp } from '../person/vec.ts'

export const RATE = 60
export interface Clip { name: string; poses: Pose[]; metres: number; sources: CurveFile[] }

function closeLoop(poses: Pose[]) {
  const last = poses.length - 1, start = last - Math.min(10, Math.floor(last / 4))
  for (let i = start + 1; i < last; i++) {
    const p = poses[i], t = ((i - start) / (last - start)) ** 2
    p.translation = lerp(p.translation, poses[0].translation, t)
    p.rotations.forEach((q, b) => {
      const to = poses[0].rotations[b], sign = q.reduce((s, v, k) => s + v * to[k], 0) < 0 ? -1 : 1
      for (let k = 0; k < 4; k++) q[k] += (sign * to[k] - q[k]) * t
      const length = Math.hypot(...q)
      for (let k = 0; k < 4; k++) q[k] /= length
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
