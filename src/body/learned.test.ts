import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { DATA, figure, FOLDS } from '../../tools/preview/subjects/learned.ts'
import { record } from '../motion/analyse.ts'
import { SCENARIOS } from '../motion/scenarios.ts'
import { Life } from '../life/life.ts'
import { Mover } from '../motion/mover.ts'
import { createRig } from '../motion/solver.ts'
import { learnedMeasures } from '../person/learned.ts'
import { createPerson, weightOf, type Person } from '../person/person.ts'
import { carry } from '../person/posture.ts'
import { askedNotch, askedSizes, solve, tape } from '../person/solve.ts'
import { bodyDensity, targets } from '../person/targets.ts'
import { fold, readFolds } from './folds.ts'
import { localRotations, type Angles } from './joints.ts'
import { forward, skinMatrices } from './pose.ts'
import { POSES } from './poses.ts'
import type { Quat } from './quat.ts'
import { relax, relaxed } from './relax.ts'
import { bone, BONES } from './skeleton.ts'
import { bare, learnedSkin, refill, MARK, readSkin } from './skin.ts'
import { section } from './tape.ts'
import { signedVolume } from './topology.ts'

const d = Math.PI / 180, NOTCH = 1295
let q = 3
const next = () => (q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff
const drawn = Array.from({ length: 200 }, (_, i) => createPerson(i + 5000))
const anywhere = Array.from({ length: 200 }, (_, i) => {
  const sex = next() < 0.5 ? 0 : 1
  return createPerson(i + 9000, { sex, age: 18 + 47 * next(), height: sex ? 1.55 + 0.48 * next() : 1.45 + 0.42 * next(), fat: sex ? 0.08 + 0.34 * next() : 0.16 + 0.32 * next(), muscle: sex ? 17 + 7 * next() : 14 + 5.5 * next(), fatPattern: next() })
})
const corners: Person[] = []
for (const sex of [0, 1]) for (const height of sex ? [1.5, 2.08] : [1.4, 1.92]) for (const fat of sex ? [0.08, 0.42] : [0.16, 0.48]) for (const muscle of sex ? [17, 24] : [14, 19.5]) for (const fatPattern of [0, 1]) for (const s of [-1, 1])
  corners.push(createPerson(77, { sex, age: 40, height, fat, muscle, fatPattern, proportions: { legs: 2.5 * s, arms: 2.5 * s, shoulders: 1.5 * s, hips: 2.5 * s, neck: 2.5 * s, hands: 0, feet: 2.5 * s, head: 0 } }))

const rms = (list: number[]) => Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length)
/** the finished skin measured from outside, knowing nothing of how it was solved */
function look(p: Person) {
  const asked = targets(p), body = solve(p, asked), s = body.scale, skin = learnedSkin(DATA, body).positions.subarray(0, DATA.count * 3).map((v) => v / s)
  let low = Infinity, high = -Infinity, heel = Infinity, toe = -Infinity
  for (let i = 1; i < skin.length; i += 3) (low = Math.min(low, skin[i])), (high = Math.max(high, skin[i]))
  for (let i = 0; i < skin.length; i += 3) if (skin[i] > 0 && skin[i + 1] - low < 0.05) (heel = Math.min(heel, skin[i + 2])), (toe = Math.max(toe, skin[i + 2]))
  return {
    stature: Math.abs((high - low) * s - p.height), foot: Math.abs((toe - heel) * s - asked.length.foot), notch: Math.abs((skin[NOTCH * 3 + 1] - low) * s - askedNotch(p, asked)),
    volume: Math.abs((signedVolume(skin, DATA.indices) * s ** 3) / (weightOf(p) / bodyDensity(p.fat)) - 1),
    most: Math.max(...Array.from(body.numbers.subarray(1, 21), Math.abs)),
    tapes: Object.fromEntries(askedSizes(p).map(({ ring, want }) => [ring, (tape(ring, body.numbers).girth * s - want) * 100])),
  }
}

describe('people of the learned body', () => {
  for (const [name, people, size, number] of [
    ['200 drawn', drawn, { chest: 2.5, waist: 1.4, seat: 3.5, thigh: 1.9 }, 2.8],
    ['200 with the sliders anywhere', anywhere, { chest: 2.4, waist: 1.8, seat: 3.9, thigh: 1.9 }, 2.8],
    ['64 corners', corners, {}, 3.7],
  ] as const) test(`${name}: stature, volume, foot, notch, tape and no strange body`, () => {
    const all = people.map(look), worst = (key: 'stature' | 'volume' | 'foot' | 'notch') => Math.max(...all.map((a) => a[key]))
    expect(worst('stature')).toBeLessThan(0.002)
    expect(worst('volume')).toBeLessThan(0.001)
    expect(worst('foot')).toBeLessThan(0.001)
    expect(worst('notch')).toBeLessThan(0.003)
    for (const [ring, limit] of Object.entries(size)) expect(rms(all.map((a) => a.tapes[ring])), ring).toBeLessThan(limit)
    expect(all.filter((a) => a.most > number).length).toBeLessThanOrEqual(all.length * 0.01)
  })

  test('hips as wide as the survey says, narrower than the shoulders', () => {
    const arm = new Set(BONES.flatMap((name, i) => (/arm|hand|thumb|index|middle|ring|pinky/.test(name) ? [i] : [])))
    const trunk = Array.from({ length: DATA.count }, (_, v) => v).filter((v) => [0, 1, 2, 3].every((k) => DATA.skinWeight[v * 4 + k] < 0.05 || !arm.has(DATA.skinIndex[v * 4 + k])))
    for (const sex of [0, 1]) {
      const people = Array.from({ length: 30 }, (_, i) => createPerson(i + 1, { sex, age: 24 })).map((p) => {
        const { joined, measures: { heights, breadth } } = figure(p), asked = targets(p)
        const hip = 2 * Math.max(...trunk.filter((v) => joined.positions[v * 3 + 1] > heights.crotch - 0.01 && joined.positions[v * 3 + 1] < heights.iliocristale).map((v) => Math.abs(joined.positions[v * 3])))
        return { over: hip - asked.breadth.hip, share: hip / breadth.bideltoid }
      })
      const mean = (key: 'over' | 'share') => people.reduce((s, p) => s + p[key], 0) / people.length
      expect(Math.abs(mean('over'))).toBeLessThan(0.01)
      expect(mean('share')).toBeLessThan(0.85)
      if (sex === 0) expect(mean('share')).toBeGreaterThan(0.75)
    }
  })

  test('three necks, 15 mm apart or more', () => {
    const notch = [-2.5, 0, 2.5].map((neck) => learnedMeasures(createPerson(201, { proportions: { neck } })).heights.suprasternale)
    expect(notch[0] - notch[1]).toBeGreaterThan(0.015)
    expect(notch[1] - notch[2]).toBeGreaterThan(0.015)
  })

  test('the sizes it reports are the sizes of the skin', () => {
    for (const seed of [1, 2, 3]) {
      const f = figure(createPerson(seed)), skin = bare(DATA, f.body.numbers), at = (name: string) => f.rest[bone(name)]
      const knee = at('calf_l'), near: number[] = []
      for (let i = 0; i < skin.length; i += 3) {
        const y = (skin[i + 1] - f.body.floor) * f.body.scale
        if (skin[i] > 0 && Math.abs(y - knee[1]) < 0.01) near.push(skin[i] * f.body.scale)
      }
      // the knee joint lies inside the knee
      expect(knee[0]).toBeGreaterThan(Math.min(...near))
      expect(knee[0]).toBeLessThan(Math.max(...near))
      expect(at('foot_l')[2]).toBeCloseTo(0, 6)
    }
  })

  test('same record, same bytes, in under 100 ms', () => {
    const p = createPerson(31), a = figure(p), b = figure(p)
    // the quickest of five: one alone is slow whenever the machine is busy with something else
    const took = Math.min(...Array.from({ length: 5 }, () => { const start = performance.now(); figure(p); return performance.now() - start }))
    expect(a.joined.positions).toEqual(b.joined.positions)
    expect(a.joined.normals).toEqual(b.joined.normals)
    expect(a.hold(POSES.squat).positions).toEqual(b.hold(POSES.squat).positions)
    expect(took).toBeLessThan(100)
  })
})

describe('the skin', () => {
  test('is closed, weighted, dressed, and stands flat on the floor', () => {
    const { joined, measures } = figure(createPerson(12)), edges = new Map<string, number>()
    for (let i = 0; i < DATA.indices.length; i++) {
      const a = joined.indices[i], b = joined.indices[i % 3 === 2 ? i - 2 : i + 1], key = a < b ? `${a}:${b}` : `${b}:${a}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
    const open = [...edges.values()].filter((n) => n !== 2).length
    // the model's own eyes and mouth are open shells inside the head
    expect(open).toBe(bareOpenEdges)
    for (let v = 0; v < DATA.count; v++) expect(joined.skinWeight[v * 4] + joined.skinWeight[v * 4 + 1] + joined.skinWeight[v * 4 + 2] + joined.skinWeight[v * 4 + 3]).toBeCloseTo(1, 5)
    expect(joined.positions.every(Number.isFinite)).toBe(true)
    // the shoes come after the skin and go with foot and toes alone
    const worn = joined.positions.length / 3 - DATA.count
    expect(worn).toBeGreaterThan(0)
    for (let v = DATA.count; v < DATA.count + worn; v++) expect(joined.skinWeight[v * 4] + joined.skinWeight[v * 4 + 1]).toBeCloseTo(1, 5)
    const under = (z: number) => {
      let low = Infinity
      for (let i = 0; i < joined.positions.length; i += 3) if (joined.positions[i] > 0 && Math.abs(joined.positions[i + 2] - z) < 0.02) low = Math.min(low, joined.positions[i + 1])
      return Math.abs(low)
    }
    expect(under(measures.joints.heel[2] + 0.02)).toBeLessThan(0.003)
    expect(under(measures.joints.ball[2])).toBeLessThan(0.003)
  })

  test('the hand hangs with the thumb beside the index finger', () => {
    for (const seed of [1, 2, 3, 4]) {
      const { joined, rest } = figure(createPerson(seed))
      // the farthest skin from the last joint that this bone alone moves is the tip
      const tip = (name: string) => {
        let best = 0, at: number[] = []
        for (let v = 0; v < DATA.count; v++) {
          if (joined.skinIndex[v * 4] !== bone(name) || joined.skinWeight[v * 4] < 0.9) continue
          const p = Array.from(joined.positions.subarray(v * 3, v * 3 + 3)), far = Math.hypot(...p.map((c, k) => c - rest[bone(name)][k]))
          if (far > best) (best = far), (at = p)
        }
        return at
      }
      const thumb = tip('thumb_03_l')
      const finger = ['index_01_l', 'index_02_l', 'index_03_l'].map((n) => rest[bone(n)])
      expect(Math.min(...[...finger, tip('index_03_l')].map((p) => Math.hypot(...thumb.map((c, k) => c - p[k]))))).toBeLessThan(0.04)
    }
  })

  test('no lump stands at the root of the index finger, beside the fold of the thumb', () => {
    const ROOT = { l: [4715, 4716, 4717, 4718, 4719, 4765, 4766, 4771, 4809, 4810], r: [8046, 8047, 8048, 8049, 8050, 8096, 8097, 8102, 8140, 8141] }
    for (const o of [{ sex: 0, age: 25 }, { sex: 1, age: 25 }, { sex: 0, age: 50, fat: 0.44 }, { sex: 1, age: 28, fat: 0.1 }]) for (const [side, root] of Object.entries(ROOT)) {
      const { positions } = figure(createPerson(1, o)).joined, faces = new Map<string, number[]>()
      let sharpest = 0
      for (let t = 0; t < DATA.indices.length; t += 3) {
        const [a, b, c] = DATA.indices.subarray(t, t + 3), [p, q, r] = [a, b, c].map((v) => positions.subarray(v * 3, v * 3 + 3)), u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k])
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map((v, _, all) => v / Math.hypot(...all))
        for (const edge of [[a, b], [b, c], [c, a]]) {
          if (!edge.every((v) => root.includes(v))) continue
          const key = edge.sort((x, y) => x - y).join(), other = faces.get(key)
          if (other) sharpest = Math.max(sharpest, Math.acos(Math.min(1, n[0] * other[0] + n[1] * other[1] + n[2] * other[2])) / d)
          else faces.set(key, n)
        }
      }
      // it was 22 to 24 with the lump of the makers' net
      expect(sharpest, `${side} ${JSON.stringify(o)}`).toBeGreaterThan(1)
      expect(sharpest, `${side} ${JSON.stringify(o)}`).toBeLessThan(18)
    }
  })

  test('folds are exactly zero at rest', () => {
    const live = fold(FOLDS, { position: [], rotation: BONES.map(() => [0, 0, 0, 1]) }, 1, new Float32Array(DATA.count * 3).fill(1))
    expect(live.every((v) => v === 0)).toBe(true)
  })

  test('evening out the shoulder does nothing at rest and moves only the skin around it', () => {
    const f = figure(createPerson(3)), area = relaxed(f.joined.positions, f.joined.indices, f.rest, f.body.scale), offset = new Float32Array(DATA.count * 3)
    const settle = (rotations: Quat[]) => relax(area, f.joined.positions, f.joined.skinIndex, f.joined.skinWeight, skinMatrices(f.rest, forward(f.rest, { rotations, translation: [0, 0, 0] })), offset.fill(0))
    settle(BONES.map(() => [0, 0, 0, 1]))
    expect(Math.max(...offset.map(Math.abs))).toBeLessThan(1e-6)
    settle(localRotations(f.measures, POSES.armsUp))
    const reach = (v: number) => Math.min(...['upperarm_l', 'upperarm_r'].map((name) => Math.hypot(...f.rest[bone(name)].map((c, k) => c - f.joined.positions[v * 3 + k]))))
    const moved = Array.from({ length: DATA.count }, (_, v) => v).filter((v) => offset[v * 3] || offset[v * 3 + 1] || offset[v * 3 + 2])
    expect(moved.length).toBeGreaterThan(0)
    expect(Math.max(...moved.map(reach))).toBeLessThan(0.2)
  })

  // a bent trunk is tipped, so its band slides further over the coarse net; a shorter reach of the band would bring 0.5 mm but turns triangles over
  for (const [name, posture, usual] of [['straight', { back: 0, pelvis: 0, head: 0 }, 0.0005], ['bent', undefined, 0.0008]] as const) test(`the waistband is level at its height, and the ${name} body under it is the same wherever it lies`, () => {
    const changes: number[] = []
    let slope = 0
    for (const one of drawn.slice(0, 24)) {
      // the years bend a back too
      const p = posture ? { ...one, posture, age: Math.min(one.age, 30) } : one, body = solve(p, targets(p)), worn = learnedSkin(DATA, body).positions.subarray(0, DATA.count * 3), still = bare(DATA, body.numbers)
      const volume = signedVolume(still, DATA.indices) * body.scale ** 3
      if (body.bend) carry(body.bend, still, DATA.skinIndex, DATA.skinWeight, DATA.count)
      const low = still.reduce((a, v, i) => (i % 3 === 1 ? Math.min(a, v) : a), Infinity)
      for (let i = 0; i < still.length; i++) still[i] = (still[i] - [0, low, body.ankle][i % 3]) * body.scale
      if (body.bend) refill(DATA, still, volume)
      slope = Math.max(slope, ...DATA.band.hem.map((v) => Math.abs(worn[v * 3 + 1] - body.waistband)))
      for (let y = body.waistband - 0.08; y < body.waistband + 0.14; y += 0.01) {
        const [a, b] = [still, worn].map((q) => section(q, DATA.indices, [0, y, 0.02], [0, 1, 0]))
        changes.push(Math.abs(a.width - b.width) / 2, Math.abs(a.depth - b.depth) / 2)
      }
    }
    changes.sort((a, b) => a - b)
    console.log(`waistband of the ${name}, mm: 95 % under`, (changes[Math.floor(changes.length * 0.95)] * 1000).toFixed(2), 'worst', (changes.at(-1)! * 1000).toFixed(2))
    expect(slope).toBeLessThan(0.001)
    expect(changes[Math.floor(changes.length * 0.95)]).toBeLessThan(usual)
    // a crease in the flank of a heavy person that lies between two rows
    // 3.0 until fatPattern reached both ends of real people; the worst of these 24 is now at 3.14
    expect(changes.at(-1)).toBeLessThan(0.0032)
  }, 30_000)

  test('few edges fold over in the hard poses, worst of 40 drawn people', () => {
    const both = (part: NonNullable<Angles['l']>): Angles => ({ l: part, r: part })
    const poses: [Angles, number][] = [[POSES.armsUp, 6], [POSES.armsSide, 2], [both({ arm: { flex: 90 * d, elbow: 6 * d } }), 16], [both({ arm: { flex: 120 * d, elbow: 6 * d } }), 12], [POSES.squat, 34]]
    const worst = poses.map(() => 0), people = drawn.slice(0, 40).map(figure)
    for (const f of people) poses.forEach(([angles], i) => (worst[i] = Math.max(worst[i], folded(f.joined.positions, f.hold(angles).positions))))
    console.log('folded edges, worst of 40:', worst.join(' '))
    poses.forEach(([, limit], i) => expect(worst[i]).toBeLessThanOrEqual(limit))
  }, 60_000)
})

const bareOpenEdges = (() => {
  const seen = new Map<number, number>(), key = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b)
  DATA.indices.forEach((a, i) => seen.set(key(a, DATA.indices[i % 3 === 2 ? i - 2 : i + 1]), (seen.get(key(a, DATA.indices[i % 3 === 2 ? i - 2 : i + 1])) ?? 0) + 1))
  return [...seen.values()].filter((n) => n !== 2).length
})()

/** Neighbours that face apart by more than 120 degrees now and did not lean apart before. The head is left out, and so is the shoe: the shin goes into its collar. */
const across = (() => {
  const open = new Map<number, number>(), pairs: [number, number][] = [], head = bone('head')
  for (let i = 0; i < DATA.indices.length; i += 3) {
    if (DATA.skinIndex[DATA.indices[i] * 4] === head || DATA.mark[i / 3] === MARK.shoe || DATA.mark[i / 3] === MARK.sole) continue
    for (let k = 0; k < 3; k++) {
      const a = DATA.indices[i + k], b = DATA.indices[i + ((k + 1) % 3)], key = Math.min(a, b) * 65536 + Math.max(a, b), other = open.get(key)
      if (other === undefined) open.set(key, i)
      else pairs.push([other, i])
    }
  }
  return pairs
})()
function folded(still: Float32Array, now: Float32Array): number {
  const face = (p: Float32Array, i: number) => {
    const [a, b, c] = [DATA.indices[i] * 3, DATA.indices[i + 1] * 3, DATA.indices[i + 2] * 3]
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], w = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1
    return n.map((v) => v / l)
  }
  const lean = (p: Float32Array, i: number, j: number) => {
    const a = face(p, i), b = face(p, j)
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  }
  return across.filter(([i, j]) => lean(now, i, j) < -0.5 && lean(still, i, j) > 0).length
}

describe('movement reads the finished body', () => {
  test('no size that src/motion and src/life read still comes from the formula', () => {
    const person = createPerson(1), body = solve(person), read = new Set<string>()
    // everything the formula says is made unusable; the bones and the skin must fill in what movement reads
    const spoil = <T,>(v: T): T => (typeof v === 'number' ? NaN : Array.isArray(v) ? v.map(spoil) : Object.fromEntries(Object.entries(v as object).map(([k, w]) => [k, spoil(w)]))) as T
    const asked = targets(person), kept = learnedMeasures(person, { ...spoil(asked), stature: person.height, weight: weightOf(person), bmi: asked.bmi }, body)
    const watch = <T extends object>(o: T, path: string): T => new Proxy(o, {
      get(t, k) {
        const v = Reflect.get(t, k)
        if (typeof k !== 'string') return v
        if (typeof v === 'number') read.add(`${path}${k}`), expect(v, `${path}${k}`).not.toBeNaN()
        return v !== null && typeof v === 'object' && path.split('.').length < 3 ? watch(v, `${path}${k}.`) : v
      },
    })
    const rig = createRig(watch(kept, ''))
    for (const name of Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[]) record(rig, person, SCENARIOS[name].script, 2)
    const life = new Life(person, watch(kept, ''), { id: 'a' }), mover = new Mover(rig, person)
    for (let i = 0; i < 120; i++) mover.advance(1 / 60, life.step(1 / 60, mover.current, []))
    expect([...read].some((k) => k.startsWith('joints.hip'))).toBe(true)
    expect(read.size).toBeGreaterThan(10)
  }, 60_000)
})

describe('the data files', () => {
  const folder = new URL('./data/', import.meta.url), manifest = JSON.parse(readFileSync(new URL('MANIFEST.json', folder), 'utf8'))
  test('are the ones in the manifest and carry their notice', () => {
    expect(Object.keys(manifest.files)).toHaveLength(3)
    for (const [name, { bytes, sha256 }] of Object.entries(manifest.files) as [string, { bytes: number; sha256: string }][]) {
      const file = readFileSync(new URL(name, folder))
      expect(file.length, name).toBe(bytes)
      expect(createHash('sha256').update(file).digest('hex'), name).toBe(sha256)
    }
    expect(manifest.notice).toContain('Copyright (c) Meta Platforms, Inc. and affiliates')
    expect(Object.keys(manifest.makers)).toEqual(['model', 'rig.npz', 'lod2.npz'])
  })
  test('the licence is complete', () => {
    const text = readFileSync(new URL('../../docs/licences/mhr.txt', import.meta.url), 'utf8')
    for (const part of ['Copyright (c) Meta Platforms, Inc. and affiliates.', 'Changes made here', 'Apache License', 'END OF TERMS AND CONDITIONS']) expect(text).toContain(part)
  })
  test('a file cut short is an error, never another body', async () => {
    const whole = readFileSync(new URL('person-2.bin', folder))
    await expect(readSkin(whole.subarray(0, whole.length >> 1))).rejects.toThrow()
    await expect(readFolds(new Uint8Array())).rejects.toThrow()
  })
})
