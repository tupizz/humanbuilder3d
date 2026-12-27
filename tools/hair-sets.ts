// Which pictures tools/hair-shots.ts takes.
import { createPerson, type PersonPatch } from '../src/person/person.ts'
import { toQuery } from '../src/person/url.ts'
import type { Shot } from '../src/viewer/hair/lab.ts'

/** `from` is the address of another copy of src/hair, to see it on the same heads. */
export interface Build { bald?: boolean; blink?: number; from?: string }
export interface Cell { query: string; shot: Shot; label?: string; build?: Build }
export interface Sheet { name: string; columns: number; cell: number; cells: Cell[]; size?: [number, number] }

const who = (seed: number, patch: PersonPatch = {}) => toQuery(createPerson(seed, patch))

const MAN = who(3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', style: 'brushed', beard: 'stubble' } })
const WOMAN = who(4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long', style: 'long', colour: 'darkbrown' } })
const COIL = who(5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short', style: 'coils' } })

export const HEADS = { man: MAN, woman: WOMAN, coil: COIL }

const around = (query: string, azimuths = [0, 40, 90, 180], focus = 'head'): Cell[] => azimuths.map((azimuth) => ({ query, shot: { azimuth, focus } }))

/** Three very different skulls under the same cuts: a small one, a broad one, a long one. */
const SKULLS = (cut: PersonPatch) => [who(14, { ...cut, age: 24 }), who(9, { ...cut, age: 45, fat: 0.42 }), who(27, { ...cut, age: 68 })]
const CUTS: PersonPatch[] = [{ sex: 1, hair: { type: 'straight', length: 'short', beard: 'none' } }, { sex: 0, hair: { type: 'wavy', length: 'long' } }, { sex: 0, hair: { type: 'coily', length: 'short' } }]

/** The cuts of now, each on somebody else: seed, age, hair, cut. */
const cuts = (sex: 0 | 1, rows: string[]) => rows.map((row) => {
  const [seed, age, type, style, colour] = row.split(' ')
  return who(Number(seed), { sex, age: Number(age), hair: { type, style, ...(colour && { colour }), ...(sex && Number(seed) % 3 ? { beard: 'none' } : {}) } })
})
const MEN = cuts(1, ['3 27 straight crop darkbrown', '8 45 straight sidepart', '11 34 wavy slickback black', '14 25 wavy quiff brown', '9 22 curly curlytop', '16 24 wavy curtains lightbrown', '17 33 wavy flow blond', '20 24 wavy mullet darkbrown', '25 24 coily twists black', '28 29 coily coilfade black', '32 30 coily locs', '40 31 wavy bun darkbrown'])
const WOMEN = cuts(0, ['4 30 straight bob black', '7 26 straight frenchbob brown', '11 35 wavy lob darkbrown', '12 30 wavy shag lightbrown', '18 25 wavy wolf red', '41 28 straight layers blond', '22 60 wavy pixie grey', '21 55 straight bixie', '24 28 curly rounded darkbrown', '29 33 coily afro black', '26 27 coily cornrows black', '43 23 wavy hightail brown'])

/** Twelve people as the seed makes them, six women and six men of all ages. */
const AGES = [22, 27, 33, 38, 44, 51, 58, 66, 74, 24, 30, 47]
const TWELVE = AGES.map((age, i) => who(101 + i, { sex: i % 2 as 0 | 1, age }))

export default function sets(name: string): Sheet[] {
  switch (name) {
    // What the daily work looks at.
    case 'quick': return [...sets('first'), ...sets('close'), ...sets('phone')]
    case 'first': return [{ name, columns: 4, cell: 390, cells: [...around(MAN), ...around(WOMAN, undefined, 'bust'), ...around(COIL)] }]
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
    // Brows and lashes of several people, then of one eye that shuts.
    case 'brows': return [{ name, columns: 4, cell: 480, size: [390, 280], cells: TWELVE.map((query): Cell => ({ query, shot: { focus: 'brows' } })) }]
    case 'eyes': return [{ name, columns: 4, cell: 480, cells: [TWELVE[0], TWELVE[3], TWELVE[7]].flatMap((query): Cell[] => [
      { query, shot: { focus: 'brow', azimuth: 15 } }, { query, shot: { focus: 'eye', azimuth: 25 } },
      { query, build: { blink: 1 }, shot: { focus: 'brow', azimuth: 15 } }, { query, build: { blink: 1 }, shot: { focus: 'eye', azimuth: 65 } },
    ]) }]
    case 'skulls': return [{ name, columns: 6, cell: 320, cells: CUTS.flatMap((cut) => SKULLS(cut).flatMap((query): Cell[] => [0, 90].map((azimuth) => ({ query, shot: { azimuth } })))) }]
    // What the coordinator looks at: every person from the front and from three quarters, now and with the version kept in out/hair2.
    case 'hand': return [undefined, '/out/hair2'].flatMap((from) => [0, 6].map((at): Sheet => ({
      name: `hand-${from ? 'old' : 'new'}-${at ? 'b' : 'a'}`, columns: 4, cell: 480, cells: TWELVE.slice(at, at + 6).flatMap((query) => [0, 40].map((azimuth): Cell => ({ query, build: { from }, shot: { azimuth } }))),
    })))
    case 'twelve': return [0, 6].map((from) => ({ name: from ? 'twelve-b' : 'twelve-a', columns: 4, cell: 390, cells: TWELVE.slice(from, from + 6).flatMap((query) => around(query)) }))
    case 'before': return [{ name, columns: 6, cell: 300, cells: [0, 6].flatMap((from) => [true, false].flatMap((bald) => TWELVE.slice(from, from + 6).map((query): Cell => ({ query, build: { bald }, shot: { azimuth: 25 } })))) }]
    case 'lights': return [{ name, columns: 3, cell: 520, cells: [MAN, WOMAN, COIL].flatMap((query) => (['studio', 'side', 'back'] as const).map((light): Cell => ({ query, shot: { azimuth: 30, light } }))) }]
    case 'cuts': return [MEN, WOMEN].map((people, i) => ({ name: i ? 'cuts-women' : 'cuts-men', columns: 6, cell: 390, cells: people.flatMap((query) => [30, i ? 100 : 90].map((azimuth): Cell => ({ query, shot: { azimuth } }))) }))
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
