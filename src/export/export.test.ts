import { expect, test } from 'vitest'
import { cast } from '../character/cast/index.ts'
import { requested } from './licences.ts'
import { createCharacter, writeCharacter } from '../character/character.ts'
import { MOVES, type MoveName } from '../character/lists.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { forward } from '../body/pose.ts'
import { grounded, POSES } from '../body/poses.ts'
import { measure } from '../person/measure.ts'
import { personOf } from '../character/character.ts'
import { exportGLB } from './index.ts'
import { restJoints } from '../body/rig.ts'

const who = createCharacter({ person: { seed: 41, sex: 'female', hair: { style: 'bob' } }, name: 'Luísa', mood: { name: 'laugh' } })
const cmu = new Set(['steps.json', 'run.json', 'acts.json'])

test('a restricted request fails before building a person, even when a free move is also requested', async () => {
  for (const name of Object.keys(MOVES) as MoveName[]) {
    if (name === 'walk' || !MOVES[name].data.some(f => cmu.has(f))) continue
    const { selections, skipped } = requested(new Set(['gait.json']), { name }, ['walk'])
    expect(selections.map(s => s.move.name)).toEqual(['walk'])
    expect(skipped).toEqual([{ name, reason: expect.stringMatching(/CMU.*\.json.*converted/i) }])
    await expect(exportGLB(who, { moves: ['walk', name] })).rejects.toThrow(/CMU.*\.json.*converted/i)
  }
  await expect(exportGLB(who, { moves: ['constructor' as MoveName] })).rejects.toThrow(/unknown/i)
  await expect(exportGLB({ ...who, version: 3 } as never)).rejects.toHaveProperty('problems')
})

test('a move with free data still needs a dedicated exporter', async () => {
  const moves = MOVES as Record<string, unknown>
  moves.future = { data: ['gait.json'], options: {} }
  try {
    const future = { name: 'future' as MoveName }
    expect(requested(new Set(['gait.json']), future).skipped).toContainEqual({ name: 'future', reason: expect.stringMatching(/does not know/) })
    expect(requested(new Set(), future, []).skipped).toContainEqual({ name: 'future', reason: expect.stringMatching(/license.*gait/) })
    expect(() => requested(new Set(), future, [future.name])).toThrow(/license.*gait/)
    await expect(exportGLB(who, { moves: ['future' as MoveName] }).then(() => undefined)).rejects.toThrow(/exporter.*does not know.*future/i)
  } finally { delete moves.future }
})

test('a running character still exports at rest without a restricted clip', async () => {
  const lila = cast.find(c => c.id === 'lila')!.character
  for (const options of [undefined, { moves: [] }]) {
    const { glb, skipped } = await exportGLB(lila, options)
    expect(skipped).toContainEqual({ name: 'run', reason: expect.stringMatching(/CMU.*run.json/) })
    const clips = parse(glb).animations.map(a => a.name)
    expect(clips[0]).toBe('stand')
    expect(clips).not.toContain('run')
    if (options) expect(clips).toHaveLength(1)
  }
}, 60_000)

interface Node { name: string; children?: number[]; translation: number[]; rotation: [number, number, number, number] }
interface Mesh { name: string; primitives: {indices: number; attributes: Record<string, number>; targets?: { POSITION: number }[]}[]; extras?: { targetNames: string[] } }
interface Data {
  asset: { copyright: string }; buffers: { byteLength: number; uri?: string }[]
  nodes: Node[]; skins: { joints: number[] }[]; meshes: Mesh[]
  accessors: { bufferView?: number; sparse?: { count: number }; count: number; min: number[]; max: number[] }[]
  animations: { name: string; extras: { sources: string[] } }[]
  images: { bufferView: number; mimeType: string }[]
}
function parse(file: Uint8Array): Data {
  const view = new DataView(file.buffer, file.byteOffset)
  expect(view.getUint32(0, true)).toBe(0x46546c67)
  expect(view.getUint32(8, true)).toBe(file.length)
  const size = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + size)))
  expect(json.buffers[0].byteLength + size + 28).toBe(file.length)
  expect(json.buffers[0].uri).toBeUndefined()
  return json
}

test('a self-contained file keeps the measured pose, credits, textures and real facial movement', async () => {
  const { glb, credits, skipped } = await exportGLB(writeCharacter(who), { expressions: true })
  for (const name of ['run', 'crouch']) expect(skipped).toContainEqual({ name, reason: expect.stringMatching(/CMU.*json/) })
  const data = parse(glb)
  for (const text of [credits, data.asset.copyright]) for (const term of ['GNM Head', 'Google', 'MHR', 'Meta', 'Apache']) expect(text).toContain(term)
  expect(credits).toContain('END OF TERMS AND CONDITIONS')
  expect(data.images.length).toBeGreaterThanOrEqual(4)
  expect(data.images.every(i => i.mimeType === 'image/png' && i.bufferView >= 0)).toBe(true)
  expect(data.animations.find(a => a.name === 'walk')?.extras.sources).toEqual(['gait.json'])
  const joints = data.skins[0].joints.map(i => data.nodes[i])
  expect(joints.map(j => j.name)).toEqual(BONES)
  const m = measure(personOf(who)), rest = restJoints(m), pose = grounded(m, POSES.stand)
  const expected = forward(rest, pose).position
  const got = forward(rest, { rotations: joints.map(n => n.rotation), translation: joints[bone('pelvis')].translation.map((v, i) => v - rest[bone('pelvis')][i] + rest[0][i]) as typeof pose.translation }).position
  for (const i of [bone('hand_r'), bone('head'), bone('foot_l')]) expect(Math.hypot(...got[i].map((n, k) => n - expected[i][k]))).toBeLessThan(0.0001)
  const face = data.meshes.find(m => m.name === 'face')!, names = face.extras!.targetNames
  expect(new Set(names).size).toBe(52)
  for (const name of ['eyeBlinkLeft', 'eyeBlinkRight', 'mouthSmileLeft', 'jawOpen', 'tongueOut']) {
    const k = names.indexOf(name)
    expect(k).toBeGreaterThanOrEqual(0)
    const spans = face.primitives.map(p => data.accessors[p.targets![k].POSITION]).flatMap(a => [...a.min, ...a.max].map(Math.abs))
    expect(Math.max(...spans), name).toBeGreaterThan(0.002)
  }
  const zeros = new Map<number, number>()
  for (const part of face.primitives) for (const target of part.targets!) {
    const a = data.accessors[target.POSITION]
    expect(a.bufferView !== undefined || a.sparse?.count).toBeTruthy()
    if ([...a.min, ...a.max].some(x => x !== 0)) continue
    if (!zeros.has(a.count)) zeros.set(a.count, target.POSITION)
    expect(target.POSITION).toBe(zeros.get(a.count))
    expect(a.sparse?.count).toBe(1)
  }
  expect(zeros.size).toBeGreaterThan(0)
  const sizes = [glb.length], triangles = (d: Data) => d.meshes.flatMap(m => m.primitives).reduce((n, p) => n + d.accessors[p.indices].count / 3, 0)
  let last = Infinity
  for (const size of ['close', 'medium', 'far'] as const) {
    const result = await exportGLB(who, { size, expressions: false, moves: [] })
    const plain = parse(result.glb)
    expect(plain.meshes.every(m => !m.extras?.targetNames)).toBe(true)
    expect(plain.meshes.map(m => m.name)).toEqual(expect.arrayContaining(['skin', 'face', 'hair-head', 'top', 'bottom', 'shoes']))
    expect(triangles(plain)).toBeLessThan(last)
    expect(result.glb.length).toBeLessThan(sizes.at(-1)!)
    last = triangles(plain)
    sizes.push(result.glb.length)
  }
}, 180_000)
