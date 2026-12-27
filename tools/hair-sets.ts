// Which pictures tools/hair-shots.ts takes.
import { who, type Cell, type Sheet } from './hair-shots.ts'

const man = who(3, { sex: 1, age: 30, hair: { type: 'straight', length: 'short', beard: 'stubble' } })
const woman = who(4, { sex: 0, age: 28, hair: { type: 'wavy', length: 'long', colour: 'darkbrown' } })
const coil = who(5, { sex: 0, age: 25, hair: { type: 'coily', length: 'short' } })

export const THREE_HEADS = [man, woman, coil]

const around = (query: string, azimuths = [0, 35, 90, 180]): Cell[] => azimuths.map((azimuth) => ({ query, shot: { azimuth, focus: 'head' } }))

export default function sets(name: string): Sheet[] {
  if (name === 'quick') return [{ name: 'quick', columns: 4, cell: 390, cells: [man, woman, coil].flatMap((q) => around(q)) }]
  throw new Error(`no set ${name}`)
}
