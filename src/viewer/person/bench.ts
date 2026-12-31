/** People the page has ready: whoever left a tab, and whoever is likely to be asked for next. Nothing is made or compiled for them again. */
import type { Person } from '../../person/person.ts'
import type { Stage } from '../../render/stage.ts'
import { compiled, drawn } from '../../three/compiled.ts'
import type { Progress } from '../../three/people.ts'
import type { Built } from '../../three/workshop.ts'
import { make } from './builder.ts'
import { figure, type Figure } from './figure.ts'

export interface Stood { built: Built; figure: Figure }

/** The one of the tab before, the next two, and the three of the life tab. */
const SEATS = 7
const bench = new Map<string, Promise<Stood>>()
const keyOf = (person: Person, painted: boolean) => JSON.stringify([person, painted])
let stage: Stage | undefined
/** Everybody is compiled for this stage. */
export const standOn = (on: Stage): void => void (stage = on)

/** the first person comes while the page is still covered, and nobody minds if it stops for a moment */
let covered = true

type Tell = (part: Progress['part'], share: number) => void

/** `wants` is told how to say that somebody waits for them after all. */
async function stood(person: Person, painted: boolean, { expected, wants, tell = () => {} }: { expected: boolean; wants(wanted: () => void): void; tell?: Tell }): Promise<Stood> {
  let shown: Figure | undefined, taught!: () => void
  const all = new Promise<void>((yes) => (taught = yes))
  const order = make(person, {
    lids(lids) {
      shown!.learn(lids)
      if (painted) taught()
    },
    moves(moves) {
      shown!.wear(moves)
      taught()
    },
    // the clothes are fitted in every picture then, and look the same
    untaught: () => taught(),
  }, { painted, expected })
  wants(order.wanted)
  const built = await order.built
  shown = figure(built)
  if (covered && !painted) shown.prepare()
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

/** how to say that somebody waits for whoever was only expected */
const wants = new WeakMap<Promise<Stood>, () => void>()
function find(person: Person, painted: boolean, expected: boolean, tell?: Tell): Promise<Stood> {
  const key = keyOf(person, painted)
  let one = bench.get(key)
  if (!one) {
    let wanted = () => {}
    one = stood(person, painted, { expected, wants: (own) => void (wanted = own), tell })
    wants.set(one, wanted)
  } else if (!expected) wants.get(one)?.()
  seat(key, one)
  return one
}

/** Makes sure somebody is ready or on the way, for whoever waits for them. */
export const call = (person: Person, painted = false, tell?: Tell): Promise<Stood> => find(person, painted, false, tell)
/** The same for somebody who may be asked for next: all that anybody waits for goes first. */
export const expects = (person: Person): Promise<Stood> => find(person, false, true)

/** Takes somebody from the bench, to stand on the stage from now on. */
export async function take(person: Person, painted = false): Promise<Stood> {
  const one = call(person, painted)
  bench.delete(keyOf(person, painted))
  const { built, figure } = await one
  figure.object.position.set(0, 0, 0)
  return { built, figure }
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
