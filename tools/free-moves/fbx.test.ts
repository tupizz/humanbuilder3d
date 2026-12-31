import { reduce } from './reduce.ts'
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

test('a nod below a rotated root stays in the sagittal plane and leaves the chest still', () => {
  const file = sample().replace('Bip01 Neck','Bip01 Spine2')
    .replace('\tAnimationCurve: 100', '\tModel: 9, "Model::Bip01 Neck", "LimbNode" {\n\t}\n\tModel: 10, "Model::Bip01 Head", "LimbNode" {\n\t}\n\tAnimationCurve: 100')
    .replace('101,4,"Lcl Rotation"', '101,10,"Lcl Rotation"\n\tC: "OO",9,2\n\tC: "OO",10,9')
    .replace('0,-90','0,12')
  const frames = read(file)
  expect(frames[0].rise.r).toBeCloseTo(0)
  const take = reduce('nod', 'listen', 'l', frames, 30)
  expect(take.body.at(-1)!.slice(0, 6).map(Math.abs)).toEqual([0, 0, 0, 120, 0, 0])
})
