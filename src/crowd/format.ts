/** The files of a crowd and how to read them (docs/crowd.md). Nothing here needs three.js. */
import { vertexNormals } from '../person/part.ts'

/** Places are whole numbers of this many to the metre. */
export const UNIT = 4096
/** A tone of 128 is the colour of the zone itself. */
export const TONE = 128
/** Steps to the metre of the last number of a point: how far cloth stands off the skin below it, or hair off the skull. */
export const ROOM = 500
/** Bytes of a point in a row of people.bin: x, y, z as 16-bit numbers, then tone and room. */
export const POINT = 8

export interface CrowdFile {
  version: 1
  points: number
  triangles: number
  bones: string[]
  parents: number[]
  zones: string[]
  paints: string[]
  /** bones that carry each point */
  carry: number
  /** bytes of one person in people.bin */
  row: number
  people: PersonFile[]
}
/** One movement of one person in moves.bin. Every frame holds for each bone its turn (x, y, z, w) and the place of its joint (x, y, z), both in the world, the person on the spot. */
export interface Clip {
  name: string
  /** byte in moves.bin where it starts */
  at: number
  frames: number
  seconds: number
  loops: boolean
  /** metres of ground in one turn of the clip */
  metres: number
  /** when each foot is on the floor: from and to, seconds */
  left: [number, number][]
  right: [number, number][]
  /** metres gone at each frame, for clips whose speed changes */
  gone?: number[]
}
export interface PersonFile {
  seed: number
  sex: number
  age: number
  /** metres and kilos */
  height: number
  weight: number
  hair: { cut: string; style: string | null; curl: string; helmet: boolean; cap: boolean }
  /** in the resting frame of the head bone, whose axes are those of the world: metres */
  skull: { centre: number[]; radii: number[] }
  moves: Clip[]
}
/** Bytes of one bone in one frame. */
export const JOINT = 14
/** Turns are whole numbers of this many to one. */
export const TURN = 32767

export interface Net { indices: Uint16Array; zone: Uint8Array; bone: Uint8Array; share: Uint8Array; place: Uint16Array }
/** net.bin: the triangles, then for each point its zone, its bones, their shares out of 255, and which place it stands at: points at one place share a normal. */
export function readNet(file: CrowdFile, bytes: ArrayBuffer): Net {
  const { points: n, triangles, carry } = file
  let at = 0
  const take = <T>(kind: { new (b: ArrayBuffer, at: number, n: number): T; BYTES_PER_ELEMENT: number }, count: number): T => { const a = new kind(bytes, at, count); at += count * kind.BYTES_PER_ELEMENT; return a }
  const indices = take(Uint16Array, triangles * 3), place = take(Uint16Array, n)
  return { indices, place, zone: take(Uint8Array, n), bone: take(Uint8Array, n * carry), share: take(Uint8Array, n * carry) }
}
export function writeNet({ indices, place, zone, bone, share }: Net): Uint8Array {
  const parts = [indices, place, zone, bone, share].map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0)
  return out
}

export interface FarPerson {
  /** metres, at rest */
  positions: Float32Array
  /** 1 is the colour of the zone itself */
  tone: Float32Array
  /** metres of cloth or hair over what is below */
  room: Float32Array
  /** resting place of each bone, metres */
  joints: Float32Array
  /** sRGB, one for each of `paints` */
  colors: Uint8Array
}
export const rowBytes = (points: number, bones: number, paints: number) => Math.ceil((points * POINT + bones * 6 + paints * 3) / 4) * 4

export function writePerson({ positions, tone, room, joints, colors }: FarPerson): Uint8Array {
  const n = tone.length, out = new Uint8Array(rowBytes(n, joints.length / 3, colors.length / 3)), view = new DataView(out.buffer), whole = (v: number) => Math.round(v * UNIT), byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)))
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) view.setInt16(v * POINT + k * 2, whole(positions[v * 3 + k]), true)
    out[v * POINT + 6] = byte(tone[v] * TONE)
    out[v * POINT + 7] = byte(room[v] * ROOM)
  }
  joints.forEach((v, i) => view.setInt16(n * POINT + i * 2, whole(v), true))
  out.set(colors, n * POINT + joints.length * 2)
  return out
}
export function readPerson(file: CrowdFile, bytes: ArrayBuffer, index: number): FarPerson {
  const n = file.points, start = file.row * index, view = new DataView(bytes, start, file.row), raw = new Uint8Array(bytes, start, file.row), b = file.bones.length
  return {
    positions: Float32Array.from({ length: n * 3 }, (_, i) => view.getInt16(((i / 3) | 0) * POINT + (i % 3) * 2, true) / UNIT),
    tone: Float32Array.from({ length: n }, (_, v) => raw[v * POINT + 6] / TONE), room: Float32Array.from({ length: n }, (_, v) => raw[v * POINT + 7] / ROOM),
    joints: Float32Array.from({ length: b * 3 }, (_, i) => view.getInt16(n * POINT + i * 2, true) / UNIT), colors: raw.slice(n * POINT + b * 6, n * POINT + b * 6 + file.paints.length * 3),
  }
}

export interface Frame { turn: [number, number, number, number][]; place: [number, number, number][] }
export function writeFrames(frames: Frame[]): Uint8Array {
  const out = new Int16Array(frames.length * frames[0].turn.length * 7)
  let i = 0
  for (const { turn, place } of frames) turn.forEach((q, b) => { for (const v of q) out[i++] = Math.round(v * TURN); for (const v of place[b]) out[i++] = Math.round(v * UNIT) })
  return new Uint8Array(out.buffer)
}
/** The 3x4 matrices, row by row, that carry the resting points of a person into one frame. */
export function matricesAt(file: CrowdFile, moves: ArrayBuffer, clip: Clip, frame: number, joints: Float32Array): Float32Array {
  const bones = file.bones.length, raw = new Int16Array(moves, clip.at + frame * bones * JOINT, bones * 7), out = new Float32Array(bones * 12)
  for (let b = 0; b < bones; b++) {
    const [x, y, z, w] = Array.from(raw.subarray(b * 7, b * 7 + 4), (v) => v / TURN), at = b * 12
    out.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0], at)
    for (let r = 0; r < 3; r++) out[at + r * 4 + 3] = raw[b * 7 + 4 + r] / UNIT - [0, 1, 2].reduce((s, k) => s + out[at + r * 4 + k] * joints[b * 3 + k], 0)
  }
  return out
}
/** The points of a person carried by those matrices, as the graphics chip does it. */
export function carried({ bone, share }: Net, carry: number, positions: Float32Array, matrices: Float32Array): Float32Array {
  const out = new Float32Array(positions.length)
  for (let v = 0; v < positions.length / 3; v++) for (let k = v * carry; k < (v + 1) * carry; k++) {
    const w = share[k] / 255, m = bone[k] * 12
    if (w) for (let r = 0; r < 3; r++) out[v * 3 + r] += w * (matrices[m + r * 4] * positions[v * 3] + matrices[m + r * 4 + 1] * positions[v * 3 + 1] + matrices[m + r * 4 + 2] * positions[v * 3 + 2] + matrices[m + r * 4 + 3])
  }
  return out
}

/** Normals that run on over the doubled points of a border. */
export function normalsOf({ indices, place }: Pick<Net, 'indices' | 'place'>, positions: Float32Array): Float32Array {
  const flat = vertexNormals(positions, Uint32Array.from(indices, (v) => place[v]))
  return Float32Array.from(positions, (_, i) => flat[place[(i / 3) | 0] * 3 + (i % 3)])
}
