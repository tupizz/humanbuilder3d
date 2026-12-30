/**
 * What holds a box on a shoulder up. Two things under it, the shoulder and a palm, and from above its middle has to be between them, or it turns over.
 * What could go wrong: both on the same side of the middle; a box that hangs in the air beside the head; one that goes into the head; one so narrow or so
 * wide that one of these cannot be avoided and that is taken all the same; all of it right for who stands and wrong for who walks; right from the floor and
 * wrong from the belly. All measured on the skin, for the narrowest and the widest box each of them takes.
 */
import { describe, expect, test } from 'vitest'
import { bone, BONES } from '../../body/skeleton.ts'
import { measure } from '../../person/measure.ts'
import { createPerson, type PersonPatch } from '../../person/person.ts'
import type { Vec3 } from '../../person/vec.ts'
import { figure } from '../../../tools/preview/subjects/learned.ts'
import { known } from '../analyse.ts'
import type { Frame } from '../mover.ts'
import { FIVE } from '../scenarios.ts'
import { createRig } from '../solver.ts'
import type { Thing } from './acting.ts'
import { drawOf } from './gait.ts'
import { People } from './people.ts'

const FPS = 60, SKIN = 240_000, HIGH = 0.24, LONG = 0.32
const HAND = BONES.map((b) => /^(hand|thumb|index|middle|ring|pinky)_.*r$/.test(b))
const make = (name: string) => { const own = createPerson(1, FIVE[name as keyof typeof FIVE] as PersonPatch), rig = createRig(measure(own)); return { own, rig, m: new People(rig, own, known, drawOf(1)) } }
const box = (deep: number, mass: number): Thing => ({ size: [LONG, HIGH, deep], mass, at: [0, 0, 0], yaw: 0, roll: 0 })
const takes = (name: string, deep: number, mass: number) => { const { m } = make(name); m.advance(1 / FPS); try { m.prepare('lift', box(deep, mass), 'r'); return true } catch { return false } }
/** the narrowest and the widest they take, to the centimetre */
const found = new Map<string, readonly [number, number]>()
const ends = (name: string, mass: number) => {
  const key = `${name} ${mass}`, had = found.get(key)
  if (had) return had
  let a = 0.06, b = 0.9
  while (!takes(name, a, mass)) a += 0.01
  while (!takes(name, b, mass)) b -= 0.02
  const out = [a, b] as const
  found.set(key, out)
  return out
}

/** across the body from the near side of the box, metres: the skin of head and neck, where the shoulder has it and where the hand has it, each part of the skin as much as it is pressed */
function under(fig: ReturnType<typeof figure>, f: Frame, b: Thing) {
  const p = fig.pose(f.pose).positions, c = Math.cos(b.yaw), s = Math.sin(b.yaw), neck = f.world.position[bone('neck_01')], { skinIndex, skinWeight } = fig.joined, [w, h, d] = b.size
  const g = (neck[0] - b.at[0]) * s + (neck[2] - b.at[2]) * c > 0 ? -1 : 1, on = { shoulder: [0, 0], hand: [0, 0] }
  let head = Infinity
  for (let v = 0; v < p.length; v += 3) {
    const v3 = [p[v], p[v + 1], p[v + 2]] as Vec3, [X, Y, Z] = v3.map((n, k) => n - b.at[k]), x = X * c - Z * s, y = Y + h / 2, z = g * (X * s + Z * c) + d / 2, w4 = [0, 1, 2, 3].map((k) => skinWeight[(v / 3) * 4 + k]), own = HAND[skinIndex[(v / 3) * 4 + w4.indexOf(Math.max(...w4))]]
    if (!own && Math.abs(x) < w / 2 && y > 0.03 && y < h && z < d / 2) head = Math.min(head, -z)
    if (Math.abs(x) < w / 2 + 0.01 && z > 0 && z < d && y > -0.006 && y < 0.05) { const k = on[own ? 'hand' : 'shoulder']; k[0] += y + 0.006; k[1] += (y + 0.006) * z }
  }
  return { head, shoulder: on.shoulder[1] / on.shoulder[0], hand: on.hand[1] / on.hand[0], middle: d / 2 }
}

describe.each(['man', 'small', 'tall', 'old'])('%s', (name) => {
  let skin: ReturnType<typeof figure> | undefined
  test.each([['the floor', 2], ['the floor', 14], ['the belly', 2], ['the belly', 14]] as const)('from %s, %d kg: shoulder and palm have the middle of the box between them, and it lies against the head', (from, mass) => {
    for (const deep of ends(name, mass)) {
      const own = make(name), { m } = own, fig = (skin ??= figure(own.own)), thing = box(deep, mass), go = (n: number) => { let f!: Frame; for (let i = 0; i < n * FPS; i++) f = m.advance(1 / FPS); return f }
      go(1 / FPS)
      m.prepare('lift', thing, from === 'the floor' ? 'r' : undefined)
      m.act()
      if (from === 'the belly') { go(9); m.asks('lift', thing, 'r') }
      const seen = [under(fig, go(12), thing)]
      m.command({ action: 'walk' })
      go(3)
      for (let i = 0; i < 4; i++) seen.push(under(fig, go(0.3), thing))
      for (const k of seen) {
        const said = `${Math.round(deep * 100)} cm: ${JSON.stringify(k)}`
        expect(k.middle - k.shoulder, said).toBeGreaterThan(0.02)
        expect(k.hand - k.middle, said).toBeGreaterThan(0.02)
        expect(k.head, said).toBeLessThan(0.02)
        expect(k.head, said).toBeGreaterThan(-0.012)
      }
    }
  }, SKIN)
  test('what is too narrow or too wide for that is refused, and the answer says how much would do', () => {
    for (const [deep, says] of [[0.1, /narrow.*from \d+ cm/], [0.6, /wide.*up to \d+ cm/]] as const) {
      const { m } = make(name)
      m.advance(1 / FPS)
      expect(() => m.prepare('lift', box(deep, 2), 'r')).toThrow(says)
      const most = Number(/(\d+) cm$/.exec((() => { try { m.prepare('lift', box(deep, 2), 'r'); return '' } catch (e) { return (e as Error).message } })())![1]) / 100
      expect(takes(name, most, 2)).toBe(true)
    }
  })
})
