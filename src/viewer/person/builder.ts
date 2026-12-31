/** The one place where every tab asks for whole people. The workers stay, with the files they have opened. */
import type { CharacterClothes } from '../../character/character.ts'
import { orderFor, type Order } from '../../clothes/style.ts'
import { hairSpec } from '../../hair/spec.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Person } from '../../person/person.ts'
import type { Placed } from '../../person/whole.ts'
import { workshop, type Built, type Making, type Workshop } from '../../three/workshop.ts'
import type { Near } from '../../worker/near.ts'
import type { Lids } from '../../worker/people.ts'
import { expects, leave, takeUnless } from './bench.ts'
import type { Figure } from './figure.ts'

export type { Built }
let shop: Workshop | undefined, loaded = 0, loading = (_: number) => {}, broken: Error | undefined, lost = (_: Error) => {}, better = () => {}
/** The files or the worker failed, or somebody could not be made. */
const lose = (why: unknown) => lost((broken = why instanceof Error ? why : new Error(String(why))))

function open(): Workshop {
  const opened = workshop({}, (share) => loading((loaded = share)), () => better(), true)
  // whoever asks next may try again
  opened.ready.catch((why) => {
    shop = undefined
    lose(why)
  })
  return opened
}

/** Tells how far the files are, from now on, and why nobody comes, also when that is known already. */
export function follow(tell: (share: number) => void, fail: (why: Error) => void): void {
  loading = tell
  lost = fail
  tell(loaded)
  if (broken) fail(broken)
}

/** Opens the files before anybody is asked for. */
export const prepare = (): void => void (shop ??= open())

/** Somebody new; how their lids and then their clothes move comes later. */
export const make = (person: Order, later: { lids(lids: Lids): void; moves(moves: Moves): void; untaught(): void }, how?: Making) => {
  const order = (shop ??= open()).make(person, later, how)
  order.built.catch(lose)
  return order
}

/** Milliseconds without a new wish after which the exact person is made, and after somebody came until the next ones are made. */
const REST = 140, LATER = 400

/** What the face of somebody needs to move: asked for with the first expression. */
export const feel = (person: Person, at: Placed): ReturnType<Workshop['feel']> => (shop ??= open()).feel(person, at)

let next = (): Order[] => []
/** Who may be asked for after the one on the stage: they are made ready while nobody waits. */
export const expect = (people: () => Order[]): void => void (next = people)
let soon = 0
const callNext = () => {
  clearTimeout(soon)
  soon = window.setTimeout(async () => { for (const person of next()) await expects(person).then(() => shop?.fit(person), () => {}) }, LATER)
}

interface Told {
  /** a person as soon as there is one; without `stood` it is the one on the stage in another shape, whose figure is still to be made */
  ready(built: Built, changeMs: number, stood?: Figure): void
  /** the one on the stage, a little different, while a finger is on a control */
  near(near: Near, person: Person, grey: number, changeMs: number): void
  lids(lids: Lids): void
  /** how the clothes of the last one move, once nobody else is waited for */
  moves(moves: Moves): void
  failed(why: string): void
}

/**
 * For a tab with one person. A finger on a control gets an answer at once, in the hair and clothes that are there;
 * when it rests the exact person takes that place in one picture. What was made for an older wish is thrown away.
 */
export function wholeBuilder({ ready, near, lids, moves, failed }: Told): { ask(person: Person, pieces?: CharacterClothes): void; stop(shown?: Figure): void } {
  let wished: Order | undefined, since = 0, shown: Order | undefined, making: Order | undefined, following = false, rest = 0, stopped = false, forget = () => {}, whole: Built | undefined, settled = false, holding = 0, giveUp = () => {}
  /** What the finger goes on from is sent once the picture is out, or before the first question about it. */
  const hold = () => {
    if (holding) shop?.hold(whole!)
    clearTimeout(holding)
    holding = 0
  }
  const exact = async (): Promise<void> => {
    rest = 0
    if (!wished) return
    // whoever is on the way is not waited for any more, and this comes back here
    if (making) return JSON.stringify(making) === JSON.stringify(wished) ? undefined : giveUp()
    making = wished
    forget()
    const gone = new Promise<void>((yes) => (giveUp = yes)), person = wished, start = since, current = () => !stopped && person === wished
    try {
      if (shown?.seed === person.seed) {
        const order = make(person, { lids: (l) => void (current() && lids(l)), moves: (m) => void (current() && (moves(m), (settled = true))), untaught: () => void (current() && (settled = true)) })
        forget = order.forget
        const built = await Promise.race([order.built, gone])
        if (stopped) return
        making = undefined
        if (!built) return void exact()
        if (person === wished) {
          shown = person
          whole = built
          settled = false
          ready(built, performance.now() - start)
          holding ||= window.setTimeout(hold)
        }
      } else {
        const one = await takeUnless(person, gone)
        making = undefined
        if (stopped) return one && leave(one)
        if (!one) return void exact()
        shown = person
        whole = one.built
        settled = true
        ready(one.built, performance.now() - start, one.figure)
        holding ||= window.setTimeout(hold)
        callNext()
      }
      if (person !== wished && !rest) void exact()
    } catch (error) {
      making = undefined
      console.error(error)
      if (!stopped) failed(error instanceof Error ? error.message : String(error))
    }
  }
  const follow = async (person: Person): Promise<void> => {
    following = true
    hold()
    const start = since, answer = await shop!.near(person)
    following = false
    // an exact person that came first knows better
    if (stopped || shown === wished) return
    if (answer && shown?.seed === person.seed) settled = false, near(answer, person, hairSpec(person).grey, performance.now() - start)
    if (answer && wished && (answer.more || wished !== person) && wished.seed === person.seed) return follow(wished)
  }
  better = () => { if (!stopped && !following && wished && wished !== shown && wished.seed === shown?.seed) void follow(wished) }
  return {
    ask(body, pieces) {
      // The same order keys the bench, the exact build and the fitting worker.
      const person = orderFor(body, pieces)
      wished = person
      since = performance.now()
      clearTimeout(rest)
      rest = 0
      if (shown?.seed !== person.seed || !shop?.follows) return void exact()
      if (!following) void follow(person)
      rest = window.setTimeout(exact, REST)
    },
    /** The figure is given back: somebody else, or another tab, may want it as it is. */
    stop(figure) {
      stopped = true
      clearTimeout(rest)
      clearTimeout(holding)
      // whoever is kept still learns how high their clothes lie
      if (!settled || !figure) forget()
      if (!figure) return
      if (settled) leave({ built: whole!, figure })
      else (figure.object.removeFromParent(), figure.dispose())
    },
  }
}
