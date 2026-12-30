/** Whoever is told something while a thing is on its way: the people, the things and the time that goes by, for the tests of orders. */
import { describe, expect, test } from 'vitest'
import type { Quat } from '../../body/quat.ts'
import { bone } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known } from '../analyse.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People, type Wish } from './people.ts'

export const FPS = 60, deg = Math.PI / 180, WHO = Object.keys(FIVE) as (keyof typeof FIVE)[]
export const someone = (patch: PersonPatch = FIVE.man as PersonPatch) => { const own = createPerson(1, patch), m = new People(createRig(measure(own)), own, known, drawOf(1)); m.advance(1 / FPS); return m }
export const thing = (size: Vec3, mass: number): Thing => ({ size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }), box = () => thing([0.34, 0.28, 0.28], 8), tin = () => thing([0.08, 0.12, 0.08], 1)
export const go = (m: People, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * FPS; i++) { m.advance(1 / FPS); each?.() } }
export const until = (m: People, wish: Wish, each?: () => void) => { for (let i = 0; i < 20 * FPS && (wish.state === 'thinks' || wish.state === 'goes'); i++) { m.advance(1 / FPS); each?.() } }
export const turned = (a: Quat, b: Quat) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, v, k) => sum + v * b[k], 0))))) / deg

// told to go in the very tick in which the thing is theirs, as `await do('take').done` does: the arm is still on its way down then, and it went there at once
const ODD = (n: number) => ({ who: `person ${n}`, seed: n, patch: {} as PersonPatch }), AGED = (n: number) => ({ who: `somebody of ${60 + (n % 24)}`, seed: n, patch: { age: 60 + (n % 24) } as PersonPatch })
// how far it goes in a tick further than the hips, metres: an arm that swings in a walk takes it along by up to 4 cm
const ORDERS = { walk: [{ action: 'walk' }, 0.045], turn: [{ action: 'turn', heading: 2 }, 0.02], run: [{ action: 'run' }, 0.025] } as const
/** Asks sixty people about one order. A file for each, because each is a minute of work on GitHub and more, and a file is never shared between processes. */
export const inOneHand = (name: keyof typeof ORDERS) => describe(`told to ${name} as soon as they have something in one hand`, () => {
  const [order, swings] = ORDERS[name]
  test.each([Array.from({ length: 20 }, (_, i) => ODD(i + 1)), Array.from({ length: 20 }, (_, i) => AGED(i + 1)), Array.from({ length: 20 }, (_, i) => AGED(i + 21))].map((some) => [`${some[0].who} (${some[0].seed}) and nineteen more`, some] as const))('%s take it along without a jump', (_, some) => {
    const wrong: string[] = []
    for (const { who, seed, patch } of some) for (const b of [tin(), { ...thing([0.07, 0.07, 0.07], 0.15), round: true }]) {
      const own = createPerson(seed, patch), m = new People(createRig(measure(own)), own, known, drawOf(seed))
      m.advance(1 / FPS)
      const up = m.asks('pick', b)
      until(m, up)
      if (up.state !== 'done') { wrong.push(`${seed}: ${up.state}`); continue }
      m.command(order)
      const hips = () => m.current.world.position[bone('pelvis')]
      let at = [...b.at], turn = [...b.turn!] as unknown as Quat, body = [...hips()], far = 0, round = 0
      go(m, 2, () => {
        far = Math.max(far, Math.hypot(...b.at.map((v, k) => v - at[k])) - Math.hypot(...hips().map((v, k) => v - body[k])))
        round = Math.max(round, turned(b.turn!, turn))
        at = [...b.at]
        turn = [...b.turn!] as unknown as Quat
        body = [...hips()]
      })
      if (far > swings || round > 8) wrong.push(`${who} (${seed}), ${b.round ? 'ball' : 'tin'}: ${(100 * far).toFixed(1)} cm, ${round.toFixed(0)} degrees`)
    }
    expect(wrong).toEqual([])
  }, 120_000)
})
