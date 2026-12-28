// node src/head/spread.ts <ANSUR II male.csv> <female.csv> : how much head shapes differ between people,
// as two indices, beside the same indices measured on real adults.
import { readFileSync } from 'node:fs'
import { createPerson } from '../person/person.ts'
import { headLandmarks } from './head.ts'

const PEOPLE = 200
const stats = (values: number[]) => {
  const mean = values.reduce((a, v) => a + v, 0) / values.length
  return `${mean.toFixed(1)} sd ${Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length).toFixed(1)}`
}

for (const [sex, file] of [[1, process.argv[2]], [0, process.argv[3]]] as const) {
  const [header, ...lines] = readFileSync(file, 'latin1').trim().split(/\r?\n/)
  const column = (name: string) => header.split(',').indexOf(name)
  const rows = lines.map((l) => l.split(','))
  const ratio = (a: string, b: string) => rows.map((r) => (100 * Number(r[column(a)])) / Number(r[column(b)]))
  const real = { cephalic: ratio('headbreadth', 'headlength'), facial: ratio('mentonsellionlength', 'bizygomaticbreadth') }

  const own = { cephalic: [] as number[], facial: [] as number[] }
  for (let seed = 0; seed < PEOPLE; seed++) {
    const at = headLandmarks(createPerson(9000 + seed, { sex, age: 28 }))
    own.cephalic.push((100 * 2 * Math.abs(at.eu[0])) / (at.g[2] - at.op[2]))
    own.facial.push((100 * (at.n[1] - at.gn[1])) / (2 * Math.abs(at.zy[0])))
  }
  for (const name of ['cephalic', 'facial'] as const) console.log(`${sex ? 'men' : 'women'} ${name}: here ${stats(own[name])} | ANSUR II ${stats(real[name])} (n=${rows.length})`)
}
