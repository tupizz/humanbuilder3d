/** Who comes, goes and does something else in a crowd, told from the tables that the graphics chip reads. Two small people with clips made here, so that no file is needed. */
import { expect, test } from 'vitest'
import { writeFrames, writeNet, writePerson, rowBytes, type Clip, type CrowdFile, type Frame } from './format.ts'
import { CrowdLists, openCrowd } from './lists.ts'

const BONES = ['root', 'pelvis'], PAINTS = ['skin'], POINTS = 3, WALK = 1.4, STOP = 0.7
const clip = (name: string, at: number, frames: number, seconds: number, loops: boolean, metres: number, gone?: number[]): Clip => ({ name, at, frames, seconds, loops, metres, left: [], right: [], ...(gone && { gone }) })
/** The hips go up over a clip, so that the height of the hips tells which clip plays and how far it is. */
const frames = (n: number, low: number, high: number): Frame[] => Array.from({ length: n }, (_, i) => ({ turn: [[0, 0, 0, 1], [0, 0, 0, 1]], place: [[0, 0, 0], [0, low + ((high - low) * i) / n, 0]] }))
const lists = [frames(4, 1, 1), frames(10, 1, 1.5), frames(5, 1, 0.5)], bytes = lists.map(writeFrames), at = bytes.map((_, i) => bytes.slice(0, i).reduce((s, b) => s + b.length, 0))
const moves = [clip('stand', at[0], 4, 2, true, 0), clip('walk', at[1], 10, 1, true, WALK), clip('stop', at[2], 5, 1, false, STOP, [0, 0.3, 0.5, 0.65, STOP])]
const nets = [{ points: POINTS, triangles: 1 }, { points: POINTS, triangles: 1 }]
const someone = () => ({ seed: 1, sex: 0, age: 30, height: 1.7, weight: 60, hair: { cut: 'bob', style: null, curl: 'straight', helmet: true, cap: true }, skull: { centre: [0, 0, 0], radii: [0.1, 0.1, 0.1] }, moves })
const file: CrowdFile = { version: 1, nets, bones: BONES, parents: [-1, 0], zones: ['skin'], paints: PAINTS, carry: 2, row: rowBytes({ nets, bones: BONES, paints: PAINTS }), people: [someone(), someone()] }
const joined = (parts: Uint8Array[]): ArrayBuffer => Uint8Array.from(parts.flatMap((p) => [...p])).buffer
const net = writeNet({ indices: new Uint16Array([0, 1, 2]), zone: new Uint8Array(3), bone: new Uint8Array(6), share: new Uint8Array(6).fill(255) })
const points = { positions: new Float32Array(9), normals: new Float32Array(9).fill(1), tone: new Float32Array(3).fill(1), room: new Float32Array(3) }, row = writePerson({ points: [points, points], joints: new Float32Array(6), colors: new Uint8Array([200, 150, 120]) })
const data = openCrowd(file, joined([net, net]), joined([row, row]), joined(bytes))

const crowd = (most = 4) => new CrowdLists(data, { most })
/** Where the tables have the person of that line: the place of the root, and the height of the hips. */
const place = ({ bones }: CrowdLists, line: number) => { const o = line * 24; return { x: bones.data[o + 3], y: bones.data[o + 7], z: bones.data[o + 11], hips: bones.data[o + 12 + 7] } }
/** The pairs of `who` that are drawn with a net: a line and a person. */
const drawn = ({ who, counts }: CrowdLists, k: number) => Array.from({ length: counts[k] }, (_, i) => [...who.data.subarray((k * who.width + i) * 2, (k * who.width + i) * 2 + 2)])

test('whoever is told to do something else ends their turn, and goes on from where they are', () => {
  const all = crowd(), one = all.add({ person: 1, at: [2, 0.25, 3], facing: Math.PI / 2, moves: ['walk'] }), seen: { t: number; doing: string; x: number; hips: number }[] = []
  for (let i = 0; i <= 180; i++) {
    all.step(i ? 1 / 60 : 0)
    if (i === 21) all.play(one, ['stop', 'stand'])
    const p = place(all, 0)
    expect(p.z).toBeCloseTo(3, 5)
    expect(p.y).toBeCloseTo(0.25, 5)
    seen.push({ t: i / 60, doing: one.doing, x: p.x, hips: p.hips })
  }
  // told at 0.35 s, they walk to the end of the turn of one second, stop for one more, and stand from then on
  expect(seen.filter((s) => s.doing === 'walk').at(-1)!.t).toBeCloseTo(1, 1)
  expect(seen.filter((s) => s.doing === 'stop').at(-1)!.t).toBeCloseTo(2, 1)
  // nobody goes faster than the fastest of the two clips, and so nobody jumps
  const fastest = Math.max(WALK / 1, (0.3 * 4) / 1) / 60
  for (let i = 1; i < seen.length; i++) { expect(seen[i].x - seen[i - 1].x).toBeGreaterThan(-1e-5); expect(seen[i].x - seen[i - 1].x).toBeLessThan(fastest + 1e-5) }
  expect(seen.at(-1)!.x).toBeCloseTo(2 + WALK + STOP, 4)
  expect(one.at[0]).toBeCloseTo(2 + WALK + STOP, 4)
  expect(one.at.slice(1)).toEqual([0.25, expect.closeTo(3, 5)])
})

test('they turn and move only when the new list begins, or at once when asked', () => {
  const all = crowd(), one = all.add({ moves: ['walk'] })
  all.step(0.25)
  all.play(one, ['walk'], { facing: Math.PI / 2 })
  all.step(0.5)
  expect(one.facing).toBe(0)
  expect(place(all, 0)).toMatchObject({ x: 0, z: expect.closeTo(0.75 * WALK, 4) })
  all.step(0.75)
  expect(one.facing).toBeCloseTo(Math.PI / 2)
  expect(place(all, 0)).toMatchObject({ x: expect.closeTo(0.5 * WALK, 4), z: expect.closeTo(WALK, 4) })
  all.play(one, ['stand'], { at: [7, 0, -7], now: true })
  all.step(0)
  expect(one.at).toEqual([7, 0, -7])
  expect(one.doing).toBe('stand')
})

test('the simple net draws who is small, and nobody flickers between the two', () => {
  // 1,000 pixels to a meter at one meter: somebody of 1.70 m is 54 pixels tall at 31.5 m, and 57.2 at 29.7
  const eye = { x: 0, y: 0.9, z: 0, pixels: 1000 }, all = crowd()
  all.add({ person: 0, at: [0, 0, -10] })
  all.add({ person: 1, at: [0, 0, -60] })
  const walker = all.add({ person: 0, at: [0, 0, -29], facing: Math.PI, moves: [{ clip: 'walk', turns: 3 }, 'stand'] })
  const near: boolean[] = []
  for (let i = 0; i < 30; i++) { all.step(0.1, eye); near.push(drawn(all, 0).some(([line]) => line === 2)) }
  expect(drawn(all, 0)).toEqual([[0, 0]])
  expect(drawn(all, 1)).toEqual([[1, 1], [2, 0]])
  // they went over once, and a step back does not bring them back
  expect(near.filter((v, i) => i && v !== near[i - 1])).toHaveLength(1)
  all.play(walker, ['stand'], { at: [0, 0, -30.5], now: true })
  all.step(0, eye)
  expect(drawn(all, 1)).toContainEqual([2, 0])
  all.play(walker, ['stand'], { at: [0, 0, -29], now: true })
  all.step(0, eye)
  expect(drawn(all, 0)).toContainEqual([2, 0])
})

test('a thousand come and go in the same tables, and whoever stays is not touched', () => {
  const all = crowd(3), { bones, who } = all, held = [bones.data, who.data], stays = all.add({ person: 1, at: [5, 0, 5] })
  let guest = all.add({ person: 0, at: [-5, 0, -5] })
  for (let i = 0; i < 1000; i++) {
    all.remove(guest)
    guest = all.add({ person: i % 2, at: [i, 0, -1] })
    all.step(1 / 60)
    const lines = drawn(all, 0)
    expect(lines).toHaveLength(2)
    expect(new Set(lines.map(([line]) => place(all, line).x))).toEqual(new Set([5, i]))
    expect(lines.find(([line]) => place(all, line).x === 5)![1]).toBe(1)
  }
  expect([all.bones.data, all.who.data]).toEqual(held)
  expect(all.bones.data).toBe(held[0])
  all.remove(stays)
  all.remove(guest)
  all.step(0)
  expect([...all.counts]).toEqual([0, 0])
  expect(all.people).toHaveLength(0)
})

test('what cannot be is refused with a reason', () => {
  const all = crowd(1), one = all.add()
  expect(() => all.add()).toThrow(/room for 1 /)
  expect(() => all.play(one, ['fly'])).toThrow(/"fly".*stand, walk, stop/)
  expect(() => all.play(one, [])).toThrow(/at least one/)
  expect(() => all.play(one, [{ clip: 'stop', turns: 2 }])).toThrow(/does not loop/)
  expect(() => all.play(one, [{ clip: 'walk', turns: 0.5 }])).toThrow(/turns/)
  expect(() => all.step(NaN)).toThrow(/seconds/)
  all.remove(one)
  expect(() => all.play(one, ['walk'])).toThrow(/not in this crowd/)
  expect(() => crowd(1).add({ person: 2 })).toThrow(/2 people/)
})
