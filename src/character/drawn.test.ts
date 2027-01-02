/**
 * The alarm for saved characters. A file has every value with a name, and the seed draws the rest: the shape of the face, its moles, the color of the eyes and where each hair grows. A face is what people know
 * somebody by, so for saved characters those draws may not change any more. Three of version 1 are kept here as they came out on 31 December 2026 and three of version 2 as on 1 January 2027, and grown again.
 * The same three stand there once more with a draw for each lock (`person.hair.draw`), as of 2 January 2027. On that day the skin beside the cheek and the brow of version 2 was mended: nothing was drawn anew, and the hair follows the skin.
 * Later that day the locks on top of hair with volume were brought into one layer for the one with a draw for each lock: the same 5864 strands with the same roots, and tips up to 1.5 mm from where they were.
 * After that the layer itself was rounded: the same strands and roots again, and tips up to 2.2 mm from there.
 *
 * RENEW=1 npx vitest run src/character/drawn.test.ts writes the samples again. Read what the test says before that.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { grow } from '../hair/testing.ts'
import { hairSpec } from '../hair/spec.ts'
import type { Strand } from '../hair/strand.ts'
import { moles } from '../skin/paint.ts'
import { irisColor } from '../viewer/face/look.ts'
import { fromLink, personOf } from './character.ts'

const RULE = `A saved character has become somebody else.
What the seed draws for a saved character does not change any more (docs/contract.md, section 13). Who changes the draw of the face, the moles, the eyes or the hair changes what the file means:
that raises VERSION in src/character/shape.ts and keeps the old drawing for the old files.
If the draws are the same and only a mistake in the shape was mended, say so in the pull request with pictures of before and after, and write the samples again: RENEW=1 npx vitest run src/character/drawn.test.ts`

interface Drawn { link: string; head: number[]; hair: Record<string, number[]>; moles: number[]; numbers: number[] }
const fileOf = (version: number) => new URL(`./samples/drawn-${version}.json`, import.meta.url), read = (version: number) => JSON.parse(readFileSync(fileOf(version), 'utf8')) as Record<string, Drawn>
const saved = [1, 2].flatMap((version) => Object.entries(read(version)).map(([name, before]) => ({ version, name, before })))

/** Tenths of a millimetre from the middle of the head, so that a longer leg moves nothing here. */
const tenths = (p: ArrayLike<number>, at: number, origin: readonly number[]) => [0, 1, 2].map((k) => Math.round((p[at + k] - origin[k]) * 1e4))
/** This many of them, evenly through the list. */
const some = (count: number, most: number) => Array.from({ length: Math.min(count, most) }, (_, i) => Math.floor((i * count) / Math.min(count, most)))
/** Root and tip of some strands, and how many there are. */
const strands = (all: Strand[], origin: readonly number[]) => [all.length, ...some(all.length, 40).flatMap((i) => [...tenths(all[i].points, 0, origin), ...tenths(all[i].points, all[i].points.length - 3, origin)])]

function drawn(link: string): Drawn {
  const person = personOf(fromLink(link)), { head, hair } = grow(person), { origin } = head, spec = hairSpec(person)
  return {
    link, head: some(head.positions.length / 3, 240).flatMap((v) => tenths(head.positions, v * 3, origin)),
    hair: Object.fromEntries((['head', 'brows', 'lashes', 'beard'] as const).map((part) => [part, strands(hair.strands[part], origin)])),
    moles: moles(head, person).flatMap(({ on, by, radius, tone }) => [on, ...by.map((v) => Math.round(v * 1e6)), Math.round(radius * 1e6), Math.round(tone * 1e4)]),
    // the color of the iris, that of the hair, how much of it is white, how much is lost, and how thick it is
    numbers: [irisColor(person), ...[...spec.color, spec.grey, spec.recession, spec.crown, spec.thinning, spec.density, spec.diameter, spec.brow].map((v) => Math.round(v * 1e4))],
  }
}

test.each(saved)('version $version: $name still has the face, the moles, the eyes and the hair of the day they were saved', { timeout: 120_000 }, ({ version, name, before }) => {
  const now = drawn(before.link)
  if (process.env.RENEW) return void writeFileSync(fileOf(version), `${JSON.stringify(Object.assign(read(version), { [name]: now }))}\n`)
  /** how far the farthest number is off; another count is another person */
  const off = (a: number[], b: number[]) => (a.length === b.length ? a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0) : Infinity)
  // a tenth of a millimetre may fall to either side when it is rounded
  const far = Object.fromEntries([['face', off(now.head, before.head)], ...Object.keys(before.hair).map((part) => [`hair: ${part}`, off(now.hair[part], before.hair[part])]), ['moles', off(now.moles, before.moles)], ['eyes and color of the hair', off(now.numbers, before.numbers)]].filter(([, by]) => (by as number) > 1))
  expect(far, RULE).toEqual({})
})
