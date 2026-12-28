// Which pictures tools/hair-shots.ts takes.
import { CAST } from '../src/person/cast.ts'
import { createPerson, type PersonPatch } from '../src/person/person.ts'
import { toQuery } from '../src/person/url.ts'
import type { StyleName } from '../src/hair/styles.ts'
import type { Shot } from '../src/viewer/hair/lab.ts'

/** `from` is the address of another copy of src/hair, to see it on the same heads. */
export interface Build { bald?: boolean; blink?: number; from?: string }
export interface Cell { query: string; shot: Shot; label?: string; build?: Build }
export interface Sheet { name: string; columns: number; cell: number; cells: Cell[]; size?: [number, number] }

const who = (seed: number, patch: PersonPatch = {}) => toQuery(createPerson(seed, patch))

const MAN = who(3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', style: 'brushed', beard: 'stubble' } })
const WOMAN = who(4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long', style: 'long', colour: 'darkbrown' } })
const COIL = who(5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short', style: 'coils' } })

/** Long straight hair, which falls over the clothes. */
const STRAIGHT = who(35, { sex: 0, age: 30, hair: { type: 'straight', length: 'long', style: 'long' } })

export const HEADS = { man: MAN, woman: WOMAN, coil: COIL }

const around = (query: string, azimuths = [0, 40, 90, 180], focus = 'head'): Cell[] => azimuths.map((azimuth) => ({ query, shot: { azimuth, focus } }))

/** Three very different skulls under the same cuts: a small one, a broad one, a long one. */
const SKULLS = (cut: PersonPatch) => [who(14, { ...cut, age: 24 }), who(9, { ...cut, age: 45, fat: 0.42 }), who(27, { ...cut, age: 68 })]
const CUTS: PersonPatch[] = [{ sex: 1, hair: { type: 'straight', length: 'short', beard: 'none' } }, { sex: 0, hair: { type: 'wavy', length: 'long' } }, { sex: 0, hair: { type: 'coily', length: 'short' } }]

/** The cuts of now, each on somebody the seed itself gives that cut, kind and colour of hair. */
const cuts = (sex: 0 | 1, rows: [number, StyleName][]) => rows.map(([seed, style]) => who(seed, { sex, hair: { style } }))
const MEN = cuts(1, [[498, 'crop'], [305, 'sidepart'], [532, 'slickback'], [626, 'quiff'], [762, 'curlytop'], [662, 'curtains'], [5441, 'flow'], [851, 'mullet'], [1131, 'twists'], [2748, 'coilfade'], [4766, 'locs'], [875, 'bun']])
const WOMEN = cuts(0, [[33, 'bob'], [165, 'frenchbob'], [565, 'lob'], [775, 'shag'], [58, 'wolf'], [1403, 'layers'], [171, 'pixie'], [4582, 'bixie'], [120, 'rounded'], [361, 'afro'], [4728, 'cornrows'], [1465, 'hightail']])

/** The cast, the woman in the two cuts she may wear. */
const FILM = [who(CAST.woman.seed, { hair: { style: 'bob' } }), who(CAST.woman.seed, { hair: { style: 'lob' } }), toQuery(CAST.leanMan.person), toQuery(CAST.heavyMan.person)]
/** Hair that was hard to get right: long curls, short grey curls, a bald crown, straight black hair. */
const HARD = [who(101, { sex: 0, age: 22 }), who(106, { sex: 1, age: 51 }), who(112, { sex: 1, age: 47 }), who(33, { sex: 0, age: 27, hair: { style: 'bob', colour: 'black', type: 'straight' } })]
export const BLACK = [who(33, { sex: 0, age: 27, hair: { style: 'bob', colour: 'black', type: 'straight' } }), who(361, { sex: 0, hair: { style: 'afro', colour: 'black' } }), who(5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short', style: 'coils', colour: 'black' } })]

/** Twelve people as the seed makes them, six women and six men of all ages. */
const AGES = [22, 27, 33, 38, 44, 51, 58, 66, 74, 24, 30, 47]
const TWELVE = AGES.map((age, i) => who(101 + i, { sex: i % 2 as 0 | 1, age }))

export default function sets(name: string): Sheet[] {
  switch (name) {
    // What the daily work looks at.
    case 'quick': return [...sets('first'), ...sets('close'), ...sets('phone')]
    case 'first': return [{ name, columns: 4, cell: 390, cells: [...around(MAN), ...around(WOMAN, undefined, 'bust'), ...around(COIL)] }]
    // A phone held upright, one screen each, in its own pixels.
    case 'phone': return [{ name, columns: 6, cell: 780, size: [390, 844], cells: [...Object.values(HEADS), STRAIGHT].flatMap((query): Cell[] => [{ query, shot: { focus: 'person', azimuth: 25 } }, { query, shot: { focus: 'head', azimuth: 25 } }]) }]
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
    // Where the hair throws its shadow: on the floor and on the neck. The last person has none.
    case 'shadow': return [{ name, columns: 4, cell: 480, cells: (['floor', 'head'] as const).flatMap((focus) => [...(['bob', 'pixie', 'hightail'] as const).map((style): Cell => ({ query: who(33, { sex: 0, age: 25, hair: { style } }), label: style, shot: { focus, azimuth: 35, elevation: focus === 'floor' ? 55 : 0 } })), { query: who(33, { sex: 0, age: 25 }), label: 'none', build: { bald: true }, shot: { focus, azimuth: 35, elevation: focus === 'floor' ? 55 : 0 } }]) }]
    // One woman under the cuts she may wear, all the way round.
    case 'choice': return [{ name, columns: 4, cell: 480, cells: (['pixie', 'bob', 'frenchbob', 'lob', 'shag', 'layers'] as const).flatMap((style) => around(who(33, { sex: 0, age: 27, hair: { style } }))) }]
    // The three people of every sheet of every session, in the hair of the film.
    case 'cast': return [
      { name, columns: 4, cell: 480, cells: FILM.flatMap((query) => around(query, [0, 35, 90, 180])) },
      { name: 'hard', columns: 4, cell: 480, cells: HARD.flatMap((query) => around(query, [0, 35, 90, 180])) },
      { name: 'cast-brows', columns: 4, cell: 480, size: [390, 280], cells: [...FILM.slice(1), ...TWELVE.slice(0, 9)].map((query): Cell => ({ query, shot: { focus: 'brows' } })) },
    ]
    // Black hair must show its form: a band of light on the bob, a round afro, coils that are not a cut-out.
    case 'black': return [{ name, columns: 4, cell: 480, cells: BLACK.flatMap((query) => around(query, [0, 20, 40, 90])) }]
    case 'tied': return [{ name, columns: 4, cell: 480, cells: [
      who(125, { hair: { style: 'ponytail' } }), who(1465, { sex: 0, hair: { style: 'hightail' } }), who(875, { sex: 1, hair: { style: 'bun' } }), who(361, { sex: 0, hair: { style: 'puff' } }),
    ].flatMap((query) => around(query, [0, 40, 90, 160])) }]
    // Short cuts as wide as a phone shows a whole person: the fringe must not turn into teeth.
    case 'far': return [{ name, columns: 6, cell: 780, size: [390, 844], cells: (['crop', 'brushed', 'crewcut', 'quiff', 'sidepart', 'curlytop'] as const).map((style, i): Cell => ({ query: who(498 + i, { sex: 1, age: 30, hair: { style, beard: 'none', type: style === 'curlytop' ? 'curly' : 'straight' } }), shot: { focus: 'person', azimuth: 25 } })) }]
    case 'long': return [{ name, columns: 4, cell: 480, cells: [
      who(101, { sex: 0, age: 22, hair: { style: 'long', type: 'curly' } }), who(125, { hair: { style: 'long' } }),
    ].flatMap((query) => around(query, [0, 40, 90, 160])) }]
    case 'braids': return [{ name, columns: 4, cell: 480, cells: [
      who(361, { sex: 0, hair: { style: 'boxbraids' } }), who(361, { sex: 0, hair: { style: 'cornrows' } }), who(361, { sex: 1, hair: { style: 'locs' } }), who(1131, { sex: 1, hair: { style: 'twists' } }),
    ].flatMap((query) => around(query, [0, 40, 90, 160])) }]
    // Long braids and locs on broader and broader shoulders.
    case 'heavy': return [{ name, columns: 6, cell: 390, cells: (['boxbraids', 'locs'] as const).flatMap((style, i) => [22, 25, 30].flatMap((index) => [40, 90, 150].map((azimuth): Cell => ({ query: who(361, { sex: i as 0 | 1, fat: i ? 0.2 : 0.3, muscle: index * (i ? 0.8 : 0.7), hair: { style } }), label: `${index}`, shot: { azimuth, focus: 'bust' } })))) }]
    // Both temples of twists, on light and on dark skin.
    case 'temples': return [{ name, columns: 4, cell: 480, cells: [who(33, { sex: 1, hair: { style: 'twists', type: 'coily' } }), who(1131, { sex: 1, hair: { style: 'twists' } })].flatMap((query) => around(query, [-90, -45, 45, 90])) }]
    // Grey hair must not show brown skin between its locks.
    case 'grey': return [{ name, columns: 4, cell: 480, cells: [HARD[1], who(107, { age: 58, hair: { style: 'pixie' } })].flatMap((query) => around(query)) }]
    case 'shades': return [{ name, columns: 4, cell: 480, cells: [...(['black', 'darkbrown', 'brown', 'lightbrown', 'blond', 'red'] as const).map((colour): Cell => ({ query: who(33, { sex: 0, age: 27, hair: { style: 'bob', colour } }), label: colour, shot: { azimuth: 30 } })), { query: who(33, { sex: 0, age: 74, hair: { style: 'bob' } }), label: 'grey', shot: { azimuth: 30 } }] }]
    // A shaved head of a whole person on a phone, fair and dark: one even tone, no grid, the brows too.
    case 'shavedfar': return [{ name, columns: 4, cell: 780, size: [390, 844], cells: [33, 16].flatMap((seed) => [0, 40].map((azimuth): Cell => ({ query: who(seed, { sex: 1, hair: { length: 'shaved', beard: 'none' } }), shot: { focus: 'person', azimuth } }))) }]
    case 'shaved': return [{ name, columns: 4, cell: 390, cells: [36, 7, 15, 19].flatMap((seed) => around(who(seed, { sex: 1, hair: { length: 'shaved', beard: 'none' } }))) }]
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
