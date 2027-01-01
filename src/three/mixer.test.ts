import { describe, expect, test, vi } from 'vitest'
import { figure, FOLDS } from '../../tools/preview/subjects/learned.ts'
import * as folds from '../body/folds.ts'
import type { Angles } from '../body/joints.ts'
import { forward, skinMatrices } from '../body/pose.ts'
import { grounded, POSES } from '../body/poses.ts'
import { bone, BONES } from '../body/skeleton.ts'
import { vertexNormals } from '../person/part.ts'
import { fromQuery } from '../person/url.ts'
import { mixer } from './mixer.ts'
import { createCharacter } from '../index.ts'
import { unseen } from './testing.ts'

// A high collar hides enough skin that one ring of neighbors can exceed the allowance
// for sharing folds. The same cut on the same body must still share its packed data.
test('two people in identical turtlenecks use one division of the folds', async () => {
  const people = await unseen(), split = vi.spyOn(folds, 'parted')
  try {
    const dressed = createCharacter({ person: { seed: 7 }, clothes: { top: { piece: 'turtleneck' } } })
    await people.add(dressed)
    await people.add(dressed)
    expect(split).toHaveBeenCalledTimes(1)
  } finally {
    split.mockRestore()
    people.dispose()
  }
})

const d = Math.PI / 180
const PEOPLE = { shorts: 's=7', lean: 's=1&sx=1&a=28&h=1.78&f=0.1&m=21', muscular: 's=15&sx=1&a=35&h=1.74&f=0.13&m=24', heavy: 's=1&sx=1&a=45&h=1.72&f=0.38&m=22', old: 's=7&sx=1&a=78&h=1.70&f=0.24&m=18', 'lean woman': 's=4&sx=0&a=25&h=1.68&f=0.18&m=15.5', 'heavy woman': 's=16&sx=0&a=50&h=1.62&f=0.44&m=18.5' }
const knee = (deg: number): Angles => ({ l: { leg: { flex: (deg / 2) * d, knee: deg * d } } }), elbow = (deg: number): Angles => ({ l: { arm: { flex: (90 - deg / 2) * d, elbow: deg * d } } })
const POSED: Record<string, Angles> = { 'knee 60': knee(60), 'knee 90': knee(90), 'knee 120': knee(120), squat: POSES.squat, 'knee 150': knee(150), 'elbow 90': elbow(90), 'elbow 140': elbow(140) }

/** The joints whose light comes from the bent skin: how each is held, and the bones on its two sides. docs/body-base.md says what the others are off by. */
const JOINTS: Record<string, [Angles, RegExp, RegExp]> = {
  neck: [{ neck: { flex: 28 * d, twist: 30 * d }, head: { flex: 28 * d, twist: 30 * d } }, /^(neck|head)/, /^(clavicle|spine)/],
  shoulder: [POSES.armsUp, /^upperarm/, /^(clavicle|spine)/],
  elbow: [elbow(140), /^upperarm/, /^lowerarm/],
  knee: [POSES.squat, /^thigh/, /^calf/],
}

/** The skin as the screen has it: where it lies, which way it faces for the light, and which way it really faces. */
function screen(query: string) {
  const { joined, measures, rest, body, pose } = figure(fromQuery(query)), { positions, skinIndex, skinWeight, indices } = joined, normals = vertexNormals(positions, indices), count = positions.length / 3
  const { live, mix } = mixer({ ...joined, normals }, rest, FOLDS, body.scale, {})
  // a kneecap is 4 to 5 cm wide; further out the crease behind a knee bent to its end begins
  const about = (joint: string, front: number) => {
    const at = rest[bone(joint)], s = body.scale, all = Array.from({ length: count }, (_, v) => v)
    return new Set(all.filter((v) => Math.abs(positions[v * 3] - at[0]) < 0.035 * s && Math.abs(positions[v * 3 + 1] - at[1]) < 0.09 * s && (positions[v * 3 + 2] - at[2]) * front > 0.02 * s))
  }
  const between = (one: RegExp, other: RegExp) => {
    const names = Array.from({ length: count }, (_, v) => [0, 1, 2, 3].filter((k) => skinWeight[v * 4 + k] > 0).map((k) => BONES[skinIndex[v * 4 + k]]))
    return new Set(names.flatMap((bones, v) => (bones.some((n) => one.test(n)) && bones.some((n) => other.test(n)) ? [v] : [])))
  }
  const hold = (angles: Angles) => {
    const held = grounded(measures, angles), m = skinMatrices(rest, forward(rest, held)), lit = new Float32Array(count * 3), skin = pose(held).positions
    mix(held)
    for (let v = 0; v < count; v++) {
      const n = [0, 1, 2].map((k) => normals[v * 3 + k] + live.array[v * 6 + 3 + k]), to = [0, 0, 0]
      for (let k = v * 4; k < v * 4 + 4; k++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) to[r] += skinWeight[k] * m[skinIndex[k] * 12 + r * 4 + c] * n[c]
      lit.set(to.map((c) => c / Math.hypot(...to)), v * 3)
    }
    return { skin, lit, real: vertexNormals(skin, indices) }
  }
  /** how sharply the light says the skin goes in, one over the radius in metres, along the edges of these vertices */
  const dent = ({ skin, lit }: ReturnType<typeof hold>, where: Set<number>) => {
    let worst = 0
    indices.forEach((a, i) => {
      const b = indices[i % 3 === 2 ? i - 2 : i + 1]
      if (!where.has(a) || !where.has(b)) return
      const edge = [0, 1, 2].map((k) => skin[b * 3 + k] - skin[a * 3 + k])
      worst = Math.max(worst, -edge.reduce((sum, e, k) => sum + e * (lit[b * 3 + k] - lit[a * 3 + k]), 0) / edge.reduce((sum, e) => sum + e * e, 0))
    })
    return worst
  }
  const astray = ({ lit, real }: ReturnType<typeof hold>, where: Set<number>) => Math.max(...[...where].map((v) => Math.acos(Math.min(1, lit[v * 3] * real[v * 3] + lit[v * 3 + 1] * real[v * 3 + 1] + lit[v * 3 + 2] * real[v * 3 + 2])) / d))
  return { between, hold, dent, astray, cap: about('calf_l', 1), tip: about('lowerarm_l', -1) }
}

describe('a bent joint takes the light of the shape it has', () => {
  test.each(Object.entries(PEOPLE))('%s', (_, query) => {
    const { between, hold, dent, astray, cap, tip } = screen(query), standing = dent(hold({}), cap)
    expect(cap.size).toBeGreaterThan(20)
    expect(tip.size).toBeGreaterThan(5)
    for (const [name, angles] of Object.entries(POSED)) {
      const held = hold(angles)
      expect(astray(held, name.startsWith('elbow') ? tip : cap), name).toBeLessThan(5)
      // bending pulls the skin tight over the kneecap: no hollow there is deeper than the ones beside it when standing
      if (!name.startsWith('elbow')) expect(dent(held, cap), name).toBeLessThan(standing + 1)
    }
    for (const [name, [angles, one, other]] of Object.entries(JOINTS)) {
      const skin = between(one, other)
      expect(skin.size, name).toBeGreaterThan(100)
      expect(astray(hold(angles), skin), name).toBeLessThan(10)
    }
  })
})
