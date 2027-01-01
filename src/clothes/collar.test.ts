import type { BufferAttribute, SkinnedMesh } from 'three/webgpu'
import { expect, test } from 'vitest'
import { base, cut, data, folds, mark, plan } from '../../tools/levels/people.ts'
import { grounded, POSES } from '../body/poses.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe } from '../render/cloth.ts'
import { vertexNormals } from '../person/part.ts'
import { createPerson } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import { garmentLevels, loadClothLevels, reducedCloth } from './levels.ts'
import { patterns } from './middle.ts'
import { outfit } from './outfit.ts'

test('a front stitch on the folded collar still faces out on the lightest shirt', async () => {
  await loadClothLevels()
  const pattern = patterns(data, cut)({ long: true, short: false, shoe: 'plain', sock: undefined })
  for (const seed of [7, 101, 76]) {
    const { body, measures } = shapeWhole(data, base, plan, createPerson(seed))
    const worn = outfit(pattern, body, measures), g = worn.shirt
    const empty = new Uint16Array(), map = { shirt: empty, trousers: empty, body: empty, head: empty }
    const maps = garmentLevels(worn, [map, map]).shirt
    const light = reducedCloth(g, g.indices, maps, true)[1]
    const N = vertexNormals(g.positions, g.indices), coarse = vertexNormals(g.positions, light)
    const far = maps[1]
    for (let v = 0; v < far.length; v++) {
      if (!g.band[v] || far[v] === v) continue
      const a = v * 3, b = far[v] * 3
      const dot = N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2]
      expect.soft(dot, 'seed ' + seed + ', merge ' + v + ' into ' + far[v]).toBeGreaterThanOrEqual(0)
    }
    const collar = [...new Set(light)].filter(v => g.band[v] && coarse[v * 3 + 2] > 0.5)
    expect(collar.length).toBeGreaterThan(0)
    for (const v of collar) {
      const i = v * 3
      const dot = coarse[i] * N[i] + coarse[i + 1] * N[i + 1] + coarse[i + 2] * N[i + 2]
      expect.soft(dot, 'seed ' + seed + ', stitch ' + v).toBeGreaterThan(0)
    }
  }
})

test('a nod compresses the collar smoothly without refitting the trousers', async () => {
  await loadClothLevels()
  const { body, measures, scale } = shapeWhole(data, base, plan, createPerson(7))
  const pattern = patterns(data, cut)({ long: true, short: false, shoe: 'plain', sock: undefined })
  const worn = outfit(pattern, body, measures), { shirt } = worn
  const clothes = clothe(skinMesh(body, mark, measures, folds, scale), worn, body, measures)
  try {
    const front = Array.from({ length: shirt.outer }, (_, v) => v)
      .filter(v => shirt.band[v] && shirt.positions[v * 3 + 2] > 0.04)
    const nod = (frame: number) => {
      const angle = Math.PI / 180 * (1 - Math.cos(frame * Math.PI / 60)) / 2
      const pose = grounded(measures, { ...POSES.stand, neck: { flex: 25 * angle }, head: { flex: 20 * angle } })
      clothes.refine(pose)
      return front.map(v => clothes.moved[v * 3 + 1])
    }
    const start = nod(0)
    const trousers = clothes.object.getObjectsByProperty('isSkinnedMesh', true)
      .map(o => (o as SkinnedMesh).geometry).filter(g => g.hasAttribute('cut'))[1]
    const position = trousers.getAttribute('position') as BufferAttribute
    const version = position.version
    let previous = start, peak = 0
    for (let i = 1; i <= 60; i++) {
      const next = nod(i)
      peak = Math.max(peak, ...next.map((y, j) => Math.abs(y - previous[j])))
      previous = next
    }
    expect(Math.max(...start.map((y, j) => y - previous[j]))).toBeGreaterThan(0.02)
    expect(peak * 1000).toBeLessThan(3)
    expect(position.version).toBe(version)
  } finally { clothes.dispose() }
})
