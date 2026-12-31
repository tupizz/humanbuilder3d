import { expect, test } from 'vitest'
import * as THREE from 'three/webgpu'
import { unseen } from '../../src/three/testing.ts'
import type { People } from '../../src/three/people.ts'

test('the public loader accepts each gesture and a watcher recovers from lost positions', async () => {
  const names: Parameters<People['bring']>[0][] = ['wave', 'talk', 'point', 'gesture']
  const people = await unseen()
  try {
    for (const name of names) await people.bring(name)
    const human = await people.add({ seed: 7 })
    let skin: THREE.SkinnedMesh | undefined
    human.object.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin ??= o as THREE.SkinnedMesh })
    const head = skin!.skeleton.bones.find(b => b.name === 'head')!
    const obj = new THREE.Object3D()
    for (const target of [obj, { at: [1, 1.5, 3] as [number, number, number] }]) {
      const set = (v: number) => target instanceof THREE.Object3D ? target.position.set(v, 1.5, 3) : target.at[0] = v
      set(1)
      human.look(target)
      for (let i = 0; i < 120; i++) {
        if (i === 45) set(NaN)
        if (i === 46) set(-1)
        people.step(1 / 60)
      }
      expect.soft(head.getWorldQuaternion(new THREE.Quaternion()).toArray().every(Number.isFinite)).toBe(true)
    }
  } finally {
    people.dispose()
  }
}, 60000)
