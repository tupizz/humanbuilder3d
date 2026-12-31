/** What the eyes show in an expression, over people whose eyes are more and less open. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { faceOf, PEOPLE } from '../../tools/faces/pupil.ts'
import { createPerson } from '../person/person.ts'
import { LID_REACH, LIDS, poser, prepareBase, type Expression } from './base/face.ts'
import { unpack } from './base/file.ts'
import { expressionOf, lidFall, MOODS } from './moods.ts'

const base = prepareBase(await unpack(readFileSync(new URL('./data/head-1.bin', import.meta.url))))
/** millimetres on somebody: half an iris, and from the middle of the eyeball to the iris */
const IRIS = 5.9, FAR = 13.1, DEG = Math.PI / 180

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

/** a quarter of the people that tools/faces/eyes.ts goes through, with what a camera in front of them sees of each pupil */
const faces = PEOPLE.slice(0, 24).map((one) => faceOf(createPerson(one.seed, one)))
const middle = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1]

test('worry leaves both eyes awake, and so does doubt the one it narrows, also under a heavy lid', () => {
  for (const { whole, pupils } of faces) {
    const who = JSON.stringify(whole.head.eyes[0]), rest = pupils(null), worry = pupils('worry'), [, doubt] = pupils('doubt'), [, tired] = pupils('tired')
    for (const eye of [0, 1]) expect(worry[eye] / rest[eye], who).toBeGreaterThanOrEqual(0.8)
    expect(doubt / rest[1], who).toBeGreaterThanOrEqual(0.6)
    expect(doubt, who).toBeGreaterThanOrEqual(tired)
  }
}, 120_000)

test('a brow that has room under it comes down as far as it was asked to', () => {
  expect(faces.filter(({ brows }) => Math.min(...brows) === 1).length).toBeGreaterThan(faces.length / 3)
  expect(faces.filter(({ brows }) => Math.max(...brows) < 1).length).toBeGreaterThan(2)
})

test('a tired lid stops before the eye looks shut, and comes all of its way where there is room', () => {
  for (const { whole, pupils, lids } of faces) {
    const who = JSON.stringify(whole.head.eyes[0]), rest = pupils(null), tired = pupils('tired')
    for (const eye of [0, 1]) expect(tired[eye] / rest[eye], who).toBeGreaterThanOrEqual(0.25)
    // whoever is held back shows no more than that asks for
    if (lids < 1) expect(Math.min(...tired.map((v, eye) => v / rest[eye])), who).toBeLessThan(0.33)
  }
  expect(faces.filter(({ lids }) => lids === 1).length).toBeGreaterThan(faces.length / 2)
}, 120_000)

test('a tired lid rests on the pupil, and no white lies under the iris', () => {
  const seen = faces.flatMap(({ pupils }) => pupils('tired'))
  expect(Math.max(...seen)).toBeLessThan(0.8)
  expect(middle(seen)).toBeGreaterThan(0.35)
  expect(middle(seen)).toBeLessThan(0.6)
  for (const who of people) expect(eye(...who, 'tired', -6).lower).toBeGreaterThan(-IRIS)
}, 120_000)

test('doubt draws the mouth aside and does not smile, also on somebody whose mouth goes up at rest', () => {
  for (const { corners } of faces) {
    const rest = corners(null), doubt = corners('doubt')
    for (const side of [0, 1]) expect(doubt[side] - rest[side]).toBeLessThan(0.15)
  }
}, 120_000)

test('attention opens the eye without a white over the iris, or it is fright', () => {
  for (const who of people) expect(eye(...who, 'attention', 0).upper).toBeLessThan(IRIS + 0.2)
}, 60_000)
