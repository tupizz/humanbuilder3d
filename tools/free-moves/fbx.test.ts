import { expect, test } from 'vitest'
import { readArms } from './fbx.ts'

/** A metre high trunk. Right arm by the side and a forearm that bends from 0 to 90 degrees over one second.
 * The whole body is turned 40 degrees so reading in file coordinates would give the wrong answer. */
function sample(hand = false) {
  const joints: [string, number, number[], number[]?][] = [
    ['Bip01 Pelvis', 0, [0, 0, 0], [0, 40, 0]], ['Bip01 Neck', 1, [0, 100, 0]],
    ['Bip01 R UpperArm', 1, [-20, 80, 0]], ['Bip01 R Forearm', 3, [0, -30, 0]], ['Bip01 R Hand', 4, [0, -27, 0]],
    ['Bip01 L UpperArm', 1, [20, 80, 0]], ['Bip01 L Forearm', 6, [0, -30, 0]], ['Bip01 L Hand', 7, [0, -27, 0]],
  ]
  if (hand) {
    // Two knuckles, forearm neutral. Wrist bends 30 degrees towards the palm.
    joints[4][3] = [0, 0, 30]
    joints.push(['Bip01 R Finger1', 5, [0, -8, 3]], ['Bip01 R Finger4', 5, [0, -8, -3]])
  }
  const models = joints.map(([name, , p, r = [0, 0, 0]], i) => `\tModel: ${i + 1}, "Model::${name}", "LimbNode" {
\t\tProperties70:  {
\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${p.join()}
\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",${r.join()}
\t\t}
\t}`)
  return `; FBX 7.4.0 project file
FBXHeaderExtension:  {
\tFBXVersion: 7400
}
Objects:  {
${models.join('\n')}
\tAnimationCurve: 100, "AnimCurve::", "" {
\t\tKeyTime: *2 {
\t\t\ta: 0,46186158000
\t\t}
\t\tKeyValueFloat: *2 {
\t\t\ta: 0,-90
\t\t}
\t}
\tAnimationCurveNode: 101, "AnimCurveNode::R", "" {
\t}
\tAnimationLayer: 102, "AnimLayer::Base", "" {
\t}
\tAnimationStack: 103, "AnimStack::Raise", "" {
\t}
}
Connections:  {
${joints.map(([, parent], i) => `\tC: "OO",${i + 1},${parent}`).join('\n')}
\tC: "OP",100,101,"d|X"
\tC: "OP",101,4,"Lcl Rotation"
\tC: "OO",101,102
\tC: "OO",102,103
}
`
}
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
