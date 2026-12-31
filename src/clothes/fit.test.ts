/** A skin offset alone copies the deltoid hollow. An abrupt ease over the
 * tongue of a shoe gives a straight trouser leg a flare. Check sections of
 * the actual cloth rather than the width of the bare limb. */
import { expect, test } from 'vitest'
import { bodies } from '../../tools/clothes/cases.ts'
import { base, cut, data, plan } from '../../tools/levels/people.ts'
import { shapeWhole } from '../person/whole.ts'
import { at } from './drape.ts'
import { legOpening } from './finish.ts'
import { patterns } from './middle.ts'
import { outfit } from './outfit.ts'

const design = patterns(data, cut)
function fit(id: number) {
  const { body, measures } = shapeWhole(data, base, plan, bodies[id])
  return outfit(design({ long: true, short: false, sock: undefined, shoe: 'trainer' }), body, measures)
}

function section(list: Uint32Array, height: (v: number) => number, reach: (v: number) => number) {
  let lo = Infinity, hi = -Infinity
  for (let j = 0; j < list.length; j++) {
    const a = list[j], b = list[j % 3 === 2 ? j - 2 : j + 1]
    const u = height(a), v = height(b)
    if (!(u <= 0 && v > 0 || u > 0 && v <= 0)) continue
    const r = (reach(a) * v - reach(b) * u) / (v - u)
    lo = Math.min(lo, r)
    hi = Math.max(hi, r)
  }
  return { outer: hi * 1000, width: (hi - lo) * 1000 }
}

test.each([13, 15, 8])('the sleeve on body %i hangs past the shoulder instead of pinching above the elbow', (id) => {
  const { shirt, rest } = fit(id), p = shirt.positions
  const s = rest[at('upperarm_l')], e = rest[at('lowerarm_l')], dx = e[0] - s[0], dy = e[1] - s[1], span = Math.hypot(dx, dy)
  const outer = Array.from({ length: 11 }, (_, i) => section(shirt.indices, (v) =>
    p[3 * v] > 0 && shirt.arm[v] > 0.5 ? ((p[3 * v] - s[0]) * dx + (p[3 * v + 1] - s[1]) * dy) / span ** 2 - (0.1 + 0.09 * i) : NaN,
  (v) => ((p[3 * v + 1] - s[1]) * dx - (p[3 * v] - s[0]) * dy) / span).outer)
  expect(outer.every(Number.isFinite)).toBe(true)
  expect(outer[10] - Math.min(...outer), outer.map(Math.round).join(' ')).toBeLessThan(10)
})

test('trousers stay straight from mid-calf to the padded shoe', () => {
  const worn = fit(14), p = legOpening(worn)(worn.trousers.positions.slice())
  const widths = [0.007, 0.12, 0.18, 0.24].map((above) => section(worn.worn,
    (v) => p[3 * v] > 0 ? p[3 * v + 1] - worn.ankle[0] - above : NaN, (v) => p[3 * v]).width)
  expect(widths[0] - Math.min(...widths), widths.map(Math.round).join(' ')).toBeLessThan(7)
})
