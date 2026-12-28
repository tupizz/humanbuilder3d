/** Builds a person off the main thread, so the one on screen keeps moving meanwhile. */
import { breaths, type Breaths } from '../../body/breath.ts'
import { restJoints } from '../../body/rig.ts'
import { learnedSkin, readSkin } from '../../body/skin.ts'
import type { JoinedPerson } from '../../person/join.ts'
import { learnedMeasures } from '../../person/learned.ts'
import type { Person } from '../../person/person.ts'
import { solve } from '../../person/solve.ts'
import { targets, type Measures } from '../../person/targets.ts'
import { bytes } from './bytes.ts'

export interface Built { person: Person; joined: JoinedPerson; mark: Uint8Array; measures: Measures; breaths: Breaths; scale: number; buildMs: number }

const data = bytes(new URL('../../body/data/person-2.bin', import.meta.url)).then(readSkin)
data.catch((error) => postMessage({ error: String(error) }))

self.onmessage = async ({ data: person }: MessageEvent<Person>) => {
  const skin = await data, start = performance.now(), asked = targets(person), body = solve(person, asked)
  const joined = learnedSkin(skin, body), measures = learnedMeasures(person, asked, body)
  postMessage({ person, joined, mark: skin.worn.mark, measures, breaths: breaths(joined, restJoints(measures), person), scale: body.scale, buildMs: performance.now() - start } satisfies Built)
}
