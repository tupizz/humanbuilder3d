/** What somebody feels, from the wish to the face that shows it. Nothing is worked out for whoever was never asked to feel anything. */
import { createActing, type Acting, type Felt } from '../../head/acting.ts'
import type { MoodName } from '../../head/moods.ts'
import type { Person } from '../../person/person.ts'
import type { Placed, Shape } from '../../person/whole.ts'
import type { Feeling } from '../../three/workshop.ts'
import type { Figure } from './figure.ts'

/** Forgetting tells that nobody waits any more. */
export type Bring = (person: Person, at: Placed) => { feeling: Promise<Feeling>; forget(): void }

/** `bring` fits the mouth of a person, away from the page. `failed` is told why it could not: the face stays at rest, and the next wish tries again. */
export function createFeelings(bring: Bring, failed: (why: unknown) => void) {
  let acting: Acting | undefined, on: { figure: Figure; person: Person; whole: Pick<Shape, 'head' | 'size'> } | undefined, knows = false, came = false, asked: ReturnType<Bring> | undefined, pieces: ReturnType<Figure['feeling']> | undefined, held: Promise<void> | undefined, wish: { mood: MoodName | null; amount: number } = { mood: null, amount: 1 }, at: Promise<void> = Promise.resolve()
  const ask = () => {
    const { figure, person, whole } = on!, mine = (asked = bring(person, { origin: whole.head.origin, size: whole.size }))
    at = mine.feeling.then((feeling) => {
      if (asked !== mine) return
      came = true
      // a piece in each picture, and the face moves once the last is done
      pieces = figure.feeling(feeling)
    }).catch((why) => {
      if (asked !== mine) return
      asked = undefined
      failed(why)
    })
  }
  /** the next piece, unless the last one is still being done elsewhere */
  const go = () => {
    if (held || !pieces) return
    const { done, value } = pieces.next()
    if (done) return void ((pieces = undefined), (knows = true))
    if (!value) return
    held = value
    void value.then(() => { if (held === value) held = undefined })
  }
  /** Nobody waits for what was asked for, nor for its last pieces. */
  const drop = () => {
    held = undefined
    if (asked && !came) asked.forget()
    asked = pieces = undefined
    came = false
    at = Promise.resolve()
  }
  return {
    /** Another figure stands there: of the same person, who goes on as they were, or of somebody else. */
    wear(figure: Figure, person: Person, whole: Pick<Shape, 'head' | 'size'>): void {
      const same = on?.person.seed === person.seed
      on = { figure, person, whole }
      drop()
      if (!same) (acting = undefined), (knows = false)
      if (acting || wish.mood) ask()
    },
    feel(mood: MoodName | null, amount: number): void {
      wish = { mood, amount }
      if (mood && !acting && !asked && on) ask()
    },
    /** Resolves once the face can move. */
    get ready(): Promise<void> { return at },
    /** What the face does `delta` seconds later, for eyes and head too, or nothing. */
    advance(delta: number): Felt | undefined {
      go()
      if (!knows || !on) return undefined
      if (!acting) acting = createActing(on.person.seed)
      acting.feel(wish.mood, wish.amount)
      const felt = acting.advance(delta, on.figure.level.now === 0)
      on.figure.express(felt.moves, felt.lids, felt.lines)
      return felt
    },
    /** Nobody is there any more. */
    end(): void {
      drop()
      on = undefined
    },
    /** For pictures: the expression is there at once. */
    settle(): void {
      while (pieces) (held = undefined), go()
      if (!acting && knows && on) acting = createActing(on.person.seed)
      acting?.feel(wish.mood, wish.amount)
      acting?.advance(3)
    },
  }
}
