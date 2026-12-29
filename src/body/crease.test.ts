import { describe, expect, test } from 'vitest'
import { figure, FOLDS } from '../../tools/preview/subjects/learned.ts'
import { fromQuery } from '../person/url.ts'
import { fold } from './folds.ts'
import { forward, skinMatrices } from './pose.ts'
import { grounded } from './poses.ts'
import { relax, relaxed } from './relax.ts'
import { bone, BONES } from './skeleton.ts'

const d = Math.PI / 180
const PEOPLE = { shorts: 's=7', lean: 's=1&sx=1&a=28&h=1.78&f=0.1&m=21', muscular: 's=15&sx=1&a=35&h=1.74&f=0.13&m=24', heavy: 's=1&sx=1&a=45&h=1.72&f=0.38&m=22', old: 's=7&sx=1&a=78&h=1.70&f=0.24&m=18', 'lean woman': 's=4&sx=0&a=25&h=1.68&f=0.18&m=15.5', 'heavy woman': 's=16&sx=0&a=50&h=1.62&f=0.44&m=18.5', 'woman of 75': 's=1&sx=0&a=75&h=1.6&f=0.33' }

/** Both knees bent this far, with and without what keeps thigh and calf apart. */
function knees(query: string) {
  const { joined, measures, rest, body, pose } = figure(fromQuery(query)), { positions, indices, skinIndex, skinWeight } = joined, area = relaxed(positions, indices, rest, body.scale)
  const bend = (deg: number) => {
    const part = { leg: { flex: (deg / 2) * d, knee: deg * d } }, held = grounded(measures, { l: part, r: part }), world = forward(rest, held), matrices = skinMatrices(rest, world)
    const plain = fold(FOLDS, world, body.scale, new Float32Array(positions.length)), kept = plain.slice()
    relax({ ...area, knees: [] }, positions, skinIndex, skinWeight, matrices, plain)
    relax(area, positions, skinIndex, skinWeight, matrices, kept)
    return { world, plain, kept, skin: pose(held).positions }
  }
  /** how far the skin of the inner side behind the knee goes past the middle between thigh and calf, metres */
  const past = ({ world, skin }: ReturnType<typeof bend>, side: 'l' | 'r') => {
    const at = (name: string) => world.position[bone(`${name}_${side}`)], sub = (a: number[], b: number[]) => a.map((c, k) => c - b[k]), unit = (a: number[]) => a.map((c) => c / Math.hypot(...a)), dot = (a: number[], b: number[]) => a.reduce((s, c, k) => s + c * b[k], 0)
    const knee = at('calf'), up = unit(sub(at('thigh'), knee)), down = unit(sub(at('foot'), knee)), across = unit(sub(up, down)), back = unit(up.map((c, k) => c + down[k])), joint = rest[bone(`calf_${side}`)]
    let worst = 0
    for (let v = 0; v < skin.length / 3; v++) {
      const from = sub([...skin.subarray(v * 3, v * 3 + 3)], knee), deep = dot(from, back) / body.scale, inner = ((joint[0] - positions[v * 3]) * Math.sign(joint[0])) / body.scale
      // not the other leg
      if (positions[v * 3] * joint[0] < 0 || deep < 0.025 || deep > 0.12 || inner < 0.025 || Math.hypot(...from) > 0.16) continue
      const share = [0, 1, 2, 3].reduce((s, k) => s + (BONES[skinIndex[v * 4 + k]].startsWith('calf') ? skinWeight[v * 4 + k] : 0), 0)
      if (share > 0.35 && share < 0.65) continue
      worst = Math.max(worst, dot(from, across) * (share > 0.5 ? 1 : -1))
    }
    return worst
  }
  return { bend, past, positions, rest, scale: body.scale }
}

describe('thigh and calf on the inner side of a bent knee', () => {
  test.each(Object.entries(PEOPLE))('%s', (_, query) => {
    const { bend, past, positions, rest, scale } = knees(query)
    for (const deg of [0, 30, 60, 90, 100]) {
      const { plain, kept } = bend(deg)
      expect(kept, `${deg}`).toEqual(plain)
    }
    // the library bends a knee as far as 131, lifting a box with both hands
    for (const deg of [131, 141]) for (const side of ['l', 'r'] as const) expect(past(bend(deg), side), `${deg} ${side}`).toBeLessThan(0.002)
    // the kneecap and the shin keep their shape
    for (const deg of [115, 128, 141]) {
      const { plain, kept } = bend(deg), joint = rest[bone('calf_l')]
      let ahead = 0
      for (let i = 0; i < kept.length; i++) if (kept[i] !== plain[i] && positions[i - (i % 3) + 2] > joint[2] + 0.03 * scale) ahead++
      expect(ahead, `${deg}`).toBe(0)
    }
  })

  test('comes without a jump', () => {
    const { bend } = knees(PEOPLE.shorts)
    let last = bend(99).skin, before = bend(98).skin
    for (let deg = 100; deg <= 141; deg++) {
      const { skin } = bend(deg)
      // two degrees one after the other: no place starts or stops by more than 3 mm
      for (let i = 0; i < skin.length; i += 3) expect(Math.hypot(...[0, 1, 2].map((k) => skin[i + k] - 2 * last[i + k] + before[i + k]))).toBeLessThan(0.003)
      ;[before, last] = [last, skin]
    }
  })
})
