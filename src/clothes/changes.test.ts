/** A stable pose can acquire extra folds when learning finishes, a drag can
 * strand the shoes, and an exact replacement can discard reusable materials. */
import type { SkinnedMesh } from 'three/webgpu'
import { expect, test } from 'vitest'
import { createCharacter } from '../character/character.ts'
import { LONG, TRAINER } from '../character/lists.ts'
import type { Human } from '../three/people.ts'
import { unseen } from '../three/testing.ts'

const person = { seed: 7, height: 1.68, weight: 64 }
function parts(human: Human) {
  const meshes: SkinnedMesh[] = []
  human.object.traverse((o) => {
    const mesh = o as SkinnedMesh
    if (mesh.isSkinnedMesh && mesh.geometry.hasAttribute('rest')) meshes.push(mesh)
  })
  return meshes
}
const position = (m: SkinnedMesh) => m.geometry.getAttribute('position').array as Float32Array
// The collar and the trousers have a per-pose finishing pass. Body changes
// can move the fabric at the armpit independently of this pass.
const lay = (human: Human) => parts(human).slice(0, 2).map((m, i) => {
  const rest = m.geometry.getAttribute('rest')
  return position(m).filter((_, j) => i === 1 || Math.abs(rest.getX(Math.floor(j / 3))) > 0.5 || rest.getY(Math.floor(j / 3)) > 1.39 && Math.abs(rest.getX(Math.floor(j / 3))) < 0.11)
})
const apart = (a: Float32Array[], b: Float32Array[]) => a.map((p, i) => p.reduce((d, v, j) => Math.max(d, Math.abs(v - b[i][j]) * 1000), 0))

test('a standing collar and trouser opening stay put through learning and weight changes', async () => {
  const people = await unseen()
  try {
    const clothes = { top: { piece: LONG }, shoes: { piece: TRAINER } } as const
    const human = await people.add(createCharacter({ person, clothes }))
    people.step(0)
    const first = lay(human)
    await human.ready
    people.step(0)
    const learnt = apart(first, lay(human))
    expect.soft(Math.max(...learnt), 'collar and hem in mm: ' + learnt).toBeLessThan(0.5)
    for (const weight of [66, 67, 68, 69, 70]) {
      await people.change(human, { weight })
      people.step(0)
    }
    const changed = lay(human)
    const fresh = await people.add(createCharacter({ person: human.person, clothes }))
    people.step(0)
    const difference = apart(changed, lay(fresh))
    expect(Math.max(...difference), 'collar and hem in mm: ' + difference).toBeLessThan(6)
  } finally { people.dispose() }
})
