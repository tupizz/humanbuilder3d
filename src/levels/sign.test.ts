import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { base, cut, data, plan } from '../../tools/levels/people.ts'
import { readLevels } from './file.ts'
import { misfits, signed } from './sign.ts'

const file = await readLevels(readFileSync(new URL('data/levels-1.bin', import.meta.url)))
const other = (change: (made: { data: typeof data; base: typeof base; plan: typeof plan; cut: typeof cut }) => void) => {
  const made = structuredClone({ data: { indices: data.indices, columns: data.columns, worn: data.worn }, base: { surfaces: base.surfaces, tables: { template: base.tables.template } }, plan: { indices: plan.indices }, cut }) as never as Parameters<typeof change>[0]
  change(made)
  return misfits(file.signs, signed(made.data, made.base, made.plan, made.cut))
}
/** The same points joined otherwise: two squares side by side, each parted along its other line. */
const rejoined = (list: { [i: number]: number }) => { [list[0], list[1], list[2], list[3], list[4], list[5]] = [list[3], list[4], list[5], list[0], list[1], list[2]] }

describe('the file of the levels', () => {
  it('is made for the body, the head and the clothes of now', () => expect(other(() => {})).toEqual([]))
  it('is refused for a shirt of as many points that are joined otherwise', () => expect(other(({ cut }) => rejoined(cut.shirt.pattern.corners))).toEqual(['shirt']))
  it('is refused for trousers of as many points that are joined otherwise', () => expect(other(({ cut }) => rejoined(cut.trousers.pattern.corners))).toEqual(['trousers']))
  it('is refused for a body of as many points that are joined otherwise', () => expect(other(({ data }) => rejoined(data.worn.indices))).toEqual(['body']))
  it('is refused for a head of as many points that are joined otherwise', () => expect(other(({ plan }) => rejoined(plan.indices))).toEqual(['head']))
  it('is refused where the same triangles lie elsewhere', () => {
    expect(other(({ cut }) => { for (const anchor of cut.shirt.pattern.anchors.slice(0, 400)) anchor[0][0] += 1 })).toEqual(['shirt'])
    // the clothes lie on the body, so they go with it
    expect(other(({ data }) => { for (let i = 1; i < 3000; i += 3) data.columns[0][i] += 0.002 })).toContain('body')
  })
  it('is not refused for what another browser rounds otherwise', () => expect(other(({ data }) => { for (let i = 0; i < data.columns[0].length; i++) data.columns[0][i] *= 1 + 1e-7 })).toEqual([]))
})
