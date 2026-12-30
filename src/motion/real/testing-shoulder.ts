/** Films of people with a box on one shoulder, how they are measured, and what is asked of either side. */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { rotate } from '../../body/quat.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { known, slide, type Moment } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig, type Rig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { handFrame } from './hand.ts'
import { People } from './people.ts'

export const FPS = 60, deg = Math.PI / 180, SKIN = 240_000
export const SMALL: Vec3 = [0.32, 0.24, 0.24], LARGE: Vec3 = [0.46, 0.34, 0.34]
export type Side = 'l' | 'r'
export interface Now { frame: Frame; box: Thing; soles: Moment['soles']; /** seconds along the way from the belly to the shoulder, on the way there and back */ on: number }
export interface Film { rig: Rig; now: Now[]; side: Side; /** ticks: it lies up there, the walk is asked for, the stop, and that it be set down */ up: number; walk: number; stop: number; down: number }

export const make = (name: string) => { const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)); return { own, rig, m: new People(rig, own, known, drawOf(1)) } }
export const films = new Map<string, Film>()
/** up to the shoulder, six seconds of walking, a stop, and down to the floor again */
export function film(name: string, size: Vec3, mass: number, side?: Side): Film {
  const key = JSON.stringify([name, size, mass, side]), had = films.get(key)
  if (had) return had
  const { rig, m } = make(name), box: Thing = { size, mass, at: [0, 0, 0], yaw: 0, roll: 0 }, now: Now[] = []
  const go = (n: number) => { for (let i = 0; i < n * FPS; i++) { const frame = m.advance(1 / FPS); now.push({ frame, box: { ...box, at: [...box.at] }, soles: m.soles(), on: (m as unknown as { source: { on?: number } }).source.on ?? 0 }) } return now.length }
  m.advance(1 / FPS)
  m.prepare('lift', box, side ?? true)
  m.act()
  const walk = go(11)
  m.command({ action: 'walk' })
  const stop = go(6)
  m.command({ action: 'stop' })
  const down = go(4)
  m.putDown()
  go(12)
  const high = Math.max(...now.slice(0, walk).map((n) => n.box.at[1])), out = { rig, now, side: side ?? 'r', up: now.findIndex((n) => n.box.at[1] > high - 0.03), walk, stop, down }
  films.set(key, out)
  return out
}
/** the turn of the box about the vertical, a point seen from its middle, and how far that is out of it */
export const into = (b: Thing, p: Vec3): Vec3 => { const [x, y, z] = p.map((v, k) => v - b.at[k]), c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [x * c - z * s, y, x * s + z * c] }
export const gap = (b: Thing, p: Vec3) => { const out = into(b, p).map((v, k) => Math.abs(v) - b.size[k] / 2); return Math.hypot(...out.map((v) => Math.max(0, v))) + Math.min(0, Math.max(...out)) }
export const at = (f: Frame, n: string) => f.world.position[bone(n)]
/** a point seen by the person: to the left, up and ahead of another */
export const seen = (f: Frame, p: Vec3, from: Vec3): Vec3 => { const x = p[0] - from[0], z = p[2] - from[2], c = Math.cos(f.heading), s = Math.sin(f.heading); return [x * c - z * s, p[1] - from[1], x * s + z * c] }
export const palmOf = (rig: Rig, f: Frame, s: Side): Vec3 => { const h = handFrame(rig, s), k = bone(`hand_${s}`), on = rotate(f.world.rotation[k], [0, 1, 2].map((c) => (h.d[c] * 0.62 - h.u[c] * 0.36) * h.palm) as Vec3); return f.world.position[k].map((v, c) => v + on[c]) as Vec3 }
/** how far the trunk leans to the left, and the head, degrees */
export const leans = (f: Frame) => { const of = (a: string, b: string) => { const d = seen(f, at(f, b), at(f, a)); return Math.atan2(d[0], d[1]) / deg }; return { trunk: of('spine_01', 'neck_01'), head: (() => { const up = rotate(f.world.rotation[bone('head')], [0, 1, 0]), d = seen(f, up as Vec3, [0, 0, 0]); return Math.atan2(d[0], d[1]) / deg })() } }
export const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
export const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
/** 1 for a shoulder on the left */
export const sign = (s: Side) => (s === 'l' ? 1 : -1)

export const WHO = Object.keys(FIVE)
/** what each of them takes up there: no longer than their arms allow, and for the small one the most she lifts */
export const loads = (name: string): [Vec3, number][] => [[SMALL, 2], [name === 'small' || name === 'old' ? SMALL : LARGE, 15]]

/** Everything that is asked of a box on one shoulder. A file for each side, because a side is a minute of work and a file is never shared between processes. */
export const onShoulder = (side: Side) => describe.each(WHO.map((name) => [name, side === 'l' ? 'left' : 'right'] as const))('%s, on the %s shoulder', (name) => {
  let skin: ReturnType<typeof figure> | undefined
  const skinned = () => (skin ??= figure(createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch)))
  const all = () => loads(name).map(([size, mass]) => film(name, size, mass, side))
  test('it lies there while they walk, and the hand ahead bears its lower edge with the elbow down', () => {
    for (const f of all()) {
      const g = sign(side), first = f.now[f.walk]
      for (const { frame, box } of f.now.slice(f.walk, f.down)) {
        const shoulder = at(frame, `upperarm_${side}`), was = into(first.box, at(first.frame, `upperarm_${side}`)), is = into(box, shoulder)
        // beside the head on that side, over the shoulder
        expect(seen(frame, box.at, at(frame, 'neck_01'))[0] * g).toBeGreaterThan(0.1)
        expect(box.at[1] - box.size[1] / 2 - shoulder[1]).toBeGreaterThan(0)
        expect(box.at[1] - box.size[1] / 2 - shoulder[1]).toBeLessThan(0.1)
        // it does not go along the shoulder: seen from the box, which turns with the chest, the joint stays within an inch of where it was
        expect(Math.hypot(is[0] - was[0], is[2] - was[2])).toBeLessThan(0.0254)
        const palm = palmOf(f.rig, frame, side), [, y] = into(box, palm), elbow = at(frame, `lowerarm_${side}`), wrist = at(frame, `hand_${side}`)
        // the lower edge lies across the palm, somewhere from its middle to the roots of the fingers
        const root = at(frame, `middle_01_${side}`)
        expect(Math.min(...Array.from({ length: 6 }, (_, i) => Math.abs(gap(box, palm.map((v, k) => v + ((root[k] - v) * i) / 5) as Vec3))))).toBeLessThan(0.02)
        expect(y + box.size[1] / 2).toBeLessThan(0.05)
        // on the face that looks ahead
        expect(seen(frame, palm, box.at)[2]).toBeGreaterThan(box.size[0] / 2 - 0.05)
        expect(wrist[1] - elbow[1]).toBeGreaterThan(0.1)
        // fingers up along that face, not in the air
        for (const n of ['index', 'middle', 'ring']) { const tip = at(frame, `${n}_03_${side}`); expect(tip[1]).toBeGreaterThan(at(frame, `${n}_01_${side}`)[1]); expect(gap(box, tip)).toBeLessThan(0.025) }
      }
    }
  })
  test('the other hand lets go and swings', () => {
    for (const f of all()) {
      const free = other(side), some = f.now.slice(f.walk + 2.5 * FPS, f.stop), hand = some.map((n) => seen(n.frame, at(n.frame, `hand_${free}`), at(n.frame, `upperarm_${free}`)))
      expect(Math.max(...hand.map((v) => v[1]))).toBeLessThan(-0.3)
      const ahead = hand.map((v) => v[2])
      expect(Math.max(...ahead) - Math.min(...ahead)).toBeGreaterThan(0.12)
    }
  })
  // it lies against the head, which makes room for it
  test('the trunk leans away from it, the more the heavier, by 8 degrees at most, and the head a little too, whatever it weighs, looking ahead', () => {
    const lean = all().map((f) => { const some = f.now.slice(f.walk + 2.5 * FPS, f.stop).map((n) => leans(n.frame)); return { trunk: -sign(side) * mean(some.map((v) => v.trunk)), head: -sign(side) * mean(some.map((v) => v.head)) } })
    // two kilograms leave it as it was
    expect(lean[0].trunk).toBeGreaterThan(-0.5)
    expect(lean[1].trunk).toBeGreaterThan(lean[0].trunk + 1)
    expect(lean[1].trunk).toBeLessThan(9)
    for (const { head } of lean) { expect(head).toBeGreaterThan(2); expect(head).toBeLessThan(7) }
    for (const f of all()) for (const { frame } of f.now.slice(f.walk + FPS, f.down)) {
      const eyes = rotate(frame.world.rotation[bone('head')], [0, 0, 1]), d = seen(frame, eyes as Vec3, [0, 0, 0])
      expect(Math.abs(Math.atan2(d[0], d[2]) / deg)).toBeLessThan(10)
    }
  })
  test('both weights are over the feet of who stands with it', () => {
    for (const f of all()) for (const i of [f.walk - 1, f.down - 1]) {
      const { frame, box, soles } = f.now[i], own = f.rig.measures.weight, com = frame.com.map((v, k) => (v * own + box.at[k] * box.mass) / (own + box.mass)) as Vec3, middle = [0, 1, 2].map((k) => (soles.l.heel[k] + soles.l.toe[k] + soles.r.heel[k] + soles.r.toe[k]) / 4) as Vec3
      const off = seen(frame, com, middle), wide = Math.abs(seen(frame, soles.l.ball, soles.r.ball)[0])
      expect(Math.abs(off[0])).toBeLessThan(wide / 4)
      expect(Math.abs(off[2])).toBeLessThan(0.08)
    }
  })
  test('nothing shakes it, on the way up, in the walk or on the way down', () => {
    for (const { now } of all()) {
      let push = 0, snap = 0, was: number[] | undefined
      for (let i = 1; i < now.length - 1; i++) {
        const a = [0, 1, 2].map((k) => ((now[i + 1].box.at[k] - 2 * now[i].box.at[k] + now[i - 1].box.at[k]) * FPS * FPS) / 9.81)
        push = Math.max(push, Math.hypot(...a))
        if (was) snap = Math.max(snap, Math.hypot(...a.map((v, k) => v - was![k])))
        was = a
      }
      // it lies on somebody whose own trunk is pushed by up to its weight when a foot lands in a brisk walk
      expect(push).toBeLessThan(1.2)
      expect(snap).toBeLessThan(0.75)
      expect(Math.max(...now.slice(1).map((n, i) => Math.abs(n.box.yaw - now[i].box.yaw) / deg))).toBeLessThan(5)
    }
  })
  test('feet stay where they stand', () => { for (const f of all()) expect(slide(f.now as unknown as Moment[])).toBeLessThan(0.005) })
  test('it comes back before the belly and down to the floor, and the hands are free', () => {
    for (const { now, down, rig } of all()) {
      const after = now.slice(down), lies = after.findIndex((n) => n.box.at[1] < n.box.size[1] / 2 + 0.0005), { frame, box } = after.at(-1)!, hips = rig.measures.joints.hip[1]
      expect(lies).toBeGreaterThan(FPS)
      // on its way it is before the body, not beside it
      const belly = after.find((n) => n.box.at[1] < hips + 0.05)!
      expect(Math.abs(seen(belly.frame, belly.box.at, belly.frame.com)[0])).toBeLessThan(0.06)
      for (const s of ['l', 'r']) expect(Math.hypot(...at(frame, `hand_${s}`).map((v, k) => v - box.at[k]))).toBeGreaterThan(0.4)
      expect(Math.abs(leans(frame).trunk)).toBeLessThan(2)
    }
  })
  test('it goes up and down close to the body, and never before the face', () => {
    for (const { now, up, down, rig } of all()) {
      const chest = Math.max(rig.measures.depth.chest, rig.measures.depth.waist)
      for (const [i, { frame, box, on }] of now.entries()) {
        // not where it is held before the belly, which has its own tests
        if ((i > up && i < down) || on < 0.5) continue
        const head = at(frame, 'head'), mine = seen(frame, box.at, head), c = Math.abs(Math.cos(box.yaw - frame.heading)), s = Math.abs(Math.sin(box.yaw - frame.heading)), [w, h, d] = box.size
        const wide = (w * c + d * s) / 2, deep = (w * s + d * c) / 2
        // from its middle to the shoulder it goes to, along the floor: half of it, half of a chest and a hand's breadth ahead, and as far aside as leaves the face free
        if (box.at[1] > at(frame, `upperarm_${side}`)[1] - h / 2 - 0.2) {
          const far = seen(frame, box.at, at(frame, `upperarm_${side}`))
          expect(Math.abs(far[2])).toBeLessThan(deep + chest / 2 + 0.09)
          expect(Math.abs(far[0])).toBeLessThan(wide + 0.2)
        }
        // seen from ahead: from the chin up, 5 cm to either side of the middle of the face
        const chin = -0.02
        if (mine[1] + h / 2 > chin && mine[1] - h / 2 < 0.16 && mine[2] > 0) expect(Math.abs(mine[0]) - wide).toBeGreaterThan(0.05)
      }
    }
  })
  test('both hands stay on it all the way, up and down', () => {
    for (const { rig, now, up, down } of all()) {
      const free = other(side), last = now.findIndex((n, i) => i > down && n.box.at[1] < 0.9), first = now.findIndex((n) => n.box.at[1] > 0.95)
      // the middle of a palm whose fingers bear an edge is 26 mm from it, and a little more as the hand goes round a corner. From the belly until it is over the shoulder, and from half a second after the hand is back on it until it is before the belly
      const back = now.findIndex((n, i) => i > down && gap(n.box, palmOf(rig, n.frame, free)) < 0.03)
      for (const [from, to] of [[first, up], [back + FPS / 2, last]]) for (const { frame, box } of now.slice(from, to)) for (const s of ['l', 'r'] as const) expect(gap(box, palmOf(rig, frame, s))).toBeLessThan(0.045)
    }
  })
  test('the free hand goes down at the side, not before the face', () => {
    for (const { now, up, walk } of all()) for (const { frame } of now.slice(up, walk + 2 * FPS)) {
      const hand = seen(frame, at(frame, `middle_01_${other(side)}`), at(frame, 'head'))
      if (hand[1] > -0.06) expect(Math.abs(hand[0])).toBeGreaterThan(0.08)
    }
  })
  test('no skin in it: head, neck, trunk and hands, from the belly to the shoulder and back', () => {
    const f = skinned()
    for (const { now, up, walk, down } of all()) {
      let inside = 0
      for (const [i, { frame, box, on }] of now.entries()) {
        if (i % 12 || i < up - 3 * FPS || i > down + 5 * FPS || (i > walk + 3 * FPS && i < down) || box.at[1] < 0.8) continue
        const p = f.pose(frame.pose).positions
        for (let v = 0; v < p.length; v += 3) {
          const at: Vec3 = [p[v], p[v + 1], p[v + 2]], deep = -gap(box, at)
          // what it lies on gives by twice as much: pressed from above, near its lower face, on the shoulder and on the slope from the neck
          if (deep > 0) inside = Math.max(inside, into(box, at)[1] + box.size[1] / 2 < 0.035 && (on > 1.3 || (i > up && i < down + FPS)) ? deep / 2 : deep)
        }
      }
      expect(inside).toBeLessThan(0.012)
    }
  }, SKIN)
  test('it lies on the shoulder: no gap to be seen below it while they stand and walk', () => {
    const f = skinned()
    for (const { now, walk } of all()) for (let i = walk; i < walk + 4 * FPS; i += 7) {
      const { frame, box } = now[i], p = f.pose(frame.pose).positions
      let under = 1
      for (let v = 0; v < p.length; v += 3) {
        const [x, y, z] = into(box, [p[v], p[v + 1], p[v + 2]])
        if (y < 0 && Math.abs(x) < box.size[0] / 2 - 0.04 && Math.abs(z) < box.size[2] / 2) under = Math.min(under, -y - box.size[1] / 2)
      }
      // skin of theirs under it gives; what shows is a gap where it lies on them
      expect(under).toBeLessThan(0.006)
    }
  }, SKIN)
})
