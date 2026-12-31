// What is seen of a mouth that opens: teeth between the lips, and nothing of the inside anywhere else.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createPerson } from '../../person/person.ts'
import { opened, through, worst } from '../../../tools/faces/through.ts'
import { expressionOf, MOODS, type MoodName } from '../moods.ts'
import { poser, prepareBase, type Built } from './face.ts'
import { unpack } from './file.ts'
import { fitMouth, jawMoves, together } from './mouth.ts'

const base = prepareBase(await unpack(readFileSync(new URL('../data/head-1.bin', import.meta.url)))), jaw = jawMoves(base), place = new Map([...base.surfaces.skin.vertices].map((v, i) => [v, i]))
const names = Object.keys(MOODS) as MoodName[]
/** Two of them went through their cheeks by square centimetres, one has small jaws and one large ones, and the upper teeth of the last lay half in the lower lip. */
const WHO = [[412976, 0, 25], [892134, 1, 45], [933054, 0, 80], [185, 0, 82], [37, 1, 70], [259, 0, 35], [1517, 0, 70]] as const
const person = ([seed, sex, age]: (typeof WHO)[number]) => { const make = poser(base, createPerson(seed, { sex, age })), rest = make(), mouth = fitMouth(base, rest); return { make, rest, mouth, face: (e = {} as Record<string, number>) => opened(make(e), mouth, jaw, e.jaw_drop) } }
const people = new Map(WHO.map((who) => [who[0], person(who)]))
/** Square millimetres: nobody sees less from as near as a mirror. */
const SEEN = 0.5
/** Millimetres between the inner edges of the lips, in the middle. */
const gap = ({ head: { positions: p } }: Built) => { const { marks, markWeights: w } = base.tables, y = (m: number) => [0, 1, 2].reduce((sum, j) => sum + w.data[m * 3 + j] * p[place.get(marks.data[m * 3 + j])! * 3 + 1], 0); return (y(62) - y(66)) * 1000 }

describe.each(WHO)('seed %i', (seed) => {
  const { make, rest, mouth, face } = people.get(seed)!
  it.each(names)('%s: no tooth, no gum and no lining comes through the skin', (name) => {
    for (const amount of [0.5, 1]) expect(worst(through(face(expressionOf(name, amount)))).area, `${amount}`).toBeLessThan(SEEN)
  })
  it('nor in two strong expressions at once', () => {
    for (const [a, b] of [['laugh', 'doubt'], ['grin', 'worry'], ['grin', 'doubt'], ['grin', 'attention'], ['laugh', 'tired']] as const) expect(worst(through(face(together(expressionOf(a), expressionOf(b))))).area, `${a} and ${b}`).toBeLessThan(SEEN)
  })
  it('at rest nothing of it is to be seen', () => expect(worst(through(face())).area).toBe(0))
  it('the upper canine ends level with the front teeth', () => {
    const { positions: p } = mouth.parts.upper, end = (from: number, to: number) => { let low = Infinity; for (let i = 0; i < p.length; i += 3) { const x = Math.abs(p[i]) * 1000; if (x > from && x < to && p[i + 2] > rest.head.landmarks.sto[2] - 0.03) low = Math.min(low, p[i + 1]) } return low * 1000 }
    // the first incisor lies in the 8 mm beside the middle; the canine reaches from 13 to 20
    expect(end(0, 8) - end(13, 20)).toBeLessThan(1)
  })
  it('the gum closes around each tooth', () => {
    const { positions: g, indices } = mouth.parts.gums, edges = new Map<number, number>(), front = rest.head.landmarks.sto[2] - 0.03
    for (let t = 0; t < indices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = Math.min(indices[t + a], indices[t + b]) * 65536 + Math.max(indices[t + a], indices[t + b]); edges.set(p, (edges.get(p) ?? 0) + 1) }
    const teeth = [...mouth.parts.upper.positions, ...mouth.parts.lower.positions], away: number[] = []
    for (const v of new Set([...edges].flatMap(([p, n]) => (n === 1 ? [Math.floor(p / 65536), p % 65536] : [])))) if (g[v * 3 + 2] > front) {
      let least = Infinity
      for (let i = 0; i < teeth.length; i += 3) least = Math.min(least, Math.hypot(teeth[i] - g[v * 3], teeth[i + 1] - g[v * 3 + 1], teeth[i + 2] - g[v * 3 + 2]) * 1000)
      // the far edge of the gum, where it runs into the cheek, has no tooth
      if (least < 3) away.push(least)
    }
    expect(away.length).toBeGreaterThan(100)
    // half a tenth of a millimetre more than the depth to which its edge goes into the tooth
    expect(Math.max(...away)).toBeLessThan(0.25)
  })
  it('teeth stay in one row: they give way together', () => {
    // three millimetres are half a tooth
    const was = rest.parts.lower.positions, span = (p: Float32Array) => { let wide = 0; for (let i = 0; i < p.length; i += 3) wide = Math.max(wide, p[i]); return wide * 1000 }
    expect(span(was) - span(mouth.parts.lower.positions)).toBeLessThan(4)
  })
  it('attention parts the lips, and they stay shut where nobody opens the mouth', () => {
    expect(gap(make(expressionOf('attention'))) - gap(rest)).toBeGreaterThan(1.8)
    for (const name of ['calm', 'smile', 'doubt', 'worry', 'tired'] as const) expect(gap(make(expressionOf(name))) - gap(rest), name).toBeLessThan(0.7)
  })
  it('a laugh shows lower teeth', () => {
    const { head, parts } = face(expressionOf('laugh')), lip = head.landmarks, { marks, markWeights: w } = base.tables, edge = [0, 1, 2].reduce((sum, j) => sum + w.data[66 * 3 + j] * head.positions[place.get(marks.data[66 * 3 + j])! * 3 + 1], 0)
    let top = -Infinity
    for (let i = 0; i < parts.lower.positions.length; i += 3) if (Math.abs(parts.lower.positions[i]) < 0.008 && parts.lower.positions[i + 2] > lip.sto[2] - 0.03) top = Math.max(top, parts.lower.positions[i + 1])
    expect((top - edge) * 1000).toBeGreaterThan(1)
  })
})
