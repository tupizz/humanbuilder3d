/** node tools/faces/eyes.ts [part/of] : how much of their pupils 48 women and 48 men show in worry, doubt and tiredness, and where the corners of the mouth go in doubt -> out/eyes/<part>.json, and the table once all parts are there. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createPerson } from '../../src/person/person.ts'
import { faceOf, PEOPLE } from './pupil.ts'

const [own, of] = (process.argv[2] ?? '1/1').split('/').map(Number), OUT = 'out/eyes', file = (i: number) => `${OUT}/${i}-${of}.json`
const row = (one: (typeof PEOPLE)[number]) => { const { brows, lids, pupils, corners } = faceOf(createPerson(one.seed, one)); return { ...one, brows, lids, rest: pupils(null), worry: pupils('worry'), doubt: pupils('doubt'), tired: pupils('tired'), at: corners(null), goes: corners('doubt') } }
type Row = ReturnType<typeof row>
mkdirSync(OUT, { recursive: true })
writeFileSync(file(own), JSON.stringify(PEOPLE.filter((_, i) => i % of === own - 1).map(row)))
const files = Array.from({ length: of }, (_, i) => file(i + 1))
if (files.every(existsSync)) {
  const all = files.flatMap((name) => JSON.parse(readFileSync(name, 'utf8')) as Row[]), who = ({ seed, sex, age }: Row) => `${seed}/${sex}/${age}`
  const tell = (what: string, values: number[], digits = 2) => { const v = values.sort((a, b) => a - b); console.log(what.padEnd(46), 'least, tenth, middle, most:', [0, 0.1, 0.5, 1].map((p) => v[Math.round(p * (v.length - 1))].toFixed(digits)).join('  ')) }
  const missing = (what: string, fails: (r: Row) => boolean) => { const out = all.filter(fails); console.log(what.padEnd(46), `${out.length} of ${all.length}`, out.slice(0, 8).map(who).join(' ')) }
  tell('pupil at rest', all.flatMap(({ rest }) => rest))
  tell('worry, of what shows at rest', all.flatMap(({ rest, worry }) => worry.map((v, i) => v / rest[i])))
  tell('doubt, the narrow eye, of what shows at rest', all.map(({ rest, doubt }) => doubt[1] / rest[1]))
  tell('tired, of what shows at rest', all.flatMap(({ rest, tired }) => tired.map((v, i) => v / rest[i])))
  tell('tired, of the whole pupil', all.flatMap(({ tired }) => tired))
  tell('how much of its way down a brow goes', all.flatMap(({ brows }) => brows))
  tell('how much of a deep fall the lids take part in', all.map(({ lids }) => lids))
  tell('corners at rest, mm', all.flatMap(({ at }) => at), 1)
  tell('corner over the rest in doubt, narrow side, mm', all.map(({ at, goes }) => goes[1] - at[1]), 1)
  missing('worry shows less than 80 % of the rest', ({ rest, worry }) => worry.some((v, i) => v < 0.8 * rest[i]))
  missing('doubt shows less than 60 %', ({ rest, doubt }) => doubt[1] < 0.6 * rest[1])
  missing('doubt shows less than tiredness', ({ doubt, tired }) => doubt[1] < tired[1])
  missing('tired shows less than 25 % of the rest', ({ rest, tired }) => tired.some((v, i) => v < 0.25 * rest[i]))
  missing('tired shows less than half', ({ tired }) => tired.some((v) => v < 0.5))
  missing('tired shows less than a tenth', ({ tired }) => tired.some((v) => v < 0.1))
}
