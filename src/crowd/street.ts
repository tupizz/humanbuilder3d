/**
 * The package of a street: one file with the nets, the people and the clips that they share in families, and the lists that a WebGL 2
 * page makes textures of (docs/crowd.md, "The package of a street"). Nothing here needs three.js or a browser.
 */
import { listed, readBodies, WIDE, type CrowdData } from './data.ts'
import { NORMAL, POINT, readNets, type Clip, type CrowdFile, type PersonFile } from './format.ts'
import { borrowed, Player } from './play.ts'

/** Another number is another layout: whoever reads the file refuses what they do not know. */
export const VERSION = 1
/** "G3DS", the first four bytes. */
const MARK = 0x53443347
/** Bytes before the text: mark, version and length of the text. */
const HEAD = 12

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

/** Opens `street.bin`, the package of a street. Throws when the bytes are something else, are cut short, or are of a version that this code does not know. */
export function openStreet(bytes: ArrayBuffer): CrowdData {
  const [mark, version, long] = bytes.byteLength < HEAD ? [] : new Uint32Array(bytes, 0, 3)
  if (mark !== MARK) throw new Error('This is not the package of a street.')
  if (version !== VERSION) throw new Error(`This package of a street has version ${version}, and this reader knows version ${VERSION} alone.`)
  if (HEAD + long > bytes.byteLength) throw new Error('This package of a street is cut short.')
  const { people: told, families, parts, notices: _, ...shared } = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, HEAD, long))) as StreetText, start = HEAD + long, end = start + parts.nets + parts.people
  if (end + parts.moves !== bytes.byteLength) throw new Error('This package of a street is cut short.')

  const file: CrowdFile = { version: 1, ...shared, people: told.map((p) => ({ ...p, moves: [] })) }, moves = new Int16Array(bytes, end, parts.moves / 2), all = bytes.slice(start + parts.nets, end)
  const people = readBodies(file, all), worn = told.map(({ family }, i) => borrowed(file, families[family].moves, people[i].joints, people[families[family].person].joints))
  // everybody has the clips of their family, with the ground that they cover themselves
  file.people.forEach((p, i) => { p.moves = worn[i].moves })
  return listed(file, readNets(file, bytes.slice(start, start + parts.nets)), all, people, (i, list, spot, from) => new Player(moves, people[i].joints, list, spot, families[told[i].family].person === i ? undefined : worn[i].fit, from))
}

/**
 * For the vertex shader of a WebGL 2 page, which draws a net with `drawElementsInstanced`: `crowdPoint()` is where the point is in the
 * world, `crowdFacing()` the way its surface faces there, and `crowdPaint()` its linear color. The one thing it is not given by a
 * texture is `crowdCarried`, the list of the net, as an attribute of whole numbers.
 */
export const GLSL: string = /* glsl */ `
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
