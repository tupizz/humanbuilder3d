/**
 * Somebody picks something light up with one hand, walks with it, stops and puts it down. Written before the movement was, from what could
 * go wrong: a thing that falls behind, hangs beside the hand, goes into it or into thigh and shorts; one that is lost when another order
 * comes; a jump where the walk takes the arm over, or gives it back; an arm as stiff as a statue's with a ball in it, or one that swings
 * five kilograms like nothing; a free arm that stops as well; a trunk that hangs over to the side of the load; feet that slide; a thing
 * that is let go in the air, or sinks into the floor; only the right hand; and an order for a thing no hand goes round.
 */
import { describe, expect, test } from 'vitest'
import { inverse, rotate, ry, type Quat } from '../../body/quat.ts'
import { bone, BONES } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { known, legAngles, slide, type Moment } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig, type Rig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'

const FPS = 60, deg = Math.PI / 180
const BALL: Vec3 = [0.07, 0.07, 0.07], TIN: Vec3 = [0.08, 0.12, 0.08]
type Side = 'l' | 'r'
interface Now { frame: Frame; at: Vec3; turn?: Quat; soles: Moment['soles'] }
interface Film { rig: Rig; own: ReturnType<typeof createPerson>; now: Now[]; size: Vec3; side: Side; /** ticks: it is in the hand of somebody upright, the walk is asked for, the word to put it down */ up: number; walk: number; down: number }
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
const make = (name: string) => { const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)); return { own, rig, m: new People(rig, own, known, drawOf(1)) } }
const films = new Map<string, Film>()
/** picks it up, stands, walks for seven seconds and puts it down without having been told to stop */
function film(name: string, size: Vec3, mass: number, side: Side = 'r'): Film {
  const key = JSON.stringify([name, size, mass, side]), had = films.get(key)
  if (had) return had
  const { rig, own, m } = make(name), thing: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0, round: size === BALL }, now: Now[] = []
  const go = (n: number) => { for (let i = 0; i < n * FPS; i++) { const frame = m.advance(1 / FPS); now.push({ frame, at: [...thing.at], turn: thing.turn, soles: m.soles() }) } return now.length }
  m.advance(1 / FPS)
  m.prepare('pick', thing, side)
  m.act()
  const walk = go(7)
  m.command({ action: 'walk' })
  const down = go(7)
  m.putDown()
  go(9)
  const out = { rig, own, now, size, side, walk, down, up: walk - FPS }
  films.set(key, out)
  return out
}
const at = (f: Frame, n: string) => f.world.position[bone(n)]
const seen = (f: Frame, p: Vec3, from: Vec3): Vec3 => { const x = p[0] - from[0], z = p[2] - from[2], c = Math.cos(f.heading), s = Math.sin(f.heading); return [x * c - z * s, p[1] - from[1], x * s + z * c] }
/** the upper arm, forward and back, degrees over so many ticks */
const swing = (now: Now[], s: Side) => { const a = now.map(({ frame: f }) => { const v = seen(f, at(f, `lowerarm_${s}`), at(f, `upperarm_${s}`)); return Math.atan2(v[2], -v[1]) / deg }); return Math.max(...a) - Math.min(...a) }
const WHO = Object.keys(FIVE)

describe.each(WHO.flatMap((name) => [[name, 'ball', 'r'], [name, 'tin', 'r'], ...(name === 'man' ? [[name, 'ball', 'l'], [name, 'tin', 'l']] : [])]) as [string, string, Side][])('%s with a %s, %s', (name, what, side) => {
  const the = () => (what === 'ball' ? film(name, BALL, 0.1, side) : film(name, TIN, 2, side))
  test('it stays in that hand while they rise, stand, walk and stop', () => {
    const { now, up, down, size } = the(), offs = now.slice(up, down).map(({ frame, at: p }) => Math.hypot(...at(frame, `hand_${side}`).map((v, k) => v - p[k])))
    expect(Math.max(...offs)).toBeLessThan(0.09 + size[1])
    // and does not wander about in it
    expect(Math.max(...offs) - Math.min(...offs)).toBeLessThan(0.002)
  })
  test('no part of the person is in it, and the hand touches it', () => {
    const { own, now, up, down, size } = the(), f = figure(own), half = size.map((v) => v / 2)
    let deep = 0, far = 0
    for (let i = up; i < down; i += 9) {
      const p = f.pose(now[i].frame.pose).positions, o = now[i].at, q = inverse(now[i].turn ?? ry(0))
      let near = Infinity
      for (let v = 0; v < p.length; v += 3) {
        const d: Vec3 = [p[v] - o[0], p[v + 1] - o[1], p[v + 2] - o[2]]
        if (Math.hypot(...d) > 0.3) continue
        const out = rotate(q, d).map((c, k) => Math.abs(c) - half[k]), gap = what === 'ball' ? Math.hypot(...d) - half[0] : Math.max(...out) > 0 ? Math.hypot(...out.map((c) => Math.max(0, c))) : Math.max(...out)
        near = Math.min(near, gap)
      }
      deep = Math.max(deep, -near)
      far = Math.max(far, near)
    }
    expect(deep).toBeLessThan(0.008)
    expect(far).toBeLessThan(0.003)
  }, 240_000)
  test('the arm that has it hangs, and the thing almost brushes the leg, standing and walking', () => {
    const { own, now, up, walk, down, size } = the(), f = figure(own), half = size.map((v) => v / 2), arm = BONES.map((b) => /arm|hand|thumb|index|middle|ring|pinky|clav/.test(b)), { skinIndex, skinWeight } = f.joined
    const body = Array.from({ length: skinIndex.length / 4 }, (_, v) => v).filter((v) => { const w = [0, 1, 2, 3].map((k) => skinWeight[v * 4 + k]); return !arm[skinIndex[v * 4 + w.indexOf(Math.max(...w))]] })
    // from the shoulder to the hand, degrees out from hanging, and the skin nearest to the thing, metres
    const out = ({ frame }: Now) => { const v = seen(frame, at(frame, `hand_${side}`), at(frame, `upperarm_${side}`)); return Math.atan2(v[0] * (side === 'l' ? 1 : -1), -v[1]) / deg }
    const room = ({ frame, at: o, turn }: Now) => { const p = f.pose(frame.pose).positions, q = inverse(turn ?? ry(0)); return Math.min(...body.map((v) => { const d = [0, 1, 2].map((k) => p[v * 3 + k] - o[k]) as Vec3, e = rotate(q, d).map((c, k) => Math.abs(c) - half[k]); return what === 'ball' ? Math.hypot(...d) - half[0] : Math.hypot(...e.map((c) => Math.max(0, c))) + Math.min(0, Math.max(...e)) })) }
    // hips wider than the shoulders keep it out a little further, and so do a ball between hand and hip and a belly beside the forearm
    const most = what === 'ball' ? 14 : name === 'heavy' ? 12 : 10, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, steps = now.slice(walk + 3 * FPS, down)
    expect(mean(now.slice(up, walk).map(out))).toBeLessThan(most)
    expect(mean(steps.map(out))).toBeLessThan(most)
    const stands = room(now[walk - 1])
    expect(stands).toBeGreaterThan(0.025)
    expect(stands).toBeLessThan(0.06)
    expect(Math.min(...steps.filter((_, i) => i % 6 === 0).map(room))).toBeGreaterThan(0.006)
  }, 240_000)
  test('nothing jumps: neither the thing nor hands, head and hips', () => {
    const { now } = the()
    for (const of of [({ at: p }: Now) => p, ...['hand_l', 'hand_r', 'head', 'pelvis'].map((n) => ({ frame }: Now) => at(frame, n))]) {
      let most = 0
      for (let i = 1; i < now.length - 1; i++) most = Math.max(most, Math.hypot(...[0, 1, 2].map((k) => (of(now[i + 1])[k] - 2 * of(now[i])[k] + of(now[i - 1])[k]) * FPS * FPS)) / 9.81)
      expect(most).toBeLessThan(6)
    }
  })
  test('feet stay where they stand', () => expect(slide(the().now as unknown as Moment[])).toBeLessThan(0.005))
  test('it is put down on the floor and stays there, and they stand upright again', () => {
    const { now, down, size, rig } = the(), after = now.slice(down), end = after.at(-1)!, lies = after.findIndex((n) => n.at[1] < size[1] / 2 + 0.001)
    expect(lies).toBeGreaterThan(FPS)
    // a ball still rolls with the hand that has it on the floor, by a centimetre or two; what is let go of lies still
    const from = (n: Now) => Math.hypot(...at(n.frame, `hand_${side}`).map((v, k) => v - n.at[k])), held = from(after[lies]), leaves = after.findIndex((n, i) => i > lies && Math.abs(from(n) - held) > 0.006)
    for (const [i, n] of after.entries()) if (i >= lies) expect(Math.hypot(...n.at.map((v, k) => v - end.at[k]))).toBeLessThan(size === BALL && i < leaves ? 0.02 : 0.003)
    expect(end.at[1]).toBeCloseTo(size[1] / 2, 3)
    // it was in the hand until then, and is not thrown
    const last = after[lies]
    expect(Math.hypot(...at(last.frame, `hand_${side}`).map((v, k) => v - last.at[k]))).toBeLessThan(0.2)
    expect(at(end.frame, `hand_${side}`)[1] - end.at[1]).toBeGreaterThan(0.4)
    expect(at(end.frame, 'pelvis')[1]).toBeGreaterThan(0.95 * rig.measures.joints.hip[1])
    // before them, not under their feet
    expect(seen(end.frame, end.at, at(end.frame, 'ball_r'))[2]).toBeGreaterThan(-0.12)
  })
  test('the free arm swings on', () => {
    const { now, walk, down } = the(), some = now.slice(walk + 3 * FPS, down)
    expect(swing(some, other(side))).toBeGreaterThan(12)
  })
})

test.each(['old', 'heavy'])('%s keeps both feet down for it: the knees bend little more than halfway, the trunk goes down, the heels stay and the free hand is on the thigh', (name) => {
  for (const [from, to] of ['up', 'down'].map((way) => { const f = film(name, TIN, 2); return way === 'up' ? [0, f.walk] : [f.down, f.now.length] })) {
    const { now, rig: { measures: own } } = film(name, TIN, 2), some = now.slice(from, to), knee = some.map(({ frame }) => Math.max(legAngles(frame, 'l').knee, legAngles(frame, 'r').knee)), high = some.map(({ frame }) => at(frame, 'pelvis')[1]), low = high.indexOf(Math.min(...high)), { frame } = some[low]
    expect(Math.max(...knee)).toBeLessThan(105)
    expect(Math.max(...some.map(({ frame: f }) => { const up = seen(f, at(f, 'neck_01'), at(f, 'pelvis')); return Math.atan2(up[2], up[1]) / deg }))).toBeGreaterThan(75)
    // while both stand
    for (const n of some.slice(Math.max(0, low - 0.6 * FPS), low + 0.6 * FPS)) for (const s of ['l', 'r'] as const) expect(n.soles[s].heel[1]).toBeLessThan(0.0125)
    // the line of the thigh, and how far the hand is from it
    const a = at(frame, 'thigh_l'), b = at(frame, 'calf_l'), p = at(frame, 'middle_01_l'), d = b.map((v, k) => v - a[k]), u = Math.max(0, Math.min(1, d.reduce((sum, v, k) => sum + v * (p[k] - a[k]), 0) / d.reduce((sum, v) => sum + v * v, 0)))
    // half a thigh, trousers of a middling cut round it, and half a hand
    expect(Math.hypot(...p.map((v, k) => v - a[k] - u * d[k]))).toBeLessThan((1.7 * own.girth.thigh) / (2 * Math.PI) + 0.03)
    expect(u).toBeGreaterThan(0.4)
  }
})
test('the heavier, the less that arm swings: a ball hardly tells, five kilograms do', () => {
  const [none, ball, two, five] = [undefined, 0.1, 2, 5].map((mass) => {
    if (mass !== undefined) { const { now, walk, down } = film('man', TIN, mass); return swing(now.slice(walk + 3 * FPS, down), 'r') }
    const { m } = make('man'), now: Now[] = []
    m.command({ action: 'walk' })
    for (let i = 0; i < 7 * FPS; i++) now.push({ frame: m.advance(1 / FPS), at: [0, 0, 0], soles: undefined! })
    return swing(now.slice(3 * FPS), 'r')
  })
  expect(ball).toBeGreaterThan(0.85 * none)
  expect(two).toBeLessThan(ball)
  expect(five).toBeLessThan(0.9 * two)
  expect(five).toBeGreaterThan(5)
})
test('with five kilograms the trunk leans to the other side, by a little, and both weights are over the feet', () => {
  const { now, walk, rig } = film('man', TIN, 5), { frame, at: p } = now[walk - 1], up = seen(frame, at(frame, 'neck_01'), at(frame, 'spine_01')), lean = Math.atan2(up[0], up[1]) / deg
  expect(lean).toBeGreaterThan(0.4)
  expect(lean).toBeLessThan(4)
  const w = rig.measures.weight, both = frame.com.map((v, k) => (v * w + p[k] * 5) / (w + 5)) as Vec3, l = at(frame, 'foot_l'), r = at(frame, 'foot_r')
  expect(Math.abs(seen(frame, both, l.map((v, k) => (v + r[k]) / 2) as Vec3)[0])).toBeLessThan(0.03)
})
test('who has it runs, turns and takes the stairs with it, and neither crouches nor lifts a box', () => {
  for (const act of [{ action: 'run' }, { action: 'turn', heading: 1 }, { action: 'stairs', direction: 'up', count: 3 }] as const) {
    const { m } = make('man'), thing: Thing = { size: BALL, mass: 0.1, at: [0, 0, 0], yaw: 0, roll: 0, round: true }
    m.advance(1 / FPS)
    m.prepare('pick', thing)
    m.act()
    for (let i = 0; i < 6 * FPS; i++) m.advance(1 / FPS)
    m.command(act)
    let far = 0
    for (let i = 0; i < 6 * FPS; i++) { const f = m.advance(1 / FPS); far = Math.max(far, Math.hypot(...at(f, 'hand_r').map((v, k) => v - thing.at[k]))) }
    expect(far, act.action).toBeLessThan(0.17)
    expect(() => m.command({ action: 'crouch' })).toThrow(/put .* down first/)
  }
})
test('what no hand goes round, or is too heavy for one, is refused, and the answer says how much would do', () => {
  const { m } = make('small'), thing = (size: Vec3, mass: number): Thing => ({ size, mass, at: [0, 0, 0], yaw: 0, roll: 0 })
  for (let i = 0; i < 30; i++) m.advance(1 / FPS)
  const wide = m.asks('pick', thing([0.2, 0.1, 0.2], 0.5)), heavy = m.asks('pick', thing(TIN, 9)), flat = m.asks('pick', thing([0.07, 0.01, 0.14], 0.2))
  expect(String(wide.error)).toMatch(/20 cm .* up to \d+ cm/)
  expect(String(flat.error)).toMatch(/1 cm high .* from \d+ cm/)
  expect(String(heavy.error)).toMatch(/9 kg .* up to [\d.]+ kg/)
})
// It swung up ahead with the elbow bent, as if for something else.
test.each(['old', 'heavy'])('the free hand of %s goes to the thigh and back along the leg: below its elbow, and the forearm hangs until it is there', (name) => {
  const { now, walk, down } = film(name, TIN, 2)
  for (const some of [now.slice(0, walk), now.slice(down)]) for (const { frame: f } of some) {
    const e = at(f, 'lowerarm_l'), w = at(f, 'hand_l'), h = at(f, 'middle_01_l'), a = at(f, 'thigh_l'), d = at(f, 'calf_l').map((v, k) => v - a[k]), u = Math.max(0, Math.min(1, d.reduce((sum, v, k) => sum + v * (h[k] - a[k]), 0) / d.reduce((sum, v) => sum + v * v, 0)))
    expect(e[1] - h[1]).toBeGreaterThan(0)
    const fore = seen(f, w, e), off = Math.hypot(...h.map((v, k) => v - a[k] - u * d[k]))
    // on its way; in the last of it the hand goes for the knee, and the forearm for the thigh it comes to lie along
    if (off > 0.2) expect(Math.atan2(fore[2], -fore[1]) / deg).toBeLessThan(45), expect(e[1] - h[1]).toBeGreaterThan(0.15)
    expect(off).toBeLessThan(0.34)
  }
})
test.each(['old', 'heavy'])('nothing is worn over the thighs of %s: the free hand lies on the skin', (name) => {
  const { m, own } = make(name), fig = figure(own), { skinIndex, skinWeight } = fig.joined, part = (what: RegExp) => Array.from({ length: skinIndex.length / 4 }, (_, v) => v).filter((v) => { const w = [0, 1, 2, 3].map((k) => skinWeight[v * 4 + k]); return what.test(BONES[skinIndex[v * 4 + w.indexOf(Math.max(...w))]]) })
  const hand = part(/^(hand|index|middle|ring|pinky).*_l$/), leg = part(/^(thigh|calf).*_l$/)
  m.wear({})
  m.advance(1 / FPS)
  m.prepare('pick', { size: TIN, mass: 2, at: [0, 0, 0], yaw: 0, roll: 0 }, 'r')
  m.act()
  let low = m.current
  for (let i = 0; i < 5 * FPS; i++) { const f = m.advance(1 / FPS); if (at(f, 'pelvis')[1] < at(low, 'pelvis')[1]) low = f }
  const p = fig.pose(low.pose).positions, near = Math.min(...hand.map((a) => Math.min(...leg.map((b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])))))
  // from point to point of the two surfaces, which are up to a centimetre apart themselves
  expect(near).toBeLessThan(0.015)
})
