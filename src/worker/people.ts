/** Makes whole people off the main thread, so what is on screen keeps moving. It is told where the files are and never looks for them. */
import { breaths, type Breaths } from '../body/breath.ts'
import type { Pose } from '../body/pose.ts'
import { readFolds, type FoldData } from '../body/folds.ts'
import { restJoints } from '../body/rig.ts'
import { readSkin } from '../body/skin.ts'
import { learning, lying, type Moves } from '../clothes/moves.ts'
import { middleCut } from '../clothes/middle.ts'
import { outfit, type Cut, type Outfit } from '../clothes/outfit.ts'
import { usual } from '../clothes/usual.ts'
import { lockAtlas, type Mips } from '../hair/atlas.ts'
import { buildHair, type HairData } from '../hair/build.ts'
import { prepareBase } from '../head/base/face.ts'
import { shared } from '../motion/files.ts'
import { curves, move, type CurveFile, type Shared } from '../motion/moves.ts'
import { createRig } from '../motion/solver.ts'
import { lap } from '../clothes/lap.ts'
import { unpack } from '../head/base/file.ts'
import { readLevels } from '../levels/file.ts'
import { misfits, signed } from '../levels/sign.ts'
import type { Onto } from '../levels/thin.ts'
import { refineNeck } from '../person/band.ts'
import { planNeck, type NeckPlan } from '../person/join.ts'
import type { Person } from '../person/person.ts'
import { buildWhole, LAID, lidMoves, rootOn, shapeWhole, underHair, type Roots, type Whole } from '../person/whole.ts'
import { buildOf, fittings, hold, nearby, type Fitted, type Held, type Near } from './near.ts'

export const FILES = ['person-2.bin', 'folds-2.bin', 'head-1.bin', 'neck-1.bin', 'levels-1.bin'] as const
export type FileName = (typeof FILES)[number]
export type Lids = ReturnType<typeof lidMoves>
export interface Fixed { plan: NeckPlan; mark: Uint8Array; atlas: Mips; folds: FoldData; levels: Onto[] }
export interface Made { id: number; person: Person; whole: Whole; breaths: Breaths; hair: Omit<HairData, 'strands'>; roots: { beard: Roots; head?: Roots }; outfit?: Outfit; lap?: Lap; buildMs: number; hairMs: number; clothesMs: number }
/** `lap` is how high the clothes lie over a bent thigh, for the hands of `src/motion`; it comes last. */
export type Lap = ReturnType<typeof lap>
/** What a second worker needs of somebody to answer at once how they would look a little different. */
export type Wearing = Pick<Made, 'whole' | 'hair' | 'outfit'>
/** `curves` are the addresses of the movement, when they are not beside this file. `painted` clothes cost nothing: they are a colour on the skin. `follows` opens the files of a worker that only answers `near`. */
export type Asked = { files: Record<FileName, string>; curves?: Record<CurveFile, string>; follows?: boolean } | { make: Person; id: number; painted?: boolean } | { forget: number } | { hold: Wearing } | { fit: Person; id: number } | { fitted: Fitted[] } | { near: Person; id: number }
/** `loaded` is the share of the files that has come, 0 to 1. `untaught` is said in place of `moves` when the movement could not be had. */
export type Answer = { fixed: Fixed } | { loaded: number } | { holds: true } | { id: number; near: Near } | { id: number; made: Made } | { id: number; lids: Lids } | { id: number; moves: Moves } | { id: number; untaught: true } | { id: number; lap: Lap } | { id: number; fitted: Fitted } | { id?: number; error: string }

const answer = (message: Answer) => postMessage(message)

async function open(files: Record<FileName, string>, follows = false) {
  const read = async (name: FileName): Promise<Uint8Array> => {
    const reply = await fetch(files[name]).catch((why) => { throw new Error(`${name} could not be fetched from ${files[name]} (${why instanceof Error ? why.message : why}).`) })
    if (!reply.ok) throw new Error(`${name} was not found at ${files[name]} (${reply.status}).`)
    const bytes = new Uint8Array(await reply.arrayBuffer())
    // a server that answers every address with its page would otherwise fail much later
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new Error(`${files[name]} answered with something that is not ${name}.`)
    return bytes
  }
  const [body, base, neck, folds, thinner] = await Promise.all([read('person-2.bin').then(readSkin), read('head-1.bin').then(unpack).then(prepareBase), read('neck-1.bin').then(unpack), read('folds-2.bin').then(readFolds), follows ? undefined : read('levels-1.bin').then(readLevels)])
  const plan = refineNeck(planNeck(neck, base.surfaces.skin, body), body)
  let known: Cut | undefined
  const cut = () => (known ??= middleCut(body))
  if (thinner) {
    const wrong = misfits(thinner.signs, signed(body, base, plan, cut()))
    // torn clothes would be worse than slow ones: everybody is drawn whole at every distance
    if (wrong.length) console.error(`levels-1.bin was made for another net (${wrong.join(', ')}) and is left out: run tools/levels/bake.ts again.`)
    answer({ fixed: { plan, mark: body.worn.mark, atlas: lockAtlas(), folds, levels: wrong.length ? [] : thinner.levels } })
  }
  return { body, base, plan, folds, cut }
}

let shop: ReturnType<typeof open> | undefined
const people: { id: number; person: Person; painted?: boolean }[] = [], later: { id: number; made: Made; step: 'lids' | 'moves' | 'lap' }[] = [], fits: { id: number; people: Person[]; pose?: Pose }[] = [], gone = new Set<number>()
const breathe = () => new Promise((next) => setTimeout(next))
let busy = false
let given: Shared | undefined
const movement = () => given ?? shared()

/** Somebody new always comes first; how lids and clothes move is learnt when nobody waits. */
async function work(): Promise<void> {
  if (busy || !shop) return
  busy = true
  try {
    const { body, base, plan, folds, cut } = await shop
    for (;;) {
      const next = people.shift()
      if (next) {
        const { id, person, painted } = next
        try {
          const start = performance.now(), whole = buildWhole(body, base, plan, person), air = breaths(whole.body, restJoints(whole.measures), person), built = performance.now()
          const worn = painted ? undefined : outfit(cut(), whole.body, whole.measures), dressed = performance.now(), { strands: _, ...hair } = buildHair(person, whole.head, underHair(plan, whole, worn))
          const roots: Made['roots'] = { beard: rootOn({ ...plan, positions: whole.worn.positions }, hair.parts.beard) }
          if (worn) roots.head = rootOn({ ...worn.shirt, positions: worn.shirt.positions.subarray(0, worn.shirt.outer * 3) }, hair.parts.head, LAID)
          const made: Made = { id, person, whole, breaths: air, hair, roots, outfit: worn, buildMs: built - start, hairMs: performance.now() - dressed, clothesMs: dressed - built }
          answer({ id, made })
          // the last one asked for is the one who is waited for
          later.unshift({ id, made, step: 'lids' })
        } catch (error) {
          answer({ id, error: String(error) })
        }
      } else {
        const task = later.shift()
        if (!task) {
          const wish = fits[0], person = wish?.people.shift()
          if (!person) break
          const { body: joined, measures, scale } = shapeWhole(body, base, plan, person), worn = outfit(cut(), joined, measures), clothes = new Float32Array(worn.shirt.positions.length + worn.trousers.positions.length)
          clothes.set(worn.shirt.positions)
          clothes.set(worn.trousers.positions, worn.shirt.positions.length)
          // all of them in one pose, or the arms would tell them apart
          const pose = (wish.pose ??= move(createRig(measures), person, movement()).current.pose)
          answer({ id: wish.id, fitted: { person, skin: joined.positions, clothes, pose, hanging: lying(worn, joined, measures, folds, scale)(pose) } })
          if (!wish.people.length) fits.shift()
          await breathe()
          continue
        }
        const { id, step, made: { person, whole, outfit: worn } } = task
        if (gone.delete(id)) continue
        if (step === 'lids') {
          answer({ id, lids: lidMoves(base, plan, person, whole) })
          if (worn) later.unshift({ ...task, step: 'moves' })
        } else if (worn && step === 'lap') {
          answer({ id, lap: lap(worn, whole.body, whole.measures, folds, whole.scale) })
        } else if (worn) {
          const from = movement()
          if (!from.known) {
            // nobody waits for the curves; clothes that have learnt nothing are fitted in every picture: they look the same and cost more
            from.bring('walk').then(() => { later.unshift(task); work() }, (why) => { console.error(why); answer({ id, untaught: true }) })
            continue
          }
          const steps = learning(worn, whole.body, whole.measures, folds, whole.scale, usual(whole.measures, person, from))
          for (let i = 1; ; i++) {
            const { done, value } = steps.next()
            if (done) { answer({ id, moves: value }); later.unshift({ ...task, step: 'lap' }); break }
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

let held: Held | undefined, fitted: Fitted[] = []
async function follow(data: Extract<Asked, { hold: unknown } | { near: unknown } | { fitted: unknown }>) {
  const { body, base, plan } = await shop!
  if ('hold' in data) {
    fitted = []
    held = hold(data.hold.whole, data.hold.hair.parts, data.hold.outfit)
    return answer({ holds: true })
  }
  if ('fitted' in data) return void (fitted = data.fitted.sort((a, b) => buildOf(a.person) - buildOf(b.person)))
  const near = nearby(body, base, plan, held!, data.near, fitted), { shape, hair, clothes, hangs } = near
  postMessage({ id: data.id, near } satisfies Answer, { transfer: [shape.body.positions, shape.body.normals, shape.worn.positions, shape.worn.normals, ...Object.values(hair), ...(clothes ? [clothes] : []), ...(hangs ? [hangs.clothes] : [])].map((a) => a.buffer as ArrayBuffer) })
}

self.onmessage = ({ data }: MessageEvent<Asked>) => {
  if ('hold' in data || 'near' in data || 'fitted' in data) return void follow(data).catch((error) => answer({ id: 'near' in data ? data.id : undefined, error: String(error) }))
  if ('files' in data) {
    given = data.curves && curves(data.curves)
    shop = open(data.files, data.follows)
    shop.catch((error) => answer({ error: error instanceof Error ? error.message : String(error) }))
  } else if ('forget' in data) {
    if (people.some((p) => p.id === data.forget)) people.splice(people.findIndex((p) => p.id === data.forget), 1)
    else if (later.some((l) => l.id === data.forget)) gone.add(data.forget)
    return
  } else if ('fit' in data) fits.push({ id: data.id, people: fittings(data.fit) })
  else people.push({ id: data.id, person: data.make, painted: data.painted })
  work().catch(() => {})
}
