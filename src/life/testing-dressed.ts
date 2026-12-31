/** What is asked of dressed people whose hands rest: how deep hands and forearms go into the clothes and the other arm while a hold is kept, as it is taken up and as it is let go. */
import { expect, test } from 'vitest'
import { PEOPLE } from '../../tools/clothes/clay.ts'
import { clothGap } from '../../tools/cloth-gap.ts'
import { fitted, onPage } from '../../tools/life-clay.ts'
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
}, 240_000)

/** millimetres and seconds that an arm may be in cloth, skin or the other arm on its way */
const PASSING = 15, BRIEFLY = 0.35
/** millimetres that a hand behind the back may stay off it: held by the other one, it lies there by its forearm */
const OFF = 10
/** centimetres that a wrist goes ahead of the chest at most as arms fold and come down: ahead of the shoulders it was 36 in 28 recorded ways there and 33 in 27 back; in the middle one no hand rises over the shoulders, and in none on the way down */
const AHEAD = 35
/** centimetres that it may go further ahead as arms fold than as they come down: more looks like reaching for somebody */
const REACHING = 3
/** millimetres that the lower hand may be in the arm that folds over it */
const UNDER = 3
/** degrees that an upper arm goes back from the line of the trunk at most, in 19 recorded ways behind the back */
const BACK = 43
/** seconds with arms that hang, in which every hand has arrived, after which they come down again and in which they have */
const HANGING = 3, ARRIVED = 2.4, UNTIL = HANGING + ARRIVED + 0.6, DOWN = 2

/** The heaviest of the people of a thousand groups: 142 kg. */
const HEAVIEST = { ...cast(838)[2], spot: { x: 1.6, z: -0.6, turn: 0 } }

/** Degrees that an upper arm points back from the line between neck and pelvis, as seen from the side the hips face. */
function backward({ position }: World, side: 'l' | 'r'): number {
  const from = (a: string, b: string) => less(position[bone(a)], position[bone(b)]), up = unit(from('neck_01', 'pelvis')), [x, , z] = from('thigh_l', 'thigh_r'), across: Vec3 = [-z, 0, x]
  const ahead = unit(less(across, along([0, 0, 0], up, dot(across, up)))), arm = from(`lowerarm_${side}`, `upperarm_${side}`)
  return (Math.atan2(-dot(arm, ahead), -dot(arm, up)) * 180) / Math.PI
}

/** Centimetres that the highest hand is over the lower shoulder, and that the furthest wrist is ahead of a chest that deep. */
function folding({ position }: World, chest: number): { over: number; ahead: number } {
  const at = (name: string) => position[bone(name)], sides = ['l', 'r'] as const, across = less(at('upperarm_l'), at('upperarm_r')), ahead = unit([-across[2], 0, across[0]])
  const tops = sides.flatMap((s) => [`hand_${s}`, `middle_01_${s}`, `middle_03_${s}`]).map((name) => at(name)[1])
  return {
    over: (Math.max(...tops) - Math.min(...sides.map((s) => at(`upperarm_${s}`)[1]))) * 100,
    ahead: (Math.max(...sides.map((s) => dot(less(at(`hand_${s}`), at('spine_03')), ahead))) - chest) * 100,
  }
}

/** Metres from the joint of the chest to the front of its skin. */
function chestOf({ joined: { positions, skinIndex }, rest }: ReturnType<typeof figure>): number {
  const joints = [bone('spine_02'), bone('spine_03')]
  let front = -Infinity
  for (let v = 0; v < positions.length / 3; v++) if (joints.includes(skinIndex[v * 4])) front = Math.max(front, positions[v * 3 + 2])
  return front - rest[joints[1]][2]
}

/** The people of the page go from hanging arms to a hold and back. */
export const takenUp = (way: keyof typeof HOLDS) => test(`${way}: the people of the page take it up from hanging arms and let it go, round the body and each other`, () => {
  const hold = HOLDS[way]
  const own = Wait.prototype as unknown as { way(side: 'l' | 'r', ahead: number): string; begin(): void; anywhere(): void }, { way: asked, begin, anywhere } = own
  let now = 0
  own.way = function (side) {
    return now < HANGING || now > UNTIL ? '' : Object.entries(hold[side]).find(([, share]) => share)![0]
  }
  own.begin = function () {
    begin.call(Object.assign(this, { hanging: true, rest: 'hang' }))
  }
  own.anywhere = () => {}
  const behind = way === 'behind', members = behind ? [...cast(0), HEAVIEST] : cast(0), people = members.map((m) => {
    const body = onPage(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03), rest: body.rest, chest: chestOf(body), near: behind ? measured(clothedSkin(body.joined, body.rest, FOLDS, body.body.scale, outfit)) : undefined }
  })
  const seen = members.map(() => ({ passing: 0, seconds: 0, there: 0, back: 0, off: 0, leaving: 0, left: 0, over: -99, ahead: -99, down: -99, under: 0 })), EVERY = 2
  try {
    const waiting = new Waiting(members, true, undefined, people.map((p) => p.fit), here)
    for (let i = 0; i < (UNTIL + DOWN) * 60; i++) {
      now = i / 60
      waiting.step()
      if (now < HANGING || i % EVERY) continue
      waiting.people.forEach(({ frame, life }, k) => {
        const gaps = people[k].gap(people[k].put(frame.pose)), deep = Math.max(...gaps.flatMap(({ hand, fore }) => [-hand, -fore])), was = seen[k]
        if (way === 'cross') {
          const { over, ahead } = folding(forward(people[k].rest, frame.pose), people[k].chest), below = gaps[life!['moment'].hold.over === 'l' ? 1 : 0]
          const going = now > UNTIL ? 'down' : 'ahead'
          Object.assign(was, { over: Math.max(was.over, over), [going]: Math.max(was[going], ahead), under: Math.max(was.under, -below.held) })
        }
        if (now > UNTIL) {
          was.leaving = Math.max(was.leaving, deep)
          if (deep > LIMIT) was.left += EVERY / 60
          return
        }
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
  expect(seen.filter(({ passing, seconds, there, back, off, leaving, left, over, ahead, down, under }) => Math.max(passing, leaving) > PASSING || Math.max(seconds, left) > BRIEFLY || there > LIMIT || back > BACK || off > OFF || over > 0 || down > AHEAD || ahead > Math.min(AHEAD, down + REACHING) || under > UNDER)).toEqual([])
}, 900_000)

/** The people of the page go from the chin to folded arms and back, twice. */
export const fromTheChin = (top: 'l' | 'r') => test(`from the chin (${top}) to folded arms and back: no arm goes through the other one or the shirt`, () => {
  const own = Wait.prototype as unknown as { way(side: 'l' | 'r', ahead: number): string; begin(): void; anywhere(): void }, { way: asked, begin, anywhere } = own
  // hanging, chin, folded, chin, folded, hanging
  const turns = [2, 4.5, 7, 9.5, 12, 14]
  let now = 0
  own.way = (side) => (now < turns[0] || now >= turns[4] ? '' : side === top && (now < turns[1] || (now >= turns[2] && now < turns[3])) ? 'face' : 'cross')
  own.begin = function () {
    begin.call(Object.assign(this, { hanging: true, rest: 'hang' }))
    Object.assign((this as unknown as { hold: Hold }).hold, { over: top })
  }
  own.anywhere = () => {}
  const members = cast(0), people = members.map((m) => {
    const body = onPage(m.person), outfit = outfitOf(body)
    return { fit: fitted(body, outfit), put: wear(body, outfit), gap: clothGap(body, outfit, 0.03) }
  })
  const seen = members.map(() => ({ passing: 0, seconds: 0 })), EVERY = 2
  try {
    const waiting = new Waiting(members, true, undefined, people.map((p) => p.fit), here)
    for (let i = 0; i < turns[5] * 60; i++) {
      now = i / 60
      waiting.step()
      if (now < turns[0] || i % EVERY) continue
      waiting.people.forEach(({ frame }, k) => {
        const deep = Math.max(...people[k].gap(people[k].put(frame.pose)).flatMap(({ hand, fore }) => [-hand, -fore]))
        seen[k].passing = Math.max(seen[k].passing, deep)
        if (deep > LIMIT) seen[k].seconds += EVERY / 60
      })
    }
  } finally {
    Object.assign(own, { way: asked, begin, anywhere })
  }
  console.log('chin and folded', top, JSON.stringify(seen, (_, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v)))
  expect(seen.filter(({ passing, seconds }) => passing > PASSING || seconds > BRIEFLY)).toEqual([])
}, 900_000)
