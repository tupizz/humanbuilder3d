/** Whoever crouches: how long it takes, and that somebody who stays down goes on living there. */
import { describe, expect, test } from 'vitest'
import { bone } from '../../body/skeleton.ts'
import type { PersonPatch } from '../../person/person.ts'
import { intrusion, known, record, slide, type Moment } from '../analyse.ts'
import { FIVE } from '../scenarios.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'
import { body, FPS, RUNNERS } from './testing.ts'

const GO = 1, STOP = 6

describe('how long a crouch takes', () => {
  /** seconds from 5 to 95 % of the way down, and of the way up */
  const taken = (patch: PersonPatch, seed: number) => {
    const { person, rig } = body(patch, seed), m = record(rig, person, [{ at: GO, command: { action: 'crouch', depth: 1 } }, { at: STOP, command: { action: 'stop' } }], 10), h = m.map((x) => x.frame.com[1])
    const top = h[GO * FPS - 1], low = Math.min(...h), at = (share: number, from: number, down: boolean) => h.findIndex((y, i) => i >= from && (down ? y < top - share * (top - low) : y > low + share * (top - low))) / FPS
    return { down: at(0.95, GO * FPS, true) - at(0.05, GO * FPS, true), up: at(0.95, STOP * FPS, false) - at(0.05, STOP * FPS, false) }
  }
  test('ten people of one size do not go down in one time', () => {
    const all = Array.from({ length: 10 }, (_, i) => taken(FIVE.man, i + 1).down).sort((a, b) => a - b)
    // there are two recordings: six of the ten took 0.92 or 0.93 s before they had a pace of their own
    expect(Math.max(...all.map((t) => all.filter((o) => o >= t && o <= t + 0.031).length))).toBeLessThan(5)
    expect(all[9] / all[0]).toBeLessThan(1.8)
  })
  // one of the two recordings begins upright, and got the time to bow that only the other needs: up to a second half bent, and then down at once
  test.each(RUNNERS)('%s: nobody waits half bent and then drops', (_, patch, seed) => {
    const { person, rig } = body(patch, seed), m = new People(rig, person, known, drawOf(seed)), leg = rig.measures.joints.hip[1] - rig.measures.joints.ankle[1], old = person.age > 65
    for (let turn = 0; turn < 2; turn++) {
      for (let i = 0; i < 4 * FPS; i++) m.advance(1 / FPS)
      m.command({ action: 'crouch', depth: 1 })
      const h = Array.from({ length: 3 * FPS }, () => m.advance(1 / FPS).world.position[bone('pelvis')][1] / leg), low = Math.min(...h), at = (share: number) => h.findIndex((y) => y < h[0] - share * (h[0] - low)) / FPS
      expect(at(0.1)).toBeLessThan(old ? 0.7 : 0.5)
      // the other recorded one was down 0.6 to 0.7 s after the hips began to go
      expect(at(0.95) - at(0.1)).toBeGreaterThan(0.6)
      m.command({ action: 'stop' })
    }
  })
  // Fukagawa et al. 2012, 22 people of 21 to 75: the old take longer, most of all on the way down
  test('at 75 it takes longer than at 30, most of all on the way down', () => {
    const young = taken({ ...FIVE.man, age: 30 }, 1), old = taken({ ...FIVE.man, age: 75 }, 1)
    expect(old.down / young.down).toBeGreaterThan(1.2)
    expect(old.up / young.up).toBeGreaterThan(1.08)
    expect(old.down / young.down).toBeGreaterThan(old.up / young.up)
  })
})

describe('somebody who stays down', () => {
  const LONG = 24, DOWN = 3
  /** where the hips are over the feet, -1 over the right one to 1 over the left one; how far chest and hips are apart ahead, metres; and the frames */
  const down = (patch: PersonPatch, seed: number, long = LONG) => {
    const { person, rig } = body(patch, seed), m = new People(rig, person, known, drawOf(seed))
    for (let i = 0; i < FPS; i++) m.advance(1 / FPS)
    m.command({ action: 'crouch', depth: 1 })
    return Array.from({ length: long * FPS }, () => {
      const f = m.advance(1 / FPS), { l, r } = f.feet, at = (n: string) => f.world.position[bone(n)], hips = at('pelvis')
      return { over: ((hips[0] - (l.ankle[0] + r.ankle[0]) / 2) * 2) / (l.ankle[0] - r.ankle[0]), chest: at('spine_03')[1] - hips[1], hands: { l: at('hand_l'), r: at('hand_r') }, hips, soles: m.soles(f), f, rig }
    })
  }
  type Down = ReturnType<typeof down>
  /** how often the weight goes from one leg over to the other: 50 people waiting let it lie for 2 to 4 seconds, the calm ones longer */
  const swaps = (m: Down) => { let side = 0, n = 0; for (const { over } of m.slice(DOWN * FPS)) { const now = over > 0.08 ? 1 : over < -0.08 ? -1 : 0; if (now && now !== side) (n += side ? 1 : 0), (side = now) } return n }
  /** breaths a minute, from how often the chest comes up through its middle */
  const breaths = (m: Down) => { const v = m.slice(DOWN * FPS).map((q) => q.chest), w = FPS * 3, flat = v.map((x, i) => { const near = v.slice(Math.max(0, i - w), i + w); return x - near.reduce((a, b) => a + b) / near.length }); let n = 0, up = false; for (const x of flat) if (!up && x > 0.0015) (up = true), n++; else if (up && x < -0.0015) up = false; return (n / (v.length / FPS)) * 60 }
  test.each(RUNNERS)('%s: breathes, and the weight goes from one leg to the other', (_, patch, seed) => {
    const m = down(patch, seed), old = patch.age! > 65
    expect(breaths(m)).toBeGreaterThan(10)
    expect(breaths(m)).toBeLessThan(20)
    expect(swaps(m)).toBeGreaterThan(old ? 0 : 2)
    expect(swaps(m)).toBeLessThan(old ? 5 : 12)
    // and nothing else gives way for it
    const from = m[DOWN * FPS], still = m.slice(DOWN * FPS)
    for (const s of ['l', 'r'] as const) expect(Math.max(...still.map((q) => Math.hypot(...[0, 1, 2].map((k) => q.soles[s].ball[k] - from.soles[s].ball[k]))))).toBeLessThan(0.005)
    for (let i = 0; i < still.length; i += 12) expect(intrusion(still[i].rig, still[i].f).depth).toBeLessThan(0.005)
  })
  test('no two of them at the same moments', () => {
    const all = [1, 2, 3, 4, 5].map((seed) => down(FIVE.man, seed, 12).slice(DOWN * FPS).map((q) => q.over))
    for (let i = 0; i < 5; i++) for (let k = 0; k < i; k++) expect(Math.sqrt(all[i].reduce((a, v, t) => a + (v - all[k][t]) ** 2, 0) / all[i].length)).toBeGreaterThan(0.05)
  })
  test('one hand sets off for its thigh before the other, by a time of their own', () => {
    const lags = Array.from({ length: 10 }, (_, i) => {
      const m = down(FIVE.man, i + 1, 3), leaves = (s: 'l' | 'r') => { const off = (q: Down[0]) => q.hands[s][2] - q.hips[2]; return m.findIndex((q) => off(q) - off(m[0]) > 0.12) / FPS }
      return leaves('l') - leaves('r')
    })
    for (const lag of lags) expect(Math.abs(lag)).toBeGreaterThan(0.03)
    for (const lag of lags) expect(Math.abs(lag)).toBeLessThan(0.35)
    expect(lags.filter((v) => v > 0).length).toBeGreaterThan(1)
    expect(lags.filter((v) => v < 0).length).toBeGreaterThan(1)
    expect(new Set(lags.map((v) => Math.abs(Math.round(v * FPS)))).size).toBeGreaterThan(4)
  })
})

describe.each(['man', 'small', 'heavy', 'old'] as const)('%s who stays down with the hands on the thighs', (name) => {
  const { person, rig } = body(FIVE[name], 3), m = record(rig, person, [{ at: 0.5, command: { action: 'crouch', depth: 1 } }], 18).slice(5 * FPS)
  const range = (of: (x: Moment) => number) => { const v = m.map(of); return Math.max(...v) - Math.min(...v) }
  const at = (x: Moment, n: string) => x.frame.world.position[bone(n)]
  test('breathes and sways a little, and never trembles', () => {
    const lean = (x: Moment) => Math.atan2(at(x, 'spine_03')[2] - at(x, 'pelvis')[2], at(x, 'spine_03')[1] - at(x, 'pelvis')[1]) / (Math.PI / 180)
    expect(range(lean)).toBeGreaterThan(0.6)
    expect(range(lean)).toBeLessThan(4)
    // half of the time 50 people who waited had two thirds of the weight on one leg: the hips a sixth of the way between the feet off their middle, to either side
    const { l, r } = m[0].frame.feet, aside = range((x) => at(x, 'pelvis')[0]), ahead = range((x) => at(x, 'pelvis')[2])
    expect(aside).toBeGreaterThan(0.004)
    expect(aside).toBeLessThan((l.ankle[0] - r.ankle[0]) / 3)
    expect(ahead).toBeLessThan(0.03)
    // a tremble of a millimetre, 8 times a second, is 2.5 m/s2
    const chest = m.map((x) => at(x, 'spine_03')), pull = (v: typeof chest) => Math.max(...v.slice(2).map((c, i) => Math.hypot(...[0, 1, 2].map((k) => c[k] - 2 * v[i + 1][k] + v[i][k])) * FPS * FPS))
    expect(pull(chest.map(([x, y, z], i) => [x + 0.001 * Math.sin((i / FPS) * 8 * 2 * Math.PI), y, z]))).toBeGreaterThan(1.5)
    expect(pull(chest)).toBeLessThan(1)
  })
  test('keeps feet and hands where they lie', () => {
    expect(slide(m)).toBeLessThan(0.001)
    for (const s of ['l', 'r']) {
      expect(range((x) => Math.hypot(...at(x, `hand_${s}`).map((v, k) => v - at(x, `calf_${s}`)[k])))).toBeLessThan(0.006)
    }
  })
})
