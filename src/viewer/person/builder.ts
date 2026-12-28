/** The one place where every tab asks for whole people. The workers stay, with the files they have opened. */
import { hairSpec } from '../../hair/spec.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Person } from '../../person/person.ts'
import { workshop, type Built, type Workshop } from '../../three/workshop.ts'
import type { Near } from '../../worker/near.ts'
import type { Lids } from '../../worker/people.ts'

export type { Built }
let shop: Workshop | undefined

function open(): Workshop {
  const opened = workshop({})
  // whoever asks next may try again
  opened.ready.catch(() => void (shop = undefined))
  return opened
}

/** Opens the files before anybody is asked for. */
export const prepare = (): void => void (shop ??= open())

/** Somebody new; how their lids and then their clothes move comes later. `painted` clothes are a colour on the skin and cost nothing. */
export const make = (person: Person, later: { lids(lids: Lids): void; moves(moves: Moves): void }, painted = false) => (shop ??= open()).make(person, later, painted)

/** Milliseconds without a new wish after which the exact person is made. */
const REST = 140

interface Told {
  /** a person as soon as there is one; `again` when it is the one on the stage in another shape */
  ready(built: Built, changeMs: number, again: boolean): void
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
export function wholeBuilder({ ready, near, lids, moves, failed }: Told): { ask(person: Person): void; stop(): void } {
  let wished: Person | undefined, since = 0, shown: Person | undefined, making = false, following = false, rest = 0, stopped = false, forget = () => {}
  const exact = async () => {
    rest = 0
    if (making || !wished) return
    making = true
    forget()
    const person = wished, start = since, current = () => !stopped && person === wished
    try {
      const order = make(person, { lids: (l) => void (current() && lids(l)), moves: (m) => void (current() && moves(m)) })
      forget = order.forget
      const built = await order.built
      if (stopped) return
      making = false
      const again = shown?.seed === person.seed
      if (person === wished || !again) {
        shown = person
        ready(built, performance.now() - start, again)
        shop?.hold(built)
      }
      if (person !== wished && !rest) void exact()
    } catch (error) {
      making = false
      console.error(error)
      if (!stopped) failed(error instanceof Error ? error.message : String(error))
    }
  }
  const follow = async (person: Person): Promise<void> => {
    following = true
    const start = since, answer = await shop!.near(person)
    following = false
    // an exact person that came first knows better
    if (stopped || shown === wished) return
    if (answer && shown?.seed === person.seed) near(answer, person, hairSpec(person).grey, performance.now() - start)
    if (answer && wished && wished !== person && wished.seed === person.seed) return follow(wished)
  }
  return {
    ask(person) {
      wished = person
      since = performance.now()
      clearTimeout(rest)
      rest = 0
      if (shown?.seed !== person.seed || !shop?.follows) return void exact()
      if (!following) void follow(person)
      rest = window.setTimeout(exact, REST)
    },
    stop() {
      stopped = true
      clearTimeout(rest)
      forget()
    },
  }
}
