/**
 * Somebody who took something light with one hand walks four steps with it, stops, stands and lays it down. Written from what the dressed films
 * showed: the thing sank ahead of the open hand; it turned inside the closed hand, and the fingers went into it; the whole body tipped
 * over the toes before a foot left; and the arm was held out to the side for a second before the body went down. Later films showed a woman
 * of 75 who went down and came up again in one second, with the elbow of her free arm pushed up over her back.
 */
import { describe, expect, test } from 'vitest'
import { inverse, mul, rotate, ry, type Quat } from '../../body/quat.ts'
import { bone, BONES } from '../../body/skeleton.ts'
import { createPerson } from '../../human/fields.ts'
import { measure } from '../../person/measure.ts'
import type { Vec3 } from '../../person/vec.ts'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { known } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import { createRig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'

const FPS = 60, deg = Math.PI / 180, SIDES = ['l', 'r'] as const, TIN: Vec3 = [0.08, 0.12, 0.08]
/** the people of the films, a tall one and a heavy one */
const WHO = {
  man: { seed: 1, sex: 'male', age: 30, height: 1.78, weight: 74 }, small: { seed: 12, sex: 'female', age: 25, height: 1.5, weight: 47 }, old: { seed: 5, sex: 'female', age: 75, height: 1.6, weight: 70 },
  tall: { seed: 21, sex: 'male', age: 35, height: 2, weight: 88 }, heavy: { seed: 14, sex: 'male', age: 45, height: 1.72, weight: 104 },
} as const
type Name = keyof typeof WHO
interface Now { frame: Frame; at: Vec3; turn: Quat; /** the front of the soles that are on the floor ahead of the middle of the body, metres */ toes: number; /** how far out the arm with the thing hangs, degrees */ out: number; hips: number }
interface Film { own: ReturnType<typeof createPerson>; now: Now[]; walk: number; down: number }
const at = (f: Frame, n: string) => f.world.position[bone(n)]
const films = new Map<string, Film>()
function film(name: Name, side: 'l' | 'r' = 'r'): Film {
  const had = films.get(name + side)
  if (had) return had
  const own = createPerson(WHO[name]), rig = createRig(measure(own)), m = new People(rig, own, known, drawOf(own.seed)), thing: Thing = { size: TIN, mass: 2, at: [0, 0, 0], yaw: 0, roll: 0 }, now: Now[] = []
  const step = () => {
    const frame = m.advance(1 / FPS), soles = m.soles(), s = Math.sin(frame.heading), c = Math.cos(frame.heading), ahead = (v: Vec3) => (v[0] - frame.com[0]) * s + (v[2] - frame.com[2]) * c
    const a = at(frame, `upperarm_${side}`), h = at(frame, `hand_${side}`), aside = ((h[0] - a[0]) * c - (h[2] - a[2]) * s) * (side === 'l' ? 1 : -1)
    now.push({ frame, at: [...thing.at], turn: thing.turn ?? ry(thing.yaw), toes: Math.max(...SIDES.filter((k) => frame.contact[k]).map((k) => ahead(soles[k].toe))), out: Math.atan2(aside, a[1] - h[1]) / deg, hips: at(frame, 'pelvis')[1] })
  }
  const until = (is: () => boolean) => { for (let i = 0; i < 15 * FPS && !is(); i++) step() }, go = (s: number) => { for (let i = 0; i < s * FPS; i++) step() }
  m.advance(1 / FPS)
  m.prepare('pick', thing, side)
  m.act()
  go(6)
  const walk = now.length
  m.command({ action: 'walk' })
  let steps = 0, was = { ...m.current.contact }
  until(() => { const { contact } = m.current; for (const s of SIDES) if (contact[s] && !was[s]) steps++; was = { ...contact }; return steps >= 4 })
  m.command({ action: 'stop' })
  until(() => m.current.state === 'stand')
  go(0.5)
  const down = now.length
  m.putDown()
  go(7)
  const out = { own, now, walk, down }
  films.set(name + side, out)
  return out
}
const angle = (a: Quat, b: Quat) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, v, k) => sum + v * b[k], 0))))) / deg
/** from the first tick it is off the floor to the last */
const aloft = ({ now }: Film) => { const up = now.findIndex((n) => n.at[1] > TIN[1] / 2 + 0.001); return [up, now.findIndex((n, i) => i > up && n.at[1] < TIN[1] / 2 + 0.0005)] as const }

const CASES: [Name, 'l' | 'r'][] = [...(Object.keys(WHO) as Name[]).map((n) => [n, 'r'] as [Name, 'r']), ['man', 'l'], ['old', 'l']]
describe.each(CASES)('%s with something in one hand, %s', (name, side) => {
  test('it goes with the hand from where it is taken to where it lies: neither away from it nor round in it', () => {
    const f = film(name, side), [up, lies] = aloft(f), hand = bone(`hand_${side}`)
    expect(lies).toBeGreaterThan(f.down)
    const has = f.now.slice(up, lies).map(({ frame: { world }, at: p, turn }) => { const q = inverse(world.rotation[hand]); return { off: rotate(q, p.map((v, k) => v - world.position[hand][k]) as Vec3), turn: mul(q, turn) } }), held = has[f.walk - up]
    expect(Math.max(...has.map(({ off }) => 1000 * Math.hypot(...off.map((v, k) => v - held.off[k]))))).toBeLessThan(5)
    expect(Math.max(...has.map(({ turn }) => angle(turn, held.turn)))).toBeLessThan(5)
  })
  test('no corner of it goes into the floor', () => {
    const f = film(name, side)
    for (const { at: p, turn } of f.now.slice(0, -1)) {
      const low = [0, 1, 2].reduce((sum, k) => { const e: Vec3 = [0, 0, 0]; e[k] = TIN[k] / 2; return sum + Math.abs(rotate(turn, e)[1]) }, 0)
      expect(p[1] - low).toBeGreaterThan(-0.002)
    }
  })
  test('nobody tips over their own toes with both feet down', () => {
    const { now } = film(name, side)
    for (const n of now) if (n.frame.contact.l && n.frame.contact.r) expect(n.toes).toBeGreaterThan(0.03)
  })
  test('the arm goes out as the body goes down, not before', () => {
    const { now, down } = film(name, side), stood = now[down - 1], some = now.slice(down, down + 3 * FPS), goes = some.findIndex((n) => n.hips < stood.hips - 0.03 || n.frame.contact.l !== n.frame.contact.r)
    expect(goes).toBeGreaterThan(0)
    expect(Math.max(...some.slice(0, goes).map((n) => n.out)) - stood.out).toBeLessThan(5)
  })
})

/** from when the shoulders leave their height to when they are back, 3 cm short of it, seconds; and how high the elbow of the free arm comes over its shoulder with both feet down, metres */
const bows = (name: Name) => { const { now, walk, down } = film(name); return ([[0, walk], [down, now.length]] as const).map(([from, to]) => {
  const some = now.slice(from, to), high = some.map(({ frame }) => at(frame, 'upperarm_r')[1]), stood = Math.min(high[0], high.at(-1)!) - 0.03, first = high.findIndex((v) => v < stood), last = high.findLastIndex((v) => v < stood)
  return { took: (last - first) / FPS, elbow: Math.max(...some.filter(({ frame: { contact } }) => contact.l && contact.r).map(({ frame }) => at(frame, 'lowerarm_l')[1] - at(frame, 'upperarm_l')[1])) }
}) }
// People past 60 took 3.07 s with a spread of 1.31 to squat, reach and come back, young ones 2.49 with 0.55 (Kuo et al. 2011); some 460 old people picked something up from the floor in 2.62 s with 0.94 (docs/SOURCES.md)
test('a woman of 75 takes as long as people of her age to go down for something and come up again, and longer than a man of 30', () => {
  const [old, man] = [bows('old'), bows('man')]
  for (const { took } of old) expect(took).toBeGreaterThan(2.1), expect(took).toBeLessThan(3.6)
  for (const { took } of man) expect(took).toBeGreaterThan(1.9), expect(took).toBeLessThan(3.05)
  expect(old[0].took + old[1].took).toBeGreaterThan(man[0].took + man[1].took)
})
test('somebody heavy of 45 does not drop to it either', () => { for (const { took } of bows('heavy')) expect(took).toBeGreaterThan(1.88), expect(took).toBeLessThan(3.05) })
test.each(['old', 'heavy'] as const)('%s stoops with the elbow of the free arm under its shoulder', (name) => { for (const { elbow } of bows(name)) expect(elbow).toBeLessThan(0.005) })

// In a film the thing went through her thigh to the other side and then hung 25 degrees out for the whole walk: told in the one tick in which the hand lets its own way go
test('a woman of 75 told to walk as she comes upright with it, at whatever moment, lets it hang beside her: the arm is not thrown before the body', () => {
  const own = createPerson(WHO.old), rig = createRig(measure(own)), wrong: string[] = []
  for (let told = 244; told < 257; told++) {
    const m = new People(rig, own, known, drawOf(own.seed)), thing: Thing = { size: TIN, mass: 1, at: [0, 0, 0], yaw: 0, roll: 0 }
    m.advance(1 / FPS)
    m.prepare('pick', thing, 'r')
    m.act()
    for (let i = 0; i < told; i++) m.advance(1 / FPS)
    m.command({ action: 'walk' })
    let least = Infinity
    for (let i = 0; i < 30; i++) { const f = m.advance(1 / FPS), a = at(f, 'upperarm_r'), h = at(f, 'hand_r'); least = Math.min(least, Math.atan2((a[0] - h[0]) * Math.cos(f.heading) - (a[2] - h[2]) * Math.sin(f.heading), a[1] - h[1]) / deg) }
    if (least < 5) wrong.push(`${told}: ${least.toFixed(0)} degrees`)
  }
  expect(wrong).toEqual([])
}, 120_000)

test.each(['man', 'small', 'old'] as const)('the fingers of %s stay on it from closing to opening', (name) => {
  const f = film(name), fig = figure(f.own), { skinIndex, skinWeight } = fig.joined, [up, lies] = aloft(f)
  const skin = Array.from({ length: skinIndex.length / 4 }, (_, v) => v).filter((v) => { const w = [0, 1, 2, 3].map((k) => skinWeight[v * 4 + k]); return /^(thumb|index|middle|ring|pinky).*_r$/.test(BONES[skinIndex[v * 4 + w.indexOf(Math.max(...w))]]) })
  let deep = 0
  for (let i = up; i < lies; i += i > f.walk && i < f.down ? 20 : 5) {
    const p = fig.pose(f.now[i].frame.pose).positions, q = inverse(f.now[i].turn), o = f.now[i].at
    for (const v of skin) deep = Math.max(deep, -Math.max(...rotate(q, [0, 1, 2].map((k) => p[v * 3 + k] - o[k]) as Vec3).map((c, k) => Math.abs(c) - TIN[k] / 2)))
  }
  expect(1000 * deep).toBeLessThan(2)
}, 120_000)

test.each(Object.keys(WHO) as Name[])('%s sets off with empty hands without tipping over the toes', (name) => {
  const own = createPerson(WHO[name]), m = new People(createRig(measure(own)), own, known, drawOf(own.seed))
  for (const far of [undefined, 0.6]) {
    for (let i = 0; i < 2 * FPS; i++) m.advance(1 / FPS)
    m.command({ action: 'walk', far })
    for (let i = 0; i < 2 * FPS; i++) {
      const f = m.advance(1 / FPS), soles = m.soles(), ahead = (v: Vec3) => (v[0] - f.com[0]) * Math.sin(f.heading) + (v[2] - f.com[2]) * Math.cos(f.heading)
      if (f.contact.l && f.contact.r && i < 0.8 * FPS) expect(Math.max(ahead(soles.l.toe), ahead(soles.r.toe)), `${far}, ${i}`).toBeGreaterThan(0.03)
    }
    m.command({ action: 'stop' })
    for (let i = 0; i < 3 * FPS; i++) m.advance(1 / FPS)
  }
})
