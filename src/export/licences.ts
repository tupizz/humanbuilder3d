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
export function requested(allowed: Set<string>, move?: CharacterMove, names?: readonly MoveName[]) {
  const all = new Map<MoveName, CharacterMove>()
  if (move) all.set(move.name, move)
  for (const name of names ?? Object.keys(MOVES) as MoveName[]) if (!all.has(name)) all.set(name, { name })
  const selections: Selection[] = [], skipped: { name: MoveName; reason: string }[] = []
  for (const item of all.values()) {
    const name = item.name
    if (!Object.hasOwn(MOVES, name)) throw new RangeError(`Unknown move "${name}".`)
    const files = MOVES[name].data.filter(f => !(name === 'walk' && f === 'steps.json'))
    const blocked = files.find(f => restricted.has(f)) ?? files.find(f => !allowed.has(f))
    let reason: string | undefined
    if (blocked) {
      reason = restricted.has(blocked)
        ? `The CMU license for ${blocked} forbids reselling motion data, even converted to an animation track.`
        : `No export license for ${blocked}.`
    } else if (name !== 'walk') reason = `The exporter does not know the move "${name}" yet.`
    if (reason) {
      if (names?.includes(name)) throw new RangeError(`Cannot export "${name}". ${reason}`)
      skipped.push({ name, reason })
    } else selections.push({ move: item, files })
  }
  return { selections, skipped }
}
