/** How deep hands and forearms go into the clothes and the other arm, on a lean, an average and a heavy person who keep a hold for six seconds, and that a hand on the hip lies there with its palm. */
import { expect, test } from 'vitest'
import { PEOPLE } from '../../tools/clothes/clay.ts'
import { clothGap } from '../../tools/cloth-gap.ts'
import { fitted } from '../../tools/life-clay.ts'
import { figure, FOLDS } from '../../tools/preview/subjects/learned.ts'
import { forward, type World } from '../body/pose.ts'
import { bone } from '../body/skeleton.ts'
import type { Vec3 } from '../person/vec.ts'
import { outfitOf, wear } from '../../tools/worn.ts'
import { fromQuery } from '../person/url.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { along, dot, less, long, measured } from './shape.ts'
import { clothedSkin } from './skin.ts'
import { free, type Hold, type Way } from './touch.ts'
import { Wait } from './wait.ts'
import { Waiting } from './waiting.ts'

/** millimetres that skin gives way without anybody seeing it */
const LIMIT = 5
/** millimetres from the cloth up to which a part of a resting hand still looks as if it lay on it */
const LOOSE = 8

const unit = (a: Vec3): Vec3 => along([0, 0, 0], a, 1 / long(a))
const BODIES = ['lean', 'average', 'heavy'] as const
const both = (way: Way): Pick<Hold, 'l' | 'r'> => ({ l: { ...free(), [way]: 1 }, r: { ...free(), [way]: 1 } })
const HOLDS = { hip: both('hip'), behind: both('behind'), cross: both('cross'), face: { l: { ...free(), face: 1 }, r: { ...free(), cross: 1 } } }

const members = cast(0).map((m, i) => ({ ...m, person: fromQuery(PEOPLE[BODIES[i]]) }))
const people = members.map((m) => {
  const body = figure(m.person), outfit = outfitOf(body)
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

// the holds above were there from the start; here people take them up while they wait, and in the middle of a turn
test.each([['while they wait', 1, 0, 20, 28], ['in a turn', 4, 60, 1, 3]] as const)('a hand that arrives %s is in nothing once it is there', (_, group, turns, from, to) => {
  const members = cast(group), people = members.map((m) => {
    const body = figure(m.person), outfit = outfitOf(body)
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
}, 240_000)

/** millimetres and seconds that an arm may be in cloth, skin or the other arm on its way */
const PASSING = 15, BRIEFLY = 0.35
/** millimetres that a hand behind the back may stay off it: held by the other one, it lies there by its forearm */
const OFF = 10
/** degrees that an upper arm goes back from the line of the trunk at most, in 19 recorded ways behind the back */
const BACK = 43
/** seconds with arms that hang, and in which every hand has arrived */
const HANGING = 3, ARRIVED = 2.4

/** The heaviest of the people of a thousand groups: 142 kg. */
const HEAVIEST = { ...cast(838)[2], spot: { x: 1.6, z: -0.6, turn: 0 } }

/** Degrees that an upper arm points back from the line between neck and pelvis, as seen from the side the hips face. */
function backward({ position }: World, side: 'l' | 'r'): number {
  const from = (a: string, b: string) => less(position[bone(a)], position[bone(b)]), up = unit(from('neck_01', 'pelvis')), [x, , z] = from('thigh_l', 'thigh_r'), across: Vec3 = [-z, 0, x]
  const ahead = unit(less(across, along([0, 0, 0], up, dot(across, up)))), arm = from(`lowerarm_${side}`, `upperarm_${side}`)
  return (Math.atan2(-dot(arm, ahead), -dot(arm, up)) * 180) / Math.PI
}

test.each(Object.entries(HOLDS))('%s: the people of the page take it up from hanging arms, round the body and each other', (way, hold) => {
  const own = Wait.prototype as unknown as { way(side: 'l' | 'r', ahead: number): string; begin(): void; anywhere(): void }, { way: asked, begin, anywhere } = own
  let now = 0
  own.way = function (side) {
    return now < HANGING ? '' : Object.entries(hold[side]).find(([, share]) => share)![0]
  }
  own.begin = function () {
    begin.call(Object.assign(this, { hanging: true, rest: 'hang' }))
  }
  own.anywhere = () => {}
  const behind = way === 'behind', members = behind ? [...cast(0), HEAVIEST] : cast(0), people = members.map((m) => {
    const body = figure(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03), rest: body.rest, near: behind ? measured(clothedSkin(body.joined, body.rest, FOLDS, body.body.scale, outfit)) : undefined }
  })
  const seen = members.map(() => ({ passing: 0, seconds: 0, there: 0, back: 0, off: 0 })), EVERY = 6
  try {
    const waiting = new Waiting(members, true, undefined, people.map((p) => p.fit), here)
    for (let i = 0; i < (HANGING + ARRIVED + 0.6) * 60; i++) {
      now = i / 60
      waiting.step()
      if (now < HANGING || i % EVERY) continue
      waiting.people.forEach(({ frame }, k) => {
        const deep = Math.max(...people[k].gap(people[k].put(frame.pose)).flatMap(({ hand, fore }) => [-hand, -fore])), was = seen[k]
        was.passing = Math.max(was.passing, deep)
        if (deep > LIMIT) was.seconds += EVERY / 60
        if (now > HANGING + ARRIVED) was.there = Math.max(was.there, deep)
        const { near, rest } = people[k]
        if (!near) return
        const world = forward(rest, frame.pose)
        was.back = Math.max(was.back, backward(world, 'l'), backward(world, 'r'))
        // one hand lies on the back and holds the other
        if (now > HANGING + ARRIVED) was.off = Math.max(was.off, Math.min(near(world, 'l').hand, near(world, 'r').hand) * 1000)
      })
    }
  } finally {
    Object.assign(own, { way: asked, begin, anywhere })
  }
  console.log('takes up', way, JSON.stringify(seen, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)))
  expect(seen.filter(({ passing, seconds, there, back, off }) => passing > PASSING || seconds > BRIEFLY || there > LIMIT || back > BACK || off > OFF)).toEqual([])
}, 480_000)
