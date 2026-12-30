/**
 * Hair in fewer bytes. Written before the code, from what could go wrong: a hair that draws another lot, because its random number is multiplied by 43.7 and only the rest of that
 * counts; the end of a lock that rounds to no width and so loses its side; a point that reads the column beside its own; a number past the range that comes round from the other end;
 * lashes that go wild, because the CPU writes to them with every blink; a list that goes back to 32 bits unseen; and a beard that needs a vertex shader of its own beside the lashes,
 * because three.js writes the width of every list into the shader.
 */
import * as THREE from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import type { Ribbons } from '../hair/geometry.ts'
import { Column } from '../hair/strand.ts'
import { make } from '../hair/testing.ts'
import { ribboned } from './ribboned.ts'

const f = Math.fround
/** The points as a vertex shader has them, which counts in 32 bits. */
function onCard(r: Ribbons, blinks = false) {
  const { geometry, spans } = ribboned(r, blinks), get = (name: string) => geometry.getAttribute(name) as THREE.BufferAttribute
  const row = (name: string, v: number, by: ArrayLike<number> = [1, 1, 1, 1]) => Array.from({ length: get(name).itemSize }, (_, k) => f(f(get(name).getComponent(v, k)) * f(by[k])))
  return {
    geometry, count: get('position').count,
    point(v: number) {
      const tangent = row('tangent', v), depth = row('depth', v, spans.depth)
      return { along: row('normal', v).slice(0, 3), out: tangent.slice(0, 3), own: f(tangent[3] + depth[3]), hair: row('hair', v, spans.hair), depth: depth.slice(0, 3) }
    },
  }
}
const bytes = (g: THREE.BufferGeometry) => Object.values(g.attributes).reduce((sum, a) => sum + a.array.byteLength, 0) / g.getAttribute('position').count
/** Which lot a hair draws: how it is rolled, whether it is white, and the grain over it (src/render/hair.ts). */
const lots = (own: number) => [43.7, 7.31, 97.31].map((by) => Math.floor(f(f(own) * f(by)))).join()

/** One point for each row: half width, column, place, share of the length, depth, less, aged, random. */
function points(rows: number[][]): Ribbons {
  const n = rows.length, flat = (pick: (row: number[], i: number) => number[]) => Float32Array.from(rows.flatMap(pick))
  return {
    positions: new Float32Array(n * 3), tangents: flat((_, i) => [i % 2 ? -1 : 1.0000001, 0, 0]), mass: flat((r, i) => [0, i % 2 ? 1 : -1.0000001, 0, r[7]]), hair: flat((r) => r.slice(0, 4)), depth: flat((r) => r.slice(4, 7)),
    indices: new Uint32Array(3), ropes: 0, stubble: 0, singles: 0, skinIndex: new Uint16Array(n * 4), skinWeight: flat(() => [1, 0, 0, 0]),
  }
}

describe('the points of hair', () => {
  it('keep their side, their column and their range, however far apart the numbers of one mesh are', () => {
    const columns = Object.values(Column), rows = columns.map((c, i) => [(i % 2 ? -1 : 1) * 0.0104, c, i ? -26.16 : 1, i / 17, 6.072, -2.197, 0.92, i / 18])
    // a tip that has nearly closed, on either side, and one that has
    rows.push([2e-8, 4, 0.5, 1, 0, 5.27, 0, 0.5], [-2e-8, 4, 0.5, 1, 0, 0, 0, 0.5], [0, 11, 0.5, 1, 0, 0, 0, 0.999999])
    const { point } = onCard(points(rows))
    rows.forEach(([half, column, place, along, mean, less, aged], v) => {
      const { hair, depth, along: way, out } = point(v)
      expect(Math.sign(hair[0])).toBe(Math.sign(half))
      expect(Math.abs(hair[0] - half)).toBeLessThan(4e-7)
      expect(hair[1]).toBeCloseTo(column, 5)
      // a third of a row of the picture, which has 512
      expect(Math.abs(hair[2] - place)).toBeLessThan(1 / 512 / 3)
      expect(hair[3]).toBeCloseTo(along, 4)
      expect(depth.map((d, k) => Math.abs(d - [mean, less, aged][k]) < 1e-3)).toEqual([true, true, true])
      expect([way[0], out[1]]).toEqual(v % 2 ? [-1, 1] : [1, -1])
    })
  })

  it('draw the same lots when their random number lies beside the edge of one', () => {
    const edges = [43.7, 7.31, 97.31].flatMap((by) => Array.from({ length: Math.floor(by) }, (_, k) => (k + 1) / by)), rows = edges.flatMap((e) => [e - 1e-6, e + 1e-6]).map((own) => [0.001, 1, 0, 0, 0, 0, 0, own])
    const { point } = onCard(points(rows))
    expect(rows.filter((r, v) => lots(point(v).own) !== lots(r[7])).length).toBe(0)
  })

  for (const [name, seed, patch] of [
    ['long curls', 142, { sex: 0, age: 27, hair: { type: 'curly', style: 'long' } }], ['braids', 14, { sex: 0, age: 24, hair: { type: 'coily', style: 'boxbraids' } }], ['short hair and a beard', 3, { sex: 1, age: 30, hair: { type: 'straight', style: 'brushed', beard: 'full' } }],
  ] as const) it(`take 56 bytes each and say the same: ${name}`, () => {
    const { parts } = make(seed, patch).hair
    for (const [part, r] of Object.entries(parts)) {
      if (!r.indices.length) continue
      const { geometry, count, point } = onCard(r, part === 'lashes'), off = { way: 0, half: 0, column: 0, place: 0, along: 0, depth: 0, lots: 0, sides: 0 }, far = (k: keyof typeof off, a: number, b: number) => (off[k] = Math.max(off[k], Math.abs(a - b)))
      // the lashes keep the full numbers for the way they point
      expect(bytes(geometry), part).toBe(part === 'lashes' ? 60 : 56)
      expect(Object.keys(geometry.attributes).length).toBeLessThanOrEqual(8)
      for (let v = 0; v < count; v++) {
        const p = point(v)
        for (let k = 0; k < 3; k++) far('way', p.along[k], r.tangents[v * 3 + k]), far('way', p.out[k], r.mass[v * 4 + k]), far('depth', p.depth[k], r.depth[v * 3 + k])
        for (const [k, name] of (['half', 'column', 'place', 'along'] as const).entries()) far(name, p.hair[k], r.hair[v * 4 + k])
        off.lots += +(lots(p.own) !== lots(r.mass[v * 4 + 3]))
        off.sides += +(Math.sign(p.hair[0]) !== Math.sign(r.hair[v * 4]))
      }
      expect(off.lots, `${part}: hairs that draw another lot`).toBe(0)
      expect(off.sides, `${part}: points that change their side`).toBe(0)
      // a five hundredth of a degree, a fifth of a micrometre, and a third of a row of the picture
      expect(off.way).toBeLessThan(3.5e-5)
      expect(off.half).toBeLessThan(2e-7)
      expect(off.column).toBeLessThan(1e-5)
      expect(off.place).toBeLessThan(1 / 512 / 3)
      expect(off.along).toBeLessThan(2e-5)
      expect(off.depth).toBeLessThan(2e-4)
    }
  })

  it('leave the numbers of the CPU as they were, and give the lashes full ones to write to', () => {
    const { lashes } = make(4, { sex: 0, age: 28 }).hair.parts, before = structuredClone(lashes), { geometry } = onCard(lashes, true)
    expect(lashes).toEqual(before)
    for (const name of ['position', 'normal']) {
      const { array, itemSize } = geometry.getAttribute(name)
      expect(array).toBeInstanceOf(Float32Array)
      expect(itemSize).toBe(3)
    }
    expect(geometry.getAttribute('normal').array).toEqual(lashes.tangents)
    // as wide in the shader as those of every other part
    const others = onCard(lashes).geometry, wide = (g: THREE.BufferGeometry) => Object.entries(g.attributes).map(([name, a]) => `${name} ${a.itemSize}`)
    expect(wide(others)).toEqual(wide(geometry))
  })
})
