/** What a crowd is made of, as the lists that a graphics chip reads (docs/crowd.md). Nothing here needs three.js or a browser. */
import { netBytes, POINT, readBody, readNets, type CrowdFile, type FarPerson, type Net } from './format.ts'
import { Player, type Part, type Spot } from './play.ts'

/** Entries in a line of the table of rows. */
export const WIDE = 1024

/** A list, and the size of the texture that it fills. The entries stand one after the other, so a buffer reads the same list without the size. */
export interface Table<A> { data: A; width: number; height: number }
/** One of the two nets that everybody shares. */
export interface CrowdNet {
  indices: Uint16Array
  /** One number for each point: its first bone, its second bone, the share of the first out of 255, and its zone, a byte each from the lowest. */
  carried: Uint32Array
  /** Words of a row before its points. */
  first: number
  /** Bytes of a row before the normals of this net. */
  normals: number
}
/** Whom a crowd is made of. It never changes, and several crowds may share it. `openStreet` and `openCrowd` make it. */
export interface CrowdData {
  /** Who they are: age, height, hair, and the names of their clips. */
  file: CrowdFile
  /** From the finest to the simplest. */
  nets: CrowdNet[]
  /** `R32UI`: the rows of `people.bin` one after the other, `file.row / 4` words each. */
  rows: Table<Uint32Array>
  /** `RGBA32F`: a line for each person with the linear color of each zone, in a T-shirt and long trousers. */
  paints: Table<Float32Array>
  /** `RGBA32F`: a line for each of so many people, with three texels for each bone. `Player.write(moment, bones.data, line * 4 * bones.width)` fills one.
   * @internal */
  bones(people: number): Table<Float32Array>
  /** `RG32UI`: a line for each net. Its instance `i` is the person whose line of `bones` and whose place in `file.people` stand there.
   * @internal */
  who(people: number): Table<Uint32Array>
  /** Somebody who plays clips out of `file.people[person].moves`, from the moment `from` of the clock on.
   * @internal */
  player(person: number, parts: Part[], spot: Spot, from?: number): Player
}
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4

/** @internal */
export const readBodies = (file: CrowdFile, rows: ArrayBuffer) => file.people.map((_, i) => readBody(file, rows, i))
/** @internal The lists of `file`, out of its nets and rows. `player` knows the clips. */
export function listed(file: CrowdFile, nets: Net[], all: ArrayBuffer, people: Pick<FarPerson, 'colors'>[], player: CrowdData['player']): CrowdData {
  if (file.carry !== 2) throw new Error(`A crowd is drawn with two bones to a point, and this one has ${file.carry}.`)
  const { zones, paints, row } = file, height = Math.ceil(((row / 4) * people.length) / WIDE), rows = { data: new Uint32Array(height * WIDE), width: WIDE, height }
  rows.data.set(new Uint32Array(all))
  const paint = zones.map((z) => paints.indexOf(z === 'forearm' ? 'skin' : z === 'shin' ? 'trousers' : z))
  let at = 0
  return {
    file, rows, player,
    nets: nets.map(({ indices, zone, bone, share }): CrowdNet => {
      const first = at
      at += netBytes(zone.length)
      return { indices, carried: Uint32Array.from(zone, (z, v) => bone[v * 2] | (bone[v * 2 + 1] << 8) | (share[v * 2] << 16) | (z << 24)), first: first / 4, normals: first + zone.length * POINT }
    }),
    paints: { data: Float32Array.from(people.flatMap(({ colors }) => paint.flatMap((c) => [linear(colors[c * 3]), linear(colors[c * 3 + 1]), linear(colors[c * 3 + 2]), 1]))), width: zones.length, height: people.length },
    bones: (n) => ({ data: new Float32Array(n * file.bones.length * 12), width: file.bones.length * 3, height: n }),
    who: (n) => ({ data: new Uint32Array(n * nets.length * 2), width: n, height: nets.length }),
  }
}

/** Opens the four files of `tools/crowd/build.ts`: `crowd.json`, already parsed, `net.bin`, `people.bin` and `moves.bin`. There everybody has clips of their own. */
export function openCrowd(file: CrowdFile, nets: ArrayBuffer, people: ArrayBuffer, moves: ArrayBuffer): CrowdData {
  const read = readBodies(file, people), clips = new Int16Array(moves)
  return listed(file, readNets(file, nets), people, read, (i, parts, spot, from) => new Player(clips, read[i].joints, parts, spot, undefined, from))
}
