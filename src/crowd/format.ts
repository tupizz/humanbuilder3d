/** The files of a crowd and how to read them (docs/crowd.md). Nothing here needs three.js. */
/** Places are whole numbers of this many to the meter. */
export const UNIT = 4096
/** A tone of 128 is the color of the zone itself. */
export const TONE = 128
/** Steps to the meter of the last number of a point: how far cloth stands off the skin below it, or hair off the skull. */
export const ROOM = 500
/** Bytes of a point in a row of people.bin: x, y, z as 16-bit numbers, then tone and room. */
export const POINT = 8
/** Bytes of the way its surface faces, which stand together after the points of the net. */
export const NORMAL = 2

export interface CrowdFile {
  version: 1
  /** the nets, from the finest to the simplest: each has points and triangles of its own on the same skeleton */
  nets: { points: number; triangles: number }[]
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
  /** meters of ground in one turn of the clip */
  metres: number
  /** meters it goes up or down in one turn: stairs */
  rise?: number
  /** meters ahead of the person, at the first frame, where the stair begins on which the left foot lands; a turn is two stairs */
  edge?: number
  /** when each foot is on the floor: from and to, seconds */
  left: [number, number][]
  right: [number, number][]
  /** meters gone at each frame, for clips whose speed changes */
  gone?: number[]
  /** what is lifted: breadth, height and depth, and where its middle is at each frame */
  box?: { size: number[]; places: number[][] }
}
export interface PersonFile {
  seed: number
  sex: number
  age: number
  /** meters and kilos */
  height: number
  weight: number
  hair: { cut: string; style: string | null; curl: string; helmet: boolean; cap: boolean }
  /** in the resting frame of the head bone, whose axes are those of the world: meters */
  skull: { centre: number[]; radii: number[] }
  moves: Clip[]
}
/** Bytes of one bone in one frame. */
export const JOINT = 14
/** Turns are whole numbers of this many to one. */
export const TURN = 32767

export interface Net { indices: Uint16Array; zone: Uint8Array; bone: Uint8Array; share: Uint8Array }
/** net.bin holds the nets one after the other. Of each: the triangles, then for each point its zone, its bones and their shares out of 255. */
export function readNets({ nets, carry }: CrowdFile, bytes: ArrayBuffer): Net[] {
  let at = 0
  const words = (n: number) => { const a = new Uint16Array(bytes, at, n); at += n * 2; return a }, small = (n: number) => { const a = new Uint8Array(bytes, at, n); at += n; return a }
  return nets.map(({ points: n, triangles }) => {
    const net = { indices: words(triangles * 3), zone: small(n), bone: small(n * carry), share: small(n * carry) }
    at += at % 2
    return net
  })
}
export function writeNet({ indices, zone, bone, share }: Net): Uint8Array {
  const parts = [indices, zone, bone, share].map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), size = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(size + (size % 2))
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0)
  return out
}

export interface Points {
  /** meters, at rest */
  positions: Float32Array
  /** the way the surface of the person seen from close by faces there */
  normals: Float32Array
  /** 1 is the color of the zone itself */
  tone: Float32Array
  /** meters of cloth or hair over what is below */
  room: Float32Array
}
export interface FarPerson {
  /** one for each net */
  points: Points[]
  /** resting place of each bone, meters */
  joints: Float32Array
  /** sRGB, one for each of `paints` */
  colors: Uint8Array
}
/** Bytes of one net in a row: its points, then their normals, up to a multiple of four. */
export const netBytes = (points: number) => Math.ceil((points * (POINT + NORMAL)) / 4) * 4
export const rowBytes = ({ nets, bones, paints }: Pick<CrowdFile, 'nets' | 'bones' | 'paints'>) => Math.ceil((nets.reduce((s, n) => s + netBytes(n.points), 0) + bones.length * 6 + paints.length * 3) / 4) * 4

/** A direction folded onto a square (octahedron), each side a signed byte. */
export function fold(x: number, y: number, z: number): [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1, a = x / l, b = y / l, sign = (v: number) => (v < 0 ? -1 : 1)
  return (z < 0 ? [(1 - Math.abs(b)) * sign(a), (1 - Math.abs(a)) * sign(b)] : [a, b]).map((v) => Math.round(v * 127)) as [number, number]
}
export function unfold(a: number, b: number): [number, number, number] {
  let x = a / 127, y = b / 127
  const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(0, -z)
  x += x < 0 ? t : -t
  y += y < 0 ? t : -t
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}

export function writePerson({ points, joints, colors }: FarPerson): Uint8Array {
  const all = points.reduce((s, p) => s + netBytes(p.tone.length), 0), out = new Uint8Array(Math.ceil((all + joints.length * 2 + colors.length) / 4) * 4), view = new DataView(out.buffer), whole = (v: number) => Math.round(v * UNIT), byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)))
  let at = 0
  for (const { positions, normals, tone, room } of points) {
    const n = tone.length
    for (let v = 0; v < n; v++) {
      const p = at + v * POINT
      for (let k = 0; k < 3; k++) view.setInt16(p + k * 2, whole(positions[v * 3 + k]), true)
      out[p + 6] = byte(tone[v] * TONE)
      out[p + 7] = byte(room[v] * ROOM)
      fold(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]).forEach((c, k) => view.setInt8(at + n * POINT + v * NORMAL + k, c))
    }
    at += netBytes(n)
  }
  joints.forEach((v, i) => view.setInt16(all + i * 2, whole(v), true))
  out.set(colors, all + joints.length * 2)
  return out
}
/** What a row holds once for the person: where the bones rest, and the colors. */
export function readBody(file: CrowdFile, bytes: ArrayBuffer, index: number): Pick<FarPerson, 'joints' | 'colors'> {
  const start = file.row * index + file.nets.reduce((s, n) => s + netBytes(n.points), 0), b = file.bones.length, view = new DataView(bytes, start, b * 6)
  return { joints: Float32Array.from({ length: b * 3 }, (_, i) => view.getInt16(i * 2, true) / UNIT), colors: new Uint8Array(bytes, start + b * 6, file.paints.length * 3).slice() }
}
export function readPerson(file: CrowdFile, bytes: ArrayBuffer, index: number): FarPerson {
  const view = new DataView(bytes, file.row * index, file.row), raw = new Uint8Array(bytes, file.row * index, file.row)
  let start = 0
  const points = file.nets.map(({ points: n }): Points => {
    const at = start
    start += netBytes(n)
    return {
      positions: Float32Array.from({ length: n * 3 }, (_, i) => view.getInt16(at + ((i / 3) | 0) * POINT + (i % 3) * 2, true) / UNIT),
      normals: Float32Array.from(Array.from({ length: n }, (_, v) => unfold(view.getInt8(at + n * POINT + v * NORMAL), view.getInt8(at + n * POINT + v * NORMAL + 1))).flat()),
      tone: Float32Array.from({ length: n }, (_, v) => raw[at + v * POINT + 6] / TONE), room: Float32Array.from({ length: n }, (_, v) => raw[at + v * POINT + 7] / ROOM),
    }
  })
  return { points, ...readBody(file, bytes, index) }
}

export interface Frame { turn: [number, number, number, number][]; place: [number, number, number][] }
export function writeFrames(frames: Frame[]): Uint8Array {
  const out = new Int16Array(frames.length * frames[0].turn.length * 7)
  let i = 0
  for (const { turn, place } of frames) turn.forEach((q, b) => { for (const v of q) out[i++] = Math.round(v * TURN); for (const v of place[b]) out[i++] = Math.round(v * UNIT) })
  return new Uint8Array(out.buffer)
}
export function readFrame({ bones }: CrowdFile, moves: ArrayBuffer, clip: Clip, frame: number): Frame {
  const raw = new Int16Array(moves, clip.at + frame * bones.length * JOINT, bones.length * 7), of = (b: number, from: number, n: number, unit: number) => Array.from(raw.subarray(b * 7 + from, b * 7 + from + n), (v) => v / unit)
  return { turn: bones.map((_, b) => of(b, 0, 4, TURN) as Frame['turn'][number]), place: bones.map((_, b) => of(b, 4, 3, UNIT) as Frame['place'][number]) }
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
/** The points of a person carried by those matrices, as the graphics chip does it; `free` leaves the moves out, for normals. */
export function carried({ bone, share }: Net, carry: number, points: Float32Array, matrices: Float32Array, free = false): Float32Array {
  const out = new Float32Array(points.length)
  for (let v = 0; v < points.length / 3; v++) for (let k = v * carry; k < (v + 1) * carry; k++) {
    const w = share[k] / 255, m = bone[k] * 12
    if (w) for (let r = 0; r < 3; r++) out[v * 3 + r] += w * (matrices[m + r * 4] * points[v * 3] + matrices[m + r * 4 + 1] * points[v * 3 + 1] + matrices[m + r * 4 + 2] * points[v * 3 + 2] + (free ? 0 : matrices[m + r * 4 + 3]))
  }
  return out
}
