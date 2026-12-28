/** Forearms and hands against trunk and thighs, on the skin itself: a model of the body would miss what it leaves out. */
import { expect, test } from 'vitest'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { BONES, bone } from '../../body/skeleton.ts'
import { createPerson } from '../../human/fields.ts'
import type { Vec3 } from '../../person/vec.ts'
import { known } from '../analyse.ts'
import { createRig } from '../solver.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'

const WHO = [[1, 30, 1.78, 74, 'male'], [12, 25, 1.5, 47, 'female'], [3, 68, 1.6, 68, 'female'], [14, 45, 1.72, 104, 'male'], [8, 75, 1.7, 72, 'male']] as const
const FINGERS = /^(lowerarm|hand|thumb|index|middle|ring|pinky).*_([lr])$/, CELL = 0.03, WAYS = 24

/** which part a point of the skin belongs to: 1 and 2 are forearm and hand, 3 the trunk, 4 and 5 the thighs */
const partOf = (name: string) => { const arm = FINGERS.exec(name); return arm ? (arm[2] === 'l' ? 1 : 2) : /^(pelvis|spine)/.test(name) ? 3 : name === 'thigh_l' ? 4 : name === 'thigh_r' ? 5 : 0 }

/** the deepest point of forearms and hands inside the outline of trunk and thighs, metres */
function inside(P: Float32Array, own: Uint8Array, at: (name: string) => Vec3): number {
  let most = 0
  for (const [part, a, b] of [[3, at('pelvis'), at('spine_03')], [4, at('thigh_l'), at('calf_l')], [5, at('thigh_r'), at('calf_r')]] as const) {
    const d = b.map((v, k) => v - a[k]), long = Math.hypot(...d), [ux, uy, uz] = d.map((v) => v / long), n = Math.hypot(1 - ux * ux, ux * uy, ux * uz), x = [(1 - ux * ux) / n, (-ux * uy) / n, (-ux * uz) / n], y = [uy * x[2] - uz * x[1], uz * x[0] - ux * x[2], ux * x[1] - uy * x[0]]
    const lie = (v: number) => {
      const p = [P[3 * v] - a[0], P[3 * v + 1] - a[1], P[3 * v + 2] - a[2]], h = p[0] * ux + p[1] * uy + p[2] * uz, s = p[0] * x[0] + p[1] * x[1] + p[2] * x[2], t = p[0] * y[0] + p[1] * y[1] + p[2] * y[2]
      return { row: Math.floor(h / CELL) * WAYS + Math.floor(((Math.atan2(t, s) / (2 * Math.PI) + 1) % 1) * WAYS), r: Math.hypot(s, t), u: h / long }
    }
    const outline = new Map<number, number>()
    for (let v = 0; v < own.length; v++) if (own[v] === part) { const { row, r } = lie(v); outline.set(row, Math.max(outline.get(row) ?? 0, r)) }
    for (let v = 0; v < own.length; v += 3) if (own[v] === 1 || own[v] === 2) {
      const { row, r, u } = lie(v)
      if (u > (part === 3 ? -0.3 : 0.1) && u < 1) most = Math.max(most, (outline.get(row) ?? 0) - r)
    }
  }
  return most
}

test.each(WHO)('person %i, %i years, %d m, %d kg: hands and forearms stay out of the body, walking, running, between the two and stopping', (seed, age, height, weight, sex) => {
  const person = createPerson({ seed, age, height, weight, sex }), f = figure(person), m = new People(createRig(f.measures), person, known, drawOf(seed)), own = Uint8Array.from({ length: f.joined.positions.length / 3 }, (_, v) => {
    const w = [0, 1, 2, 3].map((k) => f.joined.skinWeight[4 * v + k])
    return partOf(BONES[f.joined.skinIndex[4 * v + w.indexOf(Math.max(...w))]])
  })
  const deep: Record<string, number> = {}
  for (let i = 0; i < 7.6 * 60; i++) {
    if (i === 18) m.command({ action: 'walk' })
    if (i === 156) m.command({ action: 'run' })
    if (i === 348) m.command({ action: 'stop' })
    const g = m.advance(1 / 60), name = i < 156 ? 'walk' : i < 250 ? 'into the run' : i < 348 ? 'run' : 'stop'
    if (i < 60 || i % 4) continue
    const { positions, world } = f.pose(g.pose)
    deep[name] = Math.max(deep[name] ?? 0, inside(positions, own, (n) => world.position[bone(n)]))
  }
  // skin gives by a few millimetres where it is touched
  for (const [name, by] of Object.entries(deep)) expect.soft(by, name).toBeLessThan(0.012)
}, 60_000)
