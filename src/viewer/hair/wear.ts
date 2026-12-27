/** Puts hair on a head shown by itself, a moment after the head appears. */
import type * as THREE from 'three/webgpu'
import { lashesOn, type HairData } from '../../hair/build.ts'
import type { Head } from '../../head/head.ts'
import type { Person } from '../../person/person.ts'
import { hairObject, type HairObject } from '../../render/hair.ts'
import { skullOf } from '../../render/light.ts'
import type { createLook } from '../face/look.ts'

/** The roots on the skin take the colour of the hair, greyed as far as the hair is. */
export function tintRoots(look: ReturnType<typeof createLook>, { colors, spec }: HairData) {
  look.skin.hair.value.setRGB(...(colors.head.map((c, k) => c + (colors.white[k] - c) * spec.grey) as [number, number, number]))
}

type Wish = { person: Person; head: Pick<Head, 'positions' | 'indices' | 'zone' | 'landmarks' | 'origin' | 'eyes' | 'lashes' | 'shape'> }

export function createWearer(look: ReturnType<typeof createLook>) {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  // While hair grows only the newest wish waits, or a slider would leave a queue behind it.
  let hair: HairObject | undefined, growing = false, next: Wish | undefined, blink = () => {}
  const grow = (wish: Wish) => {
    growing = true
    worker.postMessage(wish)
  }
  const off = () => {
    hair?.object.removeFromParent()
    hair?.dispose()
    hair = undefined
  }
  return {
    wear(group: THREE.Object3D, person: Person, { positions, indices, zone, landmarks, origin, eyes, lashes, shape }: Head) {
      // The hair that is there stays until the new one has grown.
      if (hair) group.add(hair.object)
      blink = () => {}
      worker.onmessage = ({ data }: MessageEvent<{ hair: HairData }>) => {
        off()
        hair = hairObject(data.hair, undefined, skullOf({ origin, positions, landmarks }))
        tintRoots(look, data.hair)
        group.add(hair.object)
        growing = false
        if (next) grow(next)
        else blink()
        next = undefined
      }
      const wish = { person, head: { positions, indices, zone, landmarks, origin, eyes, lashes, shape } }
      if (growing) next = wish
      else grow(wish)
    },
    /** The lashes learn to go with the lids, now or as soon as they are there. */
    blink(person: Person, poses: Head[], follow: (mesh: THREE.Mesh) => void) {
      blink = () => {
        const mesh = hair?.blink(poses.map((head) => lashesOn(person, head)))
        if (mesh) follow(mesh)
      }
      if (!growing) blink()
    },
    dispose() {
      off()
      worker.terminate()
    },
  }
}
