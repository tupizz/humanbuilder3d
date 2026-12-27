// Which pictures tools/hair-shots.ts takes.
import { createPerson, type PersonPatch } from '../src/person/person.ts'
import { toQuery } from '../src/person/url.ts'
import type { Shot } from '../src/viewer/hair/lab.ts'

export interface Build { bald?: boolean; fibres?: [number, number]; shells?: [number, number] }
export interface Cell { query: string; shot: Shot; label?: string; build?: Build; time?: boolean }
export interface Sheet { name: string; columns: number; cell: number; cells: Cell[]; size?: [number, number] }

const who = (seed: number, patch: PersonPatch = {}) => toQuery(createPerson(seed, patch))

const MAN = who(3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', beard: 'stubble' } })
const WOMAN = who(4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long', colour: 'darkbrown' } })
const COIL = who(5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short' } })

const around = (query: string, azimuths = [0, 40, 90, 180], focus = 'head'): Cell[] => azimuths.map((azimuth) => ({ query, shot: { azimuth, focus } }))

const METHODS: [string, Build][] = [
  ['bald', { bald: true }], ['atlas', {}], ['hairs, same triangles', { fibres: [1, 0.35] }], ['hairs x12', { fibres: [12, 0.1] }], ['shells', { shells: [14, 9] }],
]

export default function sets(name: string): Sheet[] {
  if (name === 'first') return [{ name: 'first', columns: 4, cell: 390, cells: [...around(MAN), ...around(WOMAN, undefined, 'bust'), ...around(COIL)] }]
  if (name === 'methods') return [
    { name: 'methods', columns: METHODS.length, cell: 390, cells: Object.entries({ man: MAN, woman: WOMAN, coil: COIL }).flatMap(([who, query]) => METHODS.map(([label, build]): Cell => ({ query, build, label: `${who}: ${label}`, time: true, shot: { azimuth: 35, focus: who === 'woman' ? 'bust' : 'head' } }))) },
    { name: 'methods-close', columns: METHODS.length, cell: 390, cells: Object.entries({ man: MAN, woman: WOMAN, coil: COIL }).flatMap(([who, query]) => METHODS.map(([label, build]): Cell => ({ query, build, label: `${who} close: ${label}`, shot: { azimuth: 35, focus: 'temple' } }))) },
  ]
  throw new Error(`no set ${name}`)
}
