/** People the page has ready: whoever left a tab, and whoever is likely to be asked for next. Nothing is made or compiled for them again. */
import type { Order } from '../../clothes/style.ts'
import type { Moves } from '../../clothes/moves.ts'
import type { Stage } from '../../render/stage.ts'
import { compiled, drawn } from '../../three/compiled.ts'
import type { Progress } from '../../three/people.ts'
import type { Built, Order as Request } from '../../three/workshop.ts'
import type { Lids } from '../../worker/people.ts'
import { make } from './builder.ts'
import { figure, type Figure } from './figure.ts'

export interface Stood { built: Built; figure: Figure }

/** The one of the tab before, the next two, and the three of the life tab. */
const SEATS = 7
const bench = new Map<string, Promise<Stood>>()
const keyOf = (person: Order, painted: boolean) => JSON.stringify([person, painted])
let stage: Stage | undefined
/** Everybody is compiled for this stage. */
export const standOn = (on: Stage): void => void (stage = on)

/** the first person comes while the page is still covered, and nobody minds if it stops for a moment */
let covered = true

type Tell = (part: Progress['part'], share: number) => void

/** What can still be said of somebody who is on the way: whether anybody waits for them, and that nobody ever will, which is too late once they are made. */
interface Coming { wanted: Request['wanted']; forget(): boolean }
/** `comes` is told how to say so. */
async function stood(person: Order, painted: boolean, { expected, comes, tell = () => {} }: { expected: boolean; comes(coming: Coming): void; tell?: Tell }): Promise<Stood> {
  let shown: Figure | undefined, taught!: () => void
  // The worker can finish before the browser has the maps for this cut.
  let earlyLids: Lids | undefined, earlyMoves: Moves | undefined
  const all = new Promise<void>((yes) => (taught = yes))
  const order = make(person, {
    lids(lids) {
      if (shown) shown.learn(lids)
      else earlyLids = lids
      if (painted) taught()
    },
    moves(moves) {
      if (shown) shown.wear(moves)
      else earlyMoves = moves
      taught()
    },
    // the clothes are fitted in every picture then, and look the same
    untaught: () => taught(),
  }, { painted, expected })
  comes({
    wanted: order.wanted,
    forget() {
      if (!shown) order.forget()
      return !shown
    },
  })
  const built = await order.built
  shown = figure(built)
  if (covered && !painted) shown.prepare()
  if (earlyLids) shown.learn(earlyLids)
  if (earlyMoves) shown.wear(earlyMoves)
  covered = false
  tell('person', 0.4)
  await all
  tell('person', 0.6)
  if (stage) {
    await compiled(stage.renderer, shown.object, stage.camera, stage.scene, (share) => tell('materials', 0.6 + 0.3 * share))
    await drawn(stage.renderer)
  }
  return { built, figure: shown }
}

function seat(key: string, one: Promise<Stood>): void {
  bench.delete(key)
  bench.set(key, one)
  one.catch(() => bench.get(key) === one && bench.delete(key))
  for (const [old, gone] of bench) {
    if (bench.size <= SEATS) break
    bench.delete(old)
    void gone.then((left) => left.figure.dispose(), () => {})
  }
}

const coming = new WeakMap<Promise<Stood>, Coming>()
function find(person: Order, painted: boolean, expected: boolean, tell?: Tell): Promise<Stood> {
  const key = keyOf(person, painted)
  let one = bench.get(key)
  if (!one) {
    let own: Coming | undefined
    one = stood(person, painted, { expected, comes: (how) => void (own = how), tell })
    if (own) coming.set(one, own)
  } else if (!expected) coming.get(one)?.wanted(true)
  seat(key, one)
  return one
}

/** Makes sure somebody is ready or on the way, for whoever waits for them. */
export const call = (person: Order, painted = false, tell?: Tell): Promise<Stood> => find(person, painted, false, tell)
/** The same for somebody who may be asked for next: all that anybody waits for goes first. */
export const expects = (person: Order): Promise<Stood> => find(person, false, true)

/** Takes somebody from the bench, to stand on the stage from now on. */
export async function take(person: Order, painted = false): Promise<Stood> {
  return (await takeUnless(person, new Promise<void>(() => {}), painted))!
}
/** The same, unless nobody waits for them any more before they are ready. Whoever had a seat keeps it, and all that anybody waits for goes first; anybody else is forgotten. */
export async function takeUnless(person: Order, gone: Promise<void>, painted = false): Promise<Stood | undefined> {
  const key = keyOf(person, painted), sat = bench.has(key), one = call(person, painted)
  bench.delete(key)
  const came = await Promise.race([one, gone])
  if (!came) {
    const how = coming.get(one)
    if (!sat && how?.forget()) return
    how?.wanted(false)
    return void seat(key, one)
  }
  came.figure.object.position.set(0, 0, 0)
  return came
}

/** how somebody looks whom nobody sees */
const AHEAD: Parameters<Figure['look']>[0] = { head: { yaw: 0, pitch: 0, roll: 0 }, eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }], shut: 0 }
/** They leave the stage as they were made, and may come back to it. */
export function leave(stood: Stood, painted = false): void {
  stood.figure.object.removeFromParent()
  stood.figure.express({}, 0, { forehead: 0, frown: 0, eyes: 0, cheeks: 0 })
  stood.figure.look(AHEAD)
  seat(keyOf(stood.built.person, painted), Promise.resolve(stood))
}
