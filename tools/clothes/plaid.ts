/** Run after review.ts plaid-top. Check the ink in the photo and follow
 * the same colour bands by arc length over the shoulders of body 13. */
import { execFileSync } from 'node:child_process'
import { forward } from '../../src/body/pose.ts'
import { grounded, POSES } from '../../src/body/poses.ts'
import { at } from '../../src/clothes/drape.ts'
import { grainOf, shoulderCourse, sleeves } from '../../src/clothes/grain.ts'
import { patterns } from '../../src/clothes/middle.ts'
import { outfit } from '../../src/clothes/outfit.ts'
import { shapeWhole } from '../../src/person/whole.ts'
import { base, cut, data, plan } from '../levels/people.ts'
import { bodies } from './cases.ts'

const { body, measures } = shapeWhole(data, base, plan, bodies[13])
const { shirt: g, rest } = outfit(patterns(data, cut)({ short: false, long: true, shoe: 'plain', sock: undefined }), body, measures)
const shoulder = rest[at('upperarm_l')], p = g.positions
// At rest the sleeve cut uses the flat pattern. Its boundary need not
// coincide with the weights of the bones that move the cloth.
const grain = grainOf(g, rest, true, false)
sleeves(g, rest, grain)(p, forward(rest, grounded(measures, POSES.stand)))
const height = (v: number) => shoulderCourse(p[3 * v + 1], p[3 * v + 2], shoulder)

function shoulderRun(x: number) {
  const points = []
  for (let i = 0; i < g.outerIndices; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = g.indices[i + k], b = g.indices[i + (k + 1) % 3]
      if (p[3 * a] > x || p[3 * b] <= x || g.band[a] || g.band[b]) continue
      const t = (x - p[3 * a]) / (p[3 * b] - p[3 * a])
      const between = (a: number, b: number) => (1 - t) * a + t * b
      const y = between(p[3 * a + 1], p[3 * b + 1])
      if (y < shoulder[1] - 0.025 || between(grain[4 * a + 2], grain[4 * b + 2]) >= 0.5) continue
      points.push({ y, z: between(p[3 * a + 2], p[3 * b + 2]), v: between(height(a), height(b)) })
    }
  }
  points.sort((a, b) => a.z - b.z)
  // The light stripe covers 32% of a repeat. A thin line follows 16 mm away.
  const phase = (v: number) => Math.abs(v / 0.061 - Math.round(v / 0.061))
  let longest = 0, length = 0, previous = -1, total = 0
  for (let j = 1; j < points.length; j++) {
    const a = points[j - 1], b = points[j], d = 1000 * Math.hypot(a.z - b.z, a.y - b.y)
    const count = Math.ceil(d * 4)
    for (let i = 0; i < count; i++) {
      const v = a.v + (b.v - a.v) * (i + 0.5) / count
      const tone = phase(v) <= 0.16 ? 1 : phase(v + 0.016) <= 0.023 ? 2 : 0
      length = (tone === previous ? length : 0) + d / count
      longest = Math.max(longest, length)
      previous = tone
    }
    total += d
  }
  if (total < 140) throw new Error('Incomplete shoulder section')
  return longest
}

export const runs = Array.from({ length: 9 }, (_, i) => 0.1 + 0.005 * i).flatMap((x) => [shoulderRun(x), shoulderRun(-x)])

if (import.meta.main) {
  const file = process.argv[2] ?? 'out/pr/plaid-top-0.png'
  const image = execFileSync('ffmpeg', ['-loglevel', 'error', '-threads', '1', '-i', file, '-f', 'rawvideo', '-threads', '1', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2e6 })
  if (image.length !== 670 * 700 * 3) throw new Error('Use the 670 by 700 studio photo')
  // Column pitch between adjacent broad vertical stripes. Remove rows that
  // run along a horizontal stripe and ignore the thin accent lines.
  function pitch(start: number) {
    const values = []
    for (let y = start; y < start + 40; y++) {
      const centers = []
      let width = 0
      for (let x = 241; x < 430; x++) {
        const i = (670 * y + x) * 3
        if (image[i] > 0.69 * image[i + 1]) width++
        else {
          if (width >= 6 && width < 26) centers.push(x - width / 2)
          width = 0
        }
      }
      const center = centers.findIndex((v) => Math.abs(v - 335) <= 3)
      if (center > 0 && center < centers.length - 1) values.push((centers[center + 1] - centers[center - 1]) / 2)
    }
    if (values.length < 5) throw new Error('Missing plaid columns')
    return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
  }
  const neck = pitch(175), pit = pitch(289), ratio = neck / pit, span = Math.max(...runs)
  console.log({ neck, pit, ratio, span, repeats: span / 61 })
  if (ratio < 0.8 || span > 91.5) process.exitCode = 1
}
