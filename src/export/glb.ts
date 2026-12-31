/** glTF 2.0, one skin, one buffer. Keep only vertices drawn at this distance. */
import type { Pose } from '../body/pose.ts'
import { bone, BONES, PARENTS } from '../body/skeleton.ts'
import { vertexNormals } from '../person/part.ts'
import { add, sub, type Vec3 } from '../person/vec.ts'
import { RATE, type Clip } from './motion.ts'

interface Finish {
  doubleSided?: boolean
  blend?: number
  normalMap?: number
  cutoff?: number
  specular?: number
}

export interface Surface {
  positions: Float32Array
  indices: Uint32Array
  normals?: Float32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  uv?: Float32Array
  uv1?: Float32Array
  tangent?: Float32Array
  color?: Float32Array
  material: number
  reverseSide?: boolean
  targets?: Float32Array[]
  normalTargets?: Float32Array[]
}

type Values = Uint8Array | Uint16Array | Uint32Array | Float32Array
type Row = Record<string, unknown>
const padded = (n: number) => (n + 3) & ~3
const encode = (text: string) => new TextEncoder().encode(text)
const component = (a: Values) => a instanceof Float32Array ? 5126 : a instanceof Uint32Array ? 5125 : a instanceof Uint16Array ? 5123 : 5121
const VERTEX = 34962, ELEMENT = 34963

function bounds(a: Float32Array, n: number) {
  const min = Array(n).fill(Infinity), max = Array(n).fill(-Infinity)
  for (let i = 0; i < a.length; i++) {
    min[i % n] = Math.min(min[i % n], a[i])
    max[i % n] = Math.max(max[i % n], a[i])
  }
  if (![...min, ...max].every(Number.isFinite)) throw new Error('Non-finite coordinates in the mesh or animation.')
  return { min, max }
}

/** A point may have two shares of one joint or a small negative one at the neck. glTF needs four distinct, nonnegative influences. */
function weights(s: Surface, used: number[]) {
  const joints = new Uint8Array(used.length * 4), weights = new Uint16Array(joints.length)
  used.forEach((v, i) => {
    const row = i * 4, shares = new Map<number, number>()
    for (let j = v * 4; j < v * 4 + 4; j++) {
      const b = s.skinIndex[j]
      shares.set(b, (shares.get(b) ?? 0) + s.skinWeight[j])
    }
    const sorted = [...shares].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1])
    if (!sorted.length) throw new Error('Vertex without a joint.')
    const total = sorted.reduce((s, [, w]) => s + w, 0)
    let left = 65535
    for (let k = sorted.length - 1; k >= 0; k--) {
      const [b, w] = sorted[k], share = k ? Math.round(65535 * w / total) : left
      weights[row + k] = share
      joints[row + k] = share ? b : 0
      left -= share
    }
  })
  return { joints, weights }
}

export function document(rest: Vec3[], pose: Pose, name: string, copyright: string) {
  const buffers: Uint8Array[] = [], bufferViews: Row[] = [], accessors: Row[] = [], materials: Row[] = [], images: Row[] = [], textures: Row[] = [], samplers: Row[] = []
  const meshes: Row[] = [], nodes: Row[] = [], scene = { name, nodes: [0] }, animations: Row[] = []
  let length = 0
  function view(a: Values, target?: number) {
    const byteOffset = length
    length += padded(a.byteLength)
    buffers.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))
    return bufferViews.push({ buffer: 0, byteOffset, byteLength: a.byteLength, target }) - 1
  }
  function data(a: Values, size: number, target?: number, range = false, normalized = false) {
    return accessors.push({
      bufferView: view(a, target), componentType: component(a), count: a.length / size,
      type: size === 1 ? 'SCALAR' : size === 16 ? 'MAT4' : 'VEC' + size,
      ...(range && bounds(a as Float32Array, size)), ...(normalized && { normalized }),
    }) - 1
  }
  // Most of a face stays still. Each target names only the points it moves.
  const still = new Map<number, number>()
  function morph(deltas: Float32Array, sparseOnly = false) {
    const points: number[] = [], values: number[] = []
    for (let i = 0; i < deltas.length; i += 3) {
      const x = deltas[i], y = deltas[i + 1], z = deltas[i + 2]
      if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 0.00001) deltas.fill(0, i, i + 3)
      else { points.push(i / 3); values.push(x, y, z) }
    }
    if (!sparseOnly && values.length >= deltas.length * 0.85) return data(deltas, 3, VERTEX, true)
    const count = deltas.length / 3, empty = !points.length
    // Unreal's importer rejects a primitive if any of its targets has no storage.
    if (empty) {
      const known = still.get(count)
      if (known !== undefined) return known
      points.push(0)
      values.push(0, 0, 0)
    }
    const ids = count < 65536 ? Uint16Array.from(points) : Uint32Array.from(points)
    const sparse = { count: ids.length, indices: { bufferView: view(ids), componentType: component(ids) }, values: { bufferView: view(Float32Array.from(values)) } }
    const index = accessors.push({ componentType: 5126, count, type: 'VEC3', ...bounds(deltas, 3), sparse }) - 1
    if (empty) still.set(count, index)
    return index
  }
  const pelvis = bone('pelvis'), local = rest.map((p, i) => PARENTS[i] < 0 ? p : sub(p, rest[PARENTS[i]]))
  const translation = (p: Pose) => add(local[pelvis], p.translation)
  const joints = BONES.map((name, i) => {
    const children = BONES.flatMap((_, j) => PARENTS[j] === i ? [j] : [])
    return nodes.push({ name, translation: i === pelvis ? translation(pose) : local[i], rotation: pose.rotations[i], ...(children.length && { children }) }) - 1
  })
  const inverses = rest.flatMap(([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1])
  const skins = [{ name: 'Skeleton', skeleton: 0, joints, inverseBindMatrices: data(Float32Array.from(inverses), 16) }]
  function primitive(s: Surface) {
    const used = [...new Set(s.indices)], n = used.length, remap = new Map(used.map((v, i) => [v, i]))
    const take = (a: Float32Array, stride = 3) => {
      const all = new Float32Array(n * stride)
      used.forEach((v, i) => { for (let k = 0; k < stride; k++) all[i * stride + k] = a[v * stride + k] })
      return all
    }
    const normals = take(s.normals ?? vertexNormals(s.positions, s.indices))
    for (let i = 0; i < normals.length; i += 3) {
      const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2])
      if (!len) normals.set([0, 0, 1], i)
      else for (let k = i; k < i + 3; k++) normals[k] /= len
    }
    const { joints, weights: w } = weights(s, used)
    const attributes = {
      POSITION: data(take(s.positions), 3, VERTEX, true), NORMAL: data(normals, 3, VERTEX),
      JOINTS_0: data(joints, 4, VERTEX), WEIGHTS_0: data(w, 4, VERTEX, false, true),
      ...(s.uv && { TEXCOORD_0: data(take(s.uv, 2), 2, VERTEX) }),
      ...(s.uv1 && { TEXCOORD_1: data(take(s.uv1, 2), 2, VERTEX) }),
      ...(s.tangent && { TANGENT: data(take(s.tangent, 4), 4, VERTEX) }),
      ...(s.color && { COLOR_0: data(take(s.color), 3, VERTEX) }),
    }
    const ids = n < 65535 ? new Uint16Array(s.indices.length) : new Uint32Array(s.indices.length)
    s.indices.forEach((v, i) => { ids[i] = remap.get(v)! })
    const targets = s.targets?.map((a, i) => ({
      POSITION: morph(take(a)),
      ...(s.normalTargets && { NORMAL: morph(take(s.normalTargets[i]), true) }),
    }))
    const front = { attributes, indices: data(ids, 1, ELEMENT), material: s.material, targets }
    if (!s.reverseSide) return [front]
    // The other side must retain the same outward normals. Blender merges duplicate faces in one primitive.
    const back = ids.slice()
    for (let i = 0; i < ids.length; i += 3) {
      back[i + 1] = ids[i + 2]
      back[i + 2] = ids[i + 1]
    }
    return [front, { ...front, indices: data(back, 1, ELEMENT) }]
  }
  return {
    texture(name: string, png: Uint8Array, clamp = false) {
      if (clamp && !samplers.length) samplers.push({ wrapS: 33071, wrapT: 33071 })
      const source = images.push({ name, bufferView: view(png), mimeType: 'image/png' }) - 1
      return textures.push({ source, ...(clamp && { sampler: 0 }) }) - 1
    },
    material(name: string, roughnessFactor: number, rgb: number[] = [1, 1, 1], texture?: number, finish: Finish = {}) {
      const baseColorTexture = texture === undefined ? undefined : { index: texture }
      const { doubleSided = false, cutoff, specular } = finish
      return materials.push({
        name, doubleSided,
        pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor, baseColorFactor: [...rgb, finish.blend ?? 1], baseColorTexture },
        ...(finish.normalMap !== undefined && { normalTexture: { index: finish.normalMap, texCoord: 1 } }),
        ...(cutoff !== undefined && { alphaMode: 'MASK', alphaCutoff: cutoff }),
        ...(finish.blend !== undefined && { alphaMode: 'BLEND' }),
        ...(specular !== undefined && { extensions: { KHR_materials_specular: { specularFactor: specular } } }),
      }) - 1
    },
    mesh(name: string, parts: Surface[], targetNames?: string[], weights?: number[]) {
      const primitives = parts.filter(s => s.indices.length).flatMap(primitive)
      if (!primitives.length) return
      const mesh = meshes.push({ name, primitives, ...(targetNames && { extras: { targetNames }, weights }) }) - 1
      scene.nodes.push(nodes.push({ name, mesh, skin: 0 }) - 1)
    },
    clip({ name, poses, sources, metres }: Clip) {
      const input = data(Float32Array.from(poses, (_, i) => i / RATE), 1, undefined, true)
      const samplers: Row[] = [], channels: Row[] = []
      function track(node: number, path: string, values: number[], size: number) {
        const output = data(Float32Array.from(values), size)
        const sampler = samplers.push({ input, output }) - 1
        channels.push({ sampler, target: { node, path } })
      }
      track(pelvis, 'translation', poses.flatMap(translation), 3)
      BONES.forEach((_, i) => {
        const values: number[] = []
        for (const p of poses) {
          const q = p.rotations[i], back = values.length - 4
          const flip = back >= 0 && q.reduce((s, n, k) => s + n * values[back + k], 0) < 0
          values.push(...(flip ? q.map(v => -v) : q))
        }
        track(i, 'rotation', values, 4)
      })
      animations.push({ name, samplers, channels, extras: { sources, metres } })
    },
    finish() {
      const json = encode(JSON.stringify({
        asset: { version: '2.0', generator: 'humanbuilder3d', copyright }, scene: 0, scenes: [scene],
        ...(materials.some(m => m.extensions) && { extensionsUsed: ['KHR_materials_specular'] }),
        nodes, meshes, skins, materials, images, textures, ...(samplers.length && { samplers }), animations, accessors, bufferViews, buffers: [{ byteLength: length }],
      }))
      const bytes = padded(json.length), file = new Uint8Array(28 + bytes + length)
      const header = new DataView(file.buffer)
      const put = (at: number, v: number) => header.setUint32(at, v, true)
      put(0, 0x46546c67); put(4, 2); put(8, file.length)
      put(12, bytes); put(16, 0x4e4f534a)
      file.fill(32, 20, 20 + bytes)
      file.set(json, 20)
      put(20 + bytes, length); put(24 + bytes, 0x004e4942)
      let at = 28 + bytes
      for (const buf of buffers) { file.set(buf, at); at += padded(buf.length) }
      return file
    },
  }
}
export type Document = ReturnType<typeof document>
