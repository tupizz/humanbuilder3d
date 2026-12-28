/** One person as the far version: the shared net laid on them, with their tones and colours. */
import { FAR_BONES } from '../../src/crowd/skeleton.ts'
import { PAINTS, zoneOf } from '../../src/crowd/zones.ts'
import type { FarPerson, Net as Shared, PersonFile } from '../../src/crowd/format.ts'
import { base, BODY, bone, COUNT, headTriangles, plan, skinIndex, skinWeight, type Near } from './near.ts'
import { Region } from '../../src/head/cage.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { weightOf, type Person } from '../../src/person/person.ts'
import { createRng } from '../../src/person/rng.ts'
import { zoneColor } from '../../src/skin/tone/tone.ts'
import { BONES, PARENTS } from '../../src/body/skeleton.ts'
import { HAIR_POINTS, hairFaces, hit, layHair, skullOf, standoff } from './hair.ts'
import { areas, lay } from './lay.ts'
import { fit, makeNet, spots } from './net.ts'

export const net = makeNet()
const FIRST = net.starts.length, PLACES = FIRST + HAIR_POINTS, HAIR = zoneOf('hair')
const faces = [...net.faces, ...hairFaces.map((t) => t.map((v) => v + FIRST))], zones = [...net.zone, ...hairFaces.map(() => HAIR)]

/** A point for each place and zone, so that no triangle has two zones. */
const known = new Map<string, number>(), place: number[] = [], zone: number[] = []
const indices = Uint16Array.from(faces.flatMap((t, f) => t.map((v) => {
  const key = `${v},${zones[f]}`
  let i = known.get(key)
  if (i === undefined) known.set(key, (i = place.push(v) - 1)), zone.push(zones[f])
  return i
})))
export const POINTS = place.length, TRIANGLES = faces.length

/** Which far bone carries what each bone of the near person carries: the closest one above it that is still there. */
const above = BONES.map((name, b) => {
  let i = b
  while (!FAR_BONES.includes(BONES[i])) i = PARENTS[i]
  // half the turn of a joint beside it, and the lower end of the limb it lies on
  const side = name.slice(-2)
  if (name.startsWith('hip_half')) return FAR_BONES.indexOf(`thigh${side}`)
  if (name.startsWith('shoulder_half')) return FAR_BONES.indexOf(`upperarm${side}`)
  return FAR_BONES.indexOf(BONES[i])
})
export const carry = (most: number): Pick<Shared, 'bone' | 'share'> => {
  const sums = Array.from({ length: PLACES }, () => new Map<number, number>())
  const add = (to: Map<number, number>, v: number, much: number) => { for (let k = v * 4; k < v * 4 + 4; k++) if (skinWeight[k]) { const b = above[skinIndex[k]]; to.set(b, (to.get(b) ?? 0) + skinWeight[k] * much) } }
  // the mean of the skin around each point, and a little of the very place it was taken from
  for (const { corners, shares, sample, area } of net.rows) corners.forEach((c, k) => { for (const [v, w] of net.samples[sample]) add(sums[c], v, w * area * shares[k] ** 2) })
  net.starts.forEach((a, i) => { for (const [s, w] of a) for (const [v, u] of net.samples[s]) add(sums[i], v, w * u * 1e-6) })
  for (let i = FIRST; i < PLACES; i++) sums[i].set(FAR_BONES.indexOf('head'), 1)
  const bones = new Uint8Array(POINTS * most), share = new Uint8Array(POINTS * most)
  place.forEach((at, p) => {
    const best = [...sums[at]].sort((a, b) => b[1] - a[1]).slice(0, most), all = best.reduce((s, b) => s + b[1], 0), whole = best.map(([, w]) => Math.round((w / all) * 255))
    whole[0] += 255 - whole.reduce((s, w) => s + w, 0)
    best.forEach(([b], k) => ((bones[p * most + k] = b), (share[p * most + k] = whole[k])))
  })
  return { bone: bones, share }
}
export const shared = (most: number): Shared => ({ indices, place: Uint16Array.from(place, (v) => place.indexOf(v)), zone: Uint8Array.from(zone), ...carry(most) })

const LIGHT = [0.2126, 0.7152, 0.0722], bright = (c: ArrayLike<number>) => LIGHT.reduce((s, w, k) => s + w * c[k], 0)
const headAt = new Map<number, number>()
net.samples.forEach((a, s) => a.length === 1 && a[0][0] >= BODY && headAt.set(a[0][0], s))
const headFaces = headTriangles.filter((t) => t.every((v) => v >= BODY))
const seen = plan.own.map((o, i) => [o, BODY + plan.cut.length + i]).filter(([o]) => ![Region.mouth, Region.ear].includes(base.zone[o] as never)).map(([, v]) => v)

/** What each place of the near net shows against the plain skin: paint, brows and beard. */
function tones({ whole, hair, bare }: Near, plain: number): Float32Array {
  const out = new Float32Array(net.samples.length).fill(1), { head: paint } = whole.paint, hairs = bright(hair.colors.head)
  for (const [v, s] of headAt) {
    const i = v - BODY, own = bright(paint.color.subarray(i * 3, i * 3 + 3)), cover = Math.min(1, paint.stubble[i] * 0.66)
    out[s] = ((own + (own * 0.5 + hairs * 0.25 - own) * cover) * (1 - 0.38 * paint.cavity[i])) / plain
  }
  const CELL = 0.004, grid = new Map<string, number[]>(), key = (x: number, y: number, z: number) => `${x},${y},${z}`, cell = (p: ArrayLike<number>, at: number) => [0, 1, 2].map((k) => Math.floor(p[at + k] / CELL))
  for (const v of seen) { const [x, y, z] = cell(bare, v * 3), k = key(x, y, z); (grid.get(k) ?? grid.set(k, []).get(k)!).push(v) }
  const area = areas(bare, headFaces, COUNT), white = bright(hair.colors.white)
  for (const [name, thick] of [['brows', 1.1], ['beard', 1]] as const) {
    const r = hair.parts[name], q = r.positions, cover = new Map<number, number>(), grey = Math.min(1, hair.spec.grey * (name === 'brows' ? 0.8 : 1))
    for (let i = 0; i + 3 < q.length / 3; i += 2) {
      const o = i * 3, long = Math.hypot(q[o + 6] - q[o], q[o + 7] - q[o + 1], q[o + 8] - q[o + 2])
      if (!long || long > 0.03) continue
      const [x, y, z] = cell(q, o), near: [number, number][] = []
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const v of grid.get(key(x + a, y + b, z + c)) ?? []) near.push([v, Math.exp(-((bare[v * 3] - q[o]) ** 2 + (bare[v * 3 + 1] - q[o + 1]) ** 2 + (bare[v * 3 + 2] - q[o + 2]) ** 2) / 0.0025 ** 2)])
      const sum = near.reduce((s, [, w]) => s + w, 0)
      if (sum > 1e-6) for (const [v, w] of near) cover.set(v, (cover.get(v) ?? 0) + (w / sum) * 2 * Math.abs(r.hair[i * 4]) * 0.6 * long * thick)
    }
    const own = bright(hair.colors[name]), tone = ((own + (white - own) * grey) * 0.8) / plain
    for (const [v, much] of cover) { const s = headAt.get(v)!; out[s] += (tone - out[s]) * (1 - Math.exp(-much / area[v])) }
  }
  return out
}

const CLOTH = {
  shirt: ['#e8e4da', '#22304a', '#7b2d2b', '#3f6b57', '#c9a227', '#5b7fa6', '#1f1f22', '#a9b2b8', '#d98a5b', '#6d4a7c', '#f2f2f0', '#2f7f86'],
  trousers: ['#27364f', '#3b4a63', '#2a2a2d', '#5a5347', '#8a7a5f', '#474d52', '#1d2433'],
  shoe: ['#2a2522', '#e6e3dd', '#5b4030', '#1b1c20', '#6f7378'], sole: ['#d9d5cb', '#b9b2a5', '#2b2b2b'],
}
const bytes = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const srgb = (c: ArrayLike<number>) => Array.from(c, (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))

const deep = shade()
/** How open each place is to the sky, on the body of middle size: folds of the arm, the fork, under the chin. */
function shade(): Float32Array {
  const p = net.middle, n = vertexNormals(p, Uint32Array.from(net.faces.flat())), out = new Float32Array(PLACES).fill(1), RAYS = 48
  for (let v = 0; v < FIRST; v++) {
    const N = n.subarray(v * 3, v * 3 + 3), from = [0, 1, 2].map((k) => p[v * 3 + k] + N[k] * 0.004) as [number, number, number]
    let open = 0, all = 0
    for (let i = 0; i < RAYS; i++) {
      const y = 1 - (2 * i + 1) / RAYS, r = Math.sqrt(1 - y * y), a = i * 2.39996, d: [number, number, number] = [r * Math.cos(a), y, r * Math.sin(a)], much = Math.max(0, d[0] * N[0] + d[1] * N[1] + d[2] * N[2]) * (1 + 0.5 * y)
      if (!much) continue
      const far = hit(p, net.faces, from, d)
      all += much; open += much * (far > 0 ? Math.min(1, far / 0.5) * 0.6 : 1)
    }
    out[v] = 0.6 + 0.4 * (open / (all || 1))
  }
  return out
}

export interface Far { person: Person; far: FarPerson; file: Omit<PersonFile, 'moves'>; near: Near }
export function makeFar(who: Near): Far {
  const { person, bare, worn, rest } = who, body = fit(net, who), skull = skullOf(who), skin = zoneColor(person.skin, 'face'), hair = layHair(who, skull, body, net.head, skin)
  const all = new Float32Array(PLACES * 3), grown = hairFaces.filter((t) => t.every((v) => hair.grown[v]))
  // the scalp stays under the hair, whose flat triangles would cut into it
  const under = new Set(net.head.flat())
  for (const v of under) {
    const d = [0, 1, 2].map((k) => body[v * 3 + k] - skull.centre[k]), far = Math.hypot(...d), roof = hit(hair.points, grown, skull.centre, d.map((x) => x / far) as [number, number, number])
    if (roof && far > roof - 0.005) for (let k = 0; k < 3; k++) body[v * 3 + k] = skull.centre[k] + (d[k] * (roof - 0.005)) / far
  }
  all.set(body)
  all.set(hair.points, FIRST * 3)

  const plain = bright(skin), painted = tones(who, plain), start = spots(Float32Array.from({ length: painted.length * 3 }, (_, i) => painted[(i / 3) | 0]), net.starts).filter((_, i) => i % 3 === 0)
  const tone = lay(net.rows, net.near, painted, start, 1, net.stiff * 0.3)
  // white, iris, lashes and the shade of the lid together
  for (const v of net.eyes) tone[v] = Math.min(0.62, 0.34 + 0.03 / plain)
  const gap = spots(Float32Array.from({ length: COUNT * 3 }, (_, i) => { const v = ((i / 3) | 0) * 3; return Math.hypot(worn[v] - bare[v], worn[v + 1] - bare[v + 1], worn[v + 2] - bare[v + 2]) }), net.samples).filter((_, i) => i % 3 === 0), gaps = net.starts.map((a) => a.reduce((s, [v, w]) => s + w * gap[v], 0))
  const joints = Float32Array.from(FAR_BONES.flatMap((name) => rest[bone(name)])), pick = createRng(person.seed, 'crowd.clothes'), one = (list: string[]) => bytes(list[Math.floor(pick.next() * list.length)])
  const colors: Record<(typeof PAINTS)[number], number[]> = { skin: srgb(skin), shirt: one(CLOTH.shirt), trousers: one(CLOTH.trousers), shoe: one(CLOTH.shoe), sole: one(CLOTH.sole), hair: srgb(hair.color) }
  const at = (v: number) => all.subarray(v * 3, v * 3 + 3), rim = skull.centre[1] + 0.005, beside = place.filter((v) => v >= FIRST && at(v)[1] < rim && at(v)[1] > rim - 0.07).map((v) => standoff(skull, at(v)))
  const wide = Math.max(0, ...beside), { spec } = who.hair, head = rest[bone('head')]
  return {
    person, near: who,
    far: {
      positions: Float32Array.from(place.flatMap((v) => [...at(v)])), tone: Float32Array.from(place, (v) => (v < FIRST ? tone[v] * deep[v] : hair.tone[v - FIRST])),
      room: Float32Array.from(place, (v) => (v < FIRST ? gaps[v] : Math.max(0, standoff(skull, at(v))))), joints, colors: Uint8Array.from(PAINTS.flatMap((name) => colors[name])),
    },
    file: {
      seed: person.seed, sex: person.sex, age: person.age, height: person.height, weight: Math.round(weightOf(person) * 10) / 10,
      hair: { cut: spec.cut, style: spec.style, curl: spec.curl, helmet: wide < 0.05, cap: wide < 0.05 },
      skull: { centre: skull.centre.map((v, k) => +(v - head[k]).toFixed(4)), radii: skull.radii.map((v) => +v.toFixed(4)) },
    },
  }
}
