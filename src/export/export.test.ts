import { expect, test } from 'vitest'
import { cast } from '../character/cast/index.ts'
import { freeFiles, requested } from './licences.ts'
import { createCharacter, writeCharacter } from '../character/character.ts'
import { MOVES, type MoveName } from '../character/lists.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { forward } from '../body/pose.ts'
import { grounded, POSES } from '../body/poses.ts'
import { shapeWhole } from '../person/whole.ts'
import { personOf } from '../character/character.ts'
import { exportGLB } from './index.ts'
import { assets } from './data.ts'
import { exportJoints } from './glb.ts'

const who = createCharacter({ person: { seed: 41, sex: 'female', hair: { style: 'bob' } }, name: 'Luísa', mood: { name: 'laugh' } })
const cc0 = freeFiles('| `src/motion/real/data/gait.json` | Studio | CC0 |')
const cmu = new Set(['steps.json', 'run.json', 'acts.json'])

test('a restricted request fails before building a person, even when a free move is also requested', async () => {
  for (const name of Object.keys(MOVES) as MoveName[]) {
    if (name === 'walk' || !MOVES[name].data.some(f => cmu.has(f))) continue
    const { selections, skipped } = requested(cc0, { name }, ['walk'])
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
    expect(requested(cc0, future).skipped).toContainEqual({ name: 'future', reason: expect.stringMatching(/does not know/) })
    expect(requested(freeFiles(''), future, []).skipped).toContainEqual({ name: 'future', reason: expect.stringMatching(/license.*gait/) })
    expect(() => requested(freeFiles(''), future, [future.name])).toThrow(/license.*gait/)
    await expect(exportGLB(who, { moves: ['future' as MoveName] }).then(() => undefined)).rejects.toThrow(/exporter.*does not know.*future/i)
  } finally { delete moves.future }
})

test('attributed gestures report missing exporter support', () => {
  const moves = MOVES as Record<string, unknown>
  moves.gesture = { data: ['gesture.json'], options: {} }
  try {
    const name = 'gesture' as MoveName
    for (const license of ['CC BY 4.0', 'MIT']) {
      const files = freeFiles('| `src/motion/real/data/gesture.json` | Studio | ' + license + ' |')
      expect(files.has('gesture.json')).toBe(false)
      expect(requested(files, { name }, []).skipped).toEqual([{ name, reason: expect.stringMatching(/does not know.*gesture/) }])
      expect(() => requested(files, undefined, [name])).toThrow(/does not know.*gesture/)
    }
  } finally { delete moves.gesture }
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
interface Mesh { name: string; primitives: {material: number; indices: number; attributes: Record<string, number>; targets?: { POSITION: number }[]}[]; extras?: { targetNames: string[] } }
interface Data {
  asset: { copyright: string }; buffers: { byteLength: number; uri?: string }[]
  nodes: Node[]; skins: { joints: number[] }[]; meshes: Mesh[]
  materials: { name: string }[]; bufferViews: { byteOffset: number; byteLength: number }[]
  accessors: { componentType: number; bufferView?: number; sparse?: { count: number }; count: number; min: number[]; max: number[] }[]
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
  const { glb, credits, skipped, walkSpeed } = await exportGLB(writeCharacter({ ...who, move: { name: 'walk', speed: 2.5 } }), { expressions: true })
  expect(walkSpeed).toBeGreaterThan(1.5)
  expect(walkSpeed).toBeLessThan(2.5)
  for (const name of ['run', 'crouch']) expect(skipped).toContainEqual({ name, reason: expect.stringMatching(/CMU.*json/) })
  const data = parse(glb)
  for (const text of [credits, data.asset.copyright]) for (const term of ['GNM Head', 'Google', 'MHR', 'Meta', 'Apache']) expect(text).toContain(term)
  expect(credits).toContain('END OF TERMS AND CONDITIONS')
  expect(data.images.length).toBeGreaterThanOrEqual(4)
  expect(data.images.every(i => i.mimeType === 'image/png' && i.bufferView >= 0)).toBe(true)
  expect(data.animations.find(a => a.name === 'walk')?.extras.sources).toEqual(['gait.json'])
  const joints = data.skins[0].joints.map(i => data.nodes[i])
  expect(joints.map(j => j.name)).toEqual(BONES)
  const { body, base, plan } = await assets()
  const shape = shapeWhole(body, base, plan, personOf(who)), rest = exportJoints(shape), pose = grounded(shape.measures, POSES.stand)
  for (const [i, side] of ['eye_l', 'eye_r'].entries()) {
    expect(joints[bone(side)].translation).toEqual(shape.head.eyes[i].map((v, k) => v - rest[bone('head')][k]))
  }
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

function faceIn(glb: Uint8Array<ArrayBuffer>) {
  const data = parse(glb), face = data.meshes.find(m => m.name === 'face')!
  const base = glb.byteOffset + 28 + new DataView(glb.buffer, glb.byteOffset).getUint32(12, true)
  function read(index: number) {
    const a = data.accessors[index], view = data.bufferViews[a.bufferView!]
    const Type = a.componentType === 5126 ? Float32Array : a.componentType === 5121 ? Uint8Array : a.componentType === 5123 ? Uint16Array : Uint32Array
    return new Type(glb.buffer, base + view.byteOffset, view.byteLength / Type.BYTES_PER_ELEMENT)
  }
  return { read, parts: face.primitives.map(p => ({ ...p, name: data.materials[p.material].name })) }
}

const oscar = cast.find(c => c.id === 'oscar')!.character

test('baking a mood opens the mouth without relighting the unmoved skin', async () => {
  for (const options of [undefined, { size: 'medium' as const }]) {
    const skin = async (sheet: typeof oscar) => {
      const { parts, read } = faceIn((await exportGLB(sheet, options)).glb)
      const a = parts.find(p => p.name === 'Skin')!.attributes
      return { p: read(a.POSITION), n: read(a.NORMAL) }
    }
    const rest = await skin({ ...oscar, mood: undefined }), laugh = await skin(oscar)
    let unchanged = 0, relit = 0, drop = 0
    for (let i = 0; i < rest.p.length; i += 3) {
      drop = Math.max(drop, rest.p[i + 1] - laugh.p[i + 1])
      if ([0, 1, 2].some(k => rest.p[i + k] !== laugh.p[i + k])) continue
      unchanged++
      if (Math.hypot(...[0, 1, 2].map(k => laugh.n[i + k] - rest.n[i + k])) > 0.02) relit++
    }
    expect(drop).toBeGreaterThan(0.002)
    expect(unchanged).toBeGreaterThan(100)
    // Neighbors at the edge of an expression may turn even if their own position is fixed.
    expect(relit / unchanged).toBeLessThan(0.05)
  }
}, 90_000)

test('the jaw carries whole beard strands while the mustache stays on the head', async () => {
  const { parts, read } = faceIn((await exportGLB(oscar)).glb)
  let fixed = 0, moving = 0, stretched = 0
  // White whiskers share the Hair material with the lashes. Keep the ribbons below the eyes.
  const eyes = read(parts.find(p => p.name === 'Eyes')!.attributes.POSITION)
  const eyeY = Math.min(...eyes.filter((_, i) => i % 3 === 1))
  for (const part of parts.filter(p => p.name.startsWith('Beard') || p.name === 'Hair')) {
    const positions = read(part.attributes.POSITION)
    const joints = read(part.attributes.JOINTS_0), weights = read(part.attributes.WEIGHTS_0), ids = read(part.indices)
    const influence = (v: number) => {
      for (let i = v * 4; i < v * 4 + 4; i++) if (joints[i] === bone('jaw')) return weights[i]
      return 0
    }
    for (let i = 0; i < ids.length; i += 3) {
      if (positions[3 * ids[i] + 1] >= eyeY) continue
      const w = influence(ids[i])
      if (!w) fixed++
      if (w > 32767) moving++
      if (w !== influence(ids[i + 1]) || w !== influence(ids[i + 2])) stretched++
    }
  }
  expect(moving).toBeGreaterThan(100)
  expect(fixed).toBeGreaterThan(100)
  expect(stretched).toBe(0)
}, 30_000)
