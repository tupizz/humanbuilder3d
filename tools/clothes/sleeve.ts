/** Front-view calipers across the sleeve in planes normal to the upper arm. */
import { at } from '../../src/clothes/drape.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, cut, data, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'

const design = patterns(data, cut)({ long: true, short: true, sock: undefined, shoe: 'plain' })
for (const [id, person] of bodies.entries()) {
  const { body, measures } = shapeWhole(data, base, plan, person)
  const { shirt, rest, neck } = outfit(design, body, measures), { positions: p, indices: list } = shirt
  const [s, e] = ['upperarm_l', 'lowerarm_l'].map((b) => rest[at(b)])
  const axis = e.map((v, k) => v - s[k]), span = Math.hypot(...axis), side = Math.hypot(axis[0], axis[1])
  const widths = Array.from({ length: 14 }, (_, i) => {
    let lo = Infinity, hi = -Infinity
    const plane = (v: number) => axis.reduce((sum, d, k) => sum + (p[v * 3 + k] - s[k]) * d, 0) / (span * span) - (i + 5) / 20
    for (let j = 0; j < shirt.outerIndices; j++) {
      const a = list[j], b = list[j % 3 === 2 ? j - 2 : j + 1]
      if (p[3 * a] < 0 || shirt.arm[a] < 0.5) continue
      const u = plane(a), v = plane(b)
      if (u * v > 0 || u === v) continue
      const q = (k: number) => p[3 * a + k] + (p[3 * b + k] - p[3 * a + k]) * u / (u - v) - s[k]
      const distance = (axis[0] * q(1) - axis[1] * q(0)) / side
      lo = Math.min(lo, distance)
      hi = Math.max(hi, distance)
    }
    return Math.round((hi - lo) * 1000)
  })
  console.log(id, widths.join(' '), 'max increase after 40%', Math.max(...widths.slice(3).map((n, i) => n - Math.min(...widths.slice(3, 4 + i)))))
  if (process.env.NECK && id >= 12) console.log(['neck_01','neck_02','head'].map(b => rest[at(b)]?.map(n=>Math.round(n*1000))), 'collar', [0,1,2].map(k=>{const col=neck.map(v=>p[v*3+k]*1000);return [Math.round(Math.min(...col)),Math.round(Math.max(...col))]}))
}
