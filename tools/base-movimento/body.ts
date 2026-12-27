/**
 * The learned body, dressed, for any person of ours and any frame of movement.
 * Its scripts are copied from tag body-base-1 and the plan of the learned body into out/base-movimento/corpo (README).
 */
import { readFileSync } from 'node:fs'
import type { Angles } from '../../src/body/joints.ts'
import type { World } from '../../src/body/pose.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createRig, type Rig } from '../../src/motion/solver.ts'
import { measure, type Measures } from '../../src/person/measure.ts'
import { createPerson, type Person, type PersonPatch } from '../../src/person/person.ts'
import type { Vec3 } from '../../src/person/vec.ts'
import type { PreviewMesh } from '../preview/raster.ts'

process.env.RAMP = '1.6'
;(globalThis as any).REACH = 0
const FROM = '../../out/base-movimento/corpo/'
const { solve: sizeOf } = await import(`${FROM}probe/final/solve2.ts`)
const { direct, meshOf } = await import(`${FROM}probe/q2/direct-reach.ts`)
const { loadMhr, mhrShape } = await import(`${FROM}m/tools/base-corpo/mhr.ts`)
const m = loadMhr(2), d = direct(m, { about: 0.57 })
const J = (n: string) => m.joints.indexOf(n)

const SKIN = [0.56, 0.44, 0.37], SHIRT = [0.27, 0.34, 0.42], SHORTS = [0.15, 0.16, 0.19], SHOE = [0.09, 0.09, 0.1]

export interface Someone {
  person: Person
  measures: Measures
  rig: Rig
  /** skin of a posed frame; the pelvis goes where the movement puts it */
  mesh: (angles: Angles, world: World) => Float32Array
  dressed: (positions: Float32Array) => PreviewMesh
}

const ancestry = (b: number): string => (b < 0 ? '' : `${m.joints[b]} ${ancestry(m.parents[b])}`)
const share = (test: RegExp) => {
  const on = m.joints.map((_: string, b: number) => test.test(ancestry(b)))
  return Float32Array.from({ length: m.base.length / 3 }, (_, v) => [0, 1, 2, 3].reduce((s, k) => s + (on[m.skinIndex[v * 4 + k]] ? m.skinWeight[v * 4 + k] : 0), 0))
}
const ARM = share(/_uparm/), FOOT = share(/_foot|talocrural|subtalar|transversetarsal|_ball/)

export function someone(patch: PersonPatch, seed = 1): Someone {
  const person = createPerson(seed, patch), own = measure(person), r = sizeOf(person)
  const sizes = r.x.slice(21, 30), id = new Float64Array(45)
  id.set(r.x.slice(1, 21))
  const shape = mhrShape(m, id), rest = d.state(own, {}, sizes, true), still: Float32Array = meshOf(m, shape, rest)
  let low = Infinity
  for (let i = 1; i < still.length; i += 3) low = Math.min(low, still[i])
  const ankle = rest.state.position[J('l_foot')]
  const at = (n: string): Vec3 => {
    const q = rest.state.position[J(n)]
    return [(q[0] / 100) * r.s, (q[1] / 100 - low) * r.s, ((q[2] - ankle[2]) / 100) * r.s]
  }
  const measures = structuredClone(own), j = measures.joints as unknown as Record<string, Vec3>, o = own.joints
  const neck = at('c_neck'), head = at('c_head')
  Object.assign(j, {
    pelvis: at('root'), spine_01: at('c_spine1'), spine_02: at('c_spine2'), spine_03: at('c_spine3'), neck_01: neck, neck_02: neck.map((v, k) => (v + head[k]) / 2), head,
    clavicle: at('l_clavicle'), shoulder: at('l_uparm'), elbow: at('l_lowarm'), wrist: at('l_wrist'), hip: at('l_upleg'), knee: at('l_lowleg'), ankle: at('l_foot'),
  })
  for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'neck_02', 'head']) j[n][0] = 0
  j.knee[0] = j.ankle[0] = j.hip[0]
  j.ball = [j.ankle[0], at('l_ball')[1], j.ankle[2] + o.ball[2] - o.ankle[2]]
  j.heel = [j.ankle[0], 0.02, j.ankle[2] + o.heel[2] - o.ankle[2]]
  j.toe = [j.ball[0], 0.014, j.ankle[2] + o.toe[2] - o.ankle[2]]
  const rig = createRig(measures)

  // painted clothes: a sleeveless shirt, shorts and closed shoes, decided on the body at rest
  const hip = at('l_upleg')[1] / r.s, shoulder = at('l_uparm')[1] / r.s, knee = at('l_lowleg')[1] / r.s, nape = neck[1] / r.s, wide = at('l_uparm')[0] / r.s
  const colors = new Float32Array(still.length)
  for (let v = 0; v < still.length / 3; v++) {
    const x = Math.abs(still[v * 3]), y = still[v * 3 + 1] - low
    const level = (y - hip) / (shoulder - hip)
    let c = SKIN
    if (FOOT[v] > 0.5 && y < 0.09) c = SHOE
    else if (ARM[v] < 0.45 && level < 0.2 && y > knee + (hip - knee) * 0.42) c = SHORTS
    else if (ARM[v] < 0.42 && level >= 0.2 && (level < 0.72 || x < wide * 0.93) && y < nape + 0.012 - Math.max(0, 0.05 - Math.abs(x - 0.02)) * 0.6) c = SHIRT
    colors.set(c, v * 3)
  }
  return {
    person, measures, rig,
    mesh(angles, world) {
      const s = d.state(measures, angles, sizes), p: Float32Array = meshOf(m, shape, s), root = s.state.position[J('root')], to = world.position[bone('pelvis')]
      const by = [0, 1, 2].map((k) => to[k] - (root[k] / 100) * r.s)
      for (let i = 0; i < p.length; i++) p[i] = p[i] * r.s + by[i % 3]
      return p
    },
    dressed: (positions) => ({ positions, indices: m.triangles, colors, edges: new Uint32Array() }) as unknown as PreviewMesh,
  }
}

export const CURVES = JSON.parse(readFileSync(new URL('./data/curves.json', import.meta.url), 'utf8'))
export const PIECES = JSON.parse(readFileSync(new URL('./data/pieces.json', import.meta.url), 'utf8'))
