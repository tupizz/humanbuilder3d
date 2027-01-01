/** Slack can leave the collar in the old pose. A missing binary can leave
 * the print without any triangles on which to measure its course. */
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { BufferAttribute, SkinnedMesh, MeshPhysicalNodeMaterial } from 'three/webgpu'
import { base, cut, data, folds, mark, plan } from '../../tools/levels/people.ts'
import { grounded, POSES } from '../body/poses.ts'
import { loadClothLevels } from '../clothes/levels.ts'
import { patterns } from '../clothes/middle.ts'
import { outfit } from '../clothes/outfit.ts'
import { createPerson } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe, printCloth } from '../render/cloth.ts'
import { patience } from '../render/levels.ts'
import { readLevels } from './file.ts'

await loadClothLevels()
const { levels } = await readLevels(readFileSync(new URL('data/levels-1.bin', import.meta.url)))
const design = patterns(data, cut)
const person = createPerson(7)
function dressed(long: boolean, maps = levels) {
  const { body, measures, scale } = shapeWhole(data, base, plan, person)
  const worn = outfit(design({ long, short: false, sock: undefined, shoe: 'plain' }), body, measures)
  const bare = skinMesh(body, mark, measures, folds, scale, {}, maps.map(l => l.body))
  const figure = clothe(bare, worn, body, measures, undefined, undefined, maps)
  const shirt = figure.object.children.find(m => (m as SkinnedMesh).geometry?.hasAttribute('cut')) as SkinnedMesh
  const nod = (angle: number) => grounded(measures, { ...POSES.stand, neck: { flex: 0.58 * angle }, head: { flex: 0.42 * angle } })
  return { figure, shirt, nod }
}

for (const [level, pixels] of [[1, 400], [2, 100]] as const) {
  test('the raised collar follows a nod at ' + pixels + ' px without following a tremor', () => {
    const { figure, nod, shirt } = dressed(true), slack = patience(person.height)(level, pixels)
    figure.show(level)
    figure.pose(nod(0), 0)
    const position = shirt.geometry.getAttribute('position') as BufferAttribute
    const version = position.version
    figure.pose(nod(0.001), 0, {}, slack)
    expect(position.version).toBe(version)
    figure.pose(nod(0.6), 0, {}, slack)
    const distant = (position.array as Float32Array).slice()
    figure.show(0)
    figure.pose(nod(0.6), 0)
    const mm = distant.reduce((max, x, i) => Math.max(max, 1000 * Math.abs(x - position.array[i])), 0)
    expect(mm).toBeLessThanOrEqual(slack * 1000)
  })
  test('stripes still draw with no reduction maps at level ' + level, () => {
    const { figure, shirt, nod } = dressed(false, [])
    printCloth(shirt.material as MeshPhysicalNodeMaterial, '#326498', 'stripes')
    figure.show(level)
    figure.pose(nod(0), 0)
    expect(shirt.geometry.drawRange.count).toBeGreaterThan(0)
    expect(shirt.geometry.getAttribute('course').array.every(Number.isFinite)).toBe(true)
  })
}
