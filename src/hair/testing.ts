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
import { buildHair, type HairData } from './build.ts'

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
