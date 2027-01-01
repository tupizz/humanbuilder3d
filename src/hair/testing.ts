// People and measuring tools the hair tests share.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readSkin } from '../body/skin.ts'
import { prepareBase } from '../head/base/face.ts'
import { unpack } from '../head/base/file.ts'
import { refineNeck } from '../person/band.ts'
import { planNeck } from '../person/join.ts'
import { createPerson, type Person, type PersonPatch } from '../person/person.ts'
import { painted, shapeWhole, underHair, type Shape } from '../person/whole.ts'
import { Region } from '../head/cage.ts'
import { ATLAS_COLUMNS, lockAtlas } from './atlas.ts'
import { buildHair, type HairData } from './build.ts'
import { drawnAt, locksAt } from './far.ts'
import { placesOf } from './places.ts'
import { scalpOf } from './scalp.ts'
import { paintRoots } from './skin.ts'
import { Column, COVER, type Strand } from './strand.ts'

export type Case = [string, number, PersonPatch]

const base = prepareBase(await unpack(readFileSync('src/head/data/head-1.bin'))), skin = await readSkin(new Uint8Array(readFileSync('src/body/data/person-2.bin')))
const plan = refineNeck(planNeck(await unpack(readFileSync('src/person/data/neck-1.bin')), base.surfaces.skin, skin), skin)

/** `change` is told the shape of the person before any hair grows. */
export function grow(person: Person, change?: (shape: Shape) => void) {
  const whole = shapeWhole(skin, base, plan, person), { head } = whole
  change?.(whole)
  const body = underHair(plan, whole)
  return { person, whole, head, body, hair: buildHair(person, head, body) }
}

/** The whole person with the paint that this hair leaves. */
export const paintedOn = ({ person, whole, hair }: ReturnType<typeof grow>) => painted(skin, plan, person, whole, hair.strands.head)

export function make(seed: number, patch: PersonPatch) {
  return grow(createPerson(seed, patch))
}

/** Distance into the skin of the points that are under it, by the triangles themselves. */
function deepest(mesh: { positions: Float32Array; normals: Float32Array; indices: Uint32Array }, points: number[][]) {
  const { positions: P, normals: N } = mesh
  const size = 0.02
  const cells = new Map<string, number[]>()
  // The body still holds vertices of its own head, which no triangle uses and nobody sees.
  const used = new Set(mesh.indices)
  for (const v of used) {
    const key = [0, 1, 2].map((k) => Math.floor(P[v * 3 + k] / size)).join()
    cells.set(key, [...(cells.get(key) ?? []), v])
  }
  const around: number[][] = []
  for (let v = 0; v < P.length / 3; v++) around.push([])
  for (let t = 0; t < mesh.indices.length; t += 3) for (let k = 0; k < 3; k++) around[mesh.indices[t + k]].push(t)
  return points.map((p) => {
    let best = -1, least = Infinity
    const c = p.map((v) => Math.floor(v / size))
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      for (const v of cells.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? []) {
        const d = Math.hypot(P[v * 3] - p[0], P[v * 3 + 1] - p[1], P[v * 3 + 2] - p[2])
        if (d < least) (least = d), (best = v)
      }
    }
    if (best < 0) return 0
    // Under the tangent plane of the nearest vertex, and no further from it than a few millimetres.
    const along = [0, 1, 2].reduce((s, k) => s + (p[k] - P[best * 3 + k]) * N[best * 3 + k], 0)
    return along < 0 && least < 0.012 ? -along : 0
  })
}

const headPoints = (hair: HairData, from: number) => {
  const out: number[][] = []
  for (const s of hair.strands.head) for (let i = from * 3; i < s.points.length; i += 3) out.push(s.points.slice(i, i + 3))
  return out
}

export function shapes(cases: Case[]) {
  for (const [name, seed, patch] of cases) {
    it(`${name}: stays out of head, ears, neck and shoulders, and holds only finite numbers`, () => {
      const { hair, body } = make(seed, patch)
      const points = headPoints(hair, 1)
      const sampled = points.filter((_, i) => i % Math.ceil(points.length / 6000) === 0)
      const depth = deepest(body, sampled)
      const share = depth.filter((d) => d > 0.0025).length / Math.max(1, sampled.length)
      // Tolerance: 2.5 mm, and no more than 1 point in 200 beyond it (creases of the ear and under the chin).
      expect(share).toBeLessThan(0.005)
      for (const part of Object.values(hair.parts)) {
        for (const data of [part.positions, part.tangents, part.hair, part.mass, part.skinWeight]) expect(data.every(Number.isFinite)).toBe(true)
        for (let v = 0; v < part.skinWeight.length; v += 4) {
          expect(part.skinWeight[v] + part.skinWeight[v + 1] + part.skinWeight[v + 2] + part.skinWeight[v + 3]).toBeCloseTo(1, 5)
        }
      }
    })
  }
}

/** Metres a pixel spans where people are looked at on a screen with one pixel to a point: the start of the site, and somebody drawn in the reduced and in the far version. */
const SCREENS = { 'the start': 0.0032, 'the reduced version': 0.006, 'the far version': 0.0136 }
/** Degrees from straight ahead, to both sides. */
const FROM = [35, 60, 90].flatMap((a) => [a, -a])

/** Locks, straight and curled; what is thinner hides nothing by itself. */
const hiding = new Set<number>([Column.full, Column.lock, Column.thin, Column.wisp, Column.coil, Column.curl, Column.ringlet, Column.mirrored])

/** What share of an ear somebody sees who looks from `angle`, by a picture of it in points of 2 mm: with the given share of the hair, each lock `wide` times as wide. */
export function earInSight({ head, hair }: ReturnType<typeof make>, angle: number): (share: number, wide: number) => number {
  const cell = 0.002, w = 150, h = 170, a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [ox, oy, oz] = head.origin
  const seen = (x: number, y: number, z: number) => [w / 2 + ((x - ox) * c - (z - oz) * s) / cell, h / 2 - (y - oy) / cell, (x - ox) * s + (z - oz) * c]
  const fill = (p: number[], q: number[], r: number[], hit: (at: number, near: number) => void) => {
    const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])
    if (!area) return
    const from = (k: number) => Math.max(0, Math.ceil(Math.min(p[k], q[k], r[k]) - 0.5)), to = (k: number, most: number) => Math.min(most - 1, Math.floor(Math.max(p[k], q[k], r[k]) - 0.5))
    for (let y = from(1); y <= to(1, h); y++) for (let x = from(0); x <= to(0, w); x++) {
      const u = ((r[0] - x - 0.5) * (p[1] - y - 0.5) - (p[0] - x - 0.5) * (r[1] - y - 0.5)) / area, v = ((p[0] - x - 0.5) * (q[1] - y - 0.5) - (q[0] - x - 0.5) * (p[1] - y - 0.5)) / area
      if (u >= 0 && v >= 0 && u + v <= 1) hit(y * w + x, p[2] + (q[2] - p[2]) * u + (r[2] - p[2]) * v)
    }
  }
  const depth = new Float32Array(w * h).fill(-Infinity), ear = new Uint8Array(w * h), { positions: P, indices: I } = head, point = (v: number) => seen(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])
  for (let t = 0; t < I.length; t += 3) fill(point(I[t]), point(I[t + 1]), point(I[t + 2]), (at, near) => { if (near > depth[at]) (depth[at] = near), (ear[at] = head.zone[I[t]] === Region.ear ? 1 : 0) })
  const whole = ear.reduce((sum, e) => sum + e, 0), r = hair.parts.head
  return (share, wide) => {
    const left = ear.slice()
    /** the edge of a lock, turned to who looks; the outermost hairs of it lie by themselves and hide nothing */
    const edge = (v: number) => {
      const [tx, ty, tz] = r.tangents.subarray(v * 3, v * 3 + 3), across = [ty * c, tz * s - tx * c, -ty * s], by = (0.8 * wide * r.hair[v * 4]) / (Math.hypot(...across) || 1)
      return seen(r.positions[v * 3] + across[0] * by, r.positions[v * 3 + 1] + across[1] * by, r.positions[v * 3 + 2] + across[2] * by)
    }
    for (let t = 0; t < drawnAt(r, share); t += 3) {
      const [i, j, k] = r.indices.subarray(t, t + 3)
      if (hiding.has(r.hair[i * 4 + 1])) fill(edge(i), edge(j), edge(k), (at, near) => { if (near > depth[at]) left[at] = 0 })
    }
    return left.reduce((sum, e) => sum + e, 0) / whole
  }
}

/** Hair that hangs over the ear also does when only the start of the list is drawn. */
export function hides(style: string, types: string[]) {
  it(`${style}: on a screen of few pixels no more of an ear is seen than close up`, () => {
    const open: string[] = []
    for (let seed = 1; seed <= 20; seed++) {
      const one = make(seed, { sex: 0, age: 20 + ((seed * 7) % 50), hair: { style, type: types[seed % types.length] } } as PersonPatch)
      for (const angle of FROM) {
        const look = earInSight(one, angle), close = look(1, 1)
        for (const [screen, pixel] of Object.entries(SCREENS)) {
          const { share, wide } = locksAt(pixel), more = look(share, wide) - close
          // On the start an ear is some 170 pixels, and this is ten of them.
          if (more > 0.06) open.push(`seed ${seed} from ${angle} in ${screen}: ${Math.round(more * 100)}%`)
        }
      }
    }
    expect(open).toEqual([])
  }, 240_000)
}

const between = (s: Strand, i: number, t: number) => [0, 1, 2].map((k) => s.points[i * 3 + k] + (s.points[i * 3 + 3 + k] - s.points[i * 3 + k]) * t)

/** Pieces of hair at most 1 mm long, by cells of `size`: where each lies, how wide it is and what share of that is hair. */
function pieces(strands: Strand[], size: number) {
  type Piece = { p: number[]; half: number; area: number }
  const cells = new Map<number, Piece[]>(), at = (v: number) => Math.floor(v / size) + 512, id = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z, key = ([x, y, z]: number[]) => id(at(x), at(y), at(z))
  for (const s of strands) for (let i = 0, last = s.points.length / 3 - 1; i < last; i++) {
    const a = between(s, i, 0), b = between(s, i, 1), long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), parts = Math.max(1, Math.ceil(long / 0.001))
    for (let j = 0; j < parts; j++) {
      const p = between(s, i, (j + 0.5) / parts), one = { p, half: s.width, area: (2 * s.width * long * COVER[s.column]) / parts }, k = key(p)
      cells.get(k)?.push(one) ?? cells.set(k, [one])
    }
  }
  return (p: number[]) => { const [x, y, z] = p.map(at), found: Piece[] = []; for (let n = 0; n < 27; n++) for (const one of cells.get(id(x + (n % 3) - 1, y + (((n / 3) | 0) % 3) - 1, z + ((n / 9) | 0) - 1)) ?? []) found.push(one); return found }
}

/** What the roots leave on a skin of one even colour: the share of the light that is lost in each point of the head. */
function shadowOf({ person, head, hair }: ReturnType<typeof make>) {
  const n = head.positions.length / 3, paint = { color: new Float32Array(n * 3).fill(0.4), stubble: new Float32Array(n), cavity: new Float32Array(n), oil: new Float32Array(n) }
  paintRoots(paint, head, person, undefined, hair.strands.head)
  return Float32Array.from({ length: n }, (_, v) => Math.max(0, 1 - (paint.color[v * 3 + 1] / 0.4) * (1 - 0.38 * paint.cavity[v])))
}

/** Painted skin of forehead, temples, crown and nape against the hair that grew there: points between those of the net too, for the paint runs on from one to the next. */
export function paintedAlone(one: ReturnType<typeof make>) {
  const { head, hair, person } = one, at = placesOf(head), scalp = scalpOf(at, hair.spec, person.seed), shadow = shadowOf(one), near = pieces(hair.strands.head, 0.006), P = head.positions, I = head.indices
  let far = 0, most = 0, bare = 0, all = 0
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]]
    if (v.some((i) => at.isEar(i))) continue
    for (const [a, b, c] of [[0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [0.34, 0.33, 0.33]]) {
      const p = [0, 1, 2].map((k) => a * P[v[0] * 3 + k] + b * P[v[1] * 3 + k] + c * P[v[2] * 3 + k]) as [number, number, number], q = scalp.local(p)
      // Brows and beard have a tone of their own.
      // What lies under a tie is hidden by all that runs together there.
      if ((q[1] < 52 && q[2] > -25) || (hair.spec.tie && Math.hypot(q[0], q[1] - scalp.tie[1], q[2] - scalp.tie[2]) < 25) || at.brow.some((b) => Math.hypot(Math.abs(p[0]) - b[0], p[1] - b[1]) < 0.014)) continue
      const dark = a * shadow[v[0]] + b * shadow[v[1]] + c * shadow[v[2]]
      if (dark < 0.04) continue
      const here = near(p), gap = Math.min(...here.map((h) => 1000 * (Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]) - h.half)), 12)
      if (gap > 4) far++
      most = Math.max(most, gap)
      if (scalp.inside(q) > 25) continue
      all++
      // how much of the skin within 6 mm hair hides
      const hides = here.reduce((sum, h) => sum + (Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]) < 0.006 ? h.area : 0), 0) / (Math.PI * 0.006 ** 2)
      if (dark > 0.3 && hides < 0.25) bare++
    }
  }
  return { far, most, bare: bare / Math.max(1, all) }
}

const { width: ACROSS, height: ROWS, data: ATLAS } = lockAtlas().levels[0], WIDE = ACROSS / ATLAS_COLUMNS
/** The share of a lock that is hair, `t` of the way from its root: the roots of a patch lie scattered, so it begins with next to none. */
const HAIRS = Array.from({ length: ATLAS_COLUMNS }, (_, c) => Float32Array.from({ length: ROWS }, (_, y) => { let sum = 0; for (let x = 0; x < WIDE; x++) sum += ATLAS[(y * ACROSS + c * WIDE + x) * 4]; return sum / 255 / WIDE }))
const hairsAt = (s: Strand, t: number) => HAIRS[s.column][Math.min(ROWS - 1, Math.floor((((s.from + (1 - s.from) * t) % 1) + 1) % 1 * ROWS))]

/** mm of skin across the parting that is seen as skin, from above: near its front end, in its middle and near its back end. */
export function bareLine(one: ReturnType<typeof make>) {
  const { head, hair, person } = one, scalp = scalpOf(placesOf(head), hair.spec, person.seed), cell = 0.5, wide = 81, long = 320, over = new Float32Array(wide * long), by = new Int32Array(wide * long).fill(-1), [first, last] = scalp.runs
  hair.strands.head.forEach((s, n) => {
    for (let i = 0, end = s.points.length / 3 - 1; i < end; i++) for (let j = 0; j < 24; j++) {
      const q = scalp.local(between(s, i, (j + 0.5) / 24) as [number, number, number])
      if (q[1] < 60 || Math.abs(q[0]) > 60) continue
      const x = scalp.across(q) / cell + wide / 2, z = (q[2] + 60) / cell, half = (s.width * 1000) / cell, r = Math.max(half, 0.5)
      for (let a = Math.max(0, Math.round(x - r)); a <= Math.min(wide - 1, Math.round(x + r)); a++) for (let b = Math.max(0, Math.round(z - r)); b <= Math.min(long - 1, Math.round(z + r)); b++) {
        const at = b * wide + a
        if (by[at] === n || (a - x) ** 2 + (b - z) ** 2 > r * r) continue
        by[at] = n
        over[at] += hairsAt(s, (i + (j + 0.5) / 24) / end) * Math.min(1, half / r)
      }
    }
  })
  // What the paint leaves of the light of the skin, laid over the same picture.
  const shadow = shadowOf(one), P = head.positions, points = Array.from(shadow, (dark, v) => ({ dark, q: scalp.local([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]) })).filter(({ q }) => q[1] > 60).map(({ dark, q }) => ({ dark, x: scalp.across(q), z: q[2] })).filter(({ x }) => Math.abs(x) < 28)
  const lit = (x: number, z: number) => { let sum = 0, all = 0; for (const o of points) { const d = (o.x - x) ** 2 + (o.z - z) ** 2; if (d < 64) { const w = 1 / (0.3 + d) ** 2; (sum += w * o.dark), (all += w) } } return all ? 1 - sum / all : 1 }
  /** the skin that comes through within 12 mm of the line, as the width of a line that is quite bare */
  const open = (z: number) => {
    const row = Math.round((z + 60) / cell) * wide, middle = wide >> 1
    let sum = 0
    for (let a = middle - 24; a <= middle + 24; a++) sum += cell * Math.max(0, 1 - over[row + a]) * Math.max(0, lit((a + 0.5 - wide / 2) * cell, z) - 0.4) / 0.6
    return sum
  }
  const mean = (from: number, to: number) => { let sum = 0, n = 0; for (let z = from; z <= to; z += 2 * cell) (sum += open(z)), n++; return sum / n }
  const at = (t: number) => last + t * (first - last)
  return { front: mean(first - 7, first - 1), middle: mean(at(0.35), at(0.65)), back: mean(last + 1, last + 7), widest: Math.max(...Array.from({ length: Math.floor((first - last) / 6) + 1 }, (_, i) => mean(first - 6 * i - 5, first - 6 * i))) }
}

/** Share of the points of the hair that lie more than 2.5 mm under the skin that is seen. */
export function sunk(one: ReturnType<typeof make>) {
  const { body, whole, hair } = one, points = headPoints(hair, 1), step = Math.ceil(points.length / 6000), sampled = points.filter((_, i) => i % step === 0)
  // The head as it is worn, with its controls, and the body below it.
  const skins = [whole.worn, body].map((s, i) => (i ? body : { ...s, indices: plan.indices }))
  const depth = deepest(one.person.traits ? skins[0] : body, sampled)
  return depth.filter((d) => d > 0.0025).length / Math.max(1, sampled.length)
}

/** mm2 of scalp seen from before and a little to each side between the hairline and 2 cm behind it, where the parting of short hair ends: what no lock hides. */
export function openFront(one: ReturnType<typeof make>) {
  const { head, hair, person, body } = one, scalp = scalpOf(placesOf(body.head ?? head), hair.spec, person.seed), P = head.positions, I = head.indices, cell = 0.001, wide = 160, high = 120
  const [ox, , oz] = head.origin, top = scalp.world([0, 128, 0])[1]
  let most = 0
  for (const angle of [-35, 0, 35].map((a) => (a * Math.PI) / 180)) {
    const c = Math.cos(angle), s = Math.sin(angle), to = (x: number, y: number, z: number) => [wide / 2 + ((x - ox) * c - (z - oz) * s) / cell, (top + 0.01 - y) / cell, (x - ox) * s + (z - oz) * c]
    const depth = new Float32Array(wide * high).fill(-1), skin = new Uint8Array(wide * high), left = new Float32Array(wide * high).fill(1)
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, d] = [I[t], I[t + 1], I[t + 2]].map((v) => to(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])), area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])
      if (area === 0 || Math.max(a[1], b[1], d[1]) < 0 || Math.min(a[1], b[1], d[1]) > high) continue
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(high - 1, Math.max(a[1], b[1], d[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(wide - 1, Math.max(a[0], b[0], d[0])); x++) {
        const u = ((d[0] - x - 0.5) * (a[1] - y - 0.5) - (a[0] - x - 0.5) * (d[1] - y - 0.5)) / area, v = ((a[0] - x - 0.5) * (b[1] - y - 0.5) - (b[0] - x - 0.5) * (a[1] - y - 0.5)) / area
        if (u < 0 || v < 0 || u + v > 1) continue
        const z = a[2] + (b[2] - a[2]) * u + (d[2] - a[2]) * v, at = y * wide + x
        if (z <= depth[at]) continue
        const w = 1 - u - v, q = scalp.local([0, 1, 2].map((k) => w * P[I[t] * 3 + k] + u * P[I[t + 1] * 3 + k] + v * P[I[t + 2] * 3 + k]) as [number, number, number]), d2 = scalp.inside(q)
        depth[at] = z
        skin[at] = d2 > 5 && d2 < 20 && q[2] > 20 && Math.abs(scalp.across(q)) < 22 ? 1 : 0
      }
    }
    for (const h of hair.strands.head) for (let i = 0, end = h.points.length / 3 - 1; i < end; i++) for (let j = 0; j < 12; j++) {
      const t = (j + 0.5) / 12, [x, y, z] = to(...(between(h, i, t) as [number, number, number])), half = (h.width * 1000) / (cell * 1000), r = Math.max(half, 0.5), hides = hairsAt(h, (i + t) / end) * Math.min(1, half / r)
      for (let b = Math.max(0, Math.round(y - r)); b <= Math.min(high - 1, Math.round(y + r)); b++) for (let a = Math.max(0, Math.round(x - r)); a <= Math.min(wide - 1, Math.round(x + r)); a++) if (z > depth[b * wide + a] - 0.002) left[b * wide + a] *= 1 - 0.3 * hides
    }
    most = Math.max(most, skin.reduce((sum, on, at) => sum + (on ? left[at] : 0), 0))
  }
  return most
}
