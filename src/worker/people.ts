/** Makes whole people off the main thread, so what is on screen keeps moving. It is told where the files are and never looks for them. */
import { breaths, type Breaths } from '../body/breath.ts'
import { readFolds, type FoldData } from '../body/folds.ts'
import { restJoints } from '../body/rig.ts'
import { learnedSkin, readSkin } from '../body/skin.ts'
import { learning, type Moves } from '../clothes/moves.ts'
import { cutOut, MIDDLE, outfit, type Outfit } from '../clothes/outfit.ts'
import { usual } from '../clothes/usual.ts'
import { lockAtlas, type Mips } from '../hair/atlas.ts'
import { buildHair, type HairData } from '../hair/build.ts'
import { prepareBase } from '../head/base/face.ts'
import { shared } from '../motion/files.ts'
import { unpack } from '../head/base/file.ts'
import { planNeck, type NeckPlan } from '../person/join.ts'
import { learnedMeasures } from '../person/learned.ts'
import { createPerson, type Person } from '../person/person.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import { buildWhole, lidMoves, underHair, type Whole } from '../person/whole.ts'

export const FILES = ['person-2.bin', 'folds-2.bin', 'head-1.bin', 'neck-1.bin'] as const
export type FileName = (typeof FILES)[number]
export type Lids = ReturnType<typeof lidMoves>
export interface Fixed { plan: NeckPlan; mark: Uint8Array; atlas: Mips; folds: FoldData }
export interface Made { id: number; person: Person; whole: Whole; breaths: Breaths; hair: Omit<HairData, 'strands'>; outfit: Outfit; buildMs: number; hairMs: number; clothesMs: number }
export type Asked = { files: Record<FileName, string> } | { make: Person; id: number } | { forget: number }
export type Answer = { fixed: Fixed } | { id: number; made: Made } | { id: number; lids: Lids } | { id: number; moves: Moves } | { id?: number; error: string }

const answer = (message: Answer) => postMessage(message)

async function open(files: Record<FileName, string>) {
  const read = async (name: FileName): Promise<Uint8Array> => {
    const reply = await fetch(files[name]).catch((why) => { throw new Error(`${name} could not be fetched from ${files[name]} (${why instanceof Error ? why.message : why}).`) })
    if (!reply.ok) throw new Error(`${name} was not found at ${files[name]} (${reply.status}).`)
    const bytes = new Uint8Array(await reply.arrayBuffer())
    // a server that answers every address with its page would otherwise fail much later
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new Error(`${files[name]} answered with something that is not ${name}.`)
    return bytes
  }
  const [body, base, neck, folds] = await Promise.all([read('person-2.bin').then(readSkin), read('head-1.bin').then(unpack).then(prepareBase), read('neck-1.bin').then(unpack), read('folds-2.bin').then(readFolds)])
  const plan = planNeck(neck, base.surfaces.skin, body), middle = createPerson(1, MIDDLE), asked = targets(middle), solution = solve(middle, asked)
  answer({ fixed: { plan, mark: body.worn.mark, atlas: lockAtlas(), folds } })
  return { body, base, plan, folds, cut: cutOut(learnedSkin(body, solution), learnedMeasures(middle, asked, solution)) }
}

let shop: ReturnType<typeof open> | undefined
const people: { id: number; person: Person }[] = [], later: { id: number; made: Made; step: 'lids' | 'moves' }[] = [], gone = new Set<number>()
const breathe = () => new Promise((next) => setTimeout(next))
let busy = false

/** Somebody new always comes first; how lids and clothes move is learnt when nobody waits. */
async function work(): Promise<void> {
  if (busy || !shop) return
  busy = true
  try {
    const { body, base, plan, folds, cut } = await shop
    for (;;) {
      const next = people.shift()
      if (next) {
        const { id, person } = next
        try {
          const start = performance.now(), whole = buildWhole(body, base, plan, person), air = breaths(whole.body, restJoints(whole.measures), person), built = performance.now()
          const { strands: _, ...hair } = buildHair(person, whole.head, underHair(plan, whole)), grown = performance.now(), worn = outfit(cut, whole.body, whole.measures)
          const made: Made = { id, person, whole, breaths: air, hair, outfit: worn, buildMs: built - start, hairMs: grown - built, clothesMs: performance.now() - grown }
          answer({ id, made })
          later.push({ id, made, step: 'lids' })
        } catch (error) {
          answer({ id, error: String(error) })
        }
      } else {
        const task = later.shift()
        if (!task) break
        const { id, step, made: { person, whole, outfit: worn } } = task
        if (gone.delete(id)) continue
        if (step === 'lids') {
          answer({ id, lids: lidMoves(base, plan, person, whole) })
          later.push({ ...task, step: 'moves' })
        } else {
          const from = shared()
          try {
            await from.bring('walk')
          } catch (why) {
            // clothes that have learnt nothing are fitted in every picture: they look the same and cost more
            console.error(why)
            continue
          }
          const steps = learning(worn, whole.body, whole.measures, folds, whole.scale, usual(whole.measures, person, from))
          for (let i = 1; ; i++) {
            const { done, value } = steps.next()
            if (done) { answer({ id, moves: value }); break }
            if (i % 4 === 0) await breathe()
            if (people.length) { later.unshift(task); break }
            if (gone.delete(id)) break
          }
        }
      }
      await breathe()
    }
  } finally {
    busy = false
  }
}

self.onmessage = ({ data }: MessageEvent<Asked>) => {
  if ('files' in data) {
    shop = open(data.files)
    shop.catch((error) => answer({ error: error instanceof Error ? error.message : String(error) }))
  } else if ('forget' in data) {
    if (people.some((p) => p.id === data.forget)) people.splice(people.findIndex((p) => p.id === data.forget), 1)
    else if (later.some((l) => l.id === data.forget)) gone.add(data.forget)
    return
  } else people.push({ id: data.id, person: data.make })
  work().catch(() => {})
}
