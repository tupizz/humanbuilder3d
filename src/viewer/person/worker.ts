/** Builds whole people off the main thread, so the one on screen keeps moving meanwhile. */
import { readSkin } from '../../body/skin.ts'
import { prepareBase } from '../../head/base/face.ts'
import { unpack } from '../../head/base/file.ts'
import { planNeck, type NeckPlan } from '../../person/join.ts'
import type { Person } from '../../person/person.ts'
import { buildWhole, lidMoves, type Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'

export type Lids = ReturnType<typeof lidMoves>
export type Question = { id: number; person: Person } | { id: number; person: Person; lidsOf: Whole }
export type Answer = { plan: NeckPlan; mark: Uint8Array } | { id: number; person: Person; whole: Whole; buildMs: number } | { id: number; lids: Lids; buildMs: number } | { error: string }
const answer = (message: Answer) => postMessage(message)

const files = Promise.all([
  bytes(new URL('../../body/data/person-2.bin', import.meta.url)).then(readSkin),
  bytes(new URL('../../head/data/head-1.bin', import.meta.url)).then(unpack).then(prepareBase),
  bytes(new URL('../../person/data/neck-1.bin', import.meta.url)).then(unpack),
])
const ready = files.then(([body, base, neck]) => {
  const plan = planNeck(neck, base.surfaces.skin, body)
  answer({ plan, mark: body.worn.mark })
  return { body, base, plan }
})
ready.catch((error) => answer({ error: String(error) }))

self.onmessage = async ({ data }: MessageEvent<Question>) => {
  const { body, base, plan } = await ready, start = performance.now(), { id, person } = data
  if ('lidsOf' in data) return answer({ id, lids: lidMoves(base, plan, person, data.lidsOf), buildMs: performance.now() - start })
  const whole = buildWhole(body, base, plan, person)
  answer({ id, person, whole, buildMs: performance.now() - start })
}
