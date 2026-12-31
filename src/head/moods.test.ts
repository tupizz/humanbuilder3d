/** What the eyes show in an expression, over people whose eyes are more and less open. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { createPerson } from '../person/person.ts'
import { LID_REACH, LIDS, poser, prepareBase, type Expression } from './base/face.ts'
import { unpack } from './base/file.ts'
import { expressionOf, lidFall, MOODS } from './moods.ts'

const base = prepareBase(await unpack(readFileSync(new URL('./data/head-1.bin', import.meta.url))))
/** millimetres on somebody: half a pupil, half an iris, and from the middle of the eyeball to the iris */
const PUPIL = 1.8, IRIS = 5.9, FAR = 13.1, DEG = Math.PI / 180

/** Where the lids stand over the middle of the pupil, millimetres: the moves of the lids and of the face one on top of the other, as the page adds them up. `pitch` is that of the eye in its head. */
function eye(seed: number, sex: 0 | 1, age: number, name: 'tired' | 'attention', pitch: number) {
  const make = poser(base, createPerson(seed, { sex, age })), rest = make().head, [x, y] = rest.eyes[0], lines = (e: Expression) => make(e).head.lashes.slice(0, 2)
  const poses = [expressionOf(name), LIDS.shut, LIDS.half, LIDS.down].map(lines), open = (Math.max(...rest.lashes[0].map((p) => p[1])) - y) * 1000
  const shut = lidFall((MOODS[name] as { lids?: number }).lids ?? 0, open), half = 4 * shut * (1 - shut), shares = [1, shut - half / 2, half, (Math.max(0, -pitch) / LID_REACH.down) * (1 - shut)]
  const middle = y * 1000 + FAR * Math.sin(pitch * DEG)
  const [upper, lower] = [0, 1].map((lid) => {
    const line = rest.lashes[lid].map((p, i) => p.map((v, k) => v + poses.reduce((sum, pose, j) => sum + shares[j] * (pose[lid][i][k] - v), 0))).sort((a, b) => a[0] - b[0]), i = line.findIndex((p) => p[0] >= x), [a, b] = [line[i - 1], line[i]]
    return (a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])) * 1000 - middle
  })
  return { upper, lower }
}
const people = [22, 35, 48, 60, 70, 82].flatMap((age, i) => ([0, 1] as const).map((sex) => [(i + 1) * 37, sex, age] as const))

test('a tired lid rests on the pupil and leaves more than half of it, and no white lies under the iris', () => {
  const eyes = people.map((who) => eye(...who, 'tired', -6))
  for (const { upper, lower } of eyes) {
    expect(upper).toBeGreaterThan(0)
    expect(upper).toBeLessThan(PUPIL + 0.5)
    expect(lower).toBeGreaterThan(-IRIS)
  }
  expect(eyes.filter(({ upper }) => upper < PUPIL).length).toBeGreaterThan(people.length * 0.7)
}, 60_000)

test('attention opens the eye without a white over the iris, or it is fright', () => {
  for (const who of people) expect(eye(...who, 'attention', 0).upper).toBeLessThan(IRIS + 0.2)
}, 60_000)
