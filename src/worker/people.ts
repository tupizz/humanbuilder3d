/** Makes whole people off the main thread, so what is on screen keeps moving. It is told where the files are and never looks for them. */
import { breaths, type Breaths } from '../body/breath.ts'
import type { Pose } from '../body/pose.ts'
import { readFolds, type FoldData } from '../body/folds.ts'
import { restJoints } from '../body/rig.ts'
import { readSkin } from '../body/skin.ts'
import { learning, lying, type Moves } from '../clothes/moves.ts'
import type { Order } from '../clothes/style.ts'
import { middleCut, patterns } from '../clothes/middle.ts'
import { outfit, type Cut, type Outfit } from '../clothes/outfit.ts'
import { usual } from '../clothes/usual.ts'
import { lockAtlas, type Mips } from '../hair/atlas.ts'
import { buildHair, type HairData } from '../hair/build.ts'
import { prepareBase } from '../head/base/face.ts'
import { muscles, type Muscles } from '../head/base/muscles.ts'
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
import { LAID, lidMoves, mouthOf, painted as paintedWhole, rootOn, shapeWhole, underHair, type Placed, type Roots, type Whole, type WornMouth } from '../person/whole.ts'
import { memoryOf } from './give.ts'
import { endsOf, fitted, hold, nearby, type Ends, type Fitted, type Held, type Near } from './near.ts'

export const FILES = ['person-2.bin', 'folds-2.bin', 'head-2.bin', 'neck-1.bin', 'levels-1.bin'] as const
export type FileName = (typeof FILES)[number]
export type Lids = ReturnType<typeof lidMoves>
export interface Fixed { plan: NeckPlan; mark: Uint8Array; folds: FoldData }
export interface Made { id: number; person: Order; whole: Whole; breaths: Breaths; hair: Omit<HairData, 'strands'>; roots: { beard: Roots; head?: Roots }; outfit?: Outfit; lap?: Lap; buildMs: number; hairMs: number; clothesMs: number }
/** `lap` is how high the clothes lie over a bent thigh, for the hands of `src/motion`; it comes last. */
export type Lap = ReturnType<typeof lap>
/** The clothes as they lie on somebody who stands and has done nothing yet, shirt first, before the bones move them. */
export interface Hung { pose: Pose; clothes: Float32Array }
/** What a second worker needs of somebody to answer at once how they would look a little different. */
export type Wearing = Pick<Made, 'person' | 'whole' | 'hair' | 'outfit'>
/** `curves` are the addresses of the movement, when they are not beside this file. `painted` clothes cost nothing: they are a colour on the skin. `follows` opens the files of a worker that only answers `near`. `helper` leads to a worker that was told `helps`: it paints the hair and cuts the clothes, which are the same for everybody, while this one opens its files. `alone` says that there is no such worker after all. `fit` asks for the clothes of somebody almost as light and almost as heavy as they can be, once nobody waits for a person, and after all the others for somebody who is only `expected`; with `now` a finger is waiting for them, and they come first. `sure` is how much of the ends counts, 0 to 1: they come in while somebody is looking. `feels` asks for the inside of the mouth of somebody who moves their face. Nobody waits yet for a person who is only `expected`, until they are `wanted`, and `no` says that nobody does any more; `sooner` says that then they need not have learnt how they move. */
export type Asked = { files: Record<FileName, string>; curves?: Record<CurveFile, string>; follows?: boolean; helper?: MessagePort } | { helps: MessagePort } | { alone: true } | { make: Order; id: number; painted?: boolean; expected?: boolean; sooner?: boolean } | { wanted: number; no?: boolean } | { forget: number } | { hold: Wearing } | { fit: Order; id: number; now?: boolean; expected?: boolean } | { ends: Ends } | { near: Person; id: number; sure: number } | { feels: Person; at: Placed; id: number }
/** `loaded` is the share of the files that has come, 0 to 1. `untaught` is said in place of `moves` when the movement could not be had. */
export type Answer = { fixed: Fixed } | { atlas: Mips } | { levels: Onto[] } | { loaded: number } | { holds: true } | { id: number; near: Near } | { id: number; made: Made } | { id: number; hung: Hung } | { id: number; lids: Lids } | { muscles: Muscles } | { id: number; mouth: WornMouth } | { id: number; moves: Moves } | { id: number; untaught: true } | { id: number; lap: Lap } | { id: number; ends: Ends } | { id?: number; error: string }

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
    // the page names the files, and one of another version names others
    if (!files[name]) throw new Error(`${name} is not among the files that this page knows: it comes from another version of humanbuilder3d than worker.js.`)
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
  const [body, base, neck, folds, thinner] = await Promise.all([read('person-2.bin').then((bytes) => (helper?.postMessage(bytes), readSkin(bytes))), read('head-2.bin').then(unpack).then(prepareBase), read('neck-1.bin').then(unpack), read('folds-2.bin').then(readFolds), thins ? read('levels-1.bin').then(readLevels) : undefined])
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
  let choose: ReturnType<typeof patterns> | undefined
  const cutFor = async ({ cut: style }: Order) => {
    const plain = await cut()
    return style ? (choose ??= patterns(body, plain))(style) : plain
  }
  return { body, base, plan, folds, cutFor, told }
}

let shop: ReturnType<typeof open> | undefined
let toldMuscles = false
let given: Shared | undefined
const movement = () => given ?? shared()

/** What is done first: the least of these, and among equals whoever was asked for first. */
const FIRST = {
  /** the clothes of somebody who is made already, and cannot be shown until they hang */
  hangs: 0,
  /** what a finger waits for */
  finger: 1,
  /** a person somebody waits for */
  person: 2,
  /** the mouth of somebody who stands there */
  mouth: 3,
  /** how lids and clothes of somebody who stands there move */
  learns: 4,
  /** the light and the heavy clothes of whoever a finger may change */
  held: 5,
  /** people whom nobody asked for yet, one after the other with all they learn, so that the first of them is ready soonest */
  expected: 6,
  /** what they learn when they are wanted before that: all of them are made first */
  sooner: 7,
  /** what only hands on a bent thigh ask for */
  lap: 8,
}
/** Something else may go first after every step, and before one that gives what it needs, until that is there. */
type Steps = AsyncGenerator<(() => Promise<unknown>) | void, void>
interface Job { id: number; part: keyof typeof FIRST; /** nobody waits for them yet */ expected?: boolean; sooner?: boolean; /** whose light and heavy clothes these are */ seed?: number; steps: Steps; waits?: boolean }
const jobs: Job[] = []
const rankOf = ({ part, expected, sooner }: Job): number => FIRST[!expected || part === 'lap' ? part : part === 'learns' && sooner ? 'sooner' : 'expected']
const drop = (id: number) => { const at = jobs.findIndex((job) => job.id === id); if (at >= 0) jobs.splice(at, 1) }
/** what comes next, unless it still needs something */
const first = () => jobs.reduce<Job | undefined>((best, one) => (one.waits || (best && rankOf(best) <= rankOf(one)) ? best : one), undefined)
const breathe = () => new Promise((next) => setTimeout(next))
/** Milliseconds of work after which the worker hears whether something else goes first. */
const SLICE = 30

let busy = false
async function work(): Promise<void> {
  if (busy || !shop) return
  busy = true
  try {
    await shop
    for (let since = performance.now(); ;) {
      const job = first()
      if (!job) break
      try {
        const { done, value: needs } = await job.steps.next()
        if (done) drop(job.id)
        else if (needs) {
          const goOn = () => { job.waits = false; void work() }
          job.waits = true
          needs().then(goOn, goOn)
        }
      } catch (error) {
        drop(job.id)
        answer({ id: job.id, error: String(error) })
      }
      if (performance.now() - since < SLICE) continue
      await breathe()
      since = performance.now()
    }
  } finally {
    busy = false
  }
}
function start(what: Omit<Job, 'steps'>, steps: (job: Job) => Steps): Job {
  const job = what as Job
  job.steps = steps(job)
  jobs.push(job)
  void work().catch(() => {})
  return job
}

/** Somebody, then how their clothes hang, how lids and clothes move, and how high the clothes lie. */
async function* making(job: Job, person: Order, painted?: boolean): Steps {
  const { id } = job
  let there = false
  try {
    const { body, base, plan, folds, cutFor, told } = await shop!
    let buildMs = 0, clothesMs = 0, hairMs = 0, from = performance.now()
    const passed = () => { const now = performance.now(), ms = now - from; from = now; return ms }
    const shape = shapeWhole(body, base, plan, person), air = breaths(shape.body, restJoints(shape.measures), person)
    buildMs = passed()
    yield
    const cloth = painted ? undefined : await cutFor(person)
    passed()
    const worn = cloth && outfit(cloth, shape.body, shape.measures)
    clothesMs = passed()
    yield
    passed()
    const { strands, ...hair } = buildHair(person, shape.head, underHair(plan, shape, worn))
    hairMs = passed()
    yield
    passed()
    const whole = paintedWhole(body, plan, person, shape, strands.head)
    const roots: Made['roots'] = { beard: rootOn({ ...plan, positions: whole.worn.positions }, hair.parts.beard) }
    if (worn) roots.head = rootOn({ ...worn.shirt, positions: worn.shirt.positions.subarray(0, worn.shirt.outer * 3) }, hair.parts.head, LAID)
    hairMs += passed()
    await told
    // the steps to come read the body and the clothes, and parts of these belong to everybody
    answer({ id, made: { id, person, whole, breaths: air, hair, roots, outfit: worn, buildMs, hairMs, clothesMs } }, hair.parts, roots)
    there = true
    let lay: ReturnType<typeof lying> | undefined
    const moves = movement()
    if (worn) {
      job.part = 'hangs'
      yield
      // the page is getting the rest of them ready meanwhile, and shows them once this is there
      lay = lying(worn, whole.body, whole.measures, folds, whole.scale)
      await moves.bring('walk').catch(() => {})
      const { pose } = move(createRig(whole.measures), person, moves).current, clothes = lay(pose)
      answer({ id, hung: { pose, clothes } }, clothes)
    }
    job.part = 'learns'
    yield
    const lids = lidMoves(base, plan, person, whole)
    answer({ id, lids }, lids)
    if (!worn) return
    yield
    if (!moves.known) {
      // nobody waits for the curves; clothes that have learnt nothing are fitted in every picture: they look the same and cost more
      let why: unknown
      yield () => moves.bring('walk').catch((lost) => (why = lost))
      if (!moves.known) throw why
    }
    const learnt = yield* learning(worn, whole.body, whole.measures, folds, whole.scale, usual(whole.measures, person, moves), lay)
    answer({ id, moves: learnt }, learnt)
    job.part = 'lap'
    yield
    answer({ id, lap: lap(worn, whole.body, whole.measures, folds, whole.scale) })
  } catch (error) {
    if (!there) return answer({ id, error: String(error) })
    // they stand there, and nobody shall wait for what they do not learn
    console.error(error)
    answer({ id, untaught: true })
  }
}

/** The clothes of somebody almost as light and almost as heavy as they can be. */
async function* fitting(id: number, person: Order): Steps {
  const { body, base, plan, cutFor } = await shop!, done: Fitted[] = []
  for (const one of endsOf(person)) {
    const shape = shapeWhole(body, base, plan, one)
    yield
    done.push(fitted(one, shape, outfit(await cutFor(person), shape.body, shape.measures)))
    yield
  }
  answer({ id, ends: done as Ends }, done)
}

/** They are on the stage and were asked to smile, or it would have been forgotten. */
async function* feeling(id: number, person: Person, at: Placed): Steps {
  const { base, plan } = await shop!
  // the moves are the same for everybody, and are told before the first who needs them
  if (!toldMuscles) { const all = muscles(base, plan); toldMuscles = true; answer({ muscles: all }, all) }
  try {
    const mouth = mouthOf(base, plan, person, at)
    answer({ id, mouth }, Object.values(mouth.parts).map(({ positions }) => positions), mouth.lining)
  } catch (error) {
    answer({ id, error: String(error) })
  }
}

let held: Held | undefined, ends: Ends | undefined
/** The first answers of a worker take up to three times as long as the later ones, while the browser still translates what they do. */
const REHEARSALS = 3
let rehearsed = 0
async function follow(data: Extract<Asked, { hold: unknown } | { near: unknown } | { ends: unknown }>) {
  const { body, base, plan } = await shop!
  if ('hold' in data) {
    // the ends stay until there are better ones: the page says which, and how much they count
    held = hold(data.hold.person, data.hold.whole, data.hold.hair.parts, data.hold.outfit)
    answer({ holds: true })
    // nobody hears these; a finger that comes meanwhile waits for one of them at most
    for (const { person } = data.hold; rehearsed < REHEARSALS; await breathe()) rehearsed++, nearby(body, base, plan, held, endsOf(person)[rehearsed % 2])
    return
  }
  if ('ends' in data) return void (ends = data.ends)
  // A finger may still have the end fits of a different cut. Wait for matching nets before blending.
  const sure = ends?.[0].clothes.length === held?.clothes?.from.clothes.length ? data.sure : 0
  const near = nearby(body, base, plan, held!, data.near, sure ? ends : undefined, sure), { shape, hair, clothes } = near
  answer({ id: data.id, near }, shape.body.positions, shape.body.normals, shape.worn, hair, clothes)
}

self.onmessage = ({ data }: MessageEvent<Asked>) => {
  if ('hold' in data || 'near' in data || 'ends' in data) return void follow(data).catch((error) => answer({ id: 'near' in data ? data.id : undefined, error: String(error) }))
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
  } else if ('forget' in data) drop(data.forget)
  else if ('wanted' in data) {
    const one = jobs.find(({ id }) => id === data.wanted)
    if (one) one.expected = !!data.no
  } else if ('fit' in data) {
    const { id, fit: person, now, expected } = data, { seed } = person
    // a finger follows one person at a time, and nobody asks for them at an older height any more
    for (const old of jobs.filter((job) => job.seed === seed && job.id !== id)) drop(old.id)
    if (now) for (const job of jobs) if (job.part === 'finger') job.part = 'held'
    const one = jobs.find((job) => job.id === id) ?? start({ id, seed, part: 'held', expected }, () => fitting(id, person))
    one.expected &&= expected
    if (now) (one.part = 'finger'), (one.expected = false)
  } else if ('feels' in data) start({ id: data.id, part: 'mouth' }, () => feeling(data.id, data.feels, data.at))
  else start({ id: data.id, part: 'person', expected: data.expected, sooner: data.sooner }, (job) => making(job, data.make, data.painted))
}
