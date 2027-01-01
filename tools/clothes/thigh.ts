/** Dynamic contacts on the displayed meshes. Run in this checkout and
 * with the same tools copied to 774695ce (the plain look only there). */
import { Vector3, type SkinnedMesh } from 'three/webgpu'
import { bone } from '../../src/body/skeleton.ts'
import type { Human } from '../../src/three/people.ts'
import { unseen } from '../../src/three/testing.ts'
import type { OnStage } from '../../src/viewer/person/figure.ts'
import { compare, play, scenes, type Scene } from './cadence.ts'
import type { Combination } from './steps.ts'
import { ruler } from './ruler.ts'

function surface(m: SkinnedMesh, rest: Float32Array, outer: number, low: number, high: number) {
  const g = m.geometry, { start, count } = g.drawRange, positions = new Float32Array(rest.length)
  const ids = g.getIndex()!.array, parts = g.groups.length ? g.groups : [{ start, count }]
  const tris: number[] = []
  // Include the turned-in strip as an occluder, but not as a contact face.
  const p = g.getAttribute('position'), offset = g.getAttribute('liveOffset')
  for (const { start, count } of parts) for (let i = start; i < start + count; i += 3) {
    const a = ids[i], b = ids[i + 1], c = ids[i + 2]
    const y = rest[a * 3 + 1]
    if (y >= low && y <= high) tris.push(a, b, c)
  }
  const vertices = [...new Set(tris)], point = new Vector3()
  const all = { positions, indices: Uint32Array.from(tris), rest }
  const face = { ...all, indices: all.indices.filter((_, i, a) => {
    const j = i - i % 3
    return a[j] < outer && a[j + 1] < outer && a[j + 2] < outer
  }) }
  function update() {
    for (const v of vertices) {
      point.fromBufferAttribute(p, v)
      if (offset) point.set(point.x + offset.getX(v), point.y + offset.getY(v), point.z + offset.getZ(v))
      m.applyBoneTransform(v, point).toArray(positions, 3 * v)
    }
  }
  return { update, face, all }
}

export function thigh(human: Human) {
  const { body, built } = (globalThis as unknown as { ONSTAGE: OnStage }).ONSTAGE[human.person.seed]
  const worn = built.outfit!, { shirt, trousers, hips } = worn
  const meshes: SkinnedMesh[] = []
  human.object.traverse(o => {
    const m = o as SkinnedMesh
    if (m.geometry?.hasAttribute('cut')) meshes.push(m)
  })
  const knee = worn.rest[bone('calf_l')][1], hem = worn.relief.low
  const skin = surface(body.mesh, built.whole.body.positions, Infinity, knee - 0.12, hips + 0.1)
  const top = surface(meshes[0], shirt.positions, shirt.outer, hem - 0.025, hips + 0.31)
  const legs = surface(meshes[1], trousers.positions, trousers.outer, knee - 0.12, hips + 0.21)
  const bare = (v: number) => skin.face.rest[v * 3 + 1] > knee && skin.face.rest[v * 3 + 1] < hips
  // Include the lower thigh once the knees can touch the shirt. Check both
  // uncovered thigh skin and the visible trouser fabric immediately over it.
  return (bent: boolean) => {
    human.object.updateMatrixWorld(true)
    skin.update()
    top.update()
    legs.update()
    const above = ruler(top.face, bent ? 0.48 : 0.21)
    const waist = above(legs.face, v => legs.face.rest[v * 3 + 1] > (bent ? knee : hem) && legs.face.rest[v * 3 + 1] < hips, [skin.all, top.all])
    const thigh = above(skin.face, bare, [legs.all, top.all])
    const bottom = ruler(legs.face)(skin.face, bare, [top.all, legs.all])
    return [waist, thigh, bottom].map(hit => Math.max(0, hit.mm))
  }
}

// With COMPARE=1 a single play gives the contacts on stdout and the
// cadence comparisons on stderr. Use the same probe on the plain build.
if (import.meta.main) {
  const [id, cut, ...which] = process.argv.slice(2)
  const actions = which.length ? which as Scene[] : scenes
  let check: ReturnType<typeof thigh>
  const sample = (human: Human, t: number, scene: Scene, rate: '30' | '20') => {
    if (!t) { check = thigh(human); return }
    const hits = check(scene === 'crouch' || scene === 'box')
    console.log([id, cut, scene, rate, t, ...hits].join(','))
  }
  if (process.env.COMPARE) {
    const rows = await compare(Number(id), cut as Combination, actions, undefined, sample)
    for (const row of rows) console.error(Object.values(row).join(','))
  } else {
    const people = await unseen()
    try {
      await people.bring('crouch')
      await people.bring('stairs')
      for (const scene of actions) for (const rate of ['30', '20'] as const) {
        await play(people, Number(id), cut as Combination, scene, rate, (human, t) => sample(human, t, scene, rate))
      }
    } finally { people.dispose() }
  }
}
