import { describe, expect, it } from 'vitest'
import { createPerson, type PersonPatch } from '../person/person.ts'
import { drawTraits, HAIR_TRAITS, restTraits, traitRange, withTraits, type TraitsPatch } from '../person/traits.ts'
import { placesOf } from './places.ts'
import { scalpOf } from './scalp.ts'
import { hairSpec, hairTraitsOf } from './spec.ts'
import { Column, type Strand } from './strand.ts'
import { bareLine, grow, openFront, sunk } from './testing.ts'

const CUTS: [string, number, PersonPatch][] = [
  ['bob', 8240, { sex: 0, age: 30, hair: { style: 'bob', type: 'straight' } }], ['wavy lob', 12, { sex: 0, age: 30, hair: { style: 'lob', type: 'wavy' } }], ['long', 5, { sex: 0, age: 30, hair: { style: 'long', type: 'wavy' } }],
  ['curly', 7, { sex: 0, age: 30, hair: { style: 'rounded', type: 'curly' } }], ['afro', 9, { sex: 0, age: 30, hair: { style: 'afro', type: 'coily' } }], ['side parting', 4766, { sex: 1, age: 35, hair: { style: 'sidepart', type: 'straight', loss: 'none' } }],
  ['short curls', 14, { sex: 1, age: 30, hair: { style: 'curlytop', type: 'curly', loss: 'none' } }], ['ponytail', 4, { sex: 0, age: 30, hair: { style: 'ponytail', type: 'wavy' } }], ['box braids', 3, { sex: 0, age: 30, hair: { style: 'boxbraids', type: 'coily' } }],
]
const person = (seed: number, patch: PersonPatch, traits?: TraitsPatch) => { const plain = createPerson(seed, patch); return traits ? { ...plain, traits: withTraits(restTraits(hairSpec(plain).place), traits) } : plain }
const made = (name: string, traits?: TraitsPatch) => { const [, seed, patch] = CUTS.find(([n]) => n === name)!; return grow(person(seed, patch, traits)) }
const heads = new Map<string, ReturnType<typeof grow>>()
const plain = (name: string) => heads.get(name) ?? heads.set(name, made(name)).get(name)!
const locks = (strands: Strand[]) => strands.filter((s) => s.column < Column.hair && s.points.length > 9)
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
const spreadOf = (list: number[]) => { const m = mean(list); return Math.sqrt(mean(list.map((v) => (v - m) ** 2))) }

/** mm from the middle of the head to the outside of its hair over one region: the mean of what stands out most in each centimetre */
function height(one: ReturnType<typeof grow>, region: 'top' | 'sides' | 'back') {
  const at = placesOf(one.body.head!), scalp = scalpOf(at, one.hair.spec, one.person.seed), cells = new Map<string, number>()
  for (const s of one.hair.strands.head) for (let i = 3; i < s.points.length; i += 3) {
    const q = scalp.local([s.points[i], s.points[i + 1], s.points[i + 2]])
    if (region === 'top' ? q[1] > 105 && Math.abs(q[0]) < 40 && Math.abs(q[2]) < 40 : region === 'sides' ? Math.abs(q[0]) > 45 && q[1] > 30 && q[1] < 70 && q[2] > -15 : q[2] < -75 && q[1] > 30 && q[1] < 70 && Math.abs(q[0]) < 45) {
      const [a, b, far] = region === 'top' ? [q[0], q[2], q[1]] : region === 'sides' ? [q[1], q[2] + 1000 * Math.sign(q[0]), Math.abs(q[0])] : [q[0], q[1], -q[2]], cell = `${Math.round(a / 10)},${Math.round(b / 10)}`
      cells.set(cell, Math.max(cells.get(cell) ?? 0, far))
    }
  }
  return mean([...cells.values()])
}
/** % of the top of the head where a lock stands more than 2.5 mm out of those around it, looked at from the middle of the head in cells of 4 degrees */
function stepsOnTop(one: ReturnType<typeof grow>) {
  const scalp = scalpOf(placesOf(one.body.head!), one.hair.spec, one.person.seed), cells = new Map<string, number>(), cell = (4 * Math.PI) / 180
  for (const { points: P } of locks(one.hair.strands.head)) for (let i = 3; i + 3 < P.length; i += 3) for (const t of [0, 0.25, 0.5, 0.75]) {
    const [x, y, z] = scalp.local([0, 1, 2].map((k) => P[i + k] + (P[i + 3 + k] - P[i + k]) * t) as [number, number, number]).map((v, k) => v - [0, 25, -10][k]), far = Math.hypot(x, y, z), down = Math.acos(y / far), flat = Math.hypot(x, z)
    if (down > 1.05) continue
    const key = `${Math.round((down * x) / flat / cell)},${Math.round((down * z) / flat / cell)}`
    cells.set(key, Math.max(cells.get(key) ?? 0, far))
  }
  const out = [...cells].flatMap(([key, far]) => {
    const [a, b] = key.split(',').map(Number), near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => (i || j ? [cells.get(`${a + i},${b + j}`) ?? []].flat() : [])))
    return near.length === 8 ? [far - near.sort((p, q) => p - q)[4]] : []
  })
  return (100 * out.filter((v) => v > 2.5).length) / out.length
}
/** degrees of the sharpest bend, over 5 cm, in the outline that the top of the hair has from the front */
function cornerOnTop(one: ReturnType<typeof grow>) {
  const scalp = scalpOf(placesOf(one.body.head!), one.hair.spec, one.person.seed), step = (2 * Math.PI) / 180, far = new Array<number>(91).fill(0)
  for (const { points: P } of locks(one.hair.strands.head)) for (let i = 3; i + 3 < P.length; i += 3) for (const t of [0, 0.25, 0.5, 0.75]) {
    const [x, y] = scalp.local([0, 1, 2].map((k) => P[i + k] + (P[i + 3 + k] - P[i + k]) * t) as [number, number, number]), up = Math.atan2(x, y - 25)
    if (Math.abs(up) < Math.PI / 2) { const k = Math.round(up / step) + 45; far[k] = Math.max(far[k], Math.hypot(x, y - 25)) }
  }
  const line = far.map((_, k) => { const near = [-2, -1, 0, 1, 2].filter((j) => far[k + j] > 0).map((j) => [far[k + j] * Math.sin((k + j - 45) * step), far[k + j] * Math.cos((k + j - 45) * step)]); return [0, 1].map((a) => mean(near.map((p) => p[a]))) })
  const way = (a: number[], b: number[]) => Math.atan2(b[1] - a[1], b[0] - a[0])
  return Math.max(...line.slice(29, 62).map((p, i) => ((way(line[i + 17], p) - way(p, line[i + 41])) * 180) / Math.PI))
}
/** how often a lock turns from one side to the other in ten centimetres of its way, and how far it goes aside, mm */
function waves(strands: Strand[]) {
  const turns: number[] = [], wide: number[] = []
  for (const { points: P } of locks(strands).filter((s) => s.points.length > 30)) {
    let last = 0, count = 0, far = 0, long = 0
    for (let i = 3; i < P.length; i += 3) long += Math.hypot(P[i] - P[i - 3], P[i + 1] - P[i - 2], P[i + 2] - P[i - 1])
    for (let i = 6; i + 6 < P.length; i += 3) {
      const a = P[i] - (P[i - 6] + P[i + 6]) / 2, b = P[i + 2] - (P[i - 4] + P[i + 8]) / 2, off = Math.abs(a) > Math.abs(b) ? a : b
      far += Math.hypot(a, b) * 1000
      if (Math.abs(off) > 0.0004 && Math.sign(off) !== last) (count += last ? 1 : 0), (last = Math.sign(off))
    }
    turns.push(count / long / 10), wide.push(far / (P.length / 3))
  }
  return { turns: mean(turns), wide: mean(wide) }
}

describe('traits of hair at rest draw the head its seed always had', () => {
  for (const [name] of CUTS) it(name, () => expect(made(name, {}).hair.strands.head).toEqual(plain(name).hair.strands.head), 30_000)
})

/** People of every cut, as their seed draws them and with a number that the cut has no place for. */
const WORN: [string, number, PersonPatch][] = [
  ...CUTS, ['locs', 21, { sex: 1, age: 30, hair: { style: 'locs', type: 'coily', loss: 'none' } }], ['twists', 22, { sex: 0, age: 30, hair: { style: 'twists', type: 'coily' } }], ['cornrows', 23, { sex: 0, age: 30, hair: { style: 'cornrows', type: 'coily' } }],
  ['bun', 24, { sex: 0, age: 30, hair: { style: 'bun', type: 'straight' } }], ['buzz', 25, { sex: 1, age: 30, hair: { style: 'buzz', type: 'straight', loss: 'none' } }], ['crewcut', 26, { sex: 1, age: 30, hair: { style: 'crewcut', type: 'straight', loss: 'none' } }],
  ['box braids of the review', 4242, { sex: 0, age: 30, hair: { style: 'boxbraids', type: 'coily' } }],
]
describe('a number that the cut does not show', () => {
  for (const [name, seed, patch] of WORN) it(`${name}: is kept and draws nothing, and those it shows still do`, () => {
    const at = (traits?: TraitsPatch) => person(seed, patch, traits), calm = at({}), shown = hairTraitsOf(hairSpec(calm)), hidden = HAIR_TRAITS.filter((trait) => !shown.includes(trait))
    for (const end of [0, 1] as const) {
      const all = Object.fromEntries(hidden.map((trait) => [trait, traitRange('hair', trait)[end]])), one = at({ hair: all })
      expect(one.traits!.hair).toMatchObject(all)
      expect(hairSpec(one)).toEqual(hairSpec(calm))
      expect(hairSpec(at({ hair: { ...drawTraits(seed, 0.3).hair, ...all } }))).toEqual(hairSpec(at({ hair: { ...drawTraits(seed, 0.3).hair, ...Object.fromEntries(hidden.map((trait) => [trait, 0])) } })))
    }
    for (const trait of shown) expect(hairSpec(at({ hair: { [trait]: 0.7 } })), trait).not.toEqual(hairSpec(calm))
  })
  it('leaves every strand of braids and of a bun where it was', () => {
    for (const name of ['box braids of the review', 'bun']) {
      const [, seed, patch] = WORN.find(([n]) => n === name)!, strands = (traits: TraitsPatch) => grow(person(seed, patch, traits)).hair.strands.head
      expect(strands({ hair: { volumeTop: 1, volumeSides: 1, volumeBack: 1, fall: 1 } })).toEqual(strands({}))
    }
  }, 120_000)
})

describe('which of the two ways hair is drawn in', () => {
  const bob: PersonPatch = { sex: 0, age: 30, hair: { style: 'bob', type: 'straight' } }, part = restTraits(hairSpec(createPerson(12, bob)).place).hair.part
  it('does not hang on the last digit of the parting, on the sex or on where the parting is', () => {
    for (const to of [part, Math.round(part * 1e6) / 1e6, Math.round(part * 100) / 100, part + 1e-9, -part, 0.8]) for (const sex of [0, 1]) expect(hairSpec(person(12, { ...bob, sex }, { hair: { part: to } })).owned, `${to}, ${sex}`).toBe(false)
    for (const to of [part, 0.8]) for (const sex of [0, 1]) expect(hairSpec(person(12, { ...bob, sex }, { hair: { part: to, tips: 0.5 } })).owned).toBe(true)
  })
  it('is the same for a number that was rounded', () => {
    for (const tips of [0.0049, 0.0051, 0.01, 0.2549]) expect(hairSpec(person(12, bob, { hair: { tips } })).owned, `${tips}`).toBe(hairSpec(person(12, bob, { hair: { tips: Math.round(tips * 100) / 100 } })).owned)
  })
  it('the parting goes where it is put, however little that is', () => {
    const at = (to: number) => hairSpec(person(12, bob, { hair: { part: to } })).parting!
    expect(at(part + 0.01) - at(part)).toBeCloseTo((at(part + 0.1) - at(part)) / 10, 6)
    expect(Math.abs(at(part + 0.001) - at(part))).toBeGreaterThan(0.02)
  })
})

describe('one trait at a time', () => {
  const regions = ['top', 'sides', 'back'] as const
  const TOPS: [string, number, PersonPatch][] = [['bob', 8240, CUTS[0][2]], ['long straight', 31, { sex: 0, age: 30, hair: { style: 'long', type: 'straight' } }]]
  for (const [name, seed, patch] of TOPS) it(`${name}: volume on top raises it as one piece, and no lock stands out of its neighbours like a step`, () => {
    const at = (volumeTop: number) => stepsOnTop(grow(person(seed, patch, { hair: { volumeTop, part: 0.5, draw: 2 } })))
    expect(at(1) - at(0)).toBeLessThan(3)
  }, 60_000)
  for (const [name, seed, patch] of TOPS) it(`${name}: volume on top leaves the outline of the head round`, () => {
    const at = (volumeTop: number) => cornerOnTop(grow(person(seed, patch, { hair: { volumeTop, part: 0.3, draw: 2 } })))
    expect(at(1) - at(0)).toBeLessThan(8)
  }, 60_000)
  for (const name of ['bob', 'curly', 'afro']) for (const region of regions) it(`${name}: volume of the ${region} stays there`, () => {
    const key = ({ top: 'volumeTop', sides: 'volumeSides', back: 'volumeBack' } as const)[region], [less, more] = [-1, 1].map((v) => made(name, { hair: { [key]: v } }))
    expect(height(more, region) - height(less, region)).toBeGreaterThan(3)
    for (const other of regions) if (other !== region) expect(Math.abs(height(more, other) - height(less, other))).toBeLessThan(0.45 * (height(more, region) - height(less, region)))
  }, 60_000)

  it('wavy lob: waves grow wider, and come more often, each by itself', () => {
    const [small, large, slow, quick] = ([{ waveSize: -1 }, { waveSize: 1 }, { waveRate: -1 }, { waveRate: 1 }] as const).map((hair) => waves(made('wavy lob', { hair }).hair.strands.head))
    expect(large.wide / small.wide).toBeGreaterThan(1.2)
    expect(Math.abs(large.turns / small.turns - 1)).toBeLessThan(0.45)
    expect(quick.turns / slow.turns).toBeGreaterThan(1.25)
  }, 60_000)

  it('the parting goes to the other side, and along the head another way', () => {
    const one = hairSpec(person(4766, CUTS[5][2])), flip = hairSpec(person(4766, CUTS[5][2], { hair: { part: -one.place } })), turned = hairSpec(person(4766, CUTS[5][2], { hair: { partAngle: 1 } }))
    expect(flip.parting).toBe(-one.parting!)
    const at = placesOf(plain('side parting').body.head!), [a, b] = [one, turned].map((spec) => scalpOf(at, spec, 4766)), side = Math.sign(one.parting!)
    expect(a.across([0, 90, 80])).toBeCloseTo(b.across([0, 90, 80]), 5)
    expect((a.across([0, 120, -50]) - b.across([0, 120, -50])) * side).toBeGreaterThan(12)
  }, 30_000)

  // What the colour, the kind and the length of the hair are must not change with any of them.
  it('nothing else of the hair is drawn anew', () => {
    for (const [, seed, patch] of CUTS) {
      const plain = hairSpec(person(seed, patch)), { own: _, owned: __, waves: ___, steady: ____, radius, pitch, parting, slant, place, ...rest } = hairSpec({ ...person(seed, patch), traits: drawTraits(seed, 0.4) })
      expect(plain).toMatchObject(rest)
    }
  })

  it('the same locks grow, whatever a tuft does', () => {
    const roots = (one: ReturnType<typeof grow>) => new Set(one.hair.strands.head.map((s) => s.points.slice(0, 3).map((v) => v.toFixed(5)).join()))
    for (const name of ['bob', 'long', 'afro', 'curly']) {
      const before = roots(plain(name)), many = plain(name).hair.strands.head.length
      for (const hair of [{ fall: 1 }, { taper: 1 }, { clumps: 1 }, { layering: 1 }, { volumeTop: 1 }]) {
        const one = made(name, { hair }), after = roots(one), what = `${name} ${Object.keys(hair)}`
        // Only the outer part of tall coils is drawn, so where that begins goes with their height.
        if (name === 'afro') expect(Math.abs(one.hair.strands.head.length / many - 1), what).toBeLessThan(0.02)
        else expect([...before].filter((r) => after.has(r)).length / before.size, what).toBeGreaterThan(0.9)
      }
    }
  }, 120_000)
})

describe('locks of a cut line', () => {
  /** the ends that make the edge of a bob, mm above the chin */
  const edge = (one: ReturnType<typeof grow>) => locks(one.hair.strands.head).map((s) => (s.points[s.points.length - 2] - one.head.landmarks.gn[1]) * 1000).filter((y) => y < 25)
  it('end at heights of their own when tips and layers ask for it', () => {
    const [blocks, soft] = [plain('bob'), made('bob', { hair: { tips: 0.6, layering: 0.5 } })].map((one) => spreadOf(edge(one)))
    expect(soft).toBeGreaterThan(blocks + 1.5)
  }, 60_000)
  it('run to a point', () => {
    const tip = (one: ReturnType<typeof grow>) => mean(locks(one.hair.strands.head).filter((s) => s.width > 0.0015 && s.points.length > 24).map((s) => s.tip))
    expect(tip(made('bob', { hair: { taper: 1 } }))).toBeLessThan(0.75 * tip(plain('bob')))
  }, 60_000)
})

describe('what a cut leaves open', () => {
  // The notch of the study: a parting on the other side of a short cut showed the forehead up into the hair.
  for (const seed of [4766, 21, 33]) it(`${seed}: the end of the parting is closed on either side`, () => {
    const patch: PersonPatch = { sex: 1, age: 35, hair: { style: 'sidepart', type: 'straight', loss: 'none' } }, old = hairSpec(person(seed, patch)).place
    const before = openFront(grow(person(seed, patch)))
    for (const part of [-old, -1, 1]) expect(openFront(grow(person(seed, patch, { hair: { part, tips: 0.4 } }))), `${part}`).toBeLessThan(0.6 * before)
  }, 60_000)
  it('and the line itself stays a line', () => {
    const { middle } = bareLine(made('side parting', { hair: { part: 1, tips: 0.4 } }))
    const before = bareLine(plain('side parting')).middle
    expect(Math.abs(middle - before)).toBeLessThan(0.5)
  }, 30_000)
})

describe('a face that changes takes its hair along', () => {
  for (const name of ['bob', 'long', 'curly', 'side parting']) it(name, () => {
    const wide = made(name, { face: { jaw: 2.5, width: 2.5, cheeks: 2.5 } }), before = plain(name)
    // lock by lock the same, and far from the face in the same place
    expect(wide.hair.strands.head.length).toBe(before.hair.strands.head.length)
    wide.hair.strands.head.forEach((s, i) => { const P = before.hair.strands.head[i].points; for (let k = 0; k < P.length; k += 3) { const by = Math.hypot(s.points[k] - P[k], s.points[k + 1] - P[k + 1], s.points[k + 2] - P[k + 2]); if (by > 0.02 || (by > 0.0005 && P[k + 2] < before.head.origin[2] - 0.1)) throw Error(`${by * 1000} mm at ${P.slice(k, k + 3)}`) } })
    expect(sunk(wide)).toBeLessThan(sunk(before) + 0.002)
  }, 60_000)
})

it('hair of every kind of trait stays out of head and neck', () => {
  for (const [name, seed, patch] of CUTS) for (const k of [0, 1]) {
    const one = grow({ ...person(seed, patch), traits: drawTraits(seed * 2 + k, k ? 0.8 : -0.5) })
    expect(one.hair.strands.head.every((s) => s.points.every(Number.isFinite) && s.width > 0)).toBe(true)
    expect(sunk(one), name).toBeLessThan(0.005)
    expect((one.hair.parts.head.indices.length + one.hair.parts.brows.indices.length + one.hair.parts.lashes.indices.length) / 3).toBeLessThanOrEqual(one.hair.spec.cut === 'tied' ? 49_500 : 40_000)
  }
}, 120_000)
