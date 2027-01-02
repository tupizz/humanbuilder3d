/**
 * node tools/faces/rest.ts <0|1> [people] [folder ...] : what a face at rest does at 25, 45, 66 and 80 years, here and in other checkouts of this repository. `HEAVY=1` makes everybody heavy.
 * Millimetres on the head of the model, up is plus. With another checkout it also says how far the bones of the face lie from there.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import type { V3 } from '../../src/head/math.ts'

const sex = Number(process.argv[2]), people = Number(process.argv[3] ?? 60), places = [...process.argv.slice(4), '.'], ages = [25, 45, 66, 80], heavy = process.env.HEAVY ? { fat: sex ? 0.38 : 0.45 } : {}
type Face = typeof import('../../src/head/base/face.ts')
/** an older checkout has it under an older number */
const headOf = (folder: string) => readdirSync(folder).find((name) => /^head-\d+\.bin$/.test(name))!
const open = async (folder: string) => {
  const get = (file: string) => import(pathToFileURL(resolve(folder, 'src', file)).href), [face, file, person] = await Promise.all([get('head/base/face.ts'), get('head/base/file.ts'), get('person/person.ts')])
  const base = (face as Face).prepareBase(await file.unpack(new Uint8Array(readFileSync(resolve(folder, 'src/head/data', headOf(resolve(folder, 'src/head/data')))))))
  return { make: (seed: number, age: number) => (face as Face).poser(base, person.createPerson(seed, { sex, age, ...heavy })), base }
}
const engines = await Promise.all(places.map(open)), table = new Map<string, number[][]>(), moved = new Map<string, number[]>()
const put = (name: string, way: number, age: number, v: number) => { const key = `${name} | ${places[way] === '.' ? 'here' : places[way]}`; if (!table.has(key)) table.set(key, ages.map(() => [])); table.get(key)![age].push(v) }
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const BONES = ['n', 'prn', 'sn', 'al', 'en', 'ex', 'go', 'gn', 'pg', 't', 'g', 'tr']
for (const [a, age] of ages.entries()) for (let seed = 1; seed <= people; seed++) {
  let first: Record<string, V3> | undefined, skin: Float32Array | undefined, eyes: number | undefined
  for (const [way, { make }] of engines.entries()) {
    const { landmarks: l, eyes: balls, lashes, positions } = make(seed, age)().head, pupil = balls[0][1], corner = (l.ch[1] - l.sto[1]) * 1000
    put('corner of the mouth over its middle', way, a, corner)
    put('share of people whose corners hang', way, a, Number(corner < 0))
    put('lowest corner', way, a, corner)
    put('highest corner', way, a, corner)
    put('spread of the corners', way, a, corner)
    put('width of the mouth', way, a, l.ch[0] * 2000)
    put('head of the brow over the pupil', way, a, (l.b0[1] - pupil) * 1000)
    put('outer third of the brow over its head', way, a, ((l.b3[1] + l.b4[1]) / 2 - l.b0[1]) * 1000)
    put('upper lid over the pupil', way, a, (Math.max(...lashes[0].map((p) => p[1])) - pupil) * 1000)
    if (!first) { (first = l), (skin = positions), (eyes = balls[0][0]); continue }
    // the point of the skin that lay under each landmark: a landmark that is the foremost point of a flat chin jumps from one to the next
    for (const name of BONES) {
      let on = 0, best = Infinity
      for (let i = 0; i < skin!.length; i += 3) { const d = (skin![i] - first[name][0]) ** 2 + (skin![i + 1] - first[name][1]) ** 2 + (skin![i + 2] - first[name][2]) ** 2; if (d < best) (best = d), (on = i) }
      ;(moved.get(name) ?? moved.set(name, []).get(name)!).push(Math.hypot(...[0, 1, 2].map((k) => positions[on + k] - skin![on + k])) * 1000)
    }
    ;(moved.get('pupils apart') ?? moved.set('pupils apart', []).get('pupils apart')!).push(Math.abs(balls[0][0] - eyes!) * 2000)
    let far = 0
    for (let i = 0; i < skin!.length; i += 3) far = Math.max(far, Math.hypot(positions[i] - skin![i], positions[i + 1] - skin![i + 1], positions[i + 2] - skin![i + 2]))
    ;(moved.get('any point of the skin') ?? moved.set('any point of the skin', []).get('any point of the skin')!).push(far * 1000)
  }
}
const said = (name: string, v: number[]) => name.startsWith('share') ? `${Math.round(100 * mean(v))}%` : (name.startsWith('lowest') ? Math.min(...v) : name.startsWith('highest') ? Math.max(...v) : name.startsWith('spread') ? Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2))) : mean(v)).toFixed(2)
console.log(`${sex ? 'men' : 'women'}${process.env.HEAVY ? ', heavy' : ''}, ${people} seeds\n| what | where | ${ages.join(' | ')} |\n|${' --- |'.repeat(6)}`)
for (const [name, v] of table) console.log(`| ${name} | ${v.map((x) => said(name, x)).join(' | ')} |`)
if (moved.size) console.log(`\n| moved, mm | mean | most |\n| --- | --- | --- |\n${[...moved].map(([name, v]) => `| ${name} | ${mean(v).toFixed(2)} | ${Math.max(...v).toFixed(2)} |`).join('\n')}`)
