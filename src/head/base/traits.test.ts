// A control of the face moves what it names and nothing else, on anybody, and a face that moves keeps working.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createPerson, type Person, type PersonPatch } from '../../person/person.ts'
import { FACE_TRAITS, restTraits, withTraits, type TraitsPatch } from '../../person/traits.ts'
import type { V3 } from '../math.ts'
import { expressionOf } from '../moods.ts'
import { LIDS, poser, prepareBase, type Built, type Expression } from './face.ts'
import { unpack } from './file.ts'

const base = prepareBase(await unpack(readFileSync(new URL('../data/head-2.bin', import.meta.url))))
const PEOPLE: [number, PersonPatch][] = [[11, { sex: 0, age: 24 }], [12, { sex: 1, age: 45 }], [13, { sex: 0, age: 71 }], [14, { sex: 1, age: 85 }]]
const like = (seed: number, patch: PersonPatch, traits?: TraitsPatch): Person => createPerson(seed, { ...patch, ...(traits && { traits: withTraits(restTraits(0), traits) }) })
const build = (seed: number, patch: PersonPatch, traits?: TraitsPatch, move?: Expression) => poser(base, like(seed, patch, traits))(move)
const mm = (a: V3, b: V3) => 1000 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const moved = (a: Built, b: Built, name: string) => b.head.landmarks[name].map((v, k) => 1000 * (v - a.head.landmarks[name][k])) as V3

/** What each control is for, at one standard deviation: a landmark and how many millimetres it goes along x, y or z at the least; and the landmarks that have to stay. */
const ABOUT: Record<Exclude<(typeof FACE_TRAITS)[number], 'width' | 'cheeks' | 'eyes'>, { goes: [string, 0 | 1 | 2, number][]; stays: string }> = {
  jaw: { goes: [['go', 0, 1]], stays: 'n prn sn al en ex ch li ls sto gn pg b0 b2 b4 tr t' },
  forehead: { goes: [['g', 2, 1]], stays: 'prn sn al en ex ch li ls sto gn pg go tr t' },
  noseWidth: { goes: [['al', 0, 1]], stays: 'n prn sn en ex ch li ls sto gn pg go b0 b2 b4 tr t' },
  noseProfile: { goes: [['prn', 2, 1]], stays: 'en ex ch li ls sto gn pg go b2 b4 tr t' },
  mouth: { goes: [['ch', 0, 1]], stays: 'n prn sn al en ex ls sto gn pg go b0 b2 b4 tr t' },
  brows: { goes: [['b0', 1, 1], ['b2', 1, 1]], stays: 'n prn sn al en ex ch li ls sto gn pg go tr t' },
  browArch: { goes: [['b3', 1, 1]], stays: 'n prn sn al en ex ch li ls sto gn pg go tr t' },
  eyeSpacing: { goes: [['en', 0, 1], ['ex', 0, 1]], stays: 'n prn sn al ch li ls sto gn pg go tr t' },
  noseBridge: { goes: [['n', 2, 0.7]], stays: 'prn sn al en ex ch li ls sto gn pg go b2 b4 tr t' },
  noseTip: { goes: [['prn', 1, 1]], stays: 'n al en ex ch li ls sto gn pg go b0 b2 b4 tr t' },
  lips: { goes: [['ls', 2, 0.7], ['li', 2, 0.7]], stays: 'n prn al en ex ch gn go b0 b2 b4 tr t' },
  chin: { goes: [['gn', 2, 1]], stays: 'n prn sn al en ex ch ls sto go b0 b2 b4 tr t' },
}
const ENDS = [-2.5, 2.5]

/** mm2 of the triangles that face away from a neighbour and did not in another build: a crease that went over. What is smaller than a hair is wide is no crease. */
const folded = (a: Built, b: Built, above = -Infinity) => {
  const I = a.head.indices, V = base.surfaces.skin.vertices, first = new Map<number, number>()
  const way = ({ head: { positions: P } }: Built, t: number) => {
    const [i, j, l] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((k) => P[j + k] - P[i + k]), w = [0, 1, 2].map((k) => P[l + k] - P[i + k])
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  }
  const size = (n: number[]) => Math.hypot(...n) * 5e5, apart = (m: number[], n: number[]) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0
  let area = 0
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) {
    const [p, q] = [V[I[t + k]], V[I[t + ((k + 1) % 3)]]], key = Math.min(p, q) * 1e6 + Math.max(p, q), s = first.get(key)
    if (s === undefined) { first.set(key, t); continue }
    const [m, n] = [way(b, s), way(b, t)], least = Math.min(size(m), size(n))
    if (least > 0.05 && apart(m, n) && !apart(way(a, s), way(a, t)) && b.head.positions[I[t] * 3 + 1] > above) area += least
  }
  return area
}

describe.each(PEOPLE)('seed %i', (seed, patch) => {
  const plain = build(seed, patch)
  it('is drawn as without traits when all of them are at rest', () => {
    const rest = build(seed, patch, {})
    expect(rest.head).toEqual(plain.head)
    expect(rest.parts).toEqual(plain.parts)
  })
  it.each(Object.entries(ABOUT))('%s moves its own part of the face and holds the rest', (name, { goes, stays }) => {
    for (const end of ENDS) {
      const other = build(seed, patch, { face: { [name]: end } })
      // Eyes that are far apart already stop where no adult has them further apart, and have come at least a millimetre each by then.
      const stopped = name === 'eyeSpacing' && end > 0 && 2000 * Math.abs(other.head.landmarks.en[0]) > 41.4
      for (const [mark, axis, least] of goes) expect(moved(plain, other, mark)[axis] / end, `${name} ${end}: ${mark}`).toBeGreaterThan(stopped ? 1 / end : least)
      for (const mark of stays.split(' ')) expect(mm(plain.head.landmarks[mark], other.head.landmarks[mark]), `${name} ${end}: ${mark}`).toBeLessThan(0.5)
    }
  })
  it('no control pushes skin out further than heads differ', () => {
    // At the cheekbones, the jaw and the brows one standard deviation between adults is 2 to 3 mm a side. More than that in one place is a bump, such as one before the ear.
    for (const name of FACE_TRAITS) {
      const A = plain.head.positions, B = build(seed, patch, { face: { [name]: 1 } }).head.positions
      let most = 0
      for (let i = 0; i < A.length; i += 3) most = Math.max(most, 1000 * Math.hypot(B[i] - A[i], B[i + 1] - A[i + 1], B[i + 2] - A[i + 2]))
      expect(most, name).toBeLessThan(3.5)
    }
  })
  it('width and cheeks go outwards and leave eyes, nose and mouth', () => {
    for (const name of ['width', 'cheeks']) {
      const other = build(seed, patch, { face: { [name]: 1 } }), A = plain.head.positions, B = other.head.positions
      let most = 0
      for (let i = 0; i < A.length; i += 3) if (A[i] > 0) most = Math.max(most, B[i] - A[i])
      expect(most, name).toBeGreaterThan(0.001)
      for (const mark of 'n prn sn al en ch li ls sto gn pg tr t'.split(' ')) expect(mm(plain.head.landmarks[mark], other.head.landmarks[mark]), `${name}: ${mark}`).toBeLessThan(0.5)
    }
  })
  it('eyes open wider or narrower and stay between fright and sleep', () => {
    const open = (b: Built) => 1000 * (Math.max(...b.head.lashes[0].map((p) => p[1])) - Math.min(...b.head.lashes[1].map((p) => p[1])))
    const [narrow, wide] = ENDS.map((eyes) => build(seed, patch, { face: { eyes } }))
    expect(open(wide) - open(narrow)).toBeGreaterThan(1)
    for (const b of [narrow, wide]) {
      const lid = 1000 * (Math.max(...b.head.lashes[0].map((p) => p[1])) - b.head.eyes[0][1])
      expect(lid).toBeLessThan(5.3)
      expect(lid).toBeGreaterThan(2.6)
    }
  })
  // every control at once, both ways round
  const ALL = Object.fromEntries(FACE_TRAITS.map((name, i) => [name, i % 2 ? 1.8 : -1.8])), TURNED = Object.fromEntries(FACE_TRAITS.map((name, i) => [name, i % 2 ? -1.8 : 1.8]))
  const sides = { brows: 1, lids: 1, smile: 1 }
  /** how far the edge of the upper lids is from that of the lower ones at the worst place, mm */
  const open = ({ head: { lashes } }: Built) => 1000 * Math.max(...[0, 2].flatMap((eye) => lashes[eye].slice(3, -3).map((p) => Math.min(...lashes[eye + 1].map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))))
  it('the eyes shut as they did, whatever the face is like', () => {
    const was = open(build(seed, patch, undefined, LIDS.shut))
    for (const traits of [{ face: ALL, sides }, { face: TURNED, sides: { brows: -1, lids: -1, smile: -1 } }]) expect(open(build(seed, patch, traits, LIDS.shut))).toBeLessThan(was + 0.05)
  })
  /** mm2 of skin that is turned round against the same skin of another build */
  const turned = (a: Built, b: Built) => {
    const I = a.head.indices, way = ({ head: { positions: P } }: Built, t: number) => {
      const [i, j, l] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((k) => P[j + k] - P[i + k]), w = [0, 1, 2].map((k) => P[l + k] - P[i + k])
      return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    }
    let area = 0
    for (let t = 0; t < I.length; t += 3) { const m = way(a, t), n = way(b, t); if (a.head.zone[I[t]] !== 6 && m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) area += Math.hypot(...m) * 5e5 }
    return area
  }
  it('at rest the lips meet and no skin is turned over, and a moving face folds no more than it did', () => {
    const plain = build(seed, patch), moves = [expressionOf('grin'), expressionOf('laugh'), { jaw_drop: 0.6 }], was = moves.map((move) => turned(plain, build(seed, patch, undefined, move)))
    for (const face of [ALL, TURNED]) {
      const b = build(seed, patch, { face, sides })
      expect(b.head.positions.every(Number.isFinite)).toBe(true)
      expect(turned(plain, b)).toBeLessThan(0.1)
      // a few triangles of half a square millimetre in the folds under the eye and at the corner of the mouth
      moves.forEach((move, i) => expect(turned(b, build(seed, patch, { face, sides }, move)) - was[i], JSON.stringify(move)).toBeLessThan(8))
      const place = new Map([...base.surfaces.skin.vertices].map((v, i) => [v, i])), y = (v: number) => b.head.positions[place.get(v)! * 3 + 1]
      for (const { upper, lower, step } of base.seal.pairs) expect(1000 * (y(upper) - y(lower) - step[1])).toBeLessThan(0.7)
    }
  })
  it.each([['at rest', {}], ['that smiles', expressionOf('smile')], ['that speaks', { jaw_drop: 0.35, lip_funneler: 0.4 }], ['with shut eyes', LIDS.shut]] as [string, Expression][])('a face %s has no crease that the controls turned over', (_, move) => {
    const plain = build(seed, patch, undefined, move)
    for (const face of [ALL, TURNED]) expect(folded(plain, build(seed, patch, { face, sides }, move))).toBeLessThan(1)
  })
  it('the eyes stay as far apart as eyes are', () => {
    for (const end of ENDS) {
      const { en } = build(seed, patch, { face: { eyeSpacing: end } }).head.landmarks
      expect(2000 * Math.abs(en[0])).toBeGreaterThan(22)
      expect(2000 * Math.abs(en[0])).toBeLessThan(42)
    }
    // Somebody whose eyes the seed has far apart already. Worn, a large head is a tenth larger, and 46 mm is the most among adults.
    expect(2200 * Math.abs(build(2788147595, { sex: 1, age: 46 }, { face: { eyeSpacing: 2.5 } }).head.landmarks.en[0])).toBeLessThan(46)
  })
  it('one brow and one lid can rest higher, by little, and both go back when the face shuts its eyes', () => {
    const apart = ({ head: { lashes } }: Built) => 1000 * (Math.max(...lashes[0].map((p) => p[1])) - Math.max(...lashes[2].map((p) => p[1])))
    const left = build(seed, patch, { sides: { lids: 1 } }), right = build(seed, patch, { sides: { lids: -1 } })
    expect(apart(left) - apart(plain)).toBeGreaterThan(0.25)
    expect(apart(plain) - apart(right)).toBeGreaterThan(0.25)
    expect(Math.abs(apart(left) - apart(plain))).toBeLessThan(0.9)
    const shut = build(seed, patch, { sides: { lids: 1 } }, LIDS.shut), was = build(seed, patch, undefined, LIDS.shut)
    expect(Math.abs(apart(shut) - apart(was))).toBeLessThan(0.1)
  })
})

it('hair and moles find their places on the head without traits', () => {
  const plain = poser(base, like(11, {})), other = poser(base, like(11, {}, { face: { jaw: 2, width: -2, forehead: 1 } }))
  expect(other.before().positions).toEqual(plain.before().positions)
})

/** What could go wrong where two controls pull the same skin: together they push a brow lower than there is skin for, and it hangs over the lid in a fold, which no control does by itself. 32 people as a review drew them, thin and heavy, of four ages. */
describe('a brow that several controls pull down', () => {
  const people = Array.from({ length: 32 }, (_, i): [number, PersonPatch] => { const seed = i + 1, sex = seed % 2, heavy = (seed >> 3) % 2; return [seed, { sex, age: [20, 35, 55, 80][(seed >> 1) % 4], fat: sex ? (heavy ? 0.34 : 0.1) : heavy ? 0.42 : 0.18 }] })
  const both = { brows: -2.5, browArch: -2.5 }, three = { ...both, forehead: -2.5 }, near = { brows: -2.3, browArch: -2.4, forehead: -2.2 }
  const worst = ([seed, patch]: [number, PersonPatch], face: Record<string, number>, moves: Expression[]) => { const now = poser(base, like(seed, patch, { face })), was = poser(base, like(seed, patch)); return Math.max(...moves.map((move) => { const shown = now(move); return folded(was(move), shown, shown.head.landmarks.prn[1]) })) }
  it.each([['brows and browArch', both], ['brows, browArch and forehead', three], ['all three close to their ends', near]])('%s: folds over on nobody', (_, face) => {
    expect(people.map((one) => [one[0], worst(one, face, [{}])] as const).filter(([, area]) => area >= 1)).toEqual([])
  })
  it('keeps the lids free while the eyes shut and the face laughs and frowns', () => {
    // those of the 32 on whom it was worst at rest
    for (const one of people.filter(([seed]) => [1, 9, 11, 17, 21, 25].includes(seed))) expect(worst(one, three, [LIDS.half, LIDS.shut, expressionOf('smile'), expressionOf('laugh'), { brow_lowerer_l: 1, brow_lowerer_r: 1 }]), `${one[0]}`).toBeLessThan(1)
  })
  it('goes down evenly, and each control by itself all the way', () => {
    const [seed, patch] = people[16], low = (face: Record<string, number>) => 1000 * build(seed, patch, { face }).head.landmarks.b3[1], rest = low({})
    for (const [a, b] of [['brows', 'browArch'], ['browArch', 'brows']]) {
      const way = Array.from({ length: 26 }, (_, i) => low({ [a]: -2.5, [b]: -i / 10 })), steps = way.slice(1).map((y, i) => way[i] - y)
      for (const step of steps) expect(step).toBeGreaterThan(-0.05)
      for (const [i, step] of steps.slice(1).entries()) expect(Math.abs(step - steps[i])).toBeLessThan(0.12)
      // at half its range a control does half of what it does at the end, so nothing holds it back
      expect((rest - low({ [a]: -2.5 })) / (rest - low({ [a]: -1.25 }))).toBeCloseTo(2, 0)
    }
  })
  it('saves what was asked for', () => {
    const person = like(17, people[16][1], { face: three })
    poser(base, person)()
    expect(person.traits!.face).toMatchObject(three)
  })
})

describe('who is asked for again and again while a weight or an age goes up', () => {
  // Each step is only about the face, and the exact one comes when the finger rests: if they were far apart, it would jump then.
  for (const key of ['fat', 'age'] as const) it(`goes through nearly the same faces: ${key}`, () => {
    const steps = key === 'fat' ? [0.2, 0.21, 0.22, 0.23, 0.24] : [44, 45, 46, 47, 48], who = (v: number) => like(12, { sex: 1, age: 45, [key]: v }, { face: { brows: -2, browArch: -1, cheeks: 2, chin: 1 } }), other = prepareBase(base.tables)
    for (const v of steps) {
      const [exact, near] = [poser(base, who(v))(), poser(other, who(v), { about: true })()], P = exact.head.positions, Q = near.head.positions
      const far = Array.from({ length: P.length / 3 }, (_, i) => 1000 * Math.hypot(P[i * 3] - Q[i * 3], P[i * 3 + 1] - Q[i * 3 + 1], P[i * 3 + 2] - Q[i * 3 + 2])).sort((a, b) => a - b)
      expect(far[Math.floor(0.98 * far.length)], `${v}`).toBeLessThan(0.1)
      expect(far.at(-1), `${v}`).toBeLessThan(3)
    }
  }, 60_000)
  it('and who was only made about is made exactly when that is asked for', () => {
    const other = prepareBase(base.tables), [a, b] = [0.2, 0.24].map((fat) => like(12, { sex: 1, age: 45, fat }, { face: { cheeks: 2 } }))
    poser(other, a)
    poser(other, b, { about: true })
    expect(poser(other, b)().head.positions).toEqual(poser(base, b)().head.positions)
  }, 60_000)
})
