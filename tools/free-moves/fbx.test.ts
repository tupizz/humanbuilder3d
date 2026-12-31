import { expect, test } from 'vitest'
import { readArms } from './fbx.ts'
import { sample } from './fixture.ts'

const read = (file: string) => readArms(new TextEncoder().encode(file).buffer, 30)
test('a rotated skeleton in centimetres gives the bend of each elbow in radians, including the last key', () => {
  const frames = read(sample())
  expect(frames).toHaveLength(31)
  for (const [i, f] of frames.entries()) {
    expect(f.r.elbow).toBeCloseTo(Math.PI * i / 60, 5)
    expect(f.l.elbow).toBeCloseTo(0, 5)
    expect(f.r.flex).toBeCloseTo(0, 5)
    expect(f.r.rot).toBeCloseTo(0, 5)
  }
})
test('a missing wrist, unanimated skeleton or mesh is refused', () => {
  expect(() => read(sample().replace('R Hand', 'R Socket'))).toThrow(/hand/i)
  expect(() => read(sample().replace(/\tAnimationCurve:[\s\S]*?\n}\nConnections:/, '}\nConnections:'))).toThrow(/animat/i)
  expect(() => read(sample().replace('LimbNode', 'Mesh'))).toThrow(/mesh/i)
})
test('the wrist bend stays local as the right elbow lifts the hand', () => {
  for (const f of read(sample(true))) {
    expect(f.r.wrist).toBeCloseTo(Math.PI / 6, 5)
    expect(f.r.deviation).toBeCloseTo(0, 5)
    expect(f.r.pronation).toBeCloseTo(0, 5)
    expect(f.l.wrist).toBeUndefined()
  }
})
