// Numbers from outside the tables the generator is built on (docs/SOURCES.md), read off the built mesh.
import { beforeAll, describe, expect, it } from 'vitest'
import { createPerson } from '../person/person.ts'
import { buildHead, Region, type Head } from './head.ts'
import type { V3 } from './math.ts'

const PEOPLE = 40
const mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length
const heads = (sex: number, age: number) => Array.from({ length: PEOPLE }, (_, i) => buildHead(createPerson(i + 1, { sex, age })))

// Head frame, millimetres.
function points(head: Head, keep: (zone: number) => boolean): V3[] {
  const out: V3[] = []
  head.zone.forEach((zone, i) => {
    if (keep(zone)) out.push([0, 1, 2].map((k) => (head.positions[i * 3 + k] - head.origin[k]) * 1000) as V3)
  })
  return out
}

function earLength(head: Head): number {
  const ear = points(head, (z) => z === Region.ear).filter((p) => p[0] > 0)
  let best = 0
  for (const a of ear) for (const b of ear) best = Math.max(best, Math.hypot(a[1] - b[1], a[2] - b[2]))
  return best
}

// Columella to upper lip, on the midline profile, the angle at the nose base.
function nasolabialAngle(head: Head): number {
  const mid = points(head, () => true).filter((p) => Math.abs(p[0]) < 2.5 && p[2] > 0)
  const base = [0, 1, 2].map((k) => (head.landmarks.sn[k] - head.origin[k]) * 1000) as V3
  const lip = [0, 1, 2].map((k) => (head.landmarks.ls[k] - head.origin[k]) * 1000) as V3
  // Where the columella is 7 mm out from the nose base.
  const columella = mid.filter((p) => p[2] > base[2] + 2 && p[1] > base[1] - 4)
    .sort((a, b) => Math.abs(Math.hypot(a[1] - base[1], a[2] - base[2]) - 7) - Math.abs(Math.hypot(b[1] - base[1], b[2] - base[2]) - 7))[0]
  const u = [columella[2] - base[2], columella[1] - base[1]], v = [lip[2] - base[2], lip[1] - base[1]]
  return (Math.acos((u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v)) * 180) / Math.PI
}

// ANSUR II earlength by age group, millimetres: 17-24 and 45-59.
const ears = { women: [58.57, 61.45], men: [62.68, 67.13] }
// Turkish adults, columella-subnasale-labrale superius, degrees: mean and SD (PMC3606791).
const noseLip = { women: [108.4, 7.4], men: [105.7, 9.5] }

// Red of both lips, border to border on the midline, millimetres: Italian and Sudanese young adults (PMC8304677).
const lipHeight = { women: [15.8, 19.7], men: [15.2, 20.7] }

describe.each([['women', 0], ['men', 1]] as const)('%s against outside numbers', (name, sex) => {
  let young: Head[], middle: Head[], old: Head[]
  beforeAll(() => {
    ;[young, middle, old] = [21, 52, 74].map((age) => heads(sex, age))
  }, 60000)

  it('ears are as long as measured, and longer with age', () => {
    const got = [mean(young.map(earLength)), mean(middle.map(earLength))]
    got.forEach((v, i) => expect(Math.abs(v - ears[name][i]), `${v.toFixed(1)} mm, ANSUR ${ears[name][i]}`).toBeLessThan(3))
    expect(got[1] - got[0]).toBeGreaterThan(1.5)
  }, 60000)

  it('angle between nose and lip', () => {
    const got = mean(young.map(nasolabialAngle))
    const [table, sd] = noseLip[name]
    expect(Math.abs(got - table), `${got.toFixed(1)} degrees, table ${table}`).toBeLessThan(sd)
  })

  it('the red of the lips is as high as measured', () => {
    const got = mean(young.map((h) => (h.landmarks.ls[1] - h.landmarks.li[1]) * 1000))
    expect(got).toBeGreaterThan(lipHeight[name][0])
    expect(got).toBeLessThan(lipHeight[name][1])
  })

  // Direction from the literature, size of the margin our own.
  it('the red of the lips thins with age', () => {
    const red = (h: Head) => Math.abs(h.landmarks.ls[1] - h.landmarks.li[1])
    const share = mean(old.map(red)) / mean(young.map(red))
    expect(share).toBeGreaterThan(0.5)
    expect(share).toBeLessThan(0.82)
  })

  // Anatomy, not a table: the euryon sits on the parietal bone, well above the ear. No openly licensed height was found.
  it('the skull is widest well above the ears', () => {
    for (const head of young.slice(0, 12)) {
      const ear = points(head, (z) => z === Region.ear)
      const span = (k: number) => [Math.min(...ear.map((p) => p[k])) - 8, Math.max(...ear.map((p) => p[k])) + 8]
      const [low, high] = span(1), [back, front] = span(2)
      // Skull only: not the ear, nor the skin that runs up into it.
      const skull = points(head, (z) => z !== Region.ear).filter((p) => p[2] < 25 && p[2] > -80 && p[1] > -10 &&
        !(p[1] > low && p[1] < high && p[2] > back && p[2] < front))
      const top = Math.max(...skull.map((p) => p[1]))
      const widest = skull.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a))
      if (process.env.WIDEST) console.log(widest.map((c) => c.toFixed(0)).join(' '), 'top', top.toFixed(0), 'ear', low.toFixed(0), high.toFixed(0), back.toFixed(0), front.toFixed(0))
      const atEar = Math.max(...skull.filter((p) => Math.abs(p[1]) < 8).map((p) => Math.abs(p[0])))
      expect(widest[1] / top, 'height of the greatest breadth').toBeGreaterThan(0.35)
      expect(widest[1] / top).toBeLessThan(0.68)
      expect(Math.abs(widest[0]) / atEar, 'wider there than beside the ear').toBeGreaterThan(1.04)
    }
  })
})
