/** Builds whole people off the main thread, so the one on screen keeps moving meanwhile. */
import { breaths, type Breaths } from '../../body/breath.ts'
import { restJoints } from '../../body/rig.ts'
import { readSkin } from '../../body/skin.ts'
import { lockAtlas, type Mips } from '../../hair/atlas.ts'
import { buildHair, type HairData } from '../../hair/build.ts'
import { prepareBase } from '../../head/base/face.ts'
import { unpack } from '../../head/base/file.ts'
import { planNeck, type NeckPlan } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import { buildWhole, lidMoves, underHair, type Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'

export type Lids = ReturnType<typeof lidMoves>
export type Question = { id: number; person: Person } | { id: number; person: Person; lidsOf: Whole }
/** The hair as the page draws it, without the strands it was made of. */
export type Worn = Omit<HairData, 'strands'>
export interface Made { id: number; person: Person; whole: Whole; breaths: Breaths; hair: Worn; buildMs: number; hairMs: number }
export type Answer = { plan: NeckPlan; mark: Uint8Array; atlas: Mips } | Made | { id: number; lids: Lids; buildMs: number } | { error: string }
const answer = (message: Answer) => postMessage(message)

const files = Promise.all([
  bytes(new URL('../../body/data/person-2.bin', import.meta.url)).then(readSkin),
  bytes(new URL('../../head/data/head-1.bin', import.meta.url)).then(unpack).then(prepareBase),
  bytes(new URL('../../person/data/neck-1.bin', import.meta.url)).then(unpack),
])
const ready = files.then(([body, base, neck]) => {
  const plan = planNeck(neck, base.surfaces.skin, body)
  answer({ plan, mark: body.worn.mark, atlas: lockAtlas() })
  return { body, base, plan }
})
ready.catch((error) => answer({ error: String(error) }))

self.onmessage = async ({ data }: MessageEvent<Question>) => {
  const { body, base, plan } = await ready, start = performance.now(), { id, person } = data
  if ('lidsOf' in data) return answer({ id, lids: lidMoves(base, plan, person, data.lidsOf), buildMs: performance.now() - start })
  const whole = buildWhole(body, base, plan, person), air = breaths(whole.body, restJoints(whole.measures), person), built = performance.now()
  const { strands: _, ...hair } = buildHair(person, whole.head, underHair(plan, whole)), now = performance.now()
  answer({ id, person, whole, breaths: air, hair, buildMs: built - start, hairMs: now - built })
}
