/** The learned body in clay and clothes: `npm run preview -- --subject tools/preview/subjects/learned.ts --pose squat`. */
import { readFileSync } from 'node:fs'
import { fold, readFolds } from '../../../src/body/folds.ts'
import type { Angles } from '../../../src/body/joints.ts'
import { forward, skin, skinMatrices, type Pose, type World } from '../../../src/body/pose.ts'
import { grounded, POSES } from '../../../src/body/poses.ts'
import { relax, relaxed } from '../../../src/body/relax.ts'
import { restJoints } from '../../../src/body/rig.ts'
import { bone } from '../../../src/body/skeleton.ts'
import { learnedSkin, MARK, readSkin } from '../../../src/body/skin.ts'
import { atEase } from '../../../src/life/ease.ts'
import type { JoinedPerson } from '../../../src/person/join.ts'
import { learnedMeasures } from '../../../src/person/learned.ts'
import { vertexNormals } from '../../../src/person/part.ts'
import type { Person } from '../../../src/person/person.ts'
import { solve } from '../../../src/person/solve.ts'
import { targets } from '../../../src/person/targets.ts'
import type { PreviewMesh } from '../raster.ts'
import type { Subject } from '../subject.ts'

const file = (name: string) => readFileSync(new URL(`../../../src/body/data/${name}`, import.meta.url))
export const DATA = await readSkin(file('person-2.bin')), FOLDS = await readFolds(file('folds-2.bin'))

export const figure = (person: Person) => figureIn(person)

/** With another skin than that of the body alone, as the page's own has the neck of its head. */
export function figureIn(person: Person, skinOf?: JoinedPerson) {
  const asked = targets(person), body = solve(person, asked), measures = learnedMeasures(person, asked, body), joined = skinOf ?? learnedSkin(DATA, body), rest = restJoints(measures)
  const live = new Float32Array(joined.positions.length), area = relaxed(joined.positions, joined.indices, rest, body.scale)
  const pose = (at: Pose, folds = true): { positions: Float32Array; world: World } => {
    const world = forward(rest, at)
    const matrices = skinMatrices(rest, world)
    if (folds) {
      fold(FOLDS, world, body.scale, live)
      relax(area, joined.positions, joined.skinIndex, joined.skinWeight, matrices, live)
    } else live.fill(0)
    return { positions: skin(joined.positions.map((v, i) => v + live[i]), joined.skinIndex, joined.skinWeight, matrices), world }
  }
  return { person, measures, joined, body, rest, pose, hold: (angles: Angles, folds = true) => pose(grounded(measures, angles), folds) }
}
export type Figure = ReturnType<typeof figure>

const CLAY = [0.52, 0.47, 0.43]
const COLORS: Record<number, number[]> = { [MARK.shirt]: [0.4, 0.42, 0.45], [MARK.shorts]: [0.09, 0.1, 0.13], [MARK.shoe]: [0.12, 0.115, 0.11], [MARK.sole]: [0.55, 0.54, 0.52], [MARK.nail]: [0.6, 0.5, 0.46] }

/** One mesh per colour with the normals of the whole skin, so a painted hem casts no edge. */
export function clay(positions: Float32Array): PreviewMesh[] {
  const normals = vertexNormals(positions, DATA.worn.indices), sets = new Map<number[], number[]>()
  DATA.worn.mark.forEach((k, t) => {
    if (k === MARK.hidden) return
    const color = COLORS[k] ?? CLAY
    if (!sets.has(color)) sets.set(color, [])
    sets.get(color)!.push(...DATA.worn.indices.subarray(t * 3, t * 3 + 3))
  })
  return [...sets].map(([color, own]) => ({ positions, normals, indices: Uint32Array.from(own), colors: Float32Array.from(positions, (_, i) => color[i % 3]), edges: new Uint32Array() }))
}

const FOCUS: Record<string, [bone: string, span: number, up: number]> = { hand: ['hand_l', 0.34, -0.06], shoe: ['ball_l', 0.38, 0.02], shoulder: ['upperarm_l', 0.6, -0.04], chest: ['spine_03', 0.8, 0], hips: ['pelvis', 0.8, 0], face: ['head', 0.45, 0.05] }

const subject: Subject = (person, { pose, focus, mode }) => {
  const f = figure(person), { positions, world } = f.hold(pose === 'stand' ? atEase(person) : POSES[pose], mode !== 'linear')
  if (focus) {
    const [name, span, up] = FOCUS[focus], p = world.position[bone(name)]
    return { meshes: clay(positions), frame: { target: [p[0], p[1] + up, p[2]], span } }
  }
  let low = Infinity, high = -Infinity
  for (let i = 1; i < positions.length; i += 3) (low = Math.min(low, positions[i])), (high = Math.max(high, positions[i]))
  return { meshes: clay(positions), frame: { target: [0, (low + high) / 2, 0], span: Math.max(person.height, high - low) * 1.06 } }
}
export default subject
