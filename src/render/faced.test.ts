/** What the page adds up for a face, against what somebody would see of it. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { readSkin } from '../body/skin.ts'
import { prepareBase } from '../head/base/face.ts'
import { unpack } from '../head/base/file.ts'
import { muscles } from '../head/base/muscles.ts'
import { expressionOf, MOODS, type MoodName } from '../head/moods.ts'
import { refineNeck } from '../person/band.ts'
import { planNeck } from '../person/join.ts'
import { createPerson } from '../person/person.ts'
import { lidMoves, mouthOf, shapeWhole } from '../person/whole.ts'
import { vertexNormals } from '../person/part.ts'
import { faced } from './faced.ts'
import { lidded } from './lidded.ts'

const read = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)))
const base = prepareBase(await unpack(read('../head/data/head-1.bin'))), body = await readSkin(read('../body/data/person-2.bin')), plan = refineNeck(planNeck(await unpack(read('../person/data/neck-1.bin')), base.surfaces.skin, body), body), table = muscles(base, plan)
/** the edges of the lids as points of the worn skin: upper and lower of the left eye, then of the right one */
const place = new Map([...base.surfaces.skin.vertices].map((v, i) => [v, i])), worn = new Map(plan.own.map((v, i) => [v, plan.cut.length + i]))
let first = 0
const edges = base.tables.lines.shape.map((n) => Array.from(base.tables.lines.data.subarray(first, (first += n)), (v) => worn.get(place.get(v)!)!))

test.each([[412976, 0, 25], [892134, 1, 45], [185, 0, 82]] as const)('seed %i: a blink shuts each eye in every expression, and no lid goes through the other', (seed, sex, age) => {
  const person = createPerson(seed, { sex, age }), whole = shapeWhole(body, base, plan, person), { shut } = lidMoves(base, plan, person, whole as never).skin.position
  const face = faced(table, mouthOf(base, plan, person, { origin: whole.head.origin, size: whole.size }), plan.indices, whole.worn.positions, whole.size), slot = new Map([...face.points].map((v, i) => [v, i]))
  for (const mood of Object.keys(MOODS) as MoodName[]) {
    const moves = expressionOf(mood), by = face.mix(table.names.map((name) => moves[name] ?? 0), 1), at = (v: number) => [0, 1, 2].map((k) => whole.worn.positions[v * 3 + k] + shut[v * 3 + k] + (slot.has(v) ? by[slot.get(v)! * 6 + k] : 0))
    for (const eye of [0, 1]) {
      const upper = edges[eye * 2].map(at), lower = edges[eye * 2 + 1].map(at).sort((a, b) => a[0] - b[0])
      // Without any expression the two edges lie within 0.33 mm of each other. Millimetres of the upper edge over the lower one: a gap, or less than nothing where it went through
      const gaps = upper.slice(1, -1).flatMap(([x, y]) => { const i = lower.findIndex((p) => p[0] >= x); if (i < 1) return []; const [a, b] = [lower[i - 1], lower[i]]; return [(y - a[1] - ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])) * 1000] })
      expect(gaps.length).toBeGreaterThan(5)
      expect(Math.max(...gaps), `${mood}, eye ${eye}`).toBeLessThan(0.4)
      expect(Math.min(...gaps), `${mood}, eye ${eye}`).toBeGreaterThan(-0.4)
    }
  }
}, 60_000)

test.each([['shut', 1], ['half shut', 0.5]] as const)('light falls on a lid that is %s as on the skin that is there, in every expression', (_, shut) => {
  const person = createPerson(892134, { sex: 1, age: 45 }), whole = shapeWhole(body, base, plan, person), { position, normal } = lidMoves(base, plan, person, whole as never).skin, { positions, normals } = whole.worn
  const names = Object.keys(position) as (keyof typeof position)[], lids = lidded(names.map((lid) => ({ position: position[lid], normal: normal[lid] }))), by = lids.mix(names.map((lid) => (lid === 'shut' ? shut : lid === 'half' ? 4 * shut * (1 - shut) : 0)))
  const face = faced(table, mouthOf(base, plan, person, { origin: whole.head.origin, size: whole.size }), plan.indices, positions, whole.size)
  for (const mood of Object.keys(MOODS) as MoodName[]) {
    const moves = expressionOf(mood), more = face.mix(table.names.map((name) => moves[name] ?? 0), shut, { points: lids.points, by }), at = positions.slice(), told = normals.slice()
    for (const [points, add] of [[lids.points, by], [face.points, more]] as const) points.forEach((v, i) => { for (let k = 0; k < 3; k++) (at[v * 3 + k] += add[i * 6 + k]), (told[v * 3 + k] += add[i * 6 + 3 + k]) })
    const real = vertexNormals(at, plan.indices)
    let most = 0
    for (const v of table.lids.at) { const [a, b] = [told, real].map((all) => all.subarray(v * 3, v * 3 + 3)); most = Math.max(most, (Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b))) * 180) / Math.PI) }
    expect(most, `${mood}, degrees`).toBeLessThan(5)
  }
}, 60_000)

test('a fold that comes down takes the tips of the lashes along, and leaves them to a lid that is shut', () => {
  const person = createPerson(892134, { sex: 1, age: 45 }), whole = shapeWhole(body, base, plan, person), { positions } = whole.worn, at = (v: number) => [...positions.subarray(v * 3, v * 3 + 3)]
  const face = faced(table, mouthOf(base, plan, person, { origin: whole.head.origin, size: whole.size }), plan.indices, positions, whole.size), slot = new Map([...face.points].map((v, i) => [v, i]))
  const moves = expressionOf('doubt'), mix = (shut: number) => { const by = face.mix(table.names.map((name) => moves[name] ?? 0), shut).slice(); return (v: number) => [0, 1, 2].map((k) => by[slot.get(v)! * 6 + k] * 1000) }, open = mix(0)
  // the point of the lid that is held, and the skin above it that comes down the most
  const edge = edges[2], root = edge[edge.length >> 1], [x, y, z] = at(root), fold = [...face.points].filter((v) => { const p = at(v); return Math.abs(p[0] - x) < 0.003 && p[1] > y + 0.001 && p[1] < y + 0.007 && Math.abs(p[2] - z) < 0.01 }).sort((a, b) => open(a)[1] - open(b)[1])[0]
  expect(open(fold)[1]).toBeLessThan(open(root)[1] - 1)
  const line = [0, 1, 2, 3].flatMap((i) => { const p = at(root).map((v, k) => v + ((at(fold)[k] - v) * i) / 3); return [...p, ...p] })
  const hung = face.carrier(Float32Array.from(line), new Uint32Array(8), true), told = () => { const { points, by } = hung.carry(); expect([...points]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]); return (v: number) => [...by.subarray(v * 3, v * 3 + 3)].map((n) => n * 1000) }, away = (a: number[], b: number[]) => Math.hypot(...a.map((n, k) => n - b[k]))
  mix(0)
  const free = told()
  expect(away(free(0), open(root)), 'the root stays on the lid').toBeLessThan(0.3)
  expect(away(free(6), open(fold)), 'the tip goes with the fold').toBeLessThan(0.3)
  expect(free(6), 'both sides of the lash').toEqual(free(7))
  mix(1)
  const down = told()
  expect(away(down(6), down(0)), 'on a lid that is shut').toBeLessThan(1e-3)
}, 60_000)
