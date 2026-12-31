/** node tools/clothes/waist.ts [seeds]. Project the two front panels from 8 degrees above. */
import { Vector3, type SkinnedMesh } from 'three/webgpu'
import { grounded, POSES } from '../../src/body/poses.ts'
import { bone } from '../../src/body/skeleton.ts'
import { createPerson, limits } from '../../src/person/person.ts'
import { unseen } from '../../src/three/testing.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'
import type { Human } from '../../src/three/people.ts'

export const subjects = [7, 101, 76, 2, 10]
const heaviest = limits(30, 1)
export const subject = (seed: number) => seed === 76 ? createPerson(seed, { age: 30, sex: 1, height: 1.77, fat: heaviest.fat[1], muscle: heaviest.muscle[1] }) : createPerson(seed)
export const box = { size: [0.34, 0.28, 0.28], mass: 8 } as const
const pitch = 8 * Math.PI / 180, c = Math.cos(pitch), s = Math.sin(pitch)

function waist(human: Human) {
  const { body, built } = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[human.person.seed]
  const meshes: SkinnedMesh[] = []
  human.object.traverse(o => {
    const m = o as SkinnedMesh
    if (m.geometry?.hasAttribute('cut')) meshes.push(m)
  })
  if (meshes.length !== 2) throw new Error('Expected the plain T-shirt and trousers')
  const hip = body.mesh.skeleton.bones[bone('pelvis')], point = new Vector3(), origin = new Vector3()
  // Slice the drawn triangles at 3 mm intervals, across the central
  // 270 mm. A missing panel at the centre invalidates the sample.
  const width = 91, span = Math.floor(width / 2)
  const panels = meshes.map((mesh, j) => {
    const { geometry } = mesh, pos = geometry.getAttribute('position')
    const rest = j ? built.outfit!.trousers : built.outfit!.shirt
    const edges = new Set<number>(), n = pos.count
    const list = geometry.getIndex()!.array, start = geometry.drawRange.start
    for (let i = start; i < Math.min(list.length, start + geometry.drawRange.count); i += 3) for (let k = 0; k < 3; k++) {
      const a = list[i + k], b = list[i + (k + 1) % 3]
      if (a >= rest.outer || b >= rest.outer || rest.positions[a * 3 + 2] < -0.005 || rest.positions[b * 3 + 2] < -0.005) continue
      if (j && rest.positions[a * 3 + 1] < built.outfit!.hips - 0.37) continue
      if (!j && built.outfit!.shirt.arm[a] > 0.2) continue
      edges.add(Math.min(a, b) * n + Math.max(a, b))
    }
    const vertices = [...new Set([...edges].flatMap(e => [Math.floor(e / n), e % n]))]
    const x = new Float64Array(n), y = new Float64Array(n), row = new Float64Array(width)
    return () => {
      row.fill(j ? -Infinity : Infinity)
      for (const v of vertices) {
        point.fromBufferAttribute(pos, v)
        mesh.applyBoneTransform(v, point).applyMatrix4(mesh.matrixWorld).sub(origin)
        x[v] = point.x * 1000 / 3 + span
        y[v] = (c * point.y - s * point.z) * 1000 / 3
      }
      for (const e of edges) {
        const a = Math.floor(e / n), b = e % n
        const from = Math.max(0, Math.ceil(Math.min(x[a], x[b]))), to = Math.min(width, Math.ceil(Math.max(x[a], x[b])))
        for (let u = from; u < to; u++) {
          const h = y[a] + (y[b] - y[a]) * (u - x[a]) / (x[b] - x[a])
          if (j ? h > row[u] : h < row[u]) row[u] = h
        }
      }
      return row
    }
  })
  return () => {
    human.object.updateMatrixWorld(true)
    origin.setFromMatrixPosition(hip.matrixWorld)
    const [high, low] = panels.map(panel => panel())
    if (!Number.isFinite(high[span] - low[span])) throw new Error('Missing the centre of a front panel')
    let area = 0
    for (let u = 0; u < width; u++) if (Number.isFinite(high[u] - low[u])) area += 9 * Math.max(0, Math.ceil(high[u]) - Math.ceil(low[u]))
    return { area, hip: origin.y }
  }
}

export async function openings(seed: number) {
  const people = await unseen()
  try {
    await people.bring('crouch')
    const human = await people.add(subject(seed))
    await human.ready
    people.step(0)
    const read = waist(human)
    const result = []
    for (const action of ['take', 'put', 'crouch'] as const) {
      const job = action === 'take' ? human.do('take', { thing: box }) : action === 'put' ? human.do('put') : human.do('crouch', { depth: 1 })
      for (let i = 1; i <= 360; i++) {
        people.step(1 / 60)
        const done = action === 'crouch' ? i === 150 : job.status !== 'running'
        result.push({ action, frame: i, ...read() })
        if (done) break
      }
      if (action !== 'crouch' && job.status !== 'done') throw new Error(action + ': ' + job.error)
    }
    const { body, built } = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[seed]
    body.pose(grounded(built.whole.measures, POSES.squat), 0)
    result.push({ action: 'squat', frame: 0, ...read() })
    return result
  } finally { people.dispose() }
}
if (import.meta.main) {
  console.log('seed,action,frame,area_mm2,hip_m')
  for (const seed of process.argv.length > 2 ? process.argv.slice(2).map(Number) : subjects)
    for (const v of await openings(seed)) console.log([seed, v.action, v.frame, v.area, v.hip].join(','))
}
