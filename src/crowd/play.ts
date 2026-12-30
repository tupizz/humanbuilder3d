/** Plays clips one after the other and writes the matrices that carry the resting points of a person (docs/crowd.md). Nothing here needs three.js. */
import { JOINT, TURN, UNIT, type Clip, type CrowdFile } from './format.ts'

/** A clip, for so many turns; a clip that does not loop has one. */
export interface Part { clip: Clip; turns: number }
/** Where somebody begins and which way they go: meters, and radians from +z to their left. */
export interface Spot { x: number; z: number; yaw: number }

/**
 * What makes the clips of one body fit another (docs/crowd.md, "Families"). The feet go where the lent ones go, further apart or
 * closer by the length of the legs. Hips, back, head and arms keep the measures of whoever wears the clip.
 */
export interface Fit {
  /** length of the own legs for each meter of the lent ones */
  scale: number
  parents: readonly number[]
  /** how far each joint is from where the clip at that scale has it: x, y, z in the frame of the bone it hangs from, meters */
  off: Float32Array
}
/** The clips of `lent` on the ground that `own` covers with them, and what `Player` needs to wear them. Both are resting places of the bones. A stair and a box are as large for everybody, so clips with one are not lent. */
export function borrowed({ bones, parents }: Pick<CrowdFile, 'bones' | 'parents'>, clips: Clip[], own: Float32Array, lent: Float32Array): { moves: Clip[]; fit: Fit } {
  const fixed = clips.find((c) => c.box || c.edge !== undefined)
  if (fixed) throw new Error(`The clip ${fixed.name} fits nobody but the body that it was made on.`)
  const along = (j: Float32Array, b: number, k: number) => j[b * 3 + k] - j[parents[b] * 3 + k], leg = (j: Float32Array) => ['calf_l', 'foot_l'].map((n) => bones.indexOf(n)).reduce((s, b) => s + Math.hypot(along(j, b, 0), along(j, b, 1), along(j, b, 2)), 0)
  const scale = leg(own) / leg(lent), off = new Float32Array(bones.length * 3), ankle = bones.indexOf('foot_l') * 3 + 1
  bones.forEach((name, b) => {
    // a foot that kept its own thigh and shin would slide by what they turn
    if (parents[b] < 0 || /^(calf|foot|ball)_/.test(name)) return
    // the hips are as high over the clip as it takes to have the sole on the floor
    for (let k = 0; k < 3; k++) off[b * 3 + k] = name === 'pelvis' ? (k === 1 ? own[ankle] - scale * lent[ankle] : 0) : along(own, b, k) - scale * along(lent, b, k)
  })
  return { fit: { scale, parents, off }, moves: clips.map((c) => ({ ...c, metres: c.metres * scale, ...(c.gone && { gone: c.gone.map((g) => g * scale) }) })) }
}

export class Player {
  readonly seconds: number
  readonly spot: Spot
  private readonly moves: Int16Array
  private readonly bones: number
  private readonly joints: Float32Array
  private readonly fit?: Fit
  /** how far each joint of this person is from the one of the clip, in the world */
  private readonly shift: Float64Array
  private readonly parts: { clip: Clip; begin: number; end: number; way: number }[] = []
  /** `joints` are the resting places of the bones of this person, `moves` the whole of moves.bin. Clips of another body come with a `fit`. */
  constructor(moves: Int16Array, joints: Float32Array, parts: Part[], spot: Spot, fit?: Fit) {
    this.moves = moves
    this.fit = fit
    this.shift = new Float64Array(fit ? joints.length : 0)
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
    const { moves: m, joints: j, spot, fit, shift } = this, scale = fit ? fit.scale : 1, a = clip.at / 2 + (one * this.bones * JOINT) / 2, b = clip.at / 2 + (two * this.bones * JOINT) / 2, sin = Math.sin(spot.yaw), cos = Math.cos(spot.yaw)
    for (let i = 0; i < this.bones; i++) {
      const p = a + i * 7, q = b + i * 7, same = m[p] * m[q] + m[p + 1] * m[q + 1] + m[p + 2] * m[q + 2] + m[p + 3] * m[q + 3] < 0 ? -w : w
      let X = m[p] * (1 - w) + m[q] * same, Y = m[p + 1] * (1 - w) + m[q + 1] * same, Z = m[p + 2] * (1 - w) + m[q + 2] * same, W = m[p + 3] * (1 - w) + m[q + 3] * same
      // Math.hypot makes a list for each call
      const l = Math.sqrt(X * X + Y * Y + Z * Z + W * W) || TURN
      X /= l; Y /= l; Z /= l; W /= l
      // plain numbers, no lists: this runs for every bone of everybody in every frame (tools/crowd/same.ts)
      const xx = 1 - 2 * (Y * Y + Z * Z), xy = 2 * (X * Y - Z * W), xz = 2 * (X * Z + Y * W), yx = 2 * (X * Y + Z * W), yy = 1 - 2 * (X * X + Z * Z), yz = 2 * (Y * Z - X * W), zx = 2 * (X * Z - Y * W), zy = 2 * (Y * Z + X * W), zz = 1 - 2 * (X * X + Y * Y)
      const jx = j[i * 3], jy = j[i * 3 + 1], jz = j[i * 3 + 2]
      const left = ((m[p + 4] * (1 - w) + m[q + 4] * w) / UNIT) * scale - xx * jx - xy * jy - xz * jz, up = ((m[p + 5] * (1 - w) + m[q + 5] * w) / UNIT) * scale - yx * jx - yy * jy - yz * jz, ahead = ((m[p + 6] * (1 - w) + m[q + 6] * w) / UNIT) * scale - zx * jx - zy * jy - zz * jz + way
      const o = at + i * 12
      out[o] = xx * cos + zx * sin
      out[o + 1] = xy * cos + zy * sin
      out[o + 2] = xz * cos + zz * sin
      out[o + 3] = left * cos + ahead * sin + spot.x
      out[o + 4] = yx
      out[o + 5] = yy
      out[o + 6] = yz
      out[o + 7] = up
      out[o + 8] = zx * cos - xx * sin
      out[o + 9] = zy * cos - xy * sin
      out[o + 10] = zz * cos - xz * sin
      out[o + 11] = ahead * cos - left * sin + spot.z
      if (!fit || fit.parents[i] < 0) continue
      // another body: every joint goes on from the one it hangs from, by what the two bodies differ there
      const from = fit.parents[i], r = at + from * 12, x0 = fit.off[i * 3], y0 = fit.off[i * 3 + 1], z0 = fit.off[i * 3 + 2]
      out[o + 3] += shift[i * 3] = shift[from * 3] + out[r] * x0 + out[r + 1] * y0 + out[r + 2] * z0
      out[o + 7] += shift[i * 3 + 1] = shift[from * 3 + 1] + out[r + 4] * x0 + out[r + 5] * y0 + out[r + 6] * z0
      out[o + 11] += shift[i * 3 + 2] = shift[from * 3 + 2] + out[r + 8] * x0 + out[r + 9] * y0 + out[r + 10] * z0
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
