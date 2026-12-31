import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cut, data, base, folds, mark, plan } from '../../tools/levels/people.ts'
import { fold } from '../body/folds.ts'
import { forward, skinMatrices, type Pose } from '../body/pose.ts'
import { grounded } from '../body/poses.ts'
import { relax, relaxed } from '../body/relax.ts'
import { restJoints } from '../body/rig.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { BENDING, facing, partOf } from '../clothes/moves.ts'
import { outfit } from '../clothes/outfit.ts'
import { createPerson } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import { skinMesh } from '../render/bodyMesh.ts'
import { clothe } from '../render/cloth.ts'
import type { Level } from '../render/levels.ts'
import { readLevels } from './file.ts'
import { garmentLevels, loadClothLevels, reducedCloth } from '../clothes/levels.ts'
import { patterns } from '../clothes/middle.ts'

await loadClothLevels()
const { levels } = await readLevels(readFileSync(new URL('data/levels-1.bin', import.meta.url)))
/** Arms and legs swung by `angle`. */
const swung = (angle: number): Pose => ({ translation: [0, 0, 0], rotations: BONES.map((_, i) => {
  const way = i === bone('thigh_l') || i === bone('upperarm_r') ? 1 : i === bone('thigh_r') || i === bone('upperarm_l') ? -1 : 0
  return [Math.sin((way * angle) / 2), 0, 0, Math.cos(angle / 2)]
}) })
const design = patterns(data, cut)
const dressed = (long = false) => { const shape = shapeWhole(data, base, plan, createPerson(101)); return { shape, worn: outfit(design({ long, short: long, shoe: 'plain', sock: undefined }), shape.body, shape.measures) } }

for (const long of [false, true]) describe(`normals in fewer triangles, ${long ? 'long sleeves and shorts' : 'plain cut'}`, () => {
  const { shape, worn } = dressed(long), rest = restJoints(shape.measures), matrices = skinMatrices(rest, forward(rest, swung(0.5)))
  for (const [name, indices] of [['shirt', worn.shirt.indices], ['trousers', worn.worn]] as const) for (const level of [1, 2]) it(`${name}, version ${level}: each point that is drawn has the one it has close by, and no other is worked out`, () => {
    const g = worn[name], face = facing(g), drawn = reducedCloth(g, indices, garmentLevels(worn, levels)[name], long && name === 'shirt')[level - 1], all = new Float32Array(g.positions.length), some = new Float32Array(all.length).fill(9)
    face(Float32Array.from(g.positions), matrices, all)
    face(Float32Array.from(g.positions), matrices, some, partOf(g, drawn))
    const seen = new Set(drawn), off: number[] = []
    for (let v = 0; v < all.length / 3; v++) for (let k = v * 3; k < v * 3 + 3; k++) if (some[k] !== (seen.has(v) ? all[k] : 9)) off.push(v)
    expect(off).toEqual([])
  })
})

describe('somebody who comes nearer', () => {
  const made = () => { const { shape, worn } = dressed(), body = skinMesh(shape.body, mark, shape.measures, folds, shape.scale, {}, levels.map((l) => l.body)); return clothe(body, worn, shape.body, shape.measures, undefined, undefined, levels) }
  const normals = (one: ReturnType<typeof made>) => one.object.children.filter((c) => (c as { geometry?: unknown }).geometry && c !== one.mesh).map((c) => (c as typeof one.mesh).geometry.getAttribute('normal').array.slice())
  for (const from of [1, 2] as Level[]) it(`from version ${from} has all normals in the next picture, though the pose is the same`, () => {
    const near = made(), other = made()
    near.pose(swung(0.5), 0)
    other.show(from)
    other.pose(swung(0.2), 0, {}, 0.002)
    other.pose(swung(0.5), 0, {}, 0.002)
    expect(normals(other)).not.toEqual(normals(near))
    other.show(0)
    other.pose(swung(0.5), 0)
    expect(normals(near)).toHaveLength(2)
    expect(normals(other)).toEqual(normals(near))
  })
  it('has skin in the finest folds in the next picture, though the pose is the same', () => {
    const { shape } = dressed(), made = () => skinMesh(shape.body, mark, shape.measures, folds, shape.scale, {}, levels.map((l) => l.body)), near = made(), other = made()
    near.pose(swung(0.5), 0)
    other.show(1)
    other.pose(swung(0.5), 0, {}, 0.002)
    // counted, because a table of that many numbers takes minutes to print
    const off = () => (other.live.array as Float32Array).reduce((n, x, i) => n + +(x !== near.live.array[i]), 0)
    expect(off()).toBeGreaterThan(0)
    other.show(0)
    other.pose(swung(0.5), 0)
    expect(off()).toBe(0)
  })
})

describe('the skin that clothes hide', () => {
  it('goes behind a bent knee as far as all of the skin does, because the trousers are fitted to it', () => {
    const { shape, worn } = dressed(), rest = restJoints(shape.measures), body = skinMesh(shape.body, mark, shape.measures, folds, shape.scale, {}, levels.map((l) => l.body)), squat = grounded(shape.measures, { l: { leg: { flex: 1.3, knee: 2.6 } }, r: { leg: { flex: 1.3, knee: 2.6 } } })
    body.hide(worn.hidden)
    body.pose(squat, 0)
    const all = body.whole(), world = forward(rest, squat), exact = fold(folds, world, shape.scale, new Float32Array(all.length))
    relax(relaxed(shape.body.positions, shape.body.indices, rest, shape.scale), shape.body.positions, shape.body.skinIndex, shape.body.skinWeight, skinMatrices(rest, world), exact)
    let most = 0
    for (let v = 0; v < all.length; v += 3) most = Math.max(most, Math.hypot(all[v] - exact[v], all[v + 1] - exact[v + 1], all[v + 2] - exact[v + 2]))
    // the folds go by steps of a hundredth of a millimeter
    expect(most).toBeLessThan(2e-4)
  })
})

describe('clothes that learnt while somebody stood', () => {
  it('go over to what they learnt from far away as they do close by', () => {
    const { shape, worn } = dressed(), slack = 0.002
    const [near, far] = [0, slack].map((slack) => {
      const one = clothe(skinMesh(shape.body, mark, shape.measures, folds, shape.scale, {}, levels.map((l) => l.body)), worn, shape.body, shape.measures, undefined, undefined, levels), lay = Float32Array.from([...worn.shirt.positions, ...worn.trousers.positions])
      if (slack) one.show(1)
      // they hang 3 cm further out than they learn to
      one.hang({ pose: swung(0), clothes: lay.map((v, i) => (i % 3 === 2 ? v + 0.03 : v)) })
      one.pose(swung(0), 0, {}, slack)
      one.learn({ mean: lay, shapes: [], poses: [new Float32Array(BENDING.filter((i) => !/twist|ball|pelvis/.test(BONES[i])).length * 3)], weights: [new Float32Array(0), new Float32Array(0)] })
      for (let angle = 0; angle < 0.22; angle += 0.01) one.pose(swung(angle), 0, {}, slack)
      return one.moved.slice()
    })
    expect(near.reduce((most, v) => Math.max(most, v), 0)).toBeLessThan(0.02)
    expect(near.reduce((most, v, i) => Math.max(most, Math.abs(v - far[i])), 0)).toBeLessThan(slack)
  })
})
