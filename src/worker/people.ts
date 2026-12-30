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
import { memoryOf } from './give.ts'
import { buildOf, fittings, hold, nearby, type Fitted, type Held, type Near } from './near.ts'
import { ENOUGH, WEIGHTS } from './weights.ts'

export const FILES = ['person-2.bin', 'folds-2.bin', 'head-1.bin', 'neck-1.bin', 'levels-1.bin'] as const
export type FileName = (typeof FILES)[number]
export type Lids = ReturnType<typeof lidMoves>
export interface Fixed { plan: NeckPlan; mark: Uint8Array; folds: FoldData }
export interface Made { id: number; person: Person; whole: Whole; breaths: Breaths; hair: Omit<HairData, 'strands'>; roots: { beard: Roots; head?: Roots }; outfit?: Outfit; lap?: Lap; buildMs: number; hairMs: number; clothesMs: number }
/** `lap` is how high the clothes lie over a bent thigh, for the hands of `src/motion`; it comes last. */
export type Lap = ReturnType<typeof lap>
/** The clothes as they lie on somebody who stands and has done nothing yet, shirt first, before the bones move them. */
export interface Hung { pose: Pose; clothes: Float32Array }
/** What a second worker needs of somebody to answer at once how they would look a little different. */
export type Wearing = Pick<Made, 'whole' | 'hair' | 'outfit'>
/** `curves` are the addresses of the movement, when they are not beside this file. `painted` clothes cost nothing: they are a colour on the skin. `follows` opens the files of a worker that only answers `near`. `helper` leads to a worker that was told `helps`: it paints the hair and cuts the clothes, which are the same for everybody, while this one opens its files. `alone` says that there is no such worker after all. `fit` asks for the clothes of somebody at other weights, once nobody waits; with `now` a finger waits for the first of them, and they come before everybody. */
export type Asked = { files: Record<FileName, string>; curves?: Record<CurveFile, string>; follows?: boolean; helper?: MessagePort } | { helps: MessagePort } | { alone: true } | { make: Person; id: number; painted?: boolean } | { forget: number } | { hold: Wearing } | { fit: Person; id: number; now?: boolean } | { fitted: Fitted[] } | { near: Person; id: number }
/** `loaded` is the share of the files that has come, 0 to 1. `untaught` is said in place of `moves` when the movement could not be had. */
export type Answer = { fixed: Fixed } | { atlas: Mips } | { levels: Onto[] } | { loaded: number } | { holds: true } | { id: number; near: Near } | { id: number; made: Made } | { id: number; hung: Hung } | { id: number; lids: Lids } | { id: number; moves: Moves } | { id: number; untaught: true } | { id: number; lap: Lap } | { id: number; fitted: Fitted } | { id?: number; error: string }

/** `gives` is what of the message goes over without a copy: only what was made for it alone, and nothing here reads again. */
const answer = (message: Answer, ...gives: unknown[]) => postMessage(message, { transfer: memoryOf(...gives) })

const paint = () => {
  const atlas = lockAtlas()
  answer({ atlas }, atlas)
}
/** how long the helper waits for the body before it paints the hair first, milliseconds: a first visit takes seconds to get it */
const SOON = 150

/** The body comes through the port, so that it is fetched once, and the cut clothes go back through it. */
async function help(port: MessagePort) {
  const bytes = new Promise<Uint8Array>((got) => (port.onmessage = ({ data }) => got(data))), cut = async () => port.postMessage(middleCut(await readSkin(await bytes)))
  if (await Promise.race([bytes, new Promise((next) => setTimeout(next, SOON))])) {
    await cut()
    paint()
  } else {
    paint()
    await cut()
  }
  self.close()
}

/** ends once it is known that nobody helps */
let leave!: () => void
const alone = new Promise<void>((yes) => (leave = yes))

/** Tells how far all the files are, as soon as each has said how long it is. */
function counter(files: number) {
  let total = 0, known = 0, got = 0, told = 0
  return {
    expect: (bytes: number) => void ((total += bytes || NaN), known++),
    add(bytes: number) {
      got += bytes
      const share = known === files && total ? Math.min(1, got / total) : 0
      if (share >= told + 0.01 || (share === 1 && told < 1)) answer({ loaded: (told = share) })
    },
  }
}

async function open(files: Record<FileName, string>, follows = false, helper?: MessagePort) {
  // a page from before the lighter versions knows nothing of their file, and draws everybody near
  const thins = !follows && !!files['levels-1.bin']
  const count = follows ? undefined : counter(FILES.filter((name) => files[name]).length)
  const read = async (name: FileName): Promise<Uint8Array> => {
    const reply = await fetch(files[name]).catch((why) => { throw new Error(`${name} could not be fetched from ${files[name]} (${why instanceof Error ? why.message : why}).`) })
    if (!reply.ok) throw new Error(`${name} was not found at ${files[name]} (${reply.status}).`)
    const parts: Uint8Array<ArrayBuffer>[] = []
    count?.expect(Number(reply.headers.get('content-length')))
    for (const reader = reply.body!.getReader(); ;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      count?.add(value.length)
    }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
    // a server that answers every address with its page would otherwise fail much later
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new Error(`${files[name]} answered with something that is not ${name}.`)
    return bytes
  }
  const cutThere = helper && new Promise<Cut>((got) => (helper.onmessage = ({ data }) => got(data)))
  const [body, base, neck, folds, thinner] = await Promise.all([read('person-2.bin').then((bytes) => (helper?.postMessage(bytes), readSkin(bytes))), read('head-1.bin').then(unpack).then(prepareBase), read('neck-1.bin').then(unpack), read('folds-2.bin').then(readFolds), thins ? read('levels-1.bin').then(readLevels) : undefined])
  const plan = refineNeck(planNeck(neck, base.surfaces.skin, body), body)
  if (!follows) answer({ fixed: { plan, mark: body.worn.mark, folds } })
  let known: Promise<Cut> | undefined
  const cut = () => (known ??= Promise.race([cutThere ?? middleCut(body), alone.then(() => middleCut(body))]))
  // the first person is asked for and built meanwhile, and waits for the same cut; the page takes a worker that shows somebody before it has said this for an old one
  const told = thinner && cut().then((cut) => {
    const { levels, signs } = thinner, wrong = misfits(signs, signed(body, base, plan, cut))
    // torn clothes would be worse than slow ones: everybody is drawn whole at every distance
    if (wrong.length) console.error(`levels-1.bin was made for another net (${wrong.join(', ')}) and is left out: run tools/levels/bake.ts again.`)
    answer({ levels: wrong.length ? [] : levels })
  }).catch((error) => answer({ error: String(error) }))
  return { body, base, plan, folds, cut, told }
}

let shop: ReturnType<typeof open> | undefined
const people: { id: number; person: Person; painted?: boolean }[] = [], later: { id: number; made: Pick<Made, 'person' | 'whole' | 'outfit'>; step: 'hung' | 'lids' | 'moves' | 'lap'; lay?: ReturnType<typeof lying> }[] = [], fits: { id: number; people: Person[]; pose?: Pose; now?: boolean }[] = [], gone = new Set<number>()
const breathe = () => new Promise((next) => setTimeout(next))
let busy = false
let given: Shared | undefined
const movement = () => given ?? shared()

/** Whose clothes for other weights a finger waits for: until there are enough of them it gets no answer but the exact person. */
const pressing = () => fits.find(({ now, people }) => now && people.length > WEIGHTS.length - ENOUGH)

/** Somebody new always comes first, but for the clothes of the one before, who cannot be shown until they hang, and for those that a finger waits for; how lids and clothes move is learnt when nobody waits. */
async function work(): Promise<void> {
  if (busy || !shop) return
  busy = true
  try {
    const { body, base, plan, folds, cut, told } = await shop
    for (;;) {
      const hangs = later[0]?.step === 'hung', urgent = hangs ? undefined : pressing(), next = hangs || urgent ? undefined : people.shift()
      if (next) {
        const { id, person, painted } = next
        try {
          const start = performance.now(), whole = buildWhole(body, base, plan, person), air = breaths(whole.body, restJoints(whole.measures), person), built = performance.now()
          const worn = painted ? undefined : outfit(await cut(), whole.body, whole.measures), dressed = performance.now(), { strands: _, ...hair } = buildHair(person, whole.head, underHair(plan, whole, worn))
          const roots: Made['roots'] = { beard: rootOn({ ...plan, positions: whole.worn.positions }, hair.parts.beard) }
          if (worn) roots.head = rootOn({ ...worn.shirt, positions: worn.shirt.positions.subarray(0, worn.shirt.outer * 3) }, hair.parts.head, LAID)
          const made: Made = { id, person, whole, breaths: air, hair, roots, outfit: worn, buildMs: built - start, hairMs: performance.now() - dressed, clothesMs: dressed - built }
          await told
          // the steps to come read the body and the clothes, and parts of these belong to everybody
          answer({ id, made }, hair.parts, roots)
          // the last one asked for is the one who is waited for
          later.unshift({ id, made, step: worn ? 'hung' : 'lids' })
        } catch (error) {
          answer({ id, error: String(error) })
        }
      } else {
        const task = urgent ? undefined : later.shift()
        if (!task) {
          const wish = urgent ?? fits[0], person = wish?.people.shift()
          if (!person) break
          const { body: joined, measures, scale } = shapeWhole(body, base, plan, person), worn = outfit(await cut(), joined, measures), clothes = new Float32Array(worn.shirt.positions.length + worn.trousers.positions.length)
          clothes.set(worn.shirt.positions)
          clothes.set(worn.trousers.positions, worn.shirt.positions.length)
          // all of them in one pose, or the arms would tell them apart
          const pose = (wish.pose ??= move(createRig(measures), person, movement()).current.pose)
          const hanging = lying(worn, joined, measures, folds, scale)(pose)
          answer({ id: wish.id, fitted: { person, skin: joined.positions, clothes, pose, hanging } }, joined.positions, clothes, hanging)
          if (!wish.people.length) fits.splice(fits.indexOf(wish), 1)
          await breathe()
          continue
        }
        const { id, step, lay, made: { person, whole, outfit: worn } } = task
        if (gone.delete(id)) continue
        if (step === 'hung') {
          // the page is getting the rest of them ready meanwhile, and shows them once this is there
          const lay = lying(worn!, whole.body, whole.measures, folds, whole.scale), from = movement()
          await from.bring('walk').catch(() => {})
          const { pose } = move(createRig(whole.measures), person, from).current
          const clothes = lay(pose)
          answer({ id, hung: { pose, clothes } }, clothes)
          later.unshift({ ...task, step: 'lids', lay })
          await breathe()
          continue
        }
        if (step === 'lids') {
          const lids = lidMoves(base, plan, person, whole)
          answer({ id, lids }, lids)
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
          const steps = learning(worn, whole.body, whole.measures, folds, whole.scale, usual(whole.measures, person, from), lay)
          for (let i = 1; ; i++) {
            const { done, value } = steps.next()
            if (done) {
              answer({ id, moves: value }, value)
              // only hands on a bent thigh ask for it, and somebody else may still be waited for
              later.push({ ...task, step: 'lap' })
              break
            }
            if (i % 4 === 0) await breathe()
            if (people.length || pressing()) { later.unshift(task); break }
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
    // the clothes for other weights stay until there are better ones: the page says which, and asks nothing before there are any
    held = hold(data.hold.whole, data.hold.hair.parts, data.hold.outfit)
    return answer({ holds: true })
  }
  if ('fitted' in data) return void (fitted = data.fitted.sort((a, b) => buildOf(a.person) - buildOf(b.person)))
  const near = nearby(body, base, plan, held!, data.near, fitted), { shape, hair, clothes, hangs } = near
  answer({ id: data.id, near }, shape.body.positions, shape.body.normals, shape.worn, hair, clothes, hangs?.clothes)
}

self.onmessage = ({ data }: MessageEvent<Asked>) => {
  if ('hold' in data || 'near' in data || 'fitted' in data) return void follow(data).catch((error) => answer({ id: 'near' in data ? data.id : undefined, error: String(error) }))
  if ('files' in data) {
    given = data.curves && curves(data.curves)
    shop = open(data.files, data.follows, data.helper)
    // the first person stands as these curves say
    if (!data.follows) movement().bring('walk').catch(() => {})
    shop.catch((error) => answer({ error: error instanceof Error ? error.message : String(error) }))
  } else if ('helps' in data) {
    void help(data.helps).catch((error) => answer({ error: String(error) }))
    return
  } else if ('alone' in data) {
    leave()
    paint()
    return
  } else if ('forget' in data) {
    if (people.some((p) => p.id === data.forget)) people.splice(people.findIndex((p) => p.id === data.forget), 1)
    else if (later.some((l) => l.id === data.forget)) gone.add(data.forget)
    return
  } else if ('fit' in data) {
    // a finger waits for one person at a time
    if (data.now) for (const one of fits) one.now = false
    const asked = fits.find(({ id }) => id === data.id)
    if (asked) asked.now ||= data.now
    else fits.push({ id: data.id, people: fittings(data.fit), now: data.now })
  } else people.push({ id: data.id, person: data.make, painted: data.painted })
  work().catch(() => {})
}
