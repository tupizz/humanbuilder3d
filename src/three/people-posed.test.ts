/** How somebody stands while their body changes: nobody's arms and legs are elsewhere from one picture to the next. */
import { Quaternion, Vector3, type SkinnedMesh } from 'three/webgpu'
import { expect, test } from 'vitest'
import type { Human } from './people.ts'
import { unseen } from './testing.ts'

const LIMBS = ['l', 'r'].flatMap((side) => ['upperarm', 'lowerarm', 'thigh', 'calf'].map((name) => `${name}_${side}`)), FEET = ['foot_l', 'foot_r']
/** how the limbs are turned, and how high the lower ankle is, metres */
function stand({ object }: Human): { turns: Quaternion[]; ankle: number } {
  let skin: SkinnedMesh | undefined
  object.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) skin ??= o as SkinnedMesh })
  object.updateMatrixWorld(true)
  const of = (name: string) => skin!.skeleton.bones.find((bone) => bone.name === name)!
  return { turns: LIMBS.map((name) => of(name).getWorldQuaternion(new Quaternion())), ankle: Math.min(...FEET.map((name) => of(name).getWorldPosition(new Vector3()).y)) }
}

/*
 * What could go wrong when a new body takes the place of the old one: a heavy body stands with its arms and legs further apart than a light one, and all of them would be elsewhere in one picture,
 * under a finger, without one, with a second body right after the first, or for somebody who faces elsewhere or stands higher up; or they would go over slowly and sink into the floor meanwhile.
 */
test('arms and legs go over to how the new body stands, with the feet on the floor', { timeout: 200_000 }, async () => {
  const all = await unseen(), ana = await all.add({ seed: 7, sex: 'female', height: 1.68, weight: 100 })
  /** steps until half a second after the last change, and says by how many degrees a limb turned at most in one picture and in all, and how far the ankles left their way between both heights, millimeters */
  const watch = async (end: Promise<void>) => {
    const first = stand(ana), seen = [first]
    let left = 40
    void end.then(() => (left = 39))
    while (left) {
      if (left < 40) left--
      all.step(1 / 60)
      seen.push(stand(ana))
      await new Promise((next) => setTimeout(next, 4))
    }
    const last = seen.at(-1)!, turned = (a: typeof first, b: typeof first) => Math.max(...a.turns.map((q, i) => (q.angleTo(b.turns[i]) * 180) / Math.PI)), heights = [first.ankle, last.ankle]
    return {
      picture: Math.max(...seen.slice(1).map((now, i) => turned(seen[i], now))),
      whole: turned(first, last),
      off: 1000 * Math.max(...seen.map(({ ankle }) => Math.max(ankle - Math.max(...heights), Math.min(...heights) - ankle))),
    }
  }
  const smooth = ({ picture, whole, off }: Awaited<ReturnType<typeof watch>>, how: string, least = 5) => {
    expect(whole, `${how}: they do stand in another way`).toBeGreaterThan(least)
    expect(picture, `${how}: degrees in one picture`).toBeLessThan(2)
    expect(off, `${how}: millimeters off the floor`).toBeLessThan(6)
  }
  all.step(0.5)
  smooth(await watch(all.change(ana, { weight: 52 })), 'without a finger')
  smooth(await watch(all.change(ana, { weight: 100 })), 'and back')
  all.hold(ana)
  await ana.ready
  smooth(await watch((async () => { for (let i = 1; i <= 20; i++) (await new Promise((next) => setTimeout(next, 33)), i < 20 ? void all.change(ana, { weight: 100 - 2.4 * i }) : await all.change(ana, { weight: 52 })) })()), 'under a finger')
  smooth(await watch((async () => { await all.change(ana, { weight: 80 }); await all.change(ana, { weight: 105 }) })()), 'twice in a row')
  const turn = ana.do('turn', { to: 2 })
  for (let i = 0; i < 100 && turn.status === 'running'; i++) (all.step(0.1), await new Promise((next) => setTimeout(next)))
  expect(turn.status).toBe('done')
  all.step(1)
  smooth(await watch(all.change(ana, { weight: 60 })), 'facing elsewhere')
  const stairs = ana.do('stairs', { direction: 'up', count: 3 })
  for (let i = 0; i < 100 && ana.at[1] < 0.3 && stairs.status === 'running'; i++) (all.step(0.05), await new Promise((next) => setTimeout(next)))
  ana.stop()
  all.step(2)
  const up = ana.at[1]
  expect(up).toBeGreaterThan(0.3)
  smooth(await watch(all.change(ana, { weight: 100 })), 'up the stairs')
  all.dispose()
})
