/** The crowd that every test of it asks, and the longest of these tests: a file for what they are told, because a file is never shared between processes. */
import { describe, expect, test } from 'vitest'
import { dress } from '../../../tools/clothes/clay.ts'
import { figure, FOLDS } from '../../../tools/preview/subjects/learned.ts'
import { bareLap, elbowing } from '../../../tools/base-movimento/touch.ts'
import { bone } from '../../body/skeleton.ts'
import { lap } from '../../clothes/lap.ts'
import { createPerson } from '../../person/person.ts'
import { toQuery } from '../../person/url.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known } from '../analyse.ts'
import { createRig } from '../solver.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import type { Thing } from './acting.ts'

export const TICK = 1 / 60
export const CROWD = Number(process.env.CROWD ?? 0), everybody = Array.from({ length: CROWD }, (_, n) => n), LONG = 1_800_000
export const title = CROWD ? `${CROWD} people` : 'the worst of a crowd'
/** That elbow stays under its shoulder, metres: by 2 cm while the arm that takes the thing went through the thigh. Now that it goes round, the knees bend a little further and the free hand has less room. */
export const UNDER = 0
/** heavy women whose elbow came over the shoulder in trousers, two men whose arm sprang to the other way of being told, and whoever is nearest to a limit */
const ELBOWS = [185, 28, 118, 149, 154, 182, 174, 56, 112, 127, 192, 175, 115, 110, 133, 25, 14]

// Told of trousers, as the page tells everybody, heavy women still had it 6 cm over the shoulder: the hand lies higher on cloth, and only bare skin was looked at
export const elbows = (what: string, tells: readonly ('skin' | 'trousers' | 'nothing')[]) => describe(title, () => {
  test(`keep the free elbow under its shoulder and out of the body when they stoop, told of ${what}, and it never springs from one place to another`, () => {
    const wrong: string[] = [], most = { over: -Infinity, trunk: -Infinity, legs: -Infinity, step: 0, jolt: 0 }
    for (const n of CROWD ? everybody : ELBOWS) {
      const own = createPerson(n), f = figure(own)
      if (own.age < 60 && f.measures.bmi < 30) continue
      const inside = elbowing(f), said = { skin: () => ({ lap: bareLap(f) }), trousers: () => ({ lap: lap(dress(toQuery(own)), f.joined, f.measures, FOLDS, f.body.scale) }), nothing: () => undefined }
      for (const told of tells) {
        const worn = said[told](), m = new People(createRig(f.measures), own, known, drawOf(own.seed)), thing: Thing = { size: [0.08, 0.12, 0.08], mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }, at = (b: string) => m.current.world.position[bone(b)], been: Vec3[] = [], see = { over: -Infinity, trunk: -Infinity, legs: -Infinity, step: 0, jolt: 0 }
        if (worn) m.wear(worn)
        m.advance(TICK)
        const stood = at('upperarm_l')[1]
        for (let i = 0; i < 660; i++) {
          if (!i) { m.prepare('pick', thing, 'r'); m.act() }
          if (i === 330) m.putDown()
          const { contact, pose } = m.advance(TICK), elbow = at('lowerarm_l'), high = at('upperarm_l')[1]
          been.push([...elbow])
          const [a, b, c] = been.slice(-3), apart = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
          if (b) see.step = Math.max(see.step, apart(been.at(-1)!, been.at(-2)!))
          if (c) see.jolt = Math.max(see.jolt, Math.hypot(...a.map((v, k) => v - 2 * b[k] + c[k])) / TICK ** 2 / 9.81)
          if (contact.l && contact.r) see.over = Math.max(see.over, elbow[1] - high)
          if (high < 0.93 * stood && i % 10 === 0) { const deep = inside(pose); see.trunk = Math.max(see.trunk, deep.trunk), see.legs = Math.max(see.legs, deep.legs) }
        }
        for (const k of Object.keys(most) as (keyof typeof most)[]) most[k] = Math.max(most[k], see[k])
        const say = (what: string, is: boolean) => { if (is) wrong.push(`${n} told of ${told}: ${what}`) }
        say(`${(100 * see.over).toFixed(1)} cm over the shoulder`, see.over > (told === 'skin' ? -0.025 : -UNDER))
        say(`${(1000 * see.trunk).toFixed(0)} mm in the trunk`, see.trunk > 0.01), say(`${(1000 * see.legs).toFixed(0)} mm in a leg`, see.legs > 0.01)
        // on its way down and up it goes 4 cm in a tick; where it changed sides it was 10 to 50
        say(`${(1000 * see.step).toFixed(0)} mm in one tick`, see.step > 0.05), say(`a jolt of ${see.jolt.toFixed(1)} g`, see.jolt > 9)
      }
    }
    console.log(`the free elbow of who stoops, told of ${what}: ${(-100 * most.over).toFixed(1)} cm under its shoulder at least, in the trunk by ${(1000 * most.trunk).toFixed(1)} mm at most, in a leg by ${(1000 * most.legs).toFixed(1)}; ${(1000 * most.step).toFixed(0)} mm in one tick at most, a jolt of ${most.jolt.toFixed(1)} g`)
    expect(wrong).toEqual([])
  }, LONG)
})
