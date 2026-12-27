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

export const HEADS = { man: MAN, woman: WOMAN, coil: COIL }

const around = (query: string, azimuths = [0, 40, 90, 180], focus = 'head'): Cell[] => azimuths.map((azimuth) => ({ query, shot: { azimuth, focus } }))

const METHODS: [string, Build][] = [
  ['bald', { bald: true }], ['atlas', {}], ['hairs, same triangles', { fibres: [1, 0.35] }], ['hairs x12', { fibres: [12, 0.1] }], ['shells', { shells: [14, 9] }],
]

/** Twelve people as the seed makes them, six women and six men of all ages. */
const AGES = [22, 27, 33, 38, 44, 51, 58, 66, 74, 24, 30, 47]
const TWELVE = AGES.map((age, i) => who(101 + i, { sex: i % 2 as 0 | 1, age }))

export default function sets(name: string): Sheet[] {
  switch (name) {
    // What the daily work looks at.
    case 'quick': return [...sets('first'), ...sets('methods'), ...sets('close'), ...sets('phone')]
    case 'first': return [{ name, columns: 4, cell: 390, cells: [...around(MAN), ...around(WOMAN, undefined, 'bust'), ...around(COIL)] }]
    case 'methods': return [
      { name, columns: METHODS.length, cell: 390, cells: Object.entries(HEADS).flatMap(([who, query]) => METHODS.map(([label, build]): Cell => ({ query, build, label: `${who}: ${label}`, time: true, shot: { azimuth: 35, focus: who === 'woman' ? 'bust' : 'head' } }))) },
      { name: 'methods-close', columns: METHODS.length, cell: 390, cells: Object.entries(HEADS).flatMap(([who, query]) => METHODS.map(([label, build]): Cell => ({ query, build, label: `${who} close: ${label}`, shot: { azimuth: 35, focus: 'temple' } }))) },
    ]
    // A phone held upright, one screen each, in its own pixels.
    case 'phone': return [{ name, columns: 6, cell: 780, size: [390, 844], cells: Object.values(HEADS).flatMap((query): Cell[] => [{ query, shot: { focus: 'person', azimuth: 25 } }, { query, shot: { focus: 'head', azimuth: 25 } }]) }]
    case 'close': return [{
      name, columns: 4, cell: 390, cells: [
        { query: MAN, label: 'hairline', shot: { focus: 'hairline', azimuth: 15 } }, { query: MAN, label: 'temple', shot: { focus: 'temple', azimuth: 70 } },
        { query: WOMAN, label: 'parting', shot: { focus: 'parting', elevation: 55 } }, { query: WOMAN, label: 'tip', shot: { focus: 'tip', azimuth: 20 } },
        { query: WOMAN, label: 'brow', shot: { focus: 'brow', azimuth: 15 } }, { query: WOMAN, label: 'lashes', shot: { focus: 'eye', azimuth: 25 } },
        { query: who(3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', beard: 'full' } }), label: 'full beard', shot: { focus: 'mouth', azimuth: 25 } },
        { query: who(21, { sex: 1, age: 34, hair: { type: 'coily', length: 'short', beard: 'short' } }), label: 'short beard', shot: { focus: 'mouth', azimuth: 25 } },
      ],
    }]
    case 'twelve': return [0, 6].map((from) => ({ name: from ? 'twelve-b' : 'twelve-a', columns: 4, cell: 390, cells: TWELVE.slice(from, from + 6).flatMap((query) => around(query)) }))
    case 'before': return [{ name, columns: 6, cell: 300, cells: [0, 6].flatMap((from) => [true, false].flatMap((bald) => TWELVE.slice(from, from + 6).map((query): Cell => ({ query, build: { bald }, shot: { azimuth: 25 } })))) }]
    case 'lights': return [{ name, columns: 3, cell: 520, cells: [MAN, WOMAN, COIL].flatMap((query) => (['studio', 'side', 'back'] as const).map((light): Cell => ({ query, shot: { azimuth: 30, light } }))) }]
    case 'styles': return [{
      name, columns: 4, cell: 390, cells: [
        who(33, { sex: 0, age: 22, hair: { type: 'curly', length: 'long', colour: 'red' } }), who(34, { sex: 0, age: 26, hair: { type: 'coily', length: 'braids' } }),
        who(38, { sex: 1, age: 33, hair: { type: 'coily', length: 'locs' } }), who(35, { sex: 0, age: 30, hair: { type: 'straight', length: 'tied' } }),
        who(36, { sex: 1, age: 70, hair: { type: 'wavy', length: 'bald', beard: 'full' } }), who(30, { sex: 0, age: 62, hair: { type: 'wavy', length: 'short' } }),
      ].flatMap((query) => around(query, [0, 40, 90, 180])),
    }]
  }
  throw new Error(`no set ${name}`)
}
