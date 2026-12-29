/** How the hands lie on one body, off the main thread: as it was kept, or worked out anew. */
import { readFolds } from '../../body/folds.ts'
import { restJoints } from '../../body/rig.ts'
import type { Outfit } from '../../clothes/outfit.ts'
import { keyOf, markOf, same } from '../../life/kept.ts'
import { clothedSkin, skinOf } from '../../life/skin.ts'
import { fit, type Fit } from '../../life/touch.ts'
import type { Person } from '../../person/person.ts'
import type { Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'
import { gathering, type Piece } from './pieces.ts'
import { keep, kept } from './store.ts'

export type Asked = Pick<Whole, 'measures' | 'scale'> & { person: Person; joined: Whole['body']; outfit?: Outfit }
/** `known`: what was kept is of this very body and these clothes */
export type Answer = { fit: Fit; known: boolean } | { error: string }

async function answer({ person, joined, measures, scale, outfit }: Asked) {
  try {
    const key = keyOf(person, Boolean(outfit)), mark = markOf(joined, outfit), found = await kept(key)
    if (found && same(found.mark, mark)) return postMessage({ fit: found.fit, known: true } satisfies Answer)
    const rest = restJoints(measures), folds = await readFolds(await bytes(new URL('../../body/data/folds-2.bin', import.meta.url)))
    const made = fit(rest, outfit ? clothedSkin(joined, rest, folds, scale, outfit) : skinOf(joined, rest, folds, scale))
    postMessage({ fit: made, known: false } satisfies Answer)
    // a device that keeps nothing works it out again next time
    await keep(key, mark, made).catch(() => {})
    postMessage({ done: true })
  } catch (error) {
    postMessage({ error: String(error) } satisfies Answer)
  }
}

const take = gathering<Asked>()
self.onmessage = ({ data }: MessageEvent<Piece>) => {
  const asked = take(data)
  if (asked) void answer(asked)
}
