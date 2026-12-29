import { describe, expect, test } from 'vitest'
import { female, male } from '../person/anthropometry.ts'
import { joinPerson } from '../person/join.ts'
import { bodyDensity } from '../person/measure.ts'
import { NECK_RING, neckRing } from '../person/neck.ts'
import { createPerson, limits, type PersonPatch } from '../person/person.ts'
import { sub, type Vec3 } from '../person/vec.ts'
import { buildBody, type Body } from './build.ts'
import { headStandin } from './headStandin.ts'
import { POSES } from './poses.ts'
import { posed } from './preview.ts'
import { hipProbes, raisedProbes, shoulderProbes } from './probes.ts'
import { section } from './tape.ts'
import { signedVolume } from './topology.ts'

const built = new Map<string, ReturnType<typeof make>>()
function make(patch: PersonPatch) {
  const person = createPerson(1, patch)
  const body = buildBody(person)
  return { person, body, whole: joinPerson(body, headStandin(body.measures)) }
}
const of = (patch: PersonPatch) => {
  const key = JSON.stringify(patch)
  return built.get(key) ?? (built.set(key, make(patch)), built.get(key)!)
}

/** The average ANSUR II man or woman: their height and weight, with the fat usual for that build. */
function average(sex: number): PersonPatch {
  const t = sex ? male : female
  const height = t.stature.mean
  const fat = sex ? 0.21 : 0.3
  return { sex, age: 28, height, fat, muscle: (t.weight.mean * (1 - fat)) / height ** 2, fatPattern: sex ? 0.75 : 0.25, proportions: { legs: 0, arms: 0, shoulders: 0, hips: 0, neck: 0, hands: 0, feet: 0, head: 0 } }
}

/** Tape measurements of the finished mesh at the survey's own landmark heights. */
function tape(body: Body, sex: number) {
  const t = sex ? male : female
  const p = body.positions, i = body.indices, j = body.measures.joints
  const level = (y: number, x = 0) => section(p, i, [x, y, 0], [0, 1, 0])
  const across = (from: Vec3, to: Vec3, share: number) => section(p, i, [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share], sub(to, from))
  const legs = (lo: number, hi: number, pick: (...v: number[]) => number) => pick(...Array.from({ length: 12 }, (_, k) => level(lo + ((hi - lo) * k) / 11, j.knee[0]).girth))
  const chest = level(t.chestheight.mean), waist = level(t.waistheightomphalion.mean), seat = level(t.buttockheight.mean)
  let crotch = Infinity, hand = 0, acromion = 0
  const sole: [number, number][] = []
  const along = sub(j.wrist, j.elbow), length = Math.hypot(...along)
  for (let v = 0; v < p.length; v += 3) {
    const [x, y, z] = [p[v], p[v + 1], p[v + 2]]
    if (x > 0 && y < 0.045) sole.push([x, z])
    if (Math.abs(x) < 0.001 && y > 0.5 && y < t.buttockheight.mean + 0.05) crotch = Math.min(crotch, y)
    if (x > j.wrist[0] - 0.02) hand = Math.max(hand, ((x - j.wrist[0]) * along[0] + (y - j.wrist[1]) * along[1] + (z - j.wrist[2]) * along[2]) / length)
    if (Math.abs(x - t.biacromialbreadth.mean / 2) < 0.008) acromion = Math.max(acromion, y)
  }
  // a foot is measured along its own long axis, which is turned out from straight ahead
  const mx = sole.reduce((a, q) => a + q[0], 0) / sole.length, mz = sole.reduce((a, q) => a + q[1], 0) / sole.length
  let xx = 0, xz = 0, zz = 0
  for (const [x, z] of sole) (xx += (x - mx) ** 2), (xz += (x - mx) * (z - mz)), (zz += (z - mz) ** 2)
  const turn = 0.5 * Math.atan2(2 * xz, zz - xx)
  const extent = (values: number[]) => Math.max(...values) - Math.min(...values)
  const heelEnd = Math.min(...sole.map(([x, z]) => x * Math.sin(turn) + z * Math.cos(turn)))
  // the widest points of the two upper arms, whatever they are joined to
  const hanging = posed(body, POSES.stand, false)
  const arms = (y: number) => {
    let low = 0, high = 0
    for (let v = 0; v < hanging.length; v += 3) if (Math.abs(hanging[v + 1] - y) < 0.008) (low = Math.min(low, hanging[v])), (high = Math.max(high, hanging[v]))
    return high - low
  }
  return {
    chestcircumference: chest.girth,
    waistcircumference: waist.girth,
    buttockcircumference: seat.girth,
    thighcircumference: level(t.crotchheight.mean - 0.025, j.knee[0]).girth,
    lowerthighcircumference: level(t.kneeheightmidpatella.mean + 0.065, j.knee[0]).girth,
    calfcircumference: legs(t.kneeheightmidpatella.mean * 0.55, t.kneeheightmidpatella.mean * 0.85, Math.max),
    anklecircumference: legs(t.lateralmalleolusheight.mean + 0.025, t.lateralmalleolusheight.mean + 0.085, Math.min),
    wristcircumference: across(j.elbow, j.wrist, 0.94).girth,
    chestbreadth: chest.width,
    chestdepth: chest.depth,
    waistbreadth: waist.width,
    waistdepth: waist.depth,
    hipbreadth: seat.width,
    buttockdepth: seat.depth,
    footlength: extent(sole.map(([x, z]) => x * Math.sin(turn) + z * Math.cos(turn))),
    footbreadthhorizontal: extent(sole.map(([x, z]) => x * Math.cos(turn) - z * Math.sin(turn))),
    handlength: hand,
    crotchheight: crotch,
    acromialheight: acromion,
    bideltoidbreadth: Math.max(...Array.from({ length: 9 }, (_, k) => arms(t.acromialheight.mean - 0.02 - k * 0.008))),
    heelbreadth: extent(sole.filter(([x, z]) => x * Math.sin(turn) + z * Math.cos(turn) < heelEnd + 0.04).map(([x, z]) => x * Math.cos(turn) - z * Math.sin(turn))),
    bimalleolarbreadth: Math.max(...Array.from({ length: 6 }, (_, k) => level(t.lateralmalleolusheight.mean + 0.004 + k * 0.004, j.ankle[0]).width)),
  }
}

describe.each([['man', 1], ['woman', 0]] as const)('average %s against ANSUR II', (_, sex) => {
  const t = sex ? male : female
  test.each(Object.keys(tape(of(average(sex)).body, sex)))('%s is within one standard deviation', (name) => {
    const measured = tape(of(average(sex)).body, sex)[name as 'chestdepth']
    const { mean, sd } = t[name as 'chestdepth']
    expect(Math.abs(measured - mean) / sd, `${name} ${(measured * 100).toFixed(1)} cm, survey ${(mean * 100).toFixed(1)} ± ${(sd * 100).toFixed(1)}`).toBeLessThanOrEqual(1)
  })

  // Where the leg and seat are widest. The calf is widest 25 to 35 % of the way down the shank (see SOURCES);
  // ANSUR II gives the heights of the buttock's furthest point and of the waist.
  test('the calf is widest a quarter to a third of the way down the shank', () => {
    const { body } = of(average(sex))
    const { knee, ankle } = body.measures.joints
    const down = Array.from({ length: 40 }, (_, k) => {
      const share = 0.02 + (k / 39) * 0.6
      return { share, girth: section(body.positions, body.indices, [knee[0], knee[1] + (ankle[1] - knee[1]) * share, 0], [0, 1, 0]).girth }
    })
    const widest = down.filter((d) => d.share > 0.1).reduce((a, b) => (b.girth > a.girth ? b : a))
    expect(widest.share).toBeGreaterThanOrEqual(0.22)
    expect(widest.share).toBeLessThanOrEqual(0.38)
    // the hollow below the knee comes first: the leg is narrower just under the joint than at the calf
    expect(down.find((d) => d.share >= 0.08)!.girth).toBeLessThan(widest.girth * 0.97)
  })

  test('the buttock reaches furthest back at its surveyed height', () => {
    const { body } = of(average(sex))
    let y = 0, back = 0
    for (let v = 0; v < body.positions.length; v += 3) {
      const h = body.positions[v + 1]
      if (h > t.crotchheight.mean - 0.05 && h < t.iliocristaleheight.mean && body.positions[v + 2] < back) (back = body.positions[v + 2]), (y = h)
    }
    expect(Math.abs(y - t.buttockheight.mean)).toBeLessThanOrEqual(t.buttockheight.sd)
  })
})

describe.each([['man', 1], ['woman', 0]] as const)('fat and muscle move a %s the right way', (_, sex) => {
  const base = average(sex)
  const measureOf = (patch: PersonPatch) => tape(of({ ...base, ...patch }).body, sex)
  test.each(['waistcircumference', 'buttockcircumference', 'thighcircumference', 'waistdepth'] as const)('more fat, more %s', (name) => {
    expect(measureOf({ fat: base.fat! + 0.1 })[name]).toBeGreaterThan(measureOf({})[name])
    expect(measureOf({})[name]).toBeGreaterThan(measureOf({ fat: base.fat! - 0.08 })[name])
  })
  test.each(['chestcircumference', 'calfcircumference'] as const)('more muscle, more %s', (name) => {
    expect(measureOf({ muscle: base.muscle! + 2.5 })[name]).toBeGreaterThan(measureOf({})[name])
  })
})

const at = (sex: number, age: number, height: 0 | 1, fat: 0 | 1, muscle: 0 | 1): PersonPatch => {
  const l = limits(age, sex)
  return { sex, age, height: l.height[height], fat: l.fat[fat], muscle: l.muscle[muscle] }
}
const EXTREMES: [string, PersonPatch][] = [
  ['average man', average(1)],
  ['average woman', average(0)],
  ['shortest leanest woman', at(0, 25, 0, 0, 0)],
  ['shortest heaviest man', at(1, 25, 0, 1, 1)],
  ['tallest leanest man', at(1, 25, 1, 0, 0)],
  ['tallest heaviest woman', at(0, 25, 1, 1, 1)],
  ['youngest adult', at(0, 18, 0, 0, 1)],
  ['oldest', at(1, 90, 1, 1, 0)],
]

describe.each(EXTREMES)('%s', (_, patch) => {
  test('is as tall as the record within 2 mm and stands on the floor', () => {
    const { person, whole } = of(patch)
    let low = Infinity, high = -Infinity
    for (let v = 1; v < whole.positions.length; v += 3) (low = Math.min(low, whole.positions[v])), (high = Math.max(high, whole.positions[v]))
    expect(Math.abs(high - person.height)).toBeLessThanOrEqual(0.002)
    expect(Math.abs(low)).toBeLessThanOrEqual(0.002)
  })

  test('holds the volume of its weight within 3 %', () => {
    const { person, whole } = of(patch)
    const weight = (person.muscle * person.height ** 2) / (1 - person.fat)
    expect(signedVolume(whole.positions, whole.indices) / (weight / bodyDensity(person.fat))).toBeGreaterThan(0.97)
    expect(signedVolume(whole.positions, whole.indices) / (weight / bodyDensity(person.fat))).toBeLessThan(1.03)
  })

  test('is one closed surface with sound triangles and weights', () => {
    const { body, whole } = of(patch)
    expect(whole.positions.every(Number.isFinite)).toBe(true)
    const edges = new Set<string>()
    let flat = 0, repeated = 0
    for (let t = 0; t < whole.indices.length; t += 3) {
      const [a, b, c] = whole.indices.subarray(t, t + 3)
      const p = (v: number): Vec3 => [whole.positions[v * 3], whole.positions[v * 3 + 1], whole.positions[v * 3 + 2]]
      const u = sub(p(b), p(a)), w = sub(p(c), p(a))
      if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) < 1e-10) flat++
      for (const edge of [`${a} ${b}`, `${b} ${c}`, `${c} ${a}`]) edges.has(edge) ? repeated++ : edges.add(edge)
    }
    let open = 0
    for (const edge of edges) if (!edges.has(edge.split(' ').reverse().join(' '))) open++
    expect({ flat, repeated, open }).toEqual({ flat: 0, repeated: 0, open: 0 })
    for (let v = 0; v < whole.skinWeight.length; v += 4) {
      const sum = whole.skinWeight[v] + whole.skinWeight[v + 1] + whole.skinWeight[v + 2] + whole.skinWeight[v + 3]
      expect(Math.abs(sum - 1)).toBeLessThan(1e-4)
    }
    const ring = neckRing(body.measures)
    for (let k = 0; k < NECK_RING; k++) expect([...body.positions.subarray(body.seam[k] * 3, body.seam[k] * 3 + 3)]).toEqual([...ring.positions.subarray(k * 3, k * 3 + 3)])
  })
})

// The body tested here is the drawn one. The people of the product wear the learned body, tested in learned.test.ts, so none
// of what this one misses is on their skin: it shows only on the sheets of tools/ and where a laboratory uses it as a stand-in.
// It knows nothing of age, and the years now change the sizes, so the muscular man (once 35) and the heavy woman (once 65) are 30 here.
// What the critics named, on the five bodies every picture shows; a rule may only be tightened.
const SHOWN: [string, PersonPatch][] = [
  ['lean man', { sex: 1, age: 28, height: 1.78, fat: 0.11, muscle: 20 }],
  ['average woman', { sex: 0, age: 30, height: 1.63, fat: 0.3, muscle: 17.6 }],
  ['muscular man', { sex: 1, age: 30, height: 1.77, fat: 0.13, muscle: 25.5 }],
  ['heavy man', { sex: 1, age: 45, height: 1.74, fat: 0.36, muscle: 22.5 }],
  ['heavy woman', { sex: 0, age: 30, height: 1.6, fat: 0.43, muscle: 17.5 }],
]
describe.each(SHOWN)('standing form of the %s', (name, patch) => {
  /** `unmet` says, by body, what one would see of a rule that it does not meet. That test fails the day the rule is met, so the list can only shrink. */
  const rule = (title: string, unmet: Record<string, string>, check: () => void) =>
    name in unmet ? test.fails(`${title} - not yet: ${unmet[name]}`, { timeout: 180_000 }, check) : test(title, { timeout: 180_000 }, check)
  const hip = () => hipProbes(of(patch).body), shoulder = () => shoulderProbes(of(patch).body)

  rule('hip and thigh sizes lie within half a residual deviation', { 'heavy man': 'his seat is 8 mm too wide and too deep and his thigh 16 mm too thick, which the eye takes for a slightly heavier man' }, () => {
    const { body } = of(patch), m = body.measures, t = patch.sex ? male : female
    const level = (y: number, x = 0) => section(body.positions, body.indices, [x, y, 0], [0, 1, 0])
    const seat = level(m.heights.buttock)
    expect(Math.abs(seat.width - m.breadth.hip) / t.hipbreadth.res).toBeLessThanOrEqual(0.5)
    expect(Math.abs(seat.depth - m.depth.buttock) / t.buttockdepth.res).toBeLessThanOrEqual(0.5)
    expect(Math.abs(level(m.heights.crotch - 0.025, m.joints.knee[0]).girth - m.girth.thigh) / t.thighcircumference.res).toBeLessThanOrEqual(0.5)
  })
  rule('the fold under the buttock lies at its height and is deep on its inner side', {
    'average woman': 'the fold under her buttock sits 5 mm too low, so the seat looks a little long',
    'heavy man': 'the fold under his buttock sits 6 mm too low, so the seat looks a little long',
  }, () => {
    const { foldBelowCrotch, foldDepth } = hip()
    expect(Math.abs(foldBelowCrotch - (patch.sex ? 0.023 : 0.027))).toBeLessThanOrEqual(0.005)
    expect(foldDepth).toBeGreaterThanOrEqual(0.004)
  })
  rule('the fold is gone beyond two thirds of the thigh', {
    'muscular man': 'the fold under his buttock runs on round the outside of the thigh as a line 4 mm deep, like the edge of tight shorts',
    'heavy man': 'the fold under his buttock runs on round the outside of the thigh as a line 3 mm deep, like the edge of tight shorts',
    'heavy woman': 'the fold under her buttock runs on round the outside of the thigh as a faint line 2 mm deep',
  }, () => expect(hip().foldOutside).toBeLessThan(0.001))
  rule('the seat is two masses', {}, () => expect(hip().cleft).toBeGreaterThan(0.01))
  rule('the front turns in below the belly without a plane or a corner', { 'heavy man': 'from the side, a flat strip of 3 cm and an edge show under his belly, where flesh would round off' }, () => {
    const { flat, corner } = hip()
    expect(flat).toBeLessThan(0.03)
    expect(corner).toBeLessThan(20)
  })
  // it moves with the girdle that the movement was tuned on, not with the one its shoulder was drawn for
  rule('the skin over the shoulder rises six centimetres with the arm and moves forward with it', {
    'lean man': 'with his arms up the shoulder rises 5.7 cm, which passes, but with the arms ahead it stays back as if the arm were pinned on',
    'average woman': 'with her arms up the shoulder rises 4.6 cm and looks low beside the neck, and with the arms ahead it stays back',
    'muscular man': 'with his arms up the shoulder rises 5 cm and looks low beside the neck, and with the arms ahead it stays back',
    'heavy man': 'with his arms up the shoulder rises 4.8 cm and looks low beside the neck, and with the arms ahead it stays back',
    'heavy woman': 'with her arms up the shoulder rises 4.4 cm and looks low beside the neck, and with the arms ahead it stays back',
  }, () => {
    const { rise, forward } = shoulder()
    expect(rise).toBeGreaterThanOrEqual(0.06)
    expect(forward).toBeGreaterThan(0.02)
  })
  rule('a raised arm neither tears, folds, crosses itself nor loses volume', { 'heavy man': 'with his arm 75 degrees ahead, the skin in front of the armpit cuts through itself, a jagged line in the crease' }, () => {
    for (const { name, stretch, folds, crossings, volume } of raisedProbes(of(patch).body)) {
      expect(stretch, name).toBeLessThanOrEqual(2.5)
      expect([folds, crossings], name).toEqual([0, 0])
      expect(volume, name).toBeLessThanOrEqual(0.05)
    }
  })
  rule('the deltoid is fullest below the bone and dips by the middle of the arm', {}, () => expect(shoulder().deltoid).toBeGreaterThan(1.05))
})

test('the same record gives the same bytes', () => {
  const a = buildBody(createPerson(42)), b = buildBody(createPerson(42))
  for (const key of ['positions', 'indices', 'skinIndex', 'skinWeight', 'region', 'uvs'] as const) expect(Buffer.from(a[key].buffer).equals(Buffer.from(b[key].buffer))).toBe(true)
})
