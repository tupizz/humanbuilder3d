/**
 * Who is in a crowd now, and the lists that a graphics chip draws them from (docs/crowd.md). Nothing here needs three.js: `Crowd` in
 * crowd.ts gives the lists to WebGPURenderer, and a page with a renderer of its own takes them from here.
 */
import type { Spot, Vec3 } from '../human/act.ts'
import type { CrowdData, Table } from './data.ts'
import type { Box, Part, Player } from './play.ts'

export { openCrowd, type CrowdData, type CrowdNet, type Table } from './data.ts'
export type { Box } from './play.ts'
export { GLSL, openStreet } from './street.ts'

/** A clip by its name, once, or for so many turns. Without `turns` the last one of a list goes on for as long as it can. */
export type Move = string | { clip: string; turns?: number }
export interface JoinOptions extends Spot {
  /** Their place in the list of people of the data. Without it everybody is the next one, and after the last comes the first again. */
  person?: number
  /** What they do, one after the other. Without it they stand. */
  moves?: readonly Move[]
  /** Seconds since they began with it, so that a crowd does not step as one. `at` is where they began, so somebody who walks is that much further on. */
  since?: number
}
export interface PlayOptions extends Spot {
  /** Begins at once. Without this they end the turn of the clip that they are in, and then no leg jumps. */
  now?: boolean
}
/** Where a crowd is seen from. */
export interface Eye {
  /** The place of the camera, meters, in the space of the crowd. */
  x: number
  y: number
  z: number
  /** How many pixels tall one meter is, one meter away: `height / (2 * Math.tan(fov / 2))`. */
  pixels: number
}
export interface ListsOptions {
  /** How many people there is room for. The lists are made for so many and never grow. */
  most: number
  /** Whoever of 1.70 m would be fewer pixels tall than this is drawn with the simple net. It is 54 when left out. */
  swap?: number
}

/** `now` plays until `next` begins, if there is one. */
interface Row { readonly person: number; now: Player; next?: Player; net: number; shown: boolean; clock: { seconds: number } }
let rowOf!: (someone: Someone) => Row, made!: (row: Row) => Someone

/** Somebody in a crowd. `crowd.add` makes them. */
export class Someone {
  private readonly row: Row
  /** They are made by `crowd.add`. */
  private constructor(row: Row) { this.row = row }
  static {
    rowOf = (someone) => someone.row
    made = (row) => new Someone(row)
  }

  /** Their place in the list of people of the data. */
  get person(): number { return this.row.person }
  /** Where they are now, on the floor, in the space of the crowd. */
  get at(): Vec3 { const { x, y, z } = placeAt(this.row.now, this.row.clock.seconds); return [x, y, z] }
  /** The way they face, in radians: 0 along +Z, a quarter turn along +X. */
  get facing(): number { return this.row.now.spot.yaw }
  /** The name of the clip that plays. */
  get doing(): string { return this.row.now.at(this.row.clock.seconds).clip.name }
  /** What they lift or put down, or will lift, and where it is. `since` is the second of the crowd at which they last had it. */
  get box(): Box | undefined { return this.row.now.box(this.row.clock.seconds) }
}
const placeAt = (player: Player, moment: number) => { const { x, y = 0, z, yaw } = player.spot, { way } = player.at(moment); return { x: x + way * Math.sin(yaw), y, z: z + way * Math.cos(yaw), yaw } }

/**
 * Who is in a crowd, and the lists they are drawn from. They hold what the last `step` left there.
 * @example const lists = new CrowdLists(openStreet(await (await fetch('/street.bin')).arrayBuffer()), { most: 200 })
 */
export class CrowdLists {
  readonly data: CrowdData
  readonly most: number
  /** `RGBA32F`: a line for each person who is there, three texels to a bone. Only the first `people.length` lines are in use. */
  readonly bones: Table<Float32Array>
  /** `RG32UI`: a line for each net. Its instance `i` is the person whose line of `bones` and whose place in the data stand there. */
  readonly who: Table<Uint32Array>
  /** How many people each net draws. */
  readonly counts: Uint32Array
  private readonly swap: number
  /** the person of line `i` of `bones` is `rows[i]` */
  private readonly rows: Row[] = []
  private readonly all: Someone[] = []
  private readonly clock = { seconds: 0 }
  private next = 0

  constructor(data: CrowdData, { most, swap = 54 }: ListsOptions) {
    if (!Number.isInteger(most) || most < 1) throw new RangeError(`\`most\` is how many people there is room for, a whole number from 1 on, not ${most}.`)
    this.data = data
    this.most = most
    this.swap = swap
    this.bones = data.bones(most)
    this.who = data.who(most)
    this.counts = new Uint32Array(data.nets.length)
  }

  /** Everybody who is there. Whoever stands at place `i` here has line `i` of `bones`. */
  get people(): readonly Someone[] { return this.all }

  /** Lets somebody in. They are drawn from the next `step` on. */
  add({ person = this.next, at, facing = 0, moves, since = 0 }: JoinOptions = {}): Someone {
    const { rows, clock, data: { file: { people } } } = this
    if (rows.length === this.most) throw new RangeError(`This crowd has room for ${this.most} people. Give it a larger \`most\`, or let somebody go first.`)
    if (!people[person]) throw new RangeError(`There are ${people.length} people in the data, from 0 on, and no person ${person}.`)
    checked(at, facing)
    if (!Number.isFinite(since)) throw new TypeError(`\`since\` is in seconds, not ${since}.`)
    const [x, y, z] = at ?? [0, 0, 0], row: Row = { person, now: this.data.player(person, this.parts(person, moves ?? [standing(people[person].moves)]), { x, y, z, yaw: facing }, clock.seconds - since), net: 0, shown: false, clock }, someone = made(row)
    this.next = (person + 1) % people.length
    rows.push(row)
    this.all.push(someone)
    return someone
  }

  /** Lets somebody go. The next `step` draws the others only. */
  remove(someone: Someone): void {
    const { rows, all } = this, i = rows.indexOf(rowOf(someone))
    if (i < 0) return
    // the last one takes their line, so that the lines in use stay together
    rows[i] = rows.at(-1)!
    all[i] = all.at(-1)!
    rows.pop()
    all.pop()
  }

  /** Tells somebody what to do next. They go on from where they are then, or from another place or another way if you name one. */
  play(someone: Someone, moves: readonly Move[], { at, facing, now = false }: PlayOptions = {}): void {
    const row = rowOf(someone), { seconds } = this.clock
    if (!this.rows.includes(row)) throw new Error('They are not in this crowd.')
    checked(at, facing)
    const from = now || !row.shown ? seconds : row.now.until(seconds), spot = placeAt(row.now, from)
    if (at) [spot.x, spot.y, spot.z] = at
    row.next = this.data.player(row.person, this.parts(row.person, moves), { ...spot, yaw: facing ?? spot.yaw }, from)
  }

  /** Moves everybody on by some seconds and writes the lists. Without an `eye` the finest net draws everybody. */
  step(seconds: number, eye?: Eye): void {
    if (!(seconds >= 0 && seconds < Infinity)) throw new RangeError(`step needs the seconds since the last picture, 0 or more, not ${seconds}.`)
    const { rows, clock, counts, bones: { data: bones, width }, who: { data: who, width: most }, swap } = this, size = width * 4, moment = clock.seconds += seconds
    counts.fill(0)
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], o = i * size
      if (row.next && moment >= row.next.from) {
        row.now = row.next
        row.next = undefined
      }
      row.now.write(moment, bones, o)
      row.shown = true
      if (eye) {
        // to the middle of a body, from the root that its bones hang from
        const x = bones[o + 3] - eye.x, y = bones[o + 7] + 0.9 - eye.y, z = bones[o + 11] - eye.z, tall = (1.7 * eye.pixels) / Math.sqrt(x * x + y * y + z * z)
        // a little further out than in, so that nobody flickers between the two
        row.net = tall < swap * (row.net ? 1.06 : 1) ? counts.length - 1 : 0
      } else row.net = 0
      const at = (row.net * most + counts[row.net]++) * 2
      who[at] = i
      who[at + 1] = row.person
    }
  }

  private parts(person: number, moves: readonly Move[]): Part[] {
    if (!moves.length) throw new RangeError('They need at least one clip to play.')
    const { moves: clips } = this.data.file.people[person]
    return moves.map((move, i): Part => {
      const { clip: name, turns: asked } = typeof move === 'string' ? { clip: move } : move, clip = clips.find((c) => c.name === name)
      if (!clip) throw new RangeError(`There is no clip "${name}" for person ${person}. There are ${clips.map((c) => c.name).join(', ')}.`)
      const turns = asked ?? (clip.loops && i === moves.length - 1 ? Infinity : 1)
      if (turns !== 1 && !clip.loops) throw new RangeError(`"${name}" does not loop, so it has one turn, not ${turns}.`)
      if (!(turns >= 1 && (turns === Infinity || Number.isInteger(turns)))) throw new RangeError(`"${name}" needs a whole number of turns from 1 on, not ${turns}.`)
      return { clip, turns }
    })
  }
}
const standing = (clips: readonly { name: string }[]) => (clips.find((c) => c.name === 'stand') ?? clips[0]).name
function checked(at?: Vec3, facing?: number): void {
  if (at !== undefined && !(Array.isArray(at) && at.length === 3 && at.every(Number.isFinite))) throw new TypeError('`at` must be [x, y, z] in meters.')
  if (facing !== undefined && !Number.isFinite(facing)) throw new TypeError(`\`facing\` is an angle in radians, not ${facing}.`)
}
