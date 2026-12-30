/**
 * Somebody takes a box up to one shoulder, walks with it there, stops and sets it down. Written before the movement was, from what could
 * go wrong: the wrong shoulder, or one side that works and the other not; a box that slides on the shoulder, goes through head, neck or
 * hand, or shakes; a hand ahead with its fingers in the air or its elbow up; a free hand that stays where it was; a trunk that leans under
 * the load, or further than somebody would, and a head that leans as far; weights that are not over the feet; 2 and 15 kg that look alike;
 * steps that change more than anybody measured; feet that slide; a box that is left up there, and a load nobody can stand upright under.
 */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import { rotate } from '../../body/quat.ts'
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
import { handFrame } from './hand.ts'
import { People } from './people.ts'

const FPS = 60, deg = Math.PI / 180, SKIN = 240_000
const SMALL: Vec3 = [0.32, 0.24, 0.24], LARGE: Vec3 = [0.46, 0.34, 0.34]
type Side = 'l' | 'r'
interface Now { frame: Frame; box: Thing; soles: Moment['soles']; /** seconds along the way from the belly to the shoulder, on the way there and back */ on: number }
interface Film { rig: Rig; now: Now[]; side: Side; /** ticks: it lies up there, the walk is asked for, the stop, and that it be set down */ up: number; walk: number; stop: number; down: number }

const make = (name: string) => { const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)); return { own, rig, m: new People(rig, own, known, drawOf(1)) } }
const films = new Map<string, Film>()
/** up to the shoulder, six seconds of walking, a stop, and down to the floor again */
function film(name: string, size: Vec3, mass: number, side?: Side): Film {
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
const into = (b: Thing, p: Vec3): Vec3 => { const [x, y, z] = p.map((v, k) => v - b.at[k]), c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [x * c - z * s, y, x * s + z * c] }
const gap = (b: Thing, p: Vec3) => { const out = into(b, p).map((v, k) => Math.abs(v) - b.size[k] / 2); return Math.hypot(...out.map((v) => Math.max(0, v))) + Math.min(0, Math.max(...out)) }
const at = (f: Frame, n: string) => f.world.position[bone(n)]
/** a point seen by the person: to the left, up and ahead of another */
const seen = (f: Frame, p: Vec3, from: Vec3): Vec3 => { const x = p[0] - from[0], z = p[2] - from[2], c = Math.cos(f.heading), s = Math.sin(f.heading); return [x * c - z * s, p[1] - from[1], x * s + z * c] }
const palmOf = (rig: Rig, f: Frame, s: Side): Vec3 => { const h = handFrame(rig, s), k = bone(`hand_${s}`), on = rotate(f.world.rotation[k], [0, 1, 2].map((c) => (h.d[c] * 0.62 - h.u[c] * 0.36) * h.palm) as Vec3); return f.world.position[k].map((v, c) => v + on[c]) as Vec3 }
/** how far the trunk leans to the left, and the head, degrees */
const leans = (f: Frame) => { const of = (a: string, b: string) => { const d = seen(f, at(f, b), at(f, a)); return Math.atan2(d[0], d[1]) / deg }; return { trunk: of('spine_01', 'neck_01'), head: (() => { const up = rotate(f.world.rotation[bone('head')], [0, 1, 0]), d = seen(f, up as Vec3, [0, 0, 0]); return Math.atan2(d[0], d[1]) / deg })() } }
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const other = (s: Side): Side => (s === 'l' ? 'r' : 'l')
/** 1 for a shoulder on the left */
const sign = (s: Side) => (s === 'l' ? 1 : -1)

const WHO = Object.keys(FIVE), BOTH = [['left', 'l'], ['right', 'r']] as const
/** what each of them takes up there: no longer than their arms allow, and for the small one the most she lifts */
const loads = (name: string): [Vec3, number][] => [[SMALL, 2], [name === 'small' || name === 'old' ? SMALL : LARGE, 15]]
const each = WHO.flatMap((name) => BOTH.map(([word, side]) => [name, word, side] as const))

test('it goes on the right shoulder when nobody says which', () => {
  const { box, frame } = film('man', SMALL, 2).now.at(film('man', SMALL, 2).walk)!
  expect(seen(frame, box.at, at(frame, 'neck_01'))[0]).toBeLessThan(-0.1)
})

describe.each(each)('%s, on the %s shoulder', (name, _, side) => {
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
    const f = figure(createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch))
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
    const f = figure(createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch))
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

test.each(WHO)('%s takes shorter and quicker steps under it, no more so than those who were measured', (name) => {
  const steps = (now: Now[], from: number, to: number) => {
    const lands = now.flatMap((m, i) => (i > from + 2.5 * FPS && i < to && m.frame.contact.l && !now[i - 1].frame.contact.l ? [i] : [])), [a, b] = [lands[0], lands.at(-1)!], n = lands.length - 1
    return { long: Math.hypot(...[0, 2].map((k) => now[b].frame.com[k] - now[a].frame.com[k])) / n, time: (b - a) / FPS / n }
  }
  const { m } = make(name), free: Now[] = []
  m.command({ action: 'walk' })
  for (let i = 0; i < 8 * FPS; i++) free.push({ frame: m.advance(1 / FPS), box: undefined!, soles: undefined!, on: 0 })
  const none = steps(free, 0, 8 * FPS), [light, laden] = loads(name).map(([size, mass]) => { const f = film(name, size, mass, 'r'), s = steps(f.now, f.walk, f.stop); return { long: s.long / none.long, time: s.time / none.time } })
  // Pascoe et al. 1997: strides 1.59 and not 1.72 m long, 57.4 and not 54.6 a minute
  expect(laden.long).toBeGreaterThan(0.924 - 0.015)
  expect(laden.long).toBeLessThan(0.96)
  expect(laden.time).toBeGreaterThan(0.952 - 0.015)
  expect(laden.time).toBeLessThan(0.985)
  expect(light.long).toBeGreaterThan(laden.long + 0.015)
})

describe.each(['man', 'tall', 'small'])('%s, with 2, 8 and 15 kg in the same box', (name) => {
  const each = () => [2, 8, 15].map((mass) => film(name, SMALL, mass))
  const bend = ({ frame }: Now) => Math.max(legAngles(frame, 'l').knee, legAngles(frame, 'r').knee)
  test('the knees help the more, the heavier it is, and hardly at all with 2 kg', () => {
    const gives = each().map(({ now, up }) => {
      // from where it is at the belly: the straightest they are with it, and the deepest until it is over the shoulder
      const from = now.findIndex((n) => n.box.at[1] > 0.9), some = now.slice(from, up).map(bend), least = some.indexOf(Math.min(...some))
      return { most: Math.max(...some.slice(least)), more: Math.max(...some.slice(least)) - some[least] }
    })
    expect(gives[0].more).toBeLessThan(5)
    expect(gives[1].most).toBeGreaterThan(gives[0].most + 3)
    expect(gives[2].most).toBeGreaterThan(gives[1].most + 3)
    expect(gives[2].more).toBeGreaterThan(25)
  })
  test('the other hand is there 0.6 to 0.8 seconds after the word, and sets off and arrives softly', () => {
    for (const { rig, now, down, side } of each()) {
      const free = other(side), palm = (i: number) => palmOf(rig, now[i].frame, free), off = (i: number) => gap(now[i].box, palm(i)), least = Math.min(...Array.from({ length: 1.2 * FPS }, (_, k) => off(down + k)))
      let there = down
      while (off(there) > least + 0.01) there++
      expect((there - down) / FPS).toBeGreaterThan(0.55)
      expect((there - down) / FPS).toBeLessThan(0.87)
      const fast = Array.from({ length: there - down }, (_, k) => Math.hypot(...palm(down + k + 1).map((v, c) => v - palm(down + k)[c])) * FPS), top = Math.max(...fast)
      // a metre and more round the elbow in half a second
      expect(top).toBeLessThan(4.3)
      expect(Math.max(...fast.slice(0, 6), ...fast.slice(-3))).toBeLessThan(0.5 * top)
    }
  })
  test('on the way back it leaves the shoulder a quarter of a second after the other hand is on it', () => {
    for (const { rig, now, down, side } of each()) {
      const free = other(side), off = (n: Now) => gap(n.box, palmOf(rig, n.frame, free))
      // it goes when it is 3 mm over the lowest it was since, and the hand is there when it is as near as it is then
      let low = 9; const goes = now.findIndex((n, i) => i > down && ((low = Math.min(low, n.box.at[1])), n.box.at[1] > low + 0.003)), on = now.findIndex((n, i) => i > down && off(n) < off(now[goes]) + 0.003)
      expect((goes - on) / FPS).toBeGreaterThan(0.1)
      expect((goes - on) / FPS).toBeLessThan(0.35)
      // and it does not stop again: every fifth of a second it is 1 cm further, or a tenth of a quarter turn
      const under = now.findIndex((n, i) => i > goes && n.on < 1.3)
      for (let i = goes + 6; i < under - 12; i += 6) {
        const [a, b] = [now[i].box, now[i + 12].box]
        expect(Math.hypot(...a.at.map((v, k) => v - b.at[k])) / 0.01 + Math.abs(a.yaw - b.yaw) / 0.157).toBeGreaterThan(1)
      }
    }
  })
})

test('a weight that would pull somebody over is not taken up to the shoulder, and the answer says how much would do', () => {
  const { m } = make('man')
  m.advance(1 / FPS)
  m.lifts = { mass: 200, share: 3 }
  const box = (mass: number): Thing => ({ size: LARGE, mass, at: [0, 0, 0], yaw: 0, roll: 0 }), wish = m.asks('lift', box(120), 'l')
  m.advance(2)
  expect(wish.state).toBe('refused')
  const most = Number(/too heavy for one shoulder: up to (\d+) kg/.exec(wish.error!.message)?.[1])
  expect(most).toBeGreaterThan(23)
  expect(most).toBeLessThan(120)
  expect(() => m.prepare('lift', box(most), 'l')).not.toThrow()
})

test('who has it up there walks on when told to while it goes up, and neither runs nor takes the stairs with it', () => {
  const { m } = make('man'), box: Thing = { size: SMALL, mass: 4, at: [0, 0, 0], yaw: 0, roll: 0 }
  m.advance(1 / FPS)
  m.prepare('lift', box, 'l')
  m.act()
  m.advance(4)
  m.command({ action: 'walk' })
  m.advance(8)
  expect(m.current.speed).toBeGreaterThan(0.6)
  expect(box.at[1]).toBeGreaterThan(1.4)
  expect(() => m.command({ action: 'run' })).toThrow(/hands full|on the shoulder/)
})
