/** A face that moves on somebody who changes meanwhile: the mouth comes some tenths of a second after it was asked for, and by then a finger may have made them taller. */
import type { Mesh } from 'three/webgpu'
import { beforeAll, describe, expect, it } from 'vitest'
import { base, data, folds, mark, plan } from '../../../tools/levels/people.ts'
import { breaths } from '../../body/breath.ts'
import type { Pose } from '../../body/pose.ts'
import { restJoints } from '../../body/rig.ts'
import { BONES } from '../../body/skeleton.ts'
import type { Mips } from '../../hair/atlas.ts'
import { buildHair } from '../../hair/build.ts'
import { hairSpec } from '../../hair/spec.ts'
import { muscles } from '../../head/base/muscles.ts'
import { expressionOf } from '../../head/moods.ts'
import { createPerson, type Person } from '../../person/person.ts'
import { lidMoves, mouthOf, painted, rootOn, shapeWhole, underHair } from '../../person/whole.ts'
import type { Built, Feeling } from '../../three/workshop.ts'
import { hold, nearby, type Near } from '../../worker/near.ts'
import type { Lids } from '../../worker/people.ts'
import { leave } from './bench.ts'
import { figure, type Figure } from './figure.ts'

const table = muscles(base, plan), atlas = { width: 1, height: 1, levels: [{ data: new Uint8Array(4), width: 1, height: 1 }] } as unknown as Mips
const STILL = { pose: { rotations: BONES.map(() => [0, 0, 0, 1]), translation: [0, 0, 0] } as Pose, look: { eyes: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }] as [{ yaw: number; pitch: number }, { yaw: number; pitch: number }], shut: 0, head: { yaw: 0, pitch: 0, roll: 0 } } }

/** What the worker sends of somebody without clothes. A figure writes into it, so each has one of its own. */
function built(person: Person): Built {
  const shape = shapeWhole(data, base, plan, person), { strands, ...hair } = buildHair(person, shape.head, underHair(plan, shape, undefined)), whole = painted(data, plan, person, shape, strands.head)
  return { id: 0, person, whole, breaths: breaths(shape.body, restJoints(shape.measures), person), hair, roots: { beard: rootOn({ ...plan, positions: whole.worn.positions }, hair.parts.beard) }, buildMs: 0, hairMs: 0, clothesMs: 0, plan, mark, folds, atlas, levels: [] } as Built
}
const mouth = (person: Person): Feeling => { const { head, size } = shapeWhole(data, base, plan, person); return { muscles: table, mouth: mouthOf(base, plan, person, { origin: head.origin, size }) } }
const PARTS = ['upper', 'lower', 'gums', 'tongue', 'hair-brows', 'hair-beard', 'hair-lashes', 'tear']
const points = (who: Figure, name: string) => Float32Array.from((who.object.getObjectByName(name) as Mesh).geometry.getAttribute('position').array)
/** the farthest any point of a part lies from where it is in the other, millimetres */
const apart = (a: Float32Array, b: Float32Array) => { expect(a.length).toBe(b.length); let far = 0; for (let i = 0; i < a.length; i += 3) far = Math.max(far, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2])); return far * 1000 }
const shows = (who: Figure, mood?: 'laugh') => { who.express(mood ? expressionOf(mood) : {}, 0); who.pose(STILL.pose); who.look(STILL.look) }
const through = (steps: Generator) => { while (!steps.next().done); }

describe('the mouth comes while a finger makes somebody taller', () => {
  const small = createPerson(508113, { sex: 1, age: 45, height: 1.6 }), tall = { ...small, height: 1.7 }, taller = { ...small, height: 1.74 }
  let first: Built, lids: Lids, came: () => Feeling, near: Near, nearer: Near
  /** somebody who learnt to blink, before they feel anything */
  const fresh = () => figure({ ...first, whole: structuredClone(first.whole), hair: structuredClone(first.hair) }), stands = () => { const who = fresh(); who.learn(lids); shows(who); return who }
  /** the mouth came first, and then the finger */
  let right: Figure
  beforeAll(() => {
    first = built(small)
    const told = mouth(small), held = hold(small, first.whole, first.hair.parts, undefined)
    lids = lidMoves(base, plan, small, first.whole)
    came = () => structuredClone(told)
    near = nearby(data, base, plan, held, tall)
    nearer = nearby(data, base, plan, held, taller)
    right = stands()
    through(right.feeling(came()))
    shows(right, 'laugh')
    right.reshape(near, hairSpec(tall).grey)
    shows(right, 'laugh')
  }, 60_000)
  const like = (who: Figure, other = right) => { for (const name of PARTS) expect(apart(points(who, name), points(other, name)), name).toBeLessThan(0.05) }

  it('and teeth and tongue lie where those of somebody made that tall do', () => {
    const exact = figure(built(tall))
    through(exact.feeling(mouth(tall)))
    shows(exact, 'laugh')
    for (const name of PARTS.slice(0, 4)) expect(apart(points(right, name), points(exact, name)), name).toBeLessThan(1.5)
  }, 30_000)
  it('after the change', () => {
    const who = stands()
    who.reshape(near, hairSpec(tall).grey)
    shows(who)
    const brows = points(who, 'hair-brows')
    through(who.feeling(came()))
    shows(who, 'laugh')
    like(who)
    // what grows on the skin goes along with it
    expect(apart(points(who, 'hair-brows'), brows)).toBeGreaterThan(0.5)
  }, 30_000)
  it('in the middle of finding out what hangs on the face, and the finger goes on', () => {
    const who = stands()
    who.reshape(nearer, hairSpec(taller).grey)
    const steps = who.feeling(came())
    for (let i = 0; i < 3; i++) steps.next()
    who.reshape(near, hairSpec(tall).grey)
    shows(who, 'laugh')
    // the face does not move yet, and no part of the mouth has gone ahead of the rest
    expect(apart(points(who, 'lower'), points(who, 'lower'))).toBe(0)
    through(steps)
    shows(who, 'laugh')
    like(who)
  }, 30_000)
  it('and lids that learn after both hold on to the skin as well', () => {
    const who = fresh()
    shows(who)
    who.reshape(near, hairSpec(tall).grey)
    through(who.feeling(came()))
    shows(who, 'laugh')
    who.learn(lids)
    shows(who, 'laugh')
    like(who)
  }, 30_000)
  it('and the exact person laughs in the first picture', () => {
    const who = stands()
    through(who.feeling(came()))
    shows(who, 'laugh')
    const next = figure(built(tall), who.handOver())
    next.pose(STILL.pose)
    next.look(STILL.look)
    for (const name of PARTS.slice(0, 4)) expect(apart(points(next, name), points(right, name)), name).toBeLessThan(1.5)
    expect(next.object.getObjectByName('lower')!.visible).toBe(true)
  }, 30_000)
  it('and what is in a mouth is drawn only while the lips are apart', () => {
    const who = stands(), drawn = () => PARTS.slice(0, 4).map((name) => who.object.getObjectByName(name)!.visible)
    expect(drawn()).toEqual([false, false, false, false])
    through(who.feeling(came()))
    shows(who)
    expect(drawn()).toEqual([false, false, false, false])
    shows(who, 'laugh')
    expect(drawn()).toEqual([true, true, true, true])
    shows(who)
    expect(drawn()).toEqual([false, false, false, false])
  }, 30_000)
  it('and whoever goes back to the bench rests there', () => {
    const who = stands()
    through(who.feeling(came()))
    shows(who)
    const rests = PARTS.map((name) => points(who, name))
    shows(who, 'laugh')
    expect(apart(points(who, 'lower'), rests[1])).toBeGreaterThan(5)
    leave({ built: first, figure: who })
    PARTS.forEach((name, i) => expect(apart(points(who, name), rests[i]), name).toBeLessThan(0.05))
  }, 30_000)
})
