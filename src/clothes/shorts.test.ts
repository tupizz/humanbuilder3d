/** The learned fit can lose a fold, the first preview can discard it, and
 * one edge of the hem can jump even when the shirt clears both legs. */
import { Matrix4, Vector3, type SkinnedMesh } from 'three/webgpu'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { shortsProfile } from '../../tools/clothes/shorts.ts'
import { models } from '../../tools/clothes/steps.ts'
import { thigh } from '../../tools/clothes/thigh.ts'
import { base, cut, data, folds, plan } from '../../tools/levels/people.ts'
import { bone } from '../body/skeleton.ts'
import { createCharacter } from '../character/character.ts'
import { weigh } from '../index.ts'
import { here } from '../motion/analyse.ts'
import { createPerson, limits } from '../person/person.ts'
import { shapeWhole } from '../person/whole.ts'
import type { Human } from '../three/people.ts'
import { threaded, unseen, type Made } from '../three/testing.ts'
import type { OnStage } from '../viewer/person/figure.ts'
import { patterns } from './middle.ts'
import { learning, lying, moving } from './moves.ts'
import { outfit } from './outfit.ts'
import { atOnce } from './ride.ts'
import { usual } from './usual.ts'

const shorts = { bottom: { piece: 'shorts' } } as const
const stage = (human: Human) => (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[human.person.seed]
function garments(human: Human) {
  const meshes: SkinnedMesh[] = []
  human.object.traverse(o => {
    const mesh = o as SkinnedMesh
    if (mesh.geometry?.hasAttribute('cut')) meshes.push(mesh)
  })
  return meshes
}

test('the learned shorts reproduce their fitting poses', () => {
  const person = createPerson(7), { body, measures, scale } = shapeWhole(data, base, plan, person)
  const pattern = patterns(data, cut)({ long: false, short: true, shoe: 'plain', sock: undefined })
  const worn = outfit(pattern, body, measures), poses = usual(measures, person, here)
  const fit = lying(worn, body, measures, folds, scale), exact: Float32Array[] = []
  const moves = atOnce(learning(worn, body, measures, folds, scale, poses, pose => {
    const fitted = fit(pose)
    exact.push(fitted.slice())
    return fitted
  }))
  const move = moving(moves), cloth = new Float32Array(moves.mean.length)
  const legs = [...new Set(worn.worn)].filter(v => v < worn.trousers.outer)
  const peaks = poses.map((pose, t) => {
    expect(move(pose, cloth)).toBe(0)
    let peak = 0
    for (const v of legs) {
      const i = worn.shirt.positions.length + 3 * v
      peak = Math.max(peak, Math.hypot(cloth[i] - exact[t][i], cloth[i + 1] - exact[t][i + 1], cloth[i + 2] - exact[t][i + 2]))
    }
    return peak * 1000
  }).sort((a, b) => a - b)
  // Sixteen shapes approximate the full set of poses.
  expect(peaks[Math.floor(peaks.length / 2)], 'median worst stitch in mm').toBeLessThan(4)
})

const male = limits(30, 1)
const thin = createPerson(16, { sex: 1, age: 22, height: 1.98, fat: male.fat[0], muscle: male.muscle[0] })

// In side view a step can show below a perfectly covered waistband.
// Follow the leading knee and sample only up to the edge of the shirt.
function frontProfile(human: Human) {
  human.object.updateMatrixWorld(true)
  const { body, built } = stage(human), worn = built.outfit!, point = new Vector3()
  const J = body.mesh.skeleton.bones.map(b => point.setFromMatrixPosition(b.matrixWorld).toArray())
  const [high, low] = garments(human).map(mesh => {
    const position = mesh.geometry.getAttribute('position'), out = new Float32Array(position.count * 3)
    for (let v = 0; v < position.count; v++) {
      point.fromBufferAttribute(position, v)
      mesh.applyBoneTransform(v, point).applyMatrix4(mesh.matrixWorld).toArray(out, v * 3)
    }
    return out
  })
  const left = J[bone('calf_l')][2] > J[bone('calf_r')][2]
  return shortsProfile({ worn, J, high, low }, left).traces[0]
}

for (const person of [...models.filter(p => p.seed === 7 || p.seed === 76), thin]) describe('walking on ' + person.seed, () => {
  let peak = 0
  const profiles: number[][] = []
  beforeAll(async () => {
    const people = await unseen()
    try {
      const human = await people.add(person, { clothes: { pieces: createCharacter({ person, clothes: shorts }).clothes } })
      await human.ready
      people.step(0)
      const check = thigh(human)
      human.do('walk')
      for (let i = 1; i <= 123; i++) {
        people.step(1 / 60)
        if (i >= 60 && i % 6 === 0) peak = Math.max(peak, check(true)[0])
        if ([60, 78, 96, 105, 114, 123].includes(i)) profiles.push(frontProfile(human))
      }
    } finally { people.dispose() }
  }, 60_000)
  test('the shirt covers the shorts through a stride', () => {
    expect(peak, 'visible penetration in mm').toBeLessThanOrEqual(0.5)
  })
  test('the shorts hang straight between the two hems in side view', () => {
    // The samples are 20 mm apart. The tall lean walker bows furthest
    // from the line between the visible ends (13.8 mm, 37 with the step).
    expect(profiles).toHaveLength(6)
    let worst = 0
    for (const row of profiles) {
      expect(row.length).toBeGreaterThan(5)
      const slope = (row.at(-1)! - row[0]) / (row.length - 1)
      row.forEach((z, i) => { worst = Math.max(worst, Math.abs(z - row[0] - slope * i)) })
    }
    expect(worst, 'deviation in mm').toBeLessThan(16)
  })
})

test('the first weight preview moves the shorts and shirt with the skin', async () => {
  const workers: Made[] = [], people = await unseen({ hold: true, worker: threaded(workers) })
  try {
    const human = await people.add(createCharacter({ person: { seed: 7 }, clothes: shorts }))
    people.hold(human)
    await human.ready
    await vi.waitFor(() => expect(workers.some(w => w.said.some(m => m.what === 'holds'))).toBe(true), { timeout: 30_000 })
    for (let i = 0; i < 120; i++) people.step(1 / 60)
    const { body } = stage(human), meshes = [body.mesh, ...garments(human)]
    const point = new Vector3()
    const snapshot = () => {
      human.object.updateMatrixWorld(true)
      return meshes.map(mesh => {
        const g = mesh.geometry, pos = g.getAttribute('position'), face = g.getAttribute('cut')
        const live = g.getAttribute('liveOffset'), ids = g.getIndex()!.array
        const parts = g.groups.length ? g.groups : [g.drawRange]
        const out = new Float32Array(pos.count * 3)
        for (const { start, count } of parts) for (const v of new Set(ids.subarray(start, start + count))) {
          if (face && face.getZ(v) < 0.5) continue
          point.fromBufferAttribute(pos, v)
          if (live) point.set(point.x + live.getX(v), point.y + live.getY(v), point.z + live.getZ(v))
          mesh.applyBoneTransform(v, point).applyMatrix4(mesh.matrixWorld).toArray(out, 3 * v)
        }
        return out
      })
    }
    const before = snapshot()
    const change = people.change(human, { weight: weigh(human.person) + 0.5 })
    await vi.waitFor(() => expect(human.shown).not.toBe(human.person), { interval: 5, timeout: 5000 })
    people.step(0)
    const [skin, shirt, legs] = snapshot().map((p, j) => {
      let peak = 0
      for (let i = 0; i < p.length; i += 3) peak = Math.max(peak, Math.hypot(p[i] - before[j][i], p[i + 1] - before[j][i + 1], p[i + 2] - before[j][i + 2]))
      return 1000 * peak
    })
    await change
    expect(Math.max(shirt, legs), 'skin, shirt and shorts in mm ' + [skin, shirt, legs]).toBeLessThan(skin + 2)
  } finally { people.dispose() }
})

test.each([7, 78])('the hem follows each thigh down and back from a half squat on %i', async seed => {
  const people = await unseen()
  try {
    await people.bring('crouch')
    const person = models.find(p => p.seed === seed)!
    const human = await people.add(person, { clothes: { pieces: createCharacter({ person, clothes: shorts }).clothes } })
    await human.ready
    people.step(0)
    const { body, built } = stage(human), { trousers } = built.outfit!
    const mesh = garments(human)[1], position = mesh.geometry.getAttribute('position')
    const thighs = ['thigh_l', 'thigh_r'].map(name => body.mesh.skeleton.bones[bone(name)])
    const point = new Vector3(), previous = new Float32Array(trousers.outer * 3)
    function step() {
      human.object.updateMatrixWorld(true)
      const inverse = thighs.map(b => new Matrix4().copy(b.matrixWorld).invert().multiply(mesh.matrixWorld))
      let peak = 0
      for (let v = 0; v < trousers.outer; v++) {
        if (!trousers.leg[v]) continue
        point.fromBufferAttribute(position, v)
        mesh.applyBoneTransform(v, point).applyMatrix4(inverse[trousers.leg[v] > 0 ? 0 : 1])
        peak = Math.max(peak, Math.hypot(point.x - previous[3 * v], point.y - previous[3 * v + 1], point.z - previous[3 * v + 2]))
        point.toArray(previous, 3 * v)
      }
      return 1000 * peak
    }
    step()
    human.do('crouch', { depth: 0.5 })
    for (const phase of ['down', 'up']) {
      if (phase === 'up') human.stop()
      let peak = 0
      for (let i = 0; i < 140; i++) {
        people.step(1 / 60)
        peak = Math.max(peak, step())
      }
      expect.soft(peak, phase + ' in mm').toBeLessThan(30)
    }
  } finally { people.dispose() }
})
