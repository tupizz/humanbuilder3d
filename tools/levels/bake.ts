/**
 * Works out how a person is drawn in fewer triangles, once for everybody: `node tools/levels/bake.ts`.
 * It writes src/levels/data/levels-1.bin. Run it again when the net of the body, the head or the clothes has changed.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MARK } from '../../src/body/skin.ts'
import { Region } from '../../src/head/cage.ts'
import { signed } from '../../src/levels/sign.ts'
import { outside, SHEETS, type Sheet } from '../../src/levels/thin.ts'
import { createPerson } from '../../src/person/person.ts'
import { trouserMaps } from '../clothes/levels.ts'
import { reduce } from '../crowd/reduce.ts'
import { base, cut, data, mark, plan, sheets } from './people.ts'

/** Triangles of a whole person, eyes and hair aside: reduced and far. */
export const TARGETS = [12000, 3300]
/** Women and men, thin and heavy, young and old: the points that stay have to do for all of them. */
const SAMPLES = [createPerson(2, { sex: 0, age: 25, height: 1.62, fat: 0.22 }), createPerson(3, { sex: 1, age: 40, height: 1.78, fat: 0.2 }), createPerson(4, { sex: 1, age: 70, height: 1.7, fat: 0.38 }), createPerson(5, { sex: 0, age: 60, height: 1.55, fat: 0.45 })]

const started = performance.now(), people = SAMPLES.map(sheets), sizes = SHEETS.map((name) => people[0].all[name].positions.length / 3), first = Object.fromEntries(SHEETS.map((name, i) => [name, sizes.slice(0, i).reduce((s, n) => s + n, 0)])) as Record<Sheet, number>, count = sizes.reduce((s, n) => s + n, 0)
// where head and body meet, both have the point
const twin = new Map<number, number>(plan.cut.map((v, i) => [first.head + i, v]))
for (const { vertex, rule, ids } of plan.neck) if (rule === 1 && ids.length === 1) twin.set(first.head + vertex, ids[0])
const back = new Map([...twin].map(([h, b]) => [b, h])), one = (v: number) => twin.get(v) ?? v

const all = (of: Record<Sheet, Float32Array>) => { const p = new Float32Array(count * 3); for (const name of SHEETS) p.set(of[name], first[name] * 3); return p }
const flat = people.map(({ all: s }) => all(Object.fromEntries(SHEETS.map((n) => [n, s[n].positions])) as Record<Sheet, Float32Array>)), shapes = [...flat, all(people[0].bent()), all(people[2].bent())]

// what anybody shows, each triangle with what it is made of
const region = (v: number) => (v < plan.cut.length || !plan.own[v - plan.cut.length] ? Region.skin : base.zone[plan.own[v - plan.cut.length]])
const tri: number[][] = [], part: number[] = [], known = new Set<string>()
// each pair of trousers parts its squares along other lines, and only one way at a time is a surface
for (const { all: s } of people) for (const name of SHEETS) for (let i = 0, indices = name === 'shirt' || name === 'trousers' ? outside(people[0].clothes[name], people[0].clothes[name].indices, 1) : s[name].indices; i < indices.length; i += 3) {
  const own = [indices[i], indices[i + 1], indices[i + 2]], t = own.map((v) => one(v + first[name])), key = [...t].sort((a, b) => a - b).join()
  if (known.has(key)) continue
  known.add(key)
  tri.push(t)
  part.push(name === 'shirt' ? 100 : name === 'trousers' ? 101 : name === 'head' ? (own.every((v) => region(v) === Region.lip) ? 103 : 102) : -1)
}
// the body by its marks: a shoe ends where a shoe ends
{ const by = new Map<string, number>(); people[0].shape.body.indices.forEach((_, i, I) => { if (i % 3 === 0) by.set([I[i], I[i + 1], I[i + 2]].sort((a, b) => a - b).join(), mark[i / 3]) })
  tri.forEach((t, f) => { if (part[f] < 0) { const m = by.get([...t].sort((a, b) => a - b).join())!; part[f] = m === MARK.shoe ? 1 : m === MARK.sole ? 2 : 0 } }) }
let chains: [number, number][] = [], sides = new Map<string, number>()
tri.forEach((t, f) => t.forEach((a, k) => { const b = t[(k + 1) % 3], other = sides.get(`${b},${a}`); if (other === undefined) sides.set(`${a},${b}`, part[f]); else if (other !== part[f]) chains.push([a, b]) }))

// a face is looked at more closely than a shin, and what lies in the mouth or up the nose not at all
const middle = flat[0], marks = people[0].shape.head.landmarks as unknown as Record<string, number[]>, nose = marks.prn[2]
const weights = TARGETS.map((_, l) => Float64Array.from({ length: count }, (_, v) => {
  if (v >= first.shirt || v < first.head) return v < first.head ? 1.5 : 1
  const r = region(v - first.head), z = middle[v * 3 + 2]
  if (r === Region.mouth || r === Region.nostril) return 0.02
  // from further away a face is a head: its outline counts, not its lids
  if (l) return r === Region.ear ? 1 : r === Region.lid ? 0.3 : 16
  if (r === Region.lid || r === Region.lip) return 40
  if (r === Region.ear) return 4
  return z > nose - 0.06 && middle[v * 3 + 1] > marks.gn[1] - 0.01 ? 15 : 2
}))

const arrays: Record<string, Uint16Array> = {}, used = Object.fromEntries(SHEETS.map((name) => [name, new Set(people.flatMap(({ all: s }) => [...s[name].indices]))])) as Record<Sheet, Set<number>>
let from = tri, onto = Int32Array.from({ length: count }, (_, v) => v)
const hollows = new Map<number, number>(), band = first.shirt + people[0].clothes.shirt.outer
// from far away, the hollows of the mouth and the nose go to one point of their edge, which closes them
{ const isIn = (v: number) => v >= first.head && v < first.shirt && [Region.mouth, Region.nostril].includes(region(v - first.head) as never), near = new Map<number, Set<number>>()
  for (const t of tri) if (t.some(isIn)) for (const v of t) near.set(v, new Set([...(near.get(v) ?? []), ...t]))
  const left = new Set([...near.keys()].filter(isIn))
  for (const start of left) {
    const hollow = new Set([start]), edge = new Set<number>()
    for (const v of hollow) for (const w of near.get(v)!) (isIn(w) ? hollow : edge).add(w)
    // the one furthest out in front: any other would leave a dent that shows as a dark spot
    const lid = [...edge].reduce((a, b) => (middle[b * 3 + 2] > middle[a * 3 + 2] ? b : a))
    for (const v of hollow) left.delete(v), hollows.set(v, lid)
  }
}
TARGETS.forEach((target, l) => {
  if (l) {
    const go = new Map([...hollows].map(([v, to]) => [onto[v], onto[to]])), to = (v: number): number => { const next = go.get(v); return next === undefined || next === v ? v : next }
    onto = onto.map(to)
    // the band round the neck goes too
    from = [...new Map(from.filter((t) => !t.some((v) => v >= band && v < first.trousers)).map((t) => t.map(to)).filter(([a, b, c]) => a !== b && b !== c && c !== a).map((t) => [[...t].sort((a, b) => a - b).join(), t])).values()]
    chains = chains.map(([a, b]) => [to(a), to(b)] as [number, number]).filter(([a, b]) => a !== b)
  }
  // a hem is an open edge, and has to stay where it is
  const open = new Set(from.flatMap((t) => t.map((a, k) => `${a},${t[(k + 1) % 3]}`)))
  for (const side of open) { const [a, b] = side.split(',').map(Number); if (!open.has(`${b},${a}`)) chains.push([a, b]) }
  const { tri: left, onto: next, refused } = reduce({ tri: from, count, shapes, weight: weights[l], chains, chainWeight: 0.6, keep: new Set(), target, slim: l ? 0.01 : 0.03, turn: 0.1, long: l ? 0.14 : 0.06 })
  const root = (v: number): number => (next[v] === v ? v : root(next[v]))
  onto = onto.map(root)
  console.log('level', l + 1, left.length, 'triangles', JSON.stringify(refused), ((performance.now() - started) / 1000).toFixed(0), 's')
  for (const name of SHEETS) arrays[`${name}-${l + 1}`] = Uint16Array.from({ length: sizes[SHEETS.indexOf(name)] }, (_, v) => {
    const to = onto[one(v + first[name])], own = name === 'head' ? (back.get(to) ?? to) : to
    // the skin just under the cut is drawn with the head, and the body keeps points there that nothing uses
    if (own < first[name] || own >= first[name] + sizes[SHEETS.indexOf(name)]) { if (!used[name].has(v)) return v; throw new Error(`a point of the ${name} would leave it`) }
    return own - first[name]
  })
  from = left
  const by = SHEETS.map((name) => `${name} ${left.filter((t) => t[0] >= first[name] && t[0] < first[name] + sizes[SHEETS.indexOf(name)]).length}`)
  console.log(by.join(', '))
  chains = [...new Set(chains.map(([a, b]) => [root(a), root(b)]).filter(([a, b]) => a !== b).map(String))].map((c) => c.split(',').map(Number) as [number, number])
})

// Reserve space for socks and the padded shoes also worn with these trousers.
trouserMaps().forEach((map, i) => { arrays[`trousers-${i + 1}`] = map })

// each point as the step back to where it goes, which packs far better
const names = Object.keys(arrays), text = JSON.stringify({ sizes: Object.fromEntries(names.map((n) => [n, arrays[n].length])), signs: signed(data, base, plan, cut) }), index = text.padEnd(Math.ceil(text.length / 4) * 4), head = Buffer.alloc(4)
head.writeUInt32LE(index.length)
const steps = names.map((n) => Buffer.from(Uint16Array.from(arrays[n], (to, v) => (v - to) & 65535).buffer))
const out = new URL('../../src/levels/data/', import.meta.url), bytes = gzipSync(Buffer.concat([head, Buffer.from(index), ...steps]), { level: 9 })
mkdirSync(out, { recursive: true })
writeFileSync(new URL('levels-1.bin', out), bytes)
console.log(count, 'points', tri.length, 'triangles', bytes.length, 'bytes')
