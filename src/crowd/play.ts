/** Plays clips one after the other and writes the matrices that carry the resting points of a person (docs/crowd.md). Nothing here needs three.js. */
import { JOINT, TURN, UNIT, type Clip, type CrowdFile } from './format.ts'

/** A clip, for so many turns; a clip that does not loop has one. */
export interface Part { clip: Clip; turns: number }
/** Where somebody begins and which way they go: meters, and radians from +z to their left. */
export interface Spot { x: number; z: number; yaw: number }

export class Player {
  readonly seconds: number
  readonly spot: Spot
  private readonly moves: Int16Array
  private readonly bones: number
  private readonly joints: Float32Array
  private readonly parts: { clip: Clip; begin: number; end: number; way: number }[] = []
  /** `joints` are the resting places of the bones of this person, `moves` the whole of moves.bin. */
  constructor(moves: Int16Array, joints: Float32Array, parts: Part[], spot: Spot) {
    this.moves = moves
    this.joints = joints
    this.bones = joints.length / 3
    this.spot = spot
    let time = 0, way = 0
    for (const { clip, turns } of parts) {
      this.parts.push({ clip, begin: time, end: time + clip.seconds * turns, way })
      time += clip.seconds * turns
      way += clip.metres * turns
    }
    this.seconds = time
  }
  /** Writes 12 numbers for each bone from `at` on and gives back the clip that plays and the meters gone. */
  write(seconds: number, out: Float32Array, at: number): { clip: Clip; way: number; share: number } {
    const part = this.parts.find((p) => seconds < p.end) ?? this.parts.at(-1)!, { clip } = part, inside = Math.max(0, Math.min(seconds, part.end - 1e-6) - part.begin)
    const turns = clip.loops ? Math.floor(inside / clip.seconds) : 0, x = clip.loops ? (inside / clip.seconds - turns) * clip.frames : (inside / clip.seconds) * (clip.frames - 1)
    const one = Math.min(clip.frames - 1, Math.floor(x)), two = clip.loops ? (one + 1) % clip.frames : Math.min(clip.frames - 1, one + 1), w = x - one
    const way = part.way + (clip.gone ? clip.gone[one] + (clip.gone[two] - clip.gone[one]) * w : clip.metres * (turns + x / clip.frames))
    const { moves: m, joints: j, spot } = this, a = clip.at / 2 + (one * this.bones * JOINT) / 2, b = clip.at / 2 + (two * this.bones * JOINT) / 2, sin = Math.sin(spot.yaw), cos = Math.cos(spot.yaw)
    for (let i = 0; i < this.bones; i++) {
      const p = a + i * 7, q = b + i * 7, same = m[p] * m[q] + m[p + 1] * m[q + 1] + m[p + 2] * m[q + 2] + m[p + 3] * m[q + 3] < 0 ? -w : w
      let X = m[p] * (1 - w) + m[q] * same, Y = m[p + 1] * (1 - w) + m[q + 1] * same, Z = m[p + 2] * (1 - w) + m[q + 2] * same, W = m[p + 3] * (1 - w) + m[q + 3] * same
      const l = Math.hypot(X, Y, Z, W) || TURN
      X /= l; Y /= l; Z /= l; W /= l
      const r = [1 - 2 * (Y * Y + Z * Z), 2 * (X * Y - Z * W), 2 * (X * Z + Y * W), 2 * (X * Y + Z * W), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z - X * W), 2 * (X * Z - Y * W), 2 * (Y * Z + X * W), 1 - 2 * (X * X + Y * Y)]
      const place = (k: number) => (m[p + 4 + k] * (1 - w) + m[q + 4 + k] * w) / UNIT, t = [0, 1, 2].map((k) => place(k) - r[k * 3] * j[i * 3] - r[k * 3 + 1] * j[i * 3 + 1] - r[k * 3 + 2] * j[i * 3 + 2])
      t[2] += way
      const o = at + i * 12
      for (let k = 0; k < 3; k++) { const ahead = r[6 + k], left = r[k]; out[o + k] = left * cos + ahead * sin; out[o + 4 + k] = r[3 + k]; out[o + 8 + k] = ahead * cos - left * sin }
      out[o + 3] = t[0] * cos + t[2] * sin + spot.x
      out[o + 7] = t[1]
      out[o + 11] = t[2] * cos - t[0] * sin + spot.z
    }
    return { clip, way, share: x / clip.frames }
  }
  /** The box of the last clip up to then that has one, where that clip has it or left it; before the first one, where this person will find it. */
  box(seconds: number): Box | undefined {
    const all = this.parts.filter((p) => p.clip.box), begun = all.filter((p) => p.begin <= seconds).at(-1), part = begun ?? all[0]
    if (!part) return undefined
    const { size, places } = part.clip.box!, x = begun ? Math.min(1, (seconds - part.begin) / (part.end - part.begin)) * (places.length - 1) : 0, one = Math.floor(x), two = Math.min(places.length - 1, one + 1)
    const [left, up, ahead] = places[one].map((v, k) => v + (places[two][k] - v) * (x - one)), { yaw } = this.spot, sin = Math.sin(yaw), cos = Math.cos(yaw), far = ahead + part.way
    return { size, at: [left * cos + far * sin + this.spot.x, up, far * cos - left * sin + this.spot.z], yaw, since: begun ? part.begin : -Infinity }
  }
}
/** A box in the world: its middle, its size and which way it is turned. */
export interface Box { size: number[]; at: [number, number, number]; yaw: number; /** when the clip began that moved it last */ since: number }
/** The clips of a person by name. */
export const clipsOf = (file: CrowdFile, person: number) => new Map(file.people[person].moves.map((m) => [m.name, m]))
