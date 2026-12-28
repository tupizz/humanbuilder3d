/** Builds whole people off the main thread, so the one on screen keeps moving meanwhile. */
import { breaths, type Breaths } from '../../body/breath.ts'
import { readFolds, type FoldData } from '../../body/folds.ts'
import { restJoints } from '../../body/rig.ts'
import { learnedSkin, readSkin } from '../../body/skin.ts'
import { learning, type Moves } from '../../clothes/moves.ts'
import { usual } from '../../clothes/usual.ts'
import { cutOut, MIDDLE, outfit, type Outfit } from '../../clothes/outfit.ts'
import { lockAtlas, type Mips } from '../../hair/atlas.ts'
import { buildHair, type HairData } from '../../hair/build.ts'
import { shared } from '../../motion/files.ts'
import { prepareBase } from '../../head/base/face.ts'
import { unpack } from '../../head/base/file.ts'
import { planNeck, type NeckPlan } from '../../person/join.ts'
import { learnedMeasures } from '../../person/learned.ts'
import { createPerson, type Person } from '../../person/person.ts'
import { solve } from '../../person/solve.ts'
import { targets } from '../../person/targets.ts'
import { buildWhole, lidMoves, underHair, type Whole } from '../../person/whole.ts'
import { bytes } from '../body/bytes.ts'

export type Lids = ReturnType<typeof lidMoves>
/** `fitted` cloth of its own, which moves over the body, or clothes `painted` on the skin, which cost nothing */
export type Clothes = 'fitted' | 'painted'
export type Question = { id: number; person: Person; clothes: Clothes } | { id: number; person: Person; lidsOf: Whole } | { id: number; person: Person; movesOf: Whole; outfit: Outfit }
/** The hair as the page draws it, without the strands it was made of. */
export type Worn = Omit<HairData, 'strands'>
export interface Made { id: number; person: Person; whole: Whole; breaths: Breaths; hair: Worn; outfit?: Outfit; buildMs: number; hairMs: number; clothesMs: number }
export type Answer = { plan: NeckPlan; mark: Uint8Array; atlas: Mips; folds: FoldData } | Made | { id: number; lids: Lids; buildMs: number } | { id: number; moves?: Moves; buildMs: number } | { error: string }
const answer = (message: Answer) => postMessage(message)

const files = Promise.all([
  bytes(new URL('../../body/data/person-2.bin', import.meta.url)).then(readSkin),
  bytes(new URL('../../head/data/head-1.bin', import.meta.url)).then(unpack).then(prepareBase),
  bytes(new URL('../../person/data/neck-1.bin', import.meta.url)).then(unpack),
  bytes(new URL('../../body/data/folds-2.bin', import.meta.url)).then(readFolds),
])
const ready = files.then(([body, base, neck, folds]) => {
  const plan = planNeck(neck, base.surfaces.skin, body)
  answer({ plan, mark: body.worn.mark, atlas: lockAtlas(), folds })
  const middle = createPerson(1, MIDDLE), asked = targets(middle), solution = solve(middle, asked)
  return { body, base, plan, folds, cut: cutOut(learnedSkin(body, solution), learnedMeasures(middle, asked, solution)) }
})
ready.catch((error) => answer({ error: String(error) }))

/** Teaches clothes a few poses at a time, and gives up once somebody new is asked for. */
let newest = 0
async function moves(person: Person, { body, measures, scale }: Whole, worn: Outfit, folds: FoldData): Promise<Moves | undefined> {
  const mine = newest, from = shared()
  try {
    await from.bring('walk')
  } catch (why) {
    // clothes that have learnt nothing are fitted in every picture: they look the same and cost more
    return void console.error(why)
  }
  const steps = learning(worn, body, measures, folds, scale, usual(measures, person, from))
  for (let i = 1; mine === newest; i++) {
    const { done, value } = steps.next()
    if (done) return value
    if (i % 4 === 0) await new Promise((next) => setTimeout(next))
  }
}

self.onmessage = async ({ data }: MessageEvent<Question>) => {
  if ('clothes' in data) newest = data.id
  const { body, base, plan, cut, folds } = await ready, start = performance.now(), { id, person } = data
  if ('lidsOf' in data) return answer({ id, lids: lidMoves(base, plan, person, data.lidsOf), buildMs: performance.now() - start })
  if ('movesOf' in data) return answer({ id, moves: await moves(person, data.movesOf, data.outfit, folds), buildMs: performance.now() - start })
  const whole = buildWhole(body, base, plan, person), air = breaths(whole.body, restJoints(whole.measures), person), built = performance.now()
  const { strands: _, ...hair } = buildHair(person, whole.head, underHair(plan, whole)), grown = performance.now(), worn = data.clothes === 'fitted' ? outfit(cut, whole.body, whole.measures) : undefined, now = performance.now()
  answer({ id, person, whole, breaths: air, hair, outfit: worn, buildMs: built - start, hairMs: grown - built, clothesMs: now - grown })
}
