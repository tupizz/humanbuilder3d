/** The workers that make people, and what is asked of them. */
import type { Person } from '../person/person.ts'
import type { Muscles } from '../head/base/muscles.ts'
import type { Placed, WornMouth } from '../person/whole.ts'
import type { Ends, Near } from '../worker/near.ts'
import type { Mips } from '../hair/atlas.ts'
import type { Answer, Asked, Fixed, Hung, Lap, Lids, Made } from '../worker/people.ts'
import { loadClothLevels } from '../clothes/levels.ts'
import type { Order as Dressed } from '../clothes/style.ts'
import type { Moves } from '../clothes/moves.ts'
import type { Onto } from '../levels/thin.ts'
import { shared } from '../motion/files.ts'
import { curves } from '../motion/moves.ts'
import type { WorkshopOptions } from './options.ts'
import { started } from './start.ts'

export type Built = Made & Fixed & { atlas: Mips; levels: Onto[] }
/** All the page needs to move the face of one person. */
export interface Feeling { muscles: Muscles; mouth: WornMouth }
interface Wait { made(built: Made): void; failed(why: Error): void; hung?(hung: Hung): void; lids(lids: Lids): void; moves(moves: Moves): void; untaught?(): void; lap(lap: Lap): void }

/** `painted` clothes are a colour on the skin and cost nothing. Whoever is `expected` may come `sooner`, before they have learnt how they move. */
export interface Making { painted?: boolean; expected?: boolean; sooner?: boolean }
export interface Order { built: Promise<Built>; forget(): void; /** whether somebody waits for them */ wanted(yes: boolean): void }

/** answers in which the clothes of whoever follows a finger go over to a better guess */
const OVER = 8
/** of how many people the light and the heavy clothes are kept */
const FAMILIES = 8
export const HELP = ' If your bundler or server moves files, copy the folder humanbuilder3d/dist/data to your public folder and say People.create({ base: \'/data/\' }). If you copied that folder before and have updated the library since, copy dist/data again, and dist/worker.js too if your site serves it.'

/** `better` is told when `near` starts to know more about whoever is held: it is worth asking about the same person again. With `holds` the worker that follows a finger opens its files while the first person is made, and is ready when they are there. */
export function workshop(options: WorkshopOptions, loading?: (share: number) => void, better?: () => void, holds = false) {
  const { make, files, placed, worker, helper, replay } = started(options)
  const waiting = new Map<number, Wait>(), send = (message: Asked) => worker.postMessage(message)
  /** The light and the heavy clothes, by who wears them; somebody who only got thinner, or has another face or other hair, has the same. */
  const fittings = new Map<string, { id: number; ends?: Ends }>()
  const familyOf = ({ traits: _, ...person }: Person) => JSON.stringify({ ...person, fat: 0, muscle: 0, hair: 0 })
  /** `now`: a finger is waiting for them. `expected`: they are for somebody who may come */
  const fit = (person: Dressed, { now, expected }: { now?: boolean; expected?: boolean } = {}) => {
    const of = familyOf(person), had = fittings.get(of) ?? { id: ++last }
    if (!had.ends) send({ fit: person, id: had.id, now, expected })
    fittings.delete(of)
    fittings.set(of, had)
    if (fittings.size > FAMILIES) fittings.delete(fittings.keys().next().value!)
    return had
  }
  /** Who follows the finger, and whose ends the second worker has: those of one person serve at every height and age until their own ends are made, so that no change leaves them without. `sure` is how much of them the last answer counted, 0 to 1. */
  let held: { person: Person; clothes?: ReturnType<typeof fit>; asked?: boolean } | undefined, dressed: number | undefined, given: Ends | undefined, sure = 1
  const dress = () => {
    if (!held?.clothes?.ends) return
    const { seed } = held.person, first = dressed !== seed
    dressed = seed
    given = held.clothes.ends
    second!.send({ ends: given })
    if (first) better?.()
  }
  let last = 0, broken: Error | undefined, know!: (fixed: Fixed) => void, refuse!: (why: Error) => void
  const fixed = new Promise<Fixed>((yes, no) => ((know = yes), (refuse = no)))
  fixed.catch(() => {})
  /** how everybody is drawn in fewer triangles, which is known once the clothes are cut */
  let thin!: (levels: Onto[]) => void, thick!: (why: Error) => void, thinned = false
  const levels = new Promise<Onto[]>((yes, no) => ((thin = yes), (thick = no)))
  levels.catch(() => {})
  /** how faces move, which is told with the first mouth that somebody asks for */
  let muscles: Muscles | undefined
  const mouths = new Map<number, { yes(feeling: Feeling): void; no(why: Error): void }>()
  /** What is said of people before the hair is painted: they cannot be put together yet, and what they learn has to come after that. */
  let unheard: Answer[] | undefined = []
  let paint!: (atlas: Mips) => void
  const atlas = new Promise<Mips>((yes) => (paint = yes))
  const painted = async (mips: Mips) => {
    paint(mips)
    for (let next; (next = unheard?.shift());) {
      hear(next)
      await new Promise((turn) => setTimeout(turn))
    }
    unheard = undefined
  }
  const fail = (why: string) => {
    broken ??= new Error(why)
    refuse(broken)
    thick(broken)
    for (const one of waiting.values()) {
      one.failed(broken)
      // whoever is made already waits for nothing more
      one.untaught?.()
    }
    waiting.clear()
    for (const one of mouths.values()) one.no(broken)
    mouths.clear()
    worker.terminate()
    helper.terminate()
  }
  worker.onerror = (e) => fail(`The worker of humanbuilder3d did not start${e.message ? `: ${e.message}` : ''}.${HELP}`)
  worker.onmessage = ({ data }: MessageEvent<Answer>) => void (unheard && 'id' in data && data.id !== undefined ? unheard.push(data) : hear(data))
  const hear = (data: Answer): void => {
    if ('fixed' in data) {
      // the files are here by now, and it gets them without another way to the server
      if (holds) second ??= follower()
      return know(data.fixed)
    }
    if ('levels' in data) return void ((thinned = true), thin(data.levels))
    if ('loaded' in data) return loading?.(data.loaded)
    if ('atlas' in data) return void painted(data.atlas)
    if ('holds' in data) return
    if ('muscles' in data) return void (muscles = data.muscles)
    if ('mouth' in data) { mouths.get(data.id)?.yes({ muscles: muscles!, mouth: data.mouth }); return void mouths.delete(data.id) }
    if (data.id === undefined) return fail(('error' in data ? data.error : '') + HELP)
    if ('ends' in data) {
      const mine = [...fittings.values()].find(({ id }) => id === data.id)
      if (mine) mine.ends = data.ends
      if (mine && mine === held?.clothes) dress()
      return
    }
    if ('error' in data && mouths.has(data.id)) { mouths.get(data.id)!.no(new Error(data.error)); return void mouths.delete(data.id) }
    const one = waiting.get(data.id)
    if (!one) return
    if ('made' in data) {
      const { outfit, whole: { paint } } = data.made
      // said now: such clothes would stop the picture as soon as somebody crouches, and skin without its bend cannot be drawn
      if ((outfit && (!outfit.shirt.from.start || !outfit.layers)) || !paint.body.bend) return fail('worker.js comes from another version of humanbuilder3d than this page. Copy dist/worker.js and dist/data again, or empty the cache.')
      if (!thinned) {
        thinned = true
        console.warn('humanbuilder3d: worker.js comes from an older version, so people far away are drawn as heavy as those close by. Copy dist/worker.js and dist/data again, or empty the cache.')
        thin([])
      }
      one.made(data.made)
    }
    else if ('hung' in data) one.hung?.(data.hung)
    else if ('lids' in data) one.lids(data.lids)
    else if ('moves' in data) one.moves(data.moves)
    else if ('lap' in data) { one.lap(data.lap); waiting.delete(data.id) }
    else if ('untaught' in data) { one.untaught?.(); waiting.delete(data.id) }
    else if ('error' in data) { one.failed(new Error(data.error)); waiting.delete(data.id) }
  }
  // the first one does the work of both then
  const lone = () => send({ alone: true })
  helper.onerror = lone
  helper.onmessage = ({ data }: MessageEvent<Answer>) => void ('atlas' in data ? painted(data.atlas) : lone())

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
      else if ('atlas' in data) return
      else if ('near' in data) own.answer?.(data.near)
      else if ('loaded' in data) return
      else lost()
    }
    own.send({ files, follows: true })
    return own
  }
  replay()

  return {
    ready: fixed.then(() => {}),
    /** The curves everybody of this workshop moves by. Without a `base` the whole page has one copy. */
    movement: placed ? curves(placed) : shared(),
    /** `hung`, `lids` and `moves` come later, one after the other, and at last `built.lap`. Forgetting stops them. Whoever is only `expected` comes after all that somebody waits for, until they are `wanted`, and again once they are not. */
    make(person: Dressed, later: Pick<Wait, 'hung' | 'lids' | 'moves' | 'untaught'>, { painted, expected, sooner }: Making = {}): Order {
      const id = ++last
      const made = new Promise<Made>((yes, no) => {
        if (broken) return no(broken)
        waiting.set(id, { made: yes, failed: no, lap: (lap) => void built.then((one) => (one.lap = lap)), ...later })
        send({ make: person, id, painted, expected, sooner })
      })
      const { cut } = person
      const extra = !painted && (cut?.long || cut?.short || cut?.sock) ? loadClothLevels() : undefined
      const built: Promise<Built> = Promise.all([made, fixed, atlas, levels, extra]).then(([one, all, atlas, levels]) => ({ ...one, ...all, atlas, levels }))
      return {
        built,
        forget: () => void (waiting.delete(id) && send({ forget: id })),
        wanted(yes) {
          if (!expected !== yes && waiting.has(id)) send({ wanted: id, no: !yes })
          expected = !yes
        },
      }
    },
    /** The inside of the mouth of somebody who begins to move their face, some tenths of a second from now. What is forgotten is not made, and never comes. */
    feel(person: Person, { origin, size }: Placed): { feeling: Promise<Feeling>; forget(): void } {
      const id = ++last, feeling = new Promise<Feeling>((yes, no) => {
        if (broken) return no(broken)
        mouths.set(id, { yes, no })
        send({ feels: person, at: { origin, size }, id })
      })
      return { feeling, forget: () => void (mouths.delete(id) && send({ forget: id })) }
    },
    /** From now on `near` can tell how this person would look a little different. */
    hold({ person, whole, hair, outfit }: Built): void {
      second ??= follower()
      second.send({ hold: { person, whole, hair, outfit } })
      held = { person, clothes: outfit && fit(person) }
      dress()
      sure = 1
    },
    /** Makes the light and the heavy clothes of somebody who may come and be changed, once nobody waits. */
    fit: (person: Dressed): void => void fit(person, { expected: true }),
    /** Whether `near` answers at once. */
    get follows(): boolean { return !!second?.ready && !!held },
    /** The body and face of `person` in the hair and clothes of the one that is held, a few hundredths of a second from now; ask for the next when this one is there. With `more` the next one about the same person is better. */
    near(person: Person): Promise<(Near & { more: boolean }) | undefined> {
      return new Promise((yes) => {
        if (!second || !this.follows) return yes(undefined)
        const { person: { seed }, clothes } = held!, ends = given, mine = !clothes || dressed === seed
        // nobody has any for them yet: until now nobody was waiting for these
        if (!mine && !held!.asked) (held!.asked = true), fit(held!.person, { now: true })
        sure = mine ? Math.min(1, sure + 1 / OVER) : 0
        second.answer = (near) => yes(near && { ...near, more: mine && sure < 1, trousers: near.like === undefined ? undefined : ends?.[near.like].trousers })
        second.send({ near: person, id: 0, sure })
      })
    },
    dispose(): void {
      second?.end()
      fail('These people were disposed. Call People.create again.')
    },
  }
}
export type Workshop = ReturnType<typeof workshop>
