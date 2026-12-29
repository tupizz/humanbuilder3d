/** The worker that makes people, and where the data files are. */
import type { Person } from '../person/person.ts'
import type { Fitted, Near } from '../worker/near.ts'
import type { Answer, Asked, FileName, Fixed, Lap, Lids, Made } from '../worker/people.ts'
import type { Moves } from '../clothes/moves.ts'
import { beside as movementBeside, shared } from '../motion/files.ts'
import { CURVE_FILES, curves, type CurveFile } from '../motion/moves.ts'
import type { WorkshopOptions } from './options.ts'

export type Built = Made & Fixed
interface Wait { made(built: Made): void; failed(why: Error): void; lids(lids: Lids): void; moves(moves: Moves): void; untaught?(): void; lap(lap: Lap): void }

// Each address stands here whole, because that is what bundlers look for.
const beside = (): Record<FileName, URL> => ({
  'person-2.bin': new URL('../body/data/person-2.bin', import.meta.url),
  'folds-2.bin': new URL('../body/data/folds-2.bin', import.meta.url),
  'head-1.bin': new URL('../head/data/head-1.bin', import.meta.url),
  'neck-1.bin': new URL('../person/data/neck-1.bin', import.meta.url),
  'levels-1.bin': new URL('../levels/data/levels-1.bin', import.meta.url),
})
function own(): Worker {
  try {
    return new Worker(new URL('../worker/people.ts', import.meta.url), { type: 'module' })
  } catch {
    // a browser refuses a worker from another address, such as a CDN, unless a page of its own fetches it
    const from = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('../worker/people.ts', import.meta.url).href)}`], { type: 'text/javascript' }))
    return new Worker(from, { type: 'module' })
  }
}
/** of how many people the clothes for other weights are kept */
const FAMILIES = 8
export const HELP = ' If your bundler or server moves files, copy the folder humanbuilder3d/dist/data to your public folder and say People.create({ base: \'/data/\' }).'

export function workshop({ base, worker: make = own }: WorkshopOptions, loading?: (share: number) => void) {
  const folder = base === undefined ? undefined : new URL(String(base).replace(/\/?$/, '/'), document.baseURI)
  const files = Object.fromEntries(Object.entries(beside()).map(([name, url]) => [name, (folder ? new URL(name, folder) : url).href])) as Record<FileName, string>
  const placed = folder && (Object.fromEntries(CURVE_FILES.map((name) => [name, new URL(name, folder).href])) as Record<CurveFile, string>)
  const worker = make(), waiting = new Map<number, Wait>(), send = (message: Asked) => worker.postMessage(message)
  /** Clothes made for other weights, by who wears them; somebody who only got thinner has the same. */
  const fittings = new Map<string, { id: number; done: Fitted[] }>()
  const familyOf = (person: Person) => JSON.stringify({ ...person, fat: 0, muscle: 0, hair: 0 })
  const fit = (person: Person) => {
    const of = familyOf(person), had = fittings.get(of) ?? { id: ++last, done: [] }
    if (!fittings.has(of)) send({ fit: person, id: had.id })
    fittings.delete(of)
    fittings.set(of, had)
    if (fittings.size > FAMILIES) fittings.delete(fittings.keys().next().value!)
    return had
  }
  let held: ReturnType<typeof fit> | undefined
  let last = 0, broken: Error | undefined, know!: (fixed: Fixed) => void, refuse!: (why: Error) => void
  const fixed = new Promise<Fixed>((yes, no) => ((know = yes), (refuse = no)))
  fixed.catch(() => {})
  const fail = (why: string) => {
    broken ??= new Error(why)
    refuse(broken)
    for (const one of waiting.values()) one.failed(broken)
    waiting.clear()
    worker.terminate()
  }
  worker.onerror = (e) => fail(`The worker of humanbuilder3d did not start${e.message ? `: ${e.message}` : ''}.${HELP}`)
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('fixed' in data) return know(data.fixed)
    if ('loaded' in data) return loading?.(data.loaded)
    if ('holds' in data) return
    if (data.id === undefined) return fail(('error' in data ? data.error : '') + HELP)
    if ('fitted' in data) {
      const mine = [...fittings.values()].find(({ id }) => id === data.id)
      mine?.done.push(data.fitted)
      if (mine && mine === held) second?.send({ fitted: mine.done })
      return
    }
    const one = waiting.get(data.id)
    if (!one) return
    if ('made' in data) one.made(data.made)
    else if ('lids' in data) one.lids(data.lids)
    else if ('moves' in data) one.moves(data.moves)
    else if ('lap' in data) { one.lap(data.lap); waiting.delete(data.id) }
    else if ('untaught' in data) { one.untaught?.(); waiting.delete(data.id) }
    else if ('error' in data) { one.failed(new Error(data.error)); waiting.delete(data.id) }
  }
  send({ files, curves: placed ?? movementBeside() })

  /** The worker that follows a finger: made for the first one who may be changed, beside the one that is busy with exact people. */
  let second: { send(message: Asked): void; ready: boolean; answer?(near?: Near): void; end(): void } | undefined
  const follower = () => {
    const helper = make(), own: NonNullable<typeof second> = { send: (message) => helper.postMessage(message), ready: false, end: () => helper.terminate() }
    const lost = () => {
      own.ready = false
      own.answer?.()
    }
    helper.onerror = lost
    helper.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('holds' in data) own.ready = true
      else if ('near' in data) own.answer?.(data.near)
      else if ('loaded' in data) return
      else lost()
    }
    own.send({ files, follows: true })
    return own
  }
  return {
    ready: fixed.then(() => {}),
    /** The curves everybody of this workshop moves by. Without a `base` the whole page has one copy. */
    movement: placed ? curves(placed) : shared(),
    /** `lids` and `moves` come later, one after the other, and at last `built.lap`. Forgetting stops them. */
    make(person: Person, later: Pick<Wait, 'lids' | 'moves' | 'untaught'>, painted = false): { built: Promise<Built>; forget(): void } {
      const id = ++last
      const made = new Promise<Made>((yes, no) => {
        if (broken) return no(broken)
        waiting.set(id, { made: yes, failed: no, lap: (lap) => void built.then((one) => (one.lap = lap)), ...later })
        send({ make: person, id, painted })
      })
      const built: Promise<Built> = Promise.all([made, fixed]).then(([one, all]) => ({ ...one, ...all }))
      return { built, forget: () => void (waiting.delete(id) && send({ forget: id })) }
    },
    /** From now on `near` can tell how this person would look a little different. */
    hold({ person, whole, hair, outfit }: Built): void {
      second ??= follower()
      second.send({ hold: { whole, hair, outfit } })
      held = outfit && fit(person)
      if (held?.done.length) second.send({ fitted: held.done })
    },
    /** Makes clothes for the other weights of somebody who may be changed soon, once nobody waits. */
    fit: (person: Person): void => void fit(person),
    /** Whether `near` answers at once. */
    get follows(): boolean { return !!second?.ready },
    /** The body and face of `person` in the hair and clothes of the one that is held, a few hundredths of a second from now; ask for the next when this one is there. */
    near(person: Person): Promise<Near | undefined> {
      return new Promise((yes) => {
        if (!second?.ready) return yes(undefined)
        second.answer = yes
        second.send({ near: person, id: 0 })
      })
    },
    dispose(): void {
      second?.end()
      fail('These people were disposed. Call People.create again.')
    },
  }
}
export type Workshop = ReturnType<typeof workshop>
