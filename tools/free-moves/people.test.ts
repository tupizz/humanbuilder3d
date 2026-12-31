import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { readGesture, type GestureFile } from '../../src/motion/real/gestureFile.ts'
import { recordings, type Reach } from './recordings.ts'

/** The whole way from a package of recordings to the three files the library loads, on made up people. */
const dir = mkdtempSync(join(tmpdir(), 'recordings-'))
const files = ['wave', 'talk', 'point'] as const
const run = (out: string) => execFileSync('node', ['tools/free-moves/people.ts', dir, out, ...files], { encoding: 'utf8', stdio: 'pipe' })
const read = (out: string) => files.map(name => readFileSync(join(out, name + '.json'), 'utf8'))
// Three people. The median of their own medians is 0.8 s, the median of all the reaches would be 0.5 s.
const reaches: Reach[] = [
  ...Array.from({ length: 6 }, (): Reach => ({ person: 'p01', column: 3, hand: 'RIGHT', rise: 0.5, head: 0.2 })),
  { person: 'p02', column: 1, hand: 'LEFT', rise: 0.8, head: 0.2 },
  { person: 'p03', column: 4, hand: 'RIGHT', rise: 1.1, head: 0.2 },
]
let wave: GestureFile, talk: GestureFile, point: GestureFile
beforeAll(() => {
  recordings(dir, reaches)
  run(join(dir, 'a'));
  [wave, talk, point] = read(join(dir, 'a')).map((text, i) => readGesture(files[i], JSON.parse(text)))
}, 120_000)
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test('the same recordings give the same bytes', () => {
  run(join(dir, 'b'))
  expect(read(join(dir, 'b'))).toEqual(read(join(dir, 'a')))
})
test('a folded forearm comes out as an elbow of 100 degrees beside a hanging upper arm, in both skeletons', () => {
  for (const file of [wave, talk]) {
    const spoken = file.pieces.filter(t => t.kind !== 'listen'), elbows = spoken.flatMap(t => t.rows.flatMap(r => [r[3], r[10]]))
    expect(Math.max(...elbows)).toBe(1000)
    expect(Math.min(...elbows)).toBe(0)
    for (const row of spoken.flatMap(t => t.rows)) for (const j of [0, 1, 7, 8]) expect(Math.abs(row[j])).toBeLessThanOrEqual(1)
  }
})
test('a reach is summed up person by person, so whoever repeats it most does not weigh more', () => {
  const { rise, elbow, headLead, headShare, curve } = point.point!
  expect(rise[1]).toBeCloseTo(0.8, 2)
  expect(rise[0]).toBeGreaterThan(0.5)
  expect(rise[2]).toBeLessThan(1.1)
  for (const x of elbow) expect(x).toBeCloseTo(0, 0)
  // The head turns half of the way there.
  for (const x of headShare) expect(x).toBeCloseTo(0.5, 2)
  expect(headLead[1]).toBeGreaterThan(0.15)
  expect(headLead[1]).toBeLessThan(0.35)
  expect((curve as number[][])[20][1]).toBeCloseTo(0.5, 1)
})
test('the hand sets off and arrives without a jolt, and its speed never jumps between two points of the curve', () => {
  const curve = point.point!.curve as number[][]
  expect(curve.length).toBeGreaterThanOrEqual(21)
  for (const k of [0, 1, 2]) {
    const speed = curve.slice(1).map((r, i) => (r[k] - curve[i][k]) * (curve.length - 1)), top = Math.max(...speed)
    expect(speed[0]).toBeLessThan(0.1 * top)
    expect(speed.at(-1)).toBeLessThan(0.1 * top)
    for (const [i, v] of speed.entries()) if (i) expect(Math.abs(v - speed[i - 1])).toBeLessThan(0.15 * top)
  }
})
test('nothing in the files tells the people apart', () => {
  expect(JSON.stringify(point)).not.toMatch(/p0\d|csv/)
  expect(point.pieces).toEqual([])
})
test('a recording that is not the one we checked is refused', () => {
  appendFileSync(join(dir, '100style/Waving_ID.bvh'), '\n')
  expect(() => run(join(dir, 'c'))).toThrow(/checksum/i)
})

test('the exported fit tracks the two distinct columns, with level chests and a two-degree miss', () => {
  expect(point.point!.chestLine).toEqual({ min: 35, max: 70, intercept: 0, slope: 0 })
  expect(point.point!.eyeError).toEqual([2, 2, 2])
  expect(point.point!.index).toEqual({ up: -1, out: 0 })
})
