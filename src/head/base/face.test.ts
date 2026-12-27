// The head as it is worn on the body, against the same published table and with the same tolerance as the head before it.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { placeHead } from '../../person/join.ts'
import { createPerson } from '../../person/person.ts'
import { targets } from '../../person/targets.ts'
import { brazil, type Marks } from '../brazil.ts'
import { Region } from '../cage.ts'
import type { V3 } from '../math.ts'
import { poser, prepareBase } from './face.ts'
import { unpack } from './file.ts'

const base = prepareBase(await unpack(readFileSync(new URL('../data/head-1.bin', import.meta.url)))), { tables } = base
const place = new Map([...base.surfaces.skin.vertices].map((v, i) => [v, i])), PEOPLE = 120
/** The table's forehead width has no landmark on this head. */
const MISSING = ['forehead width Ft-Ft']
/** What does not pass yet, with what was measured, in millimetres. The marks of the lips lie further in and further apart than the ones of the table, and the ear mark is not the tragion itself. */
const KNOWN: Record<string, Record<string, string>> = {
  men: {
    'jaw width Go-Go, mean': '115.3 for 120.06',
    'mouth width Ch-Ch, mean': '53.8 for 51.76',
    'philtrum width Cph-Cph, mean': '21.5 for 13.07',
    'philtrum width Cph-Cph, range': '7.7 deviations out',
    'nose length N-Prn, mean': '42.8 for 46.69',
    'nose length N-Prn, spread': '1.87 for 3.86',
    'upper lip Sn-Sto, mean': '19.9 for 23.82',
    'upper vermilion Ls-Sto, mean': '6.7 for 8.77',
    'upper vermilion Ls-Sto, spread': '0.69 for 1.8',
    'lower vermilion Sto-Li, mean': '8.7 for 10.73',
    'lower vermilion Sto-Li, spread': '0.67 for 3.09',
    'chin and mouth Sto-Gn, mean': '41.3 for 44.1',
    'depth Sn-T, mean': '133.0 for 129.73',
  },
  women: {
    'face width Zy-Zy, mean': '140.7 for 137.03',
    'jaw width Go-Go, mean': '106.2 for 114.85',
    'jaw width Go-Go, range': '4.7 deviations out',
    'outer eye corners Ex-Ex, mean': '87.8 for 85.98',
    'philtrum width Cph-Cph, mean': '19.5 for 11.21',
    'philtrum width Cph-Cph, range': '8.4 deviations out',
    'nose length N-Prn, mean': '41.4 for 44.75',
    'nose length N-Prn, spread': '1.82 for 3.2',
    'upper lip Sn-Sto, mean': '18.8 for 21.67',
    'upper vermilion Ls-Sto, mean': '6.3 for 8.3',
    'upper vermilion Ls-Sto, spread': '0.69 for 1.48',
    'lower vermilion Sto-Li, mean': '8.2 for 10.47',
    'lower vermilion Sto-Li, spread': '0.65 for 1.66',
    'chin and mouth Sto-Gn, spread': '2.91 for 4.43',
    'depth N-T, mean': '117.4 for 113.52',
    'depth N-T, range': '4.6 deviations out',
    'depth Sn-T, mean': '124.9 for 118.39',
    'depth Sn-T, range': '4.6 deviations out',
    'depth Pg-T, mean': '141.2 for 132.44',
  },
}

function worn(seed: number, sex: number): Marks {
  const person = createPerson(seed, { sex, age: 24 }), { head } = poser(base, person)(), { positions: p, landmarks: l } = head
  const size = placeHead(p, targets(person).head, sex, [0, 0, 0], [0, 0, 0], 0).scale * 1000
  const mark = (m: number): V3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, j) => sum + tables.markWeights.data[m * 3 + j] * p[place.get(tables.marks.data[m * 3 + j])! * 3 + k], 0)) as V3
  let cheek = 0
  for (let i = 0; i < p.length; i += 3) if (head.zone[i / 3] !== Region.ear && p[i + 2] > l.t[2] + 0.004 && p[i + 1] > l.al[1] && p[i + 1] < l.en[1]) cheek = Math.max(cheek, p[i])
  return Object.fromEntries(Object.entries({ ...l, zy: [cheek, 0, 0], cph: mark(52), stoLow: mark(66), sto: mark(62) } as Marks).map(([name, at]) => [name, at.map((v) => v * size) as V3]))
}

describe.each([['men', 1], ['women', 0]] as const)('%s on the learned body against the Brazilian table', (who, sex) => {
  let sample: Marks[]
  beforeAll(() => {
    sample = Array.from({ length: PEOPLE }, (_, i) => worn(i + 1, sex))
  }, 60000)

  for (const [name, [value, maleMean, maleSd, femaleMean, femaleSd]] of Object.entries(brazil)) {
    if (MISSING.includes(name)) {
      it.todo(name)
      continue
    }
    const [mean, sd] = sex ? [maleMean, maleSd] : [femaleMean, femaleSd]
    const test = (what: string, check: (values: number[], got: number) => void) => (KNOWN[who][`${name}, ${what}`] ? it.fails : it)(`${name}, ${what}`, () => {
      const values = sample.map(value)
      check(values, values.reduce((a, b) => a + b) / PEOPLE)
    })
    test('mean', (_, got) => expect(Math.abs(got - mean), `mean ${got.toFixed(1)}, table ${mean}`).toBeLessThan(0.5 * sd))
    test('spread', (values, got) => {
      const spread = Math.sqrt(values.reduce((a, b) => a + (b - got) ** 2, 0) / (PEOPLE - 1))
      expect(spread, `spread ${spread.toFixed(2)}, table ${sd}`).toBeGreaterThan(0.7 * sd)
      expect(spread, `spread ${spread.toFixed(2)}, table ${sd}`).toBeLessThan(1.5 * sd)
    })
    test('range', (values) => expect(Math.max(...values.map((v) => Math.abs(v - mean))) / sd).toBeLessThan(4.5))
  }
})
