/** People as the levels are worked out and judged on: each surface at rest and in a pose, everything welded into one net. */
import { readFileSync } from 'node:fs'
import { localRotations } from '../../src/body/joints.ts'
import { forward, skin, skinMatrices, type Pose } from '../../src/body/pose.ts'
import { restJoints } from '../../src/body/rig.ts'
import { here } from '../../src/motion/analyse.ts'
import { MARK, readSkin } from '../../src/body/skin.ts'
import { readFolds } from '../../src/body/folds.ts'
import { lying } from '../../src/clothes/moves.ts'
import { usual } from '../../src/clothes/usual.ts'
import { middleCut } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { prepareBase } from '../../src/head/base/face.ts'
import { unpack } from '../../src/head/base/file.ts'
import type { Sheet } from '../../src/levels/thin.ts'
import { refineNeck } from '../../src/person/band.ts'
import { planNeck } from '../../src/person/join.ts'
import type { Person } from '../../src/person/person.ts'
import { shapeWhole } from '../../src/person/whole.ts'

const file = (path: string) => readFileSync(new URL(`../../src/${path}`, import.meta.url))
export const data = await readSkin(file('body/data/person-2.bin')), base = prepareBase(await unpack(file('head/data/head-1.bin'))), folds = await readFolds(file('body/data/folds-2.bin'))
export const plan = refineNeck(planNeck(await unpack(file('person/data/neck-1.bin')), base.surfaces.skin, data), data), mark = data.worn.mark
export const cut = middleCut(data)

export interface Worn { positions: Float32Array; indices: Uint32Array; skinIndex: ArrayLike<number>; skinWeight: ArrayLike<number> }
/** What is drawn of a person, surface by surface. */
export function sheets(person: Person) {
  const shape = shapeWhole(data, base, plan, person), clothes = outfit(cut, shape.body, shape.measures), rest = restJoints(shape.measures)
  const seen = (_: number, i: number) => { const t = (i / 3) | 0; return !plan.hidden[t] && !clothes.hidden[t] && mark[t] !== MARK.hidden }
  const all: Record<Sheet, Worn> = {
    body: { ...shape.body, indices: shape.body.indices.filter(seen) },
    head: { positions: shape.worn.positions, indices: plan.indices.filter((_, i) => { const t = plan.of[(i / 3) | 0]; return !(t >= 0 && clothes.hidden[t]) }), skinIndex: plan.skinIndex, skinWeight: plan.skinWeight },
    shirt: { ...clothes.shirt, positions: Float32Array.from(clothes.shirt.positions) },
    trousers: { ...clothes.trousers, positions: Float32Array.from(clothes.trousers.positions), indices: clothes.worn },
  }
  const moved = (pose: Pose): Record<Sheet, Float32Array> => {
    const matrices = skinMatrices(rest, forward(rest, pose))
    return Object.fromEntries(Object.entries(all).map(([name, s]) => [name, skin(s.positions, s.skinIndex as Uint16Array, s.skinWeight as Float32Array, matrices)])) as Record<Sheet, Float32Array>
  }
  /** in a pose with the clothes fitted to it, as the page wears them */
  const worn = (pose: Pose): Record<Sheet, Float32Array> => {
    const cloth = lying(clothes, shape.body, shape.measures, folds, shape.scale)(pose), first = clothes.shirt.positions.length, matrices = skinMatrices(rest, forward(rest, pose)), out = moved(pose)
    for (const [name, p] of [['shirt', cloth.subarray(0, first)], ['trousers', cloth.subarray(first)]] as const) out[name] = skin(p, all[name].skinIndex as Uint16Array, all[name].skinWeight as Float32Array, matrices)
    return out
  }
  return { person, shape, clothes, worn, all, moved, standing: () => worn(usual(shape.measures, person, here, [[1, { action: 'stop' }]])[0]), bent: () => { const limb = (s: number) => ({ arm: { elbow: 1.5, abd: 0.4, flex: 0.5 * s }, leg: { flex: 0.7, knee: 1.2, abd: 0.1 } }); return moved({ rotations: localRotations(shape.measures, { l: limb(1), r: limb(-1), spine: { flex: 0.2 } }), translation: [0, 0, 0] }) } }
}
