import { MOVES, type MoveName } from '../character/lists.ts'
import type { CharacterMove } from '../character/character.ts'
import type { CurveFile } from '../motion/moves.ts'

const restricted = new Set(['steps.json', 'run.json', 'acts.json'])

/** Read the file-by-file licence table, never the prose or a move's display name. Unknown terms stay out. */
export function freeFiles(table: string) {
  const allowed = new Set<string>()
  for (const line of table.split('\n')) {
    const [, path, source, licence] = line.split('|').map(s => s.trim())
    const file = /^`src\/motion\/real\/data\/([\w.-]+\.json)`$/.exec(path)?.[1]
    if (file && !restricted.has(file) && !/CMU/i.test(source) && licence === 'CC0') allowed.add(file)
  }
  return allowed
}

export interface Selection { move: CharacterMove; files: CurveFile[] }

/** Only the continuous walk is exported. Its start and stop belong to People, one layer above Learned. */
export function requested(allowed: Set<string>, move?: CharacterMove, names?: readonly MoveName[]): Selection[] {
  const all = new Map<MoveName, CharacterMove>()
  if (move) all.set(move.name, move)
  for (const name of names ?? Object.keys(MOVES) as MoveName[]) if (!all.has(name)) all.set(name, { name })
  const selections: Selection[] = []
  for (const item of all.values()) {
    const name = item.name
    if (!Object.hasOwn(MOVES, name)) throw new RangeError(`Unknown move "${name}".`)
    const files = MOVES[name].data.filter(f => !(name === 'walk' && f === 'steps.json'))
    // The engine reads the neutral gait before any command.
    if (name !== 'walk' && !files.includes('gait.json')) files.push('gait.json')
    const blocked = files.find(f => !allowed.has(f) || restricted.has(f))
    if (blocked) {
      if (!names && move?.name !== name) continue
      if (restricted.has(blocked)) throw new RangeError(`Cannot export "${name}". The CMU licence for ${blocked} forbids reselling motion data, even converted to an animation track. Choose a free move or remove the move from the character.`)
      throw new RangeError(`No export licence for ${blocked} in "${name}".`)
    }
    selections.push({ move: item, files })
  }
  return selections
}
