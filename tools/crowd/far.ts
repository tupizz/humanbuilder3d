/** One person as the far version: the shared net laid on them, with their tones and colors. */
import { workerData } from 'node:worker_threads'
import { FAR_BONES } from '../../src/crowd/skeleton.ts'
import { PAINTS, zoneOf } from '../../src/crowd/zones.ts'
import type { FarPerson, Net as Shared, PersonFile, Points } from '../../src/crowd/format.ts'
import { base, BODY, bone, COUNT, headTriangles, ofHead, plan, skinIndex, skinWeight, type Near } from './near.ts'
import { Region } from '../../src/head/cage.ts'
import { smooth } from '../../src/clothes/drape.ts'
import { vertexNormals } from '../../src/person/part.ts'
import { weightOf, type Person } from '../../src/person/person.ts'
import { createRng } from '../../src/person/rng.ts'
import { zoneColor } from '../../src/skin/tone/tone.ts'
import { BONES, PARENTS } from '../../src/body/skeleton.ts'
import { HAIR_POINTS, hairFaces, hit, layHair, simpleHair, skullOf, standoff, wider, type Skull } from './hair.ts'
import { areas, lay } from './lay.ts'
import { facing, fit, makeNet, spot, type Net } from './net.ts'

const HAIR = zoneOf('hair'), SHIRT = zoneOf('shirt'), LIPS = zoneOf('lips'), EYES = zoneOf('eyes'), BROWS = zoneOf('brows'), PELVIS = FAR_BONES.indexOf('pelvis')
interface Level { net: Net; hair: number[][]; /** places of body and head; those of the hair follow */ first: number; indices: Uint16Array; place: number[]; zone: number[]; deep: Float32Array }
function level(simple: boolean): Level {
  const net = makeNet(simple), hair = simple ? simpleHair : hairFaces, first = net.starts.length, faces = [...net.faces, ...hair.map((t) => t.map((v) => v + first))], zones = [...net.zone, ...hair.map(() => HAIR)]
  // a point for each place and zone, so that no triangle has two zones
  const known = new Map<string, number>(), place: number[] = [], zone: number[] = []
  const indices = Uint16Array.from(faces.flatMap((t, f) => t.map((v) => {
    const key = `${v},${zones[f]}`
    let i = known.get(key)
    if (i === undefined) known.set(key, (i = place.push(v) - 1)), zone.push(zones[f])
    return i
  })))
  return { net, hair, first, indices, place, zone, deep: shade(net) }
}
/** The nets, the finest first; a worker is given those that the main thread made. */
export const levels: Level[] = workerData?.levels ?? [level(false), level(true)]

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
/** how much of the turn of a thigh the front of the hem takes */
const LIFT = 0.5
const carry = ({ net, first, place }: Level, most: number): Pick<Shared, 'bone' | 'share'> => {
  const sums = Array.from({ length: first + HAIR_POINTS }, () => new Map<number, number>())
  const add = (to: Map<number, number>, v: number, much: number) => { for (let k = v * 4; k < v * 4 + 4; k++) if (skinWeight[k]) { const b = above[skinIndex[k]]; to.set(b, (to.get(b) ?? 0) + skinWeight[k] * much) } }
  // the mean of the skin around each point, and a little of the very place it was taken from
  for (const { corners, shares, sample, area } of net.rows) corners.forEach((c, k) => { for (const [v, w] of net.samples[sample]) add(sums[c], v, w * area * shares[k] ** 2) })
  net.starts.forEach((a, i) => { for (const [s, w] of a) for (const [v, u] of net.samples[s]) add(sums[i], v, w * u * 1e-6) })
  // the hem hangs from the hips in one piece, and in front it goes some of the way with a thigh that comes up under it
  const [x, z] = [0, 2].map((k) => net.hem.map((v) => net.middle[v * 3 + k])), half = Math.max(...x), front = Math.max(...z), deep = front - Math.min(...z), ahead = (v: number) => smooth(0.35, 0.75, 1 - (front - net.middle[v * 3 + 2]) / deep)
  const thighs = ['thigh_l', 'thigh_r'].map((name) => FAR_BONES.indexOf(name))
  net.hem.forEach((v, i) => {
    const much = LIFT * smooth(0.05, 0.4, Math.abs(x[i]) / half) * ahead(v)
    sums[v] = new Map([[PELVIS, 1 - much], [thighs[x[i] > 0 ? 0 : 1], much]])
  })
  // behind, no part of the shirt goes with a thigh: it would come out under the hem
  for (const v of new Set(net.faces.filter((_, f) => net.zone[f] === SHIRT).flat())) if (!net.hem.includes(v)) for (const b of thighs) {
    const own = sums[v].get(b) ?? 0, back = own * (1 - ahead(v))
    if (back) sums[v].set(b, own - back).set(PELVIS, (sums[v].get(PELVIS) ?? 0) + back)
  }
  // and the end of a sleeve turns with the arm as one ring, as that of the near shirt does
  for (const v of net.sleeves) sums[v] = new Map([[FAR_BONES.indexOf(net.middle[v * 3] > 0 ? 'upperarm_l' : 'upperarm_r'), 1]])
  for (let i = first; i < sums.length; i++) sums[i].set(FAR_BONES.indexOf('head'), 1)
  const bones = new Uint8Array(place.length * most), share = new Uint8Array(place.length * most)
  place.forEach((at, p) => {
    const best = [...sums[at]].sort((a, b) => b[1] - a[1]).slice(0, most), all = best.reduce((s, b) => s + b[1], 0), whole = best.map(([, w]) => Math.round((w / all) * 255))
    whole[0] += 255 - whole.reduce((s, w) => s + w, 0)
    best.forEach(([b], k) => ((bones[p * most + k] = b), (share[p * most + k] = whole[k])))
  })
  return { bone: bones, share }
}
/** What everybody shares, for each net. */
export const shared = (most: number): Shared[] => levels.map((l) => ({ indices: l.indices, zone: Uint8Array.from(l.zone), ...carry(l, most) }))

const LIGHT = [0.2126, 0.7152, 0.0722], bright = (c: ArrayLike<number>) => LIGHT.reduce((s, w, k) => s + w * c[k], 0)
const headFaces = headTriangles.filter((t) => t.every((v) => v >= BODY))
const seen = plan.own.map((o, i) => [o, BODY + plan.cut.length + i]).filter(([o]) => ![Region.mouth, Region.ear].includes(base.zone[o] as never)).map(([, v]) => v)

/** What each point of the near net shows against the plain skin: paint, brows and beard. */
function tones({ whole, hair, bare }: Near, plain: number): Float32Array {
  const out = new Float32Array(COUNT).fill(1), { head: paint } = whole.paint, hairs = bright(hair.colors.head)
  for (let v = BODY; v < COUNT; v++) {
    const i = v - BODY, own = bright(paint.color.subarray(i * 3, i * 3 + 3)), cover = Math.min(1, paint.stubble[i] * 0.66)
    out[v] = ((own + (own * 0.5 + hairs * 0.25 - own) * cover) * (1 - 0.38 * paint.cavity[i])) / plain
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
    for (const [v, much] of cover) out[v] += (tone - out[v]) * (1 - Math.exp(-much / area[v]))
  }
  return out
}

const CLOTH = {
  shirt: ['#e8e4da', '#22304a', '#7b2d2b', '#3f6b57', '#c9a227', '#5b7fa6', '#1f1f22', '#a9b2b8', '#d98a5b', '#6d4a7c', '#f2f2f0', '#2f7f86'],
  trousers: ['#27364f', '#3b4a63', '#2a2a2d', '#5a5347', '#8a7a5f', '#474d52', '#1d2433', '#b9ad97', '#8d99a6', '#6b3f2e'],
  shoe: ['#2a2522', '#e6e3dd', '#5b4030', '#1b1c20', '#6f7378'], sole: ['#d9d5cb', '#b9b2a5', '#2b2b2b'],
}
const bytes = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const srgb = (c: ArrayLike<number>) => Array.from(c, (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))

/** How open each place is to the sky, on the body of middle size: folds of the arm, the fork, under the chin. */
function shade(net: Net): Float32Array {
  const p = net.middle, n = vertexNormals(p, Uint32Array.from(net.faces.flat())), first = net.starts.length, out = new Float32Array(first).fill(1), RAYS = 48
  for (let v = 0; v < first; v++) {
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

/** The scalp stays under the hair, whose flat triangles would cut into it. */
function under({ centre }: Skull, body: Float32Array, { starts, samples }: Net, hair: Float32Array, grown: number[][], short: boolean) {
  for (let v = 0; v < starts.length; v++) {
    const own = samples[starts[v][0][0]][0][0]
    // an ear stands out of short hair, and pressed under its edge it would be a dark hole
    if (own < BODY || (short && ears.has(own))) continue
    // further in than this it is no cut: the hair ends there, and what the line meets is its underside
    const most = ears.has(own) ? 0.035 : 0.012
    const d = [0, 1, 2].map((k) => body[v * 3 + k] - centre[k]), far = Math.hypot(...d), roof = hit(hair, grown, centre, d.map((x) => x / far) as [number, number, number])
    if (roof && far > roof - 0.005 && far < roof + most) for (let k = 0; k < 3; k++) body[v * 3 + k] = centre[k] + (d[k] * (roof - 0.005)) / far
  }
}

export interface Far { person: Person; far: FarPerson; file: Omit<PersonFile, 'moves'>; near: Near }
/** An eye from afar is a dark place: its white lies in the shade of lids and lashes, takes on the color of the skin around it and is never the lightest thing there. */
const eyeColor = (skin: ArrayLike<number>) => { const plain = bright(skin), much = Math.min(0.13, plain * 0.55); return [1.06, 0.99, 0.92].map((c, k) => ((c + skin[k] / plain) / 2) * much) }
const valueAt = (a: [number, number][], of: ArrayLike<number>) => a.reduce((s, [v, w]) => s + w * of[v], 0)
/** Tone of each point of an eye: its white at both ends, the iris in the middle. */
function eyeTones(net: Net): Map<number, number> {
  const own = [...new Set(net.faces.filter((_, f) => net.zone[f] === EYES).flat())], out = new Map<number, number>()
  for (const s of [1, -1]) {
    const eye = own.filter((v) => net.middle[v * 3] * s > 0), x = eye.map((v) => net.middle[v * 3]), low = Math.min(...x), high = Math.max(...x)
    eye.forEach((v, i) => out.set(v, 0.25 + 0.75 * Math.abs((2 * (x[i] - low)) / (high - low) - 1) ** 1.5))
  }
  return out
}
const mean = (list: number[][]) => [0, 1, 2].map((k) => list.reduce((s, c) => s + c[k], 0) / (list.length || 1))
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k]))
const ears = new Set([...ofHead].flatMap(([o, v]) => (base.zone[o] === Region.ear ? [v] : []))), lipPoints = [...ofHead].flatMap(([o, v]) => (base.zone[o] === Region.lip ? [v] : []))

export function makeFar(who: Near): Far {
  const { person, bare, worn, rest } = who, skull = skullOf(who), skin = zoneColor(person.skin, 'face'), plain = bright(skin), fine = levels[0]
  const bodies = levels.map(({ net }) => fit(net, who)), hair = layHair(who, skull, bodies[0], fine.net.head, skin), turned = new Set(hair.tucked.map(([i]) => i)), strands = vertexNormals(hair.points, Uint32Array.from(hairFaces.filter((t) => !t.some((v) => turned.has(v))).flat()))
  for (const [i, hem] of hair.tucked) strands.set(strands.subarray(hem * 3, hem * 3 + 3), i * 3)
  const painted = tones(who, plain), widths = Float32Array.from({ length: COUNT }, (_, v) => Math.hypot(worn[v * 3] - bare[v * 3], worn[v * 3 + 1] - bare[v * 3 + 1], worn[v * 3 + 2] - bare[v * 3 + 2]))
  const { color: paint } = who.whole.paint.head, lips = mean(lipPoints.map((v) => [...paint.subarray((v - BODY) * 3, (v - BODY) * 3 + 3)]))
  // a brow is skin seen between its hairs: as dark as the two together
  const browed = new Set(fine.net.rows.filter((r) => fine.net.zone[r.triangle] === BROWS).map((r) => r.sample)), thick = [...browed].reduce((s, i) => s + valueAt(fine.net.samples[i], painted), 0) / browed.size
  const natural = who.hair.colors.brows, cover = Math.min(1, Math.max(0, (1 - thick) / (1 - Math.min(0.9, bright(natural) / plain)))), brow = skin.map((c, k) => c + (natural[k] - c) * cover), dark = (thick * plain) / bright(brow)
  const pick = createRng(person.seed, 'crowd.clothes')
  // cloth never has the tone of what it lies beside: one of the half of the list that is furthest from it
  const one = (list: string[], beside?: number[]) => { const all = list.map(bytes), may = beside ? all.sort((a, b) => apart(b, beside) - apart(a, beside)).slice(0, Math.ceil(all.length / 2)) : all; return may[Math.floor(pick.next() * may.length)] }
  const own = srgb(skin), shirt = one(CLOTH.shirt), trousers = one(CLOTH.trousers, shirt)
  const colors: Record<(typeof PAINTS)[number], number[]> = { skin: own, shirt, trousers, shoe: one(CLOTH.shoe), sole: one(CLOTH.sole), hair: srgb(hair.color), lips: srgb(lips), eyes: srgb(eyeColor(skin)), brows: srgb(brow.map((c) => Math.min(1, c * dark))) }

  const points = levels.map(({ net, hair: strips, first, place, zone, deep }, l): Points => {
    const all = new Float32Array((first + HAIR_POINTS) * 3), ways = new Float32Array(all.length), grown = strips.filter((t) => t.every((v) => hair.grown[v]))
    all.set(bodies[l])
    all.set(l ? wider(hair, skull) : hair.points, first * 3)
    under(skull, all, net, all.slice(first * 3), grown, hair.short)
    ways.set(facing(net, who))
    ways.set(strands, first * 3)
    // skin, lips and brows are each laid from their own points, so that none bleeds into the next
    const fields = new Map([0, LIPS, BROWS].map((z) => {
      const rows = net.rows.filter((r) => { const own = net.zone[r.triangle]; return z ? own === z : own !== LIPS && own !== BROWS }), goal = net.samples.map((a) => valueAt(a, painted))
      // between its darkest and its lightest, however sharp the edge of a beard
      let low = Infinity, high = 0
      for (const r of rows) { low = Math.min(low, goal[r.sample]); high = Math.max(high, goal[r.sample]) }
      return [z, rows.length ? lay(rows, net.near, goal, Float32Array.from(net.starts, (a) => valueAt(a, goal)), 1, net.stiff * 0.3).map((v) => Math.min(high, Math.max(low, v))) : undefined]
    }))
    const gap = net.samples.map((a) => valueAt(a, widths)), gaps = net.starts.map((a) => valueAt(a, gap)), at = (v: number) => all.subarray(v * 3, v * 3 + 3)
    // the arm goes on up the sleeve: its skin does not reach out to the hem
    const sleeve = new Set(net.sleeves), arm = (v: number) => spot(bare, net.starts[v].flatMap(([s, w]) => net.samples[s].map(([u, x]): [number, number] => [u, w * x])))
    const balls = who.whole.head.eyes, eyes = eyeTones(net)
    const tone = place.map((v, i) => {
      const z = zone[i]
      if (z === HAIR) return hair.tone[v - first]
      if (z === EYES) return eyes.get(v)!
      if (z === LIPS) return (fields.get(LIPS)![v] * plain) / bright(lips) * deep[v]
      if (z === BROWS) return fields.get(BROWS)![v] / thick
      return fields.get(0)![v] * deep[v]
    })
    return {
      positions: Float32Array.from(place.flatMap((v, i) => (sleeve.has(v) && zone[i] !== SHIRT ? arm(v) : [...at(v)]))), tone: Float32Array.from(tone),
      normals: Float32Array.from(place.flatMap((v, i) => { if (zone[i] !== EYES) return [...ways.subarray(v * 3, v * 3 + 3)]; const q = at(v), c = balls[q[0] > 0 ? 0 : 1], d = c.map((x, k) => q[k] - x), far = Math.hypot(...d); return d.map((x) => x / far) })),
      room: Float32Array.from(place, (v) => (v < first ? gaps[v] : Math.max(0, standoff(skull, at(v))))),
    }
  })
  const rim = skull.centre[1] + 0.005, beside = Array.from({ length: HAIR_POINTS }, (_, v) => hair.points.subarray(v * 3, v * 3 + 3)).filter((q) => q[1] < rim && q[1] > rim - 0.07).map((q) => standoff(skull, q))
  const wide = Math.max(0, ...beside), { spec } = who.hair, head = rest[bone('head')]
  return {
    person, near: who,
    far: { points, joints: Float32Array.from(FAR_BONES.flatMap((name) => rest[bone(name)])), colors: Uint8Array.from(PAINTS.flatMap((name) => colors[name])) },
    file: {
      seed: person.seed, sex: person.sex, age: person.age, height: person.height, weight: Math.round(weightOf(person) * 10) / 10,
      hair: { cut: spec.cut, style: spec.style, curl: spec.curl, helmet: wide < 0.09, cap: wide < 0.09 },
      skull: { centre: skull.centre.map((v, k) => +(v - head[k]).toFixed(4)), radii: skull.radii.map((v) => +v.toFixed(4)) },
    },
  }
}
