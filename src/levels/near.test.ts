import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { base, cut, data, folds, mark, plan } from '../../tools/levels/people.ts'
import { grounded } from '../body/poses.ts'
import { outfit } from '../clothes/outfit.ts'
import { changePerson } from '../human/fields.ts'
import { vertexNormals } from '../person/part.ts'
import { createPerson, type Person } from '../person/person.ts'
import { weightRange, withWeight } from '../person/range.ts'
import { shapeWhole } from '../person/whole.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe } from '../render/cloth.ts'
import type { Level } from '../render/levels.ts'
import { endsOf, fitted, hold, nearby, type Ends } from '../worker/near.ts'
import { readLevels } from './file.ts'

const { levels } = await readLevels(readFileSync(new URL('data/levels-1.bin', import.meta.url)))
const made = (person: Person) => { const shape = shapeWhole(data, base, plan, person); return { person, shape, worn: outfit(cut, shape.body, shape.measures) } }

const joined = ({ worn }: ReturnType<typeof made>) => Float32Array.from([...worn.shirt.positions, ...worn.trousers.positions])
/** how many triangles face away from the normals of their corners */
function foldedOver(drawn: Uint32Array, lay: Float32Array, N: Float32Array): number {
  let over = 0
  for (let t = 0; t < drawn.length; t += 3) {
    const [a, b, c] = drawn.subarray(t, t + 3), at = (v: number) => [0, 1, 2].map((k) => lay[v * 3 + k]), [p, q, r] = [at(a), at(b), at(c)], u = q.map((x, k) => x - p[k]), w = r.map((x, k) => x - p[k])
    const way = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    over += +(way.reduce((sum, n, k) => sum + n * (N[a * 3 + k] + N[b * 3 + k] + N[c * 3 + k]), 0) < 0)
  }
  return over
}

/** how many edges of the trousers are folded by more than 60 degrees, drawn with these triangles; those under the shirt cannot be seen */
function creases({ worn: { shirt, trousers } }: ReturnType<typeof made>, clothes: Float32Array, indices = trousers.indices): number {
  const lay = clothes.subarray(shirt.positions.length), across = new Map<string, number[]>()
  let hem = Infinity, count = 0
  for (let v = 1; v < shirt.outer * 3; v += 3) hem = Math.min(hem, clothes[v])
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [...indices.subarray(t, t + 3)], [p, q, r] = corners.map((v) => lay.subarray(v * 3, v * 3 + 3))
    if (corners.some((v) => v >= trousers.outer)) continue
    const u = [0, 1, 2].map((k) => q[k] - p[k]), w = [0, 1, 2].map((k) => r[k] - p[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, way = n.map((x) => x / l)
    corners.forEach((a, k) => {
      const b = corners[(k + 1) % 3], other = across.get(`${b},${a}`)
      if (other && lay[a * 3 + 1] < hem + 0.05) count += +(other.reduce((sum, x, k) => sum + x * way[k], 0) < 0.5)
      across.set(`${a},${b}`, way)
    })
  }
  return count
}

/** One worker makes the clothes, and while somebody is changed another one only stretches them. */
describe('the clothes of somebody who was changed, by the second worker', () => {
  const first = made(createPerson(101)), pose = grounded(first.shape.measures, { l: { leg: { flex: 0.5, knee: 0.7 } }, r: { arm: { flex: 0.6 } } })
  const ends = endsOf(first.person).map(made).map(({ person, shape, worn }) => fitted(person, shape, worn)) as Ends
  const held = hold(first.person, first.shape, {} as Parameters<typeof hold>[2], first.worn)
  for (const fat of [0.08, 0.36]) it(`are the same in all three versions with ${fat * 100} % fat, and face outwards`, () => {
    const exact = made(changePerson(first.person, { fat })), near = nearby(data, base, plan, held, exact.person, ends)
    const seen = ([0, 1, 2] as Level[]).map((level) => {
      const own = shapeWhole(data, base, plan, first.person), one = clothe(skinMesh(own.body, mark, own.measures, folds, own.scale, {}, levels.map((l) => l.body)), first.worn, own.body, own.measures, undefined, undefined, levels)
      one.show(level)
      one.pose(pose, 0, {}, level && 0.002)
      one.reshape(near.shape.body, near.shape.measures, near.shape.scale)
      one.carry(near.clothes!, near.like === undefined ? undefined : ends[near.like].trousers)
      one.pose(pose, 0, {}, level && 0.002)
      return one.object.children.filter((c) => c !== one.mesh && 'geometry' in c).map((c) => { const { geometry } = c as typeof one.mesh, { start, count } = geometry.drawRange; return { positions: geometry.getAttribute('position').array.slice() as Float32Array, normals: geometry.getAttribute('normal').array.slice(), drawn: geometry.getIndex()!.array.slice(start, start + count) as Uint32Array } })
    })
    const exactly = joined(exact), nearly = near.clothes!
    seen.forEach((version) => version.forEach(({ positions, normals, drawn }, i) => {
      const whole = seen[0][i], own = [exact.worn.shirt, exact.worn.trousers][i], from = i && exact.worn.shirt.positions.length, N = vertexNormals(own.positions, own.indices)
      expect(drawn.length).toBeGreaterThan(1000)
      expect(positions).toEqual(whole.positions)
      expect([...new Set(drawn)].filter((v) => [0, 1, 2].some((k) => normals[v * 3 + k] !== whole.normals[v * 3 + k]))).toEqual([])
      // the lists were turned outwards on the body before the change; where the legs meet a few are folded over close by, a few others in the reduced clothes of the new body itself, and there are no more than these
      const over = (indices: Uint32Array, lay: Float32Array) => foldedOver(indices, lay.subarray(from), N)
      expect(over(drawn, nearly)).toBeLessThanOrEqual(over(whole.drawn, nearly) + (version === seen[0] ? 0 : over(drawn, exactly)))
    }))
  })

  it.each([['thin', 'heavy', 0, 1], ['heavy', 'thin', 1, 0]] as const)('are no more creased between the legs than what somebody really wears, from %s to %s', (_, __, from, to) => {
    const [low, high] = weightRange(first.person), at = (t: number) => made(withWeight(first.person, low + (0.1 + 0.8 * t) * (high - low))), one = at(from), exact = at(to)
    const near = nearby(data, base, plan, hold(one.person, one.shape, {} as Parameters<typeof hold>[2], one.worn), exact.person, ends)
    expect(creases(one, near.clothes!, near.like === undefined ? undefined : ends[near.like].trousers.indices)).toBeLessThanOrEqual(1.25 * creases(exact, joined(exact)))
  })

  it('keep each leg on its own side before there are lighter and heavier clothes', () => {
    const [low, high] = weightRange(first.person), at = (t: number) => made(withWeight(first.person, low + (0.1 + 0.8 * t) * (high - low))), one = at(0.2), exact = at(0.8), { shirt, trousers } = one.worn
    const clothes = nearby(data, base, plan, hold(one.person, one.shape, {} as Parameters<typeof hold>[2], one.worn), exact.person).clothes!
    /** how far a point that hangs from one thigh lies on the side of the other leg, millimeters */
    const over = Array.from({ length: trousers.outer }, (_, v) => (trousers.positions[v * 3 + 1] < trousers.fork ? -1000 : 0) * Math.sign(trousers.positions[v * 3]) * clothes[shirt.positions.length + v * 3])
    expect(Math.max(...over)).toBeLessThan(1)
  })
})
