/** People who are seen before anybody knows how their hands lie on them, and fits that were made earlier. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { readFolds } from '../body/folds.ts'
import { restJoints } from '../body/rig.ts'
import { learnedSkin, readSkin } from '../body/skin.ts'
import { learnedMeasures } from '../person/learned.ts'
import type { Person } from '../person/person.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { keyOf, markOf, pack, same, unpack } from './kept.ts'
import { skinOf } from './skin.ts'
import { version } from '../../tools/life-fits.ts'
import { shaped } from '../../tools/people.ts'
import { DIGITS } from '../body/learnedJoints.ts'
import { inverse, rotate } from '../body/quat.ts'
import { bone } from '../body/skeleton.ts'
import { long, less } from './shape.ts'
import { fit, WAYS, type Way } from './touch.ts'
import { Wait } from './wait.ts'
import { Waiting, type Someone } from './waiting.ts'

const FOLDS = await readFolds(readFileSync(new URL('../body/data/folds-2.bin', import.meta.url)))
const DATA = await readSkin(readFileSync(new URL('../body/data/person-2.bin', import.meta.url)))
const bodyOf = (person: Person) => {
  const asked = targets(person), body = solve(person, asked)
  return { rest: restJoints(learnedMeasures(person, asked, body)), skin: learnedSkin(DATA, body), scale: body.scale }
}
const deg = Math.PI / 180, SIDES = ['l', 'r'] as const
const touching = ({ life }: Someone) => Math.max(...SIDES.flatMap((s) => WAYS.map((w) => life!['moment'].hold[s][w])))
const spread = (v: number[]) => Math.max(...v) - Math.min(...v)
const [first] = cast(0), { rest, skin, scale } = bodyOf(first.person), FIT = fit(rest, skinOf(skin, rest, FOLDS, scale))

test.each([0, 1, 2])('group %i lives with loose arms until its hands are known', (number) => {
  const waiting = new Waiting(cast(number), true, undefined, undefined, here)
  for (const p of waiting.people) p.life!.loose()
  const seen = waiting.people.map(() => ({ hips: [] as number[], head: [] as number[], breath: [] as number[], elbow: 0, touching: 0 }))
  for (let i = 0; i < 50 * 60; i++) {
    waiting.step()
    waiting.people.forEach((p, k) => {
      seen[k].touching = Math.max(seen[k].touching, touching(p))
      const { l, r } = p.frame.angles
      // nor does an arm go up on its own to where a hand would lie
      seen[k].elbow = Math.max(seen[k].elbow, l!.arm!.elbow!, r!.arm!.elbow!)
      seen[k].hips.push(p.frame.com[0])
      seen[k].head.push((p.frame.angles.neck?.twist ?? 0) + (p.frame.angles.head?.twist ?? 0))
      seen[k].breath.push(p.frame.breath)
    })
  }
  for (const { hips, head, breath, elbow, touching } of seen) {
    expect(touching).toBe(0)
    expect(elbow).toBeLessThan(70 * deg)
    expect(spread(hips)).toBeGreaterThan(0.01)
    expect(spread(head)).toBeGreaterThan(5 * deg)
    expect(spread(breath)).toBeGreaterThan(0.5)
  }
}, 180_000)

test('whoever gets their hands first rests them first, without a jump', () => {
  const waiting = new Waiting(cast(0), true, undefined, undefined, here)
  for (const p of waiting.people) p.life!.loose()
  for (let i = 0; i < 10 * 60; i++) waiting.step()
  const [a, b, c] = waiting.people, elbow = () => SIDES.map((s) => a.frame.angles[s]!.arm!.elbow!)
  let last = elbow(), most = 0, rested = 0, others = 0
  a.life!.hands(FIT)
  for (let i = 0; i < 90 * 60; i++) {
    waiting.step()
    const now = elbow()
    most = Math.max(most, ...now.map((v, k) => Math.abs(v - last[k])))
    last = now
    rested = Math.max(rested, touching(a))
    others = Math.max(others, touching(b), touching(c))
  }
  expect(others).toBe(0)
  expect(rested).toBeGreaterThan(0.99)
  // an arm let go turns at most 3.6 radians a second
  expect(most).toBeLessThan(3.7 / 60)
}, 180_000)

const HOLDS: Record<string, [Way, Way]> = { hip: ['hip', 'hip'], face: ['face', 'cross'] }
/** millimetres that a hand goes in a sixtieth of a second at most: at rest, and on its way, where recorded hands go up to 1.6 m/s; and of a fist that a digit closes meanwhile, a whole one in a fifth of a second */
const STILL = 2, WENT = 30, CLOSED = 1 / 12
/** seconds that hands come after their time, together: one waits for the other arm for a second, and no hand may stand beside its place for good */
const LATE = 2.5

test.each(Object.entries(HOLDS))('%s: what is learned of a body while its hands rest moves them no faster than hands move', (_, [left, right]) => {
  // what was known before is of somebody with more fat
  const fat = bodyOf({ ...first.person, fat: first.person.fat + 0.08 }), before = fit(fat.rest, skinOf(fat.skin, fat.rest, FOLDS, fat.scale))
  const own = Wait.prototype as unknown as { hanging: boolean; way(side: 'l' | 'r'): string }, { way } = own
  own.way = function (side) {
    return this.hanging ? '' : side === 'l' ? left : right
  }
  try {
    const waiting = new Waiting([first], true, undefined, [before], here), [p] = waiting.people
    const now = () => {
      const { position, rotation } = p.frame.world, { l, r } = p.frame.angles, from = (n: string, on: string) => less(position[bone(n)], position[bone(on)]), on = (n: string, on: string) => rotate(inverse(rotation[bone(on)]), from(n, on))
      const at = SIDES.flatMap((s) => [`hand_${s}`, `middle_03_${s}`].map((n) => from(n, 'spine_03')))
      return {
        at,
        // the fingers at the chin go along with the head, and the wrist goes round them; the hand under the elbow goes with that arm
        held: left === 'face' ? [on('middle_03_l', 'head'), on('hand_r', 'upperarm_l'), on('middle_03_r', 'upperarm_l')] : at,
        closed: [l!.arm!, r!.arm!].flatMap((arm) => DIGITS.map((d) => (arm.fist ?? 0) + (arm[d] ?? 0))),
      }
    }
    // a hand is on its way until it is there, however late that is after its time: one that goes under an elbow may wait beside it for the other arm
    let rested = 60, late = 0
    const rests = () => {
      const due = touching(p) === 1 && !p.life!['wait'].moving, there = p.life!['touch']!['put'].every((share) => share === 1)
      if (due && !there) late++
      return (rested = due && there ? rested + 1 : 0) > 60
    }
    for (let i = 0; i < 4 * 60; i++) waiting.step()
    const seen = { still: 0, went: 0, closed: 0 }
    let was = now(), resting = rests(), hung = 0, back = 0
    expect(resting).toBe(true)
    for (let i = 0; i < 40 * 60 && back < 3 * 60; i++) {
      if (i === 60) p.life!.hands(FIT)
      waiting.step()
      const is = now(), still = rests(), step = (of: 'at' | 'held') => Math.max(...is[of].map((v, k) => long(less(v, was[of][k])) * 1000))
      if (still && resting) seen.still = Math.max(seen.still, step('held'))
      else seen.went = Math.max(seen.went, step('at'))
      seen.closed = Math.max(seen.closed, ...is.closed.map((v, k) => Math.abs(v - was.closed[k])))
      if (i > 60 && !p.life!['wait'].holding) hung++
      if (hung && still) back++
      ;(was = is), (resting = still)
    }
    console.log(left, JSON.stringify(seen, (_, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v)), 'hung', hung, 'late', (late / 60).toFixed(2), 's')
    expect(back).toBeGreaterThan(0)
    expect(late / 60).toBeLessThan(LATE)
    expect(seen.still).toBeLessThan(STILL)
    expect(seen.went).toBeLessThan(WENT)
    expect(seen.closed).toBeLessThan(CLOSED)
  } finally {
    own.way = way
  }
}, 240_000)

/** seconds that a hand may be held out towards a place it does not get to, before both come down: a second and a half, and until the one below is out of the way */
const CAUGHT = 2.4

test('hands come down when one of them does not get to where it should rest', () => {
  // the chin is half a metre further away than any hand of this body reaches
  const pins = FIT.pins!, { chin } = pins, far = { ...FIT, pins: { ...pins, chin: { ...chin, at: [chin.at[0], chin.at[1], chin.at[2] + 0.5] as typeof chin.at } } }, own = Wait.prototype as unknown as { way(side: 'l' | 'r'): string; hang(): void }, { way, hang } = own
  let called = false
  own.way = (side) => (called ? '' : HOLDS.face[side === 'l' ? 0 : 1])
  own.hang = function () {
    called = true
    hang.call(this)
  }
  try {
    const waiting = new Waiting([first], true, undefined, [far], here), [p] = waiting.people
    let held = 0
    for (let i = 0; i < 6 * 60; i++) {
      waiting.step()
      if (p.life!['moment'].hold.l.face === 1) held++
    }
    console.log('held out for', (held / 60).toFixed(2), 's')
    expect(held).toBeGreaterThan(60)
    expect(held / 60).toBeLessThan(CAUGHT)
    expect(touching(p)).toBe(0)
  } finally {
    Object.assign(own, { way, hang })
  }
}, 120_000)

/** seconds after which both hands rest, one at the chin and one under that elbow, whichever way their arms hung */
const THERE = 2.5

/** Who turned round for a ball, in which tick and to where it went, for how long they have stood since, and the hand for the chin: with each of these a hand that hung beside or behind the hips was caught behind the body. */
test.each([
  [2, 79, [-0.721, -0.594], 3.089, 'r'],
  [2, 49, [0.744, -0.395], 3.708, 'r'],
] as const)('person %i turns in tick %i to a ball at %j, and %f s later the hands find their way to the chin and the elbow: %s', (who, tick, [x, z], stood, side) => {
  const own = Wait.prototype as unknown as { way(s: 'l' | 'r'): string; begin(): void; anywhere(): void }, { way, begin, anywhere } = own
  const { kept } = unpack(readFileSync(new URL('./data/fits-1.bin', import.meta.url)))
  let goes = false
  own.way = (s) => (!goes ? '' : s === side ? 'face' : 'cross')
  own.anywhere = () => {}
  own.begin = function () {
    begin.call(Object.assign(this, { hanging: true, rest: 'hang' }))
  }
  try {
    const waiting = new Waiting([cast(0)[who]], true, undefined, [kept[who].fit], here), [p] = waiting.people, life = p.life!
    let turned = false, still = 0, gone = 0
    for (let i = 0; i < 20 * 60 && (!gone || Math.min(...life['touch']!['put']) < 1); i++) {
      if (i === tick) waiting.roll(x, z)
      if (goes) gone++
      else if (still >= stood * 60) goes = true
      waiting.step()
      if (p.frame.state !== 'stand') turned = true
      still = turned && p.frame.state === 'stand' && !life['attend'].turning ? still + 1 : 0
    }
    console.log('there after', (gone / 60).toFixed(2), 's')
    expect(gone).toBeGreaterThan(60)
    expect(gone / 60).toBeLessThan(THERE)
  } finally {
    Object.assign(own, { way, begin, anywhere })
  }
}, 120_000)

test('a fit comes back from the file as it went in', () => {
  // as Node reads a file: a view into memory that others use too
  const mark = markOf(skin), file = pack('v', [{ key: 'a', mark, fit: FIT }]), [back] = unpack(Buffer.concat([Buffer.alloc(4), file]).subarray(4)).kept
  expect(back.key).toBe('a')
  expect(same(back.mark, mark)).toBe(true)
  const flat = (v: unknown): number[] => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : [])
  const were = flat(FIT), are = flat(back.fit)
  expect(are.length).toBe(were.length)
  expect(Math.max(...are.map((v, i) => Math.abs(v - were[i])))).toBeLessThan(1e-5)
})

test('a fit of another body or other clothes is told apart, another engine is not', () => {
  const mark = markOf(skin), clothes = { shirt: skin, trousers: skin }
  expect(same(mark, markOf({ positions: skin.positions.map((v) => v + 1e-6) }))).toBe(true)
  expect(same(mark, markOf(bodyOf({ ...first.person, height: first.person.height + 0.01 }).skin))).toBe(false)
  expect(same(mark, markOf(bodyOf({ ...first.person, fat: first.person.fat + 0.02 }).skin))).toBe(false)
  expect(same(mark, markOf(skin, clothes))).toBe(false)
  expect(same(markOf(skin, clothes), markOf(skin, { ...clothes, shirt: { positions: skin.positions.map((v) => v * 1.01) } }))).toBe(false)
})

test('the fits that come with the page are of its people and of the code as it is: else run node tools/life-fits.ts', () => {
  const file = unpack(readFileSync(new URL('./data/fits-1.bin', import.meta.url)))
  expect(file.version).toBe(version())
  expect(file.kept.map((k) => k.key)).toEqual(cast(0).map(({ person }) => keyOf(person, true)))
  // bodies with the neck that the page gives them: a mark that is off has every visitor work the hands out again
  expect(file.kept.map((k, i) => { const { body, outfit } = shaped(cast(0)[i].person); return same(k.mark, markOf(body, outfit)) })).toEqual([true, true, true])
})
