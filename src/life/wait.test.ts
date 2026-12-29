/** Twenty seconds with nothing happening, read from the finished poses of three groups of people. */
import { readFileSync } from 'node:fs'
import { describe, expect, test, vi } from 'vitest'
import { readFolds } from '../body/folds.ts'
import { restJoints } from '../body/rig.ts'
import { bone } from '../body/skeleton.ts'
import { learnedSkin, readSkin } from '../body/skin.ts'
import { learnedMeasures } from '../person/learned.ts'
import type { Person } from '../person/person.ts'
import { solve } from '../person/solve.ts'
import { targets } from '../person/targets.ts'
import type { Vec3 } from '../person/vec.ts'
import type { Frame } from '../motion/mover.ts'
import { here } from '../motion/analyse.ts'
import { cast } from './cast.ts'
import { deg } from './chance.ts'
import { skinOf } from './skin.ts'
import { Shape } from './shape.ts'
import { fit, WAYS } from './touch.ts'
import { Wait } from './wait.ts'
import { Waiting } from './waiting.ts'

const FOLDS = await readFolds(readFileSync(new URL('../body/data/folds-2.bin', import.meta.url)))
const DATA = await readSkin(readFileSync(new URL('../body/data/person-2.bin', import.meta.url)))
const hands = (person: Person) => {
  const asked = targets(person), body = solve(person, asked), rest = restJoints(learnedMeasures(person, asked, body))
  return fit(rest, skinOf(learnedSkin(DATA, body), rest, FOLDS, body.scale))
}
const at = (f: Frame, name: string) => f.world.position[bone(name)] as Vec3
const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const bend = (f: Frame, s: 'l' | 'r') => f.angles[s]!.arm!.elbow! / deg

/** Metres between the forearms where they cross, with a sign that changes only when one goes through the other. */
function over(f: Frame): number | undefined {
  const a = at(f, 'lowerarm_l'), c = at(f, 'lowerarm_r'), u = less(at(f, 'hand_l'), a), v = less(at(f, 'hand_r'), c), w = less(c, a)
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n)
  if (size < 1e-4) return undefined
  const cross = (p: Vec3, q: Vec3) => ((p[1] * q[2] - p[2] * q[1]) * n[0] + (p[2] * q[0] - p[0] * q[2]) * n[1] + (p[0] * q[1] - p[1] * q[0]) * n[2]) / size ** 2
  const s = cross(w, v), t = cross(w, u)
  if (s < 0.1 || s > 0.95 || t < 0.1 || t > 0.95) return undefined
  return -(w[0] * n[0] + w[1] * n[1] + w[2] * n[2]) / size
}

describe.each([0, 1, 2])('three people of group %i', (number) => {
  const fits = cast(number).map((m) => hands(m.person)), waiting = new Waiting(cast(number), true, undefined, fits, here)
  const seen: Frame[][] = waiting.people.map(() => [])
  for (let i = 0; i < 26 * 60; i++) {
    waiting.step()
    if (i >= 6 * 60) waiting.people.forEach((p, k) => seen[k].push(p.frame))
  }

  test('nobody waits like a statue with two straight arms', () => {
    for (const frames of seen) {
      const arms = Math.max(...(['l', 'r'] as const).flatMap((s) => (['flex', 'abd', 'elbow'] as const).map((k) => { const v = frames.map((f) => f.angles[s]!.arm![k]! / deg); return Math.max(...v) - Math.min(...v) })))
      const across = frames.map((f) => at(f, 'pelvis')[0])
      expect(arms > 15 || Math.max(...across) - Math.min(...across) > 0.03).toBe(true)
    }
    // somebody in the group has the arms bent for most of the time
    expect(Math.max(...seen.map((frames) => frames.filter((f) => Math.max(bend(f, 'l'), bend(f, 'r')) > 40).length / frames.length))).toBeGreaterThan(0.5)
  })
  test('no two of them lift a foot at the same moment', () => {
    const lifts = seen.map((frames) => frames.flatMap((f, i) => (i && (['l', 'r'] as const).some((s) => frames[i - 1].contact[s] && !f.contact[s]) ? [i / 60] : [])))
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) for (const x of lifts[a]) for (const y of lifts[b]) expect(Math.abs(x - y)).toBeGreaterThan(0.4)
  })
  test('folded forearms do not pass through each other', () => {
    const thin: number[] = []
    for (const frames of seen) {
      let before: number | undefined
      for (const f of frames) {
        const now = over(f)
        // on the other side a tick later, both times clearly crossed
        if (before !== undefined && now !== undefined) expect(before * now > 0 || Math.abs(before - now) < 0.004).toBe(true)
        if (now !== undefined) thin.push(Math.abs(now))
        before = now
      }
    }
    // a forearm is 7 cm thick; soft on soft they come closer for a moment
    const close = thin.filter((v) => v < 0.045).length / Math.max(1, thin.length)
    expect(close, `closest ${Math.min(...thin)}`).toBeLessThan(0.05)
  })
  test('no hand goes through trunk or hips on its way', () => {
    seen.forEach((frames, k) => {
      const shape = new Shape(fits[k].form)
      for (const f of frames) for (const s of ['l', 'r']) {
        const elbow = at(f, `lowerarm_${s}`), hand = at(f, `hand_${s}`), half = elbow.map((v, i) => (v + hand[i]) / 2) as Vec3
        for (const p of [half, hand, at(f, `middle_01_${s}`)]) expect(shape.fromTrunk(shape.trunkOf(f.world), p)).toBeGreaterThan(-0.01)
      }
    })
  })
  test('no arm jumps', () => {
    for (const frames of seen) for (const h of ['hand_l', 'hand_r']) {
      const speed = frames.slice(1).map((f, i) => Math.hypot(...less(at(f, h), at(frames[i], h))) * 60)
      expect(Math.max(...speed)).toBeLessThan(3)
    }
  })
})

test.each([1, 4])('no hand goes through a leg that swings out in a turn, group %i', (number) => {
  const fits = cast(number).map((m) => hands(m.person)), waiting = new Waiting(cast(number), true, undefined, fits, here), shapes = fits.map((f) => new Shape(f.form))
  let deepest = 1
  for (let i = 0; i < 10 * 60; i++) {
    if (i === 60) waiting.roll(-1.2, -1.5)
    waiting.step()
    waiting.people.forEach(({ frame }, k) => {
      const trunk = shapes[k].trunkOf(frame.world)
      for (const s of ['l', 'r']) for (const n of ['hand', 'middle_01', 'middle_03', 'index_03', 'pinky_03']) deepest = Math.min(deepest, shapes[k].fromTrunk(trunk, at(frame, `${n}_${s}`)))
    })
  }
  // the bones of a finger lie at least 5 mm under its skin, and a hand at rest may press 3 mm in
  expect(deepest).toBeGreaterThan(0.002)
}, 120_000)

/** How often the weight went to the other leg or a hand came to rest somewhere else, read from the poses. */
function changes(frames: Frame[]): number {
  let count = 0, leg = 0
  const share = (f: Frame) => { const l = at(f, 'foot_l'), r = at(f, 'foot_r'), w = less(l, r); return ((f.com[0] - r[0]) * w[0] + (f.com[2] - r[2]) * w[2]) / (w[0] ** 2 + w[2] ** 2) }
  for (const f of frames) {
    const now = share(f) > 0.6 ? 1 : share(f) < 0.4 ? -1 : leg
    if (leg && now !== leg) count++
    leg = now
  }
  for (const h of ['hand_l', 'hand_r']) {
    const place = frames.map((f) => less(at(f, h), at(f, 'spine_03')))
    let rest = place[0]
    for (let i = 30; i < place.length; i++) if (Math.hypot(...less(place[i], place[i - 30])) < 0.02 && Math.hypot(...less(place[i], rest)) > 0.2) (rest = place[i]), count++
  }
  return count
}

test('in the first group the man changes legs or arms at least twice, and the old woman turns from hips and chest', () => {
  const waiting = new Waiting(cast(0), true, undefined, cast(0).map((m) => hands(m.person)), here)
  const chest: number[] = [], hips: number[] = []
  const man: Frame[] = []
  for (let i = 0; i < 26 * 60; i++) {
    waiting.step()
    if (i < 360) continue
    man.push(waiting.people[1].frame)
    const a = waiting.people[0].frame.angles
    hips.push(a.pelvis!.turn! / deg)
    chest.push((a.pelvis!.turn! + a.spine!.twist!) / deg)
  }
  expect(changes(man)).toBeGreaterThanOrEqual(2)
  expect(Math.max(...chest) - Math.min(...chest)).toBeGreaterThan(5)
  expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(3)
}, 120_000)

test.each([0, 1, 2, 3, 4, 5, 6, 7])('the furthest sways of the recordings topple nobody of group %i', (number) => {
  const step = Wait.prototype.step
  let tick = 0
  const spy = vi.spyOn(Wait.prototype, 'step').mockImplementation(function (this: Wait, ...given) {
    return { ...step.apply(this, given), ahead: tick % 480 < 240 ? -0.09 : 0.07 }
  })
  const waiting = new Waiting(cast(number), true, undefined, undefined, here)
  const start = waiting.people.map((p) => at(p.frame, 'pelvis')[1])
  let away = 0, sunk = 0
  for (; tick < 16 * 60; tick++) {
    waiting.step()
    waiting.people.forEach(({ frame }, i) => {
      const hips = at(frame, 'pelvis')
      sunk = Math.max(sunk, start[i] - hips[1])
      for (const f of ['foot_l', 'foot_r']) away = Math.max(away, Math.hypot(at(frame, f)[0] - hips[0], at(frame, f)[2] - hips[2]))
    })
  }
  spy.mockRestore()
  expect(away).toBeLessThan(0.4)
  expect(sunk).toBeLessThan(0.05)
}, 120_000)

/** What both hands do, one word for the two, and from which second on. What lasts less than 0.7 s belongs to the one before, as in the recordings. */
type Pose = { hands: string[]; from: number; to: number }
const poses = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((number) => {
  const waiting = new Waiting(cast(number), true, undefined, undefined, here), out: Pose[][] = waiting.people.map(() => [])
  for (let i = 0; i < 66 * 60; i++) {
    waiting.step()
    if (i >= 360) waiting.people.forEach((p, k) => {
      const hold = p.life!['moment'].hold, t = i / 60 - 6, last = out[k].at(-1)
      const hands = (['l', 'r'] as const).map((s) => WAYS.find((w) => hold[s][w] > 0.5) ?? '')
      if (last?.hands.join() === hands.join()) last.to = t
      else out[k].push({ hands, from: t, to: t })
    })
  }
  return out
})

test('no hand waits halfway: what takes two hands never has one alone for longer than the change itself', () => {
  const alone = ([a, b]: string[]) => (['behind', 'front', 'cross'] as const).some((w) => (a === w) !== (b === w) && !(w === 'cross' && (a === 'face' || b === 'face')))
  for (const one of poses) for (const p of one) if (alone(p.hands)) expect(p.to - p.from).toBeLessThan(1.5)
})

test('arms are left alone for as long as in the recordings', () => {
  const changes = poses.map((one) => {
    const kept: Pose[] = []
    for (const p of one) {
      const last = kept.at(-1)
      if (last && (p.to - p.from < 0.7 || last.hands.join() === p.hands.join())) last.to = p.to
      else kept.push({ ...p })
    }
    return kept.slice(1).map((p) => p.from)
  })
  const windows = (seconds: number) => changes.flatMap((at) => Array.from({ length: 60 - seconds }, (_, a) => at.filter((t) => t >= a && t < a + seconds).length))
  const share = (all: number[], is: (n: number) => boolean) => all.filter(is).length / all.length
  // of the fifty people: 59 of 100 stretches of five seconds have no change, 42 of 100 of ten seconds, and 4 of 100 of five seconds have three or more
  expect(Math.abs(share(windows(5), (n) => !n) - 0.59)).toBeLessThan(0.08)
  expect(Math.abs(share(windows(10), (n) => !n) - 0.42)).toBeLessThan(0.08)
  expect(share(windows(5), (n) => n >= 3)).toBeLessThan(0.045)
})
