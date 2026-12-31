/** Motion of the actual shirt relative to the pelvis. A change in root
 * position (a running stride, a stair) is not a jump in the cloth.
 * node tools/clothes/steps.ts <seed> <cut> [actions...]
 * Set SAVE_STEPS to capture the plain fit, then CHECK_STEPS to compare
 * each stitch on the same frame in a second checkout.
 *
 * Copy this tool alone to tools/clothes in the reference checkout.
 * For each seed in models, run SAVE_STEPS=/path/to/dir node tools/clothes/steps.ts <seed> plain.
 * Back here, CHECK_STEPS=/path/to/dir vitest run src/clothes/waist.test.ts
 * includes the full matrix. STEP_LOGS optionally stores one CSV per fit. */
import { readFileSync, writeFileSync } from 'node:fs'
import { Vector3, type SkinnedMesh } from 'three/webgpu'
import { bone } from '../../src/body/skeleton.ts'
import * as piecesOf from '../../src/character/lists.ts'
import { createCharacter } from '../../src/character/character.ts'
import { createPerson, limits } from '../../src/person/person.ts'
import type { Human } from '../../src/three/people.ts'
import { unseen } from '../../src/three/testing.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'

const max = limits(30, 1)
const heavy = { age: 30, sex: 1, fat: max.fat[1], muscle: max.muscle[1] }
export const models = [createPerson(7), createPerson(101), createPerson(76, { ...heavy, height: 1.77 }), createPerson(2),
  createPerson(77, { sex: 0, height: 1.40 }), createPerson(78, { ...heavy, height: 2.08 }), createPerson(80, { age: 80, sex: 0 })]
export const combinations = ['plain', 'short', 'long', 'both'] as const
export type Combination = typeof combinations[number]
export const actions = ['up', 'down', 'run', '0.25', '0.5', '1', 'box'] as const
type Action = typeof actions[number]
export const box = { size: [0.34, 0.28, 0.28], mass: 8 } as const

export function panel(human: Human) {
  const { body, built } = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[human.person.seed]
  const shirt = built.outfit!.shirt
  const vertices = Array.from({ length: shirt.outer }, (_, v) => v)
    .filter(v => shirt.arm[v] < 0.4 && shirt.positions[3 * v + 2] >= -0.07)
  let mesh!: SkinnedMesh
  human.object.traverse(o => {
    const m = o as SkinnedMesh
    if (!mesh && m.geometry?.hasAttribute('cut')) mesh = m
  })
  const hip = body.mesh.skeleton.bones[bone('pelvis')], point = new Vector3(), origin = new Vector3()
  const positions = mesh.geometry.getAttribute('position')
  const previous = new Float32Array(3 * vertices.length)
  function measure(out?: Float32Array) {
    human.object.updateMatrixWorld(true)
    origin.setFromMatrixPosition(hip.matrixWorld)
    for (let j = 0; j < vertices.length; j++) {
      const v = vertices[j], i = 3 * j
      point.fromBufferAttribute(positions, v)
      mesh.applyBoneTransform(v, point).applyMatrix4(mesh.matrixWorld).sub(origin)
      if (out) out[j] = 1000 * Math.sqrt((point.x - previous[i]) ** 2 + (point.y - previous[i + 1]) ** 2 + (point.z - previous[i + 2]) ** 2)
      point.toArray(previous, i)
    }
  }
  measure()
  return { vertices, measure, positions: previous, origin }
}

export interface Steps { name: string; frame: number; peak: number; vertex: number; extra: number; where: number }
export type Reference = Map<string, Float32Array>
export async function steps(seed: number, cut: Combination, sequence: readonly Action[] = actions, compare?: Reference, save?: Reference) {
  const person = models.find(p => p.seed === seed)!
  const people = await unseen(), result: Steps[] = []
  const pieces = cut === 'plain' ? undefined : createCharacter({ person, clothes: {
    top: cut === 'short' ? {} : { piece: piecesOf.LONG }, bottom: cut === 'long' ? {} : { piece: piecesOf.SHORT },
  } }).clothes
  try {
    await people.bring('crouch')
    await people.bring('stairs')
    for (const action of sequence) {
      const human = await people.add(person, pieces ? { clothes: { pieces } } : {})
      await human.ready
      people.step(0)
      const { measure, vertices } = panel(human)
      const delta = new Float32Array(vertices.length)
      function frame(name: string, i: number) {
        people.step(1 / 60)
        measure(delta)
        const key = name + '#' + i, base = compare?.get(key)
        if (compare && base?.length !== delta.length) throw new Error('Missing or mismatched reference at ' + key)
        save?.set(key, delta.slice())
        let peak = 0, vertex = 0, extra = 0, where = 0
        for (let j = 0; j < delta.length; j++) {
          if (!Number.isFinite(delta[j])) throw new Error('Non-finite step at ' + key)
          if (delta[j] > peak) { peak = delta[j]; vertex = vertices[j] }
          if (base && delta[j] - base[j] > extra) { extra = delta[j] - base[j]; where = vertices[j] }
        }
        result.push({ name, frame: i, peak, vertex, extra, where })
      }
      if (action === 'box' || action === 'up' || action === 'down') {
        for (const name of action === 'box' ? ['take', 'put'] as const : [action]) {
          const job = name === 'take' ? human.do('take', { thing: box }) : name === 'put' ? human.do('put') : human.do('stairs', { count: 4, direction: name })
          for (let i = 1; i <= 600 && job.status === 'running'; i++) frame(name, i)
          if (job.status !== 'done') throw new Error(name + ': ' + job.error)
        }
      } else {
        if (action === 'run') human.do('run')
        else human.do('crouch', { depth: Number(action) })
        for (let i = 1; i <= (action === 'run' ? 240 : 150); i++) frame(action, i)
        human.stop()
        for (let i = 1; i <= 120; i++) frame(action + '-stop', i)
      }
      people.remove(human)
    }
    return result
  } finally { people.dispose() }
}

export function reference(id: string) {
  const check: Reference | undefined = process.env.CHECK_STEPS ? new Map() : undefined
  if (check) {
    const rows = readFileSync(process.env.CHECK_STEPS! + '/' + id + '.csv', 'utf8').trim().split('\n')
    const b = readFileSync(process.env.CHECK_STEPS! + '/' + id + '.f32')
    const p = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4), n = p.length / rows.length
    rows.forEach((row, i) => check.set(row, p.subarray(i * n, (i + 1) * n)))
  }
  return check
}

if (import.meta.main) {
  const [id, cut, ...names] = process.argv.slice(2)
  const save: Reference | undefined = process.env.SAVE_STEPS ? new Map() : undefined
  const check = cut === 'plain' ? reference(id) : undefined
  const rows = await steps(Number(id), cut as Combination, names.length ? names as Action[] : actions, check, save)
  for (const row of rows) console.log([id, cut, ...Object.values(row)].join(','))
  if (save) {
    writeFileSync(process.env.SAVE_STEPS! + '/' + id + '.csv', [...save.keys()].join('\n'))
    writeFileSync(process.env.SAVE_STEPS! + '/' + id + '.f32', Buffer.concat([...save.values()].map(a => Buffer.from(a.buffer))))
  }
}
