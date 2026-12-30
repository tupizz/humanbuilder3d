// People and measuring tools the hair tests share.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readSkin } from '../body/skin.ts'
import { prepareBase } from '../head/base/face.ts'
import { unpack } from '../head/base/file.ts'
import { refineNeck } from '../person/band.ts'
import { planNeck } from '../person/join.ts'
import { createPerson, type Person, type PersonPatch } from '../person/person.ts'
import { shapeWhole, underHair } from '../person/whole.ts'
import { Region } from '../head/cage.ts'
import { buildHair, type HairData } from './build.ts'
import { drawnAt, locksAt } from './far.ts'
import { Column } from './strand.ts'

export type Case = [string, number, PersonPatch]

const base = prepareBase(await unpack(readFileSync('src/head/data/head-1.bin'))), skin = await readSkin(new Uint8Array(readFileSync('src/body/data/person-2.bin')))
const plan = refineNeck(planNeck(await unpack(readFileSync('src/person/data/neck-1.bin')), base.surfaces.skin, skin), skin)

export function grow(person: Person) {
  const whole = shapeWhole(skin, base, plan, person), { head } = whole, body = underHair(plan, whole)
  return { person, head, body, hair: buildHair(person, head, body) }
}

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
