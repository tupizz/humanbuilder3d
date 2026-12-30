// What people see of hair from close by: a beard of hairs and not of leaves, and long hair that covers both ears.
import { describe, expect, it } from 'vitest'
import { ATLAS_COLUMNS, lockAtlas } from './atlas.ts'
import { closes, Column, type Strand } from './strand.ts'
import { earInSight, make } from './testing.ts'
import type { PersonPatch } from '../person/person.ts'

const level = lockAtlas().levels[0], WIDE = level.width / ATLAS_COLUMNS
/** The widest stretch across a column that hair covers without a gap, as a share of its width: the middle of all rows with hair in them. */
const solid = (column: number) => {
  const runs: number[] = []
  for (let y = 0; y < level.height; y++) {
    let run = 0, most = 0
    for (let x = 0; x < WIDE; x++) (run = level.data[(y * level.width + column * WIDE + x) * 4] > 64 ? run + 1 : 0), (most = Math.max(most, run))
    if (most) runs.push(most / WIDE)
  }
  return runs.sort((a, b) => a - b)[runs.length >> 1]
}
/** mm of a strand that are drawn as one flat piece: all of it where the gaps between its hairs are closed */
const piece = (s: Strand) => 2000 * s.width * (closes(s.column) ? 1 : solid(s.column))
const way = ({ points: p }: Strand) => { const d = [0, 1, 2].map((k) => p[p.length - 3 + k] - p[k]), l = Math.hypot(...d); return d.map((v) => v / l) }

describe('a full beard', () => {
  for (const [name, seed, age] of [['brown', 11, 38], ['black', 33, 30], ['white', 47, 90]] as const) it(`${name}: is made of hairs that lie as their neighbours do, not of leaves`, () => {
    const { hair } = make(seed, { sex: 1, age, hair: { beard: 'full' } } as PersonPatch), patches = hair.strands.beard.filter((s) => s.column !== Column.hair)
    expect(patches.length).toBeGreaterThan(500)
    // On the site a pixel is 0.5 to 0.6 mm of a face: from two of them on a piece has a shape of its own.
    expect(patches.filter((s) => piece(s) > 1.2).length).toBe(0)
    let apart = 0, pairs = 0
    patches.forEach((s, i) => {
      for (let k = i + 1; k < patches.length; k++) {
        const o = patches[k]
        if (Math.hypot(o.points[0] - s.points[0], o.points[1] - s.points[1], o.points[2] - s.points[2]) > 0.003) continue
        const [a, b] = [way(s), way(o)]
        apart += Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
        pairs++
      }
    })
    expect(((apart / pairs) * 180) / Math.PI).toBeLessThan(26)
  })
})

describe('long hair beside the face', () => {
  // On one side of these three the hair was gone from before the ear, for a slit of a few millimetres behind it.
  for (const [seed, age, type] of [[7, 41, 'straight'], [13, 61, 'straight'], [17, 75, 'straight']] as const) it(`${seed}: falls over both ears`, () => {
    const one = make(seed, { sex: 0, age, hair: { style: 'long', type } } as PersonPatch)
    for (const angle of [-35, 35]) expect(earInSight(one, angle)(1, 1), `${angle}`).toBeLessThan(0.35)
  })
})
