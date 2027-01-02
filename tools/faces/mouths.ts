/**
 * node tools/faces/mouths.ts [people of each sex, 48] [part/of] : in how many mouths something comes through the skin, in each expression at half and at full strength and in every two of them at once,
 * with the mouth as it rests and with the one that was fitted -> out/mouths/<part>.json, and the table once all parts are there.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { poser, prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import { fitMouth, jawMoves, together } from '../../src/head/base/mouth.ts'
import { expressionOf, MOODS, type MoodName } from '../../src/head/moods.ts'
import { createPerson } from '../../src/person/person.ts'
import { opened, through } from './through.ts'

const [many = '48', part = '1/1'] = process.argv.slice(2), [own, of] = part.split('/').map(Number), OUT = 'out/mouths', AGES = [22, 35, 48, 60, 70, 82]
const base = prepareBase(await unpack(readFileSync('src/head/data/head-2.bin'))), jaw = jawMoves(base), names = Object.keys(MOODS) as MoodName[]
const faces: [string, Record<string, number>][] = [...names.flatMap((name): [string, Record<string, number>][] => [[`${name} 0.5`, expressionOf(name, 0.5)], [`${name} 1`, expressionOf(name)]]), ...names.flatMap((a, i) => names.slice(i + 1).map((b): [string, Record<string, number>] => ['pairs', together(expressionOf(a), expressionOf(b))]))]
/** From half a square millimetre and a tenth of one deep on somebody could see it. */
const seen = (v: ReturnType<typeof through>) => { const all = Object.values(v).filter(({ area, deep }) => area >= 0.5 && deep >= 0.1); return { area: all.reduce((sum, { area }) => sum + area, 0), deep: Math.max(0, ...all.map(({ deep }) => deep)) } }
type Row = { sex: number; seed: number; age: number; face: string; before: ReturnType<typeof seen>; after: ReturnType<typeof seen> }
const rows: Row[] = [], times: number[] = []
for (const sex of [0, 1]) for (let i = 0; i < +many; i++) {
  if (i % of !== own - 1) continue
  const seed = (i + 1) * 37, age = AGES[i % AGES.length], make = poser(base, createPerson(seed, { sex, age })), rest = make(), start = performance.now(), mouth = fitMouth(base, rest)
  times.push(performance.now() - start)
  for (const [face, e] of faces) { const built = make(e); rows.push({ sex, seed, age, face, before: seen(through(built)), after: seen(through(opened(built, mouth, jaw, e.jaw_drop))) }) }
}
mkdirSync(OUT, { recursive: true })
writeFileSync(`${OUT}/${own}-${of}.json`, JSON.stringify({ rows, times }))
const files = Array.from({ length: of }, (_, i) => `${OUT}/${i + 1}-${of}.json`)
if (files.every(existsSync)) {
  const all = files.map((file) => JSON.parse(readFileSync(file, 'utf8')) as { rows: Row[]; times: number[] }), every = all.flatMap(({ rows }) => rows), taken = all.flatMap(({ times }) => times).sort((a, b) => a - b)
  for (const [sex, who] of ['women', 'men'].entries()) for (const face of new Set(faces.map(([face]) => face))) {
    const of = every.filter((r) => r.sex === sex && r.face === face), tell = (way: 'before' | 'after') => `${String(new Set(of.filter((r) => r[way].area).map((r) => r.seed)).size).padStart(3)} of ${many}, ${Math.max(...of.map((r) => r[way].area)).toFixed(1).padStart(6)} mm2, ${Math.max(...of.map((r) => r[way].deep)).toFixed(1)} mm`
    console.log(who.padEnd(6), face.padEnd(14), tell('before'), ' -> ', tell('after'))
  }
  console.log('a fit takes', taken[taken.length >> 1].toFixed(0), 'ms, at the most', taken[taken.length - 1].toFixed(0))
  console.log('left:', every.filter((r) => r.after.area).sort((a, b) => b.after.area - a.after.area).slice(0, 12).map((r) => `${r.seed}/${r.sex}/${r.age} ${r.face} ${r.after.area.toFixed(1)} mm2 ${r.after.deep.toFixed(1)} mm`).join('\n      '))
}
