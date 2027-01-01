/**
 * How far a hand that rests on something slides over it: node tools/life-slip.ts [hip|face] [group] [seconds], everybody kept in that hold,
 * or node tools/life-slip.ts lived <group> <seconds>, hands on the hip as people wait, nothing kept: each time one has come to rest there, until it leaves.
 * When the hand has come to rest, the place nearest to its palm of what it lies on, clothes or bare skin, is remembered, and the palm is followed as seen from there.
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { forward, type World } from '../src/body/pose.ts'
import { inverse, rotate } from '../src/body/quat.ts'
import { bone } from '../src/body/skeleton.ts'
import { cast } from '../src/life/cast.ts'
import { unpack } from '../src/life/kept.ts'
import { strongest } from '../src/life/shape.ts'
import { clothedSkin, type Skin } from '../src/life/skin.ts'
import type { Fit } from '../src/life/touch.ts'
import { free, type Hold, type Way } from '../src/life/touch.ts'
import { Wait } from '../src/life/wait.ts'
import { Waiting } from '../src/life/waiting.ts'
import { here } from '../src/motion/analyse.ts'
import type { Vec3 } from '../src/person/vec.ts'
import { fitted, onPage } from './life-clay.ts'
import { FOLDS, type Figure } from './preview/subjects/learned.ts'
import { outfitOf } from './worn.ts'

const both = (way: Way): Pick<Hold, 'l' | 'r'> => ({ l: { ...free(), [way]: 1 }, r: { ...free(), [way]: 1 } })
/** Every hold in which a hand rests on the body, kept for as long as somebody looks. */
export const HOLDS: Record<string, Pick<Hold, 'l' | 'r'>> = { hip: both('hip'), face: { l: { ...free(), face: 1 }, r: { ...free(), cross: 1 } } }
/** seconds before a hand has surely come to rest, and between two looks */
const SETTLED = 5, LOOK = 0.1
/** points that make a place */
const PATCH = 12

/** Does something with everybody held in one hold; `over` is the arm on top, for everybody the same or each their own. */
export function held<T>(name: string, act: () => T, over: 'l' | 'r' | undefined = name === 'face' ? 'l' : undefined): T {
  const step = Wait.prototype.step
  Wait.prototype.step = function (...given) {
    const moment = step.apply(this, given)
    return { ...moment, hold: { ...HOLDS[name], over: over ?? moment.hold.over } }
  }
  try {
    return act()
  } finally {
    Wait.prototype.step = step
  }
}

const SIDES = ['l', 'r'] as const
type Side = (typeof SIDES)[number]
const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], long = (a: Vec3) => Math.hypot(...a)

/** Follows the palm of one hand from the place nearest to it. */
function follow(skin: Skin, at: World, side: Side, onto: RegExp) {
  const seen = [...new Set(skin.indices as number[])], names = strongest(skin), of = (which: RegExp) => seen.filter((v) => which.test(names[v]))
  const points = (world: World) => { const all = skin.posed(world); return (v: number): Vec3 => [all[v * 3], all[v * 3 + 1], all[v * 3 + 2]] }
  const all = points(at), others = of(onto).map((b) => [b, all(b)] as const)
  let best = { far: Infinity, a: 0, b: 0 }
  for (const a of of(new RegExp(`^(hand|thumb_01|index_01|middle_01|ring_01|pinky_01)_${side}$`))) {
    const p = all(a)
    for (const [b, q] of others) {
      const far = long(less(p, q))
      if (far < best.far) best = { far, a, b }
    }
  }
  // a patch, not one point of it: a fold may pass under a hand that stays
  const from = all(best.a), patch = others.map(([b, q]) => [long(less(q, from)), b]).sort((a, b) => a[0] - b[0]).slice(0, PATCH).map(([, b]) => b)
  return (world: World): Vec3 => {
    const now = points(world), middle = patch.map(now).reduce<Vec3>((s, p) => [s[0] + p[0] / PATCH, s[1] + p[1] / PATCH, s[2] + p[2] / PATCH], [0, 0, 0])
    // from the place it lies on, as the bone there is turned
    return rotate(inverse(world.rotation[bone(names[best.b])]), less(now(best.a), middle))
  }
}

/** How the hands of a group lie on them: the page's own people have theirs in the file, others are worked out. */
const handsOf = (group: number, figures: Figure[]): Fit[] => (group ? figures.map((f) => fitted(f, outfitOf(f))) : unpack(readFileSync(new URL('../src/life/data/fits-1.bin', import.meta.url))).kept.map((k) => k.fit))

/** Millimetres that each resting hand slides at most within any second, and in all, and when the first was. */
export function slips(name: string, group: number, seconds: number, given?: Fit[]) {
  const members = cast(group), figures = members.map((m) => onPage(m.person)), skins = figures.map((f) => clothedSkin(f.joined, f.rest, FOLDS, f.body.scale, outfitOf(f)))
  const fits = given ?? handsOf(group, figures)
  return held(name, () => {
    const waiting = new Waiting(members, true, undefined, fits, here)
    for (let i = 0; i < SETTLED * 60; i++) waiting.step()
    const world = (k: number) => forward(figures[k].rest, waiting.people[k].frame.pose)
    const hands = members.flatMap((m, k) => SIDES.filter((s) => name !== 'face' || s === 'r').map((side) => {
      const other = side === 'l' ? 'r' : 'l', arm = `(upperarm|lowerarm|hand).*_${other}`, trunk = '(pelvis|spine|hip_half|thigh)'
      return { who: `${m.id} ${name} ${side}`, k, seen: follow(skins[k], world(k), side, new RegExp(`^(${name === 'hip' ? trunk : arm})`)), path: [] as Vec3[] }
    }))
    for (let i = 0; i < seconds * 60; i++) {
      if (i % (LOOK * 60) === 0) for (const h of hands) h.path.push(h.seen(world(h.k)))
      waiting.step()
    }
    return hands.map(({ who, path }) => {
      const looks = Math.round(1 / LOOK)
      let within = 0, when = 0, all = 0
      path.forEach((p, i) => {
        for (let j = Math.max(0, i - looks); j < i; j++) {
          const far = long(less(p, path[j])) * 1000
          if (far > within) (within = far), (when = SETTLED + i * LOOK)
        }
        all = Math.max(all, long(less(p, path[0])) * 1000)
      })
      return { who, within, when, all, path }
    })
  })
}

/** The same of hands on the hip as people live: how long they lie there, how long they slide further than `limit` within a second, and the most that any does. */
export function lived(group: number, seconds: number, limit: number) {
  const members = cast(group), figures = members.map((m) => onPage(m.person)), skins = figures.map((f) => clothedSkin(f.joined, f.rest, FOLDS, f.body.scale, outfitOf(f)))
  const fits = handsOf(group, figures)
  const asked = new Map<Wait, Pick<Hold, 'l' | 'r'>>(), step = Wait.prototype.step
  const hands = members.flatMap((m, k) => SIDES.map((side) => ({ who: `${m.id} ${side}`, k, side, since: 0, seen: undefined as ReturnType<typeof follow> | undefined, path: [] as Vec3[], rests: 0, lies: 0, over: 0, within: 0, when: 0 })))
  Wait.prototype.step = function (...given) {
    const moment = step.apply(this, given)
    asked.set(this, moment.hold)
    return moment
  }
  try {
    const waiting = new Waiting(members, true, undefined, fits, here), order = [...asked.keys()]
    for (let i = 0; i < seconds * 60; i++) {
      waiting.step()
      for (const h of hands) {
        if (asked.get(order[h.k])![h.side].hip < 1) {
          Object.assign(h, { since: i, seen: undefined, path: [] })
          continue
        }
        if (i - h.since < 60 || i % (LOOK * 60)) continue
        const world = forward(figures[h.k].rest, waiting.people[h.k].frame.pose)
        if (!h.seen) (h.seen = follow(skins[h.k], world, h.side, /^(pelvis|spine|hip_half|thigh)/)), h.rests++
        const p = h.seen(world), far = Math.max(0, ...h.path.map((q) => long(less(p, q)) * 1000))
        h.path = [...h.path, p].slice(-Math.round(1 / LOOK))
        h.lies += LOOK
        if (far > limit) h.over += LOOK
        if (far > h.within) (h.within = far), (h.when = i / 60)
      }
    }
  } finally {
    Wait.prototype.step = step
  }
  return hands
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, group = '0', seconds = '20'] = process.argv.slice(2)
  if (name === 'lived') for (const h of lived(+group, +seconds, 9)) console.log([group, h.who, `${h.rests} rests`, `${h.lies.toFixed(1)} s`, `over 9 mm for ${h.over.toFixed(1)} s`, `${h.within.toFixed(1)} mm in a second at ${h.when.toFixed(1)} s`].join('\t'))
  else for (const way of name ? [name] : Object.keys(HOLDS)) for (const { who, within, when, all } of slips(way, +group, +seconds)) console.log(who.padEnd(12), `${within.toFixed(1)} mm in a second, at ${when.toFixed(1)} s; ${all.toFixed(1)} mm in all`)
}
