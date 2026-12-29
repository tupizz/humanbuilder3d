/** Works out how the hands lie on one body, off the main thread. */
import { readFolds } from '../../body/folds.ts'
import { restJoints } from '../../body/rig.ts'
import type { Outfit } from '../../clothes/outfit.ts'
import { keyOf, markOf } from '../../life/kept.ts'
import { clothedSkin, skinOf } from '../../life/skin.ts'
import { fit, type Fit } from '../../life/touch.ts'
import type { Person } from '../../person/person.ts'
import type { Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'
import { gathering, type Piece } from './pieces.ts'
import { keep } from './shelf.ts'

/** `version`: what a kept fit is called, empty for not keeping it */
export type Asked = Pick<Whole, 'measures' | 'scale'> & { person: Person; joined: Whole['body']; outfit?: Outfit; version: string }
export type Answer = { fit: Fit } | { error: string }

async function answer({ person, joined, measures, scale, outfit, version }: Asked) {
  try {
    const rest = restJoints(measures), folds = await readFolds(await bytes(new URL('../../body/data/folds-2.bin', import.meta.url)))
    const made = fit(rest, outfit ? clothedSkin(joined, rest, folds, scale, outfit) : skinOf(joined, rest, folds, scale))
    postMessage({ fit: made } satisfies Answer)
    // a device that keeps nothing works it out again next time
    if (version) await keep(keyOf(person, Boolean(outfit)), markOf(joined, outfit), made, version).catch(() => {})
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
