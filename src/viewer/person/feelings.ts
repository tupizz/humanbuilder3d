/** What somebody feels, from the wish to the face that shows it. Nothing is worked out for whoever was never asked to feel anything. */
import { characterIn } from '../../character/link.ts'
import { createActing, type Acting, type Felt } from '../../head/acting.ts'
import { MOODS, type MoodName } from '../../head/moods.ts'
import type { Person } from '../../person/person.ts'
import type { Placed, Shape } from '../../person/whole.ts'
import type { Feeling } from '../../three/workshop.ts'
import type { Figure } from './figure.ts'

export interface Wish { mood: MoodName | null; amount: number }
let chosen: Wish | undefined
/** What the visitor chose, which counts for more than the address and outlives its tab and the language of the page. */
export const choose = (wish: Wish): void => void (chosen = wish)
export const choice = (): Wish | undefined => chosen
/** What the address asks for, in its character or as ?mood=laugh&force=0.5, which counts for more: all of it where the force is no number, and rest for a mood that nobody knows. */
export function wishOf(query: URLSearchParams): Wish {
  const own = query.has('mood') ? undefined : characterIn(query)?.mood
  if (own) return { mood: own.name, amount: own.strength }
  const mood = query.get('mood'), force = Number(query.get('force') ?? 1)
  return { mood: mood && Object.hasOwn(MOODS, mood) ? (mood as MoodName) : null, amount: Number.isNaN(force) ? 1 : Math.min(1, Math.max(0, force)) }
}

/** After so many pictures a new figure knows whether it is near: it comes with the first, is drawn in the second, and says so with the pose of the third. Time may stand still meanwhile. */
const KNOWN = 3

/** Forgetting tells that nobody waits any more. */
export type Bring = (person: Person, at: Placed) => { feeling: Promise<Feeling>; forget(): void }

/** `bring` fits the mouth of a person, away from the page, once they are near enough to show it. `failed` is told why it could not: the face stays at rest, and the next wish tries again. */
export function createFeelings(bring: Bring, failed: (why: unknown) => void) {
  let acting: Acting | undefined, on: { figure: Figure; person: Person; whole: Pick<Shape, 'head' | 'size'> } | undefined, knows = false, came = false, asked: ReturnType<Bring> | undefined, pieces: ReturnType<Figure['feeling']> | undefined, held: Promise<void> | undefined, wish: Wish = { mood: null, amount: 1 }, pictures = 0, tries = true, at: Promise<void> = Promise.resolve(), come: (() => void) | undefined
  const wanted = () => !!wish.mood || (!!acting && !acting.rests)
  /** From a wish until the mouth is there, or nobody waits for it any more. */
  const wait = () => { if (on && wanted() && !asked && !come) at = new Promise((yes) => (come = yes)) }
  const over = () => void (come?.(), (come = undefined))
  const ask = () => {
    const { figure, person, whole } = on!, mine = (asked = bring(person, { origin: whole.head.origin, size: whole.size }))
    mine.feeling.then((feeling) => {
      if (asked !== mine) return
      came = true
      // a piece in each picture, and the face moves once the last is done
      pieces = figure.feeling(feeling)
      over()
    }).catch((why) => {
      if (asked !== mine) return
      asked = undefined
      tries = false
      over()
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
    over()
  }
  return {
    /** Another figure stands there: of the same person, who goes on as they were, or of somebody else. */
    wear(figure: Figure, person: Person, whole: Pick<Shape, 'head' | 'size'>): void {
      const same = on?.person.seed === person.seed
      on = { figure, person, whole }
      drop()
      if (!same) (acting = undefined), (knows = false)
      else acting?.lean(person.traits?.sides)
      pictures = 0
      tries = true
      wait()
    },
    feel(mood: MoodName | null, amount: number): void {
      wish = { mood, amount }
      tries = true
      if (wanted()) wait()
      else if (!asked) over()
    },
    /** Resolves once the face can move, which waits for whoever is small in the picture or out of it, or once nobody wants it to. */
    get ready(): Promise<void> { return at },
    /** What the face does `delta` seconds later, for eyes and head too, or nothing. */
    advance(delta: number): Felt | undefined {
      if (on && !asked && tries && pictures >= KNOWN && on.figure.near && wanted()) ask()
      pictures++
      go()
      if (!knows || !on) return undefined
      if (!acting) acting = createActing(on.person.seed, on.person.traits?.sides)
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
      if (!acting && knows && on) acting = createActing(on.person.seed, on.person.traits?.sides)
      acting?.feel(wish.mood, wish.amount)
      acting?.advance(3)
    },
  }
}
