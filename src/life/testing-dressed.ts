/** What is asked of dressed people whose hands rest: how deep hands and forearms go into the clothes and the other arm while a hold is kept, as it is taken up and as it is let go. */
import { expect, test } from 'vitest'
import { PEOPLE } from '../../tools/clothes/clay.ts'
import { clothGap } from '../../tools/cloth-gap.ts'
import { fitted, onPage } from '../../tools/life-clay.ts'
import { FOLDS } from '../../tools/preview/subjects/learned.ts'
import { forward } from '../body/pose.ts'
import { outfitOf, wear } from '../../tools/worn.ts'
import { fromQuery } from '../person/url.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { measured } from './shape.ts'
import { clothedSkin } from './skin.ts'
import { looks } from './testing-looks.ts'
import { free, type Hold, type Way } from './touch.ts'
import { Wait } from './wait.ts'
import { Waiting } from './waiting.ts'

/** millimetres that skin gives way without anybody seeing it */
const LIMIT = 5
/** millimetres from the cloth up to which a part of a resting hand still looks as if it lay on it */
const LOOSE = 8

const BODIES = ['lean', 'average', 'heavy'] as const
const both = (way: Way): Pick<Hold, 'l' | 'r'> => ({ l: { ...free(), [way]: 1 }, r: { ...free(), [way]: 1 } })
const HOLDS = { hip: both('hip'), face: { l: { ...free(), face: 1 }, r: { ...free(), cross: 1 } } }

/** Every hold kept for six seconds by a lean, an average and a heavy person, and that a hand on the hip lies there with its palm. */
export function kept() {
  const members = cast(0).map((m, i) => ({ ...m, person: fromQuery(PEOPLE[BODIES[i]]) }))
  const people = members.map((m) => {
    const body = onPage(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03), rest: body.rest, near: measured(clothedSkin(body.joined, body.rest, FOLDS, body.body.scale, outfit)) }
  })
  test.each(Object.entries(HOLDS))('%s: nothing goes deeper than skin gives way, and a hand on the hip lies on it', (way, hold) => {
    const step = Wait.prototype.step, deepest: Record<string, number> = {}, loosest: Record<string, number> = {}
    Wait.prototype.step = function (...given) {
      const moment = step.apply(this, given)
      return { ...moment, hold: { ...hold, over: way === 'face' ? 'l' : moment.hold.over } }
    }
    try {
      const waiting = new Waiting(members, true, undefined, people.map((p) => p.fit), here)
      for (let i = 0; i < 660; i++) {
        waiting.step()
        if (i < 300 || i % 30) continue
        waiting.people.forEach(({ frame }, k) => {
          // the heel of the hand, the knuckles and every fingertip: a palm in the air touches with its fingertips alone
          if (way === 'hip') for (const side of ['l', 'r'] as const) {
            const { quarters: [a, b, c, d], ends } = people[k].near(forward(people[k].rest, frame.pose), side)
            for (const [what, gap] of Object.entries({ heel: Math.min(a, b), knuckles: Math.min(c, d), fingers: Math.max(...ends.slice(1)) })) loosest[`${BODIES[k]} ${side} ${what}`] = Math.max(loosest[`${BODIES[k]} ${side} ${what}`] ?? 0, gap * 1000)
          }
          for (const { hand, fore } of people[k].gap(people[k].put(frame.pose))) for (const [what, gap] of [['hand', hand], ['forearm', fore]] as const) {
            const name = `${BODIES[k]} ${way} ${what}`
            deepest[name] = Math.max(deepest[name] ?? 0, -gap)
          }
        })
      }
    } finally {
      Wait.prototype.step = step
    }
    console.log(way, JSON.stringify({ deepest, loosest }, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)))
    expect(Object.entries(deepest).filter(([, deep]) => deep > LIMIT)).toEqual([])
    expect(Object.entries(loosest).filter(([, gap]) => gap > LOOSE)).toEqual([])
  }, 240_000)
}

/** Holds that people take up by themselves, while they wait or in the middle of a turn. */
export const arrives = (when: string, group: number, turns: number, from: number, to: number) => test(`a hand that arrives ${when} is in nothing once it is there`, () => {
  const members = cast(group), people = members.map((m) => {
    const body = onPage(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03) }
  })
  const waiting = new Waiting(members, true, undefined, people.map((p) => p.fit), here), deepest: Record<string, number> = {}
  const step = Wait.prototype.step, holds = new Map<Wait, Hold>()
  Wait.prototype.step = function (...given) {
    const moment = step.apply(this, given)
    holds.set(this, moment.hold)
    return moment
  }
  try {
    for (let i = 0; i < to * 60; i++) {
      if (turns && i === turns) waiting.roll(-1.2, -1.5)
      waiting.step()
      if (i < from * 60) continue
      const now = [...holds.values()]
      waiting.people.forEach(({ frame }, k) => {
        const rests = (['l', 'r'] as const).map((side) => Object.entries(now[k][side]).find(([, share]) => share === 1)?.[0])
        // both, since each is what the other may be in
        const key = `${k} ${rests}`, still = rests.some(Boolean) && (['l', 'r'] as const).every((side) => Object.values(now[k][side]).every((share) => share === 0 || share === 1))
        if (!still || i % 6) return
        people[k].gap(people[k].put(frame.pose)).forEach(({ hand, fore }) => (deepest[key] = Math.max(deepest[key] ?? 0, -hand, -fore)))
      })
    }
  } finally {
    Wait.prototype.step = step
  }
  console.log('arrives', group, JSON.stringify(deepest, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)))
  expect(Object.keys(deepest).length).toBeGreaterThan(0)
  expect(Object.entries(deepest).filter(([, deep]) => deep > LIMIT)).toEqual([])
}, 900_000)

/** The first seconds on screen, after some that nobody saw and in which only the last had hands. */
export const firstSeen = (group: number) => test(`the people of group ${group} are in nothing when they are first seen, and come much sooner than by living all of it`, () => {
  const members = cast(group), people = members.map((m) => {
    const body = onPage(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03) }
  })
  const begin = () => new Waiting(members, true, undefined, people.map((p) => p.fit), here), waiting = begin(), all = begin()
  const short = looks(() => waiting.pass(6)), long = looks(() => { for (let i = 0; i < 360; i++) all.step() })
  const deepest = members.map(() => 0)
  for (let i = 0; i <= 120; i++) {
    if (i % (i < 30 ? 3 : 15) === 0) waiting.people.forEach(({ frame }, k) => people[k].gap(people[k].put(frame.pose)).forEach(({ hand, fore }) => (deepest[k] = Math.max(deepest[k], -hand, -fore))))
    waiting.step()
  }
  console.log('first seen', group, deepest.map((v) => v.toFixed(1)).join(' '), 'mm; arms looked at', short, 'times of', long)
  expect(waiting.time).toBeCloseTo(all.time + 121 / 60, 6)
  expect(deepest.filter((deep) => deep > LIMIT)).toEqual([])
  expect(short / long).toBeLessThan(0.4)
}, 480_000)

/** millimetres and seconds that an arm may be in cloth, skin or the other arm on its way */
const PASSING = 15, BRIEFLY = 0.35
/**
 * Who goes past that and is accepted all the same, by name: the millimetres and seconds measured, with the next higher round number as their limit.
 * Face 101 a: as the hand leaves the chin, that forearm is up to 9.6 mm in the shirt, for 0.63 s on a Mac and 0.67 s on the Linux machines of the checks. In pictures of eight moments of it, from the front and the side, near and as far as the page is, nobody finds it: sheet `face-101-P.png` of the pull request that wrote this.
 */
const ACCEPTED: Record<string, { deep: number; seconds: number }> = { 'face 101 a': { deep: 10, seconds: 0.7 } }
/** seconds with arms that hang, in which every hand has arrived, after which they come down again and in which they have */
const HANGING = 3, ARRIVED = 2.4, DOWN = 2

/** The people of a group, 0 being the page, go from hanging arms to a hold and back. `from`: the second in which they begin. `leaves`: millimetres that an arm may be in something as it is let go. */
export const takenUp = (way: keyof typeof HOLDS, group = 0, from = HANGING, leaves = PASSING) => test(`${way}: the people of group ${group} take it up from hanging arms and let it go, round the body and each other`, () => {
  const hold = HOLDS[way], until = from + ARRIVED + 0.6
  const own = Wait.prototype as unknown as { way(side: 'l' | 'r', ahead: number): string; begin(): void; anywhere(): void }, { way: asked, begin, anywhere } = own
  let now = 0
  own.way = function (side) {
    return now < from || now > until ? '' : Object.entries(hold[side]).find(([, share]) => share)![0]
  }
  own.begin = function () {
    begin.call(Object.assign(this, { hanging: true, rest: 'hang' }))
    // the arm of a hand at the chin is over the one that props it
    if (way === 'face') (this as unknown as { hold: Hold }).hold.over = 'l'
  }
  own.anywhere = () => {}
  const members = cast(group), people = members.map((m) => {
    const body = onPage(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03) }
  })
  const seen = members.map(() => ({ passing: 0, seconds: 0, there: 0, leaving: 0, left: 0 })), EVERY = 2
  try {
    const waiting = new Waiting(members, true, undefined, people.map((p) => p.fit), here)
    for (let i = 0; i < (until + DOWN) * 60; i++) {
      now = i / 60
      waiting.step()
      if (now < from || i % EVERY) continue
      waiting.people.forEach(({ frame }, k) => {
        const deep = Math.max(...people[k].gap(people[k].put(frame.pose)).flatMap(({ hand, fore }) => [-hand, -fore])), was = seen[k]
        if (now > until) {
          was.leaving = Math.max(was.leaving, deep)
          if (deep > LIMIT) was.left += EVERY / 60
          return
        }
        was.passing = Math.max(was.passing, deep)
        if (deep > LIMIT) was.seconds += EVERY / 60
        if (now > from + ARRIVED) was.there = Math.max(was.there, deep)
      })
    }
  } finally {
    Object.assign(own, { way: asked, begin, anywhere })
  }
  console.log('takes up', way, group, JSON.stringify(seen, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)))
  const over = seen.map((s, k) => ({ who: `${way} ${group} ${'abc'[k]}`, ...s })).filter(({ who, passing, seconds, there, leaving, left }) => {
    const but = ACCEPTED[who]
    return passing > PASSING || leaving > (but?.deep ?? leaves) || seconds > BRIEFLY || left > (but?.seconds ?? BRIEFLY) || there > LIMIT
  })
  expect(over).toEqual([])
}, 900_000)
