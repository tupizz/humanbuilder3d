/** A breath against what was measured in people: the air it takes, and how that is shared between ribs and belly. */
import { describe, expect, test } from 'vitest'
import { figure } from '../../tools/preview/subjects/learned.ts'
import { breathing } from '../motion/stand.ts'
import { createPerson } from '../person/person.ts'
import { breaths } from './breath.ts'
import type { Shape } from './live.ts'
import { bone, BONES } from './skeleton.ts'
import { signedVolume } from './topology.ts'

const PEOPLE = {
  man: createPerson(1, { sex: 1, age: 30, height: 1.78, fat: 0.2 }),
  heavy: createPerson(2, { sex: 1, age: 45, height: 1.72, fat: 0.42 }),
  small: createPerson(3, { sex: 0, age: 25, height: 1.5, fat: 0.2 }),
  woman: createPerson(4, { sex: 0, age: 70, height: 1.62, fat: 0.4 }),
}
/** litres of a quiet breath: 7 ml for each kilogram that the stature stands for */
const AIR = { man: 0.514, heavy: 0.475, small: 0.302, woman: 0.381 }

describe.each(Object.entries(PEOPLE))('%s', (name, person) => {
  const { joined, rest } = figure(person), { positions, indices, skinIndex, skinWeight } = joined
  const shapes = breaths(joined, rest, person)
  const air = (s: Shape, w: number) => {
    const moved = positions.slice()
    s.ids.forEach((v, i) => { for (let k = 0; k < 3; k++) moved[v * 3 + k] += w * s.delta[i * 6 + k] })
    return (signedVolume(moved, indices) - signedVolume(positions, indices)) * 1000
  }
  const size = (s: Shape, i: number) => Math.hypot(...s.delta.subarray(i * 6, i * 6 + 3))

  test('takes the air of a quiet breath, 58 % of it with the ribs', () => {
    const ribs = air(shapes.ribs, 0.5) - air(shapes.ribs, -0.5), belly = air(shapes.belly, 0.5) - air(shapes.belly, -0.5)
    expect(ribs + belly).toBeCloseTo(AIR[name as keyof typeof AIR], 2)
    expect(ribs / (ribs + belly)).toBeCloseTo(0.58, 2)
  })

  test('is only noticed by who looks for it', () => {
    for (const s of Object.values(shapes)) {
      const most = Math.max(...Array.from(s.ids, (_, i) => size(s, i)))
      expect(most).toBeGreaterThan(0.0015)
      expect(most).toBeLessThan(0.007)
    }
  })

  test('leaves arms, legs, head and the middle of the back alone', () => {
    const limb = new Set(BONES.flatMap((n, i) => (/^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|calf|foot|ball|head|jaw)/.test(n) ? [i] : [])))
    for (const s of Object.values(shapes)) s.ids.forEach((v, i) => {
      let share = 0
      for (let k = v * 4; k < v * 4 + 4; k++) if (limb.has(skinIndex[k])) share += skinWeight[k]
      if (share > 0.95) expect(size(s, i)).toBeLessThan(0.0002)
      if (Math.abs(positions[v * 3]) < 0.02 && positions[v * 3 + 2] < rest[bone('spine_02')][2] - 0.01) expect(size(s, i)).toBeLessThan(0.0002)
    })
  })

  test('tears no neighbours apart', () => {
    for (const s of Object.values(shapes)) {
      const at = new Map(Array.from(s.ids, (v, i) => [v, i])), of = (v: number, k: number) => (at.has(v) ? s.delta[at.get(v)! * 6 + k] : 0)
      let worst = 0
      for (let t = 0; t < indices.length; t += 3) for (let e = 0; e < 3; e++) {
        const a = indices[t + e], b = indices[t + ((e + 1) % 3)], long = Math.hypot(...[0, 1, 2].map((k) => positions[a * 3 + k] - positions[b * 3 + k]))
        if (long > 0.002) worst = Math.max(worst, Math.hypot(...[0, 1, 2].map((k) => of(a, k) - of(b, k))) / long)
      }
      expect(worst).toBeLessThan(0.12)
    }
  })
})

test('one breath runs into the next without a jump, whatever their depths', () => {
  let before = breathing({ phase: 0, depth: 0.85 })
  for (const depth of [0.85, 1.15, 0.9]) for (let phase = 0; phase < 1; phase += 1 / 240) {
    const now = breathing({ phase, depth })
    expect(Math.abs(now - before)).toBeLessThan(0.05)
    before = now
  }
})
