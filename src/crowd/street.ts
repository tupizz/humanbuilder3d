/**
 * The package of a street: one file with the nets, the people and the clips that they share in families, and the lists that a WebGL 2
 * page makes textures of (docs/crowd.md, "The package of a street"). Nothing here needs three.js or a browser.
 */
import { netBytes, NORMAL, POINT, readNets, readPerson, type Clip, type CrowdFile, type FarPerson, type PersonFile } from './format.ts'
import { borrowed, Player, type Part, type Spot } from './play.ts'

/** Another number is another layout: whoever reads the file refuses what they do not know. */
export const VERSION = 1
/** "G3DS", the first four bytes. */
const MARK = 0x53443347
/** Bytes before the text: mark, version and length of the text. */
const HEAD = 12
/** Texels in a line of the table of rows. */
export const WIDE = 1024

type Shared = Omit<CrowdFile, 'version' | 'people'>
export interface StreetText extends Shared {
  /** `family` is a place in `families` */
  people: (Omit<PersonFile, 'moves'> & { family: number })[]
  /** the clips of a family were made on the body of `person`; `at` counts from the beginning of the clips */
  families: { person: number; moves: Clip[] }[]
  /** bytes of what follows the text, in this order */
  parts: { nets: number; people: number; moves: number }
  /** files that have to travel with this one */
  notices: string[]
}
export function writeStreet(text: Omit<StreetText, 'parts'>, nets: Uint8Array, people: Uint8Array, moves: Uint8Array): Uint8Array {
  if (text.carry !== 2) throw new Error('a street has two bones to a point')
  const even = (n: number) => Math.ceil(n / 4) * 4, parts = { nets: even(nets.length), people: people.length, moves: moves.length }
  const words = new TextEncoder().encode(JSON.stringify({ ...text, parts })), start = even(HEAD + words.length), out = new Uint8Array(start + parts.nets + parts.people + parts.moves)
  new Uint32Array(out.buffer, 0, 3).set([MARK, VERSION, start - HEAD])
  // spaces up to a multiple of four
  out.fill(32, HEAD, start).set(words, HEAD)
  out.set(nets, start)
  out.set(people, start + parts.nets)
  out.set(moves, start + parts.nets + parts.people)
  return out
}

/** A list and the size of the texture that it fills. */
export interface Table<A> { data: A; width: number; height: number }
export interface StreetNet {
  indices: Uint16Array
  /** one number for each point: its first bone, its second bone, the share of the first out of 255, and its zone, a byte each from the lowest */
  carried: Uint32Array
  /** words of a row before its points, and bytes of a row before their normals */
  first: number
  normals: number
}
export interface Street {
  /** as crowd.json tells it. Everybody has the clips of their family, with the ground that they cover themselves. */
  file: CrowdFile
  people: FarPerson[]
  nets: StreetNet[]
  /** R32UI: the rows one after the other, `file.row / 4` words each */
  rows: Table<Uint32Array>
  /** RGBA32F: a line for each person with the linear color of each zone, in a T-shirt and long trousers */
  paints: Table<Float32Array>
  /** RGBA32F: a line for each of so many people on the street, with three texels for each bone. `Player.write(seconds, bones.data, line * 4 * bones.width)` fills one. */
  bones(people: number): Table<Float32Array>
  /** RG32UI: a line for each net. Its instance `i` is the person whose line of `bones` and whose place in `file.people` stand there. */
  who(people: number): Table<Uint32Array>
  /** somebody on the street, who plays clips out of `file.people[person].moves` */
  player(person: number, parts: Part[], spot: Spot): Player
}
const linear = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4

/** Throws when the bytes are not a street, are cut short, or are of a version that this code does not know. */
export function openStreet(bytes: ArrayBuffer): Street {
  const [mark, version, long] = bytes.byteLength < HEAD ? [] : new Uint32Array(bytes, 0, 3)
  if (mark !== MARK) throw new Error('This is not the package of a street.')
  if (version !== VERSION) throw new Error(`This package of a street has version ${version}, and this reader knows version ${VERSION} alone.`)
  if (HEAD + long > bytes.byteLength) throw new Error('This package of a street is cut short.')
  const { people: told, families, parts, notices: _, ...shared } = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, HEAD, long))) as StreetText, start = HEAD + long, end = start + parts.nets + parts.people
  if (end + parts.moves !== bytes.byteLength) throw new Error('This package of a street is cut short.')

  const file: CrowdFile = { version: 1, ...shared, people: told.map((p) => ({ ...p, moves: [] })) }, { zones, paints, row } = file, words = row / 4, moves = new Int16Array(bytes, end, parts.moves / 2), all = bytes.slice(start + parts.nets, end)
  const people = told.map((_, i) => readPerson(file, all, i)), worn = told.map(({ family }, i) => borrowed(file, families[family].moves, people[i].joints, people[families[family].person].joints))
  file.people.forEach((p, i) => { p.moves = worn[i].moves })

  let at = 0
  const nets = readNets(file, bytes.slice(start, start + parts.nets)).map(({ indices, zone, bone, share }): StreetNet => {
    const first = at
    at += netBytes(zone.length)
    return { indices, carried: Uint32Array.from(zone, (z, v) => bone[v * 2] | (bone[v * 2 + 1] << 8) | (share[v * 2] << 16) | (z << 24)), first: first / 4, normals: first + zone.length * POINT }
  })
  const rows = { data: new Uint32Array(Math.ceil((words * told.length) / WIDE) * WIDE), width: WIDE, height: Math.ceil((words * told.length) / WIDE) }
  rows.data.set(new Uint32Array(all))
  const paint = zones.map((z) => paints.indexOf(z === 'forearm' ? 'skin' : z === 'shin' ? 'trousers' : z))
  return {
    file, people, nets, rows,
    paints: { data: Float32Array.from(people.flatMap(({ colors }) => paint.flatMap((c) => [linear(colors[c * 3]), linear(colors[c * 3 + 1]), linear(colors[c * 3 + 2]), 1]))), width: zones.length, height: told.length },
    bones: (n) => ({ data: new Float32Array(n * file.bones.length * 12), width: file.bones.length * 3, height: n }),
    who: (n) => ({ data: new Uint32Array(n * nets.length * 2), width: n, height: nets.length }),
    player: (i, list, spot) => new Player(moves, people[i].joints, list, spot, families[told[i].family].person === i ? undefined : worn[i].fit),
  }
}

/**
 * For the vertex shader of a WebGL 2 page, which draws a net with `drawElementsInstanced`: `crowdPoint()` is where the point is in the
 * world, `crowdFacing()` the way its surface faces there, and `crowdPaint()` its linear color. The one thing it is not given by a
 * texture is `crowdCarried`, the list of the net, as an attribute of whole numbers.
 */
export const GLSL = /* glsl */ `
uniform highp usampler2D crowdRows, crowdWho;
uniform highp sampler2D crowdBones, crowdPaints;
// the line of the net in crowdWho, its \`first\` and its \`normals\`, and the words of a row
uniform highp ivec4 crowdNet;
in highp uint crowdCarried;
ivec2 crowdOne() { return ivec2(texelFetch(crowdWho, ivec2(gl_InstanceID, crowdNet.x), 0).xy); }
uint crowdWord(int person, int word) { int at = person * crowdNet.w + word; return texelFetch(crowdRows, ivec2(at % ${WIDE}, at / ${WIDE}), 0).r; }
vec3 crowdTaken(int line, vec4 v) {
  ivec2 bone = 3 * ivec2(crowdCarried & 255u, (crowdCarried >> 8) & 255u);
  float share = float((crowdCarried >> 16) & 255u) / 255.0;
  vec3 one = vec3(dot(texelFetch(crowdBones, ivec2(bone.x, line), 0), v), dot(texelFetch(crowdBones, ivec2(bone.x + 1, line), 0), v), dot(texelFetch(crowdBones, ivec2(bone.x + 2, line), 0), v));
  vec3 two = vec3(dot(texelFetch(crowdBones, ivec2(bone.y, line), 0), v), dot(texelFetch(crowdBones, ivec2(bone.y + 1, line), 0), v), dot(texelFetch(crowdBones, ivec2(bone.y + 2, line), 0), v));
  return one * share + two * (1.0 - share);
}
vec3 crowdPoint() {
  ivec2 one = crowdOne();
  int at = crowdNet.y + gl_VertexID * ${POINT / 4};
  int xy = int(crowdWord(one.y, at)), z = int(crowdWord(one.y, at + 1));
  return crowdTaken(one.x, vec4(vec3((xy << 16) >> 16, xy >> 16, (z << 16) >> 16) / 4096.0, 1.0));
}
vec3 crowdFacing() {
  ivec2 one = crowdOne();
  int at = crowdNet.z + gl_VertexID * ${NORMAL};
  int pair = int(crowdWord(one.y, at >> 2) >> uint((at & 2) * 8));
  vec2 p = vec2((pair << 24) >> 24, (pair << 16) >> 24) / 127.0;
  float z = 1.0 - abs(p.x) - abs(p.y), under = max(-z, 0.0);
  p += vec2(p.x < 0.0 ? under : -under, p.y < 0.0 ? under : -under);
  return normalize(crowdTaken(one.x, vec4(p, z, 0.0)));
}
vec3 crowdPaint() {
  int person = crowdOne().y;
  float tone = float((crowdWord(person, crowdNet.y + gl_VertexID * ${POINT / 4} + 1) >> 16) & 255u) / 128.0;
  return texelFetch(crowdPaints, ivec2(int(crowdCarried >> 24), person), 0).rgb * tone;
}
`
