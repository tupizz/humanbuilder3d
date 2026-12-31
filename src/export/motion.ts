import { copied, type Pose } from '../body/pose.ts'
import type { CharacterMove } from '../character/character.ts'
import { MOVES, type MoveName } from '../character/lists.ts'
import type { CurveFile } from '../motion/moves.ts'
import { drawOf, type Curves } from '../motion/real/gait.ts'
import { Learned } from '../motion/real/learned.ts'
import { createRig } from '../motion/solver.ts'
import type { Measures } from '../person/measure.ts'
import type { Person } from '../person/person.ts'
import { lerp } from '../person/vec.ts'

export const RATE = 60
export interface Clip { name: string; poses: Pose[]; metres: number; sources: CurveFile[] }

// Only the continuous cycle is exported. The start and stop in MOVES.walk belong to People, one layer above Learned.
function sources(name: MoveName): CurveFile[] {
  if (!Object.hasOwn(MOVES, name)) throw new RangeError(`Unknown move "${name}".`)
  return MOVES[name].data.filter(f => !(name === 'walk' && f === 'steps.json'))
}

const free = (f: CurveFile) => f === 'gait.json' || f === 'stairs.json'
export function requested(move?: CharacterMove, names: readonly MoveName[] = (Object.keys(MOVES) as MoveName[]).filter(n => sources(n).every(free))): CharacterMove[] {
  const all = new Map<MoveName, CharacterMove>()
  if (move) all.set(move.name, move)
  for (const name of names) if (!all.has(name)) all.set(name, { name })
  for (const { name } of all.values()) for (const f of sources(name)) if (!free(f)) {
    if (['steps.json', 'run.json', 'acts.json'].includes(f)) throw new RangeError(`Cannot export "${name}". The CMU licence for ${f} forbids reselling motion data, even converted to an animation track. Choose a free move or remove the move from the character.`)
    throw new RangeError(`No export licence for ${f} in "${name}".`)
  }
  return [...all.values()]
}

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

export async function motions(person: Person, m: Measures, moves: CharacterMove[], read: (file: CurveFile) => Promise<Curves>) {
  const clips: Clip[] = []
  for (const move of moves) {
    const files = sources(move.name)
    if (files.some(f => !free(f))) throw new Error('Only free curves can be sampled.')
    if (files.length !== 1 || files[0] !== 'gait.json') throw new Error(`Unsupported curves for ${move.name}.`)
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
